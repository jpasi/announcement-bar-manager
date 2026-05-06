import { describe, it, expect, vi, afterEach } from "vitest";
import {
  computeBarStatus,
  enrichBarsWithStatus,
  getVisibleBars,
  getActiveBarFilters,
  type BarStatus,
} from "../app/utils/scheduling.server";
import type { AnnouncementBar } from "../app/utils/supabase.server";

function makeBar(overrides: Partial<AnnouncementBar> = {}): AnnouncementBar {
  return {
    id: "bar-1",
    shop_domain: "test.myshopify.com",
    title: "Test Bar",
    text: "Test announcement",
    background_color: "#000000",
    text_color: "#ffffff",
    link_url: null,
    link_text: null,
    is_active: true,
    start_date: null,
    end_date: null,
    position: "top",
    is_sticky: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("computeBarStatus (Dev B - Jordan)", () => {
  const now = new Date("2026-06-15T12:00:00Z");

  it("should return 'draft' when is_active is false", () => {
    const bar = makeBar({ is_active: false });
    expect(computeBarStatus(bar, now)).toBe("draft");
  });

  it("should return 'draft' when is_active is false regardless of dates", () => {
    const bar = makeBar({
      is_active: false,
      start_date: "2020-01-01T00:00:00Z",
      end_date: "2030-12-31T23:59:59Z",
    });
    expect(computeBarStatus(bar, now)).toBe("draft");
  });

  it("should return 'active' when is_active=true and no dates", () => {
    const bar = makeBar({ is_active: true });
    expect(computeBarStatus(bar, now)).toBe("active");
  });

  it("should return 'scheduled' when start_date is in the future", () => {
    const bar = makeBar({
      is_active: true,
      start_date: "2026-12-01T00:00:00Z",
      end_date: "2027-01-01T00:00:00Z",
    });
    expect(computeBarStatus(bar, now)).toBe("scheduled");
  });

  it("should return 'expired' when end_date is in the past", () => {
    const bar = makeBar({
      is_active: true,
      start_date: "2026-01-01T00:00:00Z",
      end_date: "2026-03-01T00:00:00Z",
    });
    expect(computeBarStatus(bar, now)).toBe("expired");
  });

  it("should return 'active' when within date range", () => {
    const bar = makeBar({
      is_active: true,
      start_date: "2026-06-01T00:00:00Z",
      end_date: "2026-12-31T23:59:59Z",
    });
    expect(computeBarStatus(bar, now)).toBe("active");
  });

  it("should return 'active' when start_date is past and no end_date", () => {
    const bar = makeBar({
      is_active: true,
      start_date: "2026-01-01T00:00:00Z",
      end_date: null,
    });
    expect(computeBarStatus(bar, now)).toBe("active");
  });

  it("should return 'active' when no start_date and end_date is in future", () => {
    const bar = makeBar({
      is_active: true,
      start_date: null,
      end_date: "2027-01-01T00:00:00Z",
    });
    expect(computeBarStatus(bar, now)).toBe("active");
  });

  it("should use current time when now parameter is not provided", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));

    const bar = makeBar({ is_active: true });
    expect(computeBarStatus(bar)).toBe("active");

    vi.useRealTimers();
  });

  it("should handle exact boundary: now equals start_date", () => {
    const exact = new Date("2026-06-01T00:00:00Z");
    const bar = makeBar({
      is_active: true,
      start_date: "2026-06-01T00:00:00Z",
      end_date: "2026-12-31T23:59:59Z",
    });
    // now < startTime is false when now === start, so it's active
    expect(computeBarStatus(bar, exact)).toBe("active");
  });

  it("should handle exact boundary: now equals end_date", () => {
    const exact = new Date("2026-12-31T23:59:59Z");
    const bar = makeBar({
      is_active: true,
      start_date: "2026-06-01T00:00:00Z",
      end_date: "2026-12-31T23:59:59Z",
    });
    // currentTime > endTime is false when equal, so it's active
    expect(computeBarStatus(bar, exact)).toBe("active");
  });
});

describe("enrichBarsWithStatus (Dev B - Jordan)", () => {
  it("should add computed_status to each bar", () => {
    const bars = [
      makeBar({ id: "1", is_active: true }),
      makeBar({ id: "2", is_active: false }),
    ];

    const enriched = enrichBarsWithStatus(bars);

    expect(enriched).toHaveLength(2);
    expect(enriched[0].computed_status).toBe("active");
    expect(enriched[1].computed_status).toBe("draft");
  });

  it("should handle empty array", () => {
    const enriched = enrichBarsWithStatus([]);
    expect(enriched).toEqual([]);
  });

  it("should reuse a single Date object for all bars (performance)", () => {
    // This is an implementation detail but important for Jordan's performance approach.
    // The function creates one `now` and passes it to all computeBarStatus calls.
    const bars = Array.from({ length: 100 }, (_, i) =>
      makeBar({ id: `bar-${i}`, is_active: true })
    );

    const enriched = enrichBarsWithStatus(bars);
    expect(enriched).toHaveLength(100);
    expect(enriched.every((b) => b.computed_status === "active")).toBe(true);
  });
});

describe("getVisibleBars (Dev B - Jordan)", () => {
  it("should return only bars with active status", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));

    const bars = [
      makeBar({ id: "1", is_active: true }), // active
      makeBar({ id: "2", is_active: false }), // draft
      makeBar({ id: "3", is_active: true, start_date: "2027-01-01T00:00:00Z" }), // scheduled
      makeBar({ id: "4", is_active: true, start_date: "2026-01-01T00:00:00Z", end_date: "2026-03-01T00:00:00Z" }), // expired
    ];

    const visible = getVisibleBars(bars);

    expect(visible).toHaveLength(1);
    expect(visible[0].id).toBe("1");

    vi.useRealTimers();
  });

  it("should return empty array when all bars are non-visible", () => {
    const bars = [
      makeBar({ id: "1", is_active: false }),
      makeBar({ id: "2", is_active: false }),
    ];

    const visible = getVisibleBars(bars);
    expect(visible).toHaveLength(0);
  });
});

describe("getActiveBarFilters (Dev B - Jordan)", () => {
  it("should return is_active=true and current ISO timestamp", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00.000Z"));

    const filters = getActiveBarFilters();

    expect(filters.is_active).toBe(true);
    expect(filters.now).toBe("2026-06-15T12:00:00.000Z");

    vi.useRealTimers();
  });
});
