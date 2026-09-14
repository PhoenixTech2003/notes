import { v, ConvexError } from "convex/values";
import { internalMutation } from "../_generated/server";
import { owner, ownedNote } from "../model";
export const attachImage = internalMutation({
  args: { noteId: v.id("notes"), storageId: v.id("_storage") },
  returns: v.string(),
  handler: async (ctx, args) => {
    await ownedNote(ctx, await owner(ctx), args.noteId);
    const metadata = await ctx.db.system.get("_storage", args.storageId);
    if (!metadata || metadata.size > 5 * 1024 * 1024)
      throw new ConvexError(
        "Use a JPEG, PNG, WebP, GIF or AVIF image under 5 MB",
      );
    return ctx.db.insert("attachments", args);
  },
});
