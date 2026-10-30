import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "../_generated/server";
import { authComponent } from "../auth";
import { name } from "../model";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/**
 * The link to the Money app. Money starts a connection and Notes approves it
 * with a one-time code, as To-do does for Notes. Money can then write notes,
 * such as a month's review, into a folder of its own.
 */

const CODE_LIFETIME = 10 * 60_000;

async function linkFor(ctx: QueryCtx, ownerId: string) {
  return ctx.db.query("moneyLinks").withIndex("by_ownerId", q => q.eq("ownerId", ownerId)).unique();
}

/** Whether this account is connected to Money, for the connect page. */
export const connection = query({
  args: {},
  returns: v.union(v.null(), v.object({ connectedAt: v.number() })),
  handler: async (ctx) => {
    const user = await authComponent.safeGetAuthUser(ctx);
    const link = user ? await linkFor(ctx, user._id) : null;
    return link?.connectedAt ? { connectedAt: link.connectedAt } : null;
  },
});

export const ownerForToken = internalQuery({
  args: { tokenHash: v.string() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { tokenHash }) => {
    const link = await ctx.db.query("moneyLinks").withIndex("by_tokenHash", q => q.eq("tokenHash", tokenHash)).unique();
    return link?.connectedAt ? link.ownerId : null;
  },
});

export const moneyToken = internalQuery({
  args: { ownerId: v.string() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { ownerId }) => (await linkFor(ctx, ownerId))?.moneyToken ?? null,
});

/** Records an approved connection until Money redeems its code. */
export const storeConnect = internalMutation({
  args: { ownerId: v.string(), state: v.string(), codeHash: v.string() },
  returns: v.null(),
  handler: async (ctx, { ownerId, state, codeHash }) => {
    const link = await linkFor(ctx, ownerId);
    const fields = { ownerId, state, codeHash, codeExpiresAt: Date.now() + CODE_LIFETIME };
    // A new connection replaces the old one; its tokens stop working.
    if (link) await ctx.db.replace("moneyLinks", link._id, fields);
    else await ctx.db.insert("moneyLinks", fields);
    return null;
  },
});

/** Trades a one-time code for the connection's tokens. */
export const redeemCode = internalMutation({
  args: { codeHash: v.string(), state: v.string(), tokenHash: v.string(), moneyToken: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const link = await ctx.db.query("moneyLinks").withIndex("by_codeHash", q => q.eq("codeHash", args.codeHash)).unique();
    if (!link || link.state !== args.state || (link.codeExpiresAt ?? 0) < Date.now()) return false;
    await ctx.db.patch("moneyLinks", link._id, {
      codeHash: undefined, codeExpiresAt: undefined,
      tokenHash: args.tokenHash, moneyToken: args.moneyToken, connectedAt: Date.now(),
    });
    return true;
  },
});

export const forget = internalMutation({
  args: { ownerId: v.string() },
  returns: v.null(),
  handler: async (ctx, { ownerId }) => {
    const link = await linkFor(ctx, ownerId);
    if (link) await ctx.db.delete("moneyLinks", link._id);
    return null;
  },
});

const MAX_NOTE_BYTES = 300_000;

/**
 * A rich-text note from Money, in a top-level folder named for it (created the
 * first time). The HTML seeds the note's editor history like any existing
 * note, and replicas pull it like any other edit. Returns the note's ID.
 */
export const createNote = internalMutation({
  args: { ownerId: v.string(), title: v.string(), html: v.string(), folder: v.string() },
  returns: v.string(),
  handler: async (ctx, { ownerId, title, html, folder }) => {
    // Money sends only these tags; anything else is dropped as text.
    const clean = html.replace(/<(?!\/?(p|h2|h3|ul|ol|li|strong|em)>)[^>]*>/g, "");
    if (new TextEncoder().encode(clean).length > MAX_NOTE_BYTES) throw new Error("This note is too large");
    const folderName = name(folder);
    const folders = await ctx.db.query("folders")
      .withIndex("by_ownerId_and_parentId", q => q.eq("ownerId", ownerId).eq("parentId", null)).collect();
    let folderId: Id<"folders"> | undefined = folders.find(item => !item.deleting && item.name === folderName)?._id;
    const now = Date.now();
    if (!folderId) folderId = await ctx.db.insert("folders", { ownerId, parentId: null, name: folderName, updatedAt: now, deleting: false });
    const text = clean.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    const noteTitle = title.trim().slice(0, 200) || "From Money";
    const noteId = await ctx.db.insert("notes", {
      ownerId, folderId, title: noteTitle, excerpt: text.slice(0, 200), revision: 1, updatedAt: now, deleted: false,
    });
    await ctx.db.insert("noteContents", {
      ownerId, noteId, content: clean, initialContent: clean, searchText: `${noteTitle} ${text}`,
    });
    return noteId;
  },
});
