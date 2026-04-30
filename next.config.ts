import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export — generates plain HTML/CSS/JS deployable on any web server.
  output: "export",
  // Serve from subdirectory on vh15563.vh.net.pl
  basePath: "/pietrynaapartments-next",
  // Trailing slash → /apartament-1/ → apartament-1/index.html (Apache-friendly)
  trailingSlash: true,
  images: {
    // Next/Image optimisation requires a server; disable for static export.
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "**.hostify.com" },
      { protocol: "https", hostname: "go.hostify.pl" },
    ],
  },
};

export default nextConfig;
