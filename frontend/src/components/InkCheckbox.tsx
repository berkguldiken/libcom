"use client";

import React from "react";

interface InkCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  badge?: string;
  description?: string;
  className?: string;
}

export default function InkCheckbox({
  checked,
  onChange,
  label,
  badge,
  description,
  className = "",
}: InkCheckboxProps) {
  return (
    <label
      className={`group inline-flex items-start gap-3 cursor-pointer select-none ${className}`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only peer"
      />

      {/* Custom Sumi-e Ink Seal Checkbox */}
      <span
        aria-hidden="true"
        className={`relative mt-0.5 w-5 h-5 rounded-[6px] shrink-0 flex items-center justify-center transition-all duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-[#e63946]/70 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#0b0d14] ${
          checked
            ? "bg-gradient-to-br from-[#a81c2c] via-[#e63946] to-[#ff5c6a] shadow-[0_0_14px_rgba(230,57,70,0.48),inset_0_1px_0_rgba(255,255,255,0.28)] scale-[1.02]"
            : "bg-[#151929] shadow-[inset_0_0_0_1.5px_rgba(247,244,236,0.16)] group-hover:bg-[#1b2034] group-hover:shadow-[inset_0_0_0_1.5px_rgba(230,57,70,0.45)]"
        }`}
      >
        {/* Subtle calligraphic brush-stroke checkmark */}
        <svg
          viewBox="0 0 20 20"
          fill="none"
          className={`w-3.5 h-3.5 transition-opacity duration-150 ${
            checked ? "opacity-100" : "opacity-0"
          }`}
        >
          <path
            d="M3.5 10.6C5.6 12.1 7.2 13.7 8.4 15.1C10.5 11.4 13.4 7.7 16.8 4.8"
            stroke="#fffaf3"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={checked ? "ink-check-draw" : ""}
          />
        </svg>
      </span>

      <span className="flex flex-col min-w-0">
        <span className="inline-flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#e3e6f2] group-hover:text-white transition-colors leading-snug">
          <span>{label}</span>
          {badge && (
            <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded-md bg-white/[0.06] text-[#9ea3b8]">
              {badge}
            </span>
          )}
        </span>
        {description && (
          <span className="text-[11.5px] text-[#7c8299] leading-snug mt-0.5">
            {description}
          </span>
        )}
      </span>
    </label>
  );
}
