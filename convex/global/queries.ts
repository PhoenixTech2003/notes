import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { owner, trail, asFolder, asNote, folderView, noteView } from "../model";
import { api } from "../_generated/api";
import { v, type Infer } from "convex/values";
import { query } from "../_generated/server";
import { authComponent } from "../auth";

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

export const contents = query({
  args: {
    folderId: v.union(v.id("folders"), v.null()),
    foldersCursor: v.union(v.string(), v.null()),
    notesCursor: v.union(v.string(), v.null()),
  },
  returns: v.object({
    trail: v.array(folderView),
    folders: v.array(folderView),
    notes: v.array(noteView),
    foldersCursor: v.union(v.string(), v.null()),
    notesCursor: v.union(v.string(), v.null()),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{
    trail: Infer<typeof folderView>[];
    folders: Infer<typeof folderView>[];
    notes: Infer<typeof noteView>[];
    foldersCursor: string | null;
    notesCursor: string | null;
  }> => {
    const ownerId = await owner(ctx);
    const ancestors = await trail(ctx, ownerId, args.folderId);
    const folders = await ctx.db
      .query("folders")
      .withIndex("by_ownerId_and_parentId", (q) =>
        q.eq("ownerId", ownerId).eq("parentId", args.folderId),
      )
      .paginate({ numItems: 30, cursor: args.foldersCursor });
    const notes = args.folderId
      ? await ctx.runQuery(api.global.queries.noteBranch, {
          folderId: args.folderId,
          paginationOpts: { numItems: 30, cursor: args.notesCursor },
        })
      : null;
    return {
      trail: ancestors.map(asFolder),
      folders: folders.page.filter((f) => !f.deleting).map(asFolder),
      notes: notes?.page ?? [],
      foldersCursor: folders.isDone ? null : folders.continueCursor,
      notesCursor: !notes || notes.isDone ? null : notes.continueCursor,
    };
  },
});

export const branch = query({
  args: {
    parentId: v.union(v.id("folders"), v.null()),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(folderView),
  handler: async (ctx, args) => {
    const ownerId = await owner(ctx);
    await trail(ctx, ownerId, args.parentId);
    const result = await ctx.db
      .query("folders")
      .withIndex("by_ownerId_and_parentId", (q) =>
        q.eq("ownerId", ownerId).eq("parentId", args.parentId),
      )
      .paginate({
        ...args.paginationOpts,
        numItems: Math.min(args.paginationOpts.numItems, 30),
      });
    return {
      ...result,
      page: result.page.filter((f) => !f.deleting).map(asFolder),
    };
  },
});

export const noteBranch = query({
  args: { folderId: v.id("folders"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(noteView),
  handler: async (ctx, args) => {
    const ownerId = await owner(ctx);
    await trail(ctx, ownerId, args.folderId);
    const result = await ctx.db
      .query("notes")
      .withIndex("by_ownerId_and_folderId", (q) =>
        q.eq("ownerId", ownerId).eq("folderId", args.folderId),
      )
      .paginate({
        ...args.paginationOpts,
        numItems: Math.min(args.paginationOpts.numItems, 30),
      });
    return { ...result, page: result.page.map(asNote) };
  },
});
