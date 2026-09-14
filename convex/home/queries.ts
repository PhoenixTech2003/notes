import { v } from "convex/values";
import { query } from "../_generated/server";
import { owner, trail, asFolder, asNote, itemView } from "../model";

export const recent = query({
  args: {},
  returns: v.array(itemView),
  handler: async (ctx) => {
    const ownerId = await owner(ctx);
    const [folders, notes] = await Promise.all([
      ctx.db
        .query("folders")
        .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
        .order("desc")
        .take(10),
      ctx.db
        .query("notes")
        .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
        .order("desc")
        .take(10),
    ]);
    const visible = await Promise.all([
      ...folders.map(async (f) => {
        try {
          await trail(ctx, ownerId, f._id);
          return { kind: "folder" as const, folder: asFolder(f) };
        } catch {
          return null;
        }
      }),
      ...notes.map(async (n) => {
        try {
          await trail(ctx, ownerId, n.folderId);
          return { kind: "note" as const, note: asNote(n) };
        } catch {
          return null;
        }
      }),
    ]);
    return visible
      .filter((x) => x !== null)
      .sort(
        (a, b) =>
          (b.kind === "folder" ? b.folder.createdAt : b.note.createdAt) -
          (a.kind === "folder" ? a.folder.createdAt : a.note.createdAt),
      )
      .slice(0, 10);
  },
});
