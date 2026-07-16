"use client";

import { useEffect, useState, useMemo, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import styles from './page.module.css';
import type { Chapter, MangaDetail } from '@/types';
import LoadingSpinner from '@/components/LoadingSpinner';
import { useSettings } from '@/contexts/SettingsContext';
import { getProxyImageUrl } from '@/lib/api';
import { getSourceKey } from '@/lib/sourceUtils';

export default function Reader() {
    const searchParams = useSearchParams();
    const router = useRouter();

    const source = getSourceKey(searchParams.get('source') || '');
    const chapterId = searchParams.get('chapter_id');
    const url = searchParams.get('url');
    const mangaId = searchParams.get('manga_id');

    const [images, setImages] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Manga data for navigation
    const [mangaData, setMangaData] = useState<MangaDetail | null>(null);
    const [allChapters, setAllChapters] = useState<Chapter[]>([]); // For navigation (sorted ascending)
    const [dropdownChapters, setDropdownChapters] = useState<Chapter[]>([]); // For dropdown (sorted descending - latest first)

    // Settings & Progress State
    const { readerImageSize, setReaderImageSize } = useSettings();
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [currentImageIndex, setCurrentImageIndex] = useState(0);
    const [readingProgress, setReadingProgress] = useState(0);

    // Navbar Visibility State
    const [showNavbar, setShowNavbar] = useState(true);
    const lastScrollY = useRef(0);

    // Handle Navbar Visibility on Scroll
    useEffect(() => {
        const handleScroll = () => {
            const currentScrollY = window.scrollY;

            // Show navbar if scrolling up or at the very top
            if (currentScrollY < lastScrollY.current || currentScrollY < 50) {
                setShowNavbar(true);
            }
            // Hide navbar if scrolling down and not at top
            else if (currentScrollY > lastScrollY.current && currentScrollY > 50) {
                setShowNavbar(false);
            }

            lastScrollY.current = currentScrollY;
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    // Fetch manga data for chapter navigation
    useEffect(() => {
        if (!mangaId) return;

        const fetchMangaData = async () => {
            try {
                const { fetchMangaDetails } = await import('@/lib/api');
                const data = await fetchMangaDetails(parseInt(mangaId));
                setMangaData(data);

                // Sort chapters by number ASCENDING (1, 2, 3... 127, 128, 129)
                // So navigation works correctly: prev = lower number, next = higher number
                const sortedChapters = (data.chapters || []).sort((a: Chapter, b: Chapter) => {
                    const numA = parseFloat(a.number);
                    const numB = parseFloat(b.number);
                    return numA - numB; // Ascending order
                });

                // For dropdown: latest chapter at top (descending order)
                const dropdownSorted = [...sortedChapters].reverse();

                setAllChapters(sortedChapters);
                setDropdownChapters(dropdownSorted);
            } catch (err) {
                console.error('Failed to fetch manga data:', err);
            }
        };

        fetchMangaData();
    }, [mangaId]);

    // Calculate previous/next chapters
    // Previous = lower chapter number (127), Next = higher chapter number (129)
    const { currentIndex, previousChapter, nextChapter, hasPrevious, hasNext } = useMemo(() => {
        if (!chapterId || allChapters.length === 0) {
            return { currentIndex: -1, previousChapter: null, nextChapter: null, hasPrevious: false, hasNext: false };
        }

        const idx = allChapters.findIndex(ch => ch.id === parseInt(chapterId));

        // Since chapters are sorted ascending (1, 2, 3...):
        // Previous (lower number) = idx - 1
        // Next (higher number) = idx + 1
        return {
            currentIndex: idx,
            previousChapter: idx > 0 ? allChapters[idx - 1] : null,
            nextChapter: idx < allChapters.length - 1 ? allChapters[idx + 1] : null,
            hasPrevious: idx > 0,
            hasNext: idx < allChapters.length - 1
        };
    }, [allChapters, chapterId]);

    // Build chapter URL helper
    const buildChapterUrl = (chapter: Chapter) => {
        return `/reader?source=${source}&chapter_id=${chapter.id}&url=${encodeURIComponent(chapter.url)}&manga_id=${mangaId}`;
    };

    // Load chapter images
    useEffect(() => {
        if (!source || !url) {
            setError('Missing parameters');
            setLoading(false);
            return;
        }

        const loadImages = async () => {
            try {
                setLoading(true);
                setError(null);

                const { fetchChapterImages, updateHistory } = await import('@/lib/api');

                const imgs = await fetchChapterImages(source, url);
                setImages(imgs);

                // Update history
                if (mangaId && chapterId) {
                    try {
                        await updateHistory(parseInt(mangaId), parseInt(chapterId), 1);
                    } catch (hErr) {
                        console.error('Failed to update history:', hErr);
                    }
                }

                // Scroll to top on chapter change
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } catch (err: any) {
                console.error('Error loading chapter:', err);
                setError(err.message || 'Failed to load chapter images');
            } finally {
                setLoading(false);
            }
        };

        loadImages();
    }, [source, url, chapterId, mangaId]);

    // Chapter dropdown handler
    const handleChapterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const selectedId = e.target.value;
        const selectedChapter = allChapters.find(ch => ch.id === parseInt(selectedId));

        if (selectedChapter) {
            router.push(buildChapterUrl(selectedChapter));
        }
    };

    // Keyboard navigation
    useEffect(() => {
        const handleKeyPress = (e: KeyboardEvent) => {
            if (e.key === 'ArrowLeft' && previousChapter) {
                router.push(buildChapterUrl(previousChapter));
            }
            if (e.key === 'ArrowRight' && nextChapter) {
                router.push(buildChapterUrl(nextChapter));
            }
        };

        window.addEventListener('keydown', handleKeyPress);
        return () => window.removeEventListener('keydown', handleKeyPress);
    }, [previousChapter, nextChapter, router]);

    // Unified Scroll & Progress Listener
    useEffect(() => {
        const handleScroll = () => {
            const imgElements = document.querySelectorAll(`.${styles.pageImage}`);
            if (imgElements.length === 0) return;

            const windowHeight = window.innerHeight;
            let activeIndex = 0;
            let activeFraction = 0;

            // Find the active image based on reading position (bottom of viewport)
            for (let i = 0; i < imgElements.length; i++) {
                const rect = imgElements[i].getBoundingClientRect();

                // If the top of the image is below the viewport bottom, we haven't reached it yet
                if (rect.top > windowHeight) break;

                activeIndex = i;

                // Calculate fraction of image passed: (viewportBottom - imageTop) / imageHeight
                // We use Math.max(1, ...) for height to avoid division by zero
                const distance = windowHeight - rect.top;
                activeFraction = Math.max(0, Math.min(1, distance / Math.max(1, rect.height)));
            }

            // Update Progress Bar
            const totalProgress = ((activeIndex + activeFraction) / imgElements.length) * 100;
            setReadingProgress(Math.min(100, Math.max(0, totalProgress)));

            // Update Page Counter (sync with progress)
            setCurrentImageIndex(activeIndex);
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        // Initial check
        setTimeout(handleScroll, 100);

        return () => window.removeEventListener('scroll', handleScroll);
    }, [images]);

    // Preload next chapter images after current chapter loads
    useEffect(() => {
        if (images.length === 0 || !nextChapter || !source) return;

        // Wait for current images to start loading, then preload next chapter
        const preloadTimer = setTimeout(async () => {
            try {
                const { fetchChapterImages } = await import('@/lib/api');
                const nextImages = await fetchChapterImages(source, nextChapter.url);

                // Preload images into browser cache
                nextImages.forEach((imgUrl: string) => {
                    const img = new Image();
                    img.src = getProxyImageUrl(imgUrl, source);
                });

                console.log(`📦 Preloaded ${nextImages.length} images for next chapter (Ch. ${nextChapter.number})`);
            } catch (e) {
                // Silent fail - preloading is best-effort
                console.log('Preload skipped:', e);
            }
        }, 2000); // Start preloading 2s after current chapter loads

        return () => clearTimeout(preloadTimer);
    }, [images, nextChapter, source]);

    if (loading) {
        return (
            <div className={styles.loading}>
                <LoadingSpinner text="Loading chapter..." />
            </div>
        );
    }

    if (error) {
        return (
            <div className={styles.error}>
                <h2>Error</h2>
                <p>{error}</p>
                <button onClick={() => router.back()}>Go Back</button>
            </div>
        );
    }

    return (
        <div className={styles.reader}>
            {/* Top Hover Zone to Show Navbar */}
            <div
                className={styles.topTrigger}
                onMouseEnter={() => setShowNavbar(true)}
            />

            {/* Enhanced Persistent Navbar */}
            <nav
                className={`${styles.navbar} ${!showNavbar ? styles.navbarHidden : ''}`}
                onMouseEnter={() => setShowNavbar(true)}
            >
                {/* Left: Home & Back to Details */}
                <div className={styles.navLeft}>
                    <Link href="/" className={styles.homeBtn}>
                        🏠 Home
                    </Link>
                    {mangaData && (
                        <Link
                            href={`/manga/view?source=${source}&url=${encodeURIComponent(mangaData.url)}`}
                            className={styles.detailsBtn}
                        >
                            📖 Details
                        </Link>
                    )}
                </div>

                {/* Center: Settings, Chapter Selector & Page Counter */}
                <div className={styles.navCenter}>
                    {/* Settings Dropdown */}
                    <div className={styles.settingsContainer}>
                        <button
                            className={`${styles.settingsBtn} ${settingsOpen ? styles.active : ''}`}
                            onClick={() => setSettingsOpen(!settingsOpen)}
                            title="Reader Settings"
                        >
                            ⚙️
                        </button>

                        {settingsOpen && (
                            <div className={styles.settingsDropdown}>
                                <div className={styles.settingItem}>
                                    <span className={styles.settingLabel}>Image Size: {readerImageSize}%</span>
                                    <div className={styles.sliderContainer}>
                                        <span className={styles.sliderLabel}>Min</span>
                                        <input
                                            type="range"
                                            min="20"
                                            max="100"
                                            value={readerImageSize}
                                            onChange={(e) => setReaderImageSize(parseInt(e.target.value))}
                                            className={styles.slider}
                                        />
                                        <span className={styles.sliderLabel}>Max</span>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {dropdownChapters.length > 0 && (
                        <select
                            value={chapterId || ''}
                            onChange={handleChapterChange}
                            className={styles.chapterDropdown}
                        >
                            {dropdownChapters.map((ch) => (
                                <option key={ch.id} value={ch.id}>
                                    {ch.title}
                                </option>
                            ))}
                        </select>
                    )}

                    <div className={styles.pageCounter}>
                        {currentImageIndex + 1} / {images.length}
                    </div>
                </div>

                {/* Right: Prev/Next */}
                <div className={styles.navRight}>
                    {hasPrevious && previousChapter ? (
                        <Link
                            href={buildChapterUrl(previousChapter)}
                            className={styles.navBtn}
                        >
                            ◀ Previous
                        </Link>
                    ) : (
                        <button className={`${styles.navBtn} ${styles.disabled}`} disabled>
                            ◀ Previous
                        </button>
                    )}

                    {hasNext && nextChapter ? (
                        <Link
                            href={buildChapterUrl(nextChapter)}
                            className={styles.navBtn}
                        >
                            Next ▶
                        </Link>
                    ) : (
                        <button className={`${styles.navBtn} ${styles.disabled}`} disabled>
                            Next ▶
                        </button>
                    )}
                </div>
            </nav>

            {/* Reader Content */}
            <div className={styles.readerContent}>
                {images.length > 0 ? (
                    <div className={styles.imagesContainer}>
                        {images.map((img, idx) => (
                            <img
                                key={idx}
                                data-index={idx}
                                src={getProxyImageUrl(img, source || '')}
                                alt={`Page ${idx + 1}`}
                                className={styles.pageImage}
                                style={{
                                    width: `${readerImageSize}%`,
                                    height: 'auto'
                                }}
                                loading={idx < 2 ? "eager" : "lazy"}
                            />
                        ))}
                    </div>
                ) : (
                    <div className={styles.placeholder}>
                        <p>No images available for this chapter</p>
                    </div>
                )}

                {/* End of Chapter Navigation */}
                <div className={styles.endNavigation}>
                    <div className={styles.endNavButtons}>
                        {hasPrevious && previousChapter ? (
                            <Link
                                href={buildChapterUrl(previousChapter)}
                                className={styles.endNavBtn}
                            >
                                <span className={styles.endNavArrow}>◀</span>
                                <span className={styles.endNavText}>
                                    <span className={styles.endNavLabel}>Previous Chapter</span>
                                    <span className={styles.endNavChapter}>{previousChapter.title}</span>
                                </span>
                            </Link>
                        ) : (
                            <div className={`${styles.endNavBtn} ${styles.endNavDisabled}`}>
                                <span className={styles.endNavArrow}>◀</span>
                                <span className={styles.endNavText}>
                                    <span className={styles.endNavLabel}>Previous Chapter</span>
                                    <span className={styles.endNavChapter}>No previous chapter</span>
                                </span>
                            </div>
                        )}

                        {hasNext && nextChapter ? (
                            <Link
                                href={buildChapterUrl(nextChapter)}
                                className={styles.endNavBtn}
                            >
                                <span className={styles.endNavText}>
                                    <span className={styles.endNavLabel}>Next Chapter</span>
                                    <span className={styles.endNavChapter}>{nextChapter.title}</span>
                                </span>
                                <span className={styles.endNavArrow}>▶</span>
                            </Link>
                        ) : (
                            <div className={`${styles.endNavBtn} ${styles.endNavDisabled}`}>
                                <span className={styles.endNavText}>
                                    <span className={styles.endNavLabel}>Next Chapter</span>
                                    <span className={styles.endNavChapter}>No next chapter</span>
                                </span>
                                <span className={styles.endNavArrow}>▶</span>
                            </div>
                        )}
                    </div>

                    {mangaData && (
                        <Link
                            href={`/manga/view?source=${source}&url=${encodeURIComponent(mangaData.url)}`}
                            className={styles.endNavBackToDetails}
                        >
                            📖 Back to Manga Details
                        </Link>
                    )}
                </div>
            </div>
        </div>
    );
}
