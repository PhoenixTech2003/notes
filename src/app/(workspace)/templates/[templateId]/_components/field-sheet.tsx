"use client";

import Image from "next/image";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { cn } from "cn";
import type { FieldRect, PdfTemplate } from "@/lib/templates";
import { fieldInk, fieldRects, kindInfo, type EditableField, type Tool } from "@/lib/templates/editing";

type Corner = "nw" | "ne" | "sw" | "se";
/** The box being dragged: a field's rect, or one option of a choice field. */
type Drag = {
  fieldId: string;
  option: number | null;
  mode: "move" | Corner;
  start: { x: number; y: number };
  rect: FieldRect;
};

const CORNERS: { corner: Corner; className: string }[] = [
  { corner: "nw", className: "-top-1 -left-1 cursor-nwse-resize" },
  { corner: "ne", className: "-top-1 -right-1 cursor-nesw-resize" },
  { corner: "sw", className: "-bottom-1 -left-1 cursor-nesw-resize" },
  { corner: "se", className: "-right-1 -bottom-1 cursor-nwse-resize" },
];

// Ink at a strength, for fills and outlines over the page image.
const tint = (ink: string, percent: number) => `color-mix(in srgb, ${ink} ${percent}%, transparent)`;
// A white keyline around every overlay, so it stands off dark print as well as white paper.
const HALO = "0 0 0 1px rgb(255 255 255 / 0.85)";

/**
 * One page of the form with its fields drawn over it. With a field tool,
 * dragging on the page draws a field; with any tool, dragging a field moves it
 * and the corners of the selected field resize it.
 */
