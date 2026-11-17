import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { calendarTodoValidator, folderFields, noteFields, uploadedTemplateFields } from "./validators";

export default defineSchema({
  folders: defineTable(folderFields)
    .index("by_ownerId_and_parentId", ["ownerId", "parentId"])
    .index("by_ownerId_and_updatedAt", ["ownerId", "updatedAt"])
    .index("by_ownerId_and_clientId", ["ownerId", "clientId"]),
  notes: defineTable(noteFields)
    .index("by_ownerId_and_folderId", ["ownerId", "folderId"])
    .index("by_ownerId_and_updatedAt", ["ownerId", "updatedAt"])
    .index("by_ownerId_and_clientId", ["ownerId", "clientId"])
    .index("by_ownerId_and_templateKey", ["ownerId", "templateKey"]),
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
  uploadedTemplates: defineTable(uploadedTemplateFields).index("by_ownerId", ["ownerId"]),
  // A diagram's elements, images and pending Mermaid code, one row per key so
  // a diagram has no entry limit. Deleted keys keep an empty value, so devices
  // pulling changes learn of the deletion.
  diagramValues: defineTable({
    ownerId: v.string(), noteId: v.id("notes"), key: v.string(), value: v.string(), updatedAt: v.number(),
  }).index("by_noteId_and_key", ["noteId", "key"])
    .index("by_noteId_and_updatedAt", ["noteId", "updatedAt"]),
  attachments: defineTable({
    noteId: v.id("notes"),
    storageId: v.id("_storage"),
  }).index("by_noteId", ["noteId"]),

  // A user's connection to the To-do app. Each side keeps the token it sends
  // and only a hash of the one it receives.
  todoLinks: defineTable({
    ownerId: v.string(),
    todoToken: v.string(),
    notesTokenHash: v.string(),
    connectedAt: v.number(),
    // The pending job that sends To-do a fresh calendar snapshot.
    calendarPushId: v.optional(v.id("_scheduled_functions")),
  })
    .index("by_ownerId", ["ownerId"])
    .index("by_notesTokenHash", ["notesTokenHash"]),
  // To-do's open todos for the due-date calendar, as To-do last sent them.
  // To-do replaces the whole snapshot (at most 500 todos) after each change.
  todoCalendars: defineTable({
    ownerId: v.string(),
    todos: v.array(calendarTodoValidator),
    syncedAt: v.number(),
  }).index("by_ownerId", ["ownerId"]),
  // A user's connection to the Money app, which Money starts and Notes
  // approves with a one-time code. Notes keeps the token it sends and only a
  // hash of the one it receives.
  moneyLinks: defineTable({
    ownerId: v.string(),
    state: v.string(),
    codeHash: v.optional(v.string()),
    codeExpiresAt: v.optional(v.number()),
    tokenHash: v.optional(v.string()),
    moneyToken: v.optional(v.string()),
    connectedAt: v.optional(v.number()),
  })
    .index("by_ownerId", ["ownerId"])
    .index("by_codeHash", ["codeHash"])
    .index("by_tokenHash", ["tokenHash"]),
  // A connection started here and waiting for the user to approve it in To-do.
  todoConnects: defineTable({
    ownerId: v.string(),
    state: v.string(),
    expiresAt: v.number(),
  }).index("by_state", ["state"]),
});
