import Link from 'next/link';
import styles from './MangaCard.module.css';
import { Manga } from '@/types';
import { getProxyImageUrl } from '@/lib/api';
import { getSourceKey } from '@/lib/sourceUtils';

interface Props {
    manga: Manga;
}

export default function MangaCard({ manga }: Props) {
    const imageUrl = manga.cover_image
        ? getProxyImageUrl(manga.cover_image, manga.source.name, manga.id)
        : 'https://via.placeholder.com/300x450';

    const detailUrl = `/manga/view?source=${getSourceKey(manga.source.name)}&manga_id=${manga.id}`;

    return (
        <Link href={detailUrl} className={styles.card}>
            <img src={imageUrl} alt={manga.title} className={styles.image} />
            <div className={styles.info}>
                <h3 className={styles.title}>{manga.title}</h3>
            </div>
        </Link>
    );
}
