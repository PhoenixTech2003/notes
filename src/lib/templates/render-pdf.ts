import type { PdfTemplate } from "./types";

// Browser-only: kept apart from uploaded.ts so the phone app, which imports
// the template list, never bundles pdfjs (Hermes can't compile its import()).
/** Rendered page width in pixels, matching the built-in templates' 200 dpi images. */
const PAGE_IMAGE_WIDTH = 1654;

/** Reads a PDF in the browser and renders each page as a PNG, for uploading as a template. */
export async function renderPdfPages(file: File, maxPages: number, onPage?: (page: number, pages: number) => void) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const document = await loading.promise;
    if (document.numPages > maxPages) throw new Error(`Use a PDF with at most ${maxPages} pages.`);
    let pageSize: PdfTemplate["pageSize"] | null = null;
    const images: { blob: Blob; width: number; height: number }[] = [];
    for (let number = 1; number <= document.numPages; number++) {
      onPage?.(number, document.numPages);
      const page = await document.getPage(number);
      // Answers are written at page coordinates on download, which only line up
      // with the image when the page is neither rotated nor cropped.
      if (page.rotate % 360 !== 0 || page.view[0] !== 0 || page.view[1] !== 0)
        throw new Error("PDFs with rotated or cropped pages aren't supported yet.");
      const { width, height } = page.getViewport({ scale: 1 });
      pageSize ??= { width, height };
      // Field rects are fractions of one page size, so every page must match it.
      if (Math.abs(width - pageSize.width) > 1 || Math.abs(height - pageSize.height) > 1)
        throw new Error("Every page of the PDF must be the same size.");
      const viewport = page.getViewport({ scale: PAGE_IMAGE_WIDTH / width });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "white" }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error(`Page ${number} could not be drawn.`);
      images.push({ blob, width: canvas.width, height: canvas.height });
      page.cleanup();
    }
    if (!pageSize) throw new Error("This PDF has no pages.");
    return { pageSize, images };
  } finally {
    await loading.destroy();
  }
}
