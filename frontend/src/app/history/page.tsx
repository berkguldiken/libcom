"use client";

import { useState, useEffect, useMemo } from "react";
import { useSession, signIn } from "next-auth/react";
import { Clock, LogIn } from "lucide-react";
import Navbar from "@/components/Navbar";
import AmbientInkCanvas from "@/components/AmbientInkCanvas";
import PosterCard, { getGridClasses } from "@/components/PosterCard";
import LoadingSpinner from "@/components/LoadingSpinner";
import ConfirmDialog from "@/components/ConfirmDialog";
import { fetchHistory, deleteHistory } from "@/lib/api";
import { HistoryEntry } from "@/types";
import { useSettings } from "@/contexts/SettingsContext";
import { formatRelativeTime, formatChapterShort } from "@/lib/timeUtils";
import { buildMangaViewHref } from "@/lib/routes";

interface HistoryGroup {
  label: string;
  entries: HistoryEntry[];
}

function groupHistoryByDate(entries: HistoryEntry[]): HistoryGroup[] {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const oneDay = 24 * 60 * 60 * 1000;
  const startOfYesterday = startOfToday - oneDay;
  const startOfWeek = startOfToday - 7 * oneDay;

  const buckets: Record<string, HistoryEntry[]> = {
    Today: [],
    Yesterday: [],
    "This Week": [],
    Older: [],
  };

  for (const entry of entries) {
    const ts = new Date(entry.last_read_at).getTime();
    if (Number.isNaN(ts) || ts >= startOfToday) buckets.Today.push(entry);
    else if (ts >= startOfYesterday) buckets.Yesterday.push(entry);
    else if (ts >= startOfWeek) buckets["This Week"].push(entry);
    else buckets.Older.push(entry);
  }

  return Object.entries(buckets)
    .filter(([, list]) => list.length > 0)
    .map(([label, list]) => ({ label, entries: list }));
}

export default function HistoryPage() {
  const { data: session, status: authStatus } = useSession();
  const { uiSize } = useSettings();

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HistoryEntry | null>(null);

  useEffect(() => {
    if (authStatus !== "authenticated" || !session) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const data: HistoryEntry[] = await fetchHistory(100, 0);
        if (!cancelled && Array.isArray(data)) setHistory(data);
      } catch {
        if (!cancelled) setHistory([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [session, authStatus]);

  const groups = useMemo(() => groupHistoryByDate(history), [history]);
  const gridClasses = getGridClasses(uiSize);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    setHistory((prev) => prev.filter((item) => item.id !== id));
    try {
      await deleteHistory(id);
    } catch {
      fetchHistory(100, 0)
        .then((data: HistoryEntry[]) => {
          if (Array.isArray(data)) setHistory(data);
        })
        .catch(() => {});
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec] relative pb-28 md:pb-16">
      <AmbientInkCanvas />
      <Navbar />

      <main className="relative z-[1] max-w-[1460px] mx-auto px-4 sm:px-7 pt-24 space-y-10">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#e63946]">
            Reading Timeline
          </p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-display text-[#f7f4ec] mt-1">
            Reading History
          </h1>
          {session && (
            <p className="text-sm text-[#a5a8b8] mt-2">
              {history.length} {history.length === 1 ? "title" : "titles"} read recently
            </p>
          )}
        </div>

        {authStatus === "loading" || loading ? (
          <LoadingSpinner text="Loading reading timeline..." />
        ) : !session ? (
          <div className="rounded-2xl bg-[#111420]/85 p-12 text-center max-w-lg mx-auto space-y-5 mt-8">
            <div className="w-12 h-12 rounded-2xl bg-[#e63946]/15 text-[#e63946] flex items-center justify-center mx-auto">
              <Clock className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h2 className="font-display text-xl font-bold text-[#f7f4ec]">
                Sign in to view Reading History
              </h2>
              <p className="text-sm text-[#a5a8b8]">
                Resume chapters seamlessly from your exact page across devices.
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
        ) : groups.length === 0 ? (
          <div className="rounded-2xl bg-[#111420]/75 p-12 text-center space-y-2">
            <p className="font-display text-lg font-bold text-[#f7f4ec]">
              No reading history yet
            </p>
            <p className="text-sm text-[#969bad]">
              Start reading any series and it will be tracked here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-10">
            {groups.map((group) => (
              <section key={group.label} className="space-y-4">
                <div className="flex items-center gap-3">
                  <h2 className="font-display text-lg font-bold text-[#f7f4ec]">
                    {group.label}
                  </h2>
                  <span className="font-mono text-xs text-[#676c82] tabular">
                    {group.entries.length}
                  </span>
                </div>

                <div className={`poster-grid grid ${gridClasses}`}>
                  {group.entries.map((entry) => {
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
                        leftMeta={formatChapterShort(entry.chapter.number)}
                        dateLabel={formatRelativeTime(entry.last_read_at)}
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
              </section>
            ))}
          </div>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove from Reading History?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.manga.title}" from your reading history?`
            : ""
        }
        confirmLabel="Remove"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
