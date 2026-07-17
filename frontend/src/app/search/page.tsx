"use client";

import { useEffect, useState, useRef, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { getProxyImageUrl } from '@/lib/api';
import Navbar from '@/components/Navbar';
import SearchPortal from '@/components/SearchPortal';
import { useSettings } from '@/contexts/SettingsContext';
import { getSourceAlias } from '@/lib/sourceUtils';
import Link from 'next/link';
import styles from './page.module.css';

interface SearchResult {
    id: number;
    title: string;
    cover_image: string | null;
    url: string;
    source: {
        name: string;
    };
    author: string | null;
    status: string | null;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';
const TOTAL_SOURCES = 6; // Number of scrapers

export default function SearchPage() {
    const searchParams = useSearchParams();
    const query = searchParams.get('q');

    const [results, setResults] = useState<SearchResult[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [sourcesCompleted, setSourcesCompleted] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const { uiSize } = useSettings();
    const eventSourceRef = useRef<EventSource | null>(null);
    const seenIdsRef = useRef<Set<number>>(new Set());

    const startStreamingSearch = useCallback((q: string) => {
        // Close any existing connection
        if (eventSourceRef.current) {
            eventSourceRef.current.close();
        }

        // Reset state
        setResults([]);
        setIsSearching(true);
        setSourcesCompleted(0);
        setError(null);
        seenIdsRef.current = new Set();

        // Get lockdown token from localStorage (EventSource can't send headers)
        const lockdownToken = localStorage.getItem('lockdown_token') || '';

        // Connect to SSE endpoint with token as query param
        const eventSource = new EventSource(
            `${API_BASE}/manga/search/stream?q=${encodeURIComponent(q)}&token=${encodeURIComponent(lockdownToken)}`
        );
        eventSourceRef.current = eventSource;

        eventSource.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);

                if (data.done) {
                    setIsSearching(false);
                    eventSource.close();
                    return;
                }

                // Add new results, avoiding duplicates
                if (data.results && data.results.length > 0) {
                    setResults(prev => {
                        const newResults = data.results.filter((r: SearchResult) => {
                            if (seenIdsRef.current.has(r.id)) return false;
                            seenIdsRef.current.add(r.id);
                            return true;
                        });
                        return [...prev, ...newResults];
                    });
                }

                setSourcesCompleted(prev => prev + 1);
            } catch (err) {
                console.error('Error parsing SSE data:', err);
            }
        };

        eventSource.onerror = (err) => {
            console.error('SSE error:', err);
            setIsSearching(false);
            eventSource.close();
        };
    }, []);

    useEffect(() => {
        if (query) {
            startStreamingSearch(query);
        }

        return () => {
            if (eventSourceRef.current) {
                eventSourceRef.current.close();
            }
        };
    }, [query, startStreamingSearch]);

    if (!query) {
        return (
            <div className={styles.container}>
                <h1>Search</h1>
                <p>Please enter a search term.</p>
            </div>
        );
    }

    return (
        <main>
            <Navbar />
            <div className={styles.container}>
                <h1>Search Results for "{query}"</h1>

                {error && <div className={styles.error}>{error}</div>}

                {!isSearching && !error && results.length === 0 && (
                    <div className={styles.noResults}>
                        No manga found. Try a different search term.
                    </div>
                )}

                <div className={styles.updatesGrid}
                    style={{
                        '--card-min-width': uiSize === 'extra-small' ? '120px' : uiSize === 'small' ? '150px' : uiSize === 'large' ? '250px' : '200px',
                        '--card-gap': uiSize === 'extra-small' ? '0.75rem' : uiSize === 'small' ? '1rem' : uiSize === 'large' ? '2rem' : '1.5rem'
                    } as React.CSSProperties}
                >
                    {/* Search Portal - always first when searching */}
                    <SearchPortal
                        isActive={isSearching}
                        sourcesCompleted={sourcesCompleted}
                        totalSources={TOTAL_SOURCES}
                    />

                    {/* Results with entry animation */}
                    {results.map((manga, index) => (
                        <Link
                            href={`/manga/view?source=${manga.source.name}&url=${encodeURIComponent(manga.url)}`}
                            key={manga.id}
                            className={styles.updateCard}
                            style={{
                                animationDelay: `${Math.min(index * 0.05, 0.5)}s`
                            }}
                        >
                            <div className={styles.imageWrapper}>
                                <img
                                    src={manga.cover_image ? getProxyImageUrl(manga.cover_image, manga.source.name, manga.id) : 'https://via.placeholder.com/300x450'}
                                    alt={manga.title}
                                    className={styles.updateImage}
                                />
                            </div>
                            <div className={styles.updateInfo}>
                                <h3 className={styles.updateTitle} title={manga.title}>{manga.title}</h3>
                                <div className={styles.updateMeta}>
                                    <span className={`${styles.updateBadge} ${styles[`source-${manga.source.name}`]}`}>
                                        {getSourceAlias(manga.source.name)}
                                    </span>
                                    {manga.status && <span className={styles.updateTime}>{manga.status}</span>}
                                </div>
                            </div>
                        </Link>
                    ))}
                </div>
            </div>
        </main>
    );
}

