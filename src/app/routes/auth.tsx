import type { LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import crypto from "crypto";

/**
 * Shopify OAuth install flow — initiates the authorization redirect.
 * Validates the shop parameter and builds the authorization URL with
 * a cryptographic nonce to prevent CSRF.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const shop = url.searchParams.get("shop");

  if (!shop || !/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop)) {
    throw new Response("Invalid shop parameter", { status: 400 });
  }

  const apiKey = process.env.SHOPIFY_API_KEY;
  const scopes = process.env.SHOPIFY_SCOPES || "read_themes,write_themes";
  const appUrl = process.env.APP_URL;

  if (!apiKey || !appUrl) {
    throw new Response("Missing SHOPIFY_API_KEY or APP_URL env vars", {
      status: 500,
    });
  }

  const nonce = crypto.randomBytes(16).toString("hex");
  const redirectUri = `${appUrl}/auth/callback`;

  const authUrl =
    `https://${shop}/admin/oauth/authorize` +
    `?client_id=${apiKey}` +
    `&scope=${scopes}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&state=${nonce}`;

  // Store nonce in a secure cookie for CSRF validation in callback
  return redirect(authUrl, {
    headers: {
      "Set-Cookie": `shopify_nonce=${nonce}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`,
    },
  });
}
