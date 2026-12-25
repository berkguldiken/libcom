"use client";

import { useState, useEffect } from "react";
import { getProxyImageUrl } from "@/lib/api";

const FALLBACK_SVG =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#171b2c"/>
          <stop offset="100%" stop-color="#0b0d14"/>
        </linearGradient>
      </defs>
      <rect width="300" height="420" fill="url(#g)"/>
      <circle cx="150" cy="185" r="44" fill="none" stroke="rgba(230,57,70,0.35)" stroke-width="3"/>
      <text x="150" y="198" text-anchor="middle" font-family="Georgia,serif" font-size="38" fill="rgba(247,244,236,0.28)">墨</text>
      <text x="150" y="264" text-anchor="middle" font-family="sans-serif" font-size="13" letter-spacing="3" fill="rgba(165,168,184,0.45)">LIBCOM</text>
    </svg>`
  );

export interface MangaCoverProps {
  src?: string | null;
  source?: string;
  mangaId?: number;
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
}

export function resolveCoverSrc(
  src?: string | null,
  source?: string,
  mangaId?: number
): string {
  if (!src) return FALLBACK_SVG;
  if (src.startsWith("/") || src.startsWith("data:")) return src;
  if (source) {
    return getProxyImageUrl(src, source, mangaId);
  }
  return src;
}

export default function MangaCover({
  src,
  source,
  mangaId,
  alt,
  className = "",
  loading = "lazy",
}: MangaCoverProps) {
  const resolved = resolveCoverSrc(src, source, mangaId);
  const [imgSrc, setImgSrc] = useState(resolved);

  useEffect(() => {
    setImgSrc(resolved);
  }, [resolved]);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={imgSrc}
      alt={alt}
      loading={loading}
      decoding="async"
      onError={() => {
        if (imgSrc !== FALLBACK_SVG) {
          setImgSrc(FALLBACK_SVG);
        }
      }}
      className={className}
    />
  );
}
