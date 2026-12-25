import { getSourceKey } from "@/lib/sourceUtils";

export interface MangaViewHrefInput {
  source: string;
  mangaId?: number | null;
  url?: string | null;
  scrollToChapterId?: number | null;
}

export function buildMangaViewHref({
  source,
  mangaId,
  url,
  scrollToChapterId,
}: MangaViewHrefInput): string {
  const params = new URLSearchParams();
  const normalizedSource = getSourceKey(source);
  if (normalizedSource) params.set("source", normalizedSource);

  if (mangaId !== undefined && mangaId !== null) {
    params.set("manga_id", String(mangaId));
  } else if (url) {
    params.set("url", url);
  }

  if (scrollToChapterId !== undefined && scrollToChapterId !== null) {
    params.set("scroll_to_chapter", String(scrollToChapterId));
  }

  return `/manga/view?${params.toString()}`;
}

export interface ReaderHrefInput {
  source: string;
  chapterId: number;
  url: string;
  mangaId: number;
}

export function buildReaderHref({
  source,
  chapterId,
  url,
  mangaId,
}: ReaderHrefInput): string {
  const params = new URLSearchParams();
  params.set("source", getSourceKey(source));
  params.set("chapter_id", String(chapterId));
  params.set("manga_id", String(mangaId));
  params.set("url", url);
  return `/reader?${params.toString()}`;
}

const SOURCE_COLORS: Record<string, string> = {
  flamecomics: "#e64833",
  asura: "#9b7bff",
  vortexscans: "#34d399",
  manhuaus: "#fb7185",
  thunderscans: "#e8b857",
  aquamanga: "#3ab8c8",
};

export function getSourceColor(sourceName: string): string {
  const key = getSourceKey(sourceName);
  return SOURCE_COLORS[key] || "#9b7bff";
}
