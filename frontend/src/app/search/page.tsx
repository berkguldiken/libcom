"use client";

import { Suspense, useEffect, useState, useRef, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Search, Loader2 } from "lucide-react";
import Navbar from "@/components/Navbar";
import AmbientInkCanvas from "@/components/AmbientInkCanvas";
import PosterCard, { getGridClasses } from "@/components/PosterCard";
import LoadingSpinner from "@/components/LoadingSpinner";
import { fetchSources } from "@/lib/api";
import { getLockdownToken } from "@/contexts/LockdownContext";
import { useSettings } from "@/contexts/SettingsContext";
import { buildMangaViewHref } from "@/lib/routes";
import type { Source } from "@/types";

interface SearchResultItem {
  id: number;
  title: string;
  cover_image: string | null;
  url: string;
  source: { name: string };
  author: string | null;
  status: string | null;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

function SearchInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const query = searchParams.get("q") || "";
  const { uiSize } = useSettings();

  const [inputVal, setInputVal] = useState(query);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [sourcesCompleted, setSourcesCompleted] = useState(0);
  const [totalSources, setTotalSources] = useState<number>(0);

  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    setInputVal(query);
  }, [query]);

  // Derive active source count dynamically from backend /sources registry
  useEffect(() => {
    fetchSources()
      .then((list: Source[]) => {
        if (Array.isArray(list)) {
          setTotalSources(list.filter((s) => s.is_active !== false).length);
        }
      })
      .catch(() => {});
  }, []);

  const startStreamingSearch = useCallback((q: string) => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }

    setResults([]);
    setIsSearching(true);
    setSourcesCompleted(0);

    const lockdownToken = getLockdownToken() || "";
    const es = new EventSource(
      `${API_BASE}/manga/search/stream?q=${encodeURIComponent(
        q
      )}&token=${encodeURIComponent(lockdownToken)}`
    );
    eventSourceRef.current = es;

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.done) {
          setIsSearching(false);
          es.close();
          return;
        }
        if (Array.isArray(data.results) && data.results.length > 0) {
          const incoming = data.results as SearchResultItem[];
          setResults((prev) => {
            const existingIds = new Set(prev.map((item) => item.id));
            const added: SearchResultItem[] = [];
            for (const r of incoming) {
              if (!existingIds.has(r.id)) {
                existingIds.add(r.id);
                added.push(r);
              }
            }
            return added.length > 0 ? [...prev, ...added] : prev;
          });
        }
        setSourcesCompleted((prev) => prev + 1);
      } catch {
        // Ignore malformed SSE chunk
      }
    };

    es.onerror = () => {
      setIsSearching(false);
      es.close();
    };
  }, []);

  useEffect(() => {
    if (query.trim()) {
      startStreamingSearch(query.trim());
    } else {
      setResults([]);
      setIsSearching(false);
    }
    return () => {
      eventSourceRef.current?.close();
    };
  }, [query, startStreamingSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputVal.trim();
    if (!trimmed) return;
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const progressPct =
    totalSources > 0
      ? Math.min(100, Math.round((sourcesCompleted / totalSources) * 100))
      : isSearching
      ? 40
      : 100;

  const gridClasses = getGridClasses(uiSize);

  return (
    <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec] relative pb-28 md:pb-16">
      <AmbientInkCanvas />
      <Navbar />

      <main className="relative z-[1] max-w-[1460px] mx-auto px-4 sm:px-7 pt-24 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#e63946]">
              Live Multi-Source Search
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-display text-[#f7f4ec] mt-1">
              {query ? `“${query}”` : "Search Catalog"}
            </h1>
            {query && (
              <p className="text-xs font-mono text-[#969bad] mt-2 tabular">
                {isSearching
                  ? `Scanning sources (${sourcesCompleted}${
                      totalSources > 0 ? ` / ${totalSources}` : ""
                    }) · ${results.length} found`
                  : `${results.length} result${
                      results.length === 1 ? "" : "s"
                    } across active sources`}
              </p>
            )}
          </div>

          <form onSubmit={handleSubmit} className="relative w-full md:w-96">
            <Search className="w-4 h-4 text-[#e63946] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder="Search manga, manhwa, manhua..."
              className="w-full h-11 pl-10 pr-24 rounded-full bg-[#111420]/90 text-sm text-[#f7f4ec] placeholder:text-[#676c82] focus:outline-none focus:ring-1 focus:ring-[#e63946]/60 shadow-[inset_0_1px_0_rgba(247,244,236,0.08)]"
            />
            <button
              type="submit"
              className="pressable absolute right-1.5 top-1.5 h-8 px-4 rounded-full bg-[#e63946] text-xs font-bold text-white"
            >
              Search
            </button>
          </form>
        </div>

        {/* Live SSE Streaming Progress Bar */}
        {isSearching && (
          <div className="rounded-xl bg-[#111420]/85 px-4 py-3 flex items-center gap-3">
            <Loader2 className="w-4 h-4 text-[#e63946] animate-spin shrink-0" />
            <div className="flex-1 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#cfd3e0]">
                <span>Streaming results as each source responds...</span>
                <span className="font-mono tabular text-[#969bad]">
                  {sourcesCompleted}
                  {totalSources > 0 ? ` / ${totalSources}` : ""}
                </span>
              </div>
              <div className="h-[4px] w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full akane-bar transition-all duration-300"
                  style={{ width: `${Math.max(12, progressPct)}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {!query ? (
          <div className="rounded-2xl bg-[#111420]/75 p-12 text-center text-sm text-[#969bad]">
            Enter a title above or press <kbd className="font-mono px-1.5 py-0.5 rounded bg-white/10 text-[#f7f4ec]">⌘K</kbd> from anywhere to search.
          </div>
        ) : !isSearching && results.length === 0 ? (
          <div className="rounded-2xl bg-[#111420]/75 p-12 text-center space-y-2">
            <p className="font-display text-lg font-bold text-[#f7f4ec]">
              No matches found for &ldquo;{query}&rdquo;
            </p>
            <p className="text-sm text-[#969bad]">
              Try a shorter keyword or alternate spelling.
            </p>
          </div>
        ) : (
          <div className={`poster-grid grid ${gridClasses}`}>
            {results.map((manga) => {
              const href = buildMangaViewHref({
                source: manga.source.name,
                mangaId: manga.id,
                url: manga.url,
              });
              return (
                <PosterCard
                  key={manga.id}
                  href={href}
                  title={manga.title}
                  coverImage={manga.cover_image}
                  source={manga.source.name}
                  mangaId={manga.id}
                  leftMeta={manga.status || "Series"}
                />
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec] pt-36">
          <LoadingSpinner text="Loading search..." size="lg" />
        </div>
      }
    >
      <SearchInner />
    </Suspense>
  );
}
