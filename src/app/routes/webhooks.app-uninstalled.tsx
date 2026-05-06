import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { validateAndParseWebhook } from "~/utils/hmac.server";
import { getSupabaseClient } from "~/utils/supabase.server";
import { invalidateShopCache } from "~/utils/cache.server";

/**
 * APP_UNINSTALLED webhook handler.
 * HMAC validated. Performs cascade cleanup:
 * 1. Mark shop as inactive (soft delete — preserves data for potential reinstall)
 * 2. Invalidate all caches for this shop
 *
 * Note: We soft-delete rather than hard-delete so that if the merchant reinstalls,
 * their data is preserved. SHOP_REDACT (GDPR) handles permanent deletion.
 */
export async function action({ request }: ActionFunctionArgs) {
  const { shopDomain } = await validateAndParseWebhook(request);

  console.log(`[webhook] APP_UNINSTALLED for ${shopDomain}`);

  const supabase = getSupabaseClient();

  // Soft-delete: mark shop as inactive
  const { error: shopError } = await supabase
    .from("shops")
    .update({
      is_active: false,
      access_token: "", // Clear token for security
    })
    .eq("shop_domain", shopDomain);

  if (shopError) {
    console.error(
      `[webhook] Failed to deactivate shop ${shopDomain}:`,
      shopError
    );
    // Don't throw — still need to invalidate cache
  }

  // Deactivate all bars for this shop
  const { error: barsError } = await supabase
    .from("announcement_bars")
    .update({ is_active: false })
    .eq("shop_domain", shopDomain);

  if (barsError) {
    console.error(
      `[webhook] Failed to deactivate bars for ${shopDomain}:`,
      barsError
    );
  }

  // Invalidate all cached data for this shop
  invalidateShopCache(shopDomain);

  console.log(`[webhook] APP_UNINSTALLED cleanup complete for ${shopDomain}`);

  return json({ received: true }, { status: 200 });
}
