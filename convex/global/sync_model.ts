import { ConvexError, v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { name } from "../model";
import { isDiagramKey, writeDiagram } from "./diagram_store";

// Public sync IDs are stable across offline creation and server acknowledgement.
// Convex document IDs remain internal foreign keys. Deleted rows are kept as
// tombstones so replicas learn about deletions and cannot resurrect them.
export const syncFolder = v.object({
  id: v.string(), remoteId: v.string(), name: v.string(),
  parentId: v.union(v.string(), v.null()), createdAt: v.number(),
  updatedAt: v.number(), deleted: v.boolean(), writeId: v.string(),
});
export const syncNote = v.object({
  id: v.string(), remoteId: v.string(), folderId: v.string(), title: v.string(),
  excerpt: v.string(), content: v.string(), searchText: v.string(), revision: v.number(),
  templateKey: v.union(v.string(), v.null()), templateValues: v.record(v.string(), v.string()),
  createdAt: v.number(), updatedAt: v.number(), deleted: v.boolean(), writeId: v.string(),
});
export const folderWrite = syncFolder.partial().extend({ id: v.string(), writeId: v.string() });
export const noteWrite = syncNote.omit("content", "revision", "excerpt").partial().extend({ id: v.string(), writeId: v.string() });

async function received(ctx: MutationCtx, ownerId: string, writeId: string) {
  const receipt = await ctx.db.query("syncReceipts")
    .withIndex("by_ownerId_and_writeId", q => q.eq("ownerId", ownerId).eq("writeId", writeId)).unique();
  if (receipt) return true;
  await ctx.db.insert("syncReceipts", { ownerId, writeId });
  return false;
}
type SyncFolder = Infer<typeof syncFolder>;
type SyncNote = Infer<typeof syncNote>;

const isClientId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export async function findFolder(ctx: QueryCtx, ownerId: string, id: string) {
  const nativeId = ctx.db.normalizeId("folders", id);
  const row = nativeId ? await ctx.db.get("folders", nativeId) : await ctx.db.query("folders")
    .withIndex("by_ownerId_and_clientId", q => q.eq("ownerId", ownerId).eq("clientId", id)).unique();
  return row?.ownerId === ownerId ? row : null;
}
export async function findNote(ctx: QueryCtx, ownerId: string, id: string) {
  const nativeId = ctx.db.normalizeId("notes", id);
  const row = nativeId ? await ctx.db.get("notes", nativeId) : await ctx.db.query("notes")
    .withIndex("by_ownerId_and_clientId", q => q.eq("ownerId", ownerId).eq("clientId", id)).unique();
  return row?.ownerId === ownerId ? row : null;
}
export async function folderRecord(ctx: QueryCtx, row: Doc<"folders">): Promise<SyncFolder> {
  const parent = row.parentId ? await ctx.db.get("folders", row.parentId) : null;
  return { id: row.clientId ?? row._id, remoteId: row._id, name: row.name,
    parentId: parent ? parent.clientId ?? parent._id : null, createdAt: row._creationTime,
    updatedAt: row.updatedAt, deleted: row.deleting, writeId: row.lastWriteId ?? "" };
}
export async function noteRecord(ctx: QueryCtx, row: Doc<"notes">): Promise<SyncNote> {
  const folder = await ctx.db.get("folders", row.folderId);
  const body = await ctx.db.query("noteContents").withIndex("by_noteId", q => q.eq("noteId", row._id)).unique();
  return { id: row.clientId ?? row._id, remoteId: row._id,
    folderId: folder?.clientId ?? row.folderId, title: row.title, excerpt: row.excerpt,
    content: body?.initialContent ?? body?.content ?? "", searchText: body?.searchText ?? "", revision: row.revision, createdAt: row._creationTime,
    templateKey: row.templateKey ?? null, templateValues: row.templateValues ?? {},
    updatedAt: row.updatedAt, deleted: row.deleted ?? false, writeId: row.lastWriteId ?? "" };
}

/**
 * A template write carries only the fields the device actually edited, so two
 * devices filling different fields of one form both keep their answers. An
 * empty value clears the field rather than storing a blank entry.
 */
export function mergeTemplateValues(stored: Record<string, string> | undefined, patch: Record<string, string> | undefined) {
  const merged = { ...stored };
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (value === "") delete merged[key];
    else merged[key] = value;
  }
  return merged;
}

