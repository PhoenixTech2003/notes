import type { FunctionArgs } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import type { FieldRect } from "./types";

/** A field as the template editor holds and saves it. */
export type EditableField = FunctionArgs<typeof api.template_editor.mutations.saveUploadedTemplate>["fields"][number];
type PageSize = { width: number; height: number };

/**
 * What the toolbar draws. "boxes" is a text field with printed character
 * boxes. Ink colours are fixed rather than themed: pages are white paper in
 * both themes, so overlays must read on white.
 */
export const FIELD_KINDS = [
  { kind: "text", label: "Text", shortcut: "T", ink: "#2f55d4" },
  { kind: "boxes", label: "Boxes", shortcut: "B", ink: "#2f55d4" },
  { kind: "check", label: "Checkbox", shortcut: "C", ink: "#3f7a39" },
  { kind: "choice", label: "Choice", shortcut: "O", ink: "#3f7a39" },
  { kind: "signature", label: "Signature", shortcut: "S", ink: "#a2680f" },
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number]["kind"];
export type Tool = "select" | FieldKind;

export const fieldKind = (field: EditableField): FieldKind =>
  field.kind === "text" && field.cells !== undefined ? "boxes" : field.kind;
export const kindInfo = (kind: FieldKind) => FIELD_KINDS.find((option) => option.kind === kind)!;
export const fieldInk = (field: EditableField) => kindInfo(fieldKind(field)).ink;

/** Every box a field occupies: one, or one per option of a choice. */
export const fieldRects = (field: EditableField) =>
  field.kind === "choice" ? field.options.map((option, index) => ({ option: index, rect: option.rect })) : [{ option: null, rect: field.rect }];
export const fieldPage = (field: EditableField) => fieldRects(field)[0]?.rect.page ?? 1;

/** Boxes roughly 12 points wide, as printed forms usually have. */
export const boxesFor = (rect: FieldRect) => Math.min(Math.max(Math.round(rect.width / 12), 1), 200);

/** `field` turned into another single-box kind, keeping its id, label and place. */
export function withKind(field: EditableField, kind: FieldKind): EditableField {
  if (field.kind === "choice" || kind === "choice") return field;
  const { id, label, rect, color } = field;
  const fontSize = field.kind === "text" || field.kind === "signature" ? field.fontSize : undefined;
  if (kind === "boxes") return { kind: "text", id, label, rect, cells: boxesFor(rect), color, fontSize };
  if (kind === "text" || kind === "signature") return { kind, id, label, rect, color, fontSize };
  return { kind, id, label, rect, color };
}

const round = (value: number) => Math.round(value * 10) / 10;
const clampRect = (rect: FieldRect, page: PageSize): FieldRect => {
  const width = round(Math.min(Math.max(rect.width, 2), page.width));
  const height = round(Math.min(Math.max(rect.height, 2), page.height));
  return {
    page: rect.page,
    width,
    height,
    x: round(Math.min(Math.max(rect.x, 0), page.width - width)),
    y: round(Math.min(Math.max(rect.y, 0), page.height - height)),
  };
};

/** A click places a field of a typical size; a drag sets its size. */
export function sized(kind: FieldKind, rect: FieldRect, page: PageSize): FieldRect {
  if (rect.width >= 4 && rect.height >= 4) return clampRect(rect, page);
  const tick = kind === "check" || kind === "choice";
  const [width, height] = tick ? [10, 10] : kind === "signature" ? [150, 30] : kind === "boxes" ? [120, 14] : [150, 12];
  return clampRect({ page: rect.page, x: tick ? rect.x - width / 2 : rect.x, y: rect.y - height / 2, width, height }, page);
}

/** `field` with one of its boxes replaced, kept on the page. */
export function withRect(field: EditableField, option: number | null, rect: FieldRect, page: PageSize): EditableField {
  const next = clampRect(rect, page);
  if (field.kind !== "choice") return { ...field, rect: next };
  if (option === null) return field;
  return { ...field, options: field.options.map((other, index) => (index === option ? { ...other, rect: next } : other)) };
}

/** `field` moved by `dx`, `dy` points, every box together. */
export function nudged(field: EditableField, dx: number, dy: number, page: PageSize): EditableField {
  const move = (rect: FieldRect) => clampRect({ ...rect, x: rect.x + dx, y: rect.y + dy }, page);
  return field.kind === "choice"
    ? { ...field, options: field.options.map((option) => ({ ...option, rect: move(option.rect) })) }
    : { ...field, rect: move(field.rect) };
}

export const newFieldId = () => crypto.randomUUID().slice(0, 8);

