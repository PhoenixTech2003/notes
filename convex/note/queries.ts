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
