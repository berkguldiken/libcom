"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import MangaCover from "@/components/MangaCover";
import SourceDot from "@/components/SourceDot";
import { useSettings, UISize } from "@/contexts/SettingsContext";
import { useVerdictStore, formatScore, VerdictSummary } from "@/lib/verdicts";

export interface PosterCardProps {
  href: string;
  title: string;
  coverImage?: string | null;
  source: string;
  mangaId?: number;
  leftMeta?: string;
  leftSubtle?: string;
  dateLabel?: string;
  progressPercent?: number | null;
  unreadCount?: number;
  statusTag?: string;
  showScore?: boolean; // Strictly true ONLY on Recommended tab
  verdictOverride?: VerdictSummary | null;
  onDelete?: (e: React.MouseEvent) => void;
  deleteTitle?: string;
  compact?: boolean;
  className?: string;
}

export function getGridClasses(uiSize: UISize): string {
  switch (uiSize) {
    case "extra-small":
      return "grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8 gap-3 sm:gap-3.5";
    case "small":
      return "grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3.5 sm:gap-4";
    case "large":
      return "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6";
    case "medium":
    default:
      return "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5";
  }
}

function getDensityStyles(uiSize: UISize, compact: boolean) {
  if (compact || uiSize === "extra-small") {
    return {
      footerPad: "px-2.5 pb-2.5 pt-1",
      overlayPad: "px-2.5 pb-2.5 pt-5",
      titleText: "text-[13px]",
      metaText: "text-[11.5px]",
      dateText: "text-[11px]",
      sourceText: "text-[11px]",
    };
  }
  if (uiSize === "small") {
    return {
      footerPad: "px-3 pb-3 pt-1",
      overlayPad: "px-3 pb-2.5 pt-5",
      titleText: "text-[14px]",
      metaText: "text-[12px]",
      dateText: "text-[11.5px]",
      sourceText: "text-[11.5px]",
    };
  }
  if (uiSize === "large") {
    return {
      footerPad: "px-4 pb-4 pt-1.5",
      overlayPad: "px-4 pb-3.5 pt-6",
      titleText: "text-[16.5px] sm:text-[17px]",
      metaText: "text-[13.5px] sm:text-[14px]",
      dateText: "text-[12.5px] sm:text-[13px]",
      sourceText: "text-[13px] sm:text-[13.5px]",
    };
  }
  return {
    footerPad: "px-3.5 pb-3.5 pt-1",
    overlayPad: "px-3.5 pb-3 pt-6",
    titleText: "text-[15px] sm:text-[15.5px]",
    metaText: "text-[13px] sm:text-[13.5px]",
    dateText: "text-[12px] sm:text-[12.5px]",
    sourceText: "text-[12.5px] sm:text-[13px]",
  };
}

