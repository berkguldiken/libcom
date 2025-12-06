'use client';

import { useState, useEffect } from 'react';
import { useSettings } from '@/contexts/SettingsContext';
import styles from './BackgroundEffects.module.css';

export default function BackgroundEffects() {
    const { showBackgroundEffects } = useSettings();

    const [visibleRange, setVisibleRange] = useState({ start: 0, end: 1 });
    const sectionHeight = 1200;

    useEffect(() => {
        const handleScroll = () => {
            const scrollY = window.scrollY;
            const windowHeight = window.innerHeight;

            // Calculate start and end sections based on scroll position
            // Add a buffer of 1 section above and below
            const startSection = Math.max(0, Math.floor((scrollY - sectionHeight) / sectionHeight));
            const endSection = Math.ceil((scrollY + windowHeight + sectionHeight) / sectionHeight);

            setVisibleRange(prev => {
                if (prev.start !== startSection || prev.end !== endSection) {
                    return { start: startSection, end: endSection };
                }
                return prev;
            });
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        handleScroll(); // Initial check

        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    // Create an array of visible sections to render
    const sections = [];
    // Use visibleRange.end directly to ensure we render blobs as far as the user can scroll
    // This fixes the issue where lazy loading expands the page but blobs aren't rendered yet
    for (let i = visibleRange.start; i < visibleRange.end; i++) {
        sections.push(i);
    }

    // Don't render if background effects are disabled
    if (!showBackgroundEffects) {
        return null;
    }

    return (
        <div className={styles.backgroundContainer}>
            {/* Animated gradient blobs */}
            <div className={styles.gradientMesh}>
                {sections.map((sectionIndex) => (
                    <div
                        key={sectionIndex}
                        style={{
                            position: 'absolute',
                            top: `${sectionIndex * sectionHeight}px`,
                            left: 0,
                            width: '100%',
                            height: `${sectionHeight}px`,
                            pointerEvents: 'none'
                        }}
                    >
                        {/* --- TOP SECTION (0-33%) --- */}
                        {/* 1. Orange - Large - Top Left */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim1}`}
                            style={{ width: '550px', height: '550px', top: '1%', left: '-100px', opacity: 0.5 }} />

                        {/* 2. Cyan - Medium - Top Right */}
                        <div className={`${styles.blob} ${styles.blobCyan} ${styles.anim2}`}
                            style={{ width: '400px', height: '400px', top: '3%', right: '-50px', opacity: 0.4 }} />

                        {/* 3. Purple - Small - Top Center */}
                        <div className={`${styles.blob} ${styles.blobPurple} ${styles.anim3}`}
                            style={{ width: '300px', height: '300px', top: '6%', left: '40%', opacity: 0.3 }} />

                        {/* 4. Orange - Medium - Top Left-ish */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim4}`}
                            style={{ width: '350px', height: '350px', top: '8%', left: '15%', opacity: 0.45 }} />

                        {/* 5. Orange - Small - Top Right-ish */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim1}`}
                            style={{ width: '250px', height: '250px', top: '11%', right: '20%', opacity: 0.4 }} />

                        {/* 6. Cyan - Large - Top/Mid Transition */}
                        <div className={`${styles.blob} ${styles.blobCyan} ${styles.anim2}`}
                            style={{ width: '500px', height: '500px', top: '14%', left: '-150px', opacity: 0.35 }} />

                        {/* 7. Orange - Medium - Top Center-Right */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim3}`}
                            style={{ width: '380px', height: '380px', top: '17%', left: '55%', opacity: 0.4 }} />

                        {/* 8. Purple - Small - Top */}
                        <div className={`${styles.blob} ${styles.blobPurple} ${styles.anim4}`}
                            style={{ width: '280px', height: '280px', top: '20%', left: '30%', opacity: 0.35 }} />

                        {/* 9. Orange - Large - Top Far Right */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim1}`}
                            style={{ width: '520px', height: '520px', top: '23%', right: '-130px', opacity: 0.48 }} />

                        {/* 10. Cyan - Small - Top Left Center */}
                        <div className={`${styles.blob} ${styles.blobCyan} ${styles.anim2}`}
                            style={{ width: '320px', height: '320px', top: '26%', left: '8%', opacity: 0.38 }} />


                        {/* --- MIDDLE SECTION (33-66%) --- */}
                        {/* 11. Purple - Large - Middle Left */}
                        <div className={`${styles.blob} ${styles.blobPurple} ${styles.anim3}`}
                            style={{ width: '600px', height: '600px', top: '34%', left: '-100px', opacity: 0.45 }} />

                        {/* 12. Orange - Large - Middle Right */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim4}`}
                            style={{ width: '550px', height: '550px', top: '37%', right: '-120px', opacity: 0.5 }} />

                        {/* 13. Cyan - Small - Middle Center */}
                        <div className={`${styles.blob} ${styles.blobCyan} ${styles.anim1}`}
                            style={{ width: '280px', height: '280px', top: '40%', left: '45%', opacity: 0.3 }} />

                        {/* 14. Orange - Medium - Middle Left-ish */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim2}`}
                            style={{ width: '400px', height: '400px', top: '43%', left: '20%', opacity: 0.4 }} />

                        {/* 15. Purple - Small - Middle Right-ish */}
                        <div className={`${styles.blob} ${styles.blobPurple} ${styles.anim3}`}
                            style={{ width: '320px', height: '320px', top: '46%', right: '25%', opacity: 0.35 }} />

                        {/* 16. Orange - Medium - Middle Center */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim4}`}
                            style={{ width: '420px', height: '420px', top: '49%', left: '60%', opacity: 0.43 }} />

                        {/* 17. Cyan - Medium - Middle */}
                        <div className={`${styles.blob} ${styles.blobCyan} ${styles.anim1}`}
                            style={{ width: '360px', height: '360px', top: '52%', left: '5%', opacity: 0.37 }} />

                        {/* 18. Orange - Small - Middle Right */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim2}`}
                            style={{ width: '300px', height: '300px', top: '55%', right: '8%', opacity: 0.42 }} />

                        {/* 19. Purple - Medium - Middle Left */}
                        <div className={`${styles.blob} ${styles.blobPurple} ${styles.anim3}`}
                            style={{ width: '380px', height: '380px', top: '58%', left: '35%', opacity: 0.36 }} />

                        {/* 20. Orange - Small - Middle/Bottom Transition */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim4}`}
                            style={{ width: '300px', height: '300px', top: '61%', left: '10%', opacity: 0.45 }} />


                        {/* --- BOTTOM SECTION (66-100%) --- */}
                        {/* 21. Cyan - Large - Bottom Left */}
                        <div className={`${styles.blob} ${styles.blobCyan} ${styles.anim1}`}
                            style={{ width: '500px', height: '500px', top: '66%', left: '-80px', opacity: 0.35 }} />

                        {/* 22. Orange - Large - Bottom Right */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim2}`}
                            style={{ width: '580px', height: '580px', top: '70%', right: '-100px', opacity: 0.5 }} />

                        {/* 23. Purple - Medium - Bottom Center */}
                        <div className={`${styles.blob} ${styles.blobPurple} ${styles.anim3}`}
                            style={{ width: '450px', height: '450px', top: '74%', left: '35%', opacity: 0.4 }} />

                        {/* 24. Orange - Medium - Bottom Left */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim4}`}
                            style={{ width: '400px', height: '400px', top: '78%', left: '12%', opacity: 0.44 }} />

                        {/* 25. Cyan - Medium - Bottom Right-ish */}
                        <div className={`${styles.blob} ${styles.blobCyan} ${styles.anim1}`}
                            style={{ width: '400px', height: '400px', top: '82%', right: '15%', opacity: 0.35 }} />

                        {/* 26. Orange - Small - Bottom */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim2}`}
                            style={{ width: '310px', height: '310px', top: '86%', left: '58%', opacity: 0.41 }} />

                        {/* 27. Purple - Small - Bottom Left */}
                        <div className={`${styles.blob} ${styles.blobPurple} ${styles.anim3}`}
                            style={{ width: '290px', height: '290px', top: '89%', left: '25%', opacity: 0.33 }} />

                        {/* 28. Orange - Medium - Bottom Far Right */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim4}`}
                            style={{ width: '380px', height: '380px', top: '92%', right: '-60px', opacity: 0.46 }} />

                        {/* 29. Cyan - Small - Bottom */}
                        <div className={`${styles.blob} ${styles.blobCyan} ${styles.anim1}`}
                            style={{ width: '270px', height: '270px', top: '95%', left: '42%', opacity: 0.32 }} />

                        {/* 30. Orange - Small - Very Bottom */}
                        <div className={`${styles.blob} ${styles.blobOrange} ${styles.anim2}`}
                            style={{ width: '300px', height: '300px', top: '98%', left: '70%', opacity: 0.4 }} />
                    </div>
                ))}
            </div>
        </div>
    );
}
