import { v, ConvexError } from "convex/values";
import { mutation, internalMutation } from "../_generated/server";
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

export const appendContentChange = mutation({
  args: { noteId: v.id("notes"), data: v.bytes() },
  returns: v.number(),
  handler: async (ctx, { noteId, data }) => {
    const note = await ownedNote(ctx, await owner(ctx), noteId);
    if (data.byteLength > 500_000) throw new ConvexError("This edit is too large. Insert smaller sections.");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    const hash = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
    const existing = await ctx.db.query("noteChanges")
      .withIndex("by_noteId_and_hash", q => q.eq("noteId", noteId).eq("hash", hash)).unique();
    if (existing) return existing.sequence;
    const sequence = (note.contentVersion ?? 0) + 1;
    await ctx.db.insert("noteChanges", { noteId, data, hash, sequence });
    await ctx.db.patch("notes", noteId, { contentVersion: sequence });
    return sequence;
  },
});

// Derived HTML is for previews/search only. It never replaces CRDT history.
export const projectContent = mutation({
  args: { noteId: v.id("notes"), sequence: v.number(), html: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { noteId, sequence, html }) => {
    const note = await ownedNote(ctx, await owner(ctx), noteId);
    if (sequence !== note.contentVersion) return false;
    if (new TextEncoder().encode(html).length > 350_000) throw new ConvexError("This note is too large. Split it into smaller notes.");
    const body = await ctx.db.query("noteContents").withIndex("by_noteId", q => q.eq("noteId", noteId)).unique();
    if (!body) throw new ConvexError("Note content not found");
    if (body.content === html) return true;
    const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    await ctx.db.patch("noteContents", body._id, { initialContent: body.initialContent ?? body.content, content: html, searchText: `${note.title} ${text}` });
    await ctx.db.patch("notes", noteId, { excerpt: text.slice(0, 200), updatedAt: Date.now() });
    return true;
  },
});
