declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string;
  }
}

/**
 * Points Excalidraw at the fonts in `public/excalidraw/fonts` instead of its
 * CDN, so they load offline and in the desktop app. Call before Excalidraw
 * draws or exports anything.
 */
export function hostExcalidrawFonts() {
  if (typeof window !== "undefined") window.EXCALIDRAW_ASSET_PATH = "/excalidraw/";
}
