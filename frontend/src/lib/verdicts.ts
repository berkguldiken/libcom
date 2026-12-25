"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  fetchAllVerdicts,
  upsertMyMangaVerdict,
  deleteMyMangaVerdict,
  ApiVerdictBucket,
  ApiVerdictNote,
  VerdictUpsertPayload,
} from "@/lib/api";

export type VerdictKind = "peak" | "good" | "mid" | "skip";
export type VerdictGroup = "recommended" | "not_recommended" | "mid";

export interface VerdictMetaItem {
  label: string;
  short: string;
  group: VerdictGroup;
  color: string;
  bg: string;
  solidBg: string;
  dot: string;
  ring: string;
}

export const VERDICT_META: Record<VerdictKind, VerdictMetaItem> = {
  peak: {
    label: "Peak Manga",
    short: "Peak",
    group: "recommended",
    color: "#c084fc",
    bg: "#2b1644",
    solidBg: "#2b1445",
    dot: "#a855f7",
    ring: "rgba(168, 85, 247, 0.42)",
  },
  good: {
    label: "Recommended",
    short: "Rec",
    group: "recommended",
    color: "#4ade80",
    bg: "#103121",
    solidBg: "#0f3020",
    dot: "#22c55e",
    ring: "rgba(34, 197, 94, 0.38)",
  },
  mid: {
    label: "Mixed",
    short: "Mid",
    group: "mid",
    color: "#facc15",
    bg: "#382a0b",
    solidBg: "#382909",
    dot: "#eab308",
    ring: "rgba(234, 179, 8, 0.38)",
  },
  skip: {
    label: "Not Recommended",
    short: "Skip",
    group: "not_recommended",
    color: "#f87171",
    bg: "#3d151b",
    solidBg: "#40141b",
    dot: "#ef4444",
    ring: "rgba(239, 68, 68, 0.40)",
  },
};

export interface VerdictNote {
  id?: number;
  mangaId?: number;
  userId?: number;
  isMine?: boolean;
  user: string;
  initial: string;
  avatarBg: string;
  verdict: VerdictKind;
  score: number | null; // Optional half-point score (0.5..10.0), visible ONLY on Recommended & Manga View
  body: string;
  shareProgress: boolean; // Privacy opt-in (false by default!)
  progressLabel: string;
  isSpoiler: boolean;
  updatedAt: string;
}

export interface VerdictMangaMeta {
  mangaId: number;
  title: string;
  coverImage?: string | null;
  source: string;
  url?: string;
  latestChapter?: string;
}

export interface VerdictBucket {
  relatedMangaIds: number[];
  meta: VerdictMangaMeta;
  notes: VerdictNote[];
}

export type VerdictStore = Record<string, VerdictBucket>;

export interface VerdictSummary {
  primary: VerdictKind;
  count: number;
  avgScore: number | null;
  scoreCount: number;
  list: VerdictNote[];
  meta: VerdictMetaItem;
}

