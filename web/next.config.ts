import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Website sign-in (Clerk) is switched on when the site is built with its publishable key.
  // Fixed at build time, so server and browser always agree.
  env: { CLERK_ON: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ? "1" : "" },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
