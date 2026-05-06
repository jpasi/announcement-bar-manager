import { LRUCache } from "lru-cache";

/**
 * Creates a typed LRU cache with configurable max entries and TTL.
 * Used for session tokens, storefront script responses, and other hot paths.
 *
 * Performance note: LRU eviction ensures bounded memory even under high traffic.
 * TTL ensures stale data is automatically purged without manual invalidation.
 */
export function createLRUCache<T>(
  max: number,
  ttlMs: number
): LRUCache<string, T> {
  return new LRUCache<string, T>({
    max,
    ttl: ttlMs,
    updateAgeOnGet: true,
    allowStale: false,
  });
}

// ---- Singleton caches for hot paths ----

/**
 * Storefront script response cache.
 * Caches the JSON response for each shop's active bars.
 * Max 1000 shops, 60s TTL (bars change infrequently).
 */
export const storefrontCache = createLRUCache<string>(1000, 60_000);

/**
 * Invalidates all cache entries for a given shop domain.
 * Called on bar create/update/delete and app uninstall.
 */
export function invalidateShopCache(shopDomain: string): void {
  storefrontCache.delete(shopDomain);
}
