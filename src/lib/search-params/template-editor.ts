import { createSerializer, parseAsString } from "nuqs/server";

/**
 * Where the template editor was opened from: a folder, where filling in the
 * form creates a note, or the note being filled in, which it returns to.
 */
export const templateEditorParsers = {
  folder: parseAsString,
  note: parseAsString,
};

/** A link to the editor for an uploaded template. */
export const templateEditorHref = (templateId: string, from: { folder?: string; note?: string }) =>
  createSerializer(templateEditorParsers)(`/templates/${templateId}`, from);
