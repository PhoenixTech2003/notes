import { v, ConvexError } from "convex/values";
import { query } from "../_generated/server";
import { owner, trail, asFolder, asNote, itemView } from "../model";
export const search = query({
  args: { text: v.string() },
  returns: v.array(itemView),
  handler: async (ctx, { text }) => {
    const ownerId = await owner(ctx);
    if (text.length > 200) throw new ConvexError("Search is too long");
    if (!text.trim()) return [];
    const [folders, bodies] = await Promise.all([
      ctx.db
        .query("folders")
        .withSearchIndex("search_name", (q) =>
          q.search("name", text).eq("ownerId", ownerId),
        )
        .take(20),
      ctx.db
        .query("noteContents")
        .withSearchIndex("search_text", (q) =>
          q.search("searchText", text).eq("ownerId", ownerId),
        )
        .take(20),
    ]);
    const results = await Promise.all([
      ...folders.map(async (f) => {
        try {
          await trail(ctx, ownerId, f._id);
          return { kind: "folder" as const, folder: asFolder(f) };
        } catch {
          return null;
        }
      }),
      ...bodies.map(async (b) => {
        const n = await ctx.db.get("notes", b.noteId);
        if (!n || n.ownerId !== ownerId) return null;
        try {
          await trail(ctx, ownerId, n.folderId);
          return { kind: "note" as const, note: asNote(n) };
        } catch {
          return null;
        }
      }),
    ]);
    return results.filter((x) => x !== null);
  },
});
