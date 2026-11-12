"use client";

import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { XIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { ToolButton } from "../../../../_components/editor-controls";

/** Waits this long after the last edit, so typing doesn't redraw every page. */
const DELAY = 600;
/** Drawn width in CSS pixels; the panel shows pages at about this size. */
const PAGE_WIDTH = 320;

/** The pages the PDF export would make, redrawn shortly after each edit. */
export function NotePdfPreview({
  editor,
  title,
  onClose,
  className,
}: {
  editor: Editor;
  title: string;
  onClose: () => void;
  className?: string;
}) {
  const [pages, setPages] = useState<string[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let run = 0;
    let shown: string[] = [];

    const draw = async () => {
      const current = ++run;
      setStatus("loading");
      try {
        const urls = await renderPages(title, editor);
        if (current !== run) return urls.forEach((url) => URL.revokeObjectURL(url));
        shown.forEach((url) => URL.revokeObjectURL(url));
        shown = urls;
        setPages(urls);
        setStatus("ready");
      } catch {
        if (current === run) setStatus("error");
      }
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void draw(), DELAY);
    };

    void draw();
    editor.on("update", schedule);
    return () => {
      run++;
      clearTimeout(timer);
      editor.off("update", schedule);
      shown.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [editor, title]);

  return (
    <aside
      aria-label="PDF preview"
      className={cn("flex w-96 max-w-full flex-col border-l bg-muted", className)}
    >
      <div className="flex items-center justify-between border-b bg-background px-3 py-1.5">
        <h2 className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          PDF preview
          {pages.length > 0 && <span className="tabular-nums">· {pages.length} {pages.length === 1 ? "page" : "pages"}</span>}
          {status === "loading" && <Spinner className="size-3" />}
        </h2>
        <ToolButton label="Close PDF preview" onClick={onClose}>
          <XIcon />
        </ToolButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {status === "error" && (
          <p className="mb-4 text-sm text-muted-foreground">
            Could not draw the preview. It retries after your next edit.
          </p>
        )}
        <ol className="flex flex-col items-center gap-4">
          {pages.map((url, index) => (
            <li key={url} className="w-full max-w-80">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local blob, not an optimisable image */}
              <img
                src={url}
                alt={`Page ${index + 1}`}
                className="w-full bg-white shadow-sm ring-1 ring-black/5"
              />
              <p className="mt-1 text-center text-xs text-muted-foreground tabular-nums">
                {index + 1}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}

/** Lays the note out exactly as the PDF export does, then draws each page as an image. */
async function renderPages(title: string, editor: Editor) {
  // pdf-lib and pdfjs are large, so they load only once the preview opens.
  const [{ renderNotePdf }, pdfjs] = await Promise.all([import("@/lib/note-pdf"), import("pdfjs-dist")]);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const loading = pdfjs.getDocument({ data: await renderNotePdf(title, editor.getJSON()) });
  const urls: string[] = [];
  try {
    const document = await loading.promise;
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const scale = (PAGE_WIDTH * window.devicePixelRatio) / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "white" }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error(`Page ${number} could not be drawn.`);
      urls.push(URL.createObjectURL(blob));
      page.cleanup();
    }
    return urls;
  } catch (error) {
    urls.forEach((url) => URL.revokeObjectURL(url));
    throw error;
  } finally {
    await loading.destroy();
  }
}
