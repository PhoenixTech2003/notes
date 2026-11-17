import { ConvexError, v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { ownedNote, trail } from "../model";
import { appendChanges, project } from "../note/mutations";
import { PRIORITIES } from "../validators";
import { formFields } from "./agent_tools";
import { diagram } from "../../src/lib/templates/diagram";
import { findFolder, findNote, writeFolder, writeNote } from "./sync_model";
import { queueCalendarPush } from "./todo_calendar";
import { BRAINSTORMING, linkValidator, linkValues } from "./todo_link";

/**
 * What the MCP tools in `convex/mcp.ts` change, as the owner the agent's
 * connection verified. Writes go through the same sync writes as the apps,
 * so every device pulls them like an edit made on another device.
 */

const DEVICE = "agent";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const ORDER_KEY = "tasks:order";
const DONE = "Yes";
const ids = (list: string | undefined) => (list ?? "").split(" ").filter(Boolean);
const writeId = () => crypto.randomUUID();

async function liveFolder(ctx: MutationCtx, ownerId: string, id: string) {
  const folder = await findFolder(ctx, ownerId, id);
  if (!folder || folder.deleting) throw new ConvexError("Folder not found");
  await trail(ctx, ownerId, folder._id);
  return folder;
}
export async function liveNote(ctx: MutationCtx, ownerId: string, id: string) {
  const note = await findNote(ctx, ownerId, id);
  if (!note) throw new ConvexError("Note not found");
  return ownedNote(ctx, ownerId, note._id);
}

export const saveFolder = internalMutation({
  args: {
    ownerId: v.string(),
    /** Omitted to create a folder. */
    folderId: v.optional(v.string()),
    name: v.optional(v.string()),
    parentId: v.optional(v.union(v.string(), v.null())),
    deleted: v.optional(v.literal(true)),
  },
  returns: v.string(),
  handler: async (ctx, { ownerId, folderId, ...changes }) => {
    if (folderId) await liveFolder(ctx, ownerId, folderId);
    else if (changes.name === undefined) throw new ConvexError("Name the new folder");
    if (changes.parentId) await liveFolder(ctx, ownerId, changes.parentId);
    const folder = await writeFolder(ctx, ownerId, {
      id: folderId ?? crypto.randomUUID(), writeId: writeId(),
      ...(folderId ? {} : { parentId: null }), ...changes,
    }, DEVICE);
    // A deleted folder takes its brainstorming notes off To-do's calendar.
    if (folder.deleted) await queueCalendarPush(ctx, ownerId);
    return folder.remoteId;
  },
});

export const saveNote = internalMutation({
  args: {
    ownerId: v.string(),
    /** Omitted to create a note in `folderId`. */
    noteId: v.optional(v.string()),
    folderId: v.optional(v.string()),
    title: v.optional(v.string()),
    templateKey: v.optional(v.string()),
    deleted: v.optional(v.literal(true)),
  },
  returns: v.string(),
  handler: async (ctx, { ownerId, noteId, ...changes }) => {
    const existing = noteId ? await liveNote(ctx, ownerId, noteId) : null;
    if (!existing && !changes.folderId) throw new ConvexError("Choose a folder for the new note");
    if (changes.folderId) await liveFolder(ctx, ownerId, changes.folderId);
    if (existing && changes.templateKey !== undefined) throw new ConvexError("A note keeps the kind it was made as");
    const key = changes.templateKey;
    if (key && key !== BRAINSTORMING && key !== diagram.key && !(await formFields(ctx, ownerId, key)))
      throw new ConvexError("Unknown template; list_templates has the ones you can use");
    if (changes.title !== undefined) changes.title = changes.title.trim();
    const note = await writeNote(ctx, ownerId, { id: existing?._id ?? crypto.randomUUID(), writeId: writeId(), ...changes }, DEVICE);
    if (note.templateKey === BRAINSTORMING) await queueCalendarPush(ctx, ownerId);
    return note.remoteId;
  },
});

/** Merges `patch` into the note's template values; an empty value clears a key. */
export async function writeValues(ctx: MutationCtx, note: Doc<"notes">, patch: Record<string, string>) {
  await writeNote(ctx, note.ownerId, { id: note._id, writeId: writeId(), templateValues: patch }, DEVICE);
  if (note.templateKey === BRAINSTORMING) await queueCalendarPush(ctx, note.ownerId);
}

export const fillForm = internalMutation({
  args: { ownerId: v.string(), noteId: v.string(), answers: v.record(v.string(), v.string()) },
  returns: v.null(),
  handler: async (ctx, { ownerId, noteId, answers }) => {
    const note = await liveNote(ctx, ownerId, noteId);
    const fields = note.templateKey === BRAINSTORMING ? null : await formFields(ctx, ownerId, note.templateKey);
    if (!fields) throw new ConvexError("That note isn't a form");
    for (const [id, value] of Object.entries(answers)) {
      const field = fields.find(field => field.id === id);
      if (!field) throw new ConvexError(`The form has no field "${id}"; read_note lists its fields`);
      if (value === "") continue;
      if (field.kind === "check" && value !== DONE) throw new ConvexError(`Tick "${field.label}" with "Yes", or clear it with ""`);
      if (field.kind === "choice" && !field.options?.includes(value))
        throw new ConvexError(`"${field.label}" takes one of: ${field.options?.join(", ")}`);
      if (value.startsWith("data:")) throw new ConvexError("Answers are text; signatures are typed names");
    }
    await writeValues(ctx, note, answers);
    return null;
  },
});

const priority = v.union(...PRIORITIES.map(p => v.literal(p)));
/** Fields an agent can set on a task or subtask; "" clears one. */
const entryFields = {
  title: v.optional(v.string()),
  description: v.optional(v.string()),
  dueDate: v.optional(v.string()),
  dueTime: v.optional(v.string()),
  priority: v.optional(priority),
  completed: v.optional(v.boolean()),
};
type EntryFields = { title?: string; description?: string; dueDate?: string; dueTime?: string; priority?: string; completed?: boolean };

async function brainstorm(ctx: MutationCtx, ownerId: string, noteId: string) {
  const note = await liveNote(ctx, ownerId, noteId);
  if (note.templateKey !== BRAINSTORMING) throw new ConvexError("That note isn't a brainstorming note");
  return { note, values: note.templateValues ?? {} };
}
/** The task `entryId` is, or belongs to, in a brainstorming note's values. */
function findEntry(values: Record<string, string>, entryId: string) {
  const taskId = ids(values[ORDER_KEY]).find(id => id === entryId || ids(values[`${id}:subtasks`]).includes(entryId));
  if (!taskId || !(values[entryId] ?? "").trim()) throw new ConvexError("Task not found; read_note lists the note's tasks");
  return { taskId, isSubtask: taskId !== entryId };
}
const wallClock = (date: string, time: string) => Date.parse(`${date}T${time || "00:00"}Z`);

/** Values that write `fields` to the entry `id`, as the note page does. */
function entryValues(values: Record<string, string>, id: string, fields: EntryFields) {
  if (fields.title !== undefined && !fields.title.trim()) throw new ConvexError("A task needs a title; delete it instead");
  if (fields.dueDate && !DATE.test(fields.dueDate)) throw new ConvexError("Send `dueDate` as YYYY-MM-DD");
  if (fields.dueTime && !TIME.test(fields.dueTime)) throw new ConvexError("Send `dueTime` as HH:mm");
  const patch: Record<string, string> = {};
  if (fields.title !== undefined) patch[id] = fields.title.trim();
  for (const field of ["description", "priority"] as const)
    if (fields[field] !== undefined) patch[`${id}:${field}`] = fields[field]!;
  if (fields.completed !== undefined) patch[`${id}:completed`] = fields.completed ? DONE : "";
  if (fields.dueDate !== undefined || fields.dueTime !== undefined) {
    const dueDate = fields.dueDate ?? values[`${id}:dueDate`] ?? "";
    const dueTime = dueDate ? fields.dueTime ?? values[`${id}:dueTime`] ?? "" : "";
    patch[`${id}:dueDate`] = dueDate;
    patch[`${id}:dueTime`] = dueTime;
    // Reminders keep their distance from the due moment; without a day there is nothing to repeat from.
    const before = { date: values[`${id}:dueDate`] ?? "", time: values[`${id}:dueTime`] ?? "" };
    let reminders: unknown;
    try { reminders = JSON.parse(values[`${id}:reminders`] ?? "[]"); } catch { reminders = []; }
    if (Array.isArray(reminders) && reminders.length) {
      const shift = before.date && dueDate ? wallClock(dueDate, dueTime) - wallClock(before.date, before.time) : 0;
      patch[`${id}:reminders`] = dueDate ? JSON.stringify(reminders.map(at => Number(at) + shift)) : "";
    }
    if (!dueDate) patch[`${id}:recurrence`] = "";
  }
  return patch;
}

export const addTask = internalMutation({
  args: { ownerId: v.string(), noteId: v.string(), parentEntryId: v.optional(v.string()), ...entryFields, title: v.string() },
  returns: v.string(),
  handler: async (ctx, { ownerId, noteId, parentEntryId, ...fields }) => {
    const { note, values } = await brainstorm(ctx, ownerId, noteId);
    const id = `${parentEntryId ? "s" : "t"}${crypto.randomUUID().slice(0, 8)}`;
    let placement: Record<string, string>;
    if (parentEntryId) {
      const { taskId, isSubtask } = findEntry(values, parentEntryId);
      if (isSubtask) throw new ConvexError("Subtasks can't have subtasks of their own");
      if (values[`${taskId}:transfer`]) throw new ConvexError("That task is in To-do now; change it there");
      placement = { [`${taskId}:subtasks`]: [...ids(values[`${taskId}:subtasks`]), id].join(" ") };
    } else {
      placement = { [ORDER_KEY]: [...ids(values[ORDER_KEY]), id].join(" "), [`${id}:createdAt`]: String(Date.now()) };
    }
    await writeValues(ctx, note, { ...placement, ...entryValues(values, id, fields) });
    return id;
  },
});

export const updateTask = internalMutation({
  args: { ownerId: v.string(), noteId: v.string(), entryId: v.string(), ...entryFields },
  returns: v.null(),
  handler: async (ctx, { ownerId, noteId, entryId, ...fields }) => {
    const { note, values } = await brainstorm(ctx, ownerId, noteId);
    const { taskId } = findEntry(values, entryId);
    if (values[`${taskId}:transfer`]) throw new ConvexError("That task is in To-do now; change it there");
    await writeValues(ctx, note, entryValues(values, entryId, fields));
    return null;
  },
});

const ENTRY_FIELDS = ["description", "dueDate", "dueTime", "reminders", "recurrence", "priority", "completed", "subtasks", "transfer", "createdAt"];
const clearEntry = (id: string) => ({ [id]: "", ...Object.fromEntries(ENTRY_FIELDS.map(field => [`${id}:${field}`, ""])) });

export const removeTask = internalMutation({
  args: { ownerId: v.string(), noteId: v.string(), entryId: v.string() },
  returns: v.null(),
  handler: async (ctx, { ownerId, noteId, entryId }) => {
    const { note, values } = await brainstorm(ctx, ownerId, noteId);
    const { taskId, isSubtask } = findEntry(values, entryId);
    const without = (key: string) => ids(values[key]).filter(id => id !== entryId).join(" ");
    await writeValues(ctx, note, isSubtask
      ? { ...clearEntry(entryId), [`${taskId}:subtasks`]: without(`${taskId}:subtasks`) }
      : { ...Object.assign({}, ...ids(values[`${taskId}:subtasks`]).map(clearEntry)), ...clearEntry(entryId), [ORDER_KEY]: without(ORDER_KEY) });
    return null;
  },
});

export const setTodoList = internalMutation({
  args: { ownerId: v.string(), noteId: v.string(), link: linkValidator },
  returns: v.null(),
  handler: async (ctx, { ownerId, noteId, link }) => {
    const { note } = await brainstorm(ctx, ownerId, noteId);
    await writeValues(ctx, note, linkValues(link));
    return null;
  },
});

/**
 * Stores an agent's body edit, made on top of history up to `version`, and
 * publishes `html` when no device saved in between. Returns the latest
 * sequence, or null once `html` is published.
 */
export const appendBody = internalMutation({
  args: { ownerId: v.string(), noteId: v.id("notes"), changes: v.array(v.bytes()), version: v.number(), html: v.string() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, { ownerId, noteId, changes, version, html }) => {
    const note = await ownedNote(ctx, ownerId, noteId);
    const sequences = await appendChanges(ctx, note, changes);
    const latest = Math.max(note.contentVersion ?? 0, ...sequences);
    if ((note.contentVersion ?? 0) === version && await project(ctx, { ...note, contentVersion: latest }, latest, html)) return null;
    return latest;
  },
});
export const projectBody = internalMutation({
  args: { ownerId: v.string(), noteId: v.id("notes"), sequence: v.number(), html: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { ownerId, noteId, sequence, html }) => project(ctx, await ownedNote(ctx, ownerId, noteId), sequence, html),
});