/** A new field of `kind` at `rect`, labelled by its kind and count, e.g. "Text 3". */
export function createField(kind: FieldKind, rect: FieldRect, fields: readonly EditableField[]): EditableField {
  const id = newFieldId();
  const label = `${kindInfo(kind).label} ${fields.filter((field) => fieldKind(field) === kind).length + 1}`;
  if (kind === "choice") return { kind: "choice", id, label, options: [{ value: "Option 1", rect }] };
  if (kind === "boxes") return { kind: "text", id, label, rect, cells: boxesFor(rect) };
  return { kind, id, label, rect };
}

/** A copy of `field` just below it, with a new id. */
export const duplicated = (field: EditableField, page: PageSize): EditableField =>
  ({ ...nudged(field, 0, 16, page), id: newFieldId(), label: `${field.label} copy` });

/** Ink presets for answers: the default ballpoint blue, then black, red and green. */
export const INK_SWATCHES = [
  { value: "#15296f", label: "Ballpoint blue" },
  { value: "#1f2124", label: "Black" },
  { value: "#b3261e", label: "Red" },
  { value: "#2f6b2a", label: "Green" },
] as const;

/** A pasted copy of `field` on a template with `pages` pages, offset so it doesn't hide the original. */
export function pasted(field: EditableField, pages: number, page: PageSize, offset: number): EditableField {
  const onPage = (rect: FieldRect) => ({ ...rect, page: Math.min(rect.page, pages) });
  const moved = field.kind === "choice"
    ? { ...field, options: field.options.map((option) => ({ ...option, rect: onPage(option.rect) })) }
    : { ...field, rect: onPage(field.rect) };
  return { ...nudged(moved, offset, offset, page), id: newFieldId() };
}

/** Where boxes can line up: every edge and centre of `rects`, and the page's edges and centre. */
export function alignmentLines(rects: readonly FieldRect[], page: PageSize) {
  const x = [0, page.width / 2, page.width];
  const y = [0, page.height / 2, page.height];
  for (const rect of rects) {
    x.push(rect.x, rect.x + rect.width / 2, rect.x + rect.width);
    y.push(rect.y, rect.y + rect.height / 2, rect.y + rect.height);
  }
  return { x, y };
}

/** The shift within `threshold` that brings one of `anchors` onto one of `lines`, or 0. */
function closestShift(anchors: number[], lines: number[], threshold: number) {
  let best = 0;
  let distance = threshold;
  for (const anchor of anchors)
    for (const line of lines)
      if (Math.abs(line - anchor) <= distance) {
        distance = Math.abs(line - anchor);
        best = line - anchor;
      }
  return best;
}

/** Lines that any of `anchors` sits on, for drawing as guides. */
const touching = (anchors: number[], lines: number[]) =>
  [...new Set(lines.filter((line) => anchors.some((anchor) => Math.abs(line - anchor) < 0.25)))];

export type Guides = { x: number[]; y: number[] };

/**
 * `rect` snapped to the nearest alignment lines within `threshold` points.
 * `edges` says which sides are being dragged: all of them for a move, or the
 * dragged corner's two sides for a resize.
 */
export function snapRect(
  rect: FieldRect,
  lines: Guides,
  threshold: number,
  edges: { left: boolean; right: boolean; top: boolean; bottom: boolean },
): { rect: FieldRect; guides: Guides } {
  const move = edges.left && edges.right;
  let { x, y, width, height } = rect;
  const xs = move ? [x, x + width / 2, x + width] : edges.left ? [x] : [x + width];
  const ys = edges.top && edges.bottom ? [y, y + height / 2, y + height] : edges.top ? [y] : [y + height];
  const dx = closestShift(xs, lines.x, threshold);
  const dy = closestShift(ys, lines.y, threshold);
  if (move) x += dx;
  else if (edges.left) { x += dx; width -= dx; }
  else width += dx;
  if (edges.top && edges.bottom) y += dy;
  else if (edges.top) { y += dy; height -= dy; }
  else height += dy;
  const next = { ...rect, x, y, width: Math.max(width, 2), height: Math.max(height, 2) };
  return {
    rect: next,
    guides: {
      x: touching(move ? [next.x, next.x + next.width / 2, next.x + next.width] : [edges.left ? next.x : next.x + next.width], lines.x),
      y: touching(edges.top && edges.bottom ? [next.y, next.y + next.height / 2, next.y + next.height] : [edges.top ? next.y : next.y + next.height], lines.y),
    },
  };
}

/** A point snapped onto alignment lines within `threshold`, with the lines it sits on. */
export function snapPoint(point: { x: number; y: number }, lines: Guides, threshold: number) {
  const x = point.x + closestShift([point.x], lines.x, threshold);
  const y = point.y + closestShift([point.y], lines.y, threshold);
  return { point: { x, y }, guides: { x: touching([x], lines.x), y: touching([y], lines.y) } };
}
