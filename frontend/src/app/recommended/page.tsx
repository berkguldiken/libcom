"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  Search,
  LayoutGrid,
  List,
  Eye,
  Sparkles,
  ArrowRight,
  Users,
  User,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import AmbientInkCanvas from "@/components/AmbientInkCanvas";
import PosterCard, { getGridClasses } from "@/components/PosterCard";
import MangaCover from "@/components/MangaCover";
import SourceDot from "@/components/SourceDot";
import { useSettings } from "@/contexts/SettingsContext";
import {
  useVerdictStore,
  VERDICT_META,
  summarizeNotes,
  formatScore,
} from "@/lib/verdicts";
import { buildMangaViewHref } from "@/lib/routes";

type VerdictFilter = "all" | "recommended" | "not_recommended" | "mid";
type ScopeFilter = "all" | "mine";

const FILTER_TABS: { id: VerdictFilter; label: string }[] = [
  { id: "all", label: "All Verdicts" },
  { id: "recommended", label: "Recommended" },
  { id: "not_recommended", label: "Not Recommended" },
  { id: "mid", label: "Mixed" },
];

export default function RecommendedPage() {
  const { data: session } = useSession();
  const { uiSize, recommendedLayout, setRecommendedLayout } = useSettings();
  const { store } = useVerdictStore();

  const [scope, setScope] = useState<ScopeFilter>("all");
  const [activeFilter, setActiveFilter] = useState<VerdictFilter>("all");
  const [query, setQuery] = useState("");
  const [revealedSpoilers, setRevealedSpoilers] = useState<
    Record<string, boolean>
  >({});

  const scopedEntries = useMemo(() => {
    return Object.entries(store)
      .map(([key, bucket]) => {
        const notes =
          scope === "mine"
            ? bucket.notes.filter((n) => n.isMine)
            : bucket.notes;
        const summary = summarizeNotes(notes);
        return summary
          ? { key, bucket: { ...bucket, notes }, summary }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => {
        const aScore = a.summary.avgScore ?? -1;
        const bScore = b.summary.avgScore ?? -1;
        if (bScore !== aScore) return bScore - aScore;
        return b.summary.count - a.summary.count;
      });
  }, [store, scope]);

  const myVerdictCount = useMemo(() => {
    let cnt = 0;
    for (const bucket of Object.values(store)) {
      if (bucket.notes.some((n) => n.isMine)) cnt++;
    }
    return cnt;
  }, [store]);

  const counts = useMemo(() => {
    const map: Record<VerdictFilter, number> = {
      all: scopedEntries.length,
      recommended: 0,
      not_recommended: 0,
      mid: 0,
    };
    for (const item of scopedEntries) {
      map[item.summary.meta.group] = (map[item.summary.meta.group] || 0) + 1;
    }
    return map;
  }, [scopedEntries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedEntries.filter(({ bucket, summary }) => {
      if (activeFilter !== "all" && summary.meta.group !== activeFilter) {
        return false;
      }
      if (q) {
        const titleHit = bucket.meta.title.toLowerCase().includes(q);
        const noteHit = bucket.notes.some(
          (n) =>
            n.user.toLowerCase().includes(q) ||
            n.body.toLowerCase().includes(q)
        );
        if (!titleHit && !noteHit) return false;
      }
      return true;
    });
  }, [scopedEntries, activeFilter, query]);

  const gridClasses = getGridClasses(uiSize);

  return (
    <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec] relative pb-28 md:pb-16">
      <AmbientInkCanvas />
      <Navbar />

      <main className="relative z-[1] max-w-[1460px] mx-auto px-4 sm:px-7 pt-24 space-y-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#c084fc]">
              {scope === "mine" ? "Your Ratings" : "Circle Verdicts"}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-display text-[#f7f4ec] mt-1">
              {scope === "mine" ? "My Verdicts" : "Recommended"}
            </h1>
            <p className="text-sm text-[#a5a8b8] mt-2 max-w-xl">
              Quick verdicts, half-point scores out of 10, and spoiler-safe notes from your circle — know what&apos;s Peak and what to skip before you start.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1 sm:flex-none sm:w-64">
              <Search className="w-4 h-4 text-[#676c82] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, friend, or note..."
                className="w-full h-10 pl-10 pr-4 rounded-full bg-[#111420]/90 text-sm text-[#f7f4ec] placeholder:text-[#676c82] focus:outline-none focus:ring-1 focus:ring-[#a855f7]/60 shadow-[inset_0_1px_0_rgba(247,244,236,0.08)]"
              />
            </div>

            {/* QoL Scope Toggle: Everyone vs My Verdicts */}
            {session && (
              <div className="inline-flex items-center p-1 rounded-full bg-[#111420] shadow-[inset_0_1px_0_rgba(247,244,236,0.08)]">
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className={`pressable inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    scope === "all"
                      ? "bg-white/14 text-white"
                      : "text-[#969bad] hover:text-[#f7f4ec]"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Circle</span>
                </button>
                <button
                  type="button"
                  onClick={() => setScope("mine")}
                  className={`pressable inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    scope === "mine"
                      ? "bg-[#a855f7] text-white shadow-[0_4px_14px_rgba(168,85,247,0.38)]"
                      : "text-[#969bad] hover:text-[#f7f4ec]"
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>My Verdicts</span>
                  <span className="font-mono text-[10.5px] opacity-80 tabular">
                    {myVerdictCount}
                  </span>
                </button>
              </div>
            )}

            {/* Recommended-only View Mode Switcher */}
            <div className="inline-flex items-center p-1 rounded-full bg-[#111420] shadow-[inset_0_1px_0_rgba(247,244,236,0.08)]">
              <button
                type="button"
                onClick={() => setRecommendedLayout("grid")}
                className={`pressable inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  recommendedLayout === "grid"
                    ? "bg-[#e63946] text-white shadow-[0_4px_14px_rgba(230,57,70,0.35)]"
                    : "text-[#969bad] hover:text-[#f7f4ec]"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Poster Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setRecommendedLayout("notes")}
                className={`pressable inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  recommendedLayout === "notes"
                    ? "bg-[#e63946] text-white shadow-[0_4px_14px_rgba(230,57,70,0.35)]"
                    : "text-[#969bad] hover:text-[#f7f4ec]"
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>With Notes</span>
              </button>
            </div>
          </div>
        </div>

        {/* Verdict Filter Tabs */}
        <div className="flex items-center gap-5 overflow-x-auto no-scrollbar py-2 px-3">
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-ink="filter"
                data-active={active ? "true" : "false"}
                onClick={() => setActiveFilter(tab.id)}
                className={`pressable px-4 py-1.5 text-sm font-bold whitespace-nowrap transition-colors ${
                  active ? "text-white" : "text-[#7a7f96] hover:text-[#cfd3e0]"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-xs tabular ${
                    active ? "text-white/85" : "text-[#676c82]"
                  }`}
                >
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Empty State */}
        {scopedEntries.length === 0 ? (
          <div className="rounded-2xl bg-[#111420]/70 p-12 text-center max-w-xl mx-auto space-y-5 mt-8">
            <div className="w-12 h-12 rounded-2xl bg-[#a855f7]/15 text-[#c084fc] flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h2 className="font-display text-xl font-bold text-[#f7f4ec]">
                {scope === "mine"
                  ? "You haven't left any verdicts yet"
                  : "No Circle Verdicts yet"}
              </h2>
              <p className="text-sm text-[#a5a8b8] leading-relaxed">
                Open any manga page and leave a verdict (<strong className="text-[#c084fc]">Peak Manga</strong>, <strong className="text-[#4ade80]">Recommended</strong>, <strong className="text-[#facc15]">Mixed</strong>, or <strong className="text-[#f87171]">Not Recommended</strong>) with an optional half-point score like <span className="font-mono text-[#f7f4ec]">8.5/10</span>.
              </p>
            </div>
            <Link
              href="/"
              data-ink="cta"
              data-active="true"
              className="pressable px-7 h-11 text-sm font-extrabold text-white"
            >
              <span>Browse Discover</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl bg-[#111420]/70 p-12 text-center space-y-2">
            <p className="font-display text-lg font-bold text-[#f7f4ec]">
              No matching verdicts
            </p>
            <p className="text-sm text-[#969bad]">
              Try another filter or clear your search.
            </p>
          </div>
        ) : recommendedLayout === "grid" ? (
          <div className={`poster-grid grid ${gridClasses}`}>
            {filtered.map(({ key, bucket, summary }) => {
              const href = buildMangaViewHref({
                source: bucket.meta.source,
                mangaId: bucket.meta.mangaId,
                url: bucket.meta.url,
              });
              return (
                <PosterCard
                  key={key}
                  href={href}
                  title={bucket.meta.title}
                  coverImage={bucket.meta.coverImage}
                  source={bucket.meta.source}
                  mangaId={bucket.meta.mangaId}
                  leftMeta={
                    bucket.meta.latestChapter ||
                    `${summary.count} note${summary.count > 1 ? "s" : ""}`
                  }
                  showScore
                  verdictOverride={summary}
                />
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {filtered.map(({ key, bucket, summary }) => {
              const href = buildMangaViewHref({
                source: bucket.meta.source,
                mangaId: bucket.meta.mangaId,
                url: bucket.meta.url,
              });
              const isPeak = summary.primary === "peak";
              return (
                <article
                  key={key}
                  className="rounded-2xl bg-[#111420]/90 p-5 flex flex-col sm:flex-row gap-5 shadow-[inset_0_1px_0_rgba(247,244,236,0.06),0_14px_34px_rgba(0,0,0,0.45)]"
                >
                  <Link
                    href={href}
                    className={`w-28 sm:w-32 aspect-[2/3] rounded-xl overflow-hidden shrink-0 bg-[#0b0d14] self-start ${
                      isPeak ? "poster-frame-peak" : ""
                    }`}
                  >
                    <MangaCover
                      src={bucket.meta.coverImage}
                      source={bucket.meta.source}
                      mangaId={bucket.meta.mangaId}
                      alt={bucket.meta.title}
                      className="w-full h-full object-cover object-top hover:scale-105 transition-transform duration-300"
                    />
                  </Link>

                  <div className="flex-1 min-w-0 space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={href}
                          className="font-display text-lg font-bold text-[#f7f4ec] hover:text-white line-clamp-1"
                        >
                          {bucket.meta.title}
                        </Link>
                        <div className="flex items-center gap-2.5 mt-1 text-xs text-[#969bad]">
                          <SourceDot source={bucket.meta.source} />
                          {summary.avgScore !== null && (
                            <>
                              <span>·</span>
                              <span
                                className="font-mono font-bold tabular"
                                style={{ color: summary.meta.color }}
                              >
                                ★ {formatScore(summary.avgScore)}/10
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0"
                        style={{
                          backgroundColor: summary.meta.solidBg,
                          color: summary.meta.color,
                          boxShadow: `inset 0 0 0 1px ${summary.meta.ring}`,
                        }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: summary.meta.dot }}
                        />
                        {summary.meta.label}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {bucket.notes.map((note, idx) => {
                        const vmeta = VERDICT_META[note.verdict];
                        const spoilerId = `${key}-${idx}`;
                        const hidden = note.isSpoiler && !revealedSpoilers[spoilerId];

                        return (
                          <div
                            key={spoilerId}
                            className="rounded-xl bg-[#0b0d14]/80 p-3.5 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-6 h-6 rounded-full text-[11px] font-bold text-white flex items-center justify-center shrink-0"
                                  style={{ backgroundColor: note.avatarBg }}
                                >
                                  {note.initial}
                                </span>
                                <span className="text-xs font-semibold text-[#f7f4ec]">
                                  {note.user}
                                </span>
                                {note.score !== null && (
                                  <span
                                    className="font-mono text-xs font-bold px-2 py-0.5 rounded-full tabular"
                                    style={{
                                      backgroundColor: vmeta.bg,
                                      color: vmeta.color,
                                    }}
                                  >
                                    ★ {formatScore(note.score)}/10
                                  </span>
                                )}
                              </div>

                              {note.shareProgress && note.progressLabel && (
                                <span className="text-[11px] font-mono text-[#969bad] bg-white/[0.05] px-2 py-0.5 rounded-md">
                                  {note.progressLabel}
                                </span>
                              )}
                            </div>

                            {hidden ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedSpoilers((prev) => ({
                                    ...prev,
                                    [spoilerId]: true,
                                  }))
                                }
                                className="pressable w-full py-2 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#a5a8b8] flex items-center justify-center gap-1.5"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#e63946]" />
                                <span>Spoiler hidden — click to reveal</span>
                              </button>
                            ) : (
                              <p className="text-sm text-[#d5d8e5] leading-relaxed">
                                {note.body}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
