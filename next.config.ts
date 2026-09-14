import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  reactCompiler: true,
  // The dictionary loads its affix and word files relative to import.meta.url.
  serverExternalPackages: ["dictionary-en"],
};

export default nextConfig;
