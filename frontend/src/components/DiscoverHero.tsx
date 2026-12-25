"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { BookOpen, Info, ChevronRight } from "lucide-react";
import { HistoryEntry } from "@/types";
import { buildMangaViewHref, buildReaderHref } from "@/lib/routes";
import { resolveCoverSrc } from "@/components/MangaCover";
import SourceDot from "@/components/SourceDot";

interface GenreSlide {
  id: string;
  label: string;
  kanji: string;
  tagline: string;
  src: string;
}

const GENRE_SLIDES: GenreSlide[] = [
  {
    id: "murim",
    label: "Murim & Martial Ink",
    kanji: "武林",
    tagline: "Blade arts, ancient sects, and ink-drenched cultivation epics.",
    src: "/art/hero-murim.webp",
  },
  {
    id: "hunter",
    label: "Tower & Hunter",
    kanji: "狩人",
    tagline: "Dungeons, awakenings, and relentless ascension across every source.",
    src: "/art/hero-hunter.webp",
  },
  {
    id: "samurai",
    label: "Ronin & Steel",
    kanji: "侍道",
    tagline: "Crimson snow, quiet duels, and razor-sharp panels.",
    src: "/art/hero-samurai.webp",
  },
  {
    id: "fantasy",
    label: "High Fantasy",
    kanji: "幻想",
    tagline: "Arcane realms, forgotten empires, and grand journeys.",
    src: "/art/hero-fantasy.webp",
  },
  {
    id: "cyberpunk",
    label: "Neon Noir",
    kanji: "電脳",
    tagline: "Rain-slick skylines, synth-lit alleys, and futuristic thrillers.",
    src: "/art/hero-cyberpunk.webp",
  },
  {
    id: "sliceoflife",
    label: "Twilight & Slice of Life",
    kanji: "黄昏",
    tagline: "Golden hour quiet, everyday warmth, and unforgettable characters.",
    src: "/art/hero-sliceoflife.webp",
  },
];

interface DiscoverHeroProps {
  history: HistoryEntry[];
  sourceCount?: number;
}

