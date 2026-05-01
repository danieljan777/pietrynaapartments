import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.hostify.com" },
      { protocol: "https", hostname: "go.hostify.pl" },
    ],
  },
};

export default nextConfig;
