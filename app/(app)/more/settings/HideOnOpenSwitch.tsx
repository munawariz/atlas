"use client";

import { useEffect, useState } from "react";
import { HIDE_ON_OPEN_KEY } from "@/lib/preferences";

export default function HideOnOpenSwitch() {
  // The server cannot know a device preference; read it after mount.
  const [on, setOn] = useState(false);

  useEffect(() => {
    try {
      setOn(localStorage.getItem(HIDE_ON_OPEN_KEY) === "1");
    } catch {}
  }, []);

  function toggle() {
    const next = !on;
    try {
      if (next) localStorage.setItem(HIDE_ON_OPEN_KEY, "1");
      else localStorage.removeItem(HIDE_ON_OPEN_KEY);
    } catch {
      return; // Storage is blocked: showing "on" would promise something that won't happen.
    }
    setOn(next);
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={toggle}
      className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left"
    >
      <span className="text-[15px] font-semibold text-ink-900">Hide amounts on open</span>
      <span
        aria-hidden
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
          on ? "bg-forest-800" : "bg-ink-200"
        }`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow-[var(--shadow-xs)] transition-transform ${
            on ? "translate-x-5" : ""
          }`}
        />
      </span>
    </button>
  );
}
