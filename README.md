# Announcement Bar Manager

Shopify app that lets merchants create and schedule announcement banners on their storefront. No theme code edits required.

## Features

- Create unlimited announcement bars with custom text, colors, and links
- Schedule bars with start/end dates (auto-activate/deactivate)
- Show/hide toggle for instant control
- Live preview in admin before publishing
- Lightweight storefront script auto-injects active bars
- WCAG 2.1 AA color contrast validation
- Works with any Shopify theme

## Stack

- **Framework:** Remix (React Router v7)
- **UI:** Shopify Polaris
- **Bridge:** App Bridge 2.0
- **Database:** PostgreSQL via Supabase
- **Deploy:** Railway

## Setup

### Prerequisites

- Node.js 20+
- Shopify Partner account
- Supabase project
- Railway account

### Environment Variables

Create a `.env` file:

```env
SHOPIFY_API_KEY=your_shopify_api_key
SHOPIFY_API_SECRET=your_shopify_api_secret
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=your_supabase_service_role_key
HOST=https://your-app.railway.app
```

### Shopify Partner Configuration

1. Create a new app in your Shopify Partner dashboard
2. Set the App URL to `https://your-app.railway.app`
3. Set the Allowed redirection URL to `https://your-app.railway.app/auth/callback`
4. Register mandatory webhooks:
   - `CUSTOMERS_DATA_REQUEST` → `/webhooks/gdpr`
   - `CUSTOMERS_REDACT` → `/webhooks/gdpr`
   - `SHOP_REDACT` → `/webhooks/gdpr`
   - `APP_UNINSTALLED` → `/webhooks/app-uninstalled`

### Database Setup

Run the migration in your Supabase SQL editor:

```bash
cat src/supabase/migrations/001_announcement_bars.sql
```

### Local Development

```bash
npm install
npm run dev
```

### Railway Deploy

```bash
# Push to GitHub, then connect repo in Railway dashboard
# Or use Railway CLI:
railway up
```

Railway provides the public HTTPS URL required for Shopify app registration.

## Project Structure

```
src/
├── app/
│   ├── components/       # BarPreview, BarStatusBadge
│   ├── middleware/        # Auth session validation
│   ├── routes/
│   │   ├── app.bars.*    # CRUD pages (list, create, edit)
│   │   ├── app.settings  # Default colors, script info
│   │   ├── auth.*        # OAuth install flow
│   │   ├── webhooks.*    # GDPR + APP_UNINSTALLED
│   │   └── api.*         # Storefront script API
│   └── utils/            # Supabase, HMAC, scheduling, cache
├── extensions/
│   └── announcement-bar/ # Storefront injection script
└── __tests__/            # 116 tests, 96% coverage
```

## Security

- HMAC-SHA256 validation on all webhook endpoints
- Session token authentication on all admin routes
- Input sanitization (sanitize-html)
- Hex color validation
- URL protocol validation (http/https only)
- Multi-merchant data isolation (all queries scoped by shop_domain)
- WCAG 2.1 AA contrast ratio enforcement (4.5:1 minimum)

## License

MIT
