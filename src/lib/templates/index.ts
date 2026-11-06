import { brainstorming } from "./brainstorming";
import { omutSellingForm } from "./omut-selling-form";
import { rippleAfricaContract } from "./ripple-africa-contract";
import type { Template } from "./types";
import { uploadedTemplateId } from "./uploaded";

export type * from "./types";

export const templates: readonly Template[] = [omutSellingForm, rippleAfricaContract, brainstorming];

/** Templates that fill in a printed PDF form. */
export const pdfTemplates = templates.filter((template) => template.kind === "pdf");

export function getTemplate(key: string | null | undefined) {
  return templates.find((template) => template.key === key) ?? null;
}

/**
 * A note's template kind and name, for apps that only list template notes.
 * Uploaded templates are loaded separately, so they get a generic name.
 */
export function templateSummary(key: string | null | undefined): Pick<Template, "kind" | "name"> | null {
  const template = getTemplate(key);
  if (template) return { kind: template.kind, name: template.name };
  return uploadedTemplateId(key) ? { kind: "pdf", name: "Uploaded PDF" } : null;
}

/** Box fields can be widened to this many times their printed boxes. */
export const MAX_CELLS_FACTOR = 2;

/** Where a note stores a box field's box count; `:` keys are settings, not answers. */
export const cellsKey = (id: string) => `${id}:cells`;

/** A box field's box count: the printed count unless the note changed it. */
export function cellCount(printed: number, values: Record<string, string>, id: string) {
  const chosen = Number(values[cellsKey(id)]);
  return Number.isInteger(chosen) && chosen > printed ? Math.min(chosen, printed * MAX_CELLS_FACTOR) : printed;
}

/** The ink answers are written in unless a field sets its own: a dark blue, like a ballpoint. */
export const DEFAULT_INK = "#15296f";
/** Smallest and largest text size a field can set, in points. */
export const FONT_SIZE_RANGE = { min: 4, max: 36 } as const;

/** Signatures are typed text or a drawn/uploaded image stored as a data URL. */
export const isImageValue = (value: string) => value.startsWith("data:image/");