/** Ancestors of `id` (inclusive), or null when any of them has been deleted. */
async function liveTrail(ctx: QueryCtx, id: Id<"folders"> | null) {
  const result: Doc<"folders">[] = [];
  while (id) {
    const folder = await ctx.db.get("folders", id);
    if (!folder || folder.deleting) return null;
    result.unshift(folder);
    id = folder.parentId;
  }
  return result;
}
async function checkSubtreeDepth(ctx: QueryCtx, ownerId: string, id: Id<"folders">, depth: number): Promise<void> {
  if (depth > 32) throw new ConvexError("Folders can be nested up to 32 levels");
  for await (const child of ctx.db.query("folders")
    .withIndex("by_ownerId_and_parentId", q => q.eq("ownerId", ownerId).eq("parentId", id))) {
    if (!child.deleting) await checkSubtreeDepth(ctx, ownerId, child._id, depth + 1);
  }
}

export async function writeFolder(ctx: MutationCtx, ownerId: string, patch: Infer<typeof folderWrite>, deviceId?: string) {
  let row = await findFolder(ctx, ownerId, patch.id);
  if (await received(ctx, ownerId, patch.writeId)) {
    if (!row) throw new ConvexError("Folder not found");
    return folderRecord(ctx, row);
  }
  if (!row && (patch.name === undefined || patch.parentId === undefined)) throw new ConvexError("Folder has not synced yet.");
  const record = { ...(row ? await folderRecord(ctx, row) : {}), ...patch } as SyncFolder;
  // Replayed writes and writes to deleted folders resolve to the stored state.
  if (row && (row.lastWriteId === record.writeId || row.deleting)) return folderRecord(ctx, row);
  const parent = record.parentId ? await findFolder(ctx, ownerId, record.parentId) : null;
  if (record.parentId && !parent) throw new ConvexError("Parent folder has not synced yet.");
  const destination = await liveTrail(ctx, parent?._id ?? null);
  // A folder written into a tree deleted elsewhere is deleted too.
  const deleted = record.deleted || !destination;
  const fields = { lastWriteId: record.writeId, lastDeviceId: deviceId, updatedAt: Date.now() };
  if (!row) {
    if (!isClientId(record.id)) throw new ConvexError("Folder not found");
    if (destination && destination.length >= 32) throw new ConvexError("Folders can be nested up to 32 levels");
    const id = await ctx.db.insert("folders", {
      ownerId, clientId: record.id, name: name(record.name), deleting: deleted,
      parentId: deleted ? null : parent?._id ?? null, ...fields,
    });
    row = (await ctx.db.get("folders", id))!;
  } else if (deleted) {
    await ctx.db.patch("folders", row._id, { deleting: true, ...fields });
    await ctx.scheduler.runAfter(0, internal.global.mutations.purgeFolder, { id: row._id, cursor: null });
  } else {
    const parentId = parent?._id ?? null;
    if (parentId !== row.parentId) {
      if (destination!.some(folder => folder._id === row!._id))
        throw new ConvexError("A folder cannot be moved into itself or its descendants");
      await checkSubtreeDepth(ctx, ownerId, row._id, destination!.length + 1);
    }
    await ctx.db.patch("folders", row._id, { name: name(record.name), parentId, ...fields });
  }
  return folderRecord(ctx, (await ctx.db.get("folders", row._id))!);
}

