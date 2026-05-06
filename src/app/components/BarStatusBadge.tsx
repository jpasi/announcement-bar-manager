import React from "react";
import { Badge } from "@shopify/polaris";
import type { BarStatus } from "~/utils/scheduling.server";

/**
 * Memoized status badge component.
 * Maps bar status to Polaris badge tones for consistent visual language.
 *
 * Performance: React.memo avoids re-renders when status hasn't changed,
 * which is the common case in list views where only one item changes at a time.
 */

interface BarStatusBadgeProps {
  status: BarStatus;
}

const STATUS_CONFIG: Record<
  BarStatus,
  { label: string; tone: "success" | "info" | "warning" | undefined }
> = {
  active: { label: "Active", tone: "success" },
  scheduled: { label: "Scheduled", tone: "info" },
  expired: { label: "Expired", tone: "warning" },
  draft: { label: "Draft", tone: undefined },
};

export const BarStatusBadge = React.memo(function BarStatusBadge({
  status,
}: BarStatusBadgeProps) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.draft;

  return <Badge tone={config.tone}>{config.label}</Badge>;
});
