"use client";

import { useEffect, useState, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { importManga, fetchMangaDetails, refreshMangaDetails, fetchLibrary, updateLibraryStatus, removeFromLibrary, fetchMangaHistory, linkMangaToSource, fetchLinkedSources, getProxyImageUrl } from '@/lib/api';
import { getSourceAlias, getSourceKey } from '@/lib/sourceUtils';
import { findPotentialMatches } from '@/lib/mangaMatching';
import SourceBadgeWithSearch, { SourceBadgeState, SourceMatch } from '@/components/SourceBadgeWithSearch';
import styles from './page.module.css';

interface Chapter {
    id: number;
    number: string;
    title: string;
    url: string;
    external_id: string;
    published_at?: string;
    published_at_str?: string;
}

interface MangaData {
    id: number;
    title: string;
    description: string;
    cover_image: string;
    author: string;
    status: string;
    chapters: Chapter[];
}

export default function MangaView() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const source = getSourceKey(searchParams.get('source') || '');
    const url = searchParams.get('url');
    const storedMangaId = searchParams.get('manga_id');

    const [manga, setManga] = useState<MangaData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [libraryStatus, setLibraryStatus] = useState<string>('');
    const [readChapterIds, setReadChapterIds] = useState<Set<number>>(new Set());
    const [sourceBadgeStates, setSourceBadgeStates] = useState<SourceBadgeState[]>([]);
    const [latestReadChapter, setLatestReadChapter] = useState<Chapter | null>(null);

    const fetchingUrlRef = useRef<string | null>(null);

    useEffect(() => {
        if (!source || (!url && !storedMangaId)) {
            setError('Missing manga identifier');
            setLoading(false);
            return;
        }

        // Prevent double-fetching in Strict Mode
        const fetchKey = storedMangaId ? `manga:${storedMangaId}` : `url:${url}`;
        if (fetchingUrlRef.current === fetchKey) return;
        fetchingUrlRef.current = fetchKey;

        const fetchMangaData = async () => {
            try {
                setLoading(true);
                // Existing library/history items use the local record. Only new
                // remote search results need to be imported from a source URL.
                let importedManga;
                if (storedMangaId) {
                    const mangaId = Number(storedMangaId);
                    const storedManga = await fetchMangaDetails(mangaId);
                    try {
                        importedManga = await refreshMangaDetails(mangaId);
                    } catch (refreshError) {
                        console.warn('Using stored manga details because refresh failed:', refreshError);
                        importedManga = storedManga;
                    }
                } else {
                    importedManga = await importManga(source, url!, url!.split('/').filter(Boolean).pop() || '');
                }
                setManga(importedManga);

                // Fetch all read chapters for this specific manga (not just latest)
                const history = await fetchMangaHistory(importedManga.id).catch(e => {
                    console.error('Failed to fetch manga history', e);
                    return [];
                });

                // Set ALL read chapter IDs for this manga
                const readIds = new Set<number>(history.map((h: any) => h.chapter.id as number));
                setReadChapterIds(readIds);

                // Find the latest read chapter for "Continue Reading" button
                if (history.length > 0) {
                    const latestHistory = history[0]; // History is ordered by last_read_at desc
                    const continueChapter = importedManga.chapters.find(
                        (ch: Chapter) => ch.id === latestHistory.chapter.id
                    );
                    setLatestReadChapter(continueChapter || null);
                }

                setLoading(false); // Show content with read indicators

                // Fetch library status async (can load after since it's less jarring)
                fetchLibrary()
                    .then(library => {
                        const entry = library.find((e: any) => e.manga.id === importedManga.id);
                        if (entry) {
                            setLibraryStatus(entry.status);
                        }
                    })
                    .catch(e => console.error('Failed to check library status', e));
            } catch (err: any) {
                console.error('Error fetching manga:', err);
                let errorMsg = 'Failed to load manga details. ';
                if (err.message) {
                    errorMsg += err.message;
                }
                if (err.cause) {
                    errorMsg += ` Cause: ${JSON.stringify(err.cause)}`;
                }
                setError(errorMsg);
                // Reset ref on error so user can retry
                fetchingUrlRef.current = null;
                setLoading(false);
            }
        };

        fetchMangaData();
    }, [source, url, storedMangaId]);

    // Scroll to specific chapter if scroll_to_chapter param is present
    useEffect(() => {
        const scrollToChapterId = searchParams.get('scroll_to_chapter');
        if (scrollToChapterId && manga) {
            // Wait a bit for the DOM to render
            setTimeout(() => {
                const chapterElement = document.querySelector(`[data-chapter-id="${scrollToChapterId}"]`);
                if (chapterElement) {
                    chapterElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    // Add a visual highlight
                    chapterElement.classList.add(styles.highlighted);
                    setTimeout(() => {
                        chapterElement.classList.remove(styles.highlighted);
                    }, 2000);
                }
            }, 300);
        }
    }, [manga, searchParams]);

    // Search for manga in all sources with inline badge states
    useEffect(() => {
        if (!manga || !source) return;

        async function searchAllSources() {
            if (!manga) return; // Safety check
            console.log('🔍 Starting source search for:', manga.title);
            const knownSources = ['asura', 'flamecomics', 'aquamanga', 'thunderscans', 'manhuaus', 'vortexscans'];

            // Initialize current source immediately, others in searching state
            const initialStates: SourceBadgeState[] = knownSources.map(src => ({
                source: src,
                status: src === source ? 'current' : 'searching'
            }));
            setSourceBadgeStates(initialStates);

            // Check for already confirmed links - store in local variable to avoid stale closure
            let linkedSourceNames = new Set<string>();
            let confirmedLinksData: { source: string; title: string; url: string }[] = [];

            try {
                confirmedLinksData = await fetchLinkedSources(manga.id);
                console.log('💾 Found confirmed links:', confirmedLinksData);
                linkedSourceNames = new Set(confirmedLinksData.map(l => l.source));

                // Update states for confirmed links
                if (confirmedLinksData.length > 0) {
                    setSourceBadgeStates(prev =>
                        prev.map(state => {
                            const confirmed = confirmedLinksData.find(l => l.source === state.source);
                            if (confirmed) {
                                return {
                                    ...state,
                                    status: 'linked',
                                    match: {
                                        title: confirmed.title,
                                        url: confirmed.url,
                                        similarity: 1.0
                                    }
                                };
                            }
                            return state;
                        })
                    );
                }
            } catch (error) {
                console.error('Failed to fetch confirmed links:', error);
            }

            // Search other sources in parallel (skip already linked and current)
            const otherSources = knownSources.filter(s => s !== source);
            const searchPromises = otherSources.map(async (src) => {
                // Skip if already linked (using local variable, not stale state)
                if (linkedSourceNames.has(src)) {
                    console.log(`⏭️ Skipping ${src} - already linked`);
                    return null;
                }

                try {
                    console.log(`🔎 Searching ${src}...`);
                    const matches = await findPotentialMatches(manga.title, source!, manga.id);
                    const bestMatch = matches.find(m => m.source === src);

                    if (bestMatch && bestMatch.similarity > 0.6) {
                        console.log(`✅ Match found on ${src}: ${bestMatch.title} (${Math.round(bestMatch.similarity * 100)}%)`);
                        return {
                            source: src,
                            status: 'match-found' as const,
                            match: bestMatch
                        };
                    } else {
                        console.log(`❌ No match on ${src}`);
                        return {
                            source: src,
                            status: 'no-match' as const
                        };
                    }
                } catch (error) {
                    console.error(`Error searching ${src}:`, error);
                    return {
                        source: src,
                        status: 'no-match' as const
                    };
                }
            });

            // Update states as searches complete
            const results = await Promise.all(searchPromises);
            setSourceBadgeStates(prev => {
                const updated = [...prev];
                results.forEach(result => {
                    if (result) {
                        const index = updated.findIndex(s => s.source === result.source);
                        if (index !== -1 && updated[index].status !== 'linked') {
                            updated[index] = result;
                        }
                    }
                });
                return updated;
            });

            console.log('✅ Source search complete');
        }

        searchAllSources();
    }, [manga, source]);

    const handleConfirmLink = async (source: string, match: SourceMatch) => {
        if (!manga) return;

        try {
            console.log(`Linking ${source} to manga ${manga.id}`);
            await linkMangaToSource(manga.id, source, match.url);

            // Update state to 'linked'
            setSourceBadgeStates(prev =>
                prev.map(s =>
                    s.source === source
                        ? { ...s, status: 'linked', match }
                        : s
                )
            );

            console.log('✓ Manga linked successfully!');
        } catch (error) {
            console.error('Failed to link manga:', error);
            alert('Failed to link manga. Please try again.');
        }
    };

    const handleStatusChange = async (newStatus: string) => {
        if (!manga) return;

        // Optimistic update
        const previousStatus = libraryStatus;
        setLibraryStatus(newStatus);

        try {
            if (newStatus === '') {
                await removeFromLibrary(manga.id);
            } else {
                await updateLibraryStatus(manga.id, newStatus);
            }
        } catch (err) {
            console.error('Failed to update library:', err);
            // Revert on error
            setLibraryStatus(previousStatus);
            alert('Failed to update library status. Please try again.');
        }
    };

    if (loading) {
        return (
            <main>
                <Navbar />
                <div className={styles.loading}>
                    <div className={styles.spinner}></div>
                    <p>Loading manga details...</p>
                </div>
            </main>
        );
    }

    if (error || !manga) {
        return (
            <main>
                <Navbar />
                <div className={styles.error}>
                    <h2>Error</h2>
                    <p>{error || 'Failed to load manga'}</p>
                    <button onClick={() => router.back()}>Go Back</button>
                </div>
            </main>
        );
    }

    return (
        <main>
            <Navbar />
            <div className={styles.container}>
                <div className={styles.backdrop}>
                    <img src={manga.cover_image ? getProxyImageUrl(manga.cover_image, source!) : 'https://via.placeholder.com/300x450'} />
                    <div className={styles.overlay}></div>
                </div>

                <div className={styles.content}>
                    <div className={styles.header}>
                        <img
                            src={manga.cover_image ? getProxyImageUrl(manga.cover_image, source!) : 'https://via.placeholder.com/300x450'}
                            alt={manga.title}
                            className={styles.poster}
                        />
                        <div className={styles.info}>
                            <h1 className={styles.title}>{manga.title || 'Unknown Title'}</h1>

                            <div className={styles.metadataGrid}>
                                <div className={styles.metadataRow}>
                                    <div className={styles.metadataItem}>
                                        <span className={styles.metadataLabel}>Status</span>
                                        <span className={styles.metadataValue}>{manga.status || 'Unknown'}</span>
                                    </div>
                                    <div className={styles.metadataItem}>
                                        <span className={styles.metadataLabel}>Author</span>
                                        <span className={styles.metadataValue}>{manga.author || 'Unknown'}</span>
                                    </div>
                                </div>

                                <div className={styles.metadataRow}>
                                    <div className={styles.metadataItem}>
                                        <span className={styles.metadataLabel}>Sources</span>
                                        <div className={styles.sourceBadges}>
                                            {sourceBadgeStates.map(state => (
                                                <SourceBadgeWithSearch
                                                    key={state.source}
                                                    state={state}
                                                    onConfirm={handleConfirmLink}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                    <div className={styles.metadataItem}>
                                        <span className={styles.metadataLabel}>Chapters</span>
                                        <span className={styles.metadataValue}>{manga.chapters.length}</span>

                                        {/* Reading Quick Actions */}
                                        <div className={styles.quickActions}>
                                            {latestReadChapter && (
                                                <Link
                                                    href={`/reader?source=${source}&chapter_id=${latestReadChapter.id}&manga_id=${manga.id}&url=${encodeURIComponent(latestReadChapter.url)}`}
                                                    className={styles.continueReadingButton}
                                                >
                                                    Continue Reading from Ch. {latestReadChapter.number}
                                                </Link>
                                            )}
                                            <div className={styles.firstLastButtons}>
                                                {manga.chapters.length > 0 && (
                                                    <>
                                                        <Link
                                                            href={`/reader?source=${source}&chapter_id=${manga.chapters[manga.chapters.length - 1].id}&manga_id=${manga.id}&url=${encodeURIComponent(manga.chapters[manga.chapters.length - 1].url)}`}
                                                            className={styles.chapterActionBtn}
                                                        >
                                                            Read First Ch.
                                                        </Link>
                                                        <Link
                                                            href={`/reader?source=${source}&chapter_id=${manga.chapters[0].id}&manga_id=${manga.id}&url=${encodeURIComponent(manga.chapters[0].url)}`}
                                                            className={styles.chapterActionBtn}
                                                        >
                                                            Read Last Ch. ({manga.chapters[0].number})
                                                        </Link>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className={styles.actions}>
                                <div className={styles.libraryActions}>
                                    {/* Add/Remove from Library */}
                                    <div className={styles.libraryToggle}>
                                        <button
                                            className={`${styles.toggleButton} ${libraryStatus === '' ? styles.active : ''}`}
                                            onClick={() => handleStatusChange('')}
                                        >
                                            <span className={styles.statusIcon}>📚</span>
                                            <span className={styles.statusLabel}>
                                                {libraryStatus === '' ? 'Not in Library' : 'Remove from Library'}
                                            </span>
                                        </button>
                                    </div>

                                    {/* Status Selection */}
                                    <div className={styles.statusGroup}>
                                        {[
                                            { value: 'reading', label: 'Reading', icon: '📖' },
                                            { value: 'plan_to_read', label: 'Plan to Read', icon: '📋' },
                                            { value: 'completed', label: 'Completed', icon: '✅' },
                                            { value: 'on_hold', label: 'On Hold', icon: '⏸️' },
                                            { value: 'dropped', label: 'Dropped', icon: '❌' },
                                        ].map((status) => (
                                            <button
                                                key={status.value}
                                                className={`${styles.statusButton} ${libraryStatus === status.value ? styles.active : ''}`}
                                                onClick={() => handleStatusChange(status.value)}
                                            >
                                                <span className={styles.statusIcon}>{status.icon}</span>
                                                <span className={styles.statusLabel}>{status.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>


                            <p className={styles.description}>{manga.description || 'No description available.'}</p>
                        </div>
                    </div>

                    <div className={styles.chapters}>
                        <h2>Chapters ({manga.chapters.length})</h2>
                        <div className={styles.chapterList}>
                            {manga.chapters.map((chapter, idx) => {
                                const isRead = readChapterIds.has(chapter.id);
                                return (
                                    <Link
                                        key={idx}
                                        href={`/reader?source=${source}&chapter_id=${chapter.id}&manga_id=${manga.id}&url=${encodeURIComponent(chapter.url)}`}
                                        className={`${styles.chapter} ${isRead ? styles.read : ''}`}
                                        data-chapter-id={chapter.id}
                                    >
                                        {isRead && <span className={styles.checkmark}>✓</span>}
                                        <span className={styles.chapterNum}>Ch. {chapter.number}</span>
                                        <span className={styles.chapterTitle}>{chapter.title || 'No Title'}</span>
                                        {(chapter.published_at_str || chapter.published_at) && (
                                            <span className={styles.date}>{chapter.published_at_str || chapter.published_at}</span>
                                        )}
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>
        </main>
    );
}
