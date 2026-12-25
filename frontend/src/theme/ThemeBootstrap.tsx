import {
  DEFAULT_THEME,
  LIBCOM_THEMES,
  THEME_ATTRIBUTE,
  THEME_HERO_ASSETS,
  THEME_STORAGE_KEY,
} from "./theme";

const bootstrapSource = `(() => {
  const fallback = ${JSON.stringify(DEFAULT_THEME)};
  let theme = fallback;

  try {
    const savedTheme = window.localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});
    if (${JSON.stringify(LIBCOM_THEMES)}.includes(savedTheme)) {
      theme = savedTheme;
    }
  } catch {}

  document.documentElement.setAttribute(${JSON.stringify(THEME_ATTRIBUTE)}, theme);

  if (window.location.pathname === "/mockup/home") {
    const heroes = ${JSON.stringify(THEME_HERO_ASSETS)};
    const viewport = window.matchMedia("(max-width: 650px)").matches ? "mobile" : "desktop";
    const preload = document.createElement("link");
    preload.rel = "preload";
    preload.as = "image";
    preload.href = heroes[theme][viewport];
    preload.dataset.libcomThemePreload = theme;
    document.head.appendChild(preload);
  }
})();`;

export function ThemeBootstrap() {
  return (
    <script
      id="libcom-theme-bootstrap"
      dangerouslySetInnerHTML={{ __html: bootstrapSource }}
    />
  );
}
