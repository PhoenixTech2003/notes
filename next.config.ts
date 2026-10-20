import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  reactCompiler: true,
  // The dictionary loads its affix and word files relative to import.meta.url.
  serverExternalPackages: ["dictionary-en"],
  // Approving an AI agent must not happen inside another site's frame.
  async headers() {
    return [{
      source: "/connect/agent",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    }];
  },
};

export default nextConfig;
