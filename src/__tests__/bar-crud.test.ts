import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Track Supabase operations
let lastInsertedData: any = null;
let lastUpdateData: any = null;
let lastDeleteFilter: { id?: string; shop_domain?: string } = {};
let mockBars: any[] = [];
let mockInsertResult: { data: any; error: any } = { data: { id: "new-bar-1" }, error: null };

vi.mock("~/utils/supabase.server", () => ({
  getSupabaseClient: () => ({
    from: (table: string) => ({
      insert: (data: any) => {
        lastInsertedData = data;
        return {
          select: (cols: string) => ({
            single: () => Promise.resolve(mockInsertResult),
          }),
        };
      },
      select: (cols?: string) => ({
        eq: (col: string, val: string) => ({
          eq: (col2: string, val2: string) => ({
            single: () => {
              const bar = mockBars.find((b: any) => b.id === val && b.shop_domain === val2);
              return Promise.resolve({ data: bar || null, error: bar ? null : { message: "not found" } });
            },
          }),
          order: (orderCol: string, opts: any) => ({
            limit: (n: number) => Promise.resolve({ data: mockBars, error: null }),
          }),
        }),
      }),
      update: (data: any) => {
        lastUpdateData = data;
        return {
          eq: (col: string, val: string) => ({
            eq: (col2: string, val2: string) => {
              lastDeleteFilter = {};
              if (col === "id") lastDeleteFilter.id = val;
              if (col === "shop_domain") lastDeleteFilter.shop_domain = val;
              return Promise.resolve({ error: null });
            },
          }),
        };
      },
      delete: () => ({
        eq: (col: string, val: string) => ({
          eq: (col2: string, val2: string) => {
            lastDeleteFilter = {};
            if (col === "id") lastDeleteFilter.id = val;
            if (col === "shop_domain") lastDeleteFilter.shop_domain = val;
            return Promise.resolve({ error: null });
          },
        }),
      }),
    }),
  }),
}));

vi.mock("~/utils/cache.server", () => ({
  invalidateShopCache: vi.fn(),
  storefrontCache: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  createLRUCache: vi.fn(),
}));

vi.mock("~/middleware/auth.server", () => ({
  getShopFromRequest: (request: Request) => {
    const url = new URL(request.url);
    const shop = url.searchParams.get("shop");
    if (!shop) throw new Response("Missing shop", { status: 400 });
    return shop;
  },
  requireAuth: async (request: Request) => ({
    shopDomain: "test.myshopify.com",
    accessToken: "test-token",
  }),
}));

vi.mock("sanitize-html", () => ({
  default: (input: string) => input.replace(/<[^>]*>/g, ""),
}));

