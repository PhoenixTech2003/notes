import { v } from "convex/values";
import { mutation, internalMutation } from "../_generated/server";
import { internal } from "../_generated/api";
import { owner } from "../model";
import { syncFolder, syncNote, folderWrite, noteWrite, writeFolder, writeNote, removeNote } from "./sync_model";

// Idempotent upserts used by the local-first replicas in `src/state`.
export const syncFolderWrite = mutation({
  args: { record: folderWrite, deviceId: v.optional(v.string()) },
  returns: syncFolder,
  handler: async (ctx, { record, deviceId }) => writeFolder(ctx, await owner(ctx), record, deviceId),
});
export const syncNoteWrite = mutation({
  args: { record: noteWrite, deviceId: v.optional(v.string()) },
  returns: syncNote,
  handler: async (ctx, { record, deviceId }) => writeNote(ctx, await owner(ctx), record, deviceId),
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
    if (files.length === 30 || changes.length === 30)
      await ctx.scheduler.runAfter(
        0,
        internal.global.mutations.purgeAttachments,
        { noteId },
      );
    return null;
  },
});
