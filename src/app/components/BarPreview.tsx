import React, { useMemo } from "react";

/**
 * Memoized live preview of an announcement bar.
 *
 * Performance optimizations:
 * - React.memo prevents re-renders when props haven't changed
 * - useMemo on style objects avoids creating new objects every render
 * - No debounce needed at this level — the parent controls update frequency
 */

interface BarPreviewProps {
  text: string;
  backgroundColor: string;
  textColor: string;
  linkUrl?: string;
  linkText?: string;
  position?: string;
}

export const BarPreview = React.memo(function BarPreview({
  text,
  backgroundColor,
  textColor,
  linkUrl,
  linkText,
  position = "top",
}: BarPreviewProps) {
  const containerStyle = useMemo(
    () => ({
      backgroundColor,
      color: textColor,
      padding: "10px 16px",
      textAlign: "center" as const,
      fontSize: "14px",
      lineHeight: "1.4",
      borderRadius: "6px",
      border: "1px solid rgba(0,0,0,0.1)",
      fontFamily:
        '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      position: "relative" as const,
    }),
    [backgroundColor, textColor]
  );

  const linkStyle = useMemo(
    () => ({
      color: textColor,
      textDecoration: "underline",
      marginLeft: "8px",
      fontWeight: 600 as const,
    }),
    [textColor]
  );

  const positionLabel = position === "bottom" ? "Bottom bar" : "Top bar";

  return (
    <div>
      <div
        style={{
          fontSize: "11px",
          color: "#6d7175",
          marginBottom: "6px",
          textTransform: "uppercase",
          letterSpacing: "0.5px",
        }}
      >
        {positionLabel} preview
      </div>
      <div style={containerStyle}>
        <span>{text}</span>
        {linkUrl && linkText && (
          <a
            href={linkUrl}
            style={linkStyle}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.preventDefault()}
          >
            {linkText}
          </a>
        )}
      </div>
    </div>
  );
});
