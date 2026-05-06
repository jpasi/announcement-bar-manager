import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock data store
let mockBars: any[] = [];

vi.mock("~/utils/supabase.server", () => ({
  getSupabaseClient: () => ({
    from: (table: string) => ({
      select: (cols: string) => ({
        eq: (col: string, val: any) => ({
          eq: (col2: string, val2: any) => ({
            order: (orderCol: string, opts: any) => {
              return Promise.resolve({ data: mockBars, error: null });
            },
          }),
        }),
      }),
    }),
  }),
}));

// Mock cache — start with empty cache
const mockCacheStore = new Map<string, string>();
vi.mock("~/utils/cache.server", () => ({
  storefrontCache: {
    get: (key: string) => mockCacheStore.get(key) || null,
    set: (key: string, val: string) => mockCacheStore.set(key, val),
    delete: (key: string) => mockCacheStore.delete(key),
  },
  invalidateShopCache: vi.fn(),
  createLRUCache: vi.fn(),
}));

beforeEach(() => {
  mockBars = [];
  mockCacheStore.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Storefront Script API (Dev B - Jordan)", () => {
  async function getLoader() {
    const mod = await import("../app/routes/api.storefront-script");
    return mod.loader;
  }

  it("should return active bars for the requesting shop", async () => {
    mockBars.push({
      id: "bar-1",
      text: "Free shipping!",
      background_color: "#000000",
      text_color: "#ffffff",
      link_url: "https://example.com",
      link_text: "Shop now",
      position: "top",
      is_sticky: false,
      start_date: null,
      end_date: null,
      is_active: true,
    });

    const loader = await getLoader();
    const request = new Request("https://app.example.com/api/storefront-script?shop=test.myshopify.com");
    const response = await loader({ request, params: {}, context: {} } as any);
    const data = JSON.parse(await response.text());

    expect(response.status).toBe(200);
    expect(data.bars).toHaveLength(1);
    expect(data.bars[0].t).toBe("Free shipping!");
    expect(data.bars[0].bg).toBe("#000000");
    expect(data.bars[0].tc).toBe("#ffffff");
  });

  it("should return empty array when no active bars exist", async () => {
    const loader = await getLoader();
    const request = new Request("https://app.example.com/api/storefront-script?shop=test.myshopify.com");
    const response = await loader({ request, params: {}, context: {} } as any);
    const data = JSON.parse(await response.text());

    expect(data.bars).toHaveLength(0);
  });

  it("should filter out bars with future start_date", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    mockBars.push({
      id: "bar-future",
      text: "Coming soon",
      background_color: "#ff0000",
      text_color: "#ffffff",
      link_url: null,
      link_text: null,
      position: "top",
      is_sticky: false,
      start_date: "2026-06-01T00:00:00Z",
      end_date: null,
      is_active: true,
    });

    const loader = await getLoader();
    const request = new Request("https://app.example.com/api/storefront-script?shop=test.myshopify.com");
    const response = await loader({ request, params: {}, context: {} } as any);
    const data = JSON.parse(await response.text());

    expect(data.bars).toHaveLength(0);
    vi.useRealTimers();
  });

  it("should filter out bars with past end_date", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));

    mockBars.push({
      id: "bar-expired",
      text: "Old sale",
      background_color: "#000000",
      text_color: "#ffffff",
      link_url: null,
      link_text: null,
      position: "top",
      is_sticky: false,
      start_date: "2026-01-01T00:00:00Z",
      end_date: "2026-12-31T00:00:00Z",
      is_active: true,
    });

    const loader = await getLoader();
    const request = new Request("https://app.example.com/api/storefront-script?shop=test.myshopify.com");
    const response = await loader({ request, params: {}, context: {} } as any);
    const data = JSON.parse(await response.text());

    expect(data.bars).toHaveLength(0);
    vi.useRealTimers();
  });

  it("should return 400 when shop parameter is missing", async () => {
    const loader = await getLoader();
    const request = new Request("https://app.example.com/api/storefront-script");
    const response = await loader({ request, params: {}, context: {} } as any);

    expect(response.status).toBe(400);
  });

  it("should return 400 for invalid shop domain format", async () => {
    const loader = await getLoader();
    const request = new Request("https://app.example.com/api/storefront-script?shop=not-a-valid-domain");
    const response = await loader({ request, params: {}, context: {} } as any);

    expect(response.status).toBe(400);
  });

  it("should include CORS headers (Access-Control-Allow-Origin: *)", async () => {
    mockBars.push({
      id: "bar-cors",
      text: "CORS test",
      background_color: "#000000",
      text_color: "#ffffff",
      link_url: null,
      link_text: null,
      position: "top",
      is_sticky: false,
      start_date: null,
      end_date: null,
      is_active: true,
    });

    const loader = await getLoader();
    const request = new Request("https://app.example.com/api/storefront-script?shop=test.myshopify.com");
    const response = await loader({ request, params: {}, context: {} } as any);

    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Access-Control-Allow-Methods")).toBe("GET");
  });

  it("should include Cache-Control and ETag headers", async () => {
    mockBars.push({
      id: "bar-etag",
      text: "ETag test",
      background_color: "#000000",
      text_color: "#ffffff",
      link_url: null,
      link_text: null,
      position: "top",
      is_sticky: false,
      start_date: null,
      end_date: null,
      is_active: true,
    });

    const loader = await getLoader();
    const request = new Request("https://app.example.com/api/storefront-script?shop=test.myshopify.com");
    const response = await loader({ request, params: {}, context: {} } as any);

    expect(response.headers.get("Cache-Control")).toBe("public, max-age=60, stale-while-revalidate=300");
    expect(response.headers.get("ETag")).toBeTruthy();
  });

  it("should return minimal payload with abbreviated field names", async () => {
    mockBars.push({
      id: "bar-min",
      text: "Minimal",
      background_color: "#111111",
      text_color: "#eeeeee",
      link_url: "https://shop.com/sale",
      link_text: "Shop now",
      position: "top",
      is_sticky: true,
      start_date: null,
      end_date: null,
      is_active: true,
    });

    const loader = await getLoader();
    const request = new Request("https://app.example.com/api/storefront-script?shop=test.myshopify.com");
    const response = await loader({ request, params: {}, context: {} } as any);
    const data = JSON.parse(await response.text());

    const bar = data.bars[0];
    // Jordan uses abbreviated keys for bandwidth efficiency
    expect(bar).toHaveProperty("id");
    expect(bar).toHaveProperty("t"); // text
    expect(bar).toHaveProperty("bg"); // background_color
    expect(bar).toHaveProperty("tc"); // text_color
    expect(bar).toHaveProperty("lu"); // link_url
    expect(bar).toHaveProperty("lt"); // link_text
    expect(bar).toHaveProperty("p"); // position
    expect(bar).toHaveProperty("s"); // is_sticky
    // Should NOT have full-name internal fields
    expect(bar).not.toHaveProperty("is_active");
    expect(bar).not.toHaveProperty("shop_domain");
  });

  it("should return 304 Not Modified when ETag matches If-None-Match", async () => {
    // Pre-populate cache with known content
    const cachedContent = JSON.stringify({ bars: [{ id: "1", t: "Cached" }] });
    mockCacheStore.set("test.myshopify.com", cachedContent);

    const loader = await getLoader();

    // First request to get the ETag
    const firstRequest = new Request("https://app.example.com/api/storefront-script?shop=test.myshopify.com");
    const firstResponse = await loader({ request: firstRequest, params: {}, context: {} } as any);
    const etag = firstResponse.headers.get("ETag");

    expect(etag).toBeTruthy();

    // Second request with If-None-Match
    const secondRequest = new Request("https://app.example.com/api/storefront-script?shop=test.myshopify.com", {
      headers: { "If-None-Match": etag! },
    });
    const secondResponse = await loader({ request: secondRequest, params: {}, context: {} } as any);

    expect(secondResponse.status).toBe(304);
  });
});
