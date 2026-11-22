import { ConvexError, v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internalQuery, type QueryCtx } from "../_generated/server";
import { ownedNote, trail } from "../model";
import { calendarTodoValidator, PRIORITIES } from "../validators";
import { BRAINSTORMING, brainstormNotes, brainstormTasks, readLink } from "./todo_link";
import { pdfTemplates, templates } from "../../src/lib/templates";
import { diagram, pageHtml, readElements, readMermaid, readMermaidErrors, type SceneElement } from "../../src/lib/templates/diagram";
import { uploadedTemplateId, uploadedTemplateKey } from "../../src/lib/templates/uploaded";
import { readDiagram } from "./diagram_store";

/**
 * What the MCP tools in `convex/mcp.ts` read, as the owner the agent's
 * connection verified. Results are shaped for a model: no internal fields.
 */

export const kindValidator = v.union(v.literal("note"), v.literal("brainstorming"), v.literal("form"), v.literal("diagram"));
type Kind = Infer<typeof kindValidator>;
const kind = (note: Doc<"notes">): Kind =>
  !note.templateKey ? "note" : note.templateKey === BRAINSTORMING ? "brainstorming" : note.templateKey === diagram.key ? "diagram" : "form";
const iso = (time: number) => new Date(time).toISOString();

export const noteSummaryValidator = v.object({
  id: v.string(), title: v.string(), kind: kindValidator, folder: v.string(), excerpt: v.string(), updatedAt: v.string(),
});
const priorityValidator = v.union(...PRIORITIES.map(p => v.literal(p)));
const subtaskValidator = v.object({ entryId: v.string(), title: v.string(), completed: v.boolean(), sentToTodo: v.boolean() });
const taskValidator = subtaskValidator.extend({
  description: v.string(), dueDate: v.string(), dueTime: v.string(), priority: priorityValidator, subtasks: v.array(subtaskValidator),
});

/** A form's fields as an agent fills them in: `options` are a choice's values, and a ticked check is "Yes". */
export const formFieldValidator = v.object({
  id: v.string(), label: v.string(),
  kind: v.union(v.literal("text"), v.literal("signature"), v.literal("check"), v.literal("choice")),
  options: v.optional(v.array(v.string())),
});
export type FormField = Infer<typeof formFieldValidator>;
/** The fields of the form `templateKey` makes, or null when it is not one of the owner's forms. */
export async function formFields(ctx: QueryCtx, ownerId: string, templateKey: string | undefined): Promise<FormField[] | null> {
  const uploadId = uploadedTemplateId(templateKey);
  const id = uploadId ? ctx.db.normalizeId("uploadedTemplates", uploadId) : null;
  const uploaded = id ? await ctx.db.get("uploadedTemplates", id) : null;
  const fields = uploaded?.ownerId === ownerId ? uploaded.fields
    : pdfTemplates.find(template => template.key === templateKey)?.fields;
  return fields?.map(field => ({
    id: field.id, label: field.label, kind: field.kind,
    ...(field.kind === "choice" ? { options: field.options.map(option => option.value) } : {}),
  })) ?? null;
}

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

const diagramElementValidator = v.object({
  id: v.string(), type: v.string(), x: v.number(), y: v.number(), width: v.number(), height: v.number(),
  text: v.optional(v.string()), html: v.optional(v.string()), from: v.optional(v.string()), to: v.optional(v.string()),
});
const MAX_READ_ELEMENTS = 8000;
/** A diagram as an agent reads it: a shape's label is its `text`, and an arrow names what it joins. */
function describeDiagram(values: Record<string, string>) {
  const all = readElements(values).filter(element => !element.isDeleted);
  const isLabel = (element: SceneElement) => element.type === "text" && !!element.containerId;
  type Binding = { elementId: string } | null;
  const labels = new Map(all.filter(isLabel).map(element => [element.containerId, element.text]));
  const shapes = all.filter(element => !isLabel(element));
  return {
    // Convex arrays hold at most 8192 items.
    ...(shapes.length > MAX_READ_ELEMENTS ? { truncated: true } : {}),
    elements: shapes.slice(0, MAX_READ_ELEMENTS).map(element => {
      const text = element.type === "text" ? element.text : labels.get(element.id);
      const from = (element.startBinding as Binding)?.elementId, to = (element.endBinding as Binding)?.elementId;
      const html = pageHtml(element);
      return {
        id: element.id, type: html === undefined ? element.type : "html", ...(html === undefined ? {} : { html }),
        x: Math.round(element.x), y: Math.round(element.y), width: Math.round(element.width), height: Math.round(element.height),
        ...(text ? { text } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}),
      };
    }),
    pendingMermaid: readMermaid(values).map(({ code }) => code),
    mermaidErrors: readMermaidErrors(values),
  };
}

