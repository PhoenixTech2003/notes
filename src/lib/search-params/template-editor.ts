import { createSerializer, parseAsString } from "nuqs/server";

/** The note the template editor was opened from, which "Back to form" returns to. */
export const templateEditorParsers = {
  note: parseAsString,
};

/** A link to the editor for an uploaded template. */
export const templateEditorHref = (templateId: string, from: { note?: string } = {}) =>
  createSerializer(templateEditorParsers)(`/templates/${templateId}`, from);
