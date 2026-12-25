import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output only inside Docker, so Vercel builds are unaffected.
  output: process.env.DOCKER_BUILD === "1" ? "standalone" : undefined,
  // Keep a visited page in the browser for 30s so switching tabs is instant. Saving through a
  // server action (revalidatePath) and router.refresh() both drop it.
  experimental: { staleTimes: { dynamic: 30 } },
};

export default nextConfig;
