/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";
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
    expect(tasks).toEqual([{ noteId, noteTitle: "Garden", entryId: "t1", title: "Buy seeds", dueDate: "2099-03-04", dueTime: "09:30" }]);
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
