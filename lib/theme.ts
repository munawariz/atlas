/**
 * Appearance (System / Light / Dark), kept per device. Pure module: the root layout inlines
 * THEME_BOOT_SCRIPT so the theme is set before the first paint.
 */

export type Appearance = "system" | "light" | "dark";

/** localStorage: "light" | "dark"; absent means follow the system. */
export const THEME_KEY = "ft_theme";

/** The page ground of each theme, which the browser chrome matches. Keep in step with CSS. */
export const THEME_COLORS = { light: "#f7f4ed", dark: "#0c130e" } as const;

/**
 * Sets `data-theme` on <html> and our own theme-color meta. Ours goes first in <head>, where
 * it wins over the framework's static one without editing a node React owns.
 */
export function applyTheme(colors: typeof THEME_COLORS, key: string): void {
  let choice: string | null = null;
  try {
    choice = localStorage.getItem(key);
  } catch {}
  const dark =
    choice === "dark" ||
    (choice !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const theme = dark ? "dark" : "light";
  document.documentElement.dataset.theme = theme;

  let meta = document.querySelector<HTMLMetaElement>("meta[data-atlas-theme]");
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.setAttribute("data-atlas-theme", "");
    document.head.prepend(meta);
  }
  meta.content = colors[theme];
}
