"use client";

import Image from "next/image";
import { useRef, useState, type PointerEvent } from "react";
import { cn } from "cn";
import type { FieldRect, PdfTemplate } from "@/lib/templates";
import type { EditableField } from "./template-editor-page";

/** Which box is being dragged: a field's rect, or one option of a choice field. */
type Drag = { fieldId: string; option: number | null; mode: "move" | "resize"; start: { x: number; y: number }; rect: FieldRect };

/**
 * One page of the form with its fields drawn as boxes. Dragging on empty space
 * draws a new field; dragging a box moves it, and its corner handle resizes it.
 */
export function FieldSheet({
  page,
  number,
  pageSize,
  fields,
  selectedId,
  onSelect,
  onDraw,
  onRectChange,
}: {
  page: PdfTemplate["pages"][number];
  number: number;
  pageSize: PdfTemplate["pageSize"];
  fields: readonly EditableField[];
  selectedId: string | null;
  onSelect: (fieldId: string | null) => void;
  onDraw: (rect: FieldRect) => void;
  onRectChange: (fieldId: string, option: number | null, rect: FieldRect) => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<{ start: { x: number; y: number }; rect: FieldRect } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  // Pointer position in PDF points from the page's top-left.
  function toPoints(event: PointerEvent) {
    const bounds = sheet.current!.getBoundingClientRect();
    return {
      x: Math.min(Math.max(((event.clientX - bounds.left) / bounds.width) * pageSize.width, 0), pageSize.width),
      y: Math.min(Math.max(((event.clientY - bounds.top) / bounds.height) * pageSize.height, 0), pageSize.height),
    };
  }
  const round = (value: number) => Math.round(value * 10) / 10;

  function startDrawing(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = toPoints(event);
    setDraft({ start, rect: { page: number, ...start, width: 0, height: 0 } });
  }

  function startDrag(event: PointerEvent<HTMLElement>, fieldId: string, option: number | null, rect: FieldRect, mode: Drag["mode"]) {
    if (event.button !== 0) return;
    event.stopPropagation();
    sheet.current!.setPointerCapture(event.pointerId);
    onSelect(fieldId);
    setDrag({ fieldId, option, mode, start: toPoints(event), rect });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const point = toPoints(event);
    if (draft) {
      const { start } = draft;
      setDraft({ start, rect: { page: number, x: Math.min(start.x, point.x), y: Math.min(start.y, point.y), width: Math.abs(point.x - start.x), height: Math.abs(point.y - start.y) } });
    } else if (drag) {
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      const { rect } = drag;
      const next = drag.mode === "move"
        ? { ...rect, x: round(Math.min(Math.max(rect.x + dx, 0), pageSize.width - rect.width)), y: round(Math.min(Math.max(rect.y + dy, 0), pageSize.height - rect.height)) }
        : { ...rect, width: round(Math.min(Math.max(rect.width + dx, 4), pageSize.width - rect.x)), height: round(Math.min(Math.max(rect.height + dy, 4), pageSize.height - rect.y)) };
      onRectChange(drag.fieldId, drag.option, next);
    }
  }

  function end() {
    if (draft) {
      const { rect } = draft;
      onDraw({ page: number, x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height) });
    }
    setDraft(null);
    setDrag(null);
  }

  const position = (rect: FieldRect) => ({
    left: `${(rect.x / pageSize.width) * 100}%`,
    top: `${(rect.y / pageSize.height) * 100}%`,
    width: `${(rect.width / pageSize.width) * 100}%`,
    height: `${(rect.height / pageSize.height) * 100}%`,
  });

  type Box = { field: EditableField; option: number | null; rect: FieldRect; label: string };
  const boxes = fields.flatMap((field): Box[] =>
    field.kind === "choice"
      ? field.options.map((option, index) => ({ field, option: index, rect: option.rect, label: `${field.label}: ${option.value}` }))
      : [{ field, option: null, rect: field.rect, label: field.label }],
  ).filter((box) => box.rect.page === number);

  return (
    <div
      ref={sheet}
      className="relative cursor-crosshair touch-none overflow-hidden rounded-sm bg-white shadow-md ring-1 ring-black/5 select-none"
      onPointerDown={startDrawing}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <Image
        src={page.src}
        width={page.width}
        height={page.height}
        alt={`Page ${number}`}
        priority={number === 1}
        unoptimized
        draggable={false}
        className="pointer-events-none h-auto w-full"
      />
      {boxes.map(({ field, option, rect, label }) => {
        const selected = field.id === selectedId;
        return (
          <div
            key={`${field.id}:${option}`}
            role="button"
            aria-label={label}
            aria-pressed={selected}
            className={cn(
              "group absolute flex cursor-move border bg-sky-500/10 hover:bg-sky-500/20",
              selected ? "z-10 border-primary bg-primary/15 ring-1 ring-primary" : "border-sky-600/70",
            )}
            style={position(rect)}
            onPointerDown={(event) => startDrag(event, field.id, option, rect, "move")}
          >
            {field.kind === "text" && field.cells
              ? Array.from({ length: field.cells }, (_, index) => <span key={index} className="flex-1 border-sky-600/40 not-last:border-r" />)
              : null}
            <span
              className={cn(
                "pointer-events-none absolute bottom-full left-0 mb-px max-w-60 truncate rounded-sm bg-sky-700 px-1 text-[10px] leading-4 text-white",
                selected ? "bg-primary text-primary-foreground" : "hidden group-hover:block",
              )}
            >
              {label}
            </span>
            {selected && (
              <span
                aria-hidden
                className="absolute -right-1 -bottom-1 size-2.5 cursor-se-resize rounded-full border border-background bg-primary"
                onPointerDown={(event) => startDrag(event, field.id, option, rect, "resize")}
              />
            )}
          </div>
        );
      })}
      {draft && <div aria-hidden className="absolute border border-dashed border-primary bg-primary/10" style={position(draft.rect)} />}
    </div>
  );
}
