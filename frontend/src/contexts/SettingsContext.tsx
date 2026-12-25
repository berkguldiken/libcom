'use client';

import { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef } from 'react';
import { fetchSettings, updateSettings as apiUpdateSettings, UserSettings } from '@/lib/api';

export type UISize = 'extra-small' | 'small' | 'medium' | 'large';
export type HeroMode = 'auto' | 'brand' | 'resume';
export type CardStyle = 'melted' | 'overlay';
export type InkMode = 'interactive' | 'ambient' | 'off';
export type BackdropMode = 'rotate' | 'murim' | 'hunter' | 'samurai' | 'fantasy' | 'cyberpunk' | 'sliceoflife';
export type RecommendedLayout = 'grid' | 'notes';

interface SettingsContextType {
    uiSize: UISize;
    setUISize: (size: UISize) => void;
    showBackgroundEffects: boolean;
    setShowBackgroundEffects: (show: boolean) => void;
    readerImageSize: number;
    setReaderImageSize: (width: number) => void;
    isMobile: boolean;
    // Concept B appearance preferences
    heroMode: HeroMode;
    setHeroMode: (mode: HeroMode) => void;
    cardStyle: CardStyle;
    setCardStyle: (style: CardStyle) => void;
    backdropMode: BackdropMode;
    setBackdropMode: (mode: BackdropMode) => void;
    inkMode: InkMode;
    setInkMode: (mode: InkMode) => void;
    recommendedLayout: RecommendedLayout;
    setRecommendedLayout: (layout: RecommendedLayout) => void;
}

