import { v } from "convex/values";
export const folderFields = {
  ownerId: v.string(),
  clientId: v.optional(v.string()),
  lastWriteId: v.optional(v.string()),
  lastDeviceId: v.optional(v.string()),
  parentId: v.union(v.id("folders"), v.null()),
  name: v.string(),
  updatedAt: v.number(),
  deleting: v.boolean(),
};
export const noteFields = {
  ownerId: v.string(),
  clientId: v.optional(v.string()),
  lastWriteId: v.optional(v.string()),
  lastDeviceId: v.optional(v.string()),
  folderId: v.id("folders"),
  title: v.string(),
  excerpt: v.string(),
  updatedAt: v.number(),
  revision: v.number(),
  contentVersion: v.optional(v.number()),
  deleted: v.optional(v.boolean()),
};
