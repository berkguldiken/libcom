"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { fetchLibrary, getProxyImageUrl } from '@/lib/api';
import { LibraryEntry } from '@/types';
import { getSourceKey } from '@/lib/sourceUtils';
import styles from './page.module.css';

export default function Library() {
    const [entries, setEntries] = useState<LibraryEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('reading');

    useEffect(() => {
        fetchLibrary().then(data => {
            setEntries(data);
            setLoading(false);
        }).catch(console.error);
    }, []);

    const filteredEntries = entries.filter(entry => {
        if (activeTab === 'all') return true;
        return entry.status === activeTab;
    });

    const tabs = [
        { id: 'reading', label: 'Reading' },
        { id: 'plan_to_read', label: 'Plan to Read' },
        { id: 'completed', label: 'Completed' },
        { id: 'on_hold', label: 'On Hold' },
        { id: 'dropped', label: 'Dropped' },
        { id: 'all', label: 'All' },
    ];

    return (
        <main>
            <Navbar />
            <div className={styles.container}>
                <h1 className={styles.title}>My Library</h1>

                <div className={styles.tabs}>
                    {tabs.map(tab => (
                        <button
                            key={tab.id}
                            className={`${styles.tab} ${activeTab === tab.id ? styles.active : ''}`}
                            onClick={() => setActiveTab(tab.id)}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {loading ? (
                    <div className={styles.loading}>Loading library...</div>
                ) : (
                    <div className={styles.grid}>
                        {filteredEntries.length > 0 ? (
                            filteredEntries.map(entry => (
                                <Link
                                    key={entry.id}
                                    href={`/manga/view?source=${getSourceKey(entry.manga.source.name)}&manga_id=${entry.manga.id}`}
                                    className={styles.card}
                                >
                                    <div className={styles.posterWrapper}>
                                        <img

                                            src={entry.manga.cover_image ? getProxyImageUrl(entry.manga.cover_image, entry.manga.source.name, entry.manga.id) : 'https://via.placeholder.com/300x450'}
                                            alt={entry.manga.title}
                                            className={styles.poster}
                                        />
                                        {entry.unread_chapters != null && entry.unread_chapters > 0 && (
                                            <div className={styles.unreadBadge} title={`${entry.unread_chapters} unread chapter${entry.unread_chapters !== 1 ? 's' : ''}`}>
                                                {entry.unread_chapters}
                                            </div>
                                        )}
                                        <div className={styles.statusBadge}>{entry.status.replace(/_/g, ' ')}</div>
                                    </div>
                                    <h3 className={styles.mangaTitle}>{entry.manga.title}</h3>
                                </Link>
                            ))
                        ) : (
                            <p className={styles.empty}>No manga in this category.</p>
                        )}
                    </div>
                )}
            </div>
        </main>
    );
}
