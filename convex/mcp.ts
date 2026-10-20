import { McpServer, tool } from "@convex-dev/mcp";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import { env } from "./_generated/server";
import { noteSummaryValidator } from "./global/agent_tools";
import { sendTasks } from "./global/todo_link";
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

// Annotated, so the exports below don't make its type depend on itself.
export const mcp: McpServer = new McpServer(components.mcp, {
  name: "notes",
  title: "Notes",
  version: "1.0.0",
  instructions:
    "The user's notes app. Notes live in folders; a note is a rich-text note, a brainstorming note (a list of tasks), or a filled-in form. " +
    "Find notes with search_notes or list_notes, then read_note for the full content. " +
    "Brainstorming tasks can be sent to the user's To-do app with transfer_brainstorm_task; todo_calendar shows what To-do has due.",
  consentUrl: `${env.SITE_URL}/connect/agent`,
  scopes: {
    "notes:read": "Read your notes, folders, brainstorming tasks and To-do calendar",
    "tasks:send": "Send brainstorming tasks to your To-do lists",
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
        "or of one kind: \"note\" (rich text), \"brainstorming\" (task lists) or \"form\".",
      args: {
        folderId: v.optional(v.string()),
        kind: v.optional(v.union(v.literal("note"), v.literal("brainstorming"), v.literal("form"))),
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
        "priority, whether each is completed or already sent to To-do) and the To-do list it sends to. A form returns its `answers`.",
      args: { noteId: v.string() },
      returns: v.object({
        note: v.union(v.null(), v.object({
          id: v.string(), title: v.string(), kind: v.union(v.literal("note"), v.literal("brainstorming"), v.literal("form")),
          folder: v.string(), updatedAt: v.string(),
          html: v.optional(v.string()),
          answers: v.optional(v.record(v.string(), v.string())),
          todoList: v.optional(v.string()),
          tasks: v.optional(v.array(v.object({
            entryId: v.string(), title: v.string(), description: v.string(), dueDate: v.string(), dueTime: v.string(),
            priority: v.union(...PRIORITIES.map(p => v.literal(p))), completed: v.boolean(), sentToTodo: v.boolean(),
            subtasks: v.array(v.object({ entryId: v.string(), title: v.string(), completed: v.boolean(), sentToTodo: v.boolean() })),
          }))),
        })),
      }),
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
          id: v.string(), title: v.string(), kind: v.union(v.literal("note"), v.literal("brainstorming"), v.literal("form")),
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
        "Open brainstorming tasks (not completed and not yet sent to To-do) due between two days, inclusive, across all brainstorming notes, soonest first.",
      args: { from: v.string(), to: v.string() },
      returns: v.object({
        tasks: v.array(v.object({
          noteId: v.string(), noteTitle: v.string(), entryId: v.string(), title: v.string(),
          dueDate: v.string(), dueTime: v.string(), priority: v.union(...PRIORITIES.map(p => v.literal(p))),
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
        "Send one open task (and its subtasks) from a brainstorming note to the To-do list that note sends to. " +
        "Get `noteId` and `entryId` from read_note; the task must not be sent already. `timeZone` is the user's IANA time zone, " +
        "e.g. \"Africa/Blantyre\", used for the task's due time and reminders.",
      args: { noteId: v.string(), entryId: v.string(), timeZone: v.string() },
      returns: v.object({ sent: v.number() }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      scope: "tasks:send",
      handler: async (ctx, args, user) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: args.timeZone });
        } catch {
          throw new ConvexError("Send `timeZone` as an IANA time zone such as Africa/Blantyre");
        }
        return { sent: await sendTasks(ctx, user.userId, args) };
      },
    }),
  },
});

// For the consent page and the connected-agents menu. Better Auth's user ID is the token subject.
export const { getAuthRequest, findAuthRequest, authorize, listConnections, revokeConnection, createApiKey } =
  mcp.api({ getUserId: async (ctx) => (await ctx.auth.getUserIdentity())?.subject ?? null });
// npx convex run mcp:createApiKeyForUser '{"userId":"<Better Auth user ID>"}'
export const { createApiKeyForUser } = mcp.internalApi();
