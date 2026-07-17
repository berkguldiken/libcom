import { getSession, signOut } from "next-auth/react";
import { getLockdownToken } from "@/contexts/LockdownContext";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';

// Session caching to reduce redundant fetches
let cachedSession: any = null;
let sessionFetchPromise: Promise<any> | null = null;
let lastFetchTime: number = 0;

function isTokenExpired(session: any): boolean {
    const exp = session?.accessTokenExpires as number | undefined;
    if (!exp) return true; // No expiry info = treat as expired
    // Token is expired if current time is past expiry (with 30 second buffer for network latency)
    return Date.now() > exp - 30 * 1000;
}

function isTokenNearExpiry(session: any): boolean {
    const exp = session?.accessTokenExpires as number | undefined;
    if (!exp) return true;
    // Token is near expiry if less than 5 minutes left
    return Date.now() > exp - 5 * 60 * 1000;
}
// Directly refresh the token by calling the backend's refresh endpoint
// This bypasses NextAuth's JWT callback which doesn't run on GET /api/auth/session
async function refreshTokenDirectly(refreshToken: string): Promise<{ accessToken: string, accessTokenExpires: number, refreshToken?: string } | null> {
    try {
        console.log('🔄 Directly refreshing token via backend...');
        const response = await fetch(`${API_BASE}/dj-rest-auth/token/refresh/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            credentials: 'include',
            body: JSON.stringify({ refresh: refreshToken }),
        });

        if (response.ok) {
            const data = await response.json();
            console.log('✅ Token refreshed successfully via backend');

            // Parse the new access token to get expiry
            const newAccessToken = (data.access || data.access_token) as string;
            let accessTokenExpires = Date.now() + 60 * 60 * 1000; // Default 1 hour

            try {
                const [, payload] = newAccessToken.split('.');
                const decoded = JSON.parse(atob(payload));
                if (decoded?.exp) {
                    accessTokenExpires = decoded.exp * 1000;
                }
            } catch (e) {
                console.warn('Could not decode token expiry, using default');
            }

            return {
                accessToken: newAccessToken,
                accessTokenExpires,
                refreshToken: data.refresh_token || data.refresh,
            };
        } else {
            console.error('❌ Token refresh failed:', response.status);
            return null;
        }
    } catch (err) {
        console.error('❌ Token refresh error:', err);
        return null;
    }
}

// Force NextAuth to update the session by hitting the session endpoint
// This triggers the JWT callback server-side which can refresh the token
async function forceSessionUpdate(): Promise<any> {
    try {
        console.log('🔄 Forcing session update via /api/auth/session...');
        // Hitting this endpoint with cache busting forces server-side JWT callback
        const res = await fetch('/api/auth/session?update=' + Date.now(), {
            credentials: 'include',
        });
        if (res.ok) {
            const data = await res.json();
            console.log('✅ Session update response received');
            return data;
        }
        console.warn('⚠️ Session update failed:', res.status);
        return null;
    } catch (err) {
        console.warn('⚠️ Session update error:', err);
        return null;
    }
}

async function getFreshSession() {
    const now = Date.now();

    // If we have a cached session that's NOT expired, use it
    // But limit cache to 30 seconds to allow NextAuth polling to work
    if (cachedSession && !isTokenExpired(cachedSession) && (now - lastFetchTime < 30 * 1000)) {
        console.log('🔄 Using cached session (token valid)');
        return cachedSession;
    }

    // If token is expired or near expiry, we MUST fetch fresh
    if (cachedSession && isTokenExpired(cachedSession)) {
        console.log('⚠️ Cached token is expired, forcing refresh...');
        cachedSession = null; // Clear stale cache
    }

    // Dedupe concurrent fetches - return existing promise if one is in flight
    if (sessionFetchPromise) {
        return sessionFetchPromise;
    }

    console.log('🔍 Fetching fresh session from NextAuth...');

    sessionFetchPromise = getSession({ broadcast: true })
        .then(async (session) => {
            sessionFetchPromise = null;
            lastFetchTime = Date.now();

            // Check if the session we got has a valid token
            if (session && isTokenExpired(session)) {
                console.log('⚠️ Session returned with expired token, attempting direct refresh...');

                // Get the refresh token from the session
                const refreshToken = (session as any).refreshToken;

                if (!refreshToken) {
                    console.log('❌ No refresh token available - user needs to re-login');
                    cachedSession = null;
                    return session;
                }

                // Directly call the backend to refresh the token
                const refreshResult = await refreshTokenDirectly(refreshToken);

                if (!refreshResult) {
                    console.log('❌ Token refresh failed - user needs to re-login');
                    cachedSession = null;
                    return session;
                }

                // Create an updated session with the new tokens
                const updatedSession = {
                    ...session,
                    accessToken: refreshResult.accessToken,
                    accessTokenExpires: refreshResult.accessTokenExpires,
                    refreshToken: refreshResult.refreshToken || refreshToken,
                };

                cachedSession = updatedSession;
                lastFetchTime = Date.now();
                console.log('✅ Got refreshed token, expires at:', new Date(refreshResult.accessTokenExpires).toISOString());
                return updatedSession;
            }

            // If session needs refresh soon but isn't expired, trigger a background refresh
            if (session && isTokenNearExpiry(session)) {
                console.log('📍 Token near expiry, triggering background refresh...');
                // Don't await - let it happen in background
                forceSessionUpdate().then(refreshed => {
                    if (refreshed && !isTokenExpired(refreshed)) {
                        cachedSession = refreshed;
                        lastFetchTime = Date.now();
                        console.log('✅ Background refresh completed');
                    }
                });
            }

            cachedSession = session;
            console.log('✅ Session fetched, token expires at:',
                (session as any)?.accessTokenExpires ? new Date((session as any).accessTokenExpires).toISOString() : 'unknown');
            return session;
        })
        .catch(err => {
            console.warn('getFreshSession: error fetching session', err);
            sessionFetchPromise = null;
            return getSession();
        });

    return sessionFetchPromise;
}

// Clear cached session (called after sign out or auth errors)
export function clearSessionCache() {
    cachedSession = null;
    sessionFetchPromise = null;
    lastFetchTime = 0;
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

export async function refreshMangaDetails(id: number) {
    const res = await apiFetch(`${API_BASE}/manga/${id}/refresh`, {
        method: 'POST',
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`Failed to refresh manga details: ${res.status} ${text}`);
    }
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

export async function fetchMangaHistory(mangaId: number) {
    const res = await apiFetch(`${API_BASE}/history/manga/${mangaId}`);
    if (!res.ok) throw new Error('Failed to fetch manga history');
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

// Library Updates - New chapters from followed manga
export interface LibraryUpdateChapter {
    id: number;
    number: string;
    title: string | null;
    url: string;
    published_at: string | null;
}

export interface LibraryUpdate {
    manga: {
        id: number;
        title: string;
        cover_image: string | null;
        url: string;
        source: {
            id: number;
            name: string;
            base_url: string;
            is_active: boolean;
        };
    };
    unread_chapters: LibraryUpdateChapter[];
    unread_count: number;
}

export async function fetchLibraryUpdates(limit: number = 20, refresh: boolean = false): Promise<LibraryUpdate[]> {
    const params = new URLSearchParams();
    params.append('limit', limit.toString());
    if (refresh) params.append('refresh', 'true');

    const res = await apiFetch(`${API_BASE}/library/updates?${params.toString()}`);
    if (!res.ok) return [];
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

export function getProxyImageUrl(url: string, source: string, mangaId?: number) {
    const params = new URLSearchParams({ url, source });
    if (mangaId !== undefined) params.set('manga_id', String(mangaId));
    return `${API_BASE}/proxy/image?${params.toString()}`;
}

// Settings API
export interface UserSettings {
    id: number;
    // Desktop settings
    ui_size: string;
    show_background_effects: boolean;
    reader_image_size: number;
    // Mobile settings
    mobile_ui_size: string;
    mobile_show_background_effects: boolean;
    mobile_reader_image_size: number;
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
