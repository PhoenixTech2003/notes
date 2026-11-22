import { McpServer, tool } from "@convex-dev/mcp";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import { env } from "./_generated/server";
import { shapeChangeValidator, shapeValidator } from "./global/agent_diagram";
import { kindValidator, noteSummaryValidator, noteValidator, templateValidator } from "./global/agent_tools";
import { callTodo, sendTasks } from "./global/todo_link";
import { calendarTodoValidator, PRIORITIES } from "./validators";

/**
 * Notes as a remote MCP server at `<CONVEX_SITE_URL>/mcp`. Agents act as the
 * user who approved them on `/connect/agent`; every tool passes that user's
 * ID to internal functions, which check ownership as the app's own do.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
function dateRange(from: string, to: string) {
  if (!DATE.test(from) || !DATE.test(to) || from > to)
    throw new ConvexError("Send `from` and `to` as YYYY-MM-DD, with `from` on or before `to`");
}
const limit = (value: number | undefined, fallback: number) => Math.min(Math.max(Math.floor(value ?? fallback), 1), 100);
const read = { readOnlyHint: true, openWorldHint: false } as const;
const edit = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
const remove = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const;
const priority = v.union(...PRIORITIES.map(p => v.literal(p)));
const taskFields = {
  description: v.optional(v.string()),
  dueDate: v.optional(v.string()),
  dueTime: v.optional(v.string()),
  priority: v.optional(priority),
  completed: v.optional(v.boolean()),
};
const done = v.object({ ok: v.literal(true) });
const ok = { ok: true as const };
function timeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
  } catch {
    throw new ConvexError("Send `timeZone` as an IANA time zone such as Africa/Blantyre");
  }
}
type TodoLists = { workspaces: { id: string; title: string; lists: { id: string; title: string }[] }[] };

// Annotated, so the exports below don't make its type depend on itself.
export const mcp: McpServer = new McpServer(components.mcp, {
  name: "notes",
  title: "Notes",
  version: "1.0.0",
  instructions:
    "The user's notes app. Notes live in folders; a note is a rich-text note, a brainstorming note (a list of tasks), a filled-in form, or a diagram. " +
    "Find notes with search_notes or list_notes, then read_note for the full content. " +
    "Create, rename, move and delete folders and notes; write a rich-text note's body as HTML with write_note_body; " +
    "fill a form with fill_form; add, change and delete brainstorming tasks; draw on a diagram with draw_diagram, from Mermaid code, shapes and arrows, or HTML pages for UI mockups. " +
    "Brainstorming tasks can be sent to the user's To-do app with transfer_brainstorm_task; todo_calendar shows what To-do has due, " +
    "and complete_todo and reschedule_todo change To-do's todos.",
  consentUrl: `${env.SITE_URL}/connect/agent`,
  scopes: {
    "notes:read": "Read your notes, folders, brainstorming tasks and To-do calendar",
    "notes:write": "Create, change and delete your folders and notes",
    "tasks:send": "Send brainstorming tasks to your To-do lists",
    "todo:write": "Tick off and reschedule your To-do todos",
  },
  tools: {
    list_folders: tool({
      description: "List the user's folders with their full paths, e.g. \"Notes / Work / Clients\".",
      returns: v.object({ folders: v.array(v.object({ id: v.string(), path: v.string() })) }),
      annotations: read,
      scope: "notes:read",
      handler: async (ctx, _args, user) => ({
        folders: await ctx.runQuery(internal.global.agent_tools.listFolders, { ownerId: user.userId }),
      }),
    }),
    list_notes: tool({
      description:
        "List the user's notes, most recently edited first. Optionally only those directly in one folder (an id from list_folders) " +
        "or of one kind: \"note\" (rich text), \"brainstorming\" (task lists), \"form\" or \"diagram\".",
      args: {
        folderId: v.optional(v.string()),
        kind: v.optional(kindValidator),
        limit: v.optional(v.number()),
      },
      returns: v.object({ notes: v.array(noteSummaryValidator) }),
      annotations: read,
      scope: "notes:read",
      handler: async (ctx, args, user) => ({
        notes: await ctx.runQuery(internal.global.agent_tools.listNotes, { ownerId: user.userId, ...args, limit: limit(args.limit, 25) }),
      }),
    }),
    read_note: tool({
      description:
        "Read one note. A rich-text note returns its body as `html`. A brainstorming note returns its `tasks` (with subtasks, due dates, " +
        "priority, whether each is completed or already sent to To-do) and the To-do list it sends to. " +
        "A form returns its `fields` and `answers`, keyed by field id. A diagram returns its `elements`: shapes with their position, size and the " +
        "`text` written on them, and arrows with the ids they run `from` and `to`; plus any `pendingMermaid` code not drawn yet and `mermaidErrors`. " +
        "A diagram of more than 8,000 shapes returns the first 8,000 and `truncated: true`.",
      args: { noteId: v.string() },
      returns: v.object({ note: v.union(v.null(), noteValidator) }),
      annotations: read,
      scope: "notes:read",
      handler: async (ctx, { noteId }, user) => {
        const note = await ctx.runQuery(internal.global.agent_tools.readNote, { ownerId: user.userId, noteId });
        if (!note) throw new ConvexError("Note not found");
        return { note };
      },
    }),
    search_notes: tool({
      description:
        "Full-text search over the user's notes: titles, bodies, form answers and brainstorming tasks. " +
        "Brainstorming results list the tasks that matched.",
      args: { query: v.string(), limit: v.optional(v.number()) },
      returns: v.object({
        results: v.array(v.object({
          id: v.string(), title: v.string(), kind: kindValidator,
          folder: v.string(), updatedAt: v.string(), snippet: v.string(),
          matchingTasks: v.optional(v.array(v.object({ entryId: v.string(), title: v.string() }))),
        })),
      }),
      annotations: read,
      scope: "notes:read",
      handler: async (ctx, args, user) => {
        const query = args.query.trim();
        if (!query) throw new ConvexError("Send some words to search for");
        return {
          results: await ctx.runQuery(internal.global.agent_tools.searchNotes, { ownerId: user.userId, query, limit: limit(args.limit, 10) }),
        };
      },
    }),
    brainstorm_tasks_due: tool({
      description:
        "Open brainstorming tasks (not completed and not yet sent to To-do) due between two days, inclusive, across all brainstorming notes, soonest first. " +
        "Subtasks name the task they belong to.",
      args: { from: v.string(), to: v.string() },
      returns: v.object({
        tasks: v.array(v.object({
          noteId: v.string(), noteTitle: v.string(), entryId: v.string(), title: v.string(),
          dueDate: v.string(), dueTime: v.string(), priority,
          parentEntryId: v.optional(v.string()), parentTitle: v.optional(v.string()),
        })),
      }),
      annotations: read,
      scope: "notes:read",
      handler: async (ctx, { from, to }, user) => {
        dateRange(from, to);
        return { tasks: await ctx.runQuery(internal.global.todo_link.noteCalendarFor, { ownerId: user.userId, from, to }) };
      },
    }),
    todo_calendar: tool({
      description:
        "The user's open To-do todos due between two days, inclusive, from the copy To-do last sent Notes. " +
        "`connected` is false when the user hasn't connected To-do.",
      args: { from: v.string(), to: v.string() },
      returns: v.object({ connected: v.boolean(), syncedAt: v.optional(v.string()), todos: v.array(calendarTodoValidator) }),
      annotations: read,
      scope: "notes:read",
      handler: async (ctx, { from, to }, user) => {
        dateRange(from, to);
        return await ctx.runQuery(internal.global.agent_tools.todoCalendarFor, { ownerId: user.userId, from, to });
      },
    }),
    transfer_brainstorm_task: tool({
      description:
        "Send one open task (and its subtasks) from a brainstorming note to the To-do list that note sends to, " +
        "or every open task when `entryId` is left out. Get `noteId` and `entryId` from read_note; a task can be sent once. " +
        "`timeZone` is the user's IANA time zone, e.g. \"Africa/Blantyre\", used for the task's due time and reminders.",
      args: { noteId: v.string(), entryId: v.optional(v.string()), timeZone: v.string() },
      returns: v.object({ sent: v.number() }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      scope: "tasks:send",
      handler: async (ctx, args, user) => {
        timeZone(args.timeZone);
        return { sent: await sendTasks(ctx, user.userId, args) };
      },
    }),

    list_templates: tool({
      description:
        "What notes can be made from besides a blank rich-text note: \"brainstorming\" (a task list), \"diagram\" (a drawing canvas) and forms, built in or uploaded. " +
        "Pass a `key` to create_note as `templateKey`.",
      returns: v.object({ templates: v.array(templateValidator) }),
      annotations: read,
      scope: "notes:read",
      handler: async (ctx, _args, user) => ({
        templates: await ctx.runQuery(internal.global.agent_tools.listTemplates, { ownerId: user.userId }),
      }),
    }),
    create_folder: tool({
      description: "Create a folder inside `parentId` (an id from list_folders), or at the top level without one.",
      args: { name: v.string(), parentId: v.optional(v.string()) },
      returns: v.object({ id: v.string() }),
      annotations: edit,
      scope: "notes:write",
      handler: async (ctx, args, user) => ({
        id: await ctx.runMutation(internal.global.agent_edits.saveFolder, { ownerId: user.userId, ...args }),
      }),
    }),
    update_folder: tool({
      description: "Rename a folder, or move it inside another folder (`parentId`, or null for the top level). Send only what changes.",
      args: { folderId: v.string(), name: v.optional(v.string()), parentId: v.optional(v.union(v.string(), v.null())) },
      returns: done,
      annotations: { ...edit, idempotentHint: true },
      scope: "notes:write",
      handler: async (ctx, args, user) => {
        await ctx.runMutation(internal.global.agent_edits.saveFolder, { ownerId: user.userId, ...args });
        return ok;
      },
    }),
    delete_folder: tool({
      description: "Delete a folder with everything in it: its folders and notes. This can't be undone.",
      args: { folderId: v.string() },
      returns: done,
      annotations: remove,
      scope: "notes:write",
      handler: async (ctx, { folderId }, user) => {
        await ctx.runMutation(internal.global.agent_edits.saveFolder, { ownerId: user.userId, folderId, deleted: true });
        return ok;
      },
    }),
    create_note: tool({
      description:
        "Create a note in a folder. Leave `templateKey` out for a rich-text note, whose body `html` may be given here; " +
        "use \"brainstorming\" for a task list, \"diagram\" for a canvas to draw on with draw_diagram, or a form's key from list_templates. Returns the new note's id.",
      args: { folderId: v.string(), title: v.optional(v.string()), templateKey: v.optional(v.string()), html: v.optional(v.string()) },
      returns: v.object({ id: v.string() }),
      annotations: edit,
      scope: "notes:write",
      handler: async (ctx, { html, ...args }, user) => {
        if (html !== undefined && args.templateKey) throw new ConvexError("Only rich-text notes have an `html` body");
        const id = await ctx.runMutation(internal.global.agent_edits.saveNote, { ownerId: user.userId, ...args });
        if (html) await ctx.runAction(internal.global.agent_body.writeBody, { ownerId: user.userId, noteId: id, html });
        return { id };
      },
    }),
    update_note: tool({
      description: "Rename a note, or move it to another folder. Send only what changes.",
      args: { noteId: v.string(), title: v.optional(v.string()), folderId: v.optional(v.string()) },
      returns: done,
      annotations: { ...edit, idempotentHint: true },
      scope: "notes:write",
      handler: async (ctx, args, user) => {
        await ctx.runMutation(internal.global.agent_edits.saveNote, { ownerId: user.userId, ...args });
        return ok;
      },
    }),
    delete_note: tool({
      description: "Delete a note. This can't be undone.",
      args: { noteId: v.string() },
      returns: done,
      annotations: remove,
      scope: "notes:write",
      handler: async (ctx, { noteId }, user) => {
        await ctx.runMutation(internal.global.agent_edits.saveNote, { ownerId: user.userId, noteId, deleted: true });
        return ok;
      },
    }),
    write_note_body: tool({
      description:
        "Replace a rich-text note's body with `html`, as read_note returns it: paragraphs, h2–h6 headings, lists, task lists " +
        "(<ul data-type=\"taskList\">), tables, code blocks, links, bold/italic/underline/strike, highlights and coloured text. " +
        "<div data-type=\"page-break\"></div> starts a new page when the note is exported as a PDF or printed. " +
        "It is saved as edits to what differs, like typing in the app. To change part of a note, read it first, " +
        "edit the HTML and send the whole body back; anything left out is deleted.",
      args: { noteId: v.string(), html: v.string() },
      returns: done,
      annotations: { ...edit, idempotentHint: true },
      scope: "notes:write",
      handler: async (ctx, args, user) => {
        await ctx.runAction(internal.global.agent_body.writeBody, { ownerId: user.userId, ...args });
        return ok;
      },
    }),
    fill_form: tool({
      description:
        "Fill in a form note's answers, keyed by the field ids read_note lists. A ticked check is \"Yes\", a choice is one of " +
        "its options, a signature is a typed name, and \"\" clears an answer. Answers not sent are kept.",
      args: { noteId: v.string(), answers: v.record(v.string(), v.string()) },
      returns: done,
      annotations: { ...edit, idempotentHint: true },
      scope: "notes:write",
      handler: async (ctx, args, user) => {
        await ctx.runMutation(internal.global.agent_edits.fillForm, { ownerId: user.userId, ...args });
        return ok;
      },
    }),
    add_brainstorm_task: tool({
      description:
        "Add a task to the end of a brainstorming note, or a subtask under `parentEntryId`. `dueDate` is YYYY-MM-DD and " +
        "`dueTime` HH:mm. Returns the new entry's id.",
      args: { noteId: v.string(), title: v.string(), parentEntryId: v.optional(v.string()), ...taskFields },
      returns: v.object({ entryId: v.string() }),
      annotations: edit,
      scope: "notes:write",
      handler: async (ctx, args, user) => ({
        entryId: await ctx.runMutation(internal.global.agent_edits.addTask, { ownerId: user.userId, ...args }),
      }),
    }),
    update_brainstorm_task: tool({
      description:
        "Change a brainstorming task or subtask that isn't in To-do yet: send only what changes; \"\" clears a description, " +
        "due date or time. Reminders move with the due date. Change tasks already sent in To-do instead.",
      args: { noteId: v.string(), entryId: v.string(), title: v.optional(v.string()), ...taskFields },
      returns: done,
      annotations: { ...edit, idempotentHint: true },
      scope: "notes:write",
      handler: async (ctx, args, user) => {
        await ctx.runMutation(internal.global.agent_edits.updateTask, { ownerId: user.userId, ...args });
        return ok;
      },
    }),
    delete_brainstorm_task: tool({
      description: "Delete a task (with its subtasks) or a subtask from a brainstorming note. A task already sent stays in To-do.",
      args: { noteId: v.string(), entryId: v.string() },
      returns: done,
      annotations: remove,
      scope: "notes:write",
      handler: async (ctx, args, user) => {
        await ctx.runMutation(internal.global.agent_edits.removeTask, { ownerId: user.userId, ...args });
        return ok;
      },
    }),
    draw_diagram: tool({
      description:
        "Draw on a diagram note (create one with create_note and templateKey \"diagram\"), adding to what is there, or replacing it with `clear`. " +
        "`mermaid` is Mermaid code: flowchart, sequence, class, state and entity-relationship diagrams become editable shapes, other kinds a picture. " +
        "It is the easiest way to draw a whole diagram, laid out for you, but it is drawn when the user next has the diagram open: " +
        "until then read_note lists it under `pendingMermaid`, and code that fails to parse under `mermaidErrors`. " +
        "`elements` are drawn at once, where you place them: \"rectangle\", \"ellipse\" and \"diamond\" take `x`, `y` (top-left, in pixels, y downwards) and " +
        "optionally `width`, `height` and a `text` label; \"text\" takes `x`, `y` and `text`; \"arrow\" and \"line\" run `from` one element's id `to` another's " +
        "(give elements your own short `id` to join them in the same call), or from `x`, `y` across `width` and down `height`, with an optional `text` label. " +
        "\"html\" takes `x`, `y`, `html` and optionally `width` and `height` (default 800 by 600): a whole web page (HTML, CSS and JavaScript) shown live on the canvas, " +
        "for UI mockups and prototypes. It runs in a sandboxed frame, cut off from the app and its data, so make it self-contained; scripts and CDN links work. " +
        "The user can download it as an .html file. " +
        "Leave about 60 pixels between shapes. Colours are CSS colours, e.g. `backgroundColor` \"#a5d8ff\". Returns the new elements' ids, in order.",
      args: { noteId: v.string(), mermaid: v.optional(v.string()), elements: v.optional(v.array(shapeValidator)), clear: v.optional(v.boolean()) },
      returns: v.object({ ids: v.array(v.string()) }),
      annotations: edit,
      scope: "notes:write",
      handler: async (ctx, args, user) => {
        if (!args.mermaid && !args.elements?.length && !args.clear) throw new ConvexError("Send `mermaid` code, `elements`, or both");
        return { ids: await ctx.runMutation(internal.global.agent_diagram.draw, { ownerId: user.userId, ...args }) };
      },
    }),
    update_diagram_elements: tool({
      description:
        "Move, resize, restyle or relabel elements of a diagram, by the ids read_note lists. Send only what changes: `x`, `y`, `width`, `height`, " +
        "`text` (\"\" removes a label), `html` (an html element's whole new page; read_note returns the current one), `strokeColor`, `backgroundColor`, `strokeStyle`. " +
        "Labels and attached arrows follow a shape that moves.",
      args: { noteId: v.string(), elements: v.array(shapeChangeValidator) },
      returns: done,
      annotations: { ...edit, idempotentHint: true },
      scope: "notes:write",
      handler: async (ctx, args, user) => {
        await ctx.runMutation(internal.global.agent_diagram.change, { ownerId: user.userId, ...args });
        return ok;
      },
    }),
    delete_diagram_elements: tool({
      description: "Delete elements from a diagram by id, with their labels. Arrows that joined a deleted shape stay where they are.",
      args: { noteId: v.string(), ids: v.array(v.string()) },
      returns: done,
      annotations: remove,
      scope: "notes:write",
      handler: async (ctx, args, user) => {
        await ctx.runMutation(internal.global.agent_diagram.erase, { ownerId: user.userId, ...args });
        return ok;
      },
    }),
    todo_lists: tool({
      description: "The user's To-do workspaces and their lists, which brainstorming notes can send tasks to.",
      returns: v.object({
        workspaces: v.array(v.object({ id: v.string(), title: v.string(), lists: v.array(v.object({ id: v.string(), title: v.string() })) })),
      }),
      annotations: { ...read, openWorldHint: true },
      scope: "notes:read",
      handler: async (ctx, _args, user) => {
        const { workspaces } = await callTodo(ctx, user.userId, "/notes/lists", {}) as TodoLists;
        return { workspaces: workspaces.map(({ id, title, lists }) => ({ id, title, lists: lists.map(list => ({ id: list.id, title: list.title })) })) };
      },
    }),
    set_brainstorm_todo_list: tool({
      description: "Choose the To-do list (an id from todo_lists) that a brainstorming note sends its tasks to.",
      args: { noteId: v.string(), listId: v.string() },
      returns: done,
      annotations: { ...edit, idempotentHint: true, openWorldHint: true },
      scope: "notes:write",
      handler: async (ctx, { noteId, listId }, user) => {
        const { workspaces } = await callTodo(ctx, user.userId, "/notes/lists", {}) as TodoLists;
        const workspace = workspaces.find(w => w.lists.some(list => list.id === listId));
        const list = workspace?.lists.find(list => list.id === listId);
        if (!workspace || !list) throw new ConvexError("To-do has no such list; todo_lists has the user's lists");
        await ctx.runMutation(internal.global.agent_edits.setTodoList, {
          ownerId: user.userId, noteId,
          link: { workspaceId: workspace.id, workspaceTitle: workspace.title, listId: list.id, listTitle: list.title },
        });
        return ok;
      },
    }),
    complete_todo: tool({
      description: "Tick a To-do todo or subtask off, or reopen it with `completed: false`. Ids come from todo_calendar.",
      args: { id: v.string(), completed: v.boolean() },
      returns: done,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      scope: "todo:write",
      handler: async (ctx, args, user) => {
        await callTodo(ctx, user.userId, "/notes/complete", args);
        return ok;
      },
    }),
    reschedule_todo: tool({
      description:
        "Move a To-do todo (an id from todo_calendar) to another day, `dueDate` YYYY-MM-DD with an optional `dueTime` HH:mm, " +
        "or take it off the calendar with an empty `dueDate`.",
      args: { todoId: v.string(), dueDate: v.string(), dueTime: v.optional(v.string()) },
      returns: done,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      scope: "todo:write",
      handler: async (ctx, { todoId, dueDate, dueTime = "" }, user) => {
        if ((dueDate && !DATE.test(dueDate)) || (dueTime && !/^\d{2}:\d{2}$/.test(dueTime)))
          throw new ConvexError("Send `dueDate` as YYYY-MM-DD and `dueTime` as HH:mm");
        await callTodo(ctx, user.userId, "/notes/reschedule", { todoId, dueDate, dueTime: dueDate ? dueTime : "" });
        return ok;
      },
    }),
  },
});

// For the consent page and the connected-agents menu. Better Auth's user ID is the token subject.
export const { getAuthRequest, findAuthRequest, authorize, listConnections, revokeConnection, createApiKey } =
  mcp.api({ getUserId: async (ctx) => (await ctx.auth.getUserIdentity())?.subject ?? null });
// npx convex run mcp:createApiKeyForUser '{"userId":"<Better Auth user ID>"}'
export const { createApiKeyForUser } = mcp.internalApi();
