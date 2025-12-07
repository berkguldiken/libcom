import { getSession, signOut } from "next-auth/react";
import { getLockdownToken } from "@/contexts/LockdownContext";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';

// Session caching to reduce redundant fetches
let cachedSession: any = null;
let sessionFetchPromise: Promise<any> | null = null;

async function getFreshSession() {
    // Return cached if still valid (more than 5 min until expiry)
    if (cachedSession) {
        const exp = cachedSession.accessTokenExpires as number | undefined;
        if (exp && Date.now() < exp - 5 * 60 * 1000) {
            return cachedSession;
        }
    }

    // Dedupe concurrent fetches - return existing promise if one is in flight
    if (sessionFetchPromise) {
        return sessionFetchPromise;
    }

    sessionFetchPromise = getSession({ broadcast: true })
        .then(session => {
            cachedSession = session;
            sessionFetchPromise = null;

            // If session needs refresh, trigger one more fetch
            const exp = (session as any)?.accessTokenExpires as number | undefined;
            const needsRefresh = exp && Date.now() > exp - 5 * 60 * 1000;
            if (needsRefresh) {
                return getSession({ broadcast: true }).then(refreshed => {
                    cachedSession = refreshed;
                    return refreshed;
                });
            }

            return session;
        })
        .catch(err => {
            console.warn('getFreshSession: fallback to cached session', err);
            sessionFetchPromise = null;
            return getSession();
        });

    return sessionFetchPromise;
}

// Clear cached session (called after sign out or auth errors)
export function clearSessionCache() {
    cachedSession = null;
    sessionFetchPromise = null;
}

async function getAuthHeaders() {
    const session = await getFreshSession();
    console.log('🔍 SESSION in getAuthHeaders:', session ? 'exists' : 'null');
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
    };
    if (session && (session as any).accessToken) {
        headers['Authorization'] = `Bearer ${(session as any).accessToken}`;
        console.log('✅ Added Authorization header');
    } else {
        console.warn('⚠️ No accessToken in session!');
    }

    // Add lockdown token if available
    const lockdownToken = getLockdownToken();
    if (lockdownToken) {
        headers['X-Lockdown-Token'] = lockdownToken;
    }

    return headers;
}

// Wrapper for fetch that automatically includes auth headers
async function apiFetch(url: string, options: RequestInit = {}) {
    const headers = await getAuthHeaders();
    const res = await fetch(url, {
        ...options,
        headers: {
            ...headers,
            ...(options.headers || {}),
        },
    });

    if (res.status === 401) {
        console.warn('⚠️ API returned 401 - Session expired, signing out');
        if (typeof window !== 'undefined') {
            // Clear cached session
            clearSessionCache();
            // Dispatch event for any listeners
            window.dispatchEvent(new Event('auth:error'));
            // Force NextAuth to clear the stale session
            await signOut({ redirect: false });
        }
    }

    return res;
}


