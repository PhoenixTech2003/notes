"use client";

import { useRef, useState, type PointerEvent } from "react";
import { ImageUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isImageValue } from "@/lib/templates";

export const SIGNATURE_INK = "#15296f";
export const SIGNATURE_FONT = '"Segoe Script", "Brush Script MT", cursive';
// Three times the form's 152 × 42pt signature box, so strokes stay crisp.
const PAD_WIDTH = 912;
const PAD_HEIGHT = 252;

type Mode = "draw" | "type" | "upload";

/**
 * Signs one signature box: drawn with a trackpad, mouse or pen, typed, or
 * uploaded as an image. Images are saved as trimmed PNG data URLs.
 */
export function SignatureDialog({
  label,
  value,
  open,
  onOpenChange,
  onSave,
}: {
  label: string;
  value: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (value: string) => void;
}) {
  const [mode, setMode] = useState<Mode>(value && !isImageValue(value) ? "type" : "draw");
  const [typed, setTyped] = useState(isImageValue(value) ? "" : value);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [hasInk, setHasInk] = useState(false);
  const pad = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * PAD_WIDTH,
      y: ((event.clientY - bounds.top) / bounds.height) * PAD_HEIGHT,
    };
  }
  function stroke(to: { x: number; y: number }) {
    const context = pad.current?.getContext("2d");
    if (!context || !last.current) return;
    context.strokeStyle = SIGNATURE_INK;
    context.lineWidth = 5;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(last.current.x, last.current.y);
    context.lineTo(to.x, to.y);
    context.stroke();
    last.current = to;
    setHasInk(true);
  }
  function clearPad() {
    pad.current?.getContext("2d")?.clearRect(0, 0, PAD_WIDTH, PAD_HEIGHT);
    setHasInk(false);
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    try {
      setUploaded(await signatureFromImage(file));
    } catch (cause) {
      setUploadError(cause instanceof Error ? cause.message : "Unable to read this image.");
    }
  }

  const ready = mode === "draw" ? hasInk : mode === "type" ? !!typed.trim() : !!uploaded;
  function apply() {
    if (mode === "draw" && pad.current) onSave(trimmed(pad.current));
    else if (mode === "type") onSave(typed.trim());
    else if (uploaded) onSave(uploaded);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>Draw with your trackpad or mouse, type your name, or upload a picture of your signature.</DialogDescription>
        </DialogHeader>

        <Tabs value={mode} onValueChange={(next) => setMode(next as Mode)}>
          <TabsList className="w-full">
            <TabsTrigger value="draw">Draw</TabsTrigger>
            <TabsTrigger value="type">Type</TabsTrigger>
            <TabsTrigger value="upload">Upload</TabsTrigger>
          </TabsList>

          {/* Kept mounted so switching tabs does not wipe the drawing. */}
          <TabsContent value="draw" keepMounted className="flex flex-col gap-2 pt-2">
            <div className="relative rounded-md border bg-white">
              <canvas
                ref={pad}
                width={PAD_WIDTH}
                height={PAD_HEIGHT}
                aria-label="Signature pad"
                className="block aspect-[912/252] w-full cursor-crosshair touch-none"
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  last.current = point(event);
                  stroke({ ...last.current, x: last.current.x + 0.1 });
                }}
                onPointerMove={(event) => { if (last.current) stroke(point(event)); }}
                onPointerUp={() => { last.current = null; }}
                onPointerCancel={() => { last.current = null; }}
              />
              {!hasInk && (
                <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-xs text-neutral-400">
                  Hold the trackpad (or mouse button) and sign here
                </p>
              )}
            </div>
            <Button variant="ghost" size="sm" className="self-end" disabled={!hasInk} onClick={clearPad}>Clear</Button>
          </TabsContent>

          <TabsContent value="type" className="flex flex-col gap-3 pt-2">
            <Input aria-label="Your name" placeholder="Your name" value={typed} onChange={(event) => setTyped(event.target.value)} />
            <div className="flex aspect-[912/252] items-center justify-center rounded-md border bg-white text-4xl" style={{ fontFamily: SIGNATURE_FONT, color: SIGNATURE_INK }}>
              {typed || <span className="text-base text-neutral-400">Preview</span>}
            </div>
          </TabsContent>

          <TabsContent value="upload" className="flex flex-col gap-3 pt-2">
            <label className="flex aspect-[912/252] cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed bg-white text-sm text-neutral-500 hover:bg-neutral-50">
              {uploaded ? (
                // eslint-disable-next-line @next/next/no-img-element -- local data URL
                <img src={uploaded} alt="Uploaded signature" className="max-h-full max-w-full object-contain p-2" />
              ) : (
                <>
                  <ImageUpIcon className="size-5" />
                  Choose an image of your signature
                </>
              )}
              <input type="file" accept="image/*" className="sr-only" onChange={(event) => void upload(event.target.files?.[0])} />
            </label>
            <p className="text-xs text-muted-foreground">A photo or scan on white paper works best; the white background is removed.</p>
            {uploadError && <p role="alert" className="text-sm text-destructive">{uploadError}</p>}
          </TabsContent>
        </Tabs>

        <DialogFooter>
          {value && (
            <Button variant="ghost" className="sm:mr-auto" onClick={() => { onSave(""); onOpenChange(false); }}>
              Remove signature
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!ready} onClick={apply}>
            Apply signature
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The inked part of a canvas, with a little margin, as a PNG data URL. */
function trimmed(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d")!;
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > 0) {
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
  if (right < 0) throw new Error("There is no signature to save.");
  const margin = 8;
  const output = document.createElement("canvas");
  output.width = right - left + 1 + margin * 2;
  output.height = bottom - top + 1 + margin * 2;
  output.getContext("2d")!.drawImage(canvas, left, top, right - left + 1, bottom - top + 1, margin, margin, right - left + 1, bottom - top + 1);
  return output.toDataURL("image/png");
}

/**
 * Scales an uploaded image down and turns its light background transparent,
 * so the signature sits on the form like ink.
 */
async function signatureFromImage(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PAD_WIDTH / bitmap.width, PAD_HEIGHT / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d")!;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  for (let index = 0; index < data.length; index += 4) {
    const lightness = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
    // Fade from opaque ink to transparent paper, keeping edges smooth.
    const ink = Math.min(1, Math.max(0, (215 - lightness) / 80));
    data[index + 3] = Math.round(data[index + 3] * ink);
  }
  context.putImageData(pixels, 0, 0);
  try {
    return trimmed(canvas);
  } catch {
    throw new Error("No signature found. Use a darker image on a light background.");
  }
}
