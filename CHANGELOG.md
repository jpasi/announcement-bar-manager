# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.0.0] - 2026-05-06

### Added
- Announcement bar CRUD (create, read, update, delete)
- Schedule bars with start/end dates (auto-activate/deactivate)
- Show/hide toggle for instant control
- Live preview in admin with real-time color updates
- Storefront script auto-injects active bars above page content
- Bar dismissal with session memory
- Shopify OAuth install flow with CSRF nonce protection
- GDPR webhooks (CUSTOMERS_DATA_REQUEST, CUSTOMERS_REDACT, SHOP_REDACT)
- APP_UNINSTALLED webhook with shop data cleanup
- HMAC-SHA256 validation on all webhook endpoints
- Multi-merchant data isolation
- WCAG 2.1 AA color contrast validation (4.5:1 minimum)
- Keyboard-accessible storefront bar dismiss button
- LRU caching on storefront API and session tokens
- ETag + Cache-Control headers for bandwidth efficiency
- Dockerfile (Node 20 Alpine, multi-stage, non-root)
- docker-compose with PostgreSQL
- Railway deploy config
- GitHub Actions CI/CD pipeline
- 116 tests with 96% coverage
