import type { LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import crypto from "crypto";
import { getSupabaseClient } from "~/utils/supabase.server";

/**
 * OAuth callback handler with error recovery.
 * Validates HMAC, exchanges code for access token, stores in Supabase.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const shop = url.searchParams.get("shop");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const hmac = url.searchParams.get("hmac");

  // --- Validation ---
  if (!shop || !code || !state || !hmac) {
    throw new Response("Missing required OAuth parameters", { status: 400 });
  }

  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop)) {
    throw new Response("Invalid shop parameter", { status: 400 });
  }

  // CSRF: verify nonce from cookie
  const cookieHeader = request.headers.get("Cookie") || "";
  const nonceMatch = cookieHeader.match(/shopify_nonce=([a-f0-9]+)/);
  if (!nonceMatch || nonceMatch[1] !== state) {
    throw new Response("State mismatch — possible CSRF attack", {
      status: 403,
    });
  }

  // HMAC verification
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret) {
    throw new Response("Missing SHOPIFY_API_SECRET", { status: 500 });
  }

  const params = new URLSearchParams(url.search);
  params.delete("hmac");
  params.sort();
  const message = params.toString();
  const computedHmac = crypto
    .createHmac("sha256", secret)
    .update(message)
    .digest("hex");

  if (
    !crypto.timingSafeEqual(
      Buffer.from(hmac, "utf-8"),
      Buffer.from(computedHmac, "utf-8")
    )
  ) {
    throw new Response("HMAC validation failed", { status: 403 });
  }

  // --- Exchange code for access token (with retry) ---
  const accessToken = await exchangeCodeWithRetry(shop, code, 3);

  // --- Store token in Supabase ---
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("shops").upsert(
    {
      shop_domain: shop,
      access_token: accessToken,
      installed_at: new Date().toISOString(),
      is_active: true,
    },
    { onConflict: "shop_domain" }
  );

  if (error) {
    console.error("[auth.callback] Supabase upsert error:", error);
    throw new Response("Failed to store shop credentials", { status: 500 });
  }

  // Clear nonce cookie and redirect into app
  const host = url.searchParams.get("host") || "";
  return redirect(`/app/bars?shop=${shop}&host=${host}`, {
    headers: {
      "Set-Cookie":
        "shopify_nonce=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0",
    },
  });
}

async function exchangeCodeWithRetry(
  shop: string,
  code: string,
  maxRetries: number
): Promise<string> {
  const apiKey = process.env.SHOPIFY_API_KEY!;
  const apiSecret = process.env.SHOPIFY_API_SECRET!;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(
        `https://${shop}/admin/oauth/access_token`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            client_id: apiKey,
            client_secret: apiSecret,
            code,
          }),
        }
      );

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Token exchange failed (${response.status}): ${text}`);
      }

      const data = await response.json();
      return data.access_token;
    } catch (err) {
      if (attempt === maxRetries) {
        console.error(
          `[auth.callback] Token exchange failed after ${maxRetries} attempts`,
          err
        );
        throw new Response("OAuth token exchange failed", { status: 502 });
      }
      // Exponential backoff: 500ms, 1000ms, 2000ms
      await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt - 1)));
    }
  }
  throw new Response("Unexpected error in token exchange", { status: 500 });
}
