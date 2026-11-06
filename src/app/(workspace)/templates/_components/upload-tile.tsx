"use client";

import { useRef } from "react";
import { cn } from "cn";
import { FileUpIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";

/**
 * A blank sheet to start a template from: choosing or dropping a PDF uploads it.
 * `progress` is the step under way while an upload runs. `inputId` lets other
 * buttons open the same file picker.
 */
export function UploadTile({
  inputId,
  progress,
  dropping,
  onFile,
}: {
  inputId: string;
  progress: string | null;
  dropping: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <li className="flex min-w-0 flex-col gap-3">
      <button
        type="button"
        disabled={progress !== null}
        onClick={() => input.current?.click()}
        className={cn(
          "flex aspect-[1/1.414] cursor-pointer flex-col items-center justify-center gap-3 rounded-[3px] border-[1.5px] border-dashed border-input px-5 text-center text-muted-foreground outline-none transition-colors hover:border-ring/60 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-progress",
          dropping && "border-ring bg-ring/5 text-foreground",
        )}
      >
        {progress !== null ? <Spinner className="size-6" /> : <FileUpIcon className="size-6" strokeWidth={1.5} />}
        <span className="text-sm font-medium text-foreground">{progress ?? (dropping ? "Drop to upload" : "Upload a PDF")}</span>
        {progress === null && <span className="text-xs leading-relaxed">or drop one anywhere on this page. Up to 30 pages, 20 MB.</span>}
      </button>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept="application/pdf"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
      <div aria-hidden className="h-[2.4rem]" />
    </li>
  );
}
