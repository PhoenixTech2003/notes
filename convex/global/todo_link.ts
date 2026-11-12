import { ConvexError, v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { env, internalMutation, internalQuery, type ActionCtx, type MutationCtx, type QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { mergeTemplateValues } from "./sync_model";
import { queueCalendarPush } from "./todo_calendar";

/**
 * The link between Notes and the To-do app. Brainstorming notes keep their
 * tasks as template values (see `src/lib/templates/brainstorming.ts`); these
 * helpers read and mark them on the server for the To-do app.
 */

export const BRAINSTORMING = "brainstorming";
const ORDER_KEY = "tasks:order";
const DONE = "Yes";
/** Which To-do list a note sends its tasks to. */
export const LINK_KEYS = { workspaceId: "todo:workspaceId", workspaceTitle: "todo:workspaceTitle", listId: "todo:listId", listTitle: "todo:listTitle" } as const;

export async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
/** A random secret; only call from actions, where randomness is real. */
export function secret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const ids = (list: string | undefined) => (list ?? "").split(" ").filter(Boolean);
function json(value: string | undefined): unknown {
  try { return value ? JSON.parse(value) : undefined; } catch { return undefined; }
}
const PRIORITIES = ["none", "low", "medium", "high"] as const;
const FREQS = ["daily", "weekly", "monthly", "yearly"] as const;

function entry(values: Record<string, string>, id: string) {
  const reminders = json(values[`${id}:reminders`]);
  return {
    entryId: id,
    title: values[id] ?? "",
    description: values[`${id}:description`] ?? "",
    dueDate: values[`${id}:dueDate`] ?? "",
    dueTime: values[`${id}:dueTime`] ?? "",
    reminders: Array.isArray(reminders) ? reminders.filter((at): at is number => typeof at === "number").slice(0, 10) : [],
  };
}
/** Only the fields the To-do app's rule has, so it accepts the rule as is. */
function recurrence(value: unknown) {
  if (!value || typeof value !== "object") return undefined;
  const rule = value as Record<string, unknown>;
  const freq = FREQS.find(f => f === rule.freq);
  if (!freq || typeof rule.interval !== "number") return undefined;
  return {
    freq, interval: rule.interval,
    ...(Array.isArray(rule.weekdays) ? { weekdays: rule.weekdays.filter((d): d is number => typeof d === "number") } : {}),
    ...(typeof rule.until === "string" ? { until: rule.until } : {}),
    ...(typeof rule.count === "number" ? { count: rule.count } : {}),
  };
}

/** A brainstorming note's tasks not yet in To-do, shaped as the To-do app takes them. */
export function openTasks(values: Record<string, string>) {
  return ids(values[ORDER_KEY])
    .filter(id => !values[`${id}:transfer`] && (values[id] ?? "").trim())
    .map(id => {
      const createdAt = Number(values[`${id}:createdAt`]);
      const rule = recurrence(json(values[`${id}:recurrence`]));
      return {
        ...entry(values, id),
        priority: PRIORITIES.find(p => p === values[`${id}:priority`]) ?? "none",
        ...(rule ? { recurrence: rule } : {}),
        ...(Number.isFinite(createdAt) && createdAt > 0 ? { createdAt } : {}),
        subtasks: ids(values[`${id}:subtasks`]).map(subId => ({
          ...entry(values, subId),
          completed: values[`${subId}:completed`] === DONE,
          priority: PRIORITIES.find(p => p === values[`${subId}:priority`]) ?? "none",
        })),
      };
    });
}
export type OpenTask = ReturnType<typeof openTasks>[number];

/** Every task in a brainstorming note, done or sent to To-do or not, for reading it. */
export function brainstormTasks(values: Record<string, string>) {
  const summary = (id: string) => ({
    entryId: id,
    title: values[id] ?? "",
    completed: values[`${id}:completed`] === DONE,
    sentToTodo: !!values[`${id}:transfer`],
  });
  return ids(values[ORDER_KEY])
    .filter(id => (values[id] ?? "").trim())
    .map(id => ({
      ...summary(id),
      description: values[`${id}:description`] ?? "",
      dueDate: values[`${id}:dueDate`] ?? "",
      dueTime: values[`${id}:dueTime`] ?? "",
      priority: PRIORITIES.find(p => p === values[`${id}:priority`]) ?? "none",
      subtasks: ids(values[`${id}:subtasks`]).map(summary),
    }));
}

export const linkValidator = v.object({ workspaceId: v.string(), workspaceTitle: v.string(), listId: v.string(), listTitle: v.string() });
export type TodoListLink = Infer<typeof linkValidator>;
export function readLink(values: Record<string, string>): TodoListLink | null {
  const link = Object.fromEntries(Object.entries(LINK_KEYS).map(([field, key]) => [field, values[key] ?? ""]));
  return link.listId && link.workspaceId ? (link as TodoListLink) : null;
}
export const linkValues = (link: TodoListLink) =>
  Object.fromEntries(Object.entries(LINK_KEYS).map(([field, key]) => [key, link[field as keyof TodoListLink]]));

/** Writes template values on the server; replicas pull the change like any edit. */
async function applyValues(ctx: MutationCtx, note: Doc<"notes">, patch: Record<string, string>) {
  await ctx.db.patch("notes", note._id, {
    templateValues: mergeTemplateValues(note.templateValues, patch),
    revision: note.revision + 1,
    updatedAt: Date.now(),
  });
  await queueCalendarPush(ctx, note.ownerId);
}
async function brainstormNote(ctx: MutationCtx, ownerId: string, noteId: string) {
  const id = ctx.db.normalizeId("notes", noteId);
  const note = id ? await ctx.db.get("notes", id) : null;
  return note && note.ownerId === ownerId && !note.deleted && note.templateKey === BRAINSTORMING ? note : null;
}

export const ownerForToken = internalQuery({
  args: { tokenHash: v.string() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { tokenHash }) => (await ctx.db.query("todoLinks")
    .withIndex("by_notesTokenHash", q => q.eq("notesTokenHash", tokenHash)).unique())?.ownerId ?? null,
});
export const todoToken = internalQuery({
  args: { ownerId: v.string() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { ownerId }) => (await ctx.db.query("todoLinks")
    .withIndex("by_ownerId", q => q.eq("ownerId", ownerId)).unique())?.todoToken ?? null,
});

/** The owner's brainstorming notes that are neither deleted nor in a folder being deleted. */
export async function brainstormNotes(ctx: QueryCtx, ownerId: string) {
  const notes = await ctx.db.query("notes")
    .withIndex("by_ownerId_and_templateKey", q => q.eq("ownerId", ownerId).eq("templateKey", BRAINSTORMING))
    .take(500);
  const live = [];
  for (const note of notes) {
    if (note.deleted) continue;
    const folder = await ctx.db.get("folders", note.folderId);
    if (folder && !folder.deleting) live.push(note);
  }
  return live;
}

/** Every brainstorming note's open tasks, for To-do's evening draft. */
export const noteTasksFor = internalQuery({
  args: { ownerId: v.string() },
  handler: async (ctx, { ownerId }) => {
    const result = [];
    for (const note of await brainstormNotes(ctx, ownerId)) {
      const values = note.templateValues ?? {};
      const tasks = openTasks(values);
      if (!tasks.length) continue;
      const link = readLink(values);
      result.push({ noteId: note._id, noteTitle: note.title, createdAt: note._creationTime, ...(link ? { link } : {}), tasks });
    }
    return result;
  },
});

/** Open brainstorming tasks due from one day to another, for To-do's calendar. */
export const noteCalendarFor = internalQuery({
  args: { ownerId: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, { ownerId, from, to }) => {
    const result = [];
    for (const note of await brainstormNotes(ctx, ownerId)) {
      const values = note.templateValues ?? {};
      for (const task of openTasks(values)) {
        const taskOpen = values[`${task.entryId}:completed`] !== DONE;
        if (taskOpen && task.dueDate >= from && task.dueDate <= to)
          result.push({ noteId: note._id, noteTitle: note.title, entryId: task.entryId, title: task.title, dueDate: task.dueDate, dueTime: task.dueTime, priority: task.priority });
        // Its open subtasks with a day of their own, under the task's title.
        for (const sub of task.subtasks)
          if (taskOpen && !sub.completed && sub.title.trim() && sub.dueDate >= from && sub.dueDate <= to)
            result.push({
              noteId: note._id, noteTitle: note.title, entryId: sub.entryId, title: sub.title, dueDate: sub.dueDate, dueTime: sub.dueTime,
              priority: sub.priority, parentEntryId: task.entryId, parentTitle: task.title,
            });
      }
    }
    // The soonest 500, so a snapshot stays well inside one document.
    return result.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 500);
  },
});

/**
 * Tasks not yet in To-do, done or not, for the page of the list their note
 * names; a note that names none sends them to To-do's inbox, with no list ID.
 */
export const noteListTasksFor = internalQuery({
  args: { ownerId: v.string() },
  handler: async (ctx, { ownerId }) => {
    const result = [];
    for (const note of await brainstormNotes(ctx, ownerId)) {
      const values = note.templateValues ?? {};
      const listId = readLink(values)?.listId ?? "";
      for (const task of openTasks(values))
        result.push({
          noteId: note._id, noteTitle: note.title, listId, entryId: task.entryId, title: task.title,
          dueDate: task.dueDate, dueTime: task.dueTime, priority: task.priority,
          completed: values[`${task.entryId}:completed`] === DONE, subtasks: task.subtasks.length,
        });
    }
    // So a snapshot stays well inside one document.
    return result.slice(0, 500);
  },
});

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const wallClock = (date: string, time: string) => Date.parse(`${date}T${time || "00:00"}Z`);

/** Moves a task still in its note to another day from To-do's calendar, or takes it off. */
export const rescheduleEntry = internalMutation({
  args: { ownerId: v.string(), noteId: v.string(), entryId: v.string(), dueDate: v.string(), dueTime: v.string() },
  returns: v.null(),
  handler: async (ctx, { ownerId, noteId, entryId, dueDate, dueTime }) => {
    if ((dueDate && !DATE.test(dueDate)) || (dueTime && !TIME.test(dueTime)))
      throw new ConvexError("Send the day as YYYY-MM-DD and the time as HH:mm");
    const note = await brainstormNote(ctx, ownerId, noteId);
    const values = note?.templateValues ?? {};
    // A task, or one of an open task's subtasks.
    const task = openTasks(values).flatMap(entry => [entry, ...entry.subtasks]).find(entry => entry.entryId === entryId);
    if (!note || !task) throw new ConvexError("That task is no longer open in Notes");
    // Reminders keep their distance from the due date; the day and time are wall-clock.
    const shift = task.dueDate && dueDate ? wallClock(dueDate, dueTime) - wallClock(task.dueDate, task.dueTime) : 0;
    await applyValues(ctx, note, {
      [`${entryId}:dueDate`]: dueDate,
      [`${entryId}:dueTime`]: dueDate ? dueTime : "",
      [`${entryId}:reminders`]: task.reminders.length ? JSON.stringify(task.reminders.map(at => at + shift)) : "",
      // Without a due date there is nothing to repeat from.
      ...(dueDate ? {} : { [`${entryId}:recurrence`]: "" }),
    });
    return null;
  },
});

/** The note's open tasks and list, for sending them from the note page. */
export const noteForTransfer = internalQuery({
  args: { ownerId: v.string(), noteId: v.string() },
  handler: async (ctx, { ownerId, noteId }) => {
    const id = ctx.db.normalizeId("notes", noteId);
    const byClient = id ? null : await ctx.db.query("notes")
      .withIndex("by_ownerId_and_clientId", q => q.eq("ownerId", ownerId).eq("clientId", noteId)).unique();
    const note = id ? await ctx.db.get("notes", id) : byClient;
    if (!note || note.ownerId !== ownerId || note.deleted || note.templateKey !== BRAINSTORMING)
      throw new ConvexError("Note not found");
    const values = note.templateValues ?? {};
    return { noteId: note._id, link: readLink(values), tasks: openTasks(values) };
  },
});

const transferredValidator = v.object({
  entryId: v.string(),
  todoId: v.string(),
  subtasks: v.array(v.object({ entryId: v.string(), subTaskId: v.string() })),
});
export type Transferred = Infer<typeof transferredValidator>;

/** Marks tasks as now living in To-do, and remembers the list they went to. */
export const markTransferred = internalMutation({
  args: { ownerId: v.string(), noteId: v.string(), items: v.array(transferredValidator), link: v.optional(linkValidator) },
  returns: v.null(),
  handler: async (ctx, { ownerId, noteId, items, link }) => {
    const note = await brainstormNote(ctx, ownerId, noteId);
    if (!note) return null;
    const patch: Record<string, string> = link ? linkValues(link) : {};
    for (const item of items) {
      patch[`${item.entryId}:transfer`] = item.todoId;
      for (const subtask of item.subtasks) patch[`${subtask.entryId}:transfer`] = subtask.subTaskId;
    }
    await applyValues(ctx, note, patch);
    return null;
  },
});

/** Mirrors a To-do completion onto the task or subtask it came from. */
export const markCompleted = internalMutation({
  args: { ownerId: v.string(), noteId: v.string(), entryId: v.string(), completed: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { ownerId, noteId, entryId, completed }) => {
    const note = await brainstormNote(ctx, ownerId, noteId);
    if (!note) return null;
    await applyValues(ctx, note, { [`${entryId}:completed`]: completed ? DONE : "" });
    return null;
  },
});

export const storeConnect = internalMutation({
  args: { ownerId: v.string(), state: v.string() },
  returns: v.null(),
  handler: async (ctx, { ownerId, state }) => {
    await ctx.db.insert("todoConnects", { ownerId, state, expiresAt: Date.now() + 15 * 60_000 });
    return null;
  },
});
/** True once per started connection, for its owner, before it expires. */
export const consumeConnect = internalMutation({
  args: { ownerId: v.string(), state: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { ownerId, state }) => {
    const pending = await ctx.db.query("todoConnects").withIndex("by_state", q => q.eq("state", state)).unique();
    if (!pending) return false;
    await ctx.db.delete("todoConnects", pending._id);
    return pending.ownerId === ownerId && pending.expiresAt > Date.now();
  },
});
export const saveLink = internalMutation({
  args: { ownerId: v.string(), todoToken: v.string(), notesTokenHash: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("todoLinks").withIndex("by_ownerId", q => q.eq("ownerId", args.ownerId)).unique();
    if (existing) await ctx.db.delete("todoLinks", existing._id);
    await ctx.db.insert("todoLinks", { ...args, connectedAt: Date.now() });
    // To-do's calendar starts out with what is already due here.
    await queueCalendarPush(ctx, args.ownerId);
    return null;
  },
});
export const forgetLink = internalMutation({
  args: { ownerId: v.string() },
  returns: v.null(),
  handler: async (ctx, { ownerId }) => {
    const existing = await ctx.db.query("todoLinks").withIndex("by_ownerId", q => q.eq("ownerId", ownerId)).unique();
    if (existing) await ctx.db.delete("todoLinks", existing._id);
    const calendar = await ctx.db.query("todoCalendars").withIndex("by_ownerId", q => q.eq("ownerId", ownerId)).unique();
    if (calendar) await ctx.db.delete("todoCalendars", calendar._id);
    return null;
  },
});

/** What calling To-do needs of an action, so MCP tool handlers can call it too. */
type RunCtx = Pick<ActionCtx, "runQuery" | "runMutation">;

/** Calls the To-do app as `ownerId`. */
export async function callTodo(ctx: RunCtx, ownerId: string, path: string, body: unknown): Promise<unknown> {
  const api = env.TODO_API_URL;
  const token = await ctx.runQuery(internal.global.todo_link.todoToken, { ownerId });
  if (!api) throw new ConvexError("Connecting to To-do is not set up yet");
  if (!token) throw new ConvexError("Connect To-do first");
  const response = await fetch(new URL(path, api), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 401) {
    await ctx.runMutation(internal.global.todo_link.forgetLink, { ownerId });
    throw new ConvexError("To-do disconnected this account. Connect it again.");
  }
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = result && typeof result === "object" && "error" in result && typeof result.error === "string" ? result.error : null;
    throw new ConvexError(message ?? "To-do could not be reached. Try again.");
  }
  return result;
}

