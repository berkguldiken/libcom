"use client";

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { fetchMangaDetails } from '@/lib/api';
import { MangaDetail } from '@/types';
import styles from './page.module.css';

export default function MangaDetails() {
    const { id } = useParams();
    const [manga, setManga] = useState<MangaDetail | null>(null);

    useEffect(() => {
        if (id) {
            fetchMangaDetails(Number(id)).then(setManga).catch(console.error);
        }
    }, [id]);

    if (!manga) return <div className={styles.loading}>Loading...</div>;

    return (
        <main>
            <Navbar />
            <div className={styles.container}>
                <div className={styles.backdrop}>
                    <img src={manga.cover_image || ''} alt={manga.title} />
                    <div className={styles.overlay}></div>
                </div>

                <div className={styles.content}>
                    <div className={styles.header}>
                        <img src={manga.cover_image || ''} alt={manga.title} className={styles.poster} />
                        <div className={styles.info}>
                            <h1 className={styles.title}>{manga.title}</h1>
                            <div className={styles.meta}>
                                <span>{manga.status}</span>
                                <span>{manga.author}</span>
                            </div>
                            <p className={styles.description}>{manga.description}</p>
                        </div>
                    </div>

                    <div className={styles.chapters}>
                        <h2>Chapters</h2>
                        <div className={styles.chapterList}>
                            {manga.chapters.map((chapter) => (
                                <a
                                    key={chapter.id}
                                    href={chapter.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.chapter}
                                >
                                    <span className={styles.chapterNum}>Ch. {chapter.number}</span>
                                    <span className={styles.chapterTitle}>{chapter.title || 'No Title'}</span>
                                    <span className={styles.date}>{new Date(chapter.published_at || '').toLocaleDateString()}</span>
                                </a>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </main>
    );
}
