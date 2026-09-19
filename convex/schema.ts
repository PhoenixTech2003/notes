import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { folderFields, noteFields } from "./validators";

export default defineSchema({
  folders: defineTable(folderFields)
    .index("by_ownerId_and_parentId", ["ownerId", "parentId"])
    .index("by_ownerId_and_updatedAt", ["ownerId", "updatedAt"])
    .index("by_ownerId_and_clientId", ["ownerId", "clientId"]),
  notes: defineTable(noteFields)
    .index("by_ownerId_and_folderId", ["ownerId", "folderId"])
    .index("by_ownerId_and_updatedAt", ["ownerId", "updatedAt"])
    .index("by_ownerId_and_clientId", ["ownerId", "clientId"]),
  noteContents: defineTable({
    noteId: v.id("notes"),
    ownerId: v.string(),
    content: v.string(),
    initialContent: v.optional(v.string()),
    searchText: v.string(),
  })
    .index("by_noteId", ["noteId"])
    .searchIndex("search_text", {
      searchField: "searchText",
      filterFields: ["ownerId"],
    }),
  syncReceipts: defineTable({ ownerId: v.string(), writeId: v.string() })
    .index("by_ownerId_and_writeId", ["ownerId", "writeId"]),
  noteChanges: defineTable({
    noteId: v.id("notes"), hash: v.string(), sequence: v.number(), data: v.bytes(),
  }).index("by_noteId_and_hash", ["noteId", "hash"])
    .index("by_noteId_and_sequence", ["noteId", "sequence"]),
  attachments: defineTable({
    noteId: v.id("notes"),
    storageId: v.id("_storage"),
  }).index("by_noteId", ["noteId"]),
});