const MOBILE_BREAKPOINT = 768;

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export function SettingsProvider({ children }: { children: ReactNode }) {
    const [desktopUISize, setDesktopUISizeState] = useState<UISize>('medium');
    const [desktopShowBgEffects, setDesktopShowBgEffectsState] = useState(true);
    const [desktopReaderImageSize, setDesktopReaderImageSizeState] = useState(100);

    const [mobileUISize, setMobileUISizeState] = useState<UISize>('small');
    const [mobileShowBgEffects, setMobileShowBgEffectsState] = useState(false);
    const [mobileReaderImageSize, setMobileReaderImageSizeState] = useState(100);

    // Concept B preferences (Hybrid hero default, Melted Footer default, Interactive Brush default, Poster Grid default)
    const [heroMode, setHeroModeState] = useState<HeroMode>('auto');
    const [cardStyle, setCardStyleState] = useState<CardStyle>('melted');
    const [backdropMode, setBackdropModeState] = useState<BackdropMode>('rotate');
    const [inkMode, setInkModeState] = useState<InkMode>('interactive');
    const [recommendedLayout, setRecommendedLayoutState] = useState<RecommendedLayout>('grid');

    const mountedRef = useRef(false);
    const [isMobile, setIsMobile] = useState(false);
    const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        const checkMobile = () => {
            setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
        };
        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    useEffect(() => {
        mountedRef.current = true;
        let cancelled = false;

        // Hydrate local Concept B appearance prefs asynchronously after mount
        Promise.resolve().then(() => {
            if (cancelled) return;
            try {
                const savedHero = localStorage.getItem('libcom_heroMode') as HeroMode | null;
                if (savedHero && ['auto', 'brand', 'resume'].includes(savedHero)) setHeroModeState(savedHero);

                const savedCardStyle = localStorage.getItem('libcom_cardStyle') as CardStyle | null;
                if (savedCardStyle && ['melted', 'overlay'].includes(savedCardStyle)) setCardStyleState(savedCardStyle);

                const savedBackdrop = localStorage.getItem('libcom_backdropMode') as BackdropMode | null;
                if (savedBackdrop && ['rotate', 'murim', 'hunter', 'samurai', 'fantasy', 'cyberpunk', 'sliceoflife'].includes(savedBackdrop)) {
                    setBackdropModeState(savedBackdrop);
                }

                const savedInk = localStorage.getItem('libcom_inkMode') as InkMode | null;
                if (savedInk && ['interactive', 'ambient', 'off'].includes(savedInk)) {
                    setInkModeState(savedInk);
                }

                const savedRecLayout = localStorage.getItem('libcom_recommendedLayout') as RecommendedLayout | null;
                if (savedRecLayout && ['grid', 'notes'].includes(savedRecLayout)) {
                    setRecommendedLayoutState(savedRecLayout);
                }
            } catch {
                // Ignore localStorage access issues
            }
        });

        fetchSettings()
            .then(data => {
                if (cancelled) return;
                setDesktopUISizeState((data.ui_size || 'medium') as UISize);
                setDesktopShowBgEffectsState(data.show_background_effects);
                setDesktopReaderImageSizeState(data.reader_image_size ?? 100);
                setMobileUISizeState((data.mobile_ui_size || 'small') as UISize);
                setMobileShowBgEffectsState(data.mobile_show_background_effects ?? false);
                setMobileReaderImageSizeState(data.mobile_reader_image_size ?? 100);
                if (!data.show_background_effects && !localStorage.getItem('libcom_inkMode')) {
                    setInkModeState('off');
                }
            })
            .catch(() => {
                if (cancelled) return;
                const savedSize = localStorage.getItem('uiSize') as UISize | null;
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
                    if (!Number.isNaN(size) && size >= 20 && size <= 100) {
                        setDesktopReaderImageSizeState(size);
                    }
                }
                const savedMobileSize = localStorage.getItem('mobileUISize') as UISize | null;
                if (savedMobileSize && ['extra-small', 'small', 'medium', 'large'].includes(savedMobileSize)) {
                    setMobileUISizeState(savedMobileSize);
                }
            });

        return () => {
            cancelled = true;
            if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
        };
    }, []);

    const saveToBackend = useCallback((settings: Partial<Omit<UserSettings, 'id' | 'updated_at'>>) => {
        if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current);
        }
        saveTimeoutRef.current = setTimeout(() => {
            apiUpdateSettings(settings).catch(() => {
                // Non-fatal when logged out
            });
        }, 1000);
    }, []);

    const uiSize = isMobile ? mobileUISize : desktopUISize;
    const showBackgroundEffects = isMobile ? mobileShowBgEffects : desktopShowBgEffects;
    const readerImageSize = isMobile ? mobileReaderImageSize : desktopReaderImageSize;

    const setUISize = useCallback((size: UISize) => {
        if (isMobile) {
            setMobileUISizeState(size);
            if (mountedRef.current) {
                localStorage.setItem('mobileUISize', size);
                saveToBackend({ mobile_ui_size: size });
            }
        } else {
            setDesktopUISizeState(size);
            if (mountedRef.current) {
                localStorage.setItem('uiSize', size);
                saveToBackend({ ui_size: size });
            }
        }
    }, [saveToBackend, isMobile]);

    const setShowBackgroundEffects = useCallback((show: boolean) => {
        if (isMobile) {
            setMobileShowBgEffectsState(show);
            if (mountedRef.current) {
                localStorage.setItem('mobileShowBackgroundEffects', String(show));
                saveToBackend({ mobile_show_background_effects: show });
            }
        } else {
            setDesktopShowBgEffectsState(show);
            if (mountedRef.current) {
                localStorage.setItem('showBackgroundEffects', String(show));
                saveToBackend({ show_background_effects: show });
            }
        }
    }, [saveToBackend, isMobile]);

    const setReaderImageSize = useCallback((size: number) => {
        if (isMobile) {
            setMobileReaderImageSizeState(size);
            if (mountedRef.current) {
                localStorage.setItem('mobileReaderImageSize', String(size));
                saveToBackend({ mobile_reader_image_size: size });
            }
        } else {
            setDesktopReaderImageSizeState(size);
            if (mountedRef.current) {
                localStorage.setItem('readerImageSize', String(size));
                saveToBackend({ reader_image_size: size });
            }
        }
    }, [saveToBackend, isMobile]);

    const setHeroMode = useCallback((mode: HeroMode) => {
        setHeroModeState(mode);
        if (mountedRef.current) localStorage.setItem('libcom_heroMode', mode);
    }, []);

    const setCardStyle = useCallback((style: CardStyle) => {
        setCardStyleState(style);
        if (mountedRef.current) localStorage.setItem('libcom_cardStyle', style);
    }, []);

    const setBackdropMode = useCallback((mode: BackdropMode) => {
        setBackdropModeState(mode);
        if (mountedRef.current) localStorage.setItem('libcom_backdropMode', mode);
    }, []);

    const setInkMode = useCallback((mode: InkMode) => {
        setInkModeState(mode);
        const enabled = mode !== 'off';
        setShowBackgroundEffects(enabled);
        if (mountedRef.current) localStorage.setItem('libcom_inkMode', mode);
    }, [setShowBackgroundEffects]);

    const setRecommendedLayout = useCallback((layout: RecommendedLayout) => {
        setRecommendedLayoutState(layout);
        if (mountedRef.current) localStorage.setItem('libcom_recommendedLayout', layout);
    }, []);

    return (
        <SettingsContext.Provider value={{
            uiSize,
            setUISize,
            showBackgroundEffects,
            setShowBackgroundEffects,
            readerImageSize,
            setReaderImageSize,
            isMobile,
            heroMode,
            setHeroMode,
            cardStyle,
            setCardStyle,
            backdropMode,
            setBackdropMode,
            inkMode: showBackgroundEffects ? (inkMode === 'off' ? 'interactive' : inkMode) : 'off',
            setInkMode,
            recommendedLayout,
            setRecommendedLayout,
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
