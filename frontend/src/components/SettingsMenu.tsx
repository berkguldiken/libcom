"use client";

import { useState, useRef, useEffect } from "react";
import { SlidersHorizontal, Sparkles, Eraser } from "lucide-react";
import {
  useSettings,
  UISize,
  CardStyle,
  InkMode,
} from "@/contexts/SettingsContext";
import { INK_SPAWN_EVENT, INK_CLEAR_EVENT } from "@/components/AmbientInkCanvas";

const DENSITIES: { id: UISize; label: string }[] = [
  { id: "extra-small", label: "XS" },
  { id: "small", label: "S" },
  { id: "medium", label: "M" },
  { id: "large", label: "L" },
];

const CARD_STYLES: { id: CardStyle; label: string }[] = [
  { id: "melted", label: "Melted" },
  { id: "overlay", label: "Overlay" },
];

const INK_MODES: { id: InkMode; label: string }[] = [
  { id: "interactive", label: "Brush" },
  { id: "ambient", label: "Ambient" },
  { id: "off", label: "Off" },
];

export default function SettingsMenu() {
  const {
    uiSize,
    setUISize,
    cardStyle,
    setCardStyle,
    inkMode,
    setInkMode,
  } = useSettings();

  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handlePaintStroke = () => {
    if (inkMode !== "ambient") setInkMode("ambient");
    setTimeout(() => {
      window.dispatchEvent(new Event(INK_SPAWN_EVENT));
    }, 30);
  };

  const handleClearInk = () => {
    window.dispatchEvent(new Event(INK_CLEAR_EVENT));
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Appearance & Display Settings"
        title="Appearance & Display Settings"
        className={`pressable h-9 w-9 rounded-full flex items-center justify-center transition-colors ${
          open
            ? "bg-white/15 text-[#f7f4ec]"
            : "bg-white/[0.06] text-[#a5a8b8] hover:bg-white/[0.11] hover:text-[#f7f4ec]"
        }`}
      >
        <SlidersHorizontal className="w-4 h-4" />
      </button>

      {open && (
        <div className="sumi-popover absolute right-0 mt-3 w-[300px] sm:w-[320px] rounded-2xl p-4 z-50 space-y-4 stage-enter">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#a5a8b8]">
              Studio Preferences
            </span>
            <span className="text-[10px] font-mono text-[#676c82]">
              Sumi &amp; Akatsuki
            </span>
          </div>

          {/* Card Density */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#d5d8e5]">Grid Density</span>
            <div className="grid grid-cols-4 gap-1.5 bg-[#0b0d14] p-1 rounded-xl">
              {DENSITIES.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setUISize(d.id)}
                  className={`pressable py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors ${
                    uiSize === d.id
                      ? "bg-[#e63946] text-white shadow-[0_4px_14px_rgba(230,57,70,0.35)]"
                      : "text-[#969bad] hover:text-[#f7f4ec]"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Card Style */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#d5d8e5]">Poster Card Style</span>
            <div className="grid grid-cols-2 gap-1.5 bg-[#0b0d14] p-1 rounded-xl">
              {CARD_STYLES.map((cs) => (
                <button
                  key={cs.id}
                  type="button"
                  onClick={() => setCardStyle(cs.id)}
                  className={`pressable py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    cardStyle === cs.id
                      ? "bg-[#e63946] text-white shadow-[0_4px_14px_rgba(230,57,70,0.35)]"
                      : "text-[#969bad] hover:text-[#f7f4ec]"
                  }`}
                >
                  {cs.label}
                </button>
              ))}
            </div>
          </div>

          {/* Ink Brushwork FX */}
          <div className="space-y-2 pt-2 border-t border-white/[0.06]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#d5d8e5]">Ink Brushwork FX</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePaintStroke}
                  className="pressable inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.07] hover:bg-white/[0.14] text-[10.5px] font-medium text-[#f7f4ec]"
                  title="Paint a live ambient stroke"
                >
                  <Sparkles className="w-3 h-3 text-[#e63946]" />
                  Paint +
                </button>
                <button
                  type="button"
                  onClick={handleClearInk}
                  className="pressable inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-[10.5px] font-medium text-[#a5a8b8] hover:text-white"
                  title="Clear ink strokes"
                >
                  <Eraser className="w-3 h-3" />
                  Clear
                </button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 bg-[#0b0d14] p-1 rounded-xl">
              {INK_MODES.map((im) => (
                <button
                  key={im.id}
                  type="button"
                  onClick={() => setInkMode(im.id)}
                  className={`pressable py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    inkMode === im.id
                      ? "bg-[#e63946] text-white shadow-[0_4px_14px_rgba(230,57,70,0.35)]"
                      : "text-[#969bad] hover:text-[#f7f4ec]"
                  }`}
                >
                  {im.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
