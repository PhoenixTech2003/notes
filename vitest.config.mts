import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: {
    environment: "edge-runtime",
    include: ["convex/**/*.test.ts", "src/**/*.test.ts"],
    // Excalidraw imports JSON without an import attribute, which only Vite accepts.
    server: { deps: { inline: [/@excalidraw/] } },
  },
});
