import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { authComponent } from "./auth";

export * from "./validators";
export const asFolder = (f: Doc<"folders">) => ({
  id: f._id,
  parentId: f.parentId,
  name: f.name,
  createdAt: f._creationTime,
  updatedAt: f.updatedAt,
});
export const asNote = (n: Doc<"notes">) => ({
  id: n._id,
  folderId: n.folderId,
  title: n.title,
  excerpt: n.excerpt,
  createdAt: n._creationTime,
  updatedAt: n.updatedAt,
  revision: n.revision,
});
export async function owner(ctx: QueryCtx) {
  return (await authComponent.getAuthUser(ctx))._id;
}
export async function trail(
  ctx: QueryCtx,
  ownerId: string,
  id: Id<"folders"> | null,
) {
  const result: Doc<"folders">[] = [];
  while (id) {
    const folder = await ctx.db.get("folders", id);
    if (!folder || folder.ownerId !== ownerId || folder.deleting)
      throw new ConvexError("Folder not found");
    result.unshift(folder);
    id = folder.parentId;
    if (result.length > 32)
      throw new ConvexError("Folder nesting limit exceeded");
  }
  return result;
}
export async function ownedNote(
  ctx: QueryCtx,
  ownerId: string,
  id: Id<"notes">,
) {
  const note = await ctx.db.get("notes", id);
  if (!note || note.ownerId !== ownerId)
    throw new ConvexError("Note not found");
  await trail(ctx, ownerId, note.folderId);
  return note;
}
export function name(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 200)
    throw new ConvexError("Use a name between 1 and 200 characters");
  return trimmed;
}
