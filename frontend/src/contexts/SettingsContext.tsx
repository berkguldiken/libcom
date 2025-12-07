'use client';

import { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef } from 'react';
import { fetchSettings, updateSettings as apiUpdateSettings } from '@/lib/api';

export type UISize = 'extra-small' | 'small' | 'medium' | 'large';

interface SettingsContextType {
    uiSize: UISize;
    setUISize: (size: UISize) => void;
    showBackgroundEffects: boolean;
    setShowBackgroundEffects: (show: boolean) => void;
    readerImageSize: number;
    setReaderImageSize: (width: number) => void;
    isMobile: boolean;
}

const MOBILE_BREAKPOINT = 768;

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export function SettingsProvider({ children }: { children: ReactNode }) {
    // Desktop settings
    const [desktopUISize, setDesktopUISizeState] = useState<UISize>('medium');
    const [desktopShowBgEffects, setDesktopShowBgEffectsState] = useState(true);
    const [desktopReaderImageSize, setDesktopReaderImageSizeState] = useState(100);

    // Mobile settings
    const [mobileUISize, setMobileUISizeState] = useState<UISize>('small');
    const [mobileShowBgEffects, setMobileShowBgEffectsState] = useState(false);
    const [mobileReaderImageSize, setMobileReaderImageSizeState] = useState(100);

    const [mounted, setMounted] = useState(false);
    const [isMobile, setIsMobile] = useState(false);
    const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // Detect mobile/desktop on mount and resize
    useEffect(() => {
        const checkMobile = () => {
            setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
        };

        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    // Load settings from backend on mount
    useEffect(() => {
        setMounted(true);

        fetchSettings()
            .then(data => {
                // Desktop settings
                setDesktopUISizeState(data.ui_size as UISize);
                setDesktopShowBgEffectsState(data.show_background_effects);
                setDesktopReaderImageSizeState(data.reader_image_size);
                // Mobile settings
                setMobileUISizeState((data.mobile_ui_size || 'small') as UISize);
                setMobileShowBgEffectsState(data.mobile_show_background_effects ?? false);
                setMobileReaderImageSizeState(data.mobile_reader_image_size ?? 100);
            })
            .catch(error => {
                console.error('Failed to fetch settings from backend, using localStorage fallback:', error);
                // Fallback to localStorage for desktop
                const savedSize = localStorage.getItem('uiSize') as UISize;
                if (savedSize && ['extra-small', 'small', 'medium', 'large'].includes(savedSize)) {
                    setDesktopUISizeState(savedSize);
                }
                const savedEffects = localStorage.getItem('showBackgroundEffects');
                if (savedEffects !== null) {
                    setDesktopShowBgEffectsState(savedEffects === 'true');
                }
                const savedImageSize = localStorage.getItem('readerImageSize');
                if (savedImageSize !== null) {
                    const size = parseInt(savedImageSize, 10);
                    if (!isNaN(size) && size >= 20 && size <= 100) {
                        setDesktopReaderImageSizeState(size);
                    }
                }
                // Mobile fallback
                const savedMobileSize = localStorage.getItem('mobileUISize') as UISize;
                if (savedMobileSize && ['extra-small', 'small', 'medium', 'large'].includes(savedMobileSize)) {
                    setMobileUISizeState(savedMobileSize);
                }
            });
    }, []);

    // Debounced backend save function (1 second debounce)
    const saveToBackend = useCallback((settings: any) => {
        if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current);
        }

        saveTimeoutRef.current = setTimeout(() => {
            apiUpdateSettings(settings)
                .catch(error => {
                    console.error('Failed to save settings to backend:', error);
                });
        }, 1000);
    }, []);

    // Return appropriate values based on device
    const uiSize = isMobile ? mobileUISize : desktopUISize;
    const showBackgroundEffects = isMobile ? mobileShowBgEffects : desktopShowBgEffects;
    const readerImageSize = isMobile ? mobileReaderImageSize : desktopReaderImageSize;

    const setUISize = useCallback((size: UISize) => {
        if (isMobile) {
            setMobileUISizeState(size);
            if (mounted) {
                localStorage.setItem('mobileUISize', size);
                saveToBackend({ mobile_ui_size: size });
            }
        } else {
            setDesktopUISizeState(size);
            if (mounted) {
                localStorage.setItem('uiSize', size);
                saveToBackend({ ui_size: size });
            }
        }
    }, [mounted, saveToBackend, isMobile]);

    const setShowBackgroundEffects = useCallback((show: boolean) => {
        if (isMobile) {
            setMobileShowBgEffectsState(show);
            if (mounted) {
                localStorage.setItem('mobileShowBackgroundEffects', String(show));
                saveToBackend({ mobile_show_background_effects: show });
            }
        } else {
            setDesktopShowBgEffectsState(show);
            if (mounted) {
                localStorage.setItem('showBackgroundEffects', String(show));
                saveToBackend({ show_background_effects: show });
            }
        }
    }, [mounted, saveToBackend, isMobile]);

    const setReaderImageSize = useCallback((size: number) => {
        if (isMobile) {
            setMobileReaderImageSizeState(size);
            if (mounted) {
                localStorage.setItem('mobileReaderImageSize', String(size));
                saveToBackend({ mobile_reader_image_size: size });
            }
        } else {
            setDesktopReaderImageSizeState(size);
            if (mounted) {
                localStorage.setItem('readerImageSize', String(size));
                saveToBackend({ reader_image_size: size });
            }
        }
    }, [mounted, saveToBackend, isMobile]);

    return (
        <SettingsContext.Provider value={{
            uiSize,
            setUISize,
            showBackgroundEffects,
            setShowBackgroundEffects,
            readerImageSize,
            setReaderImageSize,
            isMobile
        }}>
            {children}
        </SettingsContext.Provider>
    );
}

export const useSettings = () => {
    const context = useContext(SettingsContext);
    if (!context) {
        throw new Error('useSettings must be used within SettingsProvider');
    }
    return context;
};
