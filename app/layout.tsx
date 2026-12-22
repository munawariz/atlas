import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Figtree, DM_Mono } from "next/font/google";
import RegisterSW from "@/components/RegisterSW";
import ThemeSync from "@/components/ThemeSync";
import { BOOT_SCRIPT } from "@/lib/preferences";
import { applyTheme, THEME_COLORS, THEME_KEY } from "@/lib/theme";
import "./globals.css";

// Substituted fonts, per the design system's own notice: no binaries were supplied with the
// brand reference. Figtree is the closest match to its tight geometric grotesque; DM Mono
// covers tabular data. Swap both here when the licensed files arrive.
const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-figtree",
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  variable: "--font-dm-mono",
  display: "swap",
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Atlas",
  description: "Personal finance, tracked to the rupiah.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Atlas",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      // The SVG is listed first so browsers that support it get the crisp mark.
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    // iOS wants exactly 180x180 and will downscale anything else badly.
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  // The boot script and ThemeSync put a theme-aware tag ahead of this one.
  themeColor: THEME_COLORS.light,
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

const THEME_BOOT_SCRIPT = `(${applyTheme})(${JSON.stringify(THEME_COLORS)},"${THEME_KEY}")`;

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${figtree.variable} ${dmMono.variable}`}>
      <head>
        {/* Blocking on purpose: masked amounts never flash their real value. */}
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        {children}
        <RegisterSW />
        <ThemeSync />
      </body>
    </html>
  );
}
