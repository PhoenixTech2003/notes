import { v } from "convex/values";
export const folderFields = {
  ownerId: v.string(),
  clientId: v.optional(v.string()),
  lastWriteId: v.optional(v.string()),
  lastDeviceId: v.optional(v.string()),
  parentId: v.union(v.id("folders"), v.null()),
  name: v.string(),
  updatedAt: v.number(),
  deleting: v.boolean(),
};
export const noteFields = {
  ownerId: v.string(),
  clientId: v.optional(v.string()),
  lastWriteId: v.optional(v.string()),
  lastDeviceId: v.optional(v.string()),
  folderId: v.id("folders"),
  title: v.string(),
  excerpt: v.string(),
  updatedAt: v.number(),
  revision: v.number(),
  contentVersion: v.optional(v.number()),
  deleted: v.optional(v.boolean()),
  // Notes created from a template keep their key and their captured field
  // values here; the Automerge body stays empty for them.
  templateKey: v.optional(v.string()),
  templateValues: v.optional(v.record(v.string(), v.string())),
};

/** An open To-do todo with a due date, as the due-date calendar shows it. */
export const PRIORITIES = ["none", "low", "medium", "high"] as const;
export const calendarTodoValidator = v.object({
  id: v.string(), title: v.string(), dueDate: v.string(), dueTime: v.string(),
  priority: v.union(...PRIORITIES.map(p => v.literal(p))), workspaceTitle: v.string(), listTitle: v.string(), recurring: v.boolean(),
  /** Set on a subtask: the todo it belongs to. */
  parentId: v.optional(v.string()), parentTitle: v.optional(v.string()),
});

/** A field's spot on a page, in PDF points from the page's top-left (see `src/lib/templates/types.ts`). */
const fieldRect = v.object({ page: v.number(), x: v.number(), y: v.number(), width: v.number(), height: v.number() });
// How an answer is written: ink as #rrggbb and size in points; unset uses the form's defaults.
const ink = { color: v.optional(v.string()) };
const lettering = { ...ink, fontSize: v.optional(v.number()) };
export const templateFieldValidator = v.union(
  v.object({
    kind: v.literal("text"), id: v.string(), label: v.string(), rect: fieldRect,
    cells: v.optional(v.number()), anyCase: v.optional(v.boolean()), ...lettering,
  }),
  v.object({ kind: v.literal("signature"), id: v.string(), label: v.string(), rect: fieldRect, ...lettering }),
  v.object({ kind: v.literal("check"), id: v.string(), label: v.string(), rect: fieldRect, ...ink }),
  v.object({
    kind: v.literal("choice"), id: v.string(), label: v.string(),
    options: v.array(v.object({ value: v.string(), rect: fieldRect })), ...ink,
  }),
);
/** A PDF form a user uploaded; notes use it with the key `upload:<id>`. */
export const uploadedTemplateFields = {
  ownerId: v.string(),
  name: v.string(),
  /** Shown with the template where templates are listed. */
  description: v.optional(v.string()),
  pdfId: v.id("_storage"),
  /** Page size in PDF points; every page has this size. */
  pageSize: v.object({ width: v.number(), height: v.number() }),
  /** Rendered page images, in page order. */
  pages: v.array(v.object({ storageId: v.id("_storage"), width: v.number(), height: v.number() })),
  fields: v.array(templateFieldValidator),
};
