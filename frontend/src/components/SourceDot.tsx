"use client";

import { getSourceAlias } from "@/lib/sourceUtils";
import { getSourceColor } from "@/lib/routes";

interface SourceDotProps {
  source: string;
  className?: string;
  dotSize?: "sm" | "md";
  showLabel?: boolean;
}

export default function SourceDot({
  source,
  className = "",
  dotSize = "sm",
  showLabel = true,
}: SourceDotProps) {
  const color = getSourceColor(source);
  const label = getSourceAlias(source);

  return (
    <span className={`inline-flex items-center gap-1.5 min-w-0 ${className}`}>
      <span
        className={`${
          dotSize === "md" ? "w-2 h-2" : "w-1.5 h-1.5"
        } rounded-full shrink-0`}
        style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}80` }}
      />
      {showLabel && <span className="truncate">{label}</span>}
    </span>
  );
}
