"use client";

import { useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { searchManga, getProxyImageUrl } from '@/lib/api';
import Navbar from '@/components/Navbar';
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

export default function SearchPage() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const query = searchParams.get('q');

    const [results, setResults] = useState<SearchResult[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { uiSize } = useSettings();

    useEffect(() => {
        if (query) {
            fetchResults(query);
        }
    }, [query]);

    const fetchResults = async (q: string) => {
        setLoading(true);
        setError(null);
        try {
            const data = await searchManga(q);
            setResults(data);
        } catch (err) {
            console.error(err);
            setError('Failed to fetch search results');
        } finally {
            setLoading(false);
        }
    };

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

                {loading && <div className={styles.loading}>Searching catalog and sources...</div>}

                {error && <div className={styles.error}>{error}</div>}

                {!loading && !error && results.length === 0 && (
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
                    {results.map((manga) => (
                        <Link
                            href={`/manga/view?source=${manga.source.name}&url=${encodeURIComponent(manga.url)}`}
                            key={manga.id}
                            className={styles.updateCard}
                        >
                            <div className={styles.imageWrapper}>
                                <img
                                    src={manga.cover_image ? getProxyImageUrl(manga.cover_image, manga.source.name) : 'https://via.placeholder.com/300x450'}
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
                                    {manga.author && <span className={styles.updateChapter}>{manga.author}</span>}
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
