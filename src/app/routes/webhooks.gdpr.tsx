import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { validateAndParseWebhook } from "~/utils/hmac.server";
import { getSupabaseClient } from "~/utils/supabase.server";

/**
 * GDPR webhook handler for all three mandatory endpoints:
 * - CUSTOMERS_DATA_REQUEST
 * - CUSTOMERS_REDACT
 * - SHOP_REDACT
 *
 * All requests are HMAC validated before processing.
 * Processing is async — we return 200 immediately and handle cleanup in background.
 *
 * Note: Announcement bars don't store customer PII, so CUSTOMERS_DATA_REQUEST
 * and CUSTOMERS_REDACT are acknowledged but require no data action.
 * SHOP_REDACT triggers full shop data deletion.
 */
export async function action({ request }: ActionFunctionArgs) {
  // HMAC validation
  const { body, shopDomain } = await validateAndParseWebhook(request);

  const topic = request.headers.get("X-Shopify-Topic") || "";

  switch (topic) {
    case "customers/data_request": {
      // Announcement bars don't store customer PII.
      // Log the request for compliance audit trail.
      console.log(
        `[GDPR] customers/data_request from ${shopDomain}`,
        JSON.stringify({
          customer_id: (body as Record<string, unknown>).customer?.id,
          shop_domain: shopDomain,
          timestamp: new Date().toISOString(),
        })
      );
      return json({ received: true }, { status: 200 });
    }

    case "customers/redact": {
      // No customer PII stored — acknowledge and log.
      console.log(
        `[GDPR] customers/redact from ${shopDomain}`,
        JSON.stringify({
          customer_id: (body as Record<string, unknown>).customer?.id,
          shop_domain: shopDomain,
          timestamp: new Date().toISOString(),
        })
      );
      return json({ received: true }, { status: 200 });
    }

    case "shop/redact": {
      // Full shop data deletion — async processing
      console.log(
        `[GDPR] shop/redact from ${shopDomain} — initiating full cleanup`
      );

      // Fire-and-forget: delete shop data asynchronously
      processShopRedact(shopDomain).catch((err) =>
        console.error(`[GDPR] shop/redact cleanup failed for ${shopDomain}:`, err)
      );

      return json({ received: true }, { status: 200 });
    }

    default: {
      console.warn(`[GDPR] Unknown topic: ${topic} from ${shopDomain}`);
      return json({ error: "Unknown GDPR topic" }, { status: 400 });
    }
  }
}

/**
 * Async shop data cleanup for SHOP_REDACT.
 * Deletes all bars and shop record for the given domain.
 */
async function processShopRedact(shopDomain: string): Promise<void> {
  const supabase = getSupabaseClient();

  // Delete all announcement bars for this shop
  const { error: barsError } = await supabase
    .from("announcement_bars")
    .delete()
    .eq("shop_domain", shopDomain);

  if (barsError) {
    console.error(
      `[GDPR] Failed to delete bars for ${shopDomain}:`,
      barsError
    );
  }

  // Delete shop record
  const { error: shopError } = await supabase
    .from("shops")
    .delete()
    .eq("shop_domain", shopDomain);

  if (shopError) {
    console.error(
      `[GDPR] Failed to delete shop record for ${shopDomain}:`,
      shopError
    );
  }

  console.log(`[GDPR] shop/redact complete for ${shopDomain}`);
}
