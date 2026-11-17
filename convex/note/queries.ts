import { v } from "convex/values";
import { query } from "../_generated/server";
import { owner, ownedNote } from "../model";
import { authComponent } from "../auth";
import { calendarTodoValidator } from "../validators";

/** To-do's open todos for the due-date calendar, live; null until the first snapshot arrives. */
export const todoCalendar = query({
  args: {},
  returns: v.union(v.null(), v.object({ todos: v.array(calendarTodoValidator), syncedAt: v.number() })),
  handler: async (ctx) => {
    const user = await authComponent.safeGetAuthUser(ctx);
    if (!user) return null;
    const snapshot = await ctx.db.query("todoCalendars").withIndex("by_ownerId", q => q.eq("ownerId", user._id)).unique();
    return snapshot ? { todos: snapshot.todos, syncedAt: snapshot.syncedAt } : null;
  },
});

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

/** The newest change to a diagram's rows; devices pull `global.queries.diagramChanges` when it moves. */
export const diagramHead = query({
  args: { noteId: v.id("notes") },
  returns: v.number(),
  handler: async (ctx, { noteId }) => {
    await ownedNote(ctx, await owner(ctx), noteId);
    const last = await ctx.db.query("diagramValues")
      .withIndex("by_noteId_and_updatedAt", q => q.eq("noteId", noteId)).order("desc").first();
    return last?.updatedAt ?? 0;
  },
});

// Editor history has its own transport; metadata replicas never write it.
export const contentHead = query({
  args: { noteId: v.id("notes") },
  returns: v.number(),
  handler: async (ctx, { noteId }) => (await ownedNote(ctx, await owner(ctx), noteId)).contentVersion ?? 0,
});
export const contentChanges = query({
  args: { noteId: v.id("notes"), after: v.number() },
  returns: v.array(v.object({ hash: v.string(), sequence: v.number(), data: v.bytes() })),
  handler: async (ctx, { noteId, after }) => {
    await ownedNote(ctx, await owner(ctx), noteId);
    // Page by bytes as well as rows: single changes can be up to 500 KB.
    const rows: { hash: string; sequence: number; data: ArrayBuffer }[] = [];
    let bytes = 0;
    for await (const { hash, sequence, data } of ctx.db.query("noteChanges")
      .withIndex("by_noteId_and_sequence", q => q.eq("noteId", noteId).gt("sequence", after))) {
      rows.push({ hash, sequence, data });
      bytes += data.byteLength;
      if (rows.length >= 256 || bytes >= 2_000_000) break;
    }
    return rows;
  },
});