/**
 * Sends a brainstorming note's open tasks, or just `entryId`, to its To-do
 * list (or to `link`, which the note then remembers), and marks them
 * transferred. Returns how many went.
 */
export async function sendTasks(
  ctx: RunCtx, ownerId: string,
  args: { noteId: string; timeZone: string; link?: TodoListLink; entryId?: string },
): Promise<number> {
  const note: { noteId: Id<"notes">; link: TodoListLink | null; tasks: OpenTask[] } =
    await ctx.runQuery(internal.global.todo_link.noteForTransfer, { ownerId, noteId: args.noteId });
  const link = args.link ?? note.link;
  if (!link) throw new ConvexError("Choose a To-do list for this note first");
  const tasks = args.entryId ? note.tasks.filter(task => task.entryId === args.entryId) : note.tasks;
  if (args.entryId && !tasks.length) throw new ConvexError("That task is not open in this note, or is already in To-do");
  if (!tasks.length) return 0;
  const body = await callTodo(ctx, ownerId, "/notes/transfer", {
    noteId: note.noteId, listId: link.listId, timeZone: args.timeZone, tasks,
  }) as { transferred: Transferred[] };
  await ctx.runMutation(internal.global.todo_link.markTransferred, {
    ownerId, noteId: note.noteId, items: body.transferred, ...(args.link ? { link: args.link } : {}),
  });
  return body.transferred.length;
}