export function FieldSheet({
  page,
  number,
  pageSize,
  fields,
  selectedId,
  tool,
  onSelect,
  onDraw,
  onDragStart,
  onRectChange,
}: {
  page: PdfTemplate["pages"][number];
  number: number;
  pageSize: PdfTemplate["pageSize"];
  fields: readonly EditableField[];
  selectedId: string | null;
  tool: Tool;
  onSelect: (fieldId: string | null) => void;
  onDraw: (rect: FieldRect) => void;
  /** Called once as a move or resize begins, so it can be undone in one step. */
  onDragStart: () => void;
  onRectChange: (fieldId: string, option: number | null, rect: FieldRect) => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<{ start: { x: number; y: number }; rect: FieldRect } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // Whether the dragged box has moved yet; a press alone only selects it.
  const begun = useRef(false);
  const drawInk = tool === "select" ? null : kindInfo(tool).ink;

  // Pointer position in PDF points from the page's top-left.
  function toPoints(event: PointerEvent) {
    const bounds = sheet.current!.getBoundingClientRect();
    return {
      x: Math.min(Math.max(((event.clientX - bounds.left) / bounds.width) * pageSize.width, 0), pageSize.width),
      y: Math.min(Math.max(((event.clientY - bounds.top) / bounds.height) * pageSize.height, 0), pageSize.height),
    };
  }

  function pressPage(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    if (tool === "select") {
      onSelect(null);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = toPoints(event);
    setDraft({ start, rect: { page: number, ...start, width: 0, height: 0 } });
  }

  function pressBox(event: PointerEvent<HTMLElement>, fieldId: string, option: number | null, rect: FieldRect, mode: Drag["mode"]) {
    if (event.button !== 0) return;
    event.stopPropagation();
    sheet.current!.setPointerCapture(event.pointerId);
    onSelect(fieldId);
    begun.current = false;
    setDrag({ fieldId, option, mode, start: toPoints(event), rect });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const point = toPoints(event);
    if (draft) {
      const { start } = draft;
      setDraft({ start, rect: { page: number, x: Math.min(start.x, point.x), y: Math.min(start.y, point.y), width: Math.abs(point.x - start.x), height: Math.abs(point.y - start.y) } });
      return;
    }
    if (!drag) return;
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    if (!begun.current) {
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      begun.current = true;
      onDragStart();
    }
    const { rect, mode } = drag;
    let next: FieldRect;
    if (mode === "move") next = { ...rect, x: rect.x + dx, y: rect.y + dy };
    else {
      // Move the dragged corner's two edges, then keep the box at least 4pt.
      let [left, top, right, bottom] = [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height];
      if (mode.includes("w")) left += dx;
      else right += dx;
      if (mode.includes("n")) top += dy;
      else bottom += dy;
      next = {
        page: rect.page,
        x: Math.min(left, right),
        y: Math.min(top, bottom),
        width: Math.max(Math.abs(right - left), 4),
        height: Math.max(Math.abs(bottom - top), 4),
      };
    }
    onRectChange(drag.fieldId, drag.option, next);
  }

  function end() {
    if (draft) onDraw(draft.rect);
    setDraft(null);
    setDrag(null);
  }

  const position = (rect: FieldRect): CSSProperties => ({
    left: `${(rect.x / pageSize.width) * 100}%`,
    top: `${(rect.y / pageSize.height) * 100}%`,
    width: `${(rect.width / pageSize.width) * 100}%`,
    height: `${(rect.height / pageSize.height) * 100}%`,
  });

  const boxes = fields.flatMap((field) =>
    fieldRects(field).map(({ option, rect }) => ({
      field,
      option,
      rect,
      label: field.kind === "choice" && option !== null ? `${field.label}: ${field.options[option].value}` : field.label,
    })),
  ).filter((box) => box.rect.page === number);

  return (
    <div
      ref={sheet}
      className={cn(
        "relative touch-none overflow-hidden rounded-[3px] bg-white shadow-[0_1px_2px_rgb(0_0_0/0.06),0_18px_40px_-24px_rgb(0_0_0/0.25)] ring-1 ring-black/5 select-none",
        tool === "select" ? "cursor-default" : "cursor-crosshair",
      )}
      onPointerDown={pressPage}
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
        const ink = fieldInk(field);
        return (
          <div
            key={`${field.id}:${option}`}
            data-field-id={field.id}
            role="button"
            tabIndex={-1}
            aria-label={label}
            aria-pressed={selected}
            className={cn("group absolute flex cursor-move", selected && "z-10")}
            style={{
              ...position(rect),
              background: tint(ink, selected ? 18 : 10),
              border: `${selected ? 1.5 : 1}px solid ${tint(ink, selected ? 100 : 70)}`,
              boxShadow: selected ? `${HALO}, 0 0 0 3px ${tint(ink, 30)}` : HALO,
            }}
            onPointerDown={(event) => pressBox(event, field.id, option, rect, "move")}
          >
            {field.kind === "text" && field.cells
              ? Array.from({ length: field.cells }, (_, index) => (
                  <span key={index} className="flex-1 not-last:border-r" style={{ borderColor: tint(ink, 40) }} />
                ))
              : null}
            <span
              className={cn(
                "pointer-events-none absolute bottom-full left-0 mb-1 max-w-64 truncate rounded-[3px] px-1.5 text-[10px] leading-4 font-medium text-white shadow-sm",
                !selected && "hidden group-hover:block",
              )}
              style={{ background: ink }}
            >
              {label}
            </span>
            {selected &&
              CORNERS.map(({ corner, className }) => (
                <span
                  key={corner}
                  aria-hidden
                  className={cn("absolute size-2 rounded-[2px] border bg-white", className)}
                  style={{ borderColor: ink }}
                  onPointerDown={(event) => pressBox(event, field.id, option, rect, corner)}
                />
              ))}
          </div>
        );
      })}
      {draft && drawInk && (
        <div
          aria-hidden
          className="pointer-events-none absolute"
          style={{
            ...position(draft.rect),
            background: tint(drawInk, 16),
            border: `1.5px dashed ${drawInk}`,
            boxShadow: `${HALO}, inset 0 0 0 1px rgb(255 255 255 / 0.7)`,
          }}
        >
          <span
            className="absolute top-full right-0 mt-1 rounded-[3px] px-1.5 text-[10px] leading-4 font-medium whitespace-nowrap text-white tabular-nums shadow-sm"
            style={{ background: drawInk }}
          >
            {Math.round(draft.rect.width)} × {Math.round(draft.rect.height)} pt
          </span>
        </div>
      )}
    </div>
  );
}
