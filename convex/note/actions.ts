import { v, ConvexError, type Infer } from "convex/values";
import { action } from "../_generated/server";
import { internal } from "../_generated/api";
import { authComponent } from "../auth";
import { callTodo, linkValidator, sendTasks } from "../global/todo_link";
import { calendarStart, calendarTodos } from "../global/todo_calendar";
import { calendarTodoValidator } from "../validators";
export const uploadImage = action({
  args: { noteId: v.id("notes"), bytes: v.bytes(), contentType: v.string() },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    if (
      args.bytes.byteLength > 5 * 1024 * 1024 ||
      ![
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/avif",
      ].includes(args.contentType)
    )
      throw new ConvexError(
        "Use a JPEG, PNG, WebP, GIF or AVIF image under 5 MB",
      );
    // attachImage checks ownership; a rejected upload removes the stored file.
    const storageId = await ctx.storage.store(
      new Blob([args.bytes], { type: args.contentType }),
    );
    try {
      return await ctx.runMutation(internal.note.mutations.attachImage, {
        noteId: args.noteId,
        storageId,
      });
    } catch (error) {
      await ctx.storage.delete(storageId);
      throw error;
    }
  },
});

const workspacesValidator = v.array(v.object({
  id: v.string(), title: v.string(),
  lists: v.array(v.object({ id: v.string(), title: v.string() })),
}));

/** The To-do workspaces and lists a brainstorming note can send to. */
export const todoLists = action({
  args: {},
  returns: workspacesValidator,
  handler: async (ctx) => {
    const user = await authComponent.getAuthUser(ctx);
    const body = await callTodo(ctx, user._id, "/notes/lists", {}) as { workspaces: { id: string; title: string; lists: { id: string; title: string }[] }[] };
    return body.workspaces;
  },
});

/** Sends the note's open tasks, or just `entryId`, to its To-do list and marks them transferred. */
export const sendToTodo = action({
  args: { noteId: v.string(), timeZone: v.string(), link: v.optional(linkValidator), entryId: v.optional(v.string()) },
  returns: v.number(),
  handler: async (ctx, args) => sendTasks(ctx, (await authComponent.getAuthUser(ctx))._id, args),
});

type CalendarTodo = Infer<typeof calendarTodoValidator>;

/** Open To-do todos due from one day to another, for the due-date calendar. */
export const todoCalendar = action({
  args: { from: v.string(), to: v.string() },
  returns: v.array(calendarTodoValidator),
  handler: async (ctx, args) => {
    const user = await authComponent.getAuthUser(ctx);
    const body = await callTodo(ctx, user._id, "/notes/calendar", args) as { todos: Partial<CalendarTodo>[] };
    return calendarTodos(body.todos);
  },
});

/** Fetches To-do's calendar once, for a calendar that has no snapshot yet. */
export const syncTodoCalendar = action({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const user = await authComponent.getAuthUser(ctx);
    const takenAt = Date.now();
    const body = await callTodo(ctx, user._id, "/notes/calendar", { from: calendarStart(), to: "9999-12-31" }) as { todos: Partial<CalendarTodo>[] };
    await ctx.runMutation(internal.global.todo_calendar.storeTodoCalendar, { ownerId: user._id, todos: calendarTodos(body.todos), takenAt });
    return null;
  },
});

/** Ticks a To-do todo or subtask off, or reopens it. */
export const completeTodo = action({
  args: { id: v.string(), completed: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await authComponent.getAuthUser(ctx);
    await callTodo(ctx, user._id, "/notes/complete", args);
    return null;
  },
});

/** Moves a To-do todo to another day, or takes it off the calendar with an empty day. */
export const rescheduleTodo = action({
  args: { todoId: v.string(), dueDate: v.string(), dueTime: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await authComponent.getAuthUser(ctx);
    await callTodo(ctx, user._id, "/notes/reschedule", args);
    return null;
  },
});