export async function fetchMangas(search?: string) {
    const params = new URLSearchParams();
    if (search) params.append('search', search);

    const res = await apiFetch(`${API_BASE}/manga?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch mangas');
    return res.json();
}

export async function fetchMangaDetails(id: number) {
    const res = await apiFetch(`${API_BASE}/manga/${id}`);
    if (!res.ok) throw new Error('Failed to fetch manga details');
    return res.json();
}

export async function fetchSources() {
    const res = await apiFetch(`${API_BASE}/sources`);
    if (!res.ok) throw new Error('Failed to fetch sources');
    return res.json();
}

export async function createSource(name: string, base_url: string) {
    const res = await apiFetch(`${API_BASE}/sources`, {
        method: 'POST',
        body: JSON.stringify({ name, base_url }),
    });
    if (!res.ok) throw new Error('Failed to create source');
    return res.json();
}

export async function fetchLatestUpdates(source?: string, offset: number = 0, limit: number = 20) {
    const params = new URLSearchParams();
    if (source) params.append('source', source);
    params.append('offset', offset.toString());
    params.append('limit', limit.toString());

    const res = await apiFetch(`${API_BASE}/manga/latest?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch latest updates');
    return res.json();
}

export async function importManga(source: string, url: string, external_id: string) {
    console.log('Importing manga with payload:', { source, url, external_id });
    const res = await apiFetch(`${API_BASE}/manga/import`, {
        method: 'POST',
        body: JSON.stringify({ source, url, external_id }),
    });
    if (!res.ok) {
        const text = await res.text();
        console.error('Import failed:', res.status, text);
        throw new Error(`Failed to import manga: ${res.status} ${text}`);
    }
    return res.json();
}

export async function fetchChapterImages(source: string, url: string) {
    const params = new URLSearchParams();
    params.append('source', source);
    params.append('url', url);

    const res = await apiFetch(`${API_BASE}/manga/chapter/images?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch chapter images');
    return res.json();
}

export async function updateHistory(mangaId: number, chapterId: number, page: number = 1) {
    const res = await apiFetch(`${API_BASE}/history`, {
        method: 'POST',
        body: JSON.stringify({ manga_id: mangaId, chapter_id: chapterId, page }),
    });
    if (!res.ok) throw new Error('Failed to update history');
    return res.json();
}

export async function fetchHistory(limit: number = 10, offset: number = 0) {
    const params = new URLSearchParams();
    params.append('limit', limit.toString());
    params.append('offset', offset.toString());

    const res = await apiFetch(`${API_BASE}/history?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch history');
    return res.json();
}

export async function deleteHistory(historyId: number) {
    const res = await apiFetch(`${API_BASE}/history/${historyId}`, {
        method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to delete history');
    return res.json();
}

export async function fetchLibrary() {
    const res = await apiFetch(`${API_BASE}/library`);
    if (!res.ok) throw new Error('Failed to fetch library');
    return res.json();
}

export async function updateLibraryStatus(mangaId: number, status: string) {
    const res = await apiFetch(`${API_BASE}/library`, {
        method: 'POST',
        body: JSON.stringify({ manga_id: mangaId, status }),
    });
    if (!res.ok) throw new Error('Failed to update library status');
    return res.json();
}

export async function removeFromLibrary(mangaId: number) {
    const res = await apiFetch(`${API_BASE}/library/${mangaId}`, {
        method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to remove from library');
    return res.json();
}

export function getProxyImageUrl(url: string, source: string) {
    return `${API_BASE}/proxy/image?url=${encodeURIComponent(url)}&source=${source}`;
}

// Settings API
export interface UserSettings {
    id: number;
    ui_size: string;
    show_background_effects: boolean;
    reader_image_size: number;
    updated_at: string;
}

export async function fetchSettings(): Promise<UserSettings> {
    const res = await apiFetch(`${API_BASE}/settings`);
    if (!res.ok) throw new Error('Failed to fetch settings');
    return res.json();
}

export async function updateSettings(settings: Partial<Omit<UserSettings, 'id' | 'updated_at'>>): Promise<UserSettings> {
    const res = await apiFetch(`${API_BASE}/settings`, {
        method: 'POST',
        body: JSON.stringify(settings),
    });
    if (!res.ok) throw new Error('Failed to update settings');
    return res.json();
}

export async function searchRemoteManga(source: string, query: string) {
    const params = new URLSearchParams();
    params.append('source', source);
    params.append('query', query);

    const res = await apiFetch(`${API_BASE}/search/remote?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to search remote manga');
    return res.json();
}

export async function searchManga(query: string, source?: string, limit: number = 20) {
    const params = new URLSearchParams();
    params.append('q', query);
    if (source) params.append('source', source);
    params.append('limit', limit.toString());

    const res = await apiFetch(`${API_BASE}/manga/search?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to search manga');
    return res.json();
}

export async function searchMangaBySource(source: string, query: string) {
    const params = new URLSearchParams();
    params.append('source', source);
    params.append('query', query);

    const res = await apiFetch(`${API_BASE}/manga/search-by-source?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to search manga by source');
    return res.json();
}

// --- Cross-Source Manga Linking ---

export interface LinkedSource {
    manga_id: number;
    source: string;
    url: string;
    title: string;
}

export async function linkMangaToSource(mangaId: number, targetSource: string, targetUrl: string) {
    const res = await apiFetch(`${API_BASE}/manga/${mangaId}/link-source`, {
        method: 'POST',
        body: JSON.stringify({ target_source: targetSource, target_url: targetUrl }),
    });
    if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || 'Failed to link manga');
    }
    return res.json();
}

export async function fetchLinkedSources(mangaId: number): Promise<LinkedSource[]> {
    const res = await apiFetch(`${API_BASE}/manga/${mangaId}/linked-sources`);
    if (!res.ok) throw new Error('Failed to fetch linked sources');
    return res.json();
}

// --- Canonical Manga Grouping ---

export interface CanonicalManga {
    id: number;
    title: string;
    description: string | null;
    cover_image: string | null;
    mangas: any[];  // Array of Manga from different sources
    created_at: string;
    updated_at: string;
}

export async function fetchCanonicalManga(limit: number = 50): Promise<CanonicalManga[]> {
    const params = new URLSearchParams();
    params.append('limit', limit.toString());

    const res = await apiFetch(`${API_BASE}/canonical-manga/latest?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch canonical manga');
    return res.json();
}
