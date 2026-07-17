"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { fetchHistory, deleteHistory, getProxyImageUrl } from '@/lib/api';
import { HistoryEntry } from '@/types';
import { useSettings } from '@/contexts/SettingsContext';
import { getSourceKey } from '@/lib/sourceUtils';
import styles from './page.module.css';

export default function HistoryPage() {
    const [history, setHistory] = useState<HistoryEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [deleteId, setDeleteId] = useState<number | null>(null);
    const { uiSize } = useSettings();

    useEffect(() => {
        loadHistory();
    }, []);

    const loadHistory = async () => {
        try {
            setLoading(true);
            const data = await fetchHistory(100); // Get more items for history page
            setHistory(data);
        } catch (error) {
            console.error('Failed to load history:', error);
        } finally {
            setLoading(false);
        }
    };

    const openDeleteConfirmation = (id: number) => {
        setDeleteId(id);
        setShowModal(true);
    };

    const closeModal = () => {
        setShowModal(false);
        setDeleteId(null);
    };

    const confirmDelete = async () => {
        if (!deleteId) return;

        try {
            await deleteHistory(deleteId);
            setHistory(history.filter(entry => entry.id !== deleteId));
            closeModal();
        } catch (error) {
            console.error('Failed to delete history:', error);
            alert('Failed to delete history entry');
        }
    };

    const groupHistoryByDate = (entries: HistoryEntry[]) => {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        const thisWeek = new Date(today);
        thisWeek.setDate(thisWeek.getDate() - 7);

        const groups: { [key: string]: HistoryEntry[] } = {
            Today: [],
            Yesterday: [],
            'This Week': [],
            Older: [],
        };

        entries.forEach(entry => {
            const entryDate = new Date(entry.last_read_at);
            const entryDay = new Date(entryDate.getFullYear(), entryDate.getMonth(), entryDate.getDate());

            if (entryDay.getTime() === today.getTime()) {
                groups.Today.push(entry);
            } else if (entryDay.getTime() === yesterday.getTime()) {
                groups.Yesterday.push(entry);
            } else if (entryDate >= thisWeek) {
                groups['This Week'].push(entry);
            } else {
                groups.Older.push(entry);
            }
        });

        return groups;
    };

    if (loading) {
        return (
            <main>
                <Navbar />
                <div className={styles.loading}>
                    <div className={styles.spinner}></div>
                    <p>Loading history...</p>
                </div>
            </main>
        );
    }

    const groupedHistory = groupHistoryByDate(history);

    return (
        <main>
            <Navbar />
            <div className={styles.container} data-ui-size={uiSize}>
                <div className={styles.header}>
                    <h1 className={styles.title}>📖 Reading History</h1>
                    <p className={styles.subtitle}>{history.length} {history.length === 1 ? 'item' : 'items'}</p>
                </div>

                {history.length === 0 ? (
                    <div className={styles.empty}>
                        <p>No reading history yet</p>
                        <Link href="/" className={styles.emptyLink}>
                            Browse manga →
                        </Link>
                    </div>
                ) : (
                    <>
                        {Object.entries(groupedHistory).map(([period, entries]) =>
                            entries.length > 0 && (
                                <section key={period} className={styles.row}>
                                    <div className={styles.sectionHeader}>
                                        <h2 className={styles.rowTitle}>{period}</h2>
                                    </div>
                                    <div className={styles.updatesGrid}>
                                        {entries.map((entry) => {
                                            const sourceName = entry.manga.source.name;
                                            return (
                                                <Link
                                                    key={entry.id}
                                                    href={`/manga/view?source=${getSourceKey(sourceName)}&manga_id=${entry.manga.id}&scroll_to_chapter=${entry.chapter.id}`}
                                                    className={styles.updateCard}
                                                >
                                                    <button
                                                        className={styles.deleteBtn}
                                                        onClick={(e) => {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                            openDeleteConfirmation(entry.id);
                                                        }}
                                                        aria-label="Delete from history"
                                                    >
                                                        ✕
                                                    </button>
                                                    <img
                                                        src={entry.manga.cover_image ? getProxyImageUrl(entry.manga.cover_image, entry.manga.source.name, entry.manga.id) : 'https://via.placeholder.com/300x450'}
                                                        alt={entry.manga.title}
                                                        className={styles.updateImage}
                                                    />
                                                    <div className={styles.updateInfo}>
                                                        <h3 className={styles.updateTitle}>{entry.manga.title}</h3>
                                                        <div className={styles.updateMeta}>
                                                            <span className={`${styles.updateBadge} ${styles[`source-${sourceName}`]}`}>
                                                                {sourceName.toUpperCase()}
                                                            </span>
                                                            <span className={styles.updateChapter}>Ch. {entry.chapter.number}</span>
                                                        </div>
                                                        <span className={styles.updateTime}>
                                                            {new Date(entry.last_read_at).toLocaleString()}
                                                        </span>
                                                    </div>
                                                </Link>
                                            );
                                        })}
                                    </div>
                                </section>
                            )
                        )}
                    </>
                )}
            </div>

            {showModal && (
                <div className={styles.modalBackdrop} onClick={closeModal}>
                    <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
                        <h3>Delete from history?</h3>
                        <p>This will remove this manga from your reading history.</p>
                        <div className={styles.modalActions}>
                            <button onClick={closeModal} className={styles.cancelButton}>
                                Cancel
                            </button>
                            <button onClick={confirmDelete} className={styles.deleteButton}>
                                Delete
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </main>
    );
}
