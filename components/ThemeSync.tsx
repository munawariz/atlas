"use client";

import { useEffect } from "react";
import { applyTheme, THEME_COLORS, THEME_KEY } from "@/lib/theme";

/** The boot script sets the theme once; this follows the system switching while the app is open. */
export default function ThemeSync() {
  useEffect(() => {
    const apply = () => applyTheme(THEME_COLORS, THEME_KEY);
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    apply();
    system.addEventListener("change", apply);
    // Another tab changed the setting.
    window.addEventListener("storage", apply);
    return () => {
      system.removeEventListener("change", apply);
      window.removeEventListener("storage", apply);
    };
  }, []);
  return null;
}