export const noteValidator = noteSummaryValidator.omit("excerpt").extend({
  html: v.optional(v.string()),
  answers: v.optional(v.record(v.string(), v.string())),
  fields: v.optional(v.array(formFieldValidator)),
  todoList: v.optional(v.string()),
  tasks: v.optional(v.array(taskValidator)),
  elements: v.optional(v.array(diagramElementValidator)),
  truncated: v.optional(v.boolean()),
  pendingMermaid: v.optional(v.array(v.string())),
  mermaidErrors: v.optional(v.array(v.string())),
});
export const readNote = internalQuery({
  args: { ownerId: v.string(), noteId: v.string() },
  returns: v.union(v.null(), noteValidator),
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
    if (head.kind === "diagram") return { ...head, ...describeDiagram({ ...values, ...(await readDiagram(ctx, note._id)) }) };
    if (head.kind === "form") {
      const fields = await formFields(ctx, ownerId, note.templateKey);
      // Typed answers only, as search has them: no layout settings or signature images.
      return {
        ...head, ...(fields ? { fields } : {}),
        answers: Object.fromEntries(Object.entries(values).filter(([key, value]) => !key.includes(":") && !value.startsWith("data:"))),
      };
    }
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

export const templateValidator = v.object({
  key: v.string(), name: v.string(), kind: v.union(v.literal("brainstorming"), v.literal("form"), v.literal("diagram")), description: v.string(),
});
/** What a note can be made from besides a blank rich-text note: brainstorming, a diagram, and the built-in and uploaded forms. */
export const listTemplates = internalQuery({
  args: { ownerId: v.string() },
  returns: v.array(templateValidator),
  handler: async (ctx, { ownerId }) => {
    const uploaded = await ctx.db.query("uploadedTemplates").withIndex("by_ownerId", q => q.eq("ownerId", ownerId)).order("desc").take(100);
    return [
      ...templates.map(template => ({
        key: template.key, name: template.name, description: template.description,
        kind: template.kind === "tasks" ? "brainstorming" as const : template.kind === "diagram" ? "diagram" as const : "form" as const,
      })),
      ...uploaded.map(row => ({
        key: uploadedTemplateKey(row._id), name: row.name, kind: "form" as const,
        description: row.description || `Uploaded PDF form with ${row.fields.length} fields`,
      })),
    ];
  },
});

/** A page of a rich-text note's editor history, for editing its body on the server. */
export const bodyHistory = internalQuery({
  args: { ownerId: v.string(), noteId: v.string(), after: v.number() },
  returns: v.object({ id: v.id("notes"), version: v.number(), seed: v.string(), changes: v.array(v.bytes()) }),
  handler: async (ctx, { ownerId, noteId, after }) => {
    const id = ctx.db.normalizeId("notes", noteId);
    const note = id && await ownedNote(ctx, ownerId, id);
    if (!note) throw new ConvexError("Note not found");
    if (note.templateKey) throw new ConvexError("Only rich-text notes have a body. Change forms with fill_form and brainstorming notes with the task tools.");
    const body = await ctx.db.query("noteContents").withIndex("by_noteId", q => q.eq("noteId", note._id)).unique();
    const changes: ArrayBuffer[] = [];
    let bytes = 0;
    for await (const { data } of ctx.db.query("noteChanges")
      .withIndex("by_noteId_and_sequence", q => q.eq("noteId", note._id).gt("sequence", after))) {
      changes.push(data);
      bytes += data.byteLength;
      if (changes.length >= 256 || bytes >= 2_000_000) break;
    }
    // Every device seeds the editor from the note's first HTML, as `noteRecord` sends it.
    return { id: note._id, version: note.contentVersion ?? 0, seed: body?.initialContent ?? body?.content ?? "", changes };
  },
});
