import Link from 'next/link';
import styles from './MangaCard.module.css';
import { Manga } from '@/types';
import { getProxyImageUrl } from '@/lib/api';

interface Props {
    manga: Manga;
}

export default function MangaCard({ manga }: Props) {
    const imageUrl = manga.cover_image
        ? getProxyImageUrl(manga.cover_image, manga.source.name)
        : 'https://via.placeholder.com/300x450';

    return (
        <Link href={`/manga/${manga.id}`} className={styles.card}>
            <img src={imageUrl} alt={manga.title} className={styles.image} />
            <div className={styles.info}>
                <h3 className={styles.title}>{manga.title}</h3>
            </div>
        </Link>
    );
}
