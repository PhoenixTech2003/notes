import { v } from "convex/values";
import { mutation, internalMutation } from "../_generated/server";
import { internal } from "../_generated/api";
import { name, owner, uploadedTemplateFields } from "../model";
import { checkUpload } from "./uploaded_templates";
import { syncFolder, syncNote, folderWrite, noteWrite, writeFolder, writeNote, removeNote } from "./sync_model";
import { queueCalendarPush } from "./todo_calendar";
import { BRAINSTORMING } from "./todo_link";

// Idempotent upserts used by the local-first replicas in `src/state`.
export const syncFolderWrite = mutation({
  args: { record: folderWrite, deviceId: v.optional(v.string()) },
  returns: syncFolder,
  handler: async (ctx, { record, deviceId }) => {
    const ownerId = await owner(ctx);
    const folder = await writeFolder(ctx, ownerId, record, deviceId);
    // A deleted folder takes its brainstorming notes off To-do's calendar.
    if (folder.deleted) await queueCalendarPush(ctx, ownerId);
    return folder;
  },
});
export const syncNoteWrite = mutation({
  args: { record: noteWrite, deviceId: v.optional(v.string()) },
  returns: syncNote,
  handler: async (ctx, { record, deviceId }) => {
    const ownerId = await owner(ctx);
    const note = await writeNote(ctx, ownerId, record, deviceId);
    if (note.templateKey === BRAINSTORMING) await queueCalendarPush(ctx, ownerId);
    return note;
  },
});

export const purgeFolder = internalMutation({
  args: { id: v.id("folders"), cursor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { id, cursor }) => {
    const folder = await ctx.db.get("folders", id);
    if (!folder) return null;
    const children = await ctx.db
      .query("folders")
      .withIndex("by_ownerId_and_parentId", (q) =>
        q.eq("ownerId", folder.ownerId).eq("parentId", id),
      )
      .take(20);
    // Detach each child so this query advances, then purge it in its own job.
    for (const child of children) {
      await ctx.db.patch("folders", child._id, {
        deleting: true,
        parentId: null,
        updatedAt: Date.now(),
      });
      if (!child.deleting)
        await ctx.scheduler.runAfter(0, internal.global.mutations.purgeFolder, {
          id: child._id,
          cursor: null,
        });
    }
    const notes = await ctx.db
      .query("notes")
      .withIndex("by_ownerId_and_folderId", (q) =>
        q.eq("ownerId", folder.ownerId).eq("folderId", id),
      )
      .paginate({ numItems: 10, cursor });
    for (const note of notes.page) if (!note.deleted) await removeNote(ctx, note);
    if (children.length === 20 || !notes.isDone)
      await ctx.scheduler.runAfter(0, internal.global.mutations.purgeFolder, {
        id,
        cursor: notes.continueCursor,
      });
    return null;
  },
});
export const purgeAttachments = internalMutation({
  args: { noteId: v.id("notes") },
  returns: v.null(),
  handler: async (ctx, { noteId }) => {
    const files = await ctx.db
      .query("attachments")
      .withIndex("by_noteId", (q) => q.eq("noteId", noteId))
      .take(30);
    for (const f of files) {
      await ctx.storage.delete(f.storageId);
      await ctx.db.delete("attachments", f._id);
    }
    const changes = await ctx.db.query("noteChanges").withIndex("by_noteId_and_sequence", q => q.eq("noteId", noteId)).take(30);
    for (const change of changes) await ctx.db.delete("noteChanges", change._id);
    const shapes = await ctx.db.query("diagramValues").withIndex("by_noteId_and_key", q => q.eq("noteId", noteId)).take(100);
    for (const shape of shapes) await ctx.db.delete("diagramValues", shape._id);
    if (files.length === 30 || changes.length === 30 || shapes.length === 100)
      await ctx.scheduler.runAfter(
        0,
        internal.global.mutations.purgeAttachments,
        { noteId },
      );
    return null;
  },
});

/** A one-time URL the browser posts an uploaded template's PDF or page image to. */
export const generateTemplateUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await owner(ctx);
    return ctx.storage.generateUploadUrl();
  },
});

/** Saves an uploaded PDF and its rendered pages as a template with no fields yet. */
export const createUploadedTemplate = mutation({
  args: {
    name: uploadedTemplateFields.name,
    pdfId: uploadedTemplateFields.pdfId,
    pageSize: uploadedTemplateFields.pageSize,
    pages: uploadedTemplateFields.pages,
  },
  returns: v.id("uploadedTemplates"),
  handler: async (ctx, args) => {
    const ownerId = await owner(ctx);
    await checkUpload(ctx, args.pdfId, args.pages, args.pageSize);
    return ctx.db.insert("uploadedTemplates", { ...args, ownerId, name: name(args.name), fields: [] });
  },
});
