import { ConvexError } from "convex/values";
import { httpAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { sha256 } from "./global/todo_link";
import { calendarTodos } from "./global/todo_calendar";

/**
 * The endpoints the To-do app calls, each with the token it received when
 * the user connected the two apps.
 */

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fail = (message: string, status = 400) => json({ error: message }, status);

async function ownerOf(ctx: ActionCtx, request: Request) {
  const token = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  return token ? ctx.runQuery(internal.global.todo_link.ownerForToken, { tokenHash: await sha256(token) }) : null;
}
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

export const tasks = httpAction(async (ctx, request) => {
  const ownerId = await ownerOf(ctx, request);
  if (!ownerId) return fail("Not connected", 401);
  return json({ notes: await ctx.runQuery(internal.global.todo_link.noteTasksFor, { ownerId }) });
});

export const transferred = httpAction(async (ctx, request) => {
  const ownerId = await ownerOf(ctx, request);
  if (!ownerId) return fail("Not connected", 401);
  const body = await readBody(request);
  try {
    await ctx.runMutation(internal.global.todo_link.markTransferred, {
      ownerId, noteId: body?.noteId as string, items: body?.items as never,
      ...(body?.link ? { link: body.link as never } : {}),
    });
  } catch {
    return fail("Send a note ID and the transferred tasks");
  }
  return json({ ok: true });
});

export const completed = httpAction(async (ctx, request) => {
  const ownerId = await ownerOf(ctx, request);
  if (!ownerId) return fail("Not connected", 401);
  const body = await readBody(request);
  if (typeof body?.noteId !== "string" || typeof body.entryId !== "string" || typeof body.completed !== "boolean")
    return fail("Send a note ID, an entry ID and whether it is completed");
  await ctx.runMutation(internal.global.todo_link.markCompleted, {
    ownerId, noteId: body.noteId, entryId: body.entryId, completed: body.completed,
  });
  return json({ ok: true });
});

/** Open brainstorming tasks due from one day to another, for To-do's calendar, and those its lists show. */
export const calendar = httpAction(async (ctx, request) => {
  const ownerId = await ownerOf(ctx, request);
  if (!ownerId) return fail("Not connected", 401);
  const body = await readBody(request);
  if (typeof body?.from !== "string" || typeof body.to !== "string") return fail("Send the first and last day to look at");
  return json({
    tasks: await ctx.runQuery(internal.global.todo_link.noteCalendarFor, { ownerId, from: body.from, to: body.to }),
    listTasks: await ctx.runQuery(internal.global.todo_link.noteListTasksFor, { ownerId }),
  });
});

export const reschedule = httpAction(async (ctx, request) => {
  const ownerId = await ownerOf(ctx, request);
  if (!ownerId) return fail("Not connected", 401);
  const body = await readBody(request);
  if (typeof body?.noteId !== "string" || typeof body.entryId !== "string" || typeof body.dueDate !== "string" || typeof body.dueTime !== "string")
    return fail("Send a note ID, an entry ID, its new day and its time");
  try {
    await ctx.runMutation(internal.global.todo_link.rescheduleEntry, {
      ownerId, noteId: body.noteId, entryId: body.entryId, dueDate: body.dueDate, dueTime: body.dueTime,
    });
  } catch (error) {
    return fail(error instanceof ConvexError ? String(error.data) : "Unable to move this task");
  }
  return json({ ok: true });
});

/** To-do's snapshot of its open todos, sent after each change. */
export const calendarMirror = httpAction(async (ctx, request) => {
  const ownerId = await ownerOf(ctx, request);
  if (!ownerId) return fail("Not connected", 401);
  const body = await readBody(request);
  if (!Array.isArray(body?.todos) || typeof body.takenAt !== "number") return fail("Send the todos and when they were read");
  await ctx.runMutation(internal.global.todo_calendar.storeTodoCalendar, {
    ownerId, todos: calendarTodos(body.todos as Record<string, never>[]), takenAt: body.takenAt,
  });
  return json({ ok: true });
});

export const disconnect = httpAction(async (ctx, request) => {
  const ownerId = await ownerOf(ctx, request);
  if (ownerId) await ctx.runMutation(internal.global.todo_link.forgetLink, { ownerId });
  return json({ ok: true });
});
