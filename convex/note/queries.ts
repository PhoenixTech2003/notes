import { v } from "convex/values";
import { query } from "../_generated/server";
import { owner, ownedNote } from "../model";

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

// Editor history has its own transport; metadata replicas never write it.
export const contentHead = query({
  args: { noteId: v.id("notes") },
  returns: v.number(),
  handler: async (ctx, { noteId }) => (await ownedNote(ctx, await owner(ctx), noteId)).contentVersion ?? 0,
});
export const contentChanges = query({
  args: { noteId: v.id("notes"), after: v.number() },
  returns: v.array(v.object({ hash: v.string(), sequence: v.number(), data: v.bytes() })),
  handler: async (ctx, { noteId, after }) => {
    await ownedNote(ctx, await owner(ctx), noteId);
    const rows = await ctx.db.query("noteChanges")
      .withIndex("by_noteId_and_sequence", q => q.eq("noteId", noteId).gt("sequence", after)).take(16);
    return rows.map(({ hash, sequence, data }) => ({ hash, sequence, data }));
  },
});
