import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internalQuery, type QueryCtx } from "../_generated/server";
import { ownedNote, trail } from "../model";
import { calendarTodoValidator, PRIORITIES } from "../validators";
import { BRAINSTORMING, brainstormNotes, brainstormTasks, readLink } from "./todo_link";

/**
 * What the MCP tools in `convex/mcp.ts` read, as the owner the agent's
 * connection verified. Results are shaped for a model: no internal fields.
 */

const kindValidator = v.union(v.literal("note"), v.literal("brainstorming"), v.literal("form"));
type Kind = "note" | "brainstorming" | "form";
const kind = (note: Doc<"notes">): Kind =>
  !note.templateKey ? "note" : note.templateKey === BRAINSTORMING ? "brainstorming" : "form";
const iso = (time: number) => new Date(time).toISOString();

export const noteSummaryValidator = v.object({
  id: v.string(), title: v.string(), kind: kindValidator, folder: v.string(), excerpt: v.string(), updatedAt: v.string(),
});
const priorityValidator = v.union(...PRIORITIES.map(p => v.literal(p)));
const subtaskValidator = v.object({ entryId: v.string(), title: v.string(), completed: v.boolean(), sentToTodo: v.boolean() });
const taskValidator = subtaskValidator.extend({
  description: v.string(), dueDate: v.string(), dueTime: v.string(), priority: priorityValidator, subtasks: v.array(subtaskValidator),
});

/** The folder's path, like "Notes / Work", or null when it is gone or being deleted. */
async function folderPath(ctx: QueryCtx, ownerId: string, folderId: Id<"folders">) {
  try {
    return (await trail(ctx, ownerId, folderId)).map(folder => folder.name).join(" / ");
  } catch {
    return null;
  }
}
async function summary(ctx: QueryCtx, note: Doc<"notes">) {
  if (note.deleted) return null;
  const folder = await folderPath(ctx, note.ownerId, note.folderId);
  return folder === null ? null : {
    id: note._id as string, title: note.title, kind: kind(note), folder, excerpt: note.excerpt, updatedAt: iso(note.updatedAt),
  };
}

export const listFolders = internalQuery({
  args: { ownerId: v.string() },
  returns: v.array(v.object({ id: v.string(), path: v.string() })),
  handler: async (ctx, { ownerId }) => {
    const folders = await ctx.db.query("folders")
      .withIndex("by_ownerId_and_updatedAt", q => q.eq("ownerId", ownerId)).take(500);
    const byId = new Map(folders.map(folder => [folder._id, folder]));
    const path = (folder: Doc<"folders">): string | null => {
      if (folder.deleting) return null;
      if (!folder.parentId) return folder.name;
      const parent = byId.get(folder.parentId);
      const above = parent ? path(parent) : null;
      return above === null ? null : `${above} / ${folder.name}`;
    };
    return folders
      .flatMap(folder => { const p = path(folder); return p === null ? [] : [{ id: folder._id as string, path: p }]; })
      .sort((a, b) => a.path.localeCompare(b.path));
  },
});

export const listNotes = internalQuery({
  args: { ownerId: v.string(), folderId: v.optional(v.string()), kind: v.optional(kindValidator), limit: v.number() },
  returns: v.array(noteSummaryValidator),
  handler: async (ctx, { ownerId, folderId, kind: wanted, limit }) => {
    const folder = folderId === undefined ? undefined : ctx.db.normalizeId("folders", folderId);
    if (folder === null || (folder && (await folderPath(ctx, ownerId, folder)) === null)) return [];
    const notes = folder
      ? ctx.db.query("notes").withIndex("by_ownerId_and_folderId", q => q.eq("ownerId", ownerId).eq("folderId", folder))
      : wanted === "brainstorming"
        ? ctx.db.query("notes").withIndex("by_ownerId_and_templateKey", q => q.eq("ownerId", ownerId).eq("templateKey", BRAINSTORMING))
        : ctx.db.query("notes").withIndex("by_ownerId_and_updatedAt", q => q.eq("ownerId", ownerId)).order("desc");
    // Only the updatedAt index comes newest first; the others are read whole, then sorted.
    const newestFirst = !folder && wanted !== "brainstorming";
    const result = [];
    let scanned = 0;
    for await (const note of notes) {
      if (++scanned > 300 || (newestFirst && result.length >= limit)) break;
      if (wanted && kind(note) !== wanted) continue;
      const item = await summary(ctx, note);
      if (item) result.push(item);
    }
    return result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
  },
});

