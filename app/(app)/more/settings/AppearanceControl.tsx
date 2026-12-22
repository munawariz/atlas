"use client";

import { useEffect, useState } from "react";
import PillSwitcher from "@/components/PillSwitcher";
import { applyTheme, THEME_COLORS, THEME_KEY, type Appearance } from "@/lib/theme";

const OPTIONS = (
  [
    ["system", "System"],
    ["light", "Light"],
    ["dark", "Dark"],
  ] as const
).map(([key, label]) => ({
  key,
  label,
  pillClassName: "bg-lime-500",
  activeTextClassName: "text-on-lime",
}));

export default function AppearanceControl() {
  // The server cannot know a device preference; no pill until it has been read.
  const [value, setValue] = useState<Appearance | null>(null);

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(THEME_KEY);
    } catch {}
    setValue(stored === "light" || stored === "dark" ? stored : "system");
  }, []);

  function choose(next: Appearance) {
    try {
      if (next === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      return; // Storage is blocked: the choice could not be kept.
    }
    setValue(next);
    applyTheme(THEME_COLORS, THEME_KEY);
  }

  return (
    <div className="rounded-[var(--radius-card)] bg-surface p-1.5 shadow-[var(--shadow-xs)]">
      <PillSwitcher
        options={OPTIONS}
        value={value}
        onChange={choose}
        ariaLabel="Appearance"
        bordered={false}
        grow
        sizeClassName="h-11 text-[14px]"
        gapClassName="gap-1"
      />
    </div>
  );
}
