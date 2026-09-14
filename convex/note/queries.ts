import { v } from "convex/values";
import { query } from "../_generated/server";
import {
  owner,
  ownedNote,
  trail,
  asFolder,
  asNote,
  folderView,
  noteView,
} from "../model";
export const get = query({
  args: { id: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      note: noteView,
      content: v.string(),
      trail: v.array(folderView),
    }),
  ),
  handler: async (ctx, { id }) => {
    const ownerId = await owner(ctx);
    const noteId = ctx.db.normalizeId("notes", id);
    const note = noteId ? await ctx.db.get("notes", noteId) : null;
    if (!note || note.ownerId !== ownerId) return null;
    let ancestors;
    try {
      ancestors = await trail(ctx, ownerId, note.folderId);
    } catch {
      return null;
    }
    const body = await ctx.db
      .query("noteContents")
      .withIndex("by_noteId", (q) => q.eq("noteId", note._id))
      .unique();
    return {
      note: asNote(note),
      content: body?.content ?? "",
      trail: ancestors.map(asFolder),
    };
  },
});

export const image = query({
  args: { id: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { id }) => {
    const ownerId = await owner(ctx);
    const attachmentId = ctx.db.normalizeId("attachments", id);
    const attachment = attachmentId
      ? await ctx.db.get("attachments", attachmentId)
      : null;
    if (!attachment) return null;
    await ownedNote(ctx, ownerId, attachment.noteId);
    return ctx.storage.getUrl(attachment.storageId);
  },
});
