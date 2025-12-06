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
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export function SettingsProvider({ children }: { children: ReactNode }) {
    const [uiSize, setUISizeState] = useState<UISize>('medium');
    const [showBackgroundEffects, setShowBackgroundEffectsState] = useState(true);
    const [readerImageSize, setReaderImageSizeState] = useState(100);
    const [mounted, setMounted] = useState(false);
    const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // Load settings from backend on mount
    useEffect(() => {
        setMounted(true);

        fetchSettings()
            .then(data => {
                setUISizeState(data.ui_size as UISize);
                setShowBackgroundEffectsState(data.show_background_effects);
                setReaderImageSizeState(data.reader_image_size);
            })
            .catch(error => {
                console.error('Failed to fetch settings from backend, using localStorage fallback:', error);
                // Fallback to localStorage
                const savedSize = localStorage.getItem('uiSize') as UISize;
                if (savedSize && ['extra-small', 'small', 'medium', 'large'].includes(savedSize)) {
                    setUISizeState(savedSize);
                }

                const savedEffects = localStorage.getItem('showBackgroundEffects');
                if (savedEffects !== null) {
                    setShowBackgroundEffectsState(savedEffects === 'true');
                }

                const savedImageSize = localStorage.getItem('readerImageSize');
                if (savedImageSize !== null) {
                    const size = parseInt(savedImageSize, 10);
                    if (!isNaN(size) && size >= 20 && size <= 100) {
                        setReaderImageSizeState(size);
                    }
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

    const setUISize = useCallback((size: UISize) => {
        setUISizeState(size);
        if (mounted) {
            localStorage.setItem('uiSize', size);
            saveToBackend({ ui_size: size });
        }
    }, [mounted, saveToBackend]);

    const setShowBackgroundEffects = useCallback((show: boolean) => {
        setShowBackgroundEffectsState(show);
        if (mounted) {
            localStorage.setItem('showBackgroundEffects', String(show));
            saveToBackend({ show_background_effects: show });
        }
    }, [mounted, saveToBackend]);

    const setReaderImageSize = useCallback((size: number) => {
        setReaderImageSizeState(size);
        if (mounted) {
            localStorage.setItem('readerImageSize', String(size));
            saveToBackend({ reader_image_size: size });
        }
    }, [mounted, saveToBackend]);

    return (
        <SettingsContext.Provider value={{
            uiSize,
            setUISize,
            showBackgroundEffects,
            setShowBackgroundEffects,
            readerImageSize,
            setReaderImageSize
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
