# GDPR Compliance

## Mandatory Webhooks

This app implements all Shopify-required GDPR webhooks with HMAC-SHA256 validation.

### CUSTOMERS_DATA_REQUEST
- **Endpoint:** `POST /webhooks/gdpr`
- **Topic:** `customers/data_request`
- **Action:** Returns all announcement bars associated with the requesting shop
- **File:** `src/app/routes/webhooks.gdpr.tsx`

### CUSTOMERS_REDACT
- **Endpoint:** `POST /webhooks/gdpr`
- **Topic:** `customers/redact`
- **Action:** This app does not store customer-specific data. Bars are associated with shops, not individual customers. Webhook acknowledged with 200 OK.
- **File:** `src/app/routes/webhooks.gdpr.tsx`

### SHOP_REDACT
- **Endpoint:** `POST /webhooks/gdpr`
- **Topic:** `shop/redact`
- **Action:** Permanently deletes all announcement bars, sessions, and settings for the shop
- **File:** `src/app/routes/webhooks.gdpr.tsx`

### APP_UNINSTALLED
- **Endpoint:** `POST /webhooks/app-uninstalled`
- **Topic:** `app/uninstalled`
- **Action:** Deactivates shop, clears access tokens, marks bars inactive. Permanent deletion handled by SHOP_REDACT.
- **File:** `src/app/routes/webhooks.app-uninstalled.tsx`

## Data Storage

- **announcement_bars table:** Bar content (text, colors, dates). Scoped by `shop_domain`.
- **sessions table:** OAuth access tokens. Scoped by `shop`.
- No customer PII is stored.

## Multi-Tenant Isolation

All database queries include `shop_domain` filter. Row-Level Security (RLS) policies enforce isolation at the database level.
