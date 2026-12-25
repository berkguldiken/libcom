"use client";

import { Suspense, useEffect, useState, useRef, useMemo } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useSession, signIn } from "next-auth/react";
import {
  BookOpen,
  Bookmark,
  Check,
  ChevronDown,
  Layers,
  Search,
  ArrowUpDown,
  Sparkles,
  Eye,
  Trash2,
  Link2,
  Loader2,
  AlertCircle,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import AmbientInkCanvas from "@/components/AmbientInkCanvas";
import LoadingSpinner from "@/components/LoadingSpinner";
import SourceDot from "@/components/SourceDot";
import InkCheckbox from "@/components/InkCheckbox";
import { resolveCoverSrc } from "@/components/MangaCover";
import {
  importManga,
  refreshMangaDetails,
  fetchLibrary,
  updateLibraryStatus,
  removeFromLibrary,
  fetchMangaHistory,
  linkMangaToSource,
  fetchLinkedSources,
  fetchSources,
} from "@/lib/api";
import { findPotentialMatches } from "@/lib/mangaMatching";
import { getSourceAlias, getSourceKey } from "@/lib/sourceUtils";
import { formatRelativeTime } from "@/lib/timeUtils";
import { buildMangaViewHref, buildReaderHref } from "@/lib/routes";
import {
  useVerdictStore,
  VERDICT_META,
  VerdictKind,
  formatScore,
} from "@/lib/verdicts";
import type { Source, LibraryEntry, HistoryEntry } from "@/types";

interface ChapterItem {
  id: number;
  number: string;
  title?: string;
  url: string;
  external_id: string;
  published_at?: string;
  published_at_str?: string;
}

interface MangaData {
  id: number;
  title: string;
  description?: string;
  cover_image?: string;
  author?: string;
  status?: string;
  url?: string;
  source?: { name: string };
  chapters: ChapterItem[];
}

interface SourceMatchInfo {
  title: string;
  url: string;
  similarity: number;
  manga_id?: number;
}

interface SourceLinkEntry {
  source: string;
  status: "current" | "linked" | "match-found" | "searching" | "no-match";
  match?: SourceMatchInfo;
}

const LIBRARY_STATUSES: { value: string; label: string }[] = [
  { value: "reading", label: "Reading" },
  { value: "plan_to_read", label: "Plan to Read" },
  { value: "completed", label: "Completed" },
  { value: "on_hold", label: "On Hold" },
  { value: "dropped", label: "Dropped" },
];

function getLibraryStatusLabel(value: string): string {
  return LIBRARY_STATUSES.find((s) => s.value === value)?.label || value;
}

const VERDICT_ORDER: VerdictKind[] = ["peak", "good", "mid", "skip"];

function MangaViewInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { data: session } = useSession();

  const source = getSourceKey(searchParams.get("source") || "");
  const url = searchParams.get("url");
  const storedMangaId = searchParams.get("manga_id");
  const scrollToChapterId = searchParams.get("scroll_to_chapter");

  const [manga, setManga] = useState<MangaData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [libraryStatus, setLibraryStatus] = useState<string>("");
  const [readChapterIds, setReadChapterIds] = useState<Set<number>>(new Set());
  const [latestReadChapter, setLatestReadChapter] =
    useState<ChapterItem | null>(null);

  // Menus & filters
  const [libraryMenuOpen, setLibraryMenuOpen] = useState(false);
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);
  const [sourceEntries, setSourceEntries] = useState<SourceLinkEntry[]>([]);
  const [linkingSource, setLinkingSource] = useState<string | null>(null);
  const [chapterQuery, setChapterQuery] = useState("");
  const [sortDesc, setSortDesc] = useState(true);
  const [descExpanded, setDescExpanded] = useState(false);

  // Circle Verdicts state (backed by Django PostgreSQL API)
  const { getNotes, getSummary, saveNoteRemote, deleteNoteRemote } =
    useVerdictStore();
  const [editorOpen, setEditorOpen] = useState(false);
  const [savingVerdict, setSavingVerdict] = useState(false);
  const [verdictError, setVerdictError] = useState<string | null>(null);
  const [draftVerdict, setDraftVerdict] = useState<VerdictKind>("peak");
  const [draftScore, setDraftScore] = useState<number | null>(9.0);
  const [useScore, setUseScore] = useState(true);
  const [draftBody, setDraftBody] = useState("");
  const [draftShareProgress, setDraftShareProgress] = useState(false); // Privacy: UNCHECKED by default
  const [draftSpoiler, setDraftSpoiler] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<
    Record<string, boolean>
  >({});

  const fetchingKeyRef = useRef<string | null>(null);
  const libraryMenuRef = useRef<HTMLDivElement | null>(null);
  const sourceMenuRef = useRef<HTMLDivElement | null>(null);

  // Close popovers on outside click
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (
        libraryMenuRef.current &&
        !libraryMenuRef.current.contains(e.target as Node)
      ) {
        setLibraryMenuOpen(false);
      }
      if (
        sourceMenuRef.current &&
        !sourceMenuRef.current.contains(e.target as Node)
      ) {
        setSourceMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  // Load Manga details via refreshMangaDetails (for stored manga_id) or importManga (for new remote URL)
  useEffect(() => {
    if (!source || (!url && !storedMangaId)) {
      setError("Missing manga identifier.");
      setLoading(false);
      return;
    }

    const fetchKey = storedMangaId ? `manga:${storedMangaId}` : `url:${url}`;
    if (fetchingKeyRef.current === fetchKey) return;
    fetchingKeyRef.current = fetchKey;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        let loadedManga: MangaData;
        if (storedMangaId) {
          loadedManga = await refreshMangaDetails(Number(storedMangaId));
        } else {
          const fallbackSlug =
            url!.split("/").filter(Boolean).pop() || "";
          loadedManga = await importManga(source, url!, fallbackSlug);
        }
        setManga(loadedManga);

        const history: HistoryEntry[] = await fetchMangaHistory(
          loadedManga.id
        ).catch(() => []);

        if (Array.isArray(history)) {
          const readIds = new Set<number>(history.map((h) => h.chapter.id));
          setReadChapterIds(readIds);
          if (history.length > 0) {
            const continueCh = (loadedManga.chapters || []).find(
              (ch) => ch.id === history[0].chapter.id
            );
            setLatestReadChapter(continueCh || null);
          } else {
            setLatestReadChapter(null);
          }
        }

        setLoading(false);

        fetchLibrary()
          .then((library: LibraryEntry[]) => {
            if (!Array.isArray(library)) return;
            const entry = library.find((e) => e.manga.id === loadedManga.id);
            setLibraryStatus(entry ? entry.status : "");
          })
          .catch(() => {});
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to load manga details.";
        setError(message);
        fetchingKeyRef.current = null;
        setLoading(false);
      }
    };

    load();
  }, [source, url, storedMangaId]);

  // Highlight & scroll to chapter if navigated from History
  useEffect(() => {
    if (!scrollToChapterId || !manga) return;
    const timer = setTimeout(() => {
      const el = document.querySelector(
        `[data-chapter-id="${scrollToChapterId}"]`
      );
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("chapter-highlight");
        setTimeout(() => el.classList.remove("chapter-highlight"), 2200);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [manga, scrollToChapterId]);

  // Cross-source discovery & linking (derives active sources dynamically from /sources)
  useEffect(() => {
    if (!manga || !source) return;
    let cancelled = false;

    async function discoverSources() {
      if (!manga) return;

      let activeKeys: string[] = [];
      try {
        const list: Source[] = await fetchSources();
        activeKeys = Array.isArray(list)
          ? list
              .filter((s) => s.is_active !== false)
              .map((s) => getSourceKey(s.name))
              .filter(Boolean)
          : [];
      } catch {
        activeKeys = [];
      }

      if (!activeKeys.includes(source)) {
        activeKeys = [source, ...activeKeys];
      }

      if (cancelled) return;
      setSourceEntries(
        activeKeys.map((src) => ({
          source: src,
          status: src === source ? "current" : "searching",
        }))
      );

      const linkedSet = new Set<string>();
      try {
        const confirmed = await fetchLinkedSources(manga.id);
        if (cancelled) return;
        for (const item of confirmed) {
          linkedSet.add(getSourceKey(item.source));
        }
        if (confirmed.length > 0) {
          setSourceEntries((prev) =>
            prev.map((entry) => {
              const hit = confirmed.find(
                (l) => getSourceKey(l.source) === entry.source
              );
              if (hit) {
                return {
                  ...entry,
                  status: "linked",
                  match: {
                    title: hit.title,
                    url: hit.url,
                    similarity: 1,
                    manga_id: hit.manga_id,
                  },
                };
              }
              return entry;
            })
          );
        }
      } catch {
        // Non-fatal
      }

      const otherSources = activeKeys.filter(
        (s) => s !== source && !linkedSet.has(s)
      );
      if (otherSources.length === 0) return;

      try {
        const matches = await findPotentialMatches(
          manga.title,
          source,
          manga.id
        );
        if (cancelled) return;

        setSourceEntries((prev) =>
          prev.map((entry) => {
            if (entry.status === "current" || entry.status === "linked") {
              return entry;
            }
            const best = matches.find(
              (m) => getSourceKey(m.source) === entry.source && m.similarity > 0.6
            );
            if (best) {
              return {
                ...entry,
                status: "match-found",
                match: {
                  title: best.title,
                  url: best.url,
                  similarity: best.similarity,
                },
              };
            }
            return { ...entry, status: "no-match" };
          })
        );
      } catch {
        if (!cancelled) {
          setSourceEntries((prev) =>
            prev.map((entry) =>
              entry.status === "searching"
                ? { ...entry, status: "no-match" }
                : entry
            )
          );
        }
      }
    }

    discoverSources();
    return () => {
      cancelled = true;
    };
  }, [manga, source]);

  const mangaNotes = useMemo(
    () => (manga ? getNotes(manga.id, manga.title) : []),
    [manga, getNotes]
  );
  const verdictSummary = useMemo(
    () => (manga ? getSummary(manga.id, manga.title) : null),
    [manga, getSummary]
  );
  const myExistingNote = useMemo(
    () => mangaNotes.find((n) => n.isMine) || null,
    [mangaNotes]
  );

  const openVerdictEditor = () => {
    if (!session) {
      signIn("google");
      return;
    }
    setVerdictError(null);
    if (myExistingNote) {
      setDraftVerdict(myExistingNote.verdict);
      setUseScore(myExistingNote.score !== null);
      setDraftScore(myExistingNote.score ?? 8.5);
      setDraftBody(myExistingNote.body);
      setDraftShareProgress(myExistingNote.shareProgress);
      setDraftSpoiler(myExistingNote.isSpoiler);
    } else {
      setDraftVerdict("peak");
      setUseScore(true);
      setDraftScore(9.0);
      setDraftBody("");
      setDraftShareProgress(false); // Privacy: ALWAYS unchecked by default
      setDraftSpoiler(false);
    }
    setEditorOpen(true);
  };

  const progressSnapshot = useMemo(() => {
    const parts: string[] = [];
    if (latestReadChapter) parts.push(`Ch. ${latestReadChapter.number}`);
    if (libraryStatus) parts.push(getLibraryStatusLabel(libraryStatus));
    return parts.join(" · ");
  }, [latestReadChapter, libraryStatus]);

  const handleSaveVerdict = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manga || !draftBody.trim() || savingVerdict) return;

    setSavingVerdict(true);
    setVerdictError(null);
    try {
      await saveNoteRemote(manga.id, {
        verdict: draftVerdict,
        score: useScore ? draftScore : null,
        body: draftBody.trim(),
        share_progress: draftShareProgress,
        is_spoiler: draftSpoiler,
      });
      setEditorOpen(false);
    } catch (err) {
      setVerdictError(
        err instanceof Error ? err.message : "Could not save verdict."
      );
    } finally {
      setSavingVerdict(false);
    }
  };

  const handleDeleteMyVerdict = async () => {
    if (!manga || savingVerdict) return;
    setSavingVerdict(true);
    setVerdictError(null);
    try {
      await deleteNoteRemote(manga.id);
      setEditorOpen(false);
    } catch (err) {
      setVerdictError(
        err instanceof Error ? err.message : "Could not delete verdict."
      );
    } finally {
      setSavingVerdict(false);
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!manga) return;
    const prev = libraryStatus;
    setLibraryStatus(newStatus);
    setLibraryMenuOpen(false);

    try {
      if (newStatus === "") {
        await removeFromLibrary(manga.id);
      } else {
        await updateLibraryStatus(manga.id, newStatus);
      }
    } catch {
      setLibraryStatus(prev);
    }
  };

  const handleLinkSource = async (
    targetSource: string,
    match: SourceMatchInfo
  ) => {
    if (!manga) return;
    setLinkingSource(targetSource);
    try {
      const res = await linkMangaToSource(manga.id, targetSource, match.url);
      setSourceEntries((prev) =>
        prev.map((entry) =>
          entry.source === targetSource
            ? {
                ...entry,
                status: "linked",
                match: { ...match, manga_id: res?.target_manga_id || match.manga_id },
              }
            : entry
        )
      );
    } catch {
      // Non-fatal
    } finally {
      setLinkingSource(null);
    }
  };

  const sortedChapters = useMemo(() => {
    const list = [...(manga?.chapters || [])];
    list.sort((a, b) => {
      const na = parseFloat(a.number) || 0;
      const nb = parseFloat(b.number) || 0;
      return sortDesc ? nb - na : na - nb;
    });
    const q = chapterQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (ch) =>
        ch.number.toLowerCase().includes(q) ||
        (ch.title || "").toLowerCase().includes(q)
    );
  }, [manga, sortDesc, chapterQuery]);

  const firstChapter = useMemo(() => {
    const list = manga?.chapters || [];
    if (list.length === 0) return null;
    return [...list].sort(
      (a, b) => (parseFloat(a.number) || 0) - (parseFloat(b.number) || 0)
    )[0];
  }, [manga]);

  const primaryChapter = latestReadChapter || firstChapter;
  const activeSourceName = manga?.source?.name || source;
  const linkedCount = sourceEntries.filter(
    (s) => s.status === "current" || s.status === "linked"
  ).length;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec]">
        <Navbar />
        <div className="pt-36">
          <LoadingSpinner text="Syncing manga details..." size="lg" />
        </div>
      </div>
    );
  }

  if (error || !manga) {
    return (
      <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec]">
        <Navbar />
        <div className="max-w-lg mx-auto px-4 pt-36 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[#e63946]/15 text-[#e63946] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold">
            Couldn&apos;t load manga
          </h1>
          <p className="text-sm text-[#a5a8b8]">{error || "Manga not found."}</p>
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

  const coverUrl = resolveCoverSrc(
    manga.cover_image,
    activeSourceName,
    manga.id
  );
  const isPeak = verdictSummary?.primary === "peak";

  return (
    <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec] relative pb-28 md:pb-20">
      <AmbientInkCanvas />
      <Navbar />

      <main className="relative z-[1]">
        {/* Seamless Left-Embedded Editorial Cover Stage */}
        <section className="relative z-20 pt-20 md:pt-28 pb-12">
          <div className="details-ink-shield absolute inset-0 z-0 pointer-events-none" />

          {/* Blurred ambient cover aura */}
          <div className="details-backdrop-shell absolute inset-0 z-[1] pointer-events-none overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverUrl}
              alt=""
              aria-hidden="true"
              className="details-cover-aura"
            />
          </div>

          <div className="relative z-10 max-w-[1460px] mx-auto px-4 sm:px-7">
            <div className="relative min-h-[380px] md:min-h-[440px] flex flex-col md:flex-row md:items-end">
              {/* Left-Embedded Seamless Cover Artwork */}
              <div className="details-cover-embed-wrap">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverUrl}
                  alt={manga.title}
                  className="details-cover-embed-img"
                />
              </div>

              {/* Right Editorial Metadata Stack */}
              <div className="relative z-10 w-full md:pl-[38%] lg:pl-[36%] space-y-5 pt-4 md:pt-8">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <SourceDot
                    source={activeSourceName}
                    dotSize="md"
                    className="font-semibold text-[#f7f4ec]"
                  />
                  {manga.status && (
                    <>
                      <span className="text-[#676c82]">·</span>
                      <span className="font-mono uppercase tracking-wider text-[#a5a8b8]">
                        {manga.status}
                      </span>
                    </>
                  )}
                  {manga.author && (
                    <>
                      <span className="text-[#676c82]">·</span>
                      <span className="text-[#a5a8b8]">{manga.author}</span>
                    </>
                  )}
                  {verdictSummary && (
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold"
                      style={{
                        backgroundColor: verdictSummary.meta.solidBg,
                        color: verdictSummary.meta.color,
                        boxShadow: `inset 0 0 0 1px ${verdictSummary.meta.ring}`,
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: verdictSummary.meta.dot }}
                      />
                      {verdictSummary.meta.label}
                      {verdictSummary.avgScore !== null && (
                        <span className="font-mono ml-1">
                          ★ {formatScore(verdictSummary.avgScore)}/10
                        </span>
                      )}
                    </span>
                  )}
                </div>

                <h1
                  className={`font-display font-extrabold text-3xl sm:text-4xl lg:text-[48px] leading-[1.08] tracking-display text-[#f7f4ec] ${
                    isPeak
                      ? "drop-shadow-[0_0_24px_rgba(168,85,247,0.35)]"
                      : ""
                  }`}
                >
                  {manga.title}
                </h1>

                {manga.description && (
                  <div className="max-w-2xl">
                    <p
                      className={`text-sm sm:text-[15px] text-[#cfd3e0] leading-relaxed ${
                        descExpanded ? "" : "line-clamp-3"
                      }`}
                    >
                      {manga.description}
                    </p>
                    {manga.description.length > 220 && (
                      <button
                        type="button"
                        onClick={() => setDescExpanded((v) => !v)}
                        className="mt-1.5 text-xs font-semibold text-[#e63946] hover:text-[#ff5c6a]"
                      >
                        {descExpanded ? "Show less" : "Read more"}
                      </button>
                    )}
                  </div>
                )}

                {/* Restrained Studio Action Bar — ONLY primary CTA wears sumi ink stroke */}
                <div className="flex flex-wrap items-center gap-3.5 pt-2">
                  {primaryChapter && (
                    <Link
                      href={buildReaderHref({
                        source: activeSourceName,
                        chapterId: primaryChapter.id,
                        url: primaryChapter.url,
                        mangaId: manga.id,
                      })}
                      data-ink="cta"
                      data-active="true"
                      className="pressable px-7 h-12 text-[15px] font-extrabold text-white"
                    >
                      <BookOpen className="w-4 h-4" />
                      <span>
                        {latestReadChapter
                          ? `Continue Ch. ${latestReadChapter.number}`
                          : `Start Ch. ${primaryChapter.number}`}
                      </span>
                    </Link>
                  )}

                  {/* Library Status Popover */}
                  <div ref={libraryMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setLibraryMenuOpen((v) => !v)}
                      className={`pressable h-11 px-4 rounded-full text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                        libraryStatus
                          ? "bg-[#e63946]/18 text-[#ff858f] shadow-[inset_0_0_0_1px_rgba(230,57,70,0.38)]"
                          : "bg-white/[0.08] hover:bg-white/[0.14] text-[#f7f4ec]"
                      }`}
                    >
                      <Bookmark className="w-4 h-4" />
                      <span>
                        {libraryStatus
                          ? getLibraryStatusLabel(libraryStatus)
                          : "Add to Library"}
                      </span>
                      <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                    </button>

                    {libraryMenuOpen && (
                      <div className="sumi-popover absolute left-0 mt-2 w-52 rounded-2xl p-1.5 z-50 stage-enter">
                        {LIBRARY_STATUSES.map((st) => (
                          <button
                            key={st.value}
                            type="button"
                            onClick={() => handleStatusChange(st.value)}
                            className="pressable w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-[#f7f4ec] hover:bg-white/[0.08] flex items-center justify-between"
                          >
                            <span>{st.label}</span>
                            {libraryStatus === st.value && (
                              <Check className="w-3.5 h-3.5 text-[#e63946]" />
                            )}
                          </button>
                        ))}
                        {libraryStatus && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange("")}
                            className="pressable w-full mt-1 pt-2 border-t border-white/[0.06] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[#f87171] hover:bg-white/[0.06]"
                          >
                            Remove from Library
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Scalable Compact Source Switcher Popover */}
                  <div ref={sourceMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setSourceMenuOpen((v) => !v)}
                      className="pressable h-11 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-sm font-semibold text-[#f7f4ec] inline-flex items-center gap-2"
                    >
                      <Layers className="w-4 h-4 text-[#a5a8b8]" />
                      <span>Sources</span>
                      <span className="font-mono text-xs px-1.5 py-0.5 rounded-full bg-white/10 text-[#cfd3e0] tabular">
                        {linkedCount || 1}
                      </span>
                      <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                    </button>

                    {sourceMenuOpen && (
                      <div className="sumi-popover absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 rounded-2xl p-2 z-50 space-y-1 stage-enter">
                        <div className="px-2.5 py-1.5 text-[10.5px] font-mono uppercase tracking-[0.14em] text-[#676c82]">
                          Available & Linked Sources
                        </div>
                        {sourceEntries.map((entry) => {
                          const alias = getSourceAlias(entry.source);
                          if (entry.status === "current") {
                            return (
                              <div
                                key={entry.source}
                                className="px-3 py-2 rounded-xl bg-white/[0.08] flex items-center justify-between text-xs font-semibold text-white"
                              >
                                <SourceDot source={entry.source} />
                                <span className="text-[10.5px] font-mono text-[#e63946]">
                                  Current
                                </span>
                              </div>
                            );
                          }
                          if (entry.status === "linked" && entry.match) {
                            const targetHref = buildMangaViewHref({
                              source: entry.source,
                              mangaId: entry.match.manga_id,
                              url: entry.match.url,
                            });
                            return (
                              <Link
                                key={entry.source}
                                href={targetHref}
                                onClick={() => setSourceMenuOpen(false)}
                                className="pressable px-3 py-2 rounded-xl hover:bg-white/[0.08] flex items-center justify-between text-xs font-semibold text-[#d5d8e5]"
                              >
                                <SourceDot source={entry.source} />
                                <span className="text-[10.5px] font-mono text-[#4ade80]">
                                  Switch →
                                </span>
                              </Link>
                            );
                          }
                          if (entry.status === "match-found" && entry.match) {
                            const isLinking = linkingSource === entry.source;
                            return (
                              <div
                                key={entry.source}
                                className="px-3 py-2 rounded-xl bg-white/[0.03] flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <SourceDot
                                    source={entry.source}
                                    className="font-semibold text-[#cfd3e0]"
                                  />
                                  <div className="text-[10.5px] text-[#676c82] truncate mt-0.5">
                                    {entry.match.title}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={isLinking}
                                  onClick={() =>
                                    handleLinkSource(entry.source, entry.match!)
                                  }
                                  className="pressable shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#e63946]/20 hover:bg-[#e63946] text-[#ff858f] hover:text-white text-[11px] font-semibold"
                                >
                                  <Link2 className="w-3 h-3" />
                                  {isLinking ? "Linking..." : "Link"}
                                </button>
                              </div>
                            );
                          }
                          if (entry.status === "searching") {
                            return (
                              <div
                                key={entry.source}
                                className="px-3 py-2 rounded-xl flex items-center justify-between text-xs text-[#676c82]"
                              >
                                <span>{alias}</span>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              </div>
                            );
                          }
                          return (
                            <div
                              key={entry.source}
                              className="px-3 py-1.5 rounded-xl flex items-center justify-between text-xs text-[#555a6e]"
                            >
                              <span>{alias}</span>
                              <span className="text-[10px]">No match</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="relative z-10 max-w-[1460px] mx-auto px-4 sm:px-7 space-y-12 mt-4">
          {/* Circle Verdicts Section (Right Above Chapters) */}
          <section className="rounded-2xl bg-[#111420]/88 p-5 sm:p-6 space-y-5 shadow-[inset_0_1px_0_rgba(247,244,236,0.06)]">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#a855f7]/15 text-[#c084fc] flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#f7f4ec]">
                    Circle Verdicts
                  </h2>
                  <p className="text-xs text-[#969bad]">
                    {mangaNotes.length > 0
                      ? `${mangaNotes.length} verdict${
                          mangaNotes.length > 1 ? "s" : ""
                        }${
                          verdictSummary?.avgScore !== null &&
                          verdictSummary?.avgScore !== undefined
                            ? ` · Avg ${formatScore(verdictSummary.avgScore)}/10`
                            : ""
                        }`
                      : "Leave a quick verdict so your friends know whether to read or skip."}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={openVerdictEditor}
                className="pressable px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-[#f7f4ec]"
              >
                {myExistingNote ? "Edit Your Verdict" : "+ Add Verdict"}
              </button>
            </div>

            {/* Inline 2-Column Studio Verdict Composer: Note Left, Settings Right */}
            {editorOpen && (
              <form
                onSubmit={handleSaveVerdict}
                className="rounded-2xl bg-[#0b0d14]/92 p-4 sm:p-6 stage-enter shadow-[inset_0_1px_0_rgba(247,244,236,0.06)]"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
                  {/* LEFT COLUMN: Verdict Comment Box */}
                  <div className="lg:col-span-7 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#969bad]">
                        Your Note
                      </span>
                      <span className="text-[11px] text-[#676c82]">
                        1 editable verdict per series
                      </span>
                    </div>

                    <textarea
                      rows={6}
                      value={draftBody}
                      onChange={(e) => setDraftBody(e.target.value)}
                      placeholder="What makes this peak, mid, or worth skipping? Share your honest take so friends know before starting..."
                      className="flex-1 min-h-[175px] w-full rounded-xl bg-[#111420] px-4 py-3.5 text-[14.5px] text-[#f7f4ec] placeholder:text-[#5e647a] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#e63946]/65 shadow-[inset_0_1px_0_rgba(247,244,236,0.05)] resize-y"
                      required
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div>
                        {myExistingNote && (
                          <button
                            type="button"
                            onClick={handleDeleteMyVerdict}
                            className="pressable inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#f87171] hover:bg-[#ef4444]/10 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete my note
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setEditorOpen(false)}
                          className="pressable px-4 py-2 rounded-full text-xs font-semibold text-[#a5a8b8] bg-white/[0.06] hover:bg-white/[0.12] hover:text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingVerdict}
                          className="pressable px-5 py-2 rounded-full text-xs font-bold text-white bg-[#e63946] hover:bg-[#ff5c6a] disabled:opacity-50 shadow-[0_8px_20px_rgba(230,57,70,0.34)]"
                        >
                          {savingVerdict ? "Saving..." : "Save Verdict"}
                        </button>
                      </div>
                    </div>
                    {verdictError && (
                      <p className="text-xs text-[#f87171]">{verdictError}</p>
                    )}
                  </div>

                  {/* RIGHT COLUMN: Recommendation Status, Half-Point Score, Ink Checkboxes */}
                  <div className="lg:col-span-5 rounded-xl bg-[#111420]/90 p-4 sm:p-5 flex flex-col justify-between gap-5 shadow-[inset_0_1px_0_rgba(247,244,236,0.06)]">
                    {/* Recommendation Status (2x2 clean balanced grid) */}
                    <div className="space-y-2.5">
                      <span className="block text-[11px] font-mono uppercase tracking-[0.14em] text-[#969bad]">
                        Recommendation
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        {VERDICT_ORDER.map((kind) => {
                          const m = VERDICT_META[kind];
                          const active = draftVerdict === kind;
                          return (
                            <button
                              key={kind}
                              type="button"
                              onClick={() => setDraftVerdict(kind)}
                              className="pressable inline-flex items-center justify-start gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all"
                              style={{
                                backgroundColor: active
                                  ? m.solidBg
                                  : "rgba(255,255,255,0.035)",
                                color: active ? m.color : "#9ea3b8",
                                boxShadow: active
                                  ? `inset 0 0 0 1.5px ${m.ring}, 0 6px 16px rgba(0,0,0,0.32)`
                                  : "inset 0 0 0 1px rgba(247,244,236,0.05)",
                              }}
                            >
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{
                                  backgroundColor: m.dot,
                                  boxShadow: active ? `0 0 8px ${m.dot}` : "none",
                                }}
                              />
                              <span className="truncate">{m.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Score / 10 (0.5 steps) */}
                    <div className="space-y-3 pt-4 border-t border-white/[0.06]">
                      <div className="flex items-center justify-between gap-2">
                        <InkCheckbox
                          checked={useScore}
                          onChange={setUseScore}
                          label="Include Score"
                          badge="0.5 steps"
                        />
                        {useScore && draftScore !== null && (
                          <span
                            className="font-mono text-sm font-bold tabular shrink-0 px-2.5 py-0.5 rounded-full"
                            style={{
                              backgroundColor: VERDICT_META[draftVerdict].solidBg,
                              color: VERDICT_META[draftVerdict].color,
                              boxShadow: `inset 0 0 0 1px ${VERDICT_META[draftVerdict].ring}`,
                            }}
                          >
                            ★ {formatScore(draftScore)} / 10
                          </span>
                        )}
                      </div>

                      {useScore && (
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftScore((prev) =>
                                Math.max(0.5, Math.round(((prev ?? 8.5) - 0.5) * 10) / 10)
                              )
                            }
                            aria-label="Decrease score by 0.5"
                            className="pressable w-7 h-7 rounded-lg bg-[#0b0d14] hover:bg-white/[0.1] text-xs font-mono font-bold text-[#cfd3e0] flex items-center justify-center shrink-0"
                          >
                            −
                          </button>
                          <input
                            type="range"
                            min="0.5"
                            max="10"
                            step="0.5"
                            value={draftScore ?? 8.5}
                            onChange={(e) =>
                              setDraftScore(parseFloat(e.target.value))
                            }
                            className="flex-1"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDraftScore((prev) =>
                                Math.min(10, Math.round(((prev ?? 8.5) + 0.5) * 10) / 10)
                              )
                            }
                            aria-label="Increase score by 0.5"
                            className="pressable w-7 h-7 rounded-lg bg-[#0b0d14] hover:bg-white/[0.1] text-xs font-mono font-bold text-[#cfd3e0] flex items-center justify-center shrink-0"
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Privacy & Spoiler Ink Checkboxes */}
                    <div className="space-y-3 pt-4 border-t border-white/[0.06]">
                      <span className="block text-[11px] font-mono uppercase tracking-[0.14em] text-[#969bad]">
                        Privacy & Visibility
                      </span>
                      <div className="flex flex-col gap-3">
                        <InkCheckbox
                          checked={draftShareProgress}
                          onChange={setDraftShareProgress}
                          label="Share my reading progress"
                          badge={progressSnapshot || undefined}
                          description="Off by default — only shared if you opt in"
                        />
                        <InkCheckbox
                          checked={draftSpoiler}
                          onChange={setDraftSpoiler}
                          label="Contains spoilers"
                          description="Hides your note behind click-to-reveal"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </form>
            )}

            {/* Existing Circle Notes */}
            {mangaNotes.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {mangaNotes.map((note, idx) => {
                  const vmeta = VERDICT_META[note.verdict];
                  const sid = `${manga.id}-${idx}`;
                  const hidden = note.isSpoiler && !revealedSpoilers[sid];
                  return (
                    <div
                      key={sid}
                      className="rounded-xl bg-[#0b0d14]/82 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-6 h-6 rounded-full text-[11px] font-bold text-white flex items-center justify-center"
                            style={{ backgroundColor: note.avatarBg }}
                          >
                            {note.initial}
                          </span>
                          <span className="text-xs font-semibold text-[#f7f4ec]">
                            {note.user}
                          </span>
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                            style={{
                              backgroundColor: vmeta.solidBg,
                              color: vmeta.color,
                              boxShadow: `inset 0 0 0 1px ${vmeta.ring}`,
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: vmeta.dot }}
                            />
                            {vmeta.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {note.score !== null && (
                            <span
                              className="font-mono text-xs font-bold tabular"
                              style={{ color: vmeta.color }}
                            >
                              ★ {formatScore(note.score)}/10
                            </span>
                          )}
                          {/* Privacy-first: ONLY shown if author opted in */}
                          {note.shareProgress && note.progressLabel && (
                            <span className="text-[11px] font-mono text-[#969bad] bg-white/[0.05] px-2 py-0.5 rounded-md">
                              {note.progressLabel}
                            </span>
                          )}
                        </div>
                      </div>

                      {hidden ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSpoilers((prev) => ({
                              ...prev,
                              [sid]: true,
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
            )}
          </section>

          {/* Clean Borderless 2-Column Chapter Index */}
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-extrabold tracking-display text-[#f7f4ec]">
                  Chapters
                  <span className="ml-2.5 font-mono text-sm font-medium text-[#676c82] tabular">
                    {manga.chapters?.length || 0}
                  </span>
                </h2>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-[#676c82] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={chapterQuery}
                    onChange={(e) => setChapterQuery(e.target.value)}
                    placeholder="Filter chapter number..."
                    className="w-full h-9 pl-9 pr-3.5 rounded-full bg-[#111420] text-xs text-[#f7f4ec] placeholder:text-[#676c82] focus:outline-none focus:ring-1 focus:ring-[#e63946]/60"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSortDesc((v) => !v)}
                  className="pressable h-9 px-3.5 rounded-full bg-[#111420] hover:bg-[#1a1e2f] text-xs font-semibold text-[#cfd3e0] inline-flex items-center gap-1.5 shrink-0"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#e63946]" />
                  <span>{sortDesc ? "Newest" : "Oldest"}</span>
                </button>
              </div>
            </div>

            {sortedChapters.length === 0 ? (
              <div className="rounded-2xl bg-[#111420]/70 p-10 text-center text-sm text-[#969bad]">
                No chapters match your filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {sortedChapters.map((ch) => {
                  const isRead = readChapterIds.has(ch.id);
                  const isCurrent = latestReadChapter?.id === ch.id;
                  const href = buildReaderHref({
                    source: activeSourceName,
                    chapterId: ch.id,
                    url: ch.url,
                    mangaId: manga.id,
                  });
                  const dateLabel =
                    ch.published_at_str ||
                    (ch.published_at
                      ? formatRelativeTime(ch.published_at)
                      : "");

                  return (
                    <Link
                      key={ch.id}
                      href={href}
                      data-chapter-id={ch.id}
                      className={`pressable group rounded-xl px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                        isCurrent
                          ? "bg-[#1a1e2f] shadow-[inset_0_0_0_1px_rgba(230,57,70,0.45)]"
                          : isRead
                          ? "bg-[#111420]/55 text-[#7a7f96] hover:bg-[#161a2a]"
                          : "bg-[#111420]/90 hover:bg-[#1a1e2f]"
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-3">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            isCurrent
                              ? "bg-[#e63946] shadow-[0_0_8px_#e63946]"
                              : isRead
                              ? "bg-white/15"
                              : "bg-[#f7f4ec]/55 group-hover:bg-[#e63946]"
                          }`}
                        />
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-semibold truncate ${
                              isRead && !isCurrent
                                ? "text-[#7a7f96]"
                                : "text-[#f7f4ec]"
                            }`}
                          >
                            {ch.title || `Chapter ${ch.number}`}
                          </div>
                          {ch.title &&
                            !ch.title
                              .toLowerCase()
                              .includes(ch.number.toLowerCase()) && (
                              <div className="text-[11px] font-mono text-[#676c82]">
                                Ch. {ch.number}
                              </div>
                            )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {isCurrent && (
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-[#e63946]/20 text-[#ff858f]">
                            Last Read
                          </span>
                        )}
                        {dateLabel && (
                          <span className="text-xs font-mono text-[#676c82] tabular">
                            {dateLabel}
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

export default function MangaViewPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec] pt-36">
          <LoadingSpinner text="Loading series..." size="lg" />
        </div>
      }
    >
      <MangaViewInner />
    </Suspense>
  );
}
