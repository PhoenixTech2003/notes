import { parseRecurrence, type RecurrenceRule } from "@/lib/todo/recurrence";
import { parseReminders, reminderChoices, resolveReminders } from "@/lib/todo/reminders";
import type { TasksTemplate } from "./types";

/** Ideas written down as tasks, ready to hand over to the To-do app. */
export const brainstorming: TasksTemplate = {
  kind: "tasks",
  key: "brainstorming",
  name: "Brainstorming",
  description:
    "Write ideas down as to-do tasks with due dates, reminders, repeats, priorities and subtasks, ready to send to the To-do app.",
  title: () => "",
};

/** The To-do app's priorities, in the order its form offers them. */
export const PRIORITIES = ["none", "low", "medium", "high"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** What the To-do app's todos and subtasks both carry. */
type Entry = {
  id: string;
  title: string;
  description: string;
  /** `yyyy-MM-dd`, or "" for no due date. */
  dueDate: string;
  /** `HH:mm`, or "" for a day without a time. */
  dueTime: string;
  /** Push reminder moments, epoch ms ascending. */
  reminders: number[];
};

/** A To-do app `subTasks` row, minus what the server owns. */
export type Subtask = Entry & { completed: boolean; priority: Priority };

/** A To-do app `todos` row and its subtasks, minus what the server owns. */
export type Task = Entry & {
  recurrence?: RecurrenceRule;
  priority: Priority;
  subtasks: Subtask[];
  /** The To-do app owns the task once it is sent; Notes mirrors completion. */
  transferred: boolean;
  completed: boolean;
};

export type SubtaskChanges = Partial<Omit<Subtask, "id">>;
export type TaskChanges = Partial<Omit<Task, "id" | "subtasks" | "transferred" | "completed">>;

/** The To-do list a note sends its tasks to. The server reads the same keys. */
export type TodoListLink = { workspaceId: string; workspaceTitle: string; listId: string; listTitle: string };
const LINK_KEYS: Record<keyof TodoListLink, string> = {
  workspaceId: "todo:workspaceId",
  workspaceTitle: "todo:workspaceTitle",
  listId: "todo:listId",
  listTitle: "todo:listTitle",
};
export function readLink(values: Record<string, string>): TodoListLink | null {
  const link = { workspaceId: "", workspaceTitle: "", listId: "", listTitle: "" };
  for (const field of Object.keys(LINK_KEYS) as (keyof TodoListLink)[]) link[field] = values[LINK_KEYS[field]] ?? "";
  return link.workspaceId && link.listId ? link : null;
}
export const linkValues = (link: TodoListLink): Record<string, string> =>
  Object.fromEntries((Object.keys(LINK_KEYS) as (keyof TodoListLink)[]).map((field) => [LINK_KEYS[field], link[field]]));

/**
 * Entries live in the note's template values: titles under the entry's id, so
 * they are the searchable answers, and everything else under `id:field`
 * settings keys. Lists of ids are space-separated, in order.
 */
const ORDER_KEY = "tasks:order";
const DONE = "Yes";
const FIELDS = ["description", "dueDate", "dueTime", "reminders", "recurrence", "priority", "completed", "subtasks", "transfer", "createdAt"] as const;
const key = (id: string, field?: (typeof FIELDS)[number]) => (field ? `${id}:${field}` : id);
const ids = (list: string | undefined) => (list ?? "").split(" ").filter(Boolean);

export const newId = (prefix: string) => `${prefix}${crypto.randomUUID().slice(0, 8)}`;

function readEntry(id: string, values: Record<string, string>): Entry {
  return {
    id,
    title: values[key(id)] ?? "",
    description: values[key(id, "description")] ?? "",
    dueDate: values[key(id, "dueDate")] ?? "",
    dueTime: values[key(id, "dueTime")] ?? "",
    reminders: parseReminders(values[key(id, "reminders")]),
  };
}

const readPriority = (id: string, values: Record<string, string>): Priority =>
  PRIORITIES.find((option) => option === values[key(id, "priority")]) ?? "none";

export function readTasks(values: Record<string, string>): Task[] {
  return ids(values[ORDER_KEY]).map((id) => {
    return {
      ...readEntry(id, values),
      recurrence: parseRecurrence(values[key(id, "recurrence")]),
      priority: readPriority(id, values),
      transferred: !!values[key(id, "transfer")],
      completed: values[key(id, "completed")] === DONE,
      subtasks: ids(values[key(id, "subtasks")]).map((subtaskId) => ({
        ...readEntry(subtaskId, values),
        completed: values[key(subtaskId, "completed")] === DONE,
        priority: readPriority(subtaskId, values),
      })),
    };
  });
}

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2, none: 3 };

