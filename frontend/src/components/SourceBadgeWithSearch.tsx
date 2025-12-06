import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { getSourceAlias } from '@/lib/sourceUtils';
import styles from './SourceBadgeWithSearch.module.css';
import SelectedDot from './SelectedDot';

export type SourceBadgeStatus = 'current' | 'searching' | 'match-found' | 'no-match' | 'linked';

export interface SourceMatch {
    title: string;
    url: string;
    similarity: number;
}

export interface SourceBadgeState {
    source: string;
    status: SourceBadgeStatus;
    match?: SourceMatch;
}

interface SourceBadgeWithSearchProps {
    state: SourceBadgeState;
    onConfirm: (source: string, match: SourceMatch) => Promise<void>;
}

export default function SourceBadgeWithSearch({
    state,
    onConfirm
}: SourceBadgeWithSearchProps) {
    const router = useRouter();
    const [confirming, setConfirming] = useState(false);
    const isOpen = state.status === 'searching' || state.status === 'match-found';

    const handleConfirm = async () => {
        if (!state.match) return;
        setConfirming(true);
        try {
            await onConfirm(state.source, state.match);
        } catch (error) {
            console.error('Failed to confirm link:', error);
            setConfirming(false);
        }
    };

    const handleNavigate = () => {
        if (state.status === 'linked' && state.match) {
            router.push(`/manga/view?source=${state.source}&url=${encodeURIComponent(state.match.url)}`);
        }
    };

    const isClickable = state.status === 'current' || state.status === 'linked';
    const isDisabled = state.status === 'searching' || state.status === 'no-match';

    return (
        <motion.div
            className={`${styles.cardContainer} ${styles[state.status]}`}
            animate={{ height: isOpen ? 176 : 56 }}
            transition={{ duration: 0.4, ease: [0.25, 0.1, 0.25, 1] }}
        >
            {/* Header / source badge - fixed at top */}
            <button
                className={`${styles.badge} ${styles[`source-${state.source}`]} ${isClickable ? styles.active : ''} ${state.status === 'current' ? styles.current : ''}`}
                onClick={handleNavigate}
                disabled={isDisabled || state.status === 'current'}
                title={isClickable ? `Navigate to ${getSourceAlias(state.source)}` : undefined}
            >
                <span className={styles.badgeContent}>
                    {state.status === 'current' && <SelectedDot />}
                    <span className={state.status === 'current' ? styles.currentText : ''}>
                        {getSourceAlias(state.source)}
                    </span>
                </span>
            </button>

            {/* Expanding search area */}
            <AnimatePresence initial={false}>
                {isOpen && (
                    <motion.div
                        key="search-content"
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className={styles.searchArea}
                    >
                        {state.status === 'searching' && (
                            <div className={styles.searching}>
                                <div className={styles.spinner} />
                                <span className={styles.searchText}>Searching...</span>
                            </div>
                        )}

                        {state.status === 'match-found' && state.match && (
                            <div className={styles.matchFound}>
                                <div className={styles.similarity}>
                                    {Math.round(state.match.similarity * 100)}% Match
                                </div>
                                <div className={styles.matchTitle} title={state.match.title}>
                                    {state.match.title}
                                </div>
                                <button
                                    className={styles.linkButton}
                                    onClick={handleConfirm}
                                    disabled={confirming}
                                >
                                    {confirming ? '...' : '✓ Link'}
                                </button>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
}