export default function PosterCard({
  href,
  title,
  coverImage,
  source,
  mangaId,
  leftMeta,
  leftSubtle,
  dateLabel,
  progressPercent,
  unreadCount = 0,
  statusTag,
  showScore = false,
  verdictOverride,
  onDelete,
  deleteTitle = "Remove",
  compact = false,
  className = "",
}: PosterCardProps) {
  const { cardStyle, uiSize } = useSettings();
  const { getSummary } = useVerdictStore();
  const frameRef = useRef<HTMLDivElement | null>(null);

  const density = getDensityStyles(uiSize, compact);
  const summary =
    verdictOverride !== undefined ? verdictOverride : getSummary(mangaId, title);
  const isPeak = summary?.primary === "peak";
  const hasProgress =
    typeof progressPercent === "number" && !Number.isNaN(progressPercent);
  const clampedProgress = hasProgress
    ? Math.max(2, Math.min(100, Math.round(progressPercent)))
    : 0;

  const isOverlay = cardStyle === "overlay";

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const frame = frameRef.current;
    if (!frame || window.matchMedia("(hover: none)").matches) return;
    const rect = frame.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    frame.style.transform = `rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(
      x * 5
    ).toFixed(2)}deg) translateY(-3px)`;
  };

  const handleMouseLeave = () => {
    const frame = frameRef.current;
    if (frame) frame.style.transform = "";
  };

  const verdictBadge = summary ? (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide shrink-0 shadow-[0_6px_16px_rgba(0,0,0,0.68)]"
      style={{
        backgroundColor: summary.meta.solidBg,
        color: summary.meta.color,
        boxShadow: `inset 0 0 0 1px ${summary.meta.ring}, 0 6px 16px rgba(0,0,0,0.68)`,
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{
          backgroundColor: summary.meta.dot,
          boxShadow: `0 0 8px ${summary.meta.dot}`,
        }}
      />
      <span>{summary.meta.short}</span>
      {summary.count > 1 && (
        <span className="opacity-75 font-mono text-[10px]">
          · {summary.count}
        </span>
      )}
    </span>
  ) : null;

  const unreadSeal =
    unreadCount > 0 ? (
      <span className="hanko-seal inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold font-mono tracking-tight">
        +{unreadCount}
      </span>
    ) : null;

  const leftFooterContent =
    showScore && summary?.avgScore !== null && summary?.avgScore !== undefined ? (
      <span
        className={`inline-flex items-center gap-1 font-mono font-semibold tabular ${density.metaText}`}
        style={{ color: summary.meta.color }}
      >
        <span>★</span>
        <span>{formatScore(summary.avgScore)}/10</span>
      </span>
    ) : (
      <span
        className={`inline-flex items-center gap-1.5 min-w-0 font-mono tabular text-[#dfe2ee] ${density.metaText}`}
      >
        {leftMeta && <span className="truncate">{leftMeta}</span>}
        {leftSubtle && (
          <>
            {leftMeta && <span className="text-[#676c82] shrink-0">·</span>}
            <span className="text-[#9ea3b8] shrink-0">{leftSubtle}</span>
          </>
        )}
      </span>
    );

  return (
    <div
      className={`poster-card poster-stage group relative block select-none ${className}`}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <Link href={href} className="block focus:outline-none">
        <div
          ref={frameRef}
          className={`poster-frame ${isPeak ? "poster-frame-peak" : ""} ${
            isOverlay ? "aspect-[2/3]" : "flex flex-col"
          }`}
        >
          {/* Cover Artwork */}
          <div
            className={`relative w-full overflow-hidden bg-[#111420] ${
              isOverlay ? "h-full" : "aspect-[2/2.75]"
            }`}
          >
            <MangaCover
              src={coverImage}
              source={source}
              mangaId={mangaId}
              alt={title}
              className="poster-img w-full h-full object-cover object-top"
            />
            <div className="poster-sheen" />

            {/* Top-left badges (Unread Seal / Status Tag) */}
            {(unreadSeal || statusTag) && (
              <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5">
                {unreadSeal}
                {statusTag && (
                  <span className="px-2 py-0.5 rounded-md text-[10.5px] font-medium bg-[#0b0d14]/88 text-[#e7e5df] shadow-[0_4px_12px_rgba(0,0,0,0.55)]">
                    {statusTag}
                  </span>
                )}
              </div>
            )}

            {/* Top-right solid-filled Verdict Pill */}
            {verdictBadge && (
              <div className="absolute top-2.5 right-2.5 z-10 max-w-[78%] flex justify-end">
                {verdictBadge}
              </div>
            )}

            {/* Bottom Melt Gradient into Footer or Overlay */}
            {isOverlay ? (
              <>
                <div
                  className="absolute inset-x-0 bottom-0 h-[62%] pointer-events-none"
                  style={{
                    background:
                      "linear-gradient(to top, rgba(8,10,16,0.97) 0%, rgba(11,13,20,0.86) 52%, rgba(11,13,20,0) 100%)",
                  }}
                />
                <div
                  className={`absolute inset-x-0 bottom-0 z-10 flex flex-col gap-1 ${density.overlayPad}`}
                >
                  <h3
                    className={`font-display font-bold text-[#f7f4ec] leading-snug line-clamp-2 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] ${density.titleText}`}
                  >
                    {title}
                  </h3>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 truncate">{leftFooterContent}</div>
                    <SourceDot
                      source={source}
                      className={`font-medium text-[#d5d8e5] shrink-0 ${density.sourceText}`}
                    />
                  </div>
                  {dateLabel && (
                    <div
                      className={`font-mono tabular text-[#9ea3b8] leading-tight truncate ${density.dateText}`}
                    >
                      {dateLabel}
                    </div>
                  )}
                  {hasProgress && (
                    <div className="mt-1 h-[4.5px] w-full rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full rounded-full akane-bar"
                        style={{ width: `${clampedProgress}%` }}
                      />
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div
                className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
                style={{
                  background:
                    "linear-gradient(to top, #111420 0%, rgba(17,20,32,0.72) 45%, rgba(17,20,32,0) 100%)",
                }}
              />
            )}
          </div>

          {/* Melted Footer (Default) */}
          {!isOverlay && (
            <div
              className={`relative z-10 bg-[#111420] flex flex-col gap-1 ${density.footerPad}`}
            >
              <h3
                className={`font-display font-bold text-[#f7f4ec] leading-snug line-clamp-2 min-h-[2.6em] group-hover:text-white transition-colors ${density.titleText}`}
              >
                {title}
              </h3>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 truncate">{leftFooterContent}</div>
                <SourceDot
                  source={source}
                  className={`font-medium text-[#b5b9ca] shrink-0 ${density.sourceText}`}
                />
              </div>
              {dateLabel && (
                <div
                  className={`font-mono tabular text-[#8f95ab] leading-tight truncate ${density.dateText}`}
                >
                  {dateLabel}
                </div>
              )}
              {hasProgress && (
                <div className="mt-1.5 h-[4.5px] w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full akane-bar"
                    style={{ width: `${clampedProgress}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </Link>

      {/* Optional Delete Button (History / Continue Reading) */}
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          title={deleteTitle}
          aria-label={deleteTitle}
          className="pressable absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-full bg-[#0b0d14]/88 text-[#cfd3e0] hover:bg-[#e63946] hover:text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all flex items-center justify-center shadow-[0_6px_16px_rgba(0,0,0,0.65)]"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
