export interface Source {
    id: number;
    name: string;
    base_url: string;
    is_active: boolean;
}

export interface Chapter {
    id: number;
    title?: string;
    number: string;
    external_id: string;
    url: string;
    published_at?: string;
}

export interface Manga {
    id: number;
    title: string;
    description?: string;
    cover_image?: string;
    source_id: number;
    source: Source;  // Include full source object
    external_id: string;
    url: string;
    author?: string;
    status?: string;
}

export interface MangaDetail extends Manga {
    chapters: Chapter[];
}

export interface SourceChapterUpdate {
    source: string;
    url: string;
    manga_id?: number;
    latest_chapter: string;
    published_at: string;
}

export interface LatestUpdate {
    title: string;
    cover_image?: string;
    updates: SourceChapterUpdate[];
}

export interface HistoryEntry {
    id: number;
    manga: Manga;
    chapter: Chapter;
    page: number;
    total_pages: number;
    last_read_at: string;
    latest_chapter_number?: string | null;
}

export interface LibraryEntry {
    id: number;
    manga: Manga;
    status: string;
    created_at: string;
    unread_chapters?: number;
    total_chapters?: number;
}
