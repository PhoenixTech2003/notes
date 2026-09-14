import { v, ConvexError } from "convex/values";
import { mutation, internalMutation } from "../_generated/server";
import { internal } from "../_generated/api";
import { owner, trail, ownedNote, name } from "../model";
import type { Id } from "../_generated/dataModel";

export const moveFolder = mutation({
  args: { id: v.id("folders"), parentId: v.union(v.id("folders"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { id, parentId }) => {
    const ownerId = await owner(ctx);
    const source = await trail(ctx, ownerId, id);
    const destination = await trail(ctx, ownerId, parentId);
    if (destination.some((folder) => folder._id === id))
      throw new ConvexError(
        "A folder cannot be moved into itself or its descendants",
      );
    if (source[source.length - 1].parentId === parentId) return null;

    // Only a move deeper in the tree can exceed the existing nesting limit.
    if (destination.length + 1 > source.length) {
      const checkDepth = async (
        folderId: Id<"folders">,
        depth: number,
      ): Promise<void> => {
        if (depth > 32)
          throw new ConvexError("Folders can be nested up to 32 levels");
        for await (const child of ctx.db
          .query("folders")
          .withIndex("by_ownerId_and_parentId", (q) =>
            q.eq("ownerId", ownerId).eq("parentId", folderId),
          )) {
          if (!child.deleting) await checkDepth(child._id, depth + 1);
        }
      };
      await checkDepth(id, destination.length + 1);
    }
    await ctx.db.patch("folders", id, { parentId, updatedAt: Date.now() });
    return null;
  },
});

export const moveNote = mutation({
  args: { id: v.id("notes"), folderId: v.id("folders") },
  returns: v.null(),
  handler: async (ctx, { id, folderId }) => {
    const ownerId = await owner(ctx);
    const note = await ownedNote(ctx, ownerId, id);
    await trail(ctx, ownerId, folderId);
    if (note.folderId !== folderId)
      await ctx.db.patch("notes", id, { folderId, updatedAt: Date.now() });
    return null;
  },
});

export const createFolder = mutation({
  args: { name: v.string(), parentId: v.union(v.id("folders"), v.null()) },
  returns: v.id("folders"),
  handler: async (ctx, args) => {
    const ownerId = await owner(ctx);
    const ancestors = await trail(ctx, ownerId, args.parentId);
    if (ancestors.length >= 32)
      throw new ConvexError("Folders can be nested up to 32 levels");
    return ctx.db.insert("folders", {
      ownerId,
      parentId: args.parentId,
      name: name(args.name),
      updatedAt: Date.now(),
      deleting: false,
    });
  },
});
export const renameFolder = mutation({
  args: { id: v.id("folders"), name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await trail(ctx, await owner(ctx), args.id);
    await ctx.db.patch("folders", args.id, {
      name: name(args.name),
      updatedAt: Date.now(),
    });
    return null;
  },
});
export const createNote = mutation({
  args: { folderId: v.id("folders") },
  returns: v.id("notes"),
  handler: async (ctx, args) => {
    const ownerId = await owner(ctx);
    await trail(ctx, ownerId, args.folderId);
    const id = await ctx.db.insert("notes", {
      ownerId,
      folderId: args.folderId,
      title: "",
      excerpt: "",
      revision: 0,
      updatedAt: Date.now(),
    });
    await ctx.db.insert("noteContents", {
      ownerId,
      noteId: id,
      content: "",
      searchText: "Untitled",
    });
    return id;
  },
});
export const updateNote = mutation({
  args: {
    id: v.id("notes"),
    title: v.optional(v.string()),
    content: v.optional(v.string()),
    expectedRevision: v.optional(v.number()),
  },
  returns: v.number(),
  handler: async (ctx, args) => {
    const n = await ownedNote(ctx, await owner(ctx), args.id);
    if (
      args.expectedRevision !== undefined &&
      n.revision !== args.expectedRevision
    )
      throw new ConvexError(
        "This note changed elsewhere. Copy your edits before reloading.",
      );
    const title = args.title ?? n.title;
    if (title.length > 200)
      throw new ConvexError("Titles must be 200 characters or fewer");
    const body = await ctx.db
      .query("noteContents")
      .withIndex("by_noteId", (q) => q.eq("noteId", args.id))
      .unique();
    if (!body) throw new ConvexError("Note content not found");
    const content = args.content ?? body.content;
    if (new TextEncoder().encode(content).length > 350_000)
      throw new ConvexError(
        "This note is too large. Split it into smaller notes.",
      );
    if (/<img[^>]+src=["']data:/i.test(content))
      throw new ConvexError("Upload images instead of embedding image data");
    const text = content
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    await ctx.db.patch("noteContents", body._id, {
      content,
      searchText: `${title || "Untitled"} ${text}`,
    });
    await ctx.db.patch("notes", args.id, {
      title,
      excerpt: text.slice(0, 200),
      updatedAt: Date.now(),
      revision: n.revision + 1,
    });
    return n.revision + 1;
  },
});
export const deleteNote = mutation({
  args: { id: v.id("notes") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ownedNote(ctx, await owner(ctx), args.id);
    const body = await ctx.db
      .query("noteContents")
      .withIndex("by_noteId", (q) => q.eq("noteId", args.id))
      .unique();
    if (body) await ctx.db.delete("noteContents", body._id);
    await ctx.db.delete("notes", args.id);
    await ctx.scheduler.runAfter(
      0,
      internal.global.mutations.purgeAttachments,
      { noteId: args.id },
    );
    return null;
  },
});
export const deleteFolder = mutation({
  args: { id: v.id("folders") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await trail(ctx, await owner(ctx), args.id);
    await ctx.db.patch("folders", args.id, { deleting: true });
    await ctx.scheduler.runAfter(
      0,
      internal.global.mutations.purgeFolder,
      args,
    );
    return null;
  },
});
export const purgeFolder = internalMutation({
  args: { id: v.id("folders") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const folder = await ctx.db.get("folders", id);
    if (!folder) return null;
    const children = await ctx.db
      .query("folders")
      .withIndex("by_ownerId_and_parentId", (q) =>
        q.eq("ownerId", folder.ownerId).eq("parentId", id),
      )
      .take(20);
    // Detach only after hiding the child, then continue it in its own transaction.
    for (const child of children) {
      await ctx.db.patch("folders", child._id, {
        deleting: true,
        parentId: null,
      });
      await ctx.scheduler.runAfter(0, internal.global.mutations.purgeFolder, {
        id: child._id,
      });
    }
    const notes = await ctx.db
      .query("notes")
      .withIndex("by_ownerId_and_folderId", (q) =>
        q.eq("ownerId", folder.ownerId).eq("folderId", id),
      )
      .take(10);
    for (const note of notes) {
      const body = await ctx.db
        .query("noteContents")
        .withIndex("by_noteId", (q) => q.eq("noteId", note._id))
        .unique();
      if (body) await ctx.db.delete("noteContents", body._id);
      await ctx.db.delete("notes", note._id);
      await ctx.scheduler.runAfter(
        0,
        internal.global.mutations.purgeAttachments,
        { noteId: note._id },
      );
    }
    if (children.length || notes.length)
      await ctx.scheduler.runAfter(0, internal.global.mutations.purgeFolder, {
        id,
      });
    else await ctx.db.delete("folders", id);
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
    if (files.length === 30)
      await ctx.scheduler.runAfter(
        0,
        internal.global.mutations.purgeAttachments,
        { noteId },
      );
    return null;
  },
});
