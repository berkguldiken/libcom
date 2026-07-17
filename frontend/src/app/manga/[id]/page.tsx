"use client";

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { fetchMangaDetails } from '@/lib/api';
import { MangaDetail } from '@/types';
import styles from './page.module.css';
import { getSourceKey } from '@/lib/sourceUtils';

export default function MangaDetails() {
    const { id } = useParams();
    const router = useRouter();
    const [manga, setManga] = useState<MangaDetail | null>(null);

    useEffect(() => {
        if (id) {
            fetchMangaDetails(Number(id)).then((data) => {
                setManga(data);
                router.replace(`/manga/view?source=${getSourceKey(data.source.name)}&manga_id=${data.id}`);
            }).catch(console.error);
        }
    }, [id, router]);

    if (!manga) return <div className={styles.loading}>Loading...</div>;

    return <div className={styles.loading}>Opening manga...</div>;
}
