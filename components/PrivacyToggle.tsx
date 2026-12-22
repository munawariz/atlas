"use client";

import { useEffect, useState } from "react";
import { HIDDEN_KEY } from "@/lib/preferences";
import { Eye, EyeOff } from "./icons";

/**
 * Masks every amount inside a `.privacy-scope` by toggling `amounts-hidden` on <html>.
 *
 * The masking itself is pure CSS (globals.css §Privacy mode) so it applies before paint — this
 * button only flips the class, and remembers it for this session (lib/preferences.ts). Whether
 * the app OPENS masked is a separate choice in More → Settings.
 */
export default function PrivacyToggle({
  className = "",
}: {
  className?: string;
}) {
  // Start false and correct in an effect: the server cannot know the client's preference, and
  // rendering the wrong icon briefly is harmless — the amounts themselves are already masked
  // by the pre-paint script.
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setHidden(document.documentElement.classList.contains("amounts-hidden"));
  }, []);

  function toggle() {
    const next = !hidden;
    setHidden(next);
    document.documentElement.classList.toggle("amounts-hidden", next);
    try {
      sessionStorage.setItem(HIDDEN_KEY, next ? "1" : "0");
    } catch {
      // Private-mode Safari throws on setItem. The class is already applied; losing the
      // preference across reloads is an acceptable degradation.
    }
  }

  const Glyph = hidden ? EyeOff : Eye;
  const label = hidden ? "Show amounts" : "Hide amounts";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      aria-pressed={hidden}
      title={label}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full shadow-[var(--shadow-xs)] transition-colors ${
        hidden ? "bg-forest-800 text-lime-500" : `bg-white ${className}`
      }`}
    >
      <Glyph size={18} />
    </button>
  );
}
