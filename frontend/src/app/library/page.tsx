"use client";

import { useState, useEffect, useMemo } from "react";
import { useSession, signIn } from "next-auth/react";
import { Search, LogIn, BookMarked } from "lucide-react";
import Navbar from "@/components/Navbar";
import AmbientInkCanvas from "@/components/AmbientInkCanvas";
import PosterCard, { getGridClasses } from "@/components/PosterCard";
import LoadingSpinner from "@/components/LoadingSpinner";
import { fetchLibrary } from "@/lib/api";
import { LibraryEntry } from "@/types";
import { useSettings } from "@/contexts/SettingsContext";
import { buildMangaViewHref } from "@/lib/routes";

const STATUS_TABS = [
  { id: "reading", label: "Reading" },
  { id: "plan_to_read", label: "Plan to Read" },
  { id: "completed", label: "Completed" },
  { id: "on_hold", label: "On Hold" },
  { id: "dropped", label: "Dropped" },
  { id: "all", label: "All" },
];

function getStatusLabel(id: string): string {
  return STATUS_TABS.find((t) => t.id === id)?.label || id;
}

export default function LibraryPage() {
  const { data: session, status: authStatus } = useSession();
  const { uiSize } = useSettings();

  const [library, setLibrary] = useState<LibraryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("reading");
  const [filterQuery, setFilterQuery] = useState("");

  useEffect(() => {
    if (authStatus !== "authenticated" || !session) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const data: LibraryEntry[] = await fetchLibrary();
        if (!cancelled && Array.isArray(data)) setLibrary(data);
      } catch {
        if (!cancelled) setLibrary([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [session, authStatus]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: library.length };
    for (const tab of STATUS_TABS) {
      if (tab.id !== "all") map[tab.id] = 0;
    }
    for (const item of library) {
      map[item.status] = (map[item.status] || 0) + 1;
    }
    return map;
  }, [library]);

  const filtered = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return library.filter((entry) => {
      if (activeTab !== "all" && entry.status !== activeTab) return false;
      if (q && !entry.manga.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [library, activeTab, filterQuery]);

  const gridClasses = getGridClasses(uiSize);

  return (
    <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec] relative pb-28 md:pb-16">
      <AmbientInkCanvas />
      <Navbar />

      <main className="relative z-[1]">
        {/* Atmospheric Sanctuary Header */}
        <section className="relative pt-24 pb-10 overflow-hidden">
          <div className="details-ink-shield absolute inset-0 z-0 pointer-events-none" />
          <div
            className="absolute inset-0 z-[1] pointer-events-none opacity-35"
            style={{
              WebkitMaskImage:
                "linear-gradient(to bottom, #000 0%, #000 45%, transparent 100%)",
              maskImage:
                "linear-gradient(to bottom, #000 0%, #000 45%, transparent 100%)",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/art/bg-loft.webp"
              alt=""
              aria-hidden="true"
              className="w-full h-full object-cover object-center"
            />
          </div>

          <div className="relative z-10 max-w-[1460px] mx-auto px-4 sm:px-7">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#e63946]">
                  Personal Sanctuary
                </p>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-display text-[#f7f4ec] mt-1">
                  My Library
                </h1>
                <p className="text-sm text-[#a5a8b8] mt-2">
                  {library.length} {library.length === 1 ? "series" : "series"} tracked across your sources
                </p>
              </div>

              {session && (
                <div className="relative w-full md:w-80">
                  <Search className="w-4 h-4 text-[#676c82] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    placeholder="Filter your library..."
                    className="w-full h-10 pl-10 pr-4 rounded-full bg-[#111420]/90 text-sm text-[#f7f4ec] placeholder:text-[#676c82] focus:outline-none focus:ring-1 focus:ring-[#e63946]/60 shadow-[inset_0_1px_0_rgba(247,244,236,0.08)]"
                  />
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="max-w-[1460px] mx-auto px-4 sm:px-7 space-y-6">
          {authStatus === "loading" || loading ? (
            <LoadingSpinner text="Loading sanctuary..." />
          ) : !session ? (
            <div className="rounded-2xl bg-[#111420]/85 p-12 text-center max-w-lg mx-auto space-y-5 mt-8">
              <div className="w-12 h-12 rounded-2xl bg-[#e63946]/15 text-[#e63946] flex items-center justify-center mx-auto">
                <BookMarked className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-xl font-bold text-[#f7f4ec]">
                  Sign in to access your Library
                </h2>
                <p className="text-sm text-[#a5a8b8]">
                  Track reading statuses, unread chapter counts, and cross-source progress across devices.
                </p>
              </div>
              <button
                type="button"
                onClick={() => signIn("google")}
                data-ink="cta"
                data-active="true"
                className="pressable px-7 h-11 text-sm font-extrabold text-white"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In with Google</span>
              </button>
            </div>
          ) : (
            <>
              {/* Sumi-e Brushstroke Status Tabs */}
              <div className="flex items-center gap-5 overflow-x-auto no-scrollbar py-3 px-3">
                {STATUS_TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-ink="filter"
                      data-active={active ? "true" : "false"}
                      onClick={() => setActiveTab(tab.id)}
                      className={`pressable px-4 py-1.5 text-sm font-bold whitespace-nowrap transition-colors ${
                        active
                          ? "text-white"
                          : "text-[#7a7f96] hover:text-[#cfd3e0]"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`font-mono text-xs tabular ${
                          active ? "text-white/85" : "text-[#676c82]"
                        }`}
                      >
                        {counts[tab.id] || 0}
                      </span>
                    </button>
                  );
                })}
              </div>

              {filtered.length === 0 ? (
                <div className="rounded-2xl bg-[#111420]/75 p-12 text-center space-y-2">
                  <p className="font-display text-lg font-bold text-[#f7f4ec]">
                    No titles in {getStatusLabel(activeTab)}
                  </p>
                  <p className="text-sm text-[#969bad]">
                    {filterQuery
                      ? "Try clearing your search filter."
                      : "Open any series and add it to your library to track it here."}
                  </p>
                </div>
              ) : (
                <div className={`poster-grid grid ${gridClasses}`}>
                  {filtered.map((entry) => {
                    const href = buildMangaViewHref({
                      source: entry.manga.source.name,
                      mangaId: entry.manga.id,
                      url: entry.manga.url,
                    });
                    const total = entry.total_chapters || 0;
                    const unread = entry.unread_chapters || 0;
                    const read = Math.max(0, total - unread);
                    const pct =
                      total > 0 ? Math.round((read / total) * 100) : null;

                    return (
                      <PosterCard
                        key={entry.id}
                        href={href}
                        title={entry.manga.title}
                        coverImage={entry.manga.cover_image}
                        source={entry.manga.source.name}
                        mangaId={entry.manga.id}
                        leftMeta={
                          total > 0 ? `${total} Ch.` : getStatusLabel(entry.status)
                        }
                        leftSubtle={unread > 0 ? `${unread} new` : undefined}
                        progressPercent={pct}
                        unreadCount={unread}
                        statusTag={
                          activeTab === "all" ? getStatusLabel(entry.status) : undefined
                        }
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