export const readNote = internalQuery({
  args: { ownerId: v.string(), noteId: v.string() },
  returns: v.union(v.null(), noteSummaryValidator.omit("excerpt").extend({
    html: v.optional(v.string()),
    answers: v.optional(v.record(v.string(), v.string())),
    todoList: v.optional(v.string()),
    tasks: v.optional(v.array(taskValidator)),
  })),
  handler: async (ctx, { ownerId, noteId }) => {
    const id = ctx.db.normalizeId("notes", noteId);
    const note = id ? await ownedNote(ctx, ownerId, id).catch(() => null) : null;
    const item = note && await summary(ctx, note);
    if (!note || !item) return null;
    const head = { id: item.id, title: item.title, kind: item.kind, folder: item.folder, updatedAt: item.updatedAt };
    const values = note.templateValues ?? {};
    if (head.kind === "brainstorming") {
      const link = readLink(values);
      return { ...head, ...(link ? { todoList: `${link.workspaceTitle} / ${link.listTitle}` } : {}), tasks: brainstormTasks(values) };
    }
    if (head.kind === "form")
      // Typed answers only, as search has them: no layout settings or signature images.
      return { ...head, answers: Object.fromEntries(Object.entries(values).filter(([key, value]) => !key.includes(":") && !value.startsWith("data:"))) };
    const body = await ctx.db.query("noteContents").withIndex("by_noteId", q => q.eq("noteId", note._id)).unique();
    return { ...head, html: body?.content ?? "" };
  },
});

/** The text around the first query word found, for a search result. */
function snippet(text: string, words: string[]) {
  const lower = text.toLowerCase();
  const found = words.map(word => lower.indexOf(word)).filter(i => i >= 0);
  const at = found.length ? Math.min(...found) : 0;
  return (at > 60 ? "…" : "") + text.slice(Math.max(0, at - 60), at + 140).trim();
}

export const searchNotes = internalQuery({
  args: { ownerId: v.string(), query: v.string(), limit: v.number() },
  returns: v.array(noteSummaryValidator.omit("excerpt").extend({
    snippet: v.string(),
    matchingTasks: v.optional(v.array(v.object({ entryId: v.string(), title: v.string() }))),
  })),
  handler: async (ctx, { ownerId, query, limit }) => {
    const words = query.toLowerCase().split(/\s+/).filter(word => word.length > 1);
    const matches = (text: string) => words.some(word => text.toLowerCase().includes(word));
    // Search text holds a brainstorm's task titles but not their descriptions, so tasks are matched here too.
    const taskHits = new Map<string, { entryId: string; title: string }[]>();
    for (const note of await brainstormNotes(ctx, ownerId)) {
      const hits = brainstormTasks(note.templateValues ?? {})
        .flatMap(task => [task, ...task.subtasks.map(sub => ({ ...sub, description: "" }))])
        .filter(task => matches(task.title) || matches(task.description))
        .map(({ entryId, title }) => ({ entryId, title }));
      if (hits.length) taskHits.set(note._id, hits);
    }
    const results = [];
    const seen = new Set<string>();
    const bodies = await ctx.db.query("noteContents")
      .withSearchIndex("search_text", q => q.search("searchText", query).eq("ownerId", ownerId)).take(limit * 2);
    const notes = [
      ...bodies.map(body => ({ noteId: body.noteId, text: body.searchText })),
      ...[...taskHits.keys()].map(noteId => ({ noteId: noteId as Id<"notes">, text: "" })),
    ];
    for (const { noteId, text } of notes) {
      if (results.length >= limit || seen.has(noteId)) continue;
      seen.add(noteId);
      const note = await ctx.db.get("notes", noteId);
      const item = note && await summary(ctx, note);
      if (!item) continue;
      const { excerpt, ...head } = item;
      const tasks = taskHits.get(noteId);
      results.push({ ...head, snippet: text ? snippet(text, words) : excerpt, ...(tasks ? { matchingTasks: tasks } : {}) });
    }
    return results;
  },
});

export const todoCalendarFor = internalQuery({
  args: { ownerId: v.string(), from: v.string(), to: v.string() },
  returns: v.object({ connected: v.boolean(), syncedAt: v.optional(v.string()), todos: v.array(calendarTodoValidator) }),
  handler: async (ctx, { ownerId, from, to }) => {
    const link = await ctx.db.query("todoLinks").withIndex("by_ownerId", q => q.eq("ownerId", ownerId)).unique();
    if (!link) return { connected: false, todos: [] };
    const calendar = await ctx.db.query("todoCalendars").withIndex("by_ownerId", q => q.eq("ownerId", ownerId)).unique();
    return {
      connected: true,
      ...(calendar ? { syncedAt: iso(calendar.syncedAt) } : {}),
      todos: (calendar?.todos ?? []).filter(todo => todo.dueDate >= from && todo.dueDate <= to),
    };
  },
});
