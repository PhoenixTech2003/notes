/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";
import { calendarTodos } from "./global/todo_calendar";
const modules = import.meta.glob("./**/*.ts");

const reminder = Date.UTC(2099, 2, 4, 8, 30);

async function setup() {
  const t = convexTest(schema, modules);
  const noteId = await t.run(async (ctx) => {
    const folderId = await ctx.db.insert("folders", { ownerId: "owner", parentId: null, name: "Ideas", updatedAt: 0, deleting: false });
    return ctx.db.insert("notes", {
      ownerId: "owner", folderId, title: "Garden", excerpt: "", updatedAt: 0, revision: 0, templateKey: "brainstorming",
      templateValues: {
        "tasks:order": "t1 t2 t3 t4",
        t1: "Buy seeds", "t1:dueDate": "2099-03-04", "t1:dueTime": "09:30", "t1:reminders": JSON.stringify([reminder]),
        t2: "Sent already", "t2:dueDate": "2099-03-05", "t2:transfer": "todo-1",
        t3: "Next spring", "t3:dueDate": "2100-03-01",
        t4: "Someday",
      },
    });
  });
  return { t, noteId };
}

describe("To-do's calendar", () => {
  test("lists open note tasks due in the range", async () => {
    const { t, noteId } = await setup();
    const tasks = await t.query(internal.global.todo_link.noteCalendarFor, { ownerId: "owner", from: "2099-03-01", to: "2099-03-31" });
    expect(tasks).toEqual([{ noteId, noteTitle: "Garden", entryId: "t1", title: "Buy seeds", dueDate: "2099-03-04", dueTime: "09:30", priority: "none" }]);
  });

  test("lists a note's tasks not yet in To-do for its list, done or not", async () => {
    const { t, noteId } = await setup();
    // Without a list they go to To-do's inbox.
    const unlinked = await t.query(internal.global.todo_link.noteListTasksFor, { ownerId: "owner" });
    expect(unlinked.map(task => [task.entryId, task.listId])).toEqual([["t1", ""], ["t3", ""], ["t4", ""]]);
    await t.run(async (ctx) => {
      const note = (await ctx.db.get("notes", noteId))!;
      await ctx.db.patch("notes", noteId, { templateValues: {
        ...note.templateValues, "todo:workspaceId": "w1", "todo:workspaceTitle": "Home", "todo:listId": "l1", "todo:listTitle": "Garden",
        "t4:completed": "Yes", "t4:priority": "high", "t4:subtasks": "s1", s1: "Dig",
      } });
    });
    const tasks = await t.query(internal.global.todo_link.noteListTasksFor, { ownerId: "owner" });
    expect(tasks.map(task => [task.entryId, task.listId, task.completed])).toEqual([["t1", "l1", false], ["t3", "l1", false], ["t4", "l1", true]]);
    expect(tasks[2]).toMatchObject({ noteTitle: "Garden", title: "Someday", priority: "high", subtasks: 1 });
  });

  test("moves a task and its reminders, and takes it off the calendar", async () => {
    const { t, noteId } = await setup();
    const values = async () => (await t.run((ctx) => ctx.db.get("notes", noteId)))?.templateValues ?? {};
    await t.mutation(internal.global.todo_link.rescheduleEntry, { ownerId: "owner", noteId, entryId: "t1", dueDate: "2099-03-06", dueTime: "09:30" });
    expect(await values()).toMatchObject({ "t1:dueDate": "2099-03-06", "t1:dueTime": "09:30", "t1:reminders": JSON.stringify([reminder + 2 * 86_400_000]) });

    await t.mutation(internal.global.todo_link.rescheduleEntry, { ownerId: "owner", noteId, entryId: "t1", dueDate: "", dueTime: "" });
    expect((await values())["t1:dueDate"]).toBeUndefined();

    await expect(
      t.mutation(internal.global.todo_link.rescheduleEntry, { ownerId: "someone-else", noteId, entryId: "t1", dueDate: "2099-03-06", dueTime: "" }),
    ).rejects.toThrow();
    await expect(
      t.mutation(internal.global.todo_link.rescheduleEntry, { ownerId: "owner", noteId, entryId: "t2", dueDate: "2099-03-06", dueTime: "" }),
    ).rejects.toThrow();
  });
});

describe("the mirrored To-do calendar", () => {
  const todo = (title: string) => ({
    id: title, title, dueDate: "2099-03-04", dueTime: "", priority: "none" as const, workspaceTitle: "", listTitle: "", recurring: false,
  });

  test("keeps the newest snapshot, even when an older one arrives late", async () => {
    const { t } = await setup();
    const store = (title: string, takenAt: number) =>
      t.mutation(internal.global.todo_calendar.storeTodoCalendar, { ownerId: "owner", todos: [todo(title)], takenAt });
    await store("newer", 2);
    await store("older", 1);
    const snapshot = await t.run((ctx) => ctx.db.query("todoCalendars").withIndex("by_ownerId", (q) => q.eq("ownerId", "owner")).unique());
    expect(snapshot).toMatchObject({ todos: [todo("newer")], syncedAt: 2 });
  });

  test("a brainstorming change queues one push to To-do, only when connected", async () => {
    const { t, noteId } = await setup();
    const link = () => t.run((ctx) => ctx.db.query("todoLinks").withIndex("by_ownerId", (q) => q.eq("ownerId", "owner")).unique());
    const move = (dueDate: string) =>
      t.mutation(internal.global.todo_link.rescheduleEntry, { ownerId: "owner", noteId, entryId: "t1", dueDate, dueTime: "" });

    await move("2099-03-05");
    expect(await link()).toBeNull();

    await t.run((ctx) => ctx.db.insert("todoLinks", { ownerId: "owner", todoToken: "token", notesTokenHash: "hash", connectedAt: 1 }));
    await move("2099-03-06");
    const queued = (await link())?.calendarPushId;
    expect(queued).toBeDefined();
    await move("2099-03-07");
    expect((await link())?.calendarPushId).toBe(queued);
  });

  test("calendarTodos fills what an older To-do leaves out", () => {
    expect(calendarTodos([{ id: "a", title: "A", dueDate: "2099-03-04" }])).toEqual([
      { id: "a", title: "A", dueDate: "2099-03-04", dueTime: "", priority: "none", workspaceTitle: "", listTitle: "", recurring: false },
    ]);
  });
});
