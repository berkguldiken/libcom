'use client';

import styles from './SearchPortal.module.css';

interface SearchPortalProps {
    isActive: boolean;
    sourcesCompleted: number;
    totalSources: number;
}

export default function SearchPortal({ isActive, sourcesCompleted, totalSources }: SearchPortalProps) {
    if (!isActive) return null;

    return (
        <div className={styles.portalContainer}>
            <div className={styles.portal}>
                {/* Outer ring */}
                <div className={styles.outerRing}></div>

                {/* Inner spinning orb */}
                <div className={styles.innerOrb}>
                    <div className={styles.orbCore}></div>
                </div>

                {/* Particle effects */}
                <div className={styles.particles}>
                    {[...Array(8)].map((_, i) => (
                        <div key={i} className={styles.particle} style={{ '--i': i } as React.CSSProperties}></div>
                    ))}
                </div>
            </div>

            {/* Progress indicator */}
            <div className={styles.progress}>
                <span>Searching...</span>
                <span className={styles.counter}>{sourcesCompleted}/{totalSources}</span>
            </div>
        </div>
    );
}
