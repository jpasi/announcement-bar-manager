import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "crypto";

const MOCK_SECRET = "test-shopify-api-secret-key";

// Mock Supabase
vi.mock("~/utils/supabase.server", () => ({
  getSupabaseClient: () => ({
    from: (table: string) => ({
      delete: () => ({
        eq: (col: string, val: string) => Promise.resolve({ error: null }),
      }),
      update: (data: any) => ({
        eq: (col: string, val: string) => Promise.resolve({ error: null }),
      }),
    }),
  }),
}));

// Mock cache invalidation
vi.mock("~/utils/cache.server", () => ({
  invalidateShopCache: vi.fn(),
  storefrontCache: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  createLRUCache: vi.fn(),
}));

beforeEach(() => {
  vi.stubEnv("SHOPIFY_API_SECRET", MOCK_SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function generateValidHmac(body: string): string {
  return crypto
    .createHmac("sha256", MOCK_SECRET)
    .update(body, "utf-8")
    .digest("base64");
}

function createWebhookRequest(
  body: string,
  topic: string,
  shopDomain: string,
  hmac?: string
): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Shopify-Topic": topic,
    "X-Shopify-Shop-Domain": shopDomain,
  };
  if (hmac !== undefined) {
    headers["X-Shopify-Hmac-SHA256"] = hmac;
  }

  return new Request("https://app.example.com/webhooks/gdpr", {
    method: "POST",
    headers,
    body,
  });
}

describe("GDPR Webhooks (Dev B - Jordan)", () => {
  async function getAction() {
    const mod = await import("../app/routes/webhooks.gdpr");
    return mod.action;
  }

  it("should handle customers/data_request with valid HMAC", async () => {
    const action = await getAction();
    const body = JSON.stringify({ shop_id: 1, customer: { id: 123 } });
    const hmac = generateValidHmac(body);
    const request = createWebhookRequest(body, "customers/data_request", "test.myshopify.com", hmac);

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.received).toBe(true);
  });

  it("should handle customers/redact with valid HMAC", async () => {
    const action = await getAction();
    const body = JSON.stringify({ shop_id: 1, customer: { id: 456 } });
    const hmac = generateValidHmac(body);
    const request = createWebhookRequest(body, "customers/redact", "test.myshopify.com", hmac);

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.received).toBe(true);
  });

  it("should handle shop/redact — triggers async cleanup", async () => {
    const action = await getAction();
    const body = JSON.stringify({ shop_id: 1, shop_domain: "test.myshopify.com" });
    const hmac = generateValidHmac(body);
    const request = createWebhookRequest(body, "shop/redact", "test.myshopify.com", hmac);

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.received).toBe(true);
  });

  it("should throw 401 Response when HMAC is invalid", async () => {
    const action = await getAction();
    const body = JSON.stringify({ shop_id: 1 });
    const request = createWebhookRequest(body, "customers/data_request", "test.myshopify.com", "invalid-hmac");

    // Jordan's impl throws Response objects instead of returning json with status
    try {
      await action({ request, params: {}, context: {} } as any);
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }
  });

  it("should throw 401 when HMAC header is missing", async () => {
    const action = await getAction();
    const body = JSON.stringify({ shop_id: 1 });
    const request = createWebhookRequest(body, "customers/data_request", "test.myshopify.com");
    // No HMAC header

    try {
      await action({ request, params: {}, context: {} } as any);
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }
  });

  it("should return 400 for unknown GDPR topic", async () => {
    const action = await getAction();
    const body = JSON.stringify({ shop_id: 1 });
    const hmac = generateValidHmac(body);
    const request = createWebhookRequest(body, "unknown/topic", "test.myshopify.com", hmac);

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe("Unknown GDPR topic");
  });
});

describe("APP_UNINSTALLED Webhook (Dev B - Jordan)", () => {
  async function getAction() {
    const mod = await import("../app/routes/webhooks.app-uninstalled");
    return mod.action;
  }

  it("should soft-delete shop, deactivate bars, and invalidate cache", async () => {
    const action = await getAction();
    const body = JSON.stringify({ shop_id: 1 });
    const hmac = generateValidHmac(body);

    const request = new Request("https://app.example.com/webhooks/app-uninstalled", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Hmac-SHA256": hmac,
        "X-Shopify-Shop-Domain": "test.myshopify.com",
        "X-Shopify-Topic": "app/uninstalled",
      },
      body,
    });

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.received).toBe(true);

    // Verify cache invalidation was called
    const { invalidateShopCache } = await import("~/utils/cache.server");
    expect(invalidateShopCache).toHaveBeenCalledWith("test.myshopify.com");
  });

  it("should throw 401 when HMAC is invalid on uninstall", async () => {
    const action = await getAction();
    const body = JSON.stringify({ shop_id: 1 });

    const request = new Request("https://app.example.com/webhooks/app-uninstalled", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Hmac-SHA256": "bad-hmac",
        "X-Shopify-Shop-Domain": "test.myshopify.com",
      },
      body,
    });

    try {
      await action({ request, params: {}, context: {} } as any);
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }
  });

  it("should throw 400 when shop domain header is missing", async () => {
    const action = await getAction();
    const body = JSON.stringify({ shop_id: 1 });
    const hmac = generateValidHmac(body);

    const request = new Request("https://app.example.com/webhooks/app-uninstalled", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Hmac-SHA256": hmac,
        // No shop domain header
      },
      body,
    });

    try {
      await action({ request, params: {}, context: {} } as any);
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(400);
    }
  });
});
