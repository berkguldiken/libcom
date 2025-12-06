"use client";

import { useEffect, useState, useRef } from 'react';
import Image from 'next/image';
import { motion } from 'framer-motion';
import ComicTitle from './ComicTitle';
import styles from './Hero.module.css';

interface HeroProps {
    onAnimationComplete: (complete: boolean) => void;
}

export default function Hero({ onAnimationComplete }: HeroProps) {
    const [scrollProgress, setScrollProgress] = useState(0);
    const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);
    const [mounted, setMounted] = useState(false);
    const heroRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setMounted(true);
        const handleScroll = () => {
            const scrollY = window.scrollY;
            const maxScroll = 200; // Animation completes faster (200px)
            const progress = Math.min(scrollY / maxScroll, 1);

            setScrollProgress(progress);
            onAnimationComplete(progress >= 0.9);
        };

        const handleResize = () => {
            setWindowWidth(window.innerWidth);
        };

        window.addEventListener('scroll', handleScroll);
        window.addEventListener('resize', handleResize);
        handleScroll(); // Init

        return () => {
            window.removeEventListener('scroll', handleScroll);
            window.removeEventListener('resize', handleResize);
        };
    }, [onAnimationComplete]);

    // Calculate animation progress
    const startScale = 1;
    const endScale = 0.24; // 36px / 150px
    const currentScale = Math.max(endScale, startScale - (startScale - endScale) * scrollProgress);

    // Opacity handling
    const mainOpacity = scrollProgress >= 0.9 ? 0 : 1;
    const textOpacity = 1 - scrollProgress * 4; // Fade out faster

    // Ghost/Trail Effect
    const ghostOpacity = Math.max(0, (1 - scrollProgress * 2) * 0.3);

    // Position interpolation - relative to hero container height
    // Calculate center position based on actual hero height
    const heroHeight = heroRef.current?.getBoundingClientRect().height ||
        (typeof window !== 'undefined'
            ? (windowWidth <= 768 ? window.innerHeight * 0.35 : window.innerHeight * 0.6)
            : 600); // Default fallback for SSR
    const heroCenterPx = heroHeight / 2;

    // Only apply dynamic styles after mount to avoid hydration mismatch
    const topStyle = mounted ? `calc(${heroCenterPx}px * ${1 - scrollProgress} + 36px * ${scrollProgress})` : '30vh';
    const leftStyle = mounted ? `calc(50vw * ${1 - scrollProgress} + (4vw + 18px) * ${scrollProgress})` : '50vw';
    const transformStyle = mounted ? `translate(-50%, -50%) scale(${currentScale})` : 'translate(-50%, -50%) scale(1)';

    return (
        <div className={styles.container} ref={heroRef}>
            <div className={styles.background}>
                <div className={styles.overlay} />
            </div>

            <div className={styles.content}>
                <div className={styles.centerContent}>
                    {/* Placeholder to keep layout stable */}
                    <div className={styles.placeholder} />

                    {/* Fixed Logo with animation */}
                    <div
                        className={styles.logoContainer}
                        style={{
                            position: 'fixed',
                            top: topStyle,
                            left: leftStyle,
                            transform: transformStyle,
                            opacity: mainOpacity,
                            zIndex: 1000, // Ensure it's above navbar until switch
                            pointerEvents: 'none', // Let clicks pass through during animation
                        }}
                    >
                        <motion.div
                            animate={{
                                y: [0, -8, 0],
                                filter: [
                                    'drop-shadow(0 4px 6px rgba(0,0,0,0.3))',
                                    'drop-shadow(0 12px 16px rgba(77, 168, 255, 0.4))',
                                    'drop-shadow(0 4px 6px rgba(0,0,0,0.3))'
                                ]
                            }}
                            transition={{
                                duration: 4,
                                repeat: Infinity,
                                ease: "easeInOut"
                            }}
                            style={{ width: '100%', height: '100%' }}
                        >
                            <Image
                                src="/logo.png"
                                alt="Libcom Logo"
                                width={150}
                                height={150}
                                className={styles.logo}
                                priority
                            />
                        </motion.div>

                        {/* Ghost logo for trail effect */}
                        <Image
                            src="/logo.png"
                            alt=""
                            width={150}
                            height={150}
                            className={styles.ghostLogo}
                            style={{ opacity: ghostOpacity }}
                            priority
                        />
                    </div>

                    {/* Title - positioned below logo */}
                    <div className={styles.titleWrapper} style={{ opacity: textOpacity }}>
                        <motion.div
                            initial={{ opacity: 0, y: 20, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{ duration: 0.8, ease: "easeOut", delay: 0.2 }}
                        >
                            <ComicTitle width={900} height={160} />
                        </motion.div>
                    </div>
                </div>
            </div>
        </div>
    );
}
