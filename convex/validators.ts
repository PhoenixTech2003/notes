import { v } from "convex/values";
export const folderFields = {
  ownerId: v.string(),
  parentId: v.union(v.id("folders"), v.null()),
  name: v.string(),
  updatedAt: v.number(),
  deleting: v.boolean(),
};
export const noteFields = {
  ownerId: v.string(),
  folderId: v.id("folders"),
  title: v.string(),
  excerpt: v.string(),
  updatedAt: v.number(),
  revision: v.number(),
};
export const folderView = v.object({
  id: v.id("folders"),
  parentId: v.union(v.id("folders"), v.null()),
  name: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
});
export const noteView = v.object({
  id: v.id("notes"),
  folderId: v.id("folders"),
  title: v.string(),
  excerpt: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
  revision: v.number(),
});
export const itemView = v.union(
  v.object({ kind: v.literal("folder"), folder: folderView }),
  v.object({ kind: v.literal("note"), note: noteView }),
);
