"use client";

import { Suspense, useEffect, useState, useMemo, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useSession, signIn } from "next-auth/react";
import {
  User,
  Sparkles,
  Download,
  Upload,
  FileJson,
  FileSpreadsheet,
  Check,
  Trash2,
  Search,
  LogIn,
  Loader2,
  LayoutGrid,
  List,
  Eye,
  ArrowUpRight,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import AmbientInkCanvas from "@/components/AmbientInkCanvas";
import LoadingSpinner from "@/components/LoadingSpinner";
import InkCheckbox from "@/components/InkCheckbox";
import PosterCard, { getGridClasses } from "@/components/PosterCard";
import MangaCover from "@/components/MangaCover";
import SourceDot from "@/components/SourceDot";
import {
  fetchProfileOverview,
  updateProfileIdentity,
  fetchProfileVerdicts,
  fetchProfileExport,
  importProfileData,
  deleteMyMangaVerdict,
  searchManga,
  ProfileOverview,
  ProfileVerdictItem,
  ProfileImportItem,
  ProfileExportHistoryItem,
  ProfileExportLinkItem,
  ProfileExportProfileData,
} from "@/lib/api";
import {
  VERDICT_META,
  VerdictKind,
  VerdictNote,
  formatScore,
  summarizeNotes,
  refreshVerdictsStore,
} from "@/lib/verdicts";
import { useSettings } from "@/contexts/SettingsContext";
import { buildMangaViewHref } from "@/lib/routes";
import { getSourceAlias } from "@/lib/sourceUtils";
import type { Manga } from "@/types";

type ProfileTab = "overview" | "verdicts" | "backup";
type VerdictGroupFilter = "all" | "recommended" | "not_recommended" | "mid";

const AVATAR_SWATCHES = [
  { hex: "#e63946", name: "Akane Crimson" },
  { hex: "#a855f7", name: "Peak Violet" },
  { hex: "#3ab8c8", name: "Asagi Indigo" },
  { hex: "#22c55e", name: "Jade" },
  { hex: "#eab308", name: "Kintsugi Gold" },
  { hex: "#fb7185", name: "Sakura" },
  { hex: "#6366f1", name: "Fuji Blue" },
];

const STATUS_META: { key: string; label: string; color: string }[] = [
  { key: "reading", label: "Reading", color: "#e63946" },
  { key: "plan_to_read", label: "Plan to Read", color: "#3ab8c8" },
  { key: "completed", label: "Completed", color: "#22c55e" },
  { key: "on_hold", label: "On Hold", color: "#eab308" },
  { key: "dropped", label: "Dropped", color: "#ef4444" },
];

const VERDICT_GROUP_TABS: { id: VerdictGroupFilter; label: string }[] = [
  { id: "all", label: "All Verdicts" },
  { id: "recommended", label: "Recommended" },
  { id: "not_recommended", label: "Not Recommended" },
  { id: "mid", label: "Mixed" },
];

interface ImportCandidate {
  uid: string;
  selected: boolean;
  title: string;
  status: string;
  manga_id?: number;
  source?: string;
  url?: string;
  external_id?: string;
  cover_image?: string | null;
  verdict?: string;
  score?: number | null;
  body?: string;
  share_progress?: boolean;
  is_spoiler?: boolean;
  matchState: "ready" | "unmatched" | "matching" | "not_found";
}

function normalizeStatusInput(raw?: string | null): string {
  const s = (raw || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "reading" || s === "currently_reading") return "reading";
  if (s === "completed" || s === "finished") return "completed";
  if (s === "on_hold" || s === "paused") return "on_hold";
  if (s === "dropped") return "dropped";
  if (s === "plan_to_read" || s === "planning" || s === "ptw") return "plan_to_read";
  return "reading";
}

function triggerFileDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function mapProfileNote(item: ProfileVerdictItem): VerdictNote {
  return {
    id: item.note.id,
    mangaId: item.note.manga_id,
    userId: item.note.user_id,
    isMine: true,
    user: item.note.user,
    initial: item.note.initial,
    avatarBg: item.note.avatar_bg,
    verdict: item.note.verdict as VerdictKind,
    score: item.note.score,
    body: item.note.body,
    shareProgress: item.note.share_progress,
    progressLabel: item.note.share_progress ? item.note.progress_label : "",
    isSpoiler: item.note.is_spoiler,
    updatedAt: item.note.updated_at,
  };
}

function ProfileInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { data: session, status: authStatus } = useSession();
  const { uiSize, recommendedLayout, setRecommendedLayout } = useSettings();

  const tabParam = searchParams.get("tab");
  const activeTab: ProfileTab =
    tabParam === "verdicts"
      ? "verdicts"
      : tabParam === "backup"
      ? "backup"
      : "overview";

  const [overview, setOverview] = useState<ProfileOverview | null>(null);
  const [myVerdicts, setMyVerdicts] = useState<ProfileVerdictItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Identity editor state
  const [displayName, setDisplayName] = useState("");
  const [avatarColor, setAvatarColor] = useState("#e63946");
  const [defaultShareProgress, setDefaultShareProgress] = useState(false);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [identitySaved, setIdentitySaved] = useState(false);

  // My Verdicts filter & search (matches Recommended tab UX!)
  const [verdictGroup, setVerdictGroup] = useState<VerdictGroupFilter>("all");
  const [verdictQuery, setVerdictQuery] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});

  // Export & Import state
  const [exporting, setExporting] = useState<"json" | "csv" | null>(null);
  const [pasteInput, setPasteInput] = useState("");
  const [candidates, setCandidates] = useState<ImportCandidate[]>([]);
  const [backupHistory, setBackupHistory] = useState<ProfileExportHistoryItem[]>([]);
  const [backupLinks, setBackupLinks] = useState<ProfileExportLinkItem[]>([]);
  const [backupProfile, setBackupProfile] = useState<ProfileExportProfileData | null>(null);
  const [restoreBackupExtras, setRestoreBackupExtras] = useState(true);
  const [matchingAll, setMatchingAll] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (authStatus !== "authenticated" || !session) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const [ov, verdicts] = await Promise.all([
          fetchProfileOverview(),
          fetchProfileVerdicts(),
        ]);
        if (cancelled) return;
        setOverview(ov);
        setDisplayName(ov.custom_display_name || ov.display_name || "");
        setAvatarColor(ov.avatar_color || "#e63946");
        setDefaultShareProgress(Boolean(ov.default_share_progress));
        setMyVerdicts(Array.isArray(verdicts) ? verdicts : []);
      } catch {
        // Non-fatal
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [session, authStatus]);

  const setTab = (tab: ProfileTab) => {
    router.replace(tab === "overview" ? "/profile" : `/profile?tab=${tab}`, {
      scroll: false,
    });
  };

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingIdentity) return;
    setSavingIdentity(true);
    setIdentitySaved(false);
    try {
      const updated = await updateProfileIdentity({
        display_name: displayName.trim(),
        avatar_color: avatarColor,
        default_share_progress: defaultShareProgress,
      });
      setOverview(updated);
      setIdentitySaved(true);
      await refreshVerdictsStore();
      setTimeout(() => setIdentitySaved(false), 2600);
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleDeleteVerdict = async (mangaId: number) => {
    setDeletingId(mangaId);
    try {
      await deleteMyMangaVerdict(mangaId);
      setMyVerdicts((prev) => prev.filter((v) => v.meta.manga_id !== mangaId));
      await refreshVerdictsStore();
      const refreshedOverview = await fetchProfileOverview();
      setOverview(refreshedOverview);
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportJson = async () => {
    setExporting("json");
    try {
      const data = await fetchProfileExport();
      const dateStamp = new Date().toISOString().slice(0, 10);
      triggerFileDownload(
        `libcom-backup-${dateStamp}.json`,
        JSON.stringify(data, null, 2),
        "application/json"
      );
    } finally {
      setExporting(null);
    }
  };

  const handleExportCsv = async () => {
    setExporting("csv");
    try {
      const data = await fetchProfileExport();
      const verdictByManga = new Map(data.verdicts.map((v) => [v.manga_id, v]));
      const statusLabelMap = new Map(STATUS_META.map((s) => [s.key, s.label]));

      // Aggregate read chapters per manga for crisp readable columns
      const historyStats = new Map<
        number,
        { lastChapter: string; count: number; title: string; source: string; url: string }
      >();
      for (const h of data.history || []) {
        const existing = historyStats.get(h.manga_id);
        if (!existing) {
          historyStats.set(h.manga_id, {
            lastChapter: h.chapter_number ? `Ch. ${h.chapter_number}` : "",
            count: 1,
            title: h.title,
            source: h.source,
            url: h.url,
          });
        } else {
          existing.count += 1;
        }
      }

      const rows = [
        [
          "Title",
          "Status",
          "Last Read Chapter",
          "Chapters Read",
          "Source",
          "Verdict",
          "Score (/10)",
          "Note",
          "URL",
        ],
      ];
      const seen = new Set<number>();

      for (const lib of data.library) {
        seen.add(lib.manga_id);
        const v = verdictByManga.get(lib.manga_id);
        const hs = historyStats.get(lib.manga_id);
        rows.push([
          lib.title,
          statusLabelMap.get(lib.status) || lib.status,
          hs ? hs.lastChapter : "",
          hs ? String(hs.count) : "0",
          getSourceAlias(lib.source),
          v ? VERDICT_META[v.verdict as VerdictKind]?.label || v.verdict : "",
          v && v.score !== null ? String(v.score) : "",
          v ? v.body : "",
          lib.url,
        ]);
      }

      // Include series with verdicts or reading history not explicitly in library
      for (const v of data.verdicts) {
        if (seen.has(v.manga_id)) continue;
        seen.add(v.manga_id);
        const hs = historyStats.get(v.manga_id);
        rows.push([
          v.title,
          "",
          hs ? hs.lastChapter : "",
          hs ? String(hs.count) : "0",
          getSourceAlias(v.source),
          VERDICT_META[v.verdict as VerdictKind]?.label || v.verdict,
          v.score !== null ? String(v.score) : "",
          v.body,
          v.url,
        ]);
      }

      for (const [mangaId, hs] of historyStats.entries()) {
        if (seen.has(mangaId)) continue;
        rows.push([
          hs.title,
          "",
          hs.lastChapter,
          String(hs.count),
          getSourceAlias(hs.source),
          "",
          "",
          "",
          hs.url,
        ]);
      }

      const csv = rows.map((r) => r.map(csvEscape).join(",")).join("\n");
      const dateStamp = new Date().toISOString().slice(0, 10);
      triggerFileDownload(
        `libcom-list-${dateStamp}.csv`,
        csv,
        "text/csv;charset=utf-8;"
      );
    } finally {
      setExporting(null);
    }
  };

  const parseImportText = (filename: string, rawText: string) => {
    setImportFeedback(null);
    setBackupHistory([]);
    setBackupLinks([]);
    setBackupProfile(null);
    const trimmed = rawText.trim();
    if (!trimmed) return;

    const parsed: ImportCandidate[] = [];

    if (filename.endsWith(".json") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        const obj = JSON.parse(trimmed);
        const libList = Array.isArray(obj?.library) ? obj.library : Array.isArray(obj) ? obj : [];
        const verdictList = Array.isArray(obj?.verdicts) ? obj.verdicts : [];
        if (Array.isArray(obj?.history)) setBackupHistory(obj.history);
        if (Array.isArray(obj?.cross_source_links)) setBackupLinks(obj.cross_source_links);
        if (obj?.profile && typeof obj.profile === "object") setBackupProfile(obj.profile);
        setRestoreBackupExtras(true);
        const verdictMap = new Map<string, (typeof verdictList)[number]>();
        for (const v of verdictList) {
          verdictMap.set(String(v.manga_id || v.url || v.title), v);
        }

        const seenKeys = new Set<string>();
        libList.forEach((item: Record<string, unknown>, idx: number) => {
          const title = String(item.title || "").trim();
          if (!title) return;
          const k = String(item.manga_id || item.url || title);
          seenKeys.add(k);
          const v = verdictMap.get(k);
          const hasDirectMatch = Boolean(item.manga_id || (item.source && item.url));
          parsed.push({
            uid: `json-lib-${idx}-${title}`,
            selected: hasDirectMatch,
            title,
            status: normalizeStatusInput(String(item.status || "reading")),
            manga_id: typeof item.manga_id === "number" ? item.manga_id : undefined,
            source: typeof item.source === "string" ? item.source : undefined,
            url: typeof item.url === "string" ? item.url : undefined,
            external_id: typeof item.external_id === "string" ? item.external_id : undefined,
            cover_image: typeof item.cover_image === "string" ? item.cover_image : null,
            verdict: v ? String(v.verdict) : undefined,
            score: v && typeof v.score === "number" ? v.score : null,
            body: v ? String(v.body || "") : undefined,
            share_progress: v ? Boolean(v.share_progress) : false,
            is_spoiler: v ? Boolean(v.is_spoiler) : false,
            matchState: hasDirectMatch ? "ready" : "unmatched",
          });
        });

        verdictList.forEach((v: Record<string, unknown>, idx: number) => {
          const title = String(v.title || "").trim();
          const k = String(v.manga_id || v.url || title);
          if (!title || seenKeys.has(k)) return;
          const hasDirectMatch = Boolean(v.manga_id || (v.source && v.url));
          parsed.push({
            uid: `json-v-${idx}-${title}`,
            selected: hasDirectMatch,
            title,
            status: "",
            manga_id: typeof v.manga_id === "number" ? v.manga_id : undefined,
            source: typeof v.source === "string" ? v.source : undefined,
            url: typeof v.url === "string" ? v.url : undefined,
            verdict: String(v.verdict || ""),
            score: typeof v.score === "number" ? v.score : null,
            body: String(v.body || ""),
            share_progress: Boolean(v.share_progress),
            is_spoiler: Boolean(v.is_spoiler),
            matchState: hasDirectMatch ? "ready" : "unmatched",
          });
        });

        setCandidates(parsed);
        return;
      } catch {
        setImportFeedback("Could not parse JSON file. Make sure it's a valid Libcom backup.");
        return;
      }
    }

    if (filename.endsWith(".xml") || trimmed.startsWith("<")) {
      try {
        const doc = new DOMParser().parseFromString(trimmed, "application/xml");
        const nodes = Array.from(doc.querySelectorAll("manga"));
        nodes.forEach((node, idx) => {
          const title = node.querySelector("manga_title")?.textContent?.trim() || "";
          if (!title) return;
          const status = normalizeStatusInput(node.querySelector("my_status")?.textContent);
          const rawScore = Number(node.querySelector("my_score")?.textContent || "0");
          parsed.push({
            uid: `xml-${idx}-${title}`,
            selected: false,
            title,
            status,
            score: rawScore >= 1 && rawScore <= 10 ? rawScore : null,
            matchState: "unmatched",
          });
        });
        setCandidates(parsed);
        return;
      } catch {
        setImportFeedback("Could not parse XML file.");
        return;
      }
    }

    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    lines.forEach((line, idx) => {
      if (idx === 0 && line.toLowerCase().startsWith("title,")) return;
      const parts = line.split(",");
      const title = parts[0].replace(/^"|"$/g, "").trim();
      if (!title) return;
      const status = parts[1]
        ? normalizeStatusInput(parts[1].replace(/^"|"$/g, ""))
        : "reading";
      parsed.push({
        uid: `txt-${idx}-${title}`,
        selected: false,
        title,
        status,
        matchState: "unmatched",
      });
    });
    setCandidates(parsed);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      parseImportText(file.name.toLowerCase(), String(reader.result || ""));
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleMatchUnmatched = async () => {
    const toMatch = candidates.filter(
      (c) => c.matchState === "unmatched" || c.matchState === "not_found"
    );
    if (toMatch.length === 0 || matchingAll) return;

    setMatchingAll(true);
    setImportFeedback(null);

    for (const item of toMatch) {
      setCandidates((prev) =>
        prev.map((c) => (c.uid === item.uid ? { ...c, matchState: "matching" } : c))
      );
      try {
        const hits: Manga[] = await searchManga(item.title, undefined, 5);
        const best = Array.isArray(hits) && hits.length > 0 ? hits[0] : null;
        if (best) {
          setCandidates((prev) =>
            prev.map((c) =>
              c.uid === item.uid
                ? {
                    ...c,
                    selected: true,
                    manga_id: best.id,
                    title: best.title,
                    source: best.source?.name,
                    url: best.url,
                    external_id: best.external_id,
                    cover_image: best.cover_image,
                    matchState: "ready",
                  }
                : c
            )
          );
        } else {
          setCandidates((prev) =>
            prev.map((c) =>
              c.uid === item.uid ? { ...c, selected: false, matchState: "not_found" } : c
            )
          );
        }
      } catch {
        setCandidates((prev) =>
          prev.map((c) =>
            c.uid === item.uid ? { ...c, selected: false, matchState: "not_found" } : c
          )
        );
      }
    }

    setMatchingAll(false);
  };

  const handleCommitImport = async () => {
    const readySelected = candidates.filter(
      (c) => c.selected && c.matchState === "ready"
    );
    const hasExtras =
      restoreBackupExtras &&
      (backupHistory.length > 0 || backupLinks.length > 0 || backupProfile !== null);
    if ((readySelected.length === 0 && !hasExtras) || importing) return;

    setImporting(true);
    setImportFeedback(null);
    try {
      const items: ProfileImportItem[] = readySelected.map((c) => ({
        manga_id: c.manga_id,
        title: c.title,
        source: c.source,
        url: c.url,
        external_id: c.external_id,
        cover_image: c.cover_image,
        status: c.status || undefined,
        verdict: c.verdict,
        score: c.score,
        body: c.body,
        share_progress: c.share_progress,
        is_spoiler: c.is_spoiler,
      }));
      const res = await importProfileData({
        items,
        history: restoreBackupExtras ? backupHistory : [],
        cross_source_links: restoreBackupExtras ? backupLinks : [],
        profile: restoreBackupExtras ? backupProfile : null,
      });
      const parts = [
        `${res.imported_library} library`,
        `${res.imported_verdicts} verdicts`,
        `${res.imported_history} read chapters`,
      ];
      if (res.imported_links > 0) parts.push(`${res.imported_links} source links`);
      if (res.profile_restored) parts.push("profile settings");
      setImportFeedback(
        `Restored ${parts.join(" · ")}${res.skipped ? ` (${res.skipped} skipped)` : ""}.`
      );
      setCandidates([]);
      setBackupHistory([]);
      setBackupLinks([]);
      setBackupProfile(null);
      setPasteInput("");
      await refreshVerdictsStore();
      const [ov, verdicts] = await Promise.all([
        fetchProfileOverview(),
        fetchProfileVerdicts(),
      ]);
      setOverview(ov);
      setDisplayName(ov.custom_display_name || ov.display_name || "");
      setAvatarColor(ov.avatar_color || "#e63946");
      setDefaultShareProgress(Boolean(ov.default_share_progress));
      setMyVerdicts(Array.isArray(verdicts) ? verdicts : []);
    } catch (err) {
      setImportFeedback(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  // Prepare My Verdicts with identical summary objects to Recommended tab
  const verdictEntries = useMemo(() => {
    return myVerdicts
      .map((item) => {
        const note = mapProfileNote(item);
        const summary = summarizeNotes([note]);
        return summary ? { item, note, summary } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => (b.summary.avgScore ?? -1) - (a.summary.avgScore ?? -1));
  }, [myVerdicts]);

  const verdictGroupCounts = useMemo(() => {
    const map: Record<VerdictGroupFilter, number> = {
      all: verdictEntries.length,
      recommended: 0,
      not_recommended: 0,
      mid: 0,
    };
    for (const e of verdictEntries) {
      map[e.summary.meta.group] = (map[e.summary.meta.group] || 0) + 1;
    }
    return map;
  }, [verdictEntries]);

  const filteredMyVerdicts = useMemo(() => {
    const q = verdictQuery.trim().toLowerCase();
    return verdictEntries.filter(({ item, summary }) => {
      if (verdictGroup !== "all" && summary.meta.group !== verdictGroup) {
        return false;
      }
      if (q) {
        const titleHit = item.meta.title.toLowerCase().includes(q);
        const bodyHit = item.note.body.toLowerCase().includes(q);
        if (!titleHit && !bodyHit) return false;
      }
      return true;
    });
  }, [verdictEntries, verdictGroup, verdictQuery]);

  const readyCount = candidates.filter((c) => c.selected && c.matchState === "ready").length;
  const unmatchedCount = candidates.filter(
    (c) => c.matchState === "unmatched" || c.matchState === "not_found"
  ).length;
  const gridClasses = getGridClasses(uiSize);
  const previewName = displayName.trim() || overview?.display_name || "Reader";
  const previewInitial = previewName[0]?.toUpperCase() || "L";
  const totalLib = overview?.stats.total_library || 0;

  return (
    <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec] relative pb-28 md:pb-20">
      <AmbientInkCanvas />
      <Navbar />

      <main className="relative z-[1]">
        {authStatus === "loading" || loading ? (
          <div className="pt-36">
            <LoadingSpinner text="Loading your sanctuary..." size="lg" />
          </div>
        ) : !session ? (
          <div className="max-w-lg mx-auto px-4 pt-36 text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-[#e63946]/15 text-[#e63946] flex items-center justify-center mx-auto">
              <User className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-2xl font-bold">
                Sign in to view your Profile
              </h1>
              <p className="text-sm text-[#a5a8b8]">
                Customize your Circle identity, manage your verdicts, and export or import your manga list.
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
            {/* Atmospheric Borderless Profile Banner (Matches Library Sanctuary) */}
            <section className="relative pt-24 pb-8 overflow-hidden">
              <div className="details-ink-shield absolute inset-0 z-0 pointer-events-none" />
              <div
                className="absolute inset-0 z-[1] pointer-events-none opacity-30"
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

              <div className="relative z-10 max-w-[1460px] mx-auto px-4 sm:px-7 space-y-8">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                  {/* Avatar + Display Name */}
                  <div className="flex items-center gap-5 min-w-0">
                    <div
                      className="w-20 h-20 rounded-full overflow-hidden shrink-0 flex items-center justify-center font-display text-3xl font-extrabold text-white"
                      style={{
                        backgroundColor: avatarColor,
                        boxShadow: `0 0 0 2.5px ${avatarColor}99, 0 14px 36px ${avatarColor}38`,
                      }}
                    >
                      {session.user?.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={session.user.image}
                          alt={previewName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        previewInitial
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#e63946]">
                        Reader Sanctuary
                      </p>
                      <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-display text-[#f7f4ec] truncate mt-0.5">
                        {overview?.display_name || session.user?.name || "Reader"}
                      </h1>
                      <p className="text-xs sm:text-sm text-[#8f95ab] truncate mt-1">
                        {session.user?.email}
                        {overview?.stats.favorite_source && (
                          <>
                            <span className="mx-2 text-[#4c5268]">·</span>
                            <span>
                              Top source:{" "}
                              <strong className="text-[#cfd3e0] font-semibold">
                                {getSourceAlias(overview.stats.favorite_source)}
                              </strong>
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Clean Open Editorial Stat Strip (Zero Boxes!) */}
                  {overview && (
                    <div className="flex flex-wrap items-center gap-8 sm:gap-10 pb-1">
                      <div>
                        <div className="font-mono text-2xl sm:text-3xl font-bold text-[#f7f4ec] tabular leading-none">
                          {overview.stats.total_library}
                        </div>
                        <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#7c8299] mt-1.5">
                          In Library
                        </div>
                      </div>
                      <div className="h-8 w-px bg-white/[0.08]" />
                      <div>
                        <div className="font-mono text-2xl sm:text-3xl font-bold text-[#f7f4ec] tabular leading-none">
                          {overview.stats.total_chapters_read}
                        </div>
                        <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#7c8299] mt-1.5">
                          Chapters Read
                        </div>
                      </div>
                      <div className="h-8 w-px bg-white/[0.08]" />
                      <div>
                        <div className="font-mono text-2xl sm:text-3xl font-bold text-[#c084fc] tabular leading-none">
                          {overview.stats.total_verdicts}
                        </div>
                        <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#7c8299] mt-1.5">
                          Verdicts
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Primary Sumi-e Brush Tabs */}
                <div className="flex items-center gap-6 overflow-x-auto no-scrollbar py-2 px-3 border-t border-white/[0.06] pt-5">
                  <button
                    type="button"
                    data-ink="filter"
                    data-active={activeTab === "overview" ? "true" : "false"}
                    onClick={() => setTab("overview")}
                    className={`pressable px-4 py-1.5 text-sm font-bold whitespace-nowrap ${
                      activeTab === "overview"
                        ? "text-white"
                        : "text-[#7a7f96] hover:text-[#cfd3e0]"
                    }`}
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>Overview &amp; Identity</span>
                  </button>

                  <button
                    type="button"
                    data-ink="filter"
                    data-active={activeTab === "verdicts" ? "true" : "false"}
                    onClick={() => setTab("verdicts")}
                    className={`pressable px-4 py-1.5 text-sm font-bold whitespace-nowrap ${
                      activeTab === "verdicts"
                        ? "text-white"
                        : "text-[#7a7f96] hover:text-[#cfd3e0]"
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>My Verdicts</span>
                    <span className="font-mono text-xs opacity-80 tabular">
                      {myVerdicts.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-ink="filter"
                    data-active={activeTab === "backup" ? "true" : "false"}
                    onClick={() => setTab("backup")}
                    className={`pressable px-4 py-1.5 text-sm font-bold whitespace-nowrap ${
                      activeTab === "backup"
                        ? "text-white"
                        : "text-[#7a7f96] hover:text-[#cfd3e0]"
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Import / Export</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Tab Content Container */}
            <div className="max-w-[1460px] mx-auto px-4 sm:px-7 mt-2">
              {/* TAB 1: BORDERLESS EDITORIAL OVERVIEW & IDENTITY */}
              {activeTab === "overview" && overview && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 stage-enter">
                  {/* Left: Open Editorial Reading Breakdown */}
                  <div className="lg:col-span-6 space-y-10">
                    {/* Library Status Distribution Bar + Hairline Rows */}
                    <div className="space-y-5">
                      <div className="flex items-end justify-between">
                        <div>
                          <p className="text-[11px] font-mono uppercase tracking-[0.15em] text-[#3ab8c8]">
                            Reading Distribution
                          </p>
                          <h2 className="font-display text-2xl font-extrabold tracking-display mt-0.5">
                            Library Breakdown
                          </h2>
                        </div>
                        <Link
                          href="/library"
                          className="text-xs font-semibold text-[#a5a8b8] hover:text-white inline-flex items-center gap-1 transition-colors"
                        >
                          <span>Open Library</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>

                      {/* Sleek Proportional Progress Bar */}
                      <div className="h-2.5 w-full rounded-full bg-white/[0.06] overflow-hidden flex gap-0.5">
                        {totalLib > 0 ? (
                          STATUS_META.map((st) => {
                            const count =
                              overview.stats.library_by_status[st.key] || 0;
                            if (count === 0) return null;
                            const pct = (count / totalLib) * 100;
                            return (
                              <div
                                key={st.key}
                                title={`${st.label}: ${count}`}
                                className="h-full first:rounded-l-full last:rounded-r-full transition-all duration-500"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: st.color,
                                }}
                              />
                            );
                          })
                        ) : (
                          <div className="h-full w-full bg-white/[0.05]" />
                        )}
                      </div>

                      {/* Clean Hairline List (Zero nested boxes!) */}
                      <div className="divide-y divide-white/[0.06]">
                        {STATUS_META.map((st) => {
                          const count =
                            overview.stats.library_by_status[st.key] || 0;
                          const pct =
                            totalLib > 0
                              ? Math.round((count / totalLib) * 100)
                              : 0;
                          return (
                            <div
                              key={st.key}
                              className="py-3 flex items-center justify-between text-sm"
                            >
                              <div className="flex items-center gap-3">
                                <span
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{
                                    backgroundColor: st.color,
                                    boxShadow: `0 0 10px ${st.color}66`,
                                  }}
                                />
                                <span className="font-medium text-[#e3e6f2]">
                                  {st.label}
                                </span>
                              </div>
                              <div className="flex items-center gap-4 font-mono tabular">
                                <span className="text-xs text-[#676c82]">
                                  {pct}%
                                </span>
                                <span className="text-sm font-bold text-[#f7f4ec] w-7 text-right">
                                  {count}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Verdicts Breakdown Strip */}
                    <div className="space-y-4 pt-6 border-t border-white/[0.07]">
                      <div className="flex items-end justify-between">
                        <div>
                          <p className="text-[11px] font-mono uppercase tracking-[0.15em] text-[#c084fc]">
                            Your Taste
                          </p>
                          <h2 className="font-display text-2xl font-extrabold tracking-display mt-0.5">
                            Verdict Breakdown
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTab("verdicts")}
                          className="text-xs font-semibold text-[#a5a8b8] hover:text-white inline-flex items-center gap-1 transition-colors"
                        >
                          <span>View All</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {(["peak", "good", "mid", "skip"] as VerdictKind[]).map(
                          (kind) => {
                            const vm = VERDICT_META[kind];
                            const cnt =
                              overview.stats.verdicts_by_kind[kind] || 0;
                            return (
                              <span
                                key={kind}
                                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold"
                                style={{
                                  backgroundColor: vm.solidBg,
                                  color: vm.color,
                                  boxShadow: `inset 0 0 0 1px ${vm.ring}`,
                                }}
                              >
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: vm.dot }}
                                />
                                <span>{vm.label}</span>
                                <span className="font-mono font-bold text-white/90 tabular ml-0.5">
                                  {cnt}
                                </span>
                              </span>
                            );
                          }
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Clean Identity & Privacy Column */}
                  <form
                    onSubmit={handleSaveIdentity}
                    className="lg:col-span-6 space-y-7 lg:pl-8 lg:border-l lg:border-white/[0.06]"
                  >
                    <div>
                      <p className="text-[11px] font-mono uppercase tracking-[0.15em] text-[#e63946]">
                        Circle Identity &amp; Privacy
                      </p>
                      <h2 className="font-display text-2xl font-extrabold tracking-display mt-0.5">
                        How Friends See You
                      </h2>
                    </div>

                    {/* Live Badge Preview */}
                    <div className="flex items-center justify-between gap-4 py-3.5 px-4 rounded-2xl bg-[#111420]/75">
                      <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#7c8299]">
                        Live Preview
                      </span>
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-7 h-7 rounded-full text-xs font-bold text-white flex items-center justify-center shrink-0"
                          style={{ backgroundColor: avatarColor }}
                        >
                          {previewInitial}
                        </span>
                        <span className="text-sm font-semibold text-[#f7f4ec]">
                          {previewName}
                        </span>
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                          style={{
                            backgroundColor: VERDICT_META.peak.solidBg,
                            color: VERDICT_META.peak.color,
                            boxShadow: `inset 0 0 0 1px ${VERDICT_META.peak.ring}`,
                          }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: VERDICT_META.peak.dot }}
                          />
                          Peak · ★ 9.5/10
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#cfd3e0]">
                        Display Name
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. Berk, ShadowMonarch..."
                        className="w-full h-11 px-4 rounded-xl bg-[#111420] text-sm text-[#f7f4ec] placeholder:text-[#5e647a] focus:outline-none focus:ring-1 focus:ring-[#e63946]/70"
                      />
                    </div>

                    <div className="space-y-3">
                      <span className="block text-xs font-medium text-[#cfd3e0]">
                        Verdict Badge Color
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        {AVATAR_SWATCHES.map((sw) => {
                          const active = avatarColor.toLowerCase() === sw.hex;
                          return (
                            <button
                              key={sw.hex}
                              type="button"
                              onClick={() => setAvatarColor(sw.hex)}
                              title={sw.name}
                              aria-label={sw.name}
                              className={`pressable w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                                active
                                  ? "scale-110 ring-2 ring-white/90"
                                  : "opacity-75 hover:opacity-100"
                              }`}
                              style={{
                                backgroundColor: sw.hex,
                                boxShadow: active
                                  ? `0 0 20px ${sw.hex}99`
                                  : "none",
                              }}
                            >
                              {active && (
                                <Check className="w-4 h-4 text-white" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-white/[0.06]">
                      <InkCheckbox
                        checked={defaultShareProgress}
                        onChange={setDefaultShareProgress}
                        label="Share my reading progress by default"
                        description="Off by default — your chapter progress stays private unless you opt in"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4 pt-2">
                      <span className="text-xs text-[#4ade80] font-medium">
                        {identitySaved ? "✓ Saved to your profile" : ""}
                      </span>
                      <button
                        type="submit"
                        disabled={savingIdentity}
                        data-ink="cta"
                        data-active="true"
                        className="pressable px-7 h-11 text-sm font-extrabold text-white disabled:opacity-50"
                      >
                        {savingIdentity ? "Saving..." : "Save Profile"}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* TAB 2: MY VERDICTS (Identical Studio Experience to Recommended Tab!) */}
              {activeTab === "verdicts" && (
                <div className="space-y-6 stage-enter">
                  {/* Toolbar: Filter Tabs + Search + Poster Grid / With Notes Toggle */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 overflow-x-auto no-scrollbar py-1 px-2">
                      {VERDICT_GROUP_TABS.map((tab) => {
                        const active = verdictGroup === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            data-ink="filter"
                            data-active={active ? "true" : "false"}
                            onClick={() => setVerdictGroup(tab.id)}
                            className={`pressable px-3.5 py-1 text-sm font-bold whitespace-nowrap ${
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
                              {verdictGroupCounts[tab.id]}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="relative flex-1 sm:flex-none sm:w-64">
                        <Search className="w-4 h-4 text-[#676c82] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={verdictQuery}
                          onChange={(e) => setVerdictQuery(e.target.value)}
                          placeholder="Filter your verdicts..."
                          className="w-full h-10 pl-10 pr-4 rounded-full bg-[#111420]/90 text-sm text-[#f7f4ec] placeholder:text-[#676c82] focus:outline-none focus:ring-1 focus:ring-[#a855f7]/60"
                        />
                      </div>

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

                  {filteredMyVerdicts.length === 0 ? (
                    <div className="rounded-2xl bg-[#111420]/65 p-12 text-center space-y-2">
                      <p className="font-display text-lg font-bold">
                        No verdicts found
                      </p>
                      <p className="text-sm text-[#969bad]">
                        Open any manga details page to add a verdict and `/10` score.
                      </p>
                    </div>
                  ) : recommendedLayout === "grid" ? (
                    /* Exact Same Poster Grid as Recommended Tab! */
                    <div className={`poster-grid grid ${gridClasses}`}>
                      {filteredMyVerdicts.map(({ item, summary }) => {
                        const href = buildMangaViewHref({
                          source: item.meta.source,
                          mangaId: item.meta.manga_id,
                          url: item.meta.url,
                        });
                        return (
                          <PosterCard
                            key={item.note.id}
                            href={href}
                            title={item.meta.title}
                            coverImage={item.meta.cover_image}
                            source={item.meta.source}
                            mangaId={item.meta.manga_id}
                            leftMeta={summary.meta.label}
                            showScore
                            verdictOverride={summary}
                          />
                        );
                      })}
                    </div>
                  ) : (
                    /* Exact Same With Notes Layout as Recommended Tab + Quick Delete */
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {filteredMyVerdicts.map(({ item, note, summary }) => {
                        const vmeta = summary.meta;
                        const isPeak = summary.primary === "peak";
                        const href = buildMangaViewHref({
                          source: item.meta.source,
                          mangaId: item.meta.manga_id,
                          url: item.meta.url,
                        });
                        const sid = `my-${item.note.id}`;
                        const hidden = note.isSpoiler && !revealedSpoilers[sid];

                        return (
                          <article
                            key={item.note.id}
                            className="rounded-2xl bg-[#111420]/90 p-5 flex flex-col sm:flex-row gap-5 shadow-[inset_0_1px_0_rgba(247,244,236,0.06),0_14px_34px_rgba(0,0,0,0.45)]"
                          >
                            <Link
                              href={href}
                              className={`w-28 sm:w-32 aspect-[2/3] rounded-xl overflow-hidden shrink-0 bg-[#0b0d14] self-start ${
                                isPeak ? "poster-frame-peak" : ""
                              }`}
                            >
                              <MangaCover
                                src={item.meta.cover_image}
                                source={item.meta.source}
                                mangaId={item.meta.manga_id}
                                alt={item.meta.title}
                                className="w-full h-full object-cover object-top hover:scale-105 transition-transform duration-300"
                              />
                            </Link>

                            <div className="flex-1 min-w-0 flex flex-col justify-between gap-3.5">
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <Link
                                      href={href}
                                      className="font-display text-lg font-bold text-[#f7f4ec] hover:text-white line-clamp-1"
                                    >
                                      {item.meta.title}
                                    </Link>
                                    <div className="flex items-center gap-2.5 mt-1 text-xs text-[#969bad]">
                                      <SourceDot source={item.meta.source} />
                                      {note.score !== null && (
                                        <>
                                          <span>·</span>
                                          <span
                                            className="font-mono font-bold tabular"
                                            style={{ color: vmeta.color }}
                                          >
                                            ★ {formatScore(note.score)}/10
                                          </span>
                                        </>
                                      )}
                                      {note.shareProgress && note.progressLabel && (
                                        <>
                                          <span>·</span>
                                          <span className="font-mono text-[11px]">
                                            {note.progressLabel}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>

                                  <span
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0"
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

                              <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
                                <Link
                                  href={href}
                                  className="text-xs font-semibold text-[#a5a8b8] hover:text-white"
                                >
                                  Edit on Manga Page →
                                </Link>
                                <button
                                  type="button"
                                  disabled={deletingId === item.meta.manga_id}
                                  onClick={() =>
                                    handleDeleteVerdict(item.meta.manga_id)
                                  }
                                  className="pressable inline-flex items-center gap-1 text-xs font-semibold text-[#f87171] hover:text-[#fca5a5] disabled:opacity-40"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: IMPORT / EXPORT */}
              {activeTab === "backup" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 stage-enter">
                  {/* Export Column */}
                  <div className="lg:col-span-5 space-y-6">
                    <div>
                      <p className="text-[11px] font-mono uppercase tracking-[0.15em] text-[#3ab8c8]">
                        Export &amp; Backup
                      </p>
                      <h2 className="font-display text-2xl font-extrabold tracking-display mt-0.5">
                        Download Your Data
                      </h2>
                      <p className="text-sm text-[#969bad] mt-1.5 leading-relaxed">
                        Export your full library, Circle verdicts, and reading history in one click.
                      </p>
                    </div>

                    <div className="space-y-3">
                      <button
                        type="button"
                        disabled={exporting !== null}
                        onClick={handleExportJson}
                        className="pressable w-full p-4 rounded-2xl bg-[#111420]/90 hover:bg-[#171b2d] text-left flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-[#e63946]/15 text-[#e63946] flex items-center justify-center shrink-0">
                            <FileJson className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#f7f4ec]">
                              Libcom Full Backup (.json)
                            </div>
                            <div className="text-xs text-[#8e93a8]">
                              All read chapters + Library + Verdicts + Links + Profile
                            </div>
                          </div>
                        </div>
                        {exporting === "json" ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#e63946]" />
                        ) : (
                          <Download className="w-4 h-4 text-[#969bad]" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={exporting !== null}
                        onClick={handleExportCsv}
                        className="pressable w-full p-4 rounded-2xl bg-[#111420]/90 hover:bg-[#171b2d] text-left flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-[#22c55e]/15 text-[#4ade80] flex items-center justify-center shrink-0">
                            <FileSpreadsheet className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#f7f4ec]">
                              Readable List (.csv)
                            </div>
                            <div className="text-xs text-[#8e93a8]">
                              Title, Status, Last Read Ch., Chapters Read, Score &amp; Note
                            </div>
                          </div>
                        </div>
                        {exporting === "csv" ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#4ade80]" />
                        ) : (
                          <Download className="w-4 h-4 text-[#969bad]" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Import Column */}
                  <div className="lg:col-span-7 space-y-5 lg:pl-8 lg:border-l lg:border-white/[0.06]">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-mono uppercase tracking-[0.15em] text-[#c084fc]">
                          Import List
                        </p>
                        <h2 className="font-display text-2xl font-extrabold tracking-display mt-0.5">
                          Restore or Import Titles
                        </h2>
                        <p className="text-xs text-[#969bad] mt-1">
                          Supports Libcom <code className="font-mono">.json</code>, MyAnimeList <code className="font-mono">.xml</code>, <code className="font-mono">.csv</code>, or one title per line. Existing rows are never deleted.
                        </p>
                      </div>

                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".json,.xml,.csv,.txt"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="pressable inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-[#f7f4ec]"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#e63946]" />
                        <span>Upload File</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <textarea
                        rows={4}
                        value={pasteInput}
                        onChange={(e) => setPasteInput(e.target.value)}
                        placeholder={
                          "Or paste titles (one per line, optionally with status):\nSolo Leveling, reading\nOmniscient Reader, completed\nReaper of the Drifting Moon"
                        }
                        className="w-full rounded-2xl bg-[#111420] px-4 py-3.5 text-xs font-mono text-[#f7f4ec] placeholder:text-[#5e647a] focus:outline-none focus:ring-1 focus:ring-[#e63946]/65 resize-y"
                      />
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          disabled={!pasteInput.trim()}
                          onClick={() =>
                            parseImportText("pasted.txt", pasteInput)
                          }
                          className="pressable px-4 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-[#f7f4ec] disabled:opacity-35"
                        >
                          Parse Pasted List
                        </button>
                      </div>
                    </div>

                    {importFeedback && (
                      <div className="rounded-xl bg-[#0f3020] text-[#4ade80] px-4 py-3 text-xs font-medium">
                        {importFeedback}
                      </div>
                    )}

                    {(candidates.length > 0 ||
                      backupHistory.length > 0 ||
                      backupLinks.length > 0 ||
                      backupProfile !== null) && (
                      <div className="space-y-4 pt-4 border-t border-white/[0.06]">
                        {(backupHistory.length > 0 ||
                          backupLinks.length > 0 ||
                          backupProfile !== null) && (
                          <div className="rounded-xl bg-[#111420] px-4 py-3">
                            <InkCheckbox
                              checked={restoreBackupExtras}
                              onChange={setRestoreBackupExtras}
                              label="Also restore full backup data"
                              badge={[
                                backupHistory.length > 0
                                  ? `${backupHistory.length} read chapters`
                                  : null,
                                backupLinks.length > 0
                                  ? `${backupLinks.length} source links`
                                  : null,
                                backupProfile ? "profile settings" : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            />
                          </div>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span className="text-xs font-mono text-[#cfd3e0]">
                            {candidates.length} series · {readyCount} ready to import
                          </span>

                          <div className="flex items-center gap-2.5">
                            {unmatchedCount > 0 && (
                              <button
                                type="button"
                                disabled={matchingAll}
                                onClick={handleMatchUnmatched}
                                className="pressable inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#a855f7]/20 hover:bg-[#a855f7]/35 text-[#c084fc] text-xs font-semibold disabled:opacity-50"
                              >
                                {matchingAll ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Search className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {matchingAll
                                    ? "Matching..."
                                    : `Match ${unmatchedCount} on Sources`}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={
                                (readyCount === 0 &&
                                  !(
                                    restoreBackupExtras &&
                                    (backupHistory.length > 0 ||
                                      backupLinks.length > 0 ||
                                      backupProfile !== null)
                                  )) ||
                                importing
                              }
                              onClick={handleCommitImport}
                              className="pressable px-4 py-1.5 rounded-full bg-[#e63946] hover:bg-[#ff5c6a] text-xs font-bold text-white disabled:opacity-40"
                            >
                              {importing
                                ? "Restoring..."
                                : `Restore Selected (${readyCount})`}
                            </button>
                          </div>
                        </div>

                        <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.05] pr-1">
                          {candidates.map((c) => (
                            <div
                              key={c.uid}
                              className="py-3 flex items-center justify-between gap-3"
                            >
                              <InkCheckbox
                                checked={c.selected}
                                onChange={(val) =>
                                  setCandidates((prev) =>
                                    prev.map((x) =>
                                      x.uid === c.uid
                                        ? { ...x, selected: val }
                                        : x
                                    )
                                  )
                                }
                                label={c.title}
                                badge={c.status || undefined}
                              />

                              <div className="flex items-center gap-2 shrink-0 text-xs">
                                {c.matchState === "ready" && c.source && (
                                  <SourceDot
                                    source={c.source}
                                    className="text-[#4ade80] font-medium"
                                  />
                                )}
                                {c.matchState === "ready" && !c.source && (
                                  <span className="text-[#4ade80] font-mono text-[11px]">
                                    Matched
                                  </span>
                                )}
                                {c.matchState === "matching" && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#c084fc]" />
                                )}
                                {c.matchState === "unmatched" && (
                                  <span className="text-[#969bad] font-mono text-[11px]">
                                    Needs match
                                  </span>
                                )}
                                {c.matchState === "not_found" && (
                                  <span className="text-[#f87171] font-mono text-[11px]">
                                    No match
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0b0d14] text-[#f7f4ec] pt-36">
          <LoadingSpinner text="Loading profile..." size="lg" />
        </div>
      }
    >
      <ProfileInner />
    </Suspense>
  );
}
