import { describe, expect, test } from "vitest";
import { openTasks, readLink } from "../../../convex/global/todo_link";
import { addSubtaskValues, addTaskValues, entryValues, linkValues, moveTaskValues, readTasks } from "./brainstorming";

/** Builds a note's values the way the brainstorm page writes them. */
function brainstorm() {
  let values: Record<string, string> = {};
  const apply = (patch: Record<string, string>) => {
    values = { ...values, ...patch };
    for (const [key, value] of Object.entries(patch)) if (value === "") delete values[key];
  };
  apply(addTaskValues(readTasks(values), { title: "Draft the proposal", priority: "high", dueDate: "2026-10-20" }));
  apply(addTaskValues(readTasks(values), { title: "Book flights", recurrence: { freq: "weekly", interval: 1 } }));
  const [first] = readTasks(values);
  apply(addSubtaskValues(first, { title: "Outline", completed: true }));
  return { values: () => values, apply };
}

describe("openTasks", () => {
  test("reads tasks as the To-do app takes them", () => {
    const note = brainstorm();
    const [proposal, flights] = openTasks(note.values());
    expect(proposal).toMatchObject({
      title: "Draft the proposal", priority: "high", dueDate: "2026-10-20",
      subtasks: [{ title: "Outline", completed: true }],
    });
    expect(proposal.createdAt).toEqual(expect.any(Number));
    expect(flights).toMatchObject({ title: "Book flights", priority: "none", recurrence: { freq: "weekly", interval: 1 } });
  });

  test("leaves out transferred and untitled tasks", () => {
    const note = brainstorm();
    const [proposal] = readTasks(note.values());
    note.apply({ [`${proposal.id}:transfer`]: "notes:x" });
    note.apply(addTaskValues(readTasks(note.values()), {}));
    expect(openTasks(note.values()).map((task) => task.title)).toEqual(["Book flights"]);
    expect(readTasks(note.values())[0]).toMatchObject({ transferred: true, completed: false });
  });

  test("shares the list link keys with the brainstorm page", () => {
    const link = { workspaceId: "w1", workspaceTitle: "Work", listId: "l1", listTitle: "Ideas" };
    expect(readLink(linkValues(link))).toEqual(link);
    expect(readLink(entryValues("t1", { title: "x" }))).toBeNull();
  });
});

describe("moveTaskValues", () => {
  test("moves a task and its subtasks to the end of another note, and back", () => {
    const source = brainstorm();
    const target = brainstorm();
    const [proposal] = readTasks(source.values());
    const before = source.values();
    const move = moveTaskValues(source.values(), target.values(), proposal.id);
    source.apply(move.from);
    target.apply(move.to);
    expect(readTasks(source.values()).map((task) => task.title)).toEqual(["Book flights"]);
    expect(Object.keys(source.values()).some((field) => field.startsWith(proposal.id) || field.startsWith(proposal.subtasks[0].id))).toBe(false);
    expect(readTasks(target.values()).map((task) => task.title)).toEqual(["Draft the proposal", "Book flights", "Draft the proposal"]);
    expect(readTasks(target.values())[2]).toEqual(proposal);

    const undo = moveTaskValues(target.values(), source.values(), proposal.id, 0);
    target.apply(undo.from);
    source.apply(undo.to);
    expect(source.values()).toEqual(before);
    expect(readTasks(target.values())).toHaveLength(2);
  });
});
