import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { v } from "convex/values";
import { query } from "../_generated/server";
import { authComponent } from "../auth";
import { owner, ownedNote } from "../model";
import { templateFieldValidator } from "../validators";
import { syncFolder, syncNote, folderRecord, noteRecord } from "./sync_model";
import { diagramRow } from "./diagram_store";

export const getCurrentUser = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      id: v.string(),
      name: v.string(),
      email: v.string(),
      image: v.union(v.string(), v.null()),
    }),
  ),
  handler: async (ctx) => {
    const user = await authComponent.safeGetAuthUser(ctx);
    if (!user) return null;

    return {
      id: user._id,
      name: user.name,
      email: user.email,
      image: user.image ?? null,
    };
  },
});

// Replicas subscribe to this cheap cursor and pull changed rows when it moves.
export const syncHead = query({
  args: {},
  returns: v.union(v.number(), v.null()),
  handler: async (ctx) => {
    const user = await authComponent.safeGetAuthUser(ctx);
    if (!user) return null;
    const [folder, note] = await Promise.all([
      ctx.db.query("folders").withIndex("by_ownerId_and_updatedAt", (q) => q.eq("ownerId", user._id)).order("desc").first(),
      ctx.db.query("notes").withIndex("by_ownerId_and_updatedAt", (q) => q.eq("ownerId", user._id)).order("desc").first(),
    ]);
    return Math.max(folder?.updatedAt ?? 0, note?.updatedAt ?? 0);
  },
});

// Rows changed at or after `since`, including tombstones.
export const syncFolders = query({
  args: { since: v.number(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(syncFolder),
  handler: async (ctx, { since, paginationOpts }) => {
    const ownerId = await owner(ctx);
    const result = await ctx.db.query("folders")
      .withIndex("by_ownerId_and_updatedAt", (q) => q.eq("ownerId", ownerId).gte("updatedAt", since))
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 100) });
    return { ...result, page: await Promise.all(result.page.map((row) => folderRecord(ctx, row))) };
  },
});
export const syncNotes = query({
  args: { since: v.number(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(syncNote),
  handler: async (ctx, { since, paginationOpts }) => {
    const ownerId = await owner(ctx);
    const result = await ctx.db.query("notes")
      .withIndex("by_ownerId_and_updatedAt", (q) => q.eq("ownerId", ownerId).gte("updatedAt", since))
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 20) });
    return { ...result, page: await Promise.all(result.page.map((row) => noteRecord(ctx, row))) };
  },
});

/**
 * A diagram's rows changed at or after `since`, cleared keys included as "".
 * With `since: 0`, the whole diagram, for opening it on a new device or exporting it.
 */
export const diagramChanges = query({
  args: { noteId: v.id("notes"), since: v.number(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(diagramRow),
  handler: async (ctx, { noteId, since, paginationOpts }) => {
    await ownedNote(ctx, await owner(ctx), noteId);
    const result = await ctx.db.query("diagramValues")
      .withIndex("by_noteId_and_updatedAt", (q) => q.eq("noteId", noteId).gte("updatedAt", since))
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 200), maximumBytesRead: 4_000_000 });
    return { ...result, page: result.page.map(({ key, value, updatedAt }) => ({ key, value, updatedAt })) };
  },
});

/** The synced bodies of up to 20 rich-text notes, as HTML, for exporting a folder. Notes that are gone are left out. */
export const noteBodies = query({
  args: { ids: v.array(v.id("notes")) },
  returns: v.array(v.object({ id: v.id("notes"), html: v.string() })),
  handler: async (ctx, { ids }) => {
    const ownerId = await owner(ctx);
    const bodies = [];
    for (const id of ids.slice(0, 20)) {
      const note = await ownedNote(ctx, ownerId, id).catch(() => null);
      const body = note && await ctx.db.query("noteContents").withIndex("by_noteId", (q) => q.eq("noteId", id)).unique();
      if (body) bodies.push({ id, html: body.content });
    }
    return bodies;
  },
});

/** Whether this account is connected to the To-do app. */
export const todoConnection = query({
  args: {},
  returns: v.union(v.null(), v.object({ connectedAt: v.number() })),
  handler: async (ctx) => {
    const user = await authComponent.safeGetAuthUser(ctx);
    if (!user) return null;
    const link = await ctx.db.query("todoLinks").withIndex("by_ownerId", (q) => q.eq("ownerId", user._id)).unique();
    return link ? { connectedAt: link.connectedAt } : null;
  },
});

/** The user's uploaded PDF templates, with links to their PDF and page images. */
export const uploadedTemplates = query({
  args: {},
  returns: v.array(v.object({
    id: v.id("uploadedTemplates"),
    name: v.string(),
    description: v.string(),
    createdAt: v.number(),
    pdf: v.string(),
    pageSize: v.object({ width: v.number(), height: v.number() }),
    pages: v.array(v.object({ src: v.string(), width: v.number(), height: v.number() })),
    fields: v.array(templateFieldValidator),
  })),
  handler: async (ctx) => {
    const user = await authComponent.safeGetAuthUser(ctx);
    if (!user) return [];
    const rows = await ctx.db.query("uploadedTemplates")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", user._id)).order("desc").take(100);
    return Promise.all(rows.map(async (row) => ({
      id: row._id,
      name: row.name,
      description: row.description ?? "",
      createdAt: row._creationTime,
      pdf: (await ctx.storage.getUrl(row.pdfId)) ?? "",
      pageSize: row.pageSize,
      pages: await Promise.all(row.pages.map(async ({ storageId, width, height }) =>
        ({ src: (await ctx.storage.getUrl(storageId)) ?? "", width, height }))),
      fields: row.fields,
    })));
  },
});
