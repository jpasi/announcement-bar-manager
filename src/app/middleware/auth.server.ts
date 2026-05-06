import jwt from "jsonwebtoken";
import { getSupabaseClient } from "~/utils/supabase.server";
import { createLRUCache } from "~/utils/cache.server";

/**
 * Session token validation middleware with LRU caching.
 * Validates Shopify session tokens (JWTs) and caches valid sessions
 * to avoid repeated database lookups on consecutive requests.
 */

interface ShopSession {
  shopDomain: string;
  accessToken: string;
}

// Cache validated sessions for 5 minutes (300s)
const sessionCache = createLRUCache<ShopSession>(500, 300_000);

/**
 * Extracts and validates the Shopify session token from the Authorization header.
 * Returns the shop domain and access token for authenticated requests.
 */
export async function requireAuth(request: Request): Promise<ShopSession> {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    throw new Response("Missing or invalid Authorization header", {
      status: 401,
    });
  }

  const token = authHeader.slice(7);
  const apiSecret = process.env.SHOPIFY_API_SECRET;
  if (!apiSecret) {
    throw new Response("Server misconfiguration: missing API secret", {
      status: 500,
    });
  }

  // Check cache first
  const cached = sessionCache.get(token);
  if (cached) {
    return cached;
  }

  // Verify JWT
  let decoded: jwt.JwtPayload;
  try {
    decoded = jwt.verify(token, apiSecret, {
      algorithms: ["HS256"],
    }) as jwt.JwtPayload;
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new Response("Session token expired", { status: 401 });
    }
    if (err instanceof jwt.JsonWebTokenError) {
      throw new Response("Invalid session token", { status: 401 });
    }
    throw new Response("Token validation failed", { status: 401 });
  }

  // Extract shop domain from the `dest` claim
  const dest = decoded.dest;
  if (!dest) {
    throw new Response("Token missing dest claim", { status: 401 });
  }

  const shopDomain = new URL(dest).hostname;
  if (!shopDomain.endsWith(".myshopify.com")) {
    throw new Response("Invalid shop domain in token", { status: 401 });
  }

  // Look up access token from Supabase
  const supabase = getSupabaseClient();
  const { data: shop, error } = await supabase
    .from("shops")
    .select("access_token, is_active")
    .eq("shop_domain", shopDomain)
    .single();

  if (error || !shop) {
    throw new Response("Shop not found — please reinstall the app", {
      status: 401,
    });
  }

  if (!shop.is_active) {
    throw new Response("App is uninstalled for this shop", { status: 401 });
  }

  const session: ShopSession = {
    shopDomain,
    accessToken: shop.access_token,
  };

  // Cache the valid session
  sessionCache.set(token, session);

  return session;
}

/**
 * Lightweight auth for pages that just need the shop domain from query params.
 * Used for initial page loads where the session token is provided via App Bridge.
 */
export function getShopFromRequest(request: Request): string {
  const url = new URL(request.url);
  const shop = url.searchParams.get("shop");

  if (!shop || !/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop)) {
    throw new Response("Missing or invalid shop parameter", { status: 400 });
  }

  return shop;
}