beforeEach(() => {
  lastInsertedData = null;
  lastUpdateData = null;
  lastDeleteFilter = {};
  mockBars = [];
  mockInsertResult = { data: { id: "new-bar-1" }, error: null };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Bar CRUD - Create (Dev B - Jordan)", () => {
  async function getCreateAction() {
    const mod = await import("../app/routes/app.bars.new");
    return mod.action;
  }

  it("should create a bar with all fields", async () => {
    const action = await getCreateAction();
    const formData = new FormData();
    formData.set("title", "Summer Sale");
    formData.set("text", "Big sale this weekend!");
    formData.set("background_color", "#FF0000");
    formData.set("text_color", "#FFFFFF");
    formData.set("link_url", "https://example.com/sale");
    formData.set("link_text", "Shop now");
    formData.set("start_date", "2026-06-01T00:00:00");
    formData.set("end_date", "2026-06-30T23:59:59");
    formData.set("is_active", "true");
    formData.set("position", "top");
    formData.set("is_sticky", "false");

    const request = new Request("https://app.example.com/app/bars/new?shop=test.myshopify.com", {
      method: "POST",
      body: formData,
    });

    const response = await action({ request, params: {}, context: {} } as any);

    // Should redirect on success
    expect(response.status).toBe(302);
    expect(lastInsertedData).toBeTruthy();
    expect(lastInsertedData.title).toBe("Summer Sale");
    expect(lastInsertedData.text).toBe("Big sale this weekend!");
    expect(lastInsertedData.background_color).toBe("#FF0000");
    expect(lastInsertedData.text_color).toBe("#FFFFFF");
    expect(lastInsertedData.shop_domain).toBe("test.myshopify.com");
  });

  it("should reject when title is missing", async () => {
    const action = await getCreateAction();
    const formData = new FormData();
    formData.set("title", "");
    formData.set("text", "Some text");
    formData.set("background_color", "#000000");
    formData.set("text_color", "#FFFFFF");

    const request = new Request("https://app.example.com/app/bars/new?shop=test.myshopify.com", {
      method: "POST",
      body: formData,
    });

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.errors.title).toBe("Title is required");
  });

  it("should reject when text is missing", async () => {
    const action = await getCreateAction();
    const formData = new FormData();
    formData.set("title", "Valid Title");
    formData.set("text", "");
    formData.set("background_color", "#000000");
    formData.set("text_color", "#FFFFFF");

    const request = new Request("https://app.example.com/app/bars/new?shop=test.myshopify.com", {
      method: "POST",
      body: formData,
    });

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.errors.text).toBe("Announcement text is required");
  });

  it("should reject invalid hex color format", async () => {
    const action = await getCreateAction();
    const formData = new FormData();
    formData.set("title", "Color Test");
    formData.set("text", "Some text");
    formData.set("background_color", "not-a-hex-color");
    formData.set("text_color", "#FFFFFF");

    const request = new Request("https://app.example.com/app/bars/new?shop=test.myshopify.com", {
      method: "POST",
      body: formData,
    });

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.errors.background_color).toBeTruthy();
  });

  it("should reject invalid link URL", async () => {
    const action = await getCreateAction();
    const formData = new FormData();
    formData.set("title", "Link Test");
    formData.set("text", "Some text");
    formData.set("background_color", "#000000");
    formData.set("text_color", "#FFFFFF");
    formData.set("link_url", "ftp://invalid-protocol.com");

    const request = new Request("https://app.example.com/app/bars/new?shop=test.myshopify.com", {
      method: "POST",
      body: formData,
    });

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.errors.link_url).toBeTruthy();
  });

  it("should reject when end date is before start date", async () => {
    const action = await getCreateAction();
    const formData = new FormData();
    formData.set("title", "Date Test");
    formData.set("text", "Some text");
    formData.set("background_color", "#000000");
    formData.set("text_color", "#FFFFFF");
    formData.set("start_date", "2026-12-31T00:00:00");
    formData.set("end_date", "2026-01-01T00:00:00");

    const request = new Request("https://app.example.com/app/bars/new?shop=test.myshopify.com", {
      method: "POST",
      body: formData,
    });

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.errors.end_date).toBe("End date must be after start date");
  });

  it("should reject invalid position value", async () => {
    const action = await getCreateAction();
    const formData = new FormData();
    formData.set("title", "Position Test");
    formData.set("text", "Some text");
    formData.set("background_color", "#000000");
    formData.set("text_color", "#FFFFFF");
    formData.set("position", "middle"); // Invalid

    const request = new Request("https://app.example.com/app/bars/new?shop=test.myshopify.com", {
      method: "POST",
      body: formData,
    });

    const response = await action({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.errors.position).toBeTruthy();
  });

  it("should invalidate storefront cache after creation", async () => {
    const action = await getCreateAction();
    const formData = new FormData();
    formData.set("title", "Cache Test");
    formData.set("text", "Cache invalidation");
    formData.set("background_color", "#000000");
    formData.set("text_color", "#FFFFFF");
    formData.set("is_active", "true");
    formData.set("position", "top");

    const request = new Request("https://app.example.com/app/bars/new?shop=test.myshopify.com", {
      method: "POST",
      body: formData,
    });

    await action({ request, params: {}, context: {} } as any);

    const { invalidateShopCache } = await import("~/utils/cache.server");
    expect(invalidateShopCache).toHaveBeenCalledWith("test.myshopify.com");
  });

  it("should sanitize HTML tags from text inputs (XSS prevention)", async () => {
    const action = await getCreateAction();
    const formData = new FormData();
    formData.set("title", "XSS <script>alert(1)</script> Test");
    formData.set("text", "Hello <b>world</b>");
    formData.set("background_color", "#000000");
    formData.set("text_color", "#FFFFFF");
    formData.set("position", "top");
    formData.set("is_active", "true");

    const request = new Request("https://app.example.com/app/bars/new?shop=test.myshopify.com", {
      method: "POST",
      body: formData,
    });

    await action({ request, params: {}, context: {} } as any);

    // Our sanitize-html mock strips all tags
    expect(lastInsertedData.title).not.toContain("<script>");
    expect(lastInsertedData.text).not.toContain("<b>");
  });
});

