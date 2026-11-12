import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation, type MutationCtx } from "../_generated/server";
import { calendarTodoValidator, PRIORITIES } from "../validators";
import { callTodo } from "./todo_link";

/**
 * The two calendars stay live by mirroring: after a write each app sends the
 * other a snapshot of what it has due, which the other keeps and serves with
 * a reactive query.
 */

type CalendarTodo = Infer<typeof calendarTodoValidator>;

/** The first day of last month: due dates before it are not mirrored. */
export function calendarStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
}

/** To-do's todos field by field, so a To-do deployment older or newer than this one still fits. */
export function calendarTodos(todos: Partial<CalendarTodo>[]): CalendarTodo[] {
  return todos.slice(0, 500).map(todo => ({
    id: String(todo.id ?? ""), title: String(todo.title ?? ""), dueDate: String(todo.dueDate ?? ""), dueTime: String(todo.dueTime ?? ""),
    priority: PRIORITIES.find(p => p === todo.priority) ?? "none",
    workspaceTitle: String(todo.workspaceTitle ?? ""), listTitle: String(todo.listTitle ?? ""), recurring: todo.recurring === true,
    ...(typeof todo.parentId === "string" && todo.parentId ? { parentId: todo.parentId, parentTitle: String(todo.parentTitle ?? "") } : {}),
  }));
}

/**
 * Sends To-do a fresh snapshot a moment after a brainstorming write. Writes
 * made before it goes share it; one made while it is being sent queues the next.
 */
export async function queueCalendarPush(ctx: MutationCtx, ownerId: string) {
  const link = await ctx.db.query("todoLinks").withIndex("by_ownerId", q => q.eq("ownerId", ownerId)).unique();
  if (!link) return;
  if (link.calendarPushId) {
    const job = await ctx.db.system.get("_scheduled_functions", link.calendarPushId);
    if (job?.state.kind === "pending") return;
  }
  const calendarPushId = await ctx.scheduler.runAfter(1000, internal.global.todo_calendar.pushCalendar, { ownerId, attempt: 0 });
  await ctx.db.patch("todoLinks", link._id, { calendarPushId });
}

const MAX_ATTEMPTS = 8;

/** Sends To-do a snapshot of the brainstorming tasks due from last month on, and of those its lists show. */
export const pushCalendar = internalAction({
  args: { ownerId: v.string(), attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, { ownerId, attempt }) => {
    // Read at each attempt, so a retry never sends a stale snapshot.
    const takenAt = Date.now();
    const tasks = await ctx.runQuery(internal.global.todo_link.noteCalendarFor, { ownerId, from: calendarStart(), to: "9999-12-31" });
    const listTasks = await ctx.runQuery(internal.global.todo_link.noteListTasksFor, { ownerId });
    try {
      await callTodo(ctx, ownerId, "/notes/calendar-mirror", { tasks, listTasks, takenAt });
    } catch (error) {
      if (attempt + 1 >= MAX_ATTEMPTS) throw error;
      // 30s, 1m, 2m … about two hours in all.
      await ctx.scheduler.runAfter(30_000 * 2 ** attempt, internal.global.todo_calendar.pushCalendar, { ownerId, attempt: attempt + 1 });
    }
    return null;
  },
});

/** Keeps the snapshot To-do sent, unless a newer one already arrived. */
export const storeTodoCalendar = internalMutation({
  args: { ownerId: v.string(), todos: v.array(calendarTodoValidator), takenAt: v.number() },
  returns: v.null(),
  handler: async (ctx, { ownerId, todos, takenAt }) => {
    const current = await ctx.db.query("todoCalendars").withIndex("by_ownerId", q => q.eq("ownerId", ownerId)).unique();
    if (!current) await ctx.db.insert("todoCalendars", { ownerId, todos, syncedAt: takenAt });
    else if (current.syncedAt <= takenAt) await ctx.db.patch("todoCalendars", current._id, { todos, syncedAt: takenAt });
    return null;
  },
});
