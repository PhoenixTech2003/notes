import { v, ConvexError, type Infer } from "convex/values";
import { action } from "../_generated/server";
import { internal } from "../_generated/api";
import { authComponent } from "../auth";
import { callTodo, linkValidator, type Transferred } from "../global/todo_link";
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

/** Sends the note's open tasks to its To-do list and marks them transferred. */
export const sendToTodo = action({
  args: { noteId: v.string(), timeZone: v.string(), link: v.optional(linkValidator) },
  returns: v.number(),
  handler: async (ctx, args) => {
    const user = await authComponent.getAuthUser(ctx);
    const note = await ctx.runQuery(internal.global.todo_link.noteForTransfer, { ownerId: user._id, noteId: args.noteId });
    const link = args.link ?? note.link;
    if (!link) throw new ConvexError("Choose a To-do list first");
    if (!note.tasks.length) return 0;
    const body = await callTodo(ctx, user._id, "/notes/transfer", {
      noteId: note.noteId, listId: link.listId, timeZone: args.timeZone, tasks: note.tasks,
    }) as { transferred: Transferred[] };
    await ctx.runMutation(internal.global.todo_link.markTransferred, {
      ownerId: user._id, noteId: note.noteId, items: body.transferred, ...(args.link ? { link: args.link } : {}),
    });
    return body.transferred.length;
  },
});

const PRIORITIES = ["none", "low", "medium", "high"] as const;
const calendarTodoValidator = v.object({
  id: v.string(), title: v.string(), dueDate: v.string(), dueTime: v.string(),
  priority: v.union(...PRIORITIES.map(p => v.literal(p))), workspaceTitle: v.string(), listTitle: v.string(), recurring: v.boolean(),
});
type CalendarTodo = Infer<typeof calendarTodoValidator>;

/** Open To-do todos due from one day to another, for the due-date calendar. */
export const todoCalendar = action({
  args: { from: v.string(), to: v.string() },
  returns: v.array(calendarTodoValidator),
  handler: async (ctx, args) => {
    const user = await authComponent.getAuthUser(ctx);
    const body = await callTodo(ctx, user._id, "/notes/calendar", args) as { todos: Partial<CalendarTodo>[] };
    // Field by field, so a To-do deployment that is older or newer than this one still fits.
    return body.todos.map((todo): CalendarTodo => ({
      id: todo.id ?? "", title: todo.title ?? "", dueDate: todo.dueDate ?? "", dueTime: todo.dueTime ?? "",
      priority: PRIORITIES.find(p => p === todo.priority) ?? "none",
      workspaceTitle: todo.workspaceTitle ?? "", listTitle: todo.listTitle ?? "", recurring: todo.recurring ?? false,
    }));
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
