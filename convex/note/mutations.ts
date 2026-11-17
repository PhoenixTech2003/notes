import { v, ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { mutation, internalMutation, type MutationCtx } from "../_generated/server";
import { owner, ownedNote } from "../model";
import { diagramEntry, MAX_BATCH, writeDiagram } from "../global/diagram_store";
import { diagram } from "../../src/lib/templates/diagram";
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

// Appends a batch of Automerge changes in order. Returns each change's sequence;
// retried changes are deduplicated by hash and return their existing sequence.
export const appendContentChanges = mutation({
  args: { noteId: v.id("notes"), changes: v.array(v.bytes()) },
  returns: v.array(v.number()),
  handler: async (ctx, { noteId, changes }) => appendChanges(ctx, await ownedNote(ctx, await owner(ctx), noteId), changes),
});
export async function appendChanges(ctx: MutationCtx, note: Doc<"notes">, changes: ArrayBuffer[]) {
  if (changes.length > 1000 || changes.reduce((total, data) => total + data.byteLength, 0) > 4_000_000)
    throw new ConvexError("Too many edits in one save. Try again.");
  const noteId = note._id;
  let version = note.contentVersion ?? 0;
  const sequences: number[] = [];
  for (const data of changes) {
    if (data.byteLength > 500_000) throw new ConvexError("This edit is too large. Insert smaller sections.");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    const hash = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
    const existing = await ctx.db.query("noteChanges")
      .withIndex("by_noteId_and_hash", q => q.eq("noteId", noteId).eq("hash", hash)).unique();
    if (existing) { sequences.push(existing.sequence); continue; }
    version += 1;
    await ctx.db.insert("noteChanges", { noteId, data, hash, sequence: version });
    sequences.push(version);
  }
  if (version !== (note.contentVersion ?? 0)) await ctx.db.patch("notes", noteId, { contentVersion: version });
  return sequences;
}

// Derived HTML is for previews/search only. It never replaces CRDT history.
export const projectContent = mutation({
  args: { noteId: v.id("notes"), sequence: v.number(), html: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { noteId, sequence, html }) => project(ctx, await ownedNote(ctx, await owner(ctx), noteId), sequence, html),
});
/** Publishes `html` as the note's body if it renders the latest change, `sequence`. */
export async function project(ctx: MutationCtx, note: Doc<"notes">, sequence: number, html: string) {
  if (sequence !== note.contentVersion) return false;
  if (new TextEncoder().encode(html).length > 350_000) throw new ConvexError("This note is too large. Split it into smaller notes.");
  const body = await ctx.db.query("noteContents").withIndex("by_noteId", q => q.eq("noteId", note._id)).unique();
  if (!body) throw new ConvexError("Note content not found");
  if (body.content === html) return true;
  const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  await ctx.db.patch("noteContents", body._id, { initialContent: body.initialContent ?? body.content, content: html, searchText: `${note.title} ${text}` });
  await ctx.db.patch("notes", note._id, { excerpt: text.slice(0, 200), updatedAt: Date.now() });
  return true;
}

/** Saves a batch of a diagram's keys; "" clears one. Returns when each was stored. */
export const writeDiagramValues = mutation({
  args: { noteId: v.id("notes"), values: v.array(diagramEntry) },
  returns: v.number(),
  handler: async (ctx, { noteId, values }) => {
    const note = await ownedNote(ctx, await owner(ctx), noteId);
    if (note.templateKey !== diagram.key) throw new ConvexError("That note isn't a diagram");
    if (values.length > MAX_BATCH) throw new ConvexError("Too many changes in one save. Try again.");
    await writeDiagram(ctx, note, Object.fromEntries(values.map(({ key, value }) => [key, value])));
    await ctx.db.patch("notes", noteId, { updatedAt: Date.now() });
    return Date.now();
  },
});