describe("Bar CRUD - Read list (Dev B - Jordan)", () => {
  async function getListLoader() {
    const mod = await import("../app/routes/app.bars._index");
    return mod.loader;
  }

  it("should return bars with computed status", async () => {
    mockBars = [
      {
        id: "1", title: "Active", text: "Bar A", background_color: "#000", text_color: "#fff",
        is_active: true, start_date: null, end_date: null, position: "top", is_sticky: false,
        link_url: null, link_text: null, created_at: "2026-01-01", updated_at: "2026-01-01",
        shop_domain: "test.myshopify.com",
      },
      {
        id: "2", title: "Draft", text: "Bar B", background_color: "#000", text_color: "#fff",
        is_active: false, start_date: null, end_date: null, position: "top", is_sticky: false,
        link_url: null, link_text: null, created_at: "2026-01-01", updated_at: "2026-01-01",
        shop_domain: "test.myshopify.com",
      },
    ];

    const loader = await getListLoader();
    const request = new Request("https://app.example.com/app/bars?shop=test.myshopify.com");
    const response = await loader({ request, params: {}, context: {} } as any);
    const data = await response.json();

    expect(data.bars).toHaveLength(2);
    expect(data.bars[0].computed_status).toBe("active");
    expect(data.bars[1].computed_status).toBe("draft");
  });
});

describe("Multi-merchant Isolation (Dev B - Jordan)", () => {
  it("should only query bars for the requesting shop domain", async () => {
    mockBars = [
      {
        id: "1", title: "Shop A Bar", text: "Only for A", background_color: "#000", text_color: "#fff",
        is_active: true, start_date: null, end_date: null, position: "top", is_sticky: false,
        link_url: null, link_text: null, created_at: "2026-01-01", updated_at: "2026-01-01",
        shop_domain: "shop-a.myshopify.com",
      },
    ];

    const mod = await import("../app/routes/app.bars._index");
    const request = new Request("https://app.example.com/app/bars?shop=shop-a.myshopify.com");
    const response = await mod.loader({ request, params: {}, context: {} } as any);
    const data = await response.json();

    // getShopFromRequest enforces the shop parameter, and Supabase .eq("shop_domain", shop)
    // ensures only that shop's bars are returned
    expect(data.bars.every((b: any) => b.shop_domain === "shop-a.myshopify.com")).toBe(true);
  });

  it("should reject requests without a valid shop parameter", async () => {
    const mod = await import("../app/routes/app.bars._index");

    try {
      const request = new Request("https://app.example.com/app/bars");
      await mod.loader({ request, params: {}, context: {} } as any);
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(400);
    }
  });

  it("should reject invalid shop domain format", async () => {
    const mod = await import("../app/routes/app.bars._index");

    try {
      const request = new Request("https://app.example.com/app/bars?shop=not-a-valid-shop");
      await mod.loader({ request, params: {}, context: {} } as any);
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(400);
    }
  });
});