export function formatScore(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "";
  const rounded = Math.round(Number(val) * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function mapApiNote(n: ApiVerdictNote): VerdictNote {
  return {
    id: n.id,
    mangaId: n.manga_id,
    userId: n.user_id,
    isMine: n.is_mine,
    user: n.user,
    initial: n.initial,
    avatarBg: n.avatar_bg,
    verdict: n.verdict,
    score: n.score,
    body: n.body,
    shareProgress: n.share_progress,
    progressLabel: n.share_progress ? n.progress_label : "",
    isSpoiler: n.is_spoiler,
    updatedAt: n.updated_at,
  };
}

function mapApiBuckets(buckets: ApiVerdictBucket[]): VerdictStore {
  const next: VerdictStore = {};
  for (const b of buckets) {
    next[b.key] = {
      relatedMangaIds: b.related_manga_ids || [b.meta.manga_id],
      meta: {
        mangaId: b.meta.manga_id,
        title: b.meta.title,
        coverImage: b.meta.cover_image,
        source: b.meta.source,
        url: b.meta.url,
      },
      notes: (b.notes || []).map(mapApiNote),
    };
  }
  return next;
}

export function summarizeNotes(list: VerdictNote[]): VerdictSummary | null {
  if (!list.length) return null;
  const counts: Record<VerdictKind, number> = { peak: 0, good: 0, mid: 0, skip: 0 };
  let scoreSum = 0;
  let scoreCount = 0;

  for (const n of list) {
    counts[n.verdict] = (counts[n.verdict] || 0) + 1;
    if (typeof n.score === "number" && !Number.isNaN(n.score)) {
      scoreSum += n.score;
      scoreCount++;
    }
  }

  let primary: VerdictKind = list[0].verdict;
  if (counts.skip >= list.length / 2) primary = "skip";
  else if (counts.peak > 0 && counts.skip === 0) primary = "peak";
  else if (counts.good > 0 && counts.skip === 0) primary = "good";
  else primary = "mid";

  const avgScore = scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 10) / 10 : null;
  return {
    primary,
    count: list.length,
    avgScore,
    scoreCount,
    list,
    meta: VERDICT_META[primary],
  };
}

function normalizeTitleKey(title?: string): string {
  return (title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

export function findVerdictBucket(
  store: VerdictStore,
  mangaId?: number | null,
  title?: string
): VerdictBucket | null {
  const buckets = Object.values(store);
  if (mangaId !== undefined && mangaId !== null) {
    for (const bucket of buckets) {
      if (
        bucket.meta.mangaId === mangaId ||
        bucket.relatedMangaIds.includes(mangaId)
      ) {
        if (bucket.notes.length) return bucket;
      }
    }
  }
  if (title) {
    const norm = normalizeTitleKey(title);
    if (norm) {
      for (const bucket of buckets) {
        if (
          normalizeTitleKey(bucket.meta.title) === norm &&
          bucket.notes.length
        ) {
          return bucket;
        }
      }
    }
  }
  return null;
}

// Shared reactive store hydrated from Django /api/verdicts
const EMPTY_STORE: VerdictStore = {};
let currentStore: VerdictStore = EMPTY_STORE;
let hasLoadedOnce = false;
let inflightLoad: Promise<void> | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const cb of listeners) cb();
}

export async function refreshVerdictsStore(): Promise<void> {
  if (inflightLoad) return inflightLoad;
  inflightLoad = fetchAllVerdicts()
    .then((buckets) => {
      if (Array.isArray(buckets)) {
        currentStore = mapApiBuckets(buckets);
        hasLoadedOnce = true;
        notifyListeners();
      }
    })
    .catch(() => {
      // Keep last known store if network/backend temporarily unavailable
    })
    .finally(() => {
      inflightLoad = null;
    });
  return inflightLoad;
}

function subscribeVerdicts(callback: () => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function getClientSnapshot(): VerdictStore {
  return currentStore;
}

function getServerSnapshot(): VerdictStore {
  return EMPTY_STORE;
}

export function useVerdictStore() {
  const store = useSyncExternalStore(
    subscribeVerdicts,
    getClientSnapshot,
    getServerSnapshot
  );

  useEffect(() => {
    if (!hasLoadedOnce) {
      refreshVerdictsStore();
    }
  }, []);

  return {
    store,
    refresh: refreshVerdictsStore,
    getSummary: (mangaId?: number | null, title?: string): VerdictSummary | null => {
      const bucket = findVerdictBucket(store, mangaId, title);
      return bucket ? summarizeNotes(bucket.notes) : null;
    },
    getNotes: (mangaId?: number | null, title?: string): VerdictNote[] => {
      const bucket = findVerdictBucket(store, mangaId, title);
      return bucket ? bucket.notes : [];
    },
    saveNoteRemote: async (
      mangaId: number,
      payload: VerdictUpsertPayload
    ): Promise<VerdictNote> => {
      const saved = await upsertMyMangaVerdict(mangaId, payload);
      await refreshVerdictsStore();
      return mapApiNote(saved);
    },
    deleteNoteRemote: async (mangaId: number): Promise<void> => {
      await deleteMyMangaVerdict(mangaId);
      await refreshVerdictsStore();
    },
  };
}
