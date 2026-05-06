import type { AnnouncementBar } from "~/utils/supabase.server";

/**
 * Scheduling logic with pre-computed status.
 *
 * Instead of computing status on every render, we compute it once
 * during the loader and attach it to each bar. This avoids redundant
 * Date comparisons on the client and keeps the UI snappy.
 */

export type BarStatus = "active" | "scheduled" | "expired" | "draft";

export interface BarWithStatus extends AnnouncementBar {
  computed_status: BarStatus;
}

/**
 * Computes the effective display status of a bar based on its
 * is_active flag and schedule dates.
 *
 * Priority:
 * 1. If is_active is false -> "draft"
 * 2. If no dates set and is_active -> "active"
 * 3. If current time is before start_date -> "scheduled"
 * 4. If current time is after end_date -> "expired"
 * 5. If within date range -> "active"
 */
export function computeBarStatus(bar: AnnouncementBar, now?: Date): BarStatus {
  const currentTime = now || new Date();

  if (!bar.is_active) {
    return "draft";
  }

  const hasStart = bar.start_date !== null;
  const hasEnd = bar.end_date !== null;

  // No scheduling — just active
  if (!hasStart && !hasEnd) {
    return "active";
  }

  const startTime = hasStart ? new Date(bar.start_date!) : null;
  const endTime = hasEnd ? new Date(bar.end_date!) : null;

  // Has end date and it's passed
  if (endTime && currentTime > endTime) {
    return "expired";
  }

  // Has start date and it's in the future
  if (startTime && currentTime < startTime) {
    return "scheduled";
  }

  // Within the active window
  return "active";
}

/**
 * Batch-computes status for an array of bars.
 * Creates a single Date object and reuses it for all bars — avoids
 * N calls to `new Date()` which can be surprisingly expensive at scale.
 */
export function enrichBarsWithStatus(bars: AnnouncementBar[]): BarWithStatus[] {
  const now = new Date();
  return bars.map((bar) => ({
    ...bar,
    computed_status: computeBarStatus(bar, now),
  }));
}

/**
 * Filters bars to only those currently visible on the storefront.
 * Used by the storefront API endpoint for maximum efficiency.
 */
export function getVisibleBars(bars: AnnouncementBar[]): AnnouncementBar[] {
  const now = new Date();
  return bars.filter((bar) => computeBarStatus(bar, now) === "active");
}

/**
 * Returns a Supabase-compatible filter for bars that could potentially
 * be active right now. This pushes date filtering to the database level
 * so we fetch fewer rows over the network.
 *
 * Returns an object with the conditions to apply:
 * - is_active must be true
 * - start_date must be null or <= now
 * - end_date must be null or >= now
 */
export function getActiveBarFilters(): {
  is_active: boolean;
  now: string;
} {
  return {
    is_active: true,
    now: new Date().toISOString(),
  };
}
