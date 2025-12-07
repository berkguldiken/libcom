'use client';

import { useState, useEffect, useRef } from 'react';
import { useSettings, UISize } from '@/contexts/SettingsContext';
import styles from './SettingsMenu.module.css';

export default function SettingsMenu() {
    const [isOpen, setIsOpen] = useState(false);
    const { uiSize, setUISize, showBackgroundEffects, setShowBackgroundEffects, isMobile } = useSettings();
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isOpen]);

    const sizeOptions: { value: UISize; label: string; description: string }[] = [
        { value: 'extra-small', label: 'Extra Small', description: 'Maximum cards' },
        { value: 'small', label: 'Small', description: 'More cards per row' },
        { value: 'medium', label: 'Medium', description: 'Default size' },
        { value: 'large', label: 'Large', description: 'Larger cards' },
    ];

    return (
        <div className={styles.container} ref={menuRef}>
            <button
                className={styles.settingsButton}
                onClick={() => setIsOpen(!isOpen)}
                aria-label="Settings"
            >
                ⚙️
            </button>

            {isOpen && (
                <div className={styles.dropdown}>
                    <div className={styles.menuPanel}>
                        <div className={styles.menuHeader}>
                            <h3 className={styles.menuTitle}>Settings</h3>
                            <span className={`${styles.deviceBadge} ${isMobile ? styles.mobile : styles.desktop}`}>
                                {isMobile ? '📱 Mobile' : '🖥️ Desktop'}
                            </span>
                        </div>

                        <div className={styles.section}>
                            <label className={styles.sectionLabel}>UI Size</label>
                            <div className={styles.sizeOptions}>
                                {sizeOptions.map((option) => (
                                    <button
                                        key={option.value}
                                        className={`${styles.sizeOption} ${uiSize === option.value ? styles.active : ''}`}
                                        onClick={() => setUISize(option.value)}
                                    >
                                        <div className={styles.sizePreview}>
                                            <div className={`${styles.previewCard} ${styles[option.value]}`}></div>
                                            <div className={`${styles.previewCard} ${styles[option.value]}`}></div>
                                            <div className={`${styles.previewCard} ${styles[option.value]}`}></div>
                                        </div>
                                        <div className={styles.sizeInfo}>
                                            <span className={styles.sizeLabel}>{option.label}</span>
                                            <span className={styles.sizeDescription}>{option.description}</span>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className={styles.section}>
                            <label className={styles.sectionLabel}>Background Effects</label>
                            <button
                                className={`${styles.toggleButton} ${showBackgroundEffects ? styles.active : ''}`}
                                onClick={() => setShowBackgroundEffects(!showBackgroundEffects)}
                            >
                                <span className={styles.toggleLabel}>
                                    {showBackgroundEffects ? 'Enabled' : 'Disabled'}
                                </span>
                                <div className={styles.toggleSwitch}>
                                    <div className={styles.toggleThumb}></div>
                                </div>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
