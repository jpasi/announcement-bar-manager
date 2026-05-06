import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "crypto";

const MOCK_SECRET = "test-shopify-api-secret-key";

beforeEach(() => {
  vi.stubEnv("SHOPIFY_API_SECRET", MOCK_SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

function generateValidHmac(body: string): string {
  return crypto
    .createHmac("sha256", MOCK_SECRET)
    .update(body, "utf-8")
    .digest("base64");
}

function createRequestWithHmac(body: string, hmac?: string): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Shopify-Shop-Domain": "test.myshopify.com",
    "X-Shopify-Topic": "customers/data_request",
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

describe("validateHmac (Dev B - Jordan)", () => {
  async function getValidateHmac() {
    const mod = await import("../app/utils/hmac.server");
    return mod.validateHmac;
  }

  it("should return true for a valid HMAC signature", async () => {
    const validateHmac = await getValidateHmac();
    const body = JSON.stringify({ shop_id: 12345 });
    const hmac = generateValidHmac(body);
    const request = createRequestWithHmac(body, hmac);

    expect(validateHmac(request, body)).toBe(true);
  });

  it("should return false for an invalid HMAC signature", async () => {
    const validateHmac = await getValidateHmac();
    const body = JSON.stringify({ shop_id: 12345 });
    const request = createRequestWithHmac(body, "dGhpc2lzaW52YWxpZA==");

    expect(validateHmac(request, body)).toBe(false);
  });

  it("should throw 401 Response when HMAC header is missing", async () => {
    const validateHmac = await getValidateHmac();
    const body = JSON.stringify({ shop_id: 12345 });
    const request = createRequestWithHmac(body); // No hmac header

    try {
      validateHmac(request, body);
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }
  });

  it("should throw 500 when SHOPIFY_API_SECRET is missing", async () => {
    vi.stubEnv("SHOPIFY_API_SECRET", "");
    vi.resetModules();
    const mod = await import("../app/utils/hmac.server");
    const body = JSON.stringify({ test: true });
    const request = createRequestWithHmac(body, "some-hmac");

    try {
      mod.validateHmac(request, body);
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(500);
    }
  });

  it("should use timing-safe comparison to prevent timing attacks", async () => {
    const validateHmac = await getValidateHmac();
    const spy = vi.spyOn(crypto, "timingSafeEqual");
    const body = JSON.stringify({ id: 1 });
    const hmac = generateValidHmac(body);
    const request = createRequestWithHmac(body, hmac);

    validateHmac(request, body);

    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("should return false for a tampered body", async () => {
    const validateHmac = await getValidateHmac();
    const originalBody = JSON.stringify({ amount: 100 });
    const hmac = generateValidHmac(originalBody);
    const tamperedBody = JSON.stringify({ amount: 999 });
    const request = createRequestWithHmac(tamperedBody, hmac);

    expect(validateHmac(request, tamperedBody)).toBe(false);
  });

  it("should handle length mismatch in buffers gracefully", async () => {
    const validateHmac = await getValidateHmac();
    const body = JSON.stringify({ test: true });
    // Very short HMAC — length mismatch
    const request = createRequestWithHmac(body, "YQ==");

    expect(validateHmac(request, body)).toBe(false);
  });
});

describe("validateAndParseWebhook (Dev B - Jordan)", () => {
  async function getValidateAndParse() {
    const mod = await import("../app/utils/hmac.server");
    return mod.validateAndParseWebhook;
  }

  it("should return parsed body and shopDomain for valid webhook", async () => {
    const validateAndParseWebhook = await getValidateAndParse();
    const payload = { shop_id: 123, customer: { id: 456 } };
    const body = JSON.stringify(payload);
    const hmac = generateValidHmac(body);

    const request = new Request("https://app.example.com/webhooks/gdpr", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Hmac-SHA256": hmac,
        "X-Shopify-Shop-Domain": "test.myshopify.com",
        "X-Shopify-Topic": "customers/data_request",
      },
      body,
    });

    const result = await validateAndParseWebhook(request);

    expect(result.body).toEqual(payload);
    expect(result.shopDomain).toBe("test.myshopify.com");
  });

  it("should throw 401 when HMAC validation fails", async () => {
    const validateAndParseWebhook = await getValidateAndParse();
    const body = JSON.stringify({ test: true });

    const request = new Request("https://app.example.com/webhooks/gdpr", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Hmac-SHA256": "invalid-base64-hmac",
        "X-Shopify-Shop-Domain": "test.myshopify.com",
      },
      body,
    });

    await expect(validateAndParseWebhook(request)).rejects.toThrow();
  });

  it("should throw 400 when X-Shopify-Shop-Domain header is missing", async () => {
    const validateAndParseWebhook = await getValidateAndParse();
    const body = JSON.stringify({ test: true });
    const hmac = generateValidHmac(body);

    const request = new Request("https://app.example.com/webhooks/gdpr", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Hmac-SHA256": hmac,
        // No X-Shopify-Shop-Domain
      },
      body,
    });

    try {
      await validateAndParseWebhook(request);
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(400);
    }
  });
});

describe("getRawBody caching (Dev B - Jordan)", () => {
  it("should cache body for the same request object", async () => {
    const mod = await import("../app/utils/hmac.server");
    const body = JSON.stringify({ test: true });
    const request = new Request("https://example.com", {
      method: "POST",
      body,
    });

    const first = await mod.getRawBody(request);
    const second = await mod.getRawBody(request);

    expect(first).toBe(body);
    expect(second).toBe(body);
    // Second call should return cached value (stream already consumed)
    expect(first).toBe(second);
  });
});