export default function DiscoverHero({
  history,
  sourceCount,
}: DiscoverHeroProps) {
  const { data: session } = useSession();

  const resumeItems = useMemo(() => history.slice(0, 6), [history]);
  const showResumeMode = resumeItems.length > 0 && Boolean(session);

  const [brandIdx, setBrandIdx] = useState(0);
  const [resumeIdx, setResumeIdx] = useState(0);

  const activeBrandIdx = brandIdx;
  const activeResumeIdx =
    resumeItems.length > 0 ? resumeIdx % resumeItems.length : 0;

  useEffect(() => {
    if (showResumeMode) {
      if (resumeItems.length <= 1) return;
      const timer = setInterval(() => {
        setResumeIdx((prev) => (prev + 1) % resumeItems.length);
      }, 8500);
      return () => clearInterval(timer);
    }

    const timer = setInterval(() => {
      setBrandIdx((prev) => (prev + 1) % GENRE_SLIDES.length);
    }, 8500);
    return () => clearInterval(timer);
  }, [showResumeMode, resumeItems.length]);

  if (showResumeMode) {
    const activeEntry = resumeItems[activeResumeIdx];
    const manga = activeEntry.manga;
    const chapter = activeEntry.chapter;
    const currentNum = parseFloat(chapter.number);
    const latestStr = activeEntry.latest_chapter_number || null;
    const latestNum = latestStr ? parseFloat(latestStr) : NaN;
    const hasLatest = Boolean(latestStr) && !Number.isNaN(latestNum) && latestNum > 0;
    const isCaughtUp =
      hasLatest && !Number.isNaN(currentNum) && currentNum >= latestNum;

    let pct = 25;
    if (hasLatest && !Number.isNaN(currentNum) && latestNum > 0) {
      pct = Math.min(100, Math.max(4, Math.round((currentNum / latestNum) * 100)));
    } else if (activeEntry.total_pages > 0) {
      pct = Math.min(
        100,
        Math.max(4, Math.round((activeEntry.page / activeEntry.total_pages) * 100))
      );
    }

    const readerHref = buildReaderHref({
      source: manga.source.name,
      chapterId: chapter.id,
      url: chapter.url,
      mangaId: manga.id,
    });

    const detailsHref = buildMangaViewHref({
      source: manga.source.name,
      mangaId: manga.id,
      url: manga.url,
    });

    return (
      <section
        id="hero-stage"
        className="relative w-full overflow-hidden z-[1] select-none"
      >
        {/* Solid Sumi ink shield prevents background WebGL strokes from bleeding into hero art */}
        <div className="hero-ink-shield absolute inset-0 z-0 pointer-events-none" />

        {/* Flush-right seamless portrait cover melt + aura */}
        <div className="hero-art-shell absolute inset-0 z-[1] pointer-events-none">
          <div className="hero-cinematic-stage">
            {resumeItems.map((entry, idx) => {
              const src = resolveCoverSrc(
                entry.manga.cover_image,
                entry.manga.source.name,
                entry.manga.id
              );
              const active = idx === activeResumeIdx;
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={`aura-${entry.id}`}
                  src={src}
                  alt=""
                  aria-hidden="true"
                  className={`hero-cover-aura-img ${active ? "is-active" : ""}`}
                />
              );
            })}
            <div className="hero-cover-embed-wrap">
              {resumeItems.map((entry, idx) => {
                const src = resolveCoverSrc(
                  entry.manga.cover_image,
                  entry.manga.source.name,
                  entry.manga.id
                );
                const active = idx === activeResumeIdx;
                return (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={`cover-${entry.id}`}
                    src={src}
                    alt={entry.manga.title}
                    className={`hero-cover-embed-img ${active ? "is-active" : ""}`}
                  />
                );
              })}
            </div>
          </div>
          {/* Soft left readability vignette */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, #0b0d14 0%, rgba(11,13,20,0.92) 34%, rgba(11,13,20,0.44) 60%, rgba(11,13,20,0.06) 100%)",
            }}
          />
        </div>

        {/* Left Editorial Foreground */}
        <div className="relative z-10 max-w-[1460px] mx-auto h-full px-5 sm:px-8 pt-24 pb-12 flex flex-col justify-end">
          <div className="max-w-2xl space-y-5">
            <div className="inline-flex items-center gap-2.5 text-xs font-mono uppercase tracking-[0.16em] text-[#e63946]">
              <span className="w-2 h-2 rounded-full bg-[#e63946] shadow-[0_0_10px_#e63946]" />
              <span>Pick Up Where You Left Off</span>
              <span className="text-[#676c82]">·</span>
              <SourceDot
                source={manga.source.name}
                className="text-[#cfd3e0] normal-case tracking-normal font-sans text-xs"
              />
            </div>

            <h1 className="font-display font-extrabold text-3xl sm:text-5xl lg:text-[54px] leading-[1.06] tracking-display text-[#f7f4ec] line-clamp-2 drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]">
              {manga.title}
            </h1>

            <div className="space-y-2.5 max-w-md">
              <div className="flex items-center justify-between gap-3 text-xs sm:text-sm font-mono tabular text-[#cfd3e0]">
                <span className="inline-flex items-center gap-2 min-w-0 truncate">
                  <span className="text-[#f7f4ec] font-semibold">
                    Ch. {chapter.number}
                  </span>
                  {hasLatest && (
                    <>
                      <span className="text-[#676c82]">·</span>
                      {isCaughtUp ? (
                        <span className="text-[#4ade80]">Caught up</span>
                      ) : (
                        <span className="text-[#a5a8b8]">
                          Latest Ch. {latestStr}
                        </span>
                      )}
                    </>
                  )}
                </span>
                <span className="text-[#a5a8b8] shrink-0">
                  {hasLatest
                    ? `${pct}%`
                    : activeEntry.total_pages > 0
                    ? `Page ${activeEntry.page} / ${activeEntry.total_pages}`
                    : `Page ${activeEntry.page}`}
                </span>
              </div>
              <div className="h-[5px] w-full rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full rounded-full akane-bar transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-2">
              <Link
                href={readerHref}
                data-ink="cta"
                data-active="true"
                className="pressable px-7 h-12 text-[15px] font-extrabold text-white"
              >
                <BookOpen className="w-4 h-4" />
                <span>Resume Ch. {chapter.number}</span>
              </Link>

              <Link
                href={detailsHref}
                className="pressable inline-flex items-center gap-2 px-5 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-sm font-semibold text-[#f7f4ec]"
              >
                <Info className="w-4 h-4 text-[#a5a8b8]" />
                <span>Details</span>
              </Link>
            </div>

            {/* Rotation Indicators */}
            {resumeItems.length > 1 && (
              <div className="flex items-center gap-2 pt-3">
                {resumeItems.map((entry, idx) => {
                  const active = idx === activeResumeIdx;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setResumeIdx(idx)}
                      aria-label={`Show ${entry.manga.title}`}
                      className={`relative h-1.5 rounded-full overflow-hidden transition-all duration-300 ${
                        active
                          ? "w-10 bg-white/20"
                          : "w-3.5 bg-white/15 hover:bg-white/30"
                      }`}
                    >
                      {active && (
                        <span
                          key={`rtimer-${activeResumeIdx}`}
                          className="hero-timer-bar absolute inset-0 bg-[#e63946] rounded-full"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  // Option 1 · Brand Showcase (Default when logged out or no history)
  const currentGenre = GENRE_SLIDES[activeBrandIdx] || GENRE_SLIDES[0];

  return (
    <section
      id="hero-stage"
      className="relative w-full overflow-hidden z-[1] select-none"
    >
      <div className="hero-ink-shield absolute inset-0 z-0 pointer-events-none" />

      {/* Flush-right widescreen anime/manhwa genre art carousel */}
      <div className="hero-art-shell absolute inset-0 z-[1] pointer-events-none">
        <div className="hero-cinematic-stage">
          <div className="hero-art-fade">
            {GENRE_SLIDES.map((slide, idx) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={slide.id}
                src={slide.src}
                alt={slide.label}
                className={`hero-art-layer ${
                  idx === activeBrandIdx ? "is-active" : ""
                }`}
              />
            ))}
          </div>
        </div>
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, #0b0d14 0%, rgba(11,13,20,0.88) 28%, rgba(11,13,20,0.28) 54%, rgba(11,13,20,0) 80%)",
          }}
        />
      </div>

      {/* Subtle vertical kanji stamp */}
      <div className="hidden lg:block vertical-kanji absolute right-8 top-28 z-[2] text-6xl font-bold text-[#f7f4ec]/[0.06] tracking-widest">
        {currentGenre.kanji}
      </div>

      {/* Left Brand Stage */}
      <div className="relative z-10 max-w-[1460px] mx-auto h-full px-5 sm:px-8 pt-24 pb-12 flex flex-col justify-center">
        <div className="max-w-xl space-y-6">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo_192.png"
              alt="Libcom Logo"
              className="hero-logo-glow w-16 h-16 sm:w-20 sm:h-20 object-contain shrink-0"
            />
            <div>
              <div className="font-display font-extrabold text-4xl sm:text-5xl lg:text-6xl tracking-[0.04em] text-[#f7f4ec] leading-none">
                LIBCOM
              </div>
              <p className="mt-1.5 text-xs sm:text-sm font-mono uppercase tracking-[0.18em] text-[#e63946]">
                {sourceCount
                  ? `${sourceCount} Live Sources · Unified Sanctuary`
                  : "Multi-Source Manga & Manhwa Sanctuary"}
              </p>
            </div>
          </div>

          <p className="text-base sm:text-lg text-[#cfd3e0] leading-relaxed max-w-md">
            {currentGenre.tagline}
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <a
              href="#latest-updates"
              data-ink="cta"
              data-active="true"
              className="pressable px-7 h-12 text-[15px] font-extrabold text-white"
            >
              <span>Explore Latest</span>
              <ChevronRight className="w-4 h-4" />
            </a>
            <Link
              href="/recommended"
              className="pressable inline-flex items-center gap-2 px-5 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-sm font-semibold text-[#f7f4ec]"
            >
              <span>Circle Picks</span>
            </Link>
          </div>

          {/* Genre Slide Indicators */}
          <div className="pt-4 space-y-2">
            <div className="flex items-center gap-2">
              {GENRE_SLIDES.map((slide, idx) => {
                const active = idx === activeBrandIdx;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setBrandIdx(idx)}
                    aria-label={slide.label}
                    title={slide.label}
                    className={`relative h-1.5 rounded-full overflow-hidden transition-all duration-300 ${
                      active
                        ? "w-10 bg-white/20"
                        : "w-3.5 bg-white/15 hover:bg-white/30"
                    }`}
                  >
                    {active && (
                      <span
                        key={`btimer-${activeBrandIdx}`}
                        className="hero-timer-bar absolute inset-0 bg-[#e63946] rounded-full"
                      />
                    )}
                  </button>
                );
              })}
              <span className="ml-2 text-xs font-mono text-[#969bad]">
                {currentGenre.label}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
