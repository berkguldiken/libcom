"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  DEFAULT_THEME,
  THEME_ATTRIBUTE,
  THEME_STORAGE_KEY,
  resolveLibcomTheme,
  type LibcomTheme,
} from "./theme";

interface ThemeContextValue {
  theme: LibcomTheme;
  setTheme: (theme: LibcomTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);
const THEME_CHANGE_EVENT = "libcom-theme-change";

function applyTheme(theme: LibcomTheme): void {
  document.documentElement.setAttribute(THEME_ATTRIBUTE, theme);
}

function readAppliedTheme(): LibcomTheme {
  return resolveLibcomTheme(
    document.documentElement.getAttribute(THEME_ATTRIBUTE),
  );
}

function subscribeToTheme(onStoreChange: () => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) {
      return;
    }

    applyTheme(resolveLibcomTheme(event.newValue));
    onStoreChange();
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(THEME_CHANGE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, onStoreChange);
  };
}

interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const theme = useSyncExternalStore(
    subscribeToTheme,
    readAppliedTheme,
    () => DEFAULT_THEME,
  );

  const setTheme = useCallback((nextTheme: LibcomTheme) => {
    const validTheme = resolveLibcomTheme(nextTheme);

    applyTheme(validTheme);

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, validTheme);
    } catch {}

    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }, []);

  const value = useMemo(
    () => ({ theme, setTheme }),
    [setTheme, theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);

  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }

  return context;
}
