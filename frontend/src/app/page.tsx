"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { RefreshCw, ArrowRight } from "lucide-react";
import Navbar from "@/components/Navbar";
import AmbientInkCanvas from "@/components/AmbientInkCanvas";
import DiscoverHero from "@/components/DiscoverHero";
import PosterCard, { getGridClasses } from "@/components/PosterCard";
import LoadingSpinner from "@/components/LoadingSpinner";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  fetchLatestUpdates,
  fetchHistory,
  fetchLibraryUpdates,
  fetchSources,
  deleteHistory,
  LibraryUpdate,
} from "@/lib/api";
import { LatestUpdate, HistoryEntry, Source } from "@/types";
import { useSettings } from "@/contexts/SettingsContext";
import { formatRelativeTime, formatChapterShort } from "@/lib/timeUtils";
import { getSourceAlias, getSourceKey } from "@/lib/sourceUtils";
import { buildMangaViewHref, buildReaderHref } from "@/lib/routes";

type ShelfTab = "continue" | "updates";

export default function DiscoverPage() {
  const { data: session } = useSession();
  const { uiSize } = useSettings();

  const [sources, setSources] = useState<Source[]>([]);
  const [selectedSource, setSelectedSource] = useState<string>("all");

  const [latestUpdates, setLatestUpdates] = useState<LatestUpdate[]>([]);
  const [loadingLatest, setLoadingLatest] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [offset, setOffset] = useState(0);

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [libraryUpdates, setLibraryUpdates] = useState<LibraryUpdate[]>([]);
  const [shelfTab, setShelfTab] = useState<ShelfTab>("continue");
  const [refreshingUpdates, setRefreshingUpdates] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HistoryEntry | null>(null);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const LIMIT = 24;

  // Load active sources dynamically from backend registry
  useEffect(() => {
    fetchSources()
      .then((list: Source[]) => {
        if (Array.isArray(list)) {
          setSources(list.filter((s) => s.is_active !== false));
        }
      })
      .catch(() => {
        setSources([]);
      });
  }, []);

  // Load reading history & followed updates when authenticated
  useEffect(() => {
    if (!session) {
      setHistory([]);
      setLibraryUpdates([]);
      return;
    }

    fetchHistory(12, 0)
      .then((data: HistoryEntry[]) => {
        if (Array.isArray(data)) setHistory(data);
      })
      .catch(() => {});

    fetchLibraryUpdates(18, false)
      .then((data: LibraryUpdate[]) => {
        if (Array.isArray(data)) setLibraryUpdates(data);
      })
      .catch(() => {});
  }, [session]);

  const loadLatest = useCallback(
    async (sourceKey: string, nextOffset: number, append: boolean) => {
      try {
        if (append) setLoadingMore(true);
        else setLoadingLatest(true);

        const data: LatestUpdate[] = await fetchLatestUpdates(
          sourceKey === "all" ? undefined : sourceKey,
          nextOffset,
          LIMIT
        );

        const items = Array.isArray(data) ? data : [];
        setLatestUpdates((prev) => {
          if (!append) return items;
          const seen = new Set(prev.map((m) => m.title.toLowerCase()));
          const merged = [...prev];
          for (const item of items) {
            if (!seen.has(item.title.toLowerCase())) {
              seen.add(item.title.toLowerCase());
              merged.push(item);
            }
          }
          return merged;
        });
        setHasMore(items.length >= LIMIT);
        setOffset(nextOffset + items.length);
      } catch {
        if (!append) setLatestUpdates([]);
        setHasMore(false);
      } finally {
        setLoadingLatest(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    setOffset(0);
    setHasMore(true);
    loadLatest(selectedSource, 0, false);
  }, [selectedSource, loadLatest]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loadingLatest || loadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadLatest(selectedSource, offset, true);
        }
      },
      { rootMargin: "420px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadingLatest, loadingMore, offset, selectedSource, loadLatest]);

  const handleRefreshLibraryUpdates = async () => {
    if (refreshingUpdates) return;
    setRefreshingUpdates(true);
    try {
      const data = await fetchLibraryUpdates(18, true);
      if (Array.isArray(data)) setLibraryUpdates(data);
    } finally {
      setRefreshingUpdates(false);
    }
  };

  const handleConfirmDeleteHistory = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    setHistory((prev) => prev.filter((item) => item.id !== id));
    try {
      await deleteHistory(id);
    } catch {
      fetchHistory(12, 0)
        .then((data: HistoryEntry[]) => {
          if (Array.isArray(data)) setHistory(data);
        })
        .catch(() => {});
    }
  };

  const showPersonalShelf = Boolean(session) && (history.length > 0 || libraryUpdates.length > 0);
  const gridClasses = getGridClasses(uiSize);

  return (
    <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec] relative pb-28 md:pb-16">
      <AmbientInkCanvas />
      <Navbar />

      <main className="relative z-[1]">
        {/* Hybrid Hero Stage */}
        <DiscoverHero history={history} sourceCount={sources.length || undefined} />

        <div className="max-w-[1460px] mx-auto px-4 sm:px-7 space-y-14 mt-6">
          {/* Personal Shelf: Continue Reading / Followed Updates */}
          {showPersonalShelf && (
            <section className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-6 px-2">
                  <button
                    type="button"
                    data-ink="tab"
                    data-active={shelfTab === "continue" ? "true" : "false"}
                    onClick={() => setShelfTab("continue")}
                    className={`pressable px-3 py-1.5 font-display text-lg sm:text-xl font-extrabold tracking-tight ${
                      shelfTab === "continue"
                        ? "text-white"
                        : "text-[#676c82] hover:text-[#cfd3e0]"
                    }`}
                  >
                    Continue Reading
                  </button>

                  <button
                    type="button"
                    data-ink="tab"
                    data-active={shelfTab === "updates" ? "true" : "false"}
                    onClick={() => setShelfTab("updates")}
                    className={`pressable px-3 py-1.5 font-display text-lg sm:text-xl font-extrabold tracking-tight ${
                      shelfTab === "updates"
                        ? "text-white"
                        : "text-[#676c82] hover:text-[#cfd3e0]"
                    }`}
                  >
                    <span>Followed Updates</span>
                    {libraryUpdates.length > 0 && (
                      <span className="ml-1.5 font-mono text-xs px-1.5 py-0.5 rounded-full bg-white/15 text-white tabular">
                        {libraryUpdates.length}
                      </span>
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  {shelfTab === "updates" && (
                    <button
                      type="button"
                      onClick={handleRefreshLibraryUpdates}
                      disabled={refreshingUpdates}
                      className="pressable inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-[#cfd3e0]"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-[#e63946] ${
                          refreshingUpdates ? "animate-spin" : ""
                        }`}
                      />
                      <span>{refreshingUpdates ? "Checking..." : "Refresh"}</span>
                    </button>
                  )}

                  <Link
                    href={shelfTab === "continue" ? "/history" : "/library"}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#a5a8b8] hover:text-[#f7f4ec] transition-colors"
                  >
                    <span>View All</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>

              {shelfTab === "continue" ? (
                history.length > 0 ? (
                  <div className={`poster-grid grid ${gridClasses}`}>
                    {history.slice(0, 6).map((entry) => {
                      const pct =
                        entry.total_pages > 0
                          ? Math.round((entry.page / entry.total_pages) * 100)
                          : 20;
                      const href = buildMangaViewHref({
                        source: entry.manga.source.name,
                        mangaId: entry.manga.id,
                        url: entry.manga.url,
                        scrollToChapterId: entry.chapter.id,
                      });
                      return (
                        <PosterCard
                          key={entry.id}
                          href={href}
                          title={entry.manga.title}
                          coverImage={entry.manga.cover_image}
                          source={entry.manga.source.name}
                          mangaId={entry.manga.id}
                          leftMeta={`Ch. ${entry.chapter.number}`}
                          leftSubtle={`${pct}%`}
                          progressPercent={pct}
                          onDelete={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setDeleteTarget(entry);
                          }}
                          deleteTitle="Remove from history"
                        />
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#111420]/70 p-8 text-center text-sm text-[#a5a8b8]">
                    Your recently read chapters will appear here.
                  </div>
                )
              ) : libraryUpdates.length > 0 ? (
                <div className={`poster-grid grid ${gridClasses}`}>
                  {libraryUpdates.slice(0, 12).map((item) => {
                    const newest = item.unread_chapters[0];
                    const href = newest
                      ? buildReaderHref({
                          source: item.manga.source.name,
                          chapterId: newest.id,
                          url: newest.url,
                          mangaId: item.manga.id,
                        })
                      : buildMangaViewHref({
                          source: item.manga.source.name,
                          mangaId: item.manga.id,
                          url: item.manga.url,
                        });
                    return (
                      <PosterCard
                        key={item.manga.id}
                        href={href}
                        title={item.manga.title}
                        coverImage={item.manga.cover_image}
                        source={item.manga.source.name}
                        mangaId={item.manga.id}
                        leftMeta={newest ? formatChapterShort(newest.number) : "New"}
                        dateLabel={
                          newest?.published_at
                            ? formatRelativeTime(newest.published_at)
                            : undefined
                        }
                        unreadCount={item.unread_count}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl bg-[#111420]/70 p-8 text-center text-sm text-[#a5a8b8]">
                  You&apos;re all caught up on your followed library!
                </div>
              )}
            </section>
          )}

          {/* Latest Updates across all active sources */}
          <section id="latest-updates" className="space-y-6 scroll-mt-24">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#e63946]">
                  Live Feed
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-display text-[#f7f4ec] mt-1">
                  Latest Releases
                </h2>
              </div>

              {/* Dynamic Source Filter Pills */}
              <div className="flex items-center gap-4 overflow-x-auto no-scrollbar py-2 px-3">
                <button
                  type="button"
                  data-ink="filter"
                  data-active={selectedSource === "all" ? "true" : "false"}
                  onClick={() => setSelectedSource("all")}
                  className={`pressable px-3.5 py-1 text-sm font-bold whitespace-nowrap ${
                    selectedSource === "all"
                      ? "text-white"
                      : "text-[#868ba0] hover:text-[#f7f4ec]"
                  }`}
                >
                  All Sources
                </button>
                {sources.map((src) => {
                  const key = getSourceKey(src.name);
                  const active = selectedSource === key;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      data-ink="filter"
                      data-active={active ? "true" : "false"}
                      onClick={() => setSelectedSource(key)}
                      className={`pressable px-3.5 py-1 text-sm font-bold whitespace-nowrap ${
                        active
                          ? "text-white"
                          : "text-[#868ba0] hover:text-[#f7f4ec]"
                      }`}
                    >
                      {getSourceAlias(src.name)}
                    </button>
                  );
                })}
              </div>
            </div>

            {loadingLatest ? (
              <div className={`poster-grid grid ${gridClasses}`}>
                {Array.from({ length: 12 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-xl overflow-hidden bg-[#111420] animate-pulse"
                  >
                    <div className="aspect-[2/2.75] bg-white/[0.04]" />
                    <div className="p-3.5 space-y-2">
                      <div className="h-4 w-4/5 rounded bg-white/[0.06]" />
                      <div className="h-3 w-1/2 rounded bg-white/[0.04]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : latestUpdates.length === 0 ? (
              <div className="rounded-2xl bg-[#111420]/80 p-12 text-center space-y-2">
                <p className="font-display text-lg font-bold text-[#f7f4ec]">
                  No releases found right now
                </p>
                <p className="text-sm text-[#969bad]">
                  Try switching sources or check back in a moment.
                </p>
              </div>
            ) : (
              <>
                <div className={`poster-grid grid ${gridClasses}`}>
                  {latestUpdates.map((item, idx) => {
                    const primary = item.updates?.[0];
                    if (!primary) return null;
                    const href = buildMangaViewHref({
                      source: primary.source,
                      mangaId: primary.manga_id,
                      url: primary.url,
                    });
                    const chapterLabel = formatChapterShort(primary.latest_chapter);

                    return (
                      <PosterCard
                        key={`${primary.manga_id || primary.url}-${idx}`}
                        href={href}
                        title={item.title}
                        coverImage={item.cover_image}
                        source={primary.source}
                        mangaId={primary.manga_id}
                        leftMeta={chapterLabel}
                        dateLabel={formatRelativeTime(primary.published_at)}
                      />
                    );
                  })}
                </div>

                {/* Infinite Scroll Sentinel */}
                <div ref={sentinelRef} className="pt-4">
                  {loadingMore && <LoadingSpinner text="Loading more releases..." />}
                  {!hasMore && latestUpdates.length > 0 && (
                    <p className="text-center text-xs font-mono uppercase tracking-[0.14em] text-[#676c82] py-4">
                      End of feed
                    </p>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove from Reading History?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.manga.title}" from your reading history? Your library status won't be affected.`
            : ""
        }
        confirmLabel="Remove"
        onConfirm={handleConfirmDeleteHistory}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
