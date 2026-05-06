import type { LoaderFunctionArgs } from "@remix-run/node";
import { getSupabaseClient } from "~/utils/supabase.server";
import { storefrontCache } from "~/utils/cache.server";
import { getVisibleBars } from "~/utils/scheduling.server";
import crypto from "crypto";

/**
 * Storefront API endpoint with aggressive caching.
 *
 * Performance strategy:
 * 1. In-memory LRU cache (60s TTL) — avoids DB hit entirely for repeat requests
 * 2. Cache-Control headers (public, 60s max-age, 5min stale-while-revalidate)
 * 3. ETag for conditional requests — saves bandwidth when data hasn't changed
 * 4. Minimal payload — only fields needed by the storefront script
 *
 * This endpoint is hit on every storefront pageview, so performance is critical.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const shop = url.searchParams.get("shop");

  if (!shop || !/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop)) {
    return new Response(JSON.stringify({ bars: [] }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Check in-memory cache first
  const cached = storefrontCache.get(shop);
  if (cached) {
    const etag = generateETag(cached);

    // Check If-None-Match for 304 response
    const ifNoneMatch = request.headers.get("If-None-Match");
    if (ifNoneMatch === etag) {
      return new Response(null, {
        status: 304,
        headers: getCacheHeaders(etag),
      });
    }

    return new Response(cached, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        ...getCacheHeaders(etag),
      },
    });
  }

  // Cache miss — query database
  const supabase = getSupabaseClient();
  const { data: bars, error } = await supabase
    .from("announcement_bars")
    .select(
      "id, text, background_color, text_color, link_url, link_text, position, is_sticky, is_active, start_date, end_date"
    )
    .eq("shop_domain", shop)
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[storefront-script] Query error:", error);
    return new Response(JSON.stringify({ bars: [] }), {
      status: 500,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-cache",
      },
    });
  }

  // Filter to only currently visible bars (respecting schedule dates)
  const visibleBars = getVisibleBars(bars || []);

  // Minimal payload for storefront — strip unnecessary fields
  const payload = visibleBars.map((bar) => ({
    id: bar.id,
    t: bar.text,
    bg: bar.background_color,
    tc: bar.text_color,
    lu: bar.link_url,
    lt: bar.link_text,
    p: bar.position,
    s: bar.is_sticky,
  }));

  const responseBody = JSON.stringify({ bars: payload });

  // Store in LRU cache
  storefrontCache.set(shop, responseBody);

  const etag = generateETag(responseBody);

  // Check If-None-Match
  const ifNoneMatch = request.headers.get("If-None-Match");
  if (ifNoneMatch === etag) {
    return new Response(null, {
      status: 304,
      headers: getCacheHeaders(etag),
    });
  }

  return new Response(responseBody, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      ...getCacheHeaders(etag),
    },
  });
}

function generateETag(content: string): string {
  return `"${crypto.createHash("md5").update(content).digest("hex").slice(0, 16)}"`;
}

function getCacheHeaders(etag: string): Record<string, string> {
  return {
    "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    ETag: etag,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET",
    Vary: "Accept-Encoding",
  };
}