export async function writeNote(ctx: MutationCtx, ownerId: string, patch: Infer<typeof noteWrite>, deviceId?: string) {
  let row = await findNote(ctx, ownerId, patch.id);
  if (await received(ctx, ownerId, patch.writeId)) {
    if (!row) throw new ConvexError("Note not found");
    return noteRecord(ctx, row);
  }
  if (!row && patch.folderId === undefined) throw new ConvexError("Note has not synced yet.");
  const record = { ...(row ? await noteRecord(ctx, row) : { title: "", content: "", revision: 0 }), ...patch } as SyncNote;
  if (row && (row.lastWriteId === record.writeId || row.deleted)) return noteRecord(ctx, row);
  const folder = await findFolder(ctx, ownerId, record.folderId);
  if (!folder) throw new ConvexError("Parent folder has not synced yet.");
  const deleted = record.deleted || !(await liveTrail(ctx, folder._id));
  if (!row) {
    if (!isClientId(record.id)) throw new ConvexError("Note not found");
    const id = await ctx.db.insert("notes", {
      ownerId, clientId: record.id, folderId: folder._id, title: "", excerpt: "",
      revision: 0, updatedAt: Date.now(), deleted: false, lastDeviceId: deviceId,
      // Fixed when the note is created; a note never changes template later.
      templateKey: record.templateKey ?? undefined,
    });
    await ctx.db.insert("noteContents", { ownerId, noteId: id, content: "", searchText: "Untitled" });
    row = (await ctx.db.get("notes", id))!;
  }
  if (deleted) {
    await removeNote(ctx, row, record.writeId);
    return noteRecord(ctx, (await ctx.db.get("notes", row._id))!);
  }
  const body = await ctx.db.query("noteContents").withIndex("by_noteId", q => q.eq("noteId", row._id)).unique();
  if (!body) throw new ConvexError("Note content not found");
  const stored = row.templateValues ?? {};
  let valuesPatch = patch.templateValues;
  if (row.templateKey === "diagram" && valuesPatch) {
    // Diagram keys have their own rows. Writes from devices that still send
    // them here land there, and clear any copy left here from before.
    const keys = Object.keys(valuesPatch).filter(isDiagramKey);
    if (keys.length) {
      await writeDiagram(ctx, row, Object.fromEntries(keys.map(key => [key, valuesPatch![key]])));
      valuesPatch = { ...valuesPatch, ...Object.fromEntries(keys.map(key => [key, ""])) };
    }
  }
  const templateValues = mergeTemplateValues(stored, valuesPatch);
  const valuesChanged = Object.keys(templateValues).length !== Object.keys(stored).length
    || Object.entries(templateValues).some(([key, value]) => stored[key] !== value);
  const edited = record.title !== row.title || valuesChanged;
  if (edited) {
    if (record.title.length > 200) throw new ConvexError("Titles must be 200 characters or fewer");
    if (new TextEncoder().encode(record.content).length > 350_000)
      throw new ConvexError("This note is too large. Split it into smaller notes.");
    if (/<img[^>]+src=["']data:/i.test(record.content))
      throw new ConvexError("Upload images instead of embedding image data");
    // Room for a few signature images alongside the typed answers.
    if (new TextEncoder().encode(Object.entries(templateValues).flat().join("")).length > 600_000)
      throw new ConvexError(row.templateKey === "diagram"
        ? "This diagram is too large. Remove some elements or images."
        : "This form is too large. Use smaller signature images.");
  }
  // Template answers are the searchable body of a form; its editor body is empty.
  // Layout settings (`field:setting` keys) and images are not answers.
  const answers = Object.entries(templateValues)
    .filter(([key, value]) => !key.includes(":") && !value.startsWith("data:"))
    .map(([, value]) => value);
  const text = [
    body.content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
    answers.join(" · "),
  ].filter(Boolean).join(" · ");
  if (edited) await ctx.db.patch("noteContents", body._id, { searchText: `${record.title || "Untitled"} ${text}` });
  // Moves keep the edit revision so they never conflict with concurrent edits.
  await ctx.db.patch("notes", row._id, {
    folderId: folder._id, title: record.title, excerpt: text.slice(0, 200),
    ...(valuesChanged ? { templateValues } : {}),
    revision: edited ? row.revision + 1 : row.revision, lastWriteId: record.writeId,
    lastDeviceId: deviceId, updatedAt: Date.now(),
  });
  return noteRecord(ctx, (await ctx.db.get("notes", row._id))!);
}

/** Tombstones a note and removes its body and attachments. */
export async function removeNote(ctx: MutationCtx, row: Doc<"notes">, writeId = row.lastWriteId) {
  const body = await ctx.db.query("noteContents").withIndex("by_noteId", q => q.eq("noteId", row._id)).unique();
  if (body) await ctx.db.delete("noteContents", body._id);
  await ctx.db.patch("notes", row._id, { deleted: true, lastWriteId: writeId, updatedAt: Date.now() });
  await ctx.scheduler.runAfter(0, internal.global.mutations.purgeAttachments, { noteId: row._id });
}
