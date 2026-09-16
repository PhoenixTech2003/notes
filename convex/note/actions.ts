import { v, ConvexError } from "convex/values";
import { action } from "../_generated/server";
import { internal } from "../_generated/api";
export const uploadImage = action({
  args: { noteId: v.id("notes"), bytes: v.bytes(), contentType: v.string() },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    if (
      args.bytes.byteLength > 5 * 1024 * 1024 ||
      ![
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/avif",
      ].includes(args.contentType)
    )
      throw new ConvexError(
        "Use a JPEG, PNG, WebP, GIF or AVIF image under 5 MB",
      );
    // attachImage checks ownership; a rejected upload removes the stored file.
    const storageId = await ctx.storage.store(
      new Blob([args.bytes], { type: args.contentType }),
    );
    try {
      return await ctx.runMutation(internal.note.mutations.attachImage, {
        noteId: args.noteId,
        storageId,
      });
    } catch (error) {
      await ctx.storage.delete(storageId);
      throw error;
    }
  },
});
