import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    localPatterns: [
      // Keep existing local images without query parameters available.
      { pathname: "/**", search: "" },
      // Icon URLs use content hashes in the query string to refresh cached images.
      { pathname: "/images/icons/*.png" },
    ],
  },
};

export default nextConfig;
