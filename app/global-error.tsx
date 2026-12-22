"use client";

import { THEME_COLORS, THEME_KEY } from "@/lib/theme";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // This replaces the root layout, so neither globals.css nor the theme script is here.
  let dark = false;
  if (typeof window !== "undefined") {
    let choice: string | null = null;
    try {
      choice = localStorage.getItem(THEME_KEY);
    } catch {}
    dark =
      choice === "dark" ||
      (choice !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          background: dark ? THEME_COLORS.dark : THEME_COLORS.light,
          color: dark ? "#cfd9d2" : "#4e4e4e",
          fontFamily: '"Figtree","Helvetica Neue",Arial,sans-serif',
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 420,
            padding: 32,
            borderRadius: 24,
            background: dark ? "#16201a" : "#fff",
            boxShadow: "0 4px 16px rgba(0,43,15,.06)",
          }}
        >
          <h1
            style={{
              margin: 0,
              fontSize: 28,
              fontWeight: 700,
              letterSpacing: "-0.02em",
              color: dark ? "#f1f4f1" : "#111",
            }}
          >
            Something broke.
          </h1>
          <p style={{ marginTop: 12, fontSize: 15, lineHeight: 1.7 }}>
            Atlas hit an error it could not recover from. Your data is untouched.
          </p>
          {error.digest && (
            <p style={{ marginTop: 8, fontSize: 13, color: dark ? "#9aaa9f" : "#7a7a7a" }}>
              Reference: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 24,
              height: 48,
              width: "100%",
              border: "none",
              borderRadius: 10,
              background: dark ? "#0a3d1c" : "#003511",
              color: "#fff",
              fontSize: 16,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
