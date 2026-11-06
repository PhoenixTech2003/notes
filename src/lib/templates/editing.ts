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
  const { id, label, rect } = field;
  if (kind === "boxes") return { kind: "text", id, label, rect, cells: boxesFor(rect) };
  return { kind, id, label, rect };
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
