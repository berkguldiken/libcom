export const LIBCOM_THEMES = ["classic", "modern"] as const;

export type LibcomTheme = (typeof LIBCOM_THEMES)[number];

export const DEFAULT_THEME: LibcomTheme = "classic";
export const THEME_STORAGE_KEY = "libcom-theme-v1";
export const THEME_ATTRIBUTE = "data-libcom-theme";

export const THEME_LABELS: Record<LibcomTheme, { name: string; subtitle: string }> = {
  classic: {
    name: "Atelier",
    subtitle: "Warm walnut shelves & gallery lighting",
  },
  modern: {
    name: "Studio",
    subtitle: "Obsidian glass & cool ambient depth",
  },
};

export const THEME_HERO_ASSETS: Record<
  LibcomTheme,
  { desktop: string; mobile: string }
> = {
  classic: {
    desktop: "/themes/modern2/hero-desktop.webp",
    mobile: "/themes/modern2/hero-mobile.webp",
  },
  modern: {
    desktop: "/themes/modern/hero-desktop.webp",
    mobile: "/themes/modern/hero-mobile.webp",
  },
};

export function isLibcomTheme(value: unknown): value is LibcomTheme {
  return LIBCOM_THEMES.some((theme) => theme === value);
}

export function resolveLibcomTheme(value: unknown): LibcomTheme {
  return isLibcomTheme(value) ? value : DEFAULT_THEME;
}
