"use client";

import { Suspense, useEffect, useState, useMemo, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Home,
  SlidersHorizontal,
  AlertCircle,
} from "lucide-react";
import type { Chapter, MangaDetail } from "@/types";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useSettings } from "@/contexts/SettingsContext";
import {
  getProxyImageUrl,
  refreshMangaDetails,
  fetchChapterImages,
  updateHistory,
} from "@/lib/api";
import { getSourceKey } from "@/lib/sourceUtils";
import { buildMangaViewHref, buildReaderHref } from "@/lib/routes";

function ReaderInner() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const source = getSourceKey(searchParams.get("source") || "");
  const chapterId = searchParams.get("chapter_id");
  const url = searchParams.get("url");
  const mangaId = searchParams.get("manga_id");

  const [images, setImages] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mangaData, setMangaData] = useState<MangaDetail | null>(null);
  const [allChapters, setAllChapters] = useState<Chapter[]>([]);
  const [dropdownChapters, setDropdownChapters] = useState<Chapter[]>([]);

  const { readerImageSize, setReaderImageSize } = useSettings();
  const [hudVisible, setHudVisible] = useState(true);
  const [widthPopoverOpen, setWidthPopoverOpen] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [readingProgress, setReadingProgress] = useState(0);

  // Fetch manga details for chapter navigation
  useEffect(() => {
    if (!mangaId) return;
    let cancelled = false;

    refreshMangaDetails(parseInt(mangaId, 10))
      .then((data: MangaDetail) => {
        if (cancelled) return;
        setMangaData(data);
        const sorted = [...(data.chapters || [])].sort(
          (a, b) => (parseFloat(a.number) || 0) - (parseFloat(b.number) || 0)
        );
        setAllChapters(sorted);
        setDropdownChapters([...sorted].reverse());
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [mangaId]);

  const { currentChapter, previousChapter, nextChapter } = useMemo(() => {
    if (!chapterId || allChapters.length === 0) {
      return {
        currentChapter: null,
        previousChapter: null,
        nextChapter: null,
      };
    }
    const idx = allChapters.findIndex(
      (ch) => ch.id === parseInt(chapterId, 10)
    );
    return {
      currentChapter: idx >= 0 ? allChapters[idx] : null,
      previousChapter: idx > 0 ? allChapters[idx - 1] : null,
      nextChapter:
        idx >= 0 && idx < allChapters.length - 1 ? allChapters[idx + 1] : null,
    };
  }, [allChapters, chapterId]);

  const makeChapterHref = useCallback(
    (ch: Chapter) =>
      buildReaderHref({
        source,
        chapterId: ch.id,
        url: ch.url,
        mangaId: Number(mangaId || mangaData?.id || 0),
      }),
    [source, mangaId, mangaData?.id]
  );

  const missingParams = !source || !url;

  // Load chapter images & record history
  useEffect(() => {
    if (!source || !url) return;

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const imgs: string[] = await fetchChapterImages(source, url);
        if (cancelled) return;
        setImages(Array.isArray(imgs) ? imgs : []);

        if (mangaId && chapterId) {
          updateHistory(
            parseInt(mangaId, 10),
            parseInt(chapterId, 10),
            1
          ).catch(() => {});
        }
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load chapter images."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [source, url, chapterId, mangaId]);

  // Keyboard navigation (ArrowLeft / ArrowRight)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && previousChapter) {
        router.push(makeChapterHref(previousChapter));
      } else if (e.key === "ArrowRight" && nextChapter) {
        router.push(makeChapterHref(nextChapter));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previousChapter, nextChapter, router, makeChapterHref]);

  // Scroll reading progress & active page counter
  useEffect(() => {
    const handleScroll = () => {
      const pageNodes = document.querySelectorAll<HTMLElement>(
        "[data-reader-page]"
      );
      if (pageNodes.length === 0) return;

      const winH = window.innerHeight;
      let activeIdx = 0;
      let activeFrac = 0;

      for (let i = 0; i < pageNodes.length; i++) {
        const rect = pageNodes[i].getBoundingClientRect();
        if (rect.top > winH) break;
        activeIdx = i;
        const dist = winH - rect.top;
        activeFrac = Math.max(0, Math.min(1, dist / Math.max(1, rect.height)));
      }

      const pct = ((activeIdx + activeFrac) / pageNodes.length) * 100;
      setReadingProgress(Math.min(100, Math.max(0, pct)));
      setCurrentImageIndex(activeIdx);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    const t = setTimeout(handleScroll, 120);
    return () => {
      clearTimeout(t);
      window.removeEventListener("scroll", handleScroll);
    };
  }, [images]);

  // Best-effort preload of next chapter images after 2s
  useEffect(() => {
    if (images.length === 0 || !nextChapter || !source) return;
    const timer = setTimeout(async () => {
      try {
        const nextImgs: string[] = await fetchChapterImages(
          source,
          nextChapter.url
        );
        if (Array.isArray(nextImgs)) {
          nextImgs.forEach((imgUrl) => {
            const img = new Image();
            img.src = getProxyImageUrl(imgUrl, source);
          });
        }
      } catch {
        // Best-effort only
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [images, nextChapter, source]);

  const detailsHref = mangaData
    ? buildMangaViewHref({
        source,
        mangaId: mangaData.id,
        url: mangaData.url,
      })
    : "/";

  if (missingParams || error) {
    return (
      <div className="min-h-screen bg-[#05060a] text-[#f7f4ec] flex items-center justify-center px-4">
        <div className="max-w-md text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#e63946]/15 text-[#e63946] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold">
            Failed to load chapter
          </h1>
          <p className="text-sm text-[#a5a8b8]">
            {missingParams ? "Missing chapter parameters." : error}
          </p>
          <button
            type="button"
            onClick={() => router.back()}
            className="pressable px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-sm font-semibold"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#05060a] text-[#f7f4ec] flex items-center justify-center">
        <LoadingSpinner text="Loading chapter pages..." size="lg" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#05060a] text-[#f7f4ec] relative select-none">
      {/* Solid Akane Crimson Razor Progress Hairline */}
      <div className="fixed top-0 inset-x-0 h-[2.5px] bg-white/[0.06] z-50">
        <div
          className="h-full akane-bar transition-[width] duration-100"
          style={{ width: `${readingProgress.toFixed(1)}%` }}
        />
      </div>

      {/* Floating Top Ink-Glass Capsule */}
      <div className="fixed top-4 inset-x-3 sm:inset-x-4 z-40 flex justify-center pointer-events-none">
        <div
          className={`sumi-glass rounded-full px-3 sm:px-4 py-2 flex items-center justify-between gap-2.5 max-w-3xl w-full ${
            hudVisible ? "hud-in" : "hud-out-top"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Link
              href="/"
              title="Discover"
              className="pressable w-8 h-8 rounded-full hover:bg-white/[0.1] flex items-center justify-center text-[#a5a8b8] hover:text-white shrink-0"
            >
              <Home className="w-4 h-4" />
            </Link>
            <Link
              href={detailsHref}
              className="pressable h-8 px-2.5 rounded-full hover:bg-white/[0.1] flex items-center gap-1.5 text-xs font-semibold text-[#f7f4ec] min-w-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-[110px] sm:max-w-[210px]">
                {mangaData?.title || "Back"}
              </span>
            </Link>
          </div>

          {dropdownChapters.length > 0 ? (
            <select
              value={chapterId || ""}
              onChange={(e) => {
                const hit = allChapters.find(
                  (c) => c.id === parseInt(e.target.value, 10)
                );
                if (hit) router.push(makeChapterHref(hit));
              }}
              className="bg-[#0b0d14] text-xs font-mono text-[#f7f4ec] rounded-full px-3 py-1.5 max-w-[160px] sm:max-w-[220px] truncate focus:outline-none focus:ring-1 focus:ring-[#e63946]"
            >
              {dropdownChapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.title || `Ch. ${ch.number}`}
                </option>
              ))}
            </select>
          ) : (
            <span className="font-mono text-xs text-[#cfd3e0]">
              {currentChapter ? `Ch. ${currentChapter.number}` : "Reading"}
            </span>
          )}

          {/* Width Control */}
          <div className="relative flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-2">
              <span className="font-mono text-[11px] tabular text-[#a5a8b8] w-9 text-right">
                {readerImageSize}%
              </span>
              <input
                type="range"
                min="35"
                max="100"
                value={readerImageSize}
                onChange={(e) =>
                  setReaderImageSize(parseInt(e.target.value, 10))
                }
                className="w-24"
                aria-label="Page width"
              />
            </div>
            <button
              type="button"
              onClick={() => setWidthPopoverOpen((v) => !v)}
              className="md:hidden pressable w-8 h-8 rounded-full hover:bg-white/[0.1] flex items-center justify-center text-[#cfd3e0]"
              aria-label="Page width settings"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            {widthPopoverOpen && (
              <div className="md:hidden sumi-popover absolute right-0 top-11 w-52 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#a5a8b8]">Page Width</span>
                  <span className="font-mono text-[#f7f4ec] tabular">
                    {readerImageSize}%
                  </span>
                </div>
                <input
                  type="range"
                  min="35"
                  max="100"
                  value={readerImageSize}
                  onChange={(e) =>
                    setReaderImageSize(parseInt(e.target.value, 10))
                  }
                  className="w-full"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Zero-Chrome Seamless Vertical Reading Canvas */}
      <div
        onClick={() => {
          setWidthPopoverOpen(false);
          setHudVisible((v) => !v);
        }}
        className="min-h-screen pb-36 flex flex-col items-center cursor-pointer"
      >
        {images.length > 0 ? (
          <div
            className="flex flex-col items-center w-full transition-[max-width] duration-150"
            style={{ width: `${readerImageSize}%`, maxWidth: "1100px" }}
          >
            {images.map((img, idx) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={idx}
                data-reader-page={idx}
                src={getProxyImageUrl(img, source)}
                alt={`Page ${idx + 1}`}
                loading={idx < 3 ? "eager" : "lazy"}
                decoding="async"
                className="w-full h-auto block"
              />
            ))}
          </div>
        ) : (
          <div className="py-40 text-center text-sm text-[#969bad]">
            No images available for this chapter.
          </div>
        )}

        {/* End-of-Chapter Transition */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xl px-5 pt-16 pb-10 text-center space-y-6 cursor-default"
        >
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#e63946]">
            {currentChapter
              ? `Chapter ${currentChapter.number} Complete`
              : "End of Chapter"}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4">
            {previousChapter ? (
              <Link
                href={makeChapterHref(previousChapter)}
                className="pressable px-5 h-11 rounded-full sumi-glass text-sm font-semibold text-[#cfd3e0] hover:text-white inline-flex items-center gap-1.5"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Ch. {previousChapter.number}</span>
              </Link>
            ) : (
              <span className="px-5 h-11 rounded-full bg-white/[0.04] text-sm font-medium text-[#555a6e] inline-flex items-center gap-1.5">
                <ChevronLeft className="w-4 h-4" />
                <span>First Chapter</span>
              </span>
            )}

            {nextChapter ? (
              <Link
                href={makeChapterHref(nextChapter)}
                data-ink="cta"
                data-active="true"
                className="pressable px-7 h-11 text-sm font-extrabold text-white"
              >
                <span>Next: Ch. {nextChapter.number}</span>
                <ChevronRight className="w-4 h-4" />
              </Link>
            ) : (
              <Link
                href={detailsHref}
                data-ink="cta"
                data-active="true"
                className="pressable px-7 h-11 text-sm font-extrabold text-white"
              >
                <span>Back to Series</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Floating Bottom Ink-Glass Capsule */}
      <div className="fixed bottom-5 inset-x-4 z-40 flex justify-center pointer-events-none">
        <div
          className={`sumi-glass rounded-full px-5 py-2.5 flex items-center gap-5 ${
            hudVisible ? "hud-in" : "hud-out-bottom"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {previousChapter ? (
            <Link
              href={makeChapterHref(previousChapter)}
              className="pressable text-xs font-semibold text-[#cfd3e0] hover:text-white inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </Link>
          ) : (
            <span className="text-xs font-semibold text-[#4d5266] inline-flex items-center gap-1">
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </span>
          )}

          <span className="font-mono text-xs tabular text-[#f7f4ec]">
            {images.length > 0
              ? `${String(currentImageIndex + 1).padStart(2, "0")} / ${String(
                  images.length
                ).padStart(2, "0")}`
              : "00 / 00"}
          </span>

          {nextChapter ? (
            <Link
              href={makeChapterHref(nextChapter)}
              className="pressable text-xs font-semibold text-[#cfd3e0] hover:text-white inline-flex items-center gap-1"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          ) : (
            <span className="text-xs font-semibold text-[#4d5266] inline-flex items-center gap-1">
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ReaderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#05060a] text-[#f7f4ec] flex items-center justify-center">
          <LoadingSpinner text="Preparing reader..." size="lg" />
        </div>
      }
    >
      <ReaderInner />
    </Suspense>
  );
}