/**
 * Subtasks as the To-do app lists them: open ones first, then highest
 * priority, then earliest due, undated last. Their stored order is kept.
 */
export function sortSubtasks(subtasks: Subtask[]): Subtask[] {
  const due = (subtask: Subtask) => (subtask.dueDate ? `${subtask.dueDate} ${subtask.dueTime || "99:99"}` : "\uffff");
  return [...subtasks].sort(
    (a, b) =>
      Number(a.completed) - Number(b.completed) ||
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
      due(a).localeCompare(due(b)),
  );
}

/**
 * When the due moment moves, reminders set relative to it move with it, as
 * they do in the To-do app's form.
 */
export function followDue<C extends SubtaskChanges | TaskChanges>(entry: Entry, changes: C): C {
  if (changes.reminders || !entry.reminders.length || (changes.dueDate === undefined && changes.dueTime === undefined)) return changes;
  const choices = reminderChoices(entry.reminders, entry.dueDate, entry.dueTime);
  return { ...changes, reminders: resolveReminders(choices, changes.dueDate ?? entry.dueDate, changes.dueTime ?? entry.dueTime) };
}

/** Changes that write `changes` to an entry. An empty value clears a field. */
export function entryValues(id: string, changes: SubtaskChanges | TaskChanges): Record<string, string> {
  return Object.fromEntries(
    Object.entries(changes).map(([field, value]) => [
      field === "title" ? key(id) : `${id}:${field}`,
      field === "completed"
        ? (value ? DONE : "")
        : field === "recurrence" || field === "reminders"
          ? (value && (!Array.isArray(value) || value.length) ? JSON.stringify(value) : "")
          : String(value ?? ""),
    ]),
  );
}

const clearEntry = (id: string) => ({ [key(id)]: "", ...Object.fromEntries(FIELDS.map((field) => [key(id, field), ""])) });

export function addTaskValues(tasks: Task[], changes: TaskChanges, id = newId("t")): Record<string, string> {
  return {
    [ORDER_KEY]: [...tasks.map((task) => task.id), id].join(" "),
    // When the idea was written down, for the To-do plan's oldest-first tie-break.
    [key(id, "createdAt")]: String(Date.now()),
    ...entryValues(id, changes),
  };
}

export function removeTaskValues(tasks: Task[], task: Task): Record<string, string> {
  return {
    ...Object.assign({}, ...task.subtasks.map((subtask) => clearEntry(subtask.id))),
    ...clearEntry(task.id),
    [ORDER_KEY]: tasks.filter((other) => other.id !== task.id).map((other) => other.id).join(" "),
  };
}

export function addSubtaskValues(task: Task, changes: SubtaskChanges): Record<string, string> {
  const id = newId("s");
  return { [key(task.id, "subtasks")]: [...task.subtasks.map((subtask) => subtask.id), id].join(" "), ...entryValues(id, changes) };
}

export function removeSubtaskValues(task: Task, subtask: Subtask): Record<string, string> {
  return {
    ...clearEntry(subtask.id),
    [key(task.id, "subtasks")]: task.subtasks.filter((other) => other.id !== subtask.id).map((other) => other.id).join(" "),
  };
}

/**
 * Moves a task and its subtasks from one note's values to another's, at
 * `index` in its order or at the end. Undo is the same move back.
 */
export function moveTaskValues(from: Record<string, string>, to: Record<string, string>, id: string, index?: number) {
  const entryIds = [id, ...ids(from[key(id, "subtasks")])];
  const moved = Object.fromEntries(
    Object.entries(from).filter(([field]) => entryIds.some((entry) => field === entry || field.startsWith(`${entry}:`))),
  );
  const order = ids(to[ORDER_KEY]).filter((other) => other !== id);
  order.splice(index ?? order.length, 0, id);
  return {
    from: {
      ...Object.fromEntries(Object.keys(moved).map((field) => [field, ""])),
      [ORDER_KEY]: ids(from[ORDER_KEY]).filter((other) => other !== id).join(" "),
    },
    to: { ...moved, [ORDER_KEY]: order.join(" ") },
  };
}
