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
});
