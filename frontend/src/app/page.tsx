"use client";

import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Hero from '@/components/Hero';
import MangaCard from '@/components/MangaCard';
import BackgroundEffects from '@/components/BackgroundEffects';
import LoadingSpinner from '@/components/LoadingSpinner';
import { fetchMangas, fetchLatestUpdates, fetchHistory, deleteHistory, fetchSources, getProxyImageUrl } from '@/lib/api';
import { Manga, LatestUpdate, HistoryEntry } from '@/types';
import { useSettings } from '@/contexts/SettingsContext';
import { formatRelativeTime } from '@/lib/timeUtils';
import { useRouter } from 'next/navigation';
import { getSourceAlias } from '@/lib/sourceUtils';
import styles from './page.module.css';

export default function Home() {
  const [mangas, setMangas] = useState<Manga[]>([]);
  const [latestUpdates, setLatestUpdates] = useState<LatestUpdate[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [showNavbarLogo, setShowNavbarLogo] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const ITEMS_PER_PAGE = 20;
  const MAX_HOMEPAGE_HISTORY = 5;
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [availableSources, setAvailableSources] = useState<Array<{ id: string, name: string }>>([]);
  const { uiSize } = useSettings();
  const router = useRouter();

  useEffect(() => {
    fetchMangas().then(setMangas).catch(console.error);
    loadLatestUpdates();
    fetchHistory().then(setHistory).catch(console.error);
    // Fetch available sources
    fetchSources()
      .then(setAvailableSources)
      .catch(console.error);
  }, []);

  const loadMoreUpdates = useCallback(async () => {
    if (loading || !hasMore) return;

    const nextPage = page + 1;
    const offset = nextPage * ITEMS_PER_PAGE;

    setLoading(true);
    try {
      const source = selectedSource === 'all' ? undefined : selectedSource;
      const newUpdates = await fetchLatestUpdates(source, offset, ITEMS_PER_PAGE);

      if (newUpdates.length < ITEMS_PER_PAGE) {
        setHasMore(false);
      }

      if (newUpdates.length > 0) {
        setLatestUpdates(prev => [...prev, ...newUpdates]);
        setPage(nextPage);
      }
    } catch (error) {
      console.error('Failed to load more updates:', error);
    } finally {
      setLoading(false);
    }
  }, [loading, hasMore, page, selectedSource, ITEMS_PER_PAGE]);

  useEffect(() => {
    const handleScroll = () => {
      if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 500 && !loading && hasMore) {
        loadMoreUpdates();
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [loadMoreUpdates, loading, hasMore]);

  const loadLatestUpdates = async (source?: string) => {
    setLoading(true);
    setPage(0);
    setHasMore(true);
    try {
      const updates = await fetchLatestUpdates(source, 0, ITEMS_PER_PAGE);
      setLatestUpdates(updates);

      if (updates.length < ITEMS_PER_PAGE) {
        setHasMore(false);
      }
    } catch (error) {
      console.error('Failed to fetch latest updates:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSourceFilter = (source: string) => {
    setSelectedSource(source);
    loadLatestUpdates(source === 'all' ? undefined : source);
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

  return (
    <main>
      <Navbar showLogo={showNavbarLogo} />
      <Hero onAnimationComplete={(complete) => setShowNavbarLogo(complete)} />
      <div className={styles.rowsContainer} data-ui-size={uiSize}>
        <div className={styles.contentWrapper}>
          <BackgroundEffects />
          {/* Continue Reading Section */}
          {history.length > 0 && (
            <section className={styles.row}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.rowTitle}>📖 Continue Reading</h2>
              </div>
              <div className={styles.updatesGrid}>
                {history.slice(0, MAX_HOMEPAGE_HISTORY).map((entry) => (
                  <Link
                    key={entry.id}
                    href={`/manga/view?source=${entry.manga.source.name}&url=${encodeURIComponent(entry.manga.url)}&scroll_to_chapter=${entry.chapter.id}`}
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
                      src={entry.manga.cover_image ? getProxyImageUrl(entry.manga.cover_image, entry.manga.source.name) : 'https://via.placeholder.com/300x450'}
                      alt={entry.manga.title}
                      className={styles.updateImage}
                    />
                    <div className={styles.updateInfo}>
                      <div className={styles.updateMeta}>
                        <span className={`${styles.updateBadge} ${styles[`source-${entry.manga.source.name}`]}`}>
                          {getSourceAlias(entry.manga.source.name).toUpperCase()}
                        </span>
                        <span className={styles.updateChapter}>Ch. {entry.chapter.number}</span>
                      </div>
                      <h3 className={styles.updateTitle} title={entry.manga.title}>{entry.manga.title}</h3>
                    </div>
                  </Link>
                ))}
                {history.length > MAX_HOMEPAGE_HISTORY && (
                  <Link href="/history" className={styles.viewAllCard}>
                    <div className={styles.viewAllContent}>
                      <span className={styles.viewAllIcon}>→</span>
                      <span className={styles.viewAllText}>View All History</span>
                      <span className={styles.viewAllCount}>{history.length} items</span>
                    </div>
                  </Link>
                )}
              </div>
            </section>
          )}

          {/* Latest Updates Section */}
          <section className={styles.row}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.rowTitle}>🔥 Latest Updates</h2>
              <div className="flex gap-2 flex-wrap overflow-x-auto pb-2 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-zinc-700">
                <button
                  className={`px-4 py-2 rounded-full text-sm font-semibold transition-all duration-300 border ${selectedSource === 'all'
                      ? 'bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500 border-blue-400 text-white shadow-lg shadow-blue-500/30'
                      : 'bg-white/5 border-white/10 text-zinc-400 hover:bg-white/10 hover:border-blue-400/50 hover:text-blue-400'
                    }`}
                  onClick={() => handleSourceFilter('all')}
                >
                  All
                </button>
                {availableSources.map(source => (
                  <button
                    key={source.id}
                    className={`px-4 py-2 rounded-full text-sm font-semibold transition-all duration-300 border ${selectedSource === source.id
                        ? 'bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500 border-blue-400 text-white shadow-lg shadow-blue-500/30'
                        : 'bg-white/5 border-white/10 text-zinc-400 hover:bg-white/10 hover:border-blue-400/50 hover:text-blue-400'
                      }`}
                    onClick={() => handleSourceFilter(source.id)}
                  >
                    {source.name}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.updatesGrid}>
              {loading && latestUpdates.length === 0 ? (
                <div className={styles.initialLoading}>
                  <LoadingSpinner text="Loading updates..." />
                </div>
              ) : latestUpdates.length > 0 ? (
                latestUpdates.map((update, idx) => {
                  const primaryUpdate = update.updates[0];
                  const detailUrl = `/manga/view?source=${primaryUpdate.source}&url=${encodeURIComponent(primaryUpdate.url)}`;

                  return (
                    <div
                      key={`${update.title}-${idx}`}
                      className={styles.updateCard}
                      onClick={() => router.push(detailUrl)}
                    >
                      <div className={styles.imageWrapper}>
                        <img
                          src={update.cover_image ? getProxyImageUrl(update.cover_image, primaryUpdate.source) : 'https://via.placeholder.com/300x450'}
                          alt={update.title}
                          className={styles.updateImage}
                        />
                      </div>
                      <div className={styles.updateInfo}>
                        <h3 className={styles.updateTitle} title={update.title || 'Untitled'}>{update.title || 'Untitled'}</h3>
                        <div className={styles.chapterList}>
                          {update.updates.map((u, i) => (
                            <Link
                              key={i}
                              href={`/manga/view?source=${u.source}&url=${encodeURIComponent(u.url)}`}
                              className={styles.chapterRow}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span className={styles.chapterInfo}>
                                <span className={styles.updateChapter}>{u.latest_chapter}</span>
                                <span className={styles.updateTime}>{formatRelativeTime(u.published_at)}</span>
                              </span>
                              <span className={`${styles.updateBadge} ${styles[`source-${u.source}`]}`}>
                                {getSourceAlias(u.source)}
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className={styles.empty}>No updates found</p>
              )}
            </div>
            {loading && latestUpdates.length > 0 && (
              <LoadingSpinner />
            )}
          </section>

          {/* Popular Now Section - Hidden for now */}
          {/* <section className={styles.row}>
          <h2 className={styles.rowTitle}>Popular Now</h2>
          <div className={styles.rowContent}>
            {mangas.length > 0 ? (
              mangas.map((manga) => (
                <MangaCard key={manga.id} manga={manga} />
              ))
            ) : (
              <p className={styles.empty}>No mangas found. Add a source to get started.</p>
            )}
          </div>
        </section> */}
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
      </div>
    </main>
  );
}
