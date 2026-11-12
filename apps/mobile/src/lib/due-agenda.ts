import { useAction, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { format, parse } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { api } from "@convex/_generated/api";
import { brainstorming, entryValues, followDue, readLink, readTasks, type Priority } from "@/lib/templates/brainstorming";
import { useTheme } from "./theme";
import { showError } from "./ui-state";
import { isLive, useWorkspace } from "./workspace";

type Due = { dueDate: string; dueTime: string };

/** Something else due on the calendar, which can be moved or taken off it. */
export type AgendaItem = {
  id: string;
  title: string;
  date: Date;
  hasTime: boolean;
  /** Where it lives and goes, e.g. "High · To-do · Home › Errands". */
  source: string;
  /** Priority ink down the row's edge; none leaves it plain. */
  accent?: string;
  /** The note it lives in, to open; To-do's items have none. */
  noteId?: string;
};
export type Agenda = {
  items: AgendaItem[];
  onMove: (item: AgendaItem, day: Date) => void;
  onClear: (item: AgendaItem) => void;
  /** Ticks it off; it then leaves the calendar. */
  onComplete: (item: AgendaItem) => void;
};

const TODO = "todo:";
const PRIORITY_LABEL: Record<Priority, string> = { none: "", low: "Low", medium: "Medium", high: "High" };
const dueAt = ({ dueDate, dueTime }: Due) => parse(`${dueDate} ${dueTime || "00:00"}`, "yyyy-MM-dd HH:mm", new Date());
const details = (priority: Priority | undefined, ...parts: string[]) => [priority && PRIORITY_LABEL[priority], ...parts].filter(Boolean).join(" · ");

/**
 * What else is due, as the web's due-date calendar lists it: every live
 * brainstorming note's unsent dated tasks (but `taskId` itself) and the To-do
 * app's open todos. Moving or clearing one writes to wherever it lives.
 */
export function useDueAgenda(noteId: string, taskId: string): Agenda {
  const theme = useTheme();
  const { notes, folders, actions } = useWorkspace();
  const connection = useQuery(api.global.queries.todoConnection);
  const todoCalendar = useTodoCalendar(Boolean(connection));
  const ink: Record<Priority, string | undefined> = { none: undefined, low: theme.ring, medium: theme.ochre, high: theme.accent };

  const open = Object.values(notes)
    .filter((note) => !note.deleted && note.templateKey === brainstorming.key && isLive(folders, note.folderId))
    .flatMap((note) =>
      readTasks(note.templateValues)
        .filter((task) => !task.transferred && !task.completed)
        .map((task) => ({ note, task, link: readLink(note.templateValues) })),
    );
  const tasks = open.filter(({ note, task }) => task.dueDate && !(note.id === noteId && task.id === taskId));
  // Open tasks' open subtasks with a day of their own.
  const subtasks = open.flatMap(({ note, task }) =>
    task.subtasks
      .filter((subtask) => subtask.dueDate && !subtask.completed && subtask.id !== taskId)
      .map((subtask) => ({ note, parent: task, subtask })),
  );

  function apply(id: string, due: (entry: Due) => Due) {
    const todo = id.startsWith(TODO) && todoCalendar.todos.find((entry) => TODO + entry.id === id);
    if (todo) return todoCalendar.reschedule(todo, due(todo));
    const entry = tasks.find(({ note, task }) => `${note.id}:${task.id}` === id);
    if (entry) {
      const next = due(entry.task);
      // Without a due date there is nothing to repeat from.
      const values = entryValues(entry.task.id, followDue(entry.task, next.dueDate ? next : { ...next, recurrence: undefined }));
      return void actions.updateNoteTemplateValues(entry.note.id, values).catch(showError);
    }
    const part = subtasks.find(({ note, subtask }) => `${note.id}:${subtask.id}` === id);
    if (part)
      actions
        .updateNoteTemplateValues(part.note.id, entryValues(part.subtask.id, followDue(part.subtask, due(part.subtask))))
        .catch(showError);
  }

  function complete(id: string) {
    const todo = id.startsWith(TODO) && todoCalendar.todos.find((entry) => TODO + entry.id === id);
    if (todo) return void todoCalendar.complete(todo);
    const [owner, entryId] = id.split(":");
    if (owner && entryId) actions.updateNoteTemplateValues(owner, entryValues(entryId, { completed: true })).catch(showError);
  }

  return {
    items: [
      ...tasks.map(({ note, task, link }) => ({
        id: `${note.id}:${task.id}`,
        title: task.title || "Untitled task",
        date: dueAt(task),
        hasTime: Boolean(task.dueTime),
        source: details(
          task.priority,
          note.id === noteId ? "This note" : `Notes · ${note.title || "Untitled"}`,
          link ? `${link.workspaceTitle} › ${link.listTitle}` : "No To-do list yet",
        ),
        accent: ink[task.priority],
        noteId: note.id,
      })),
      ...subtasks.map(({ note, parent, subtask }) => ({
        id: `${note.id}:${subtask.id}`,
        title: subtask.title || "Untitled subtask",
        date: dueAt(subtask),
        hasTime: Boolean(subtask.dueTime),
        source: details(
          subtask.priority,
          `↳ ${parent.title || "Untitled task"}`,
          note.id === noteId ? "This note" : `Notes · ${note.title || "Untitled"}`,
        ),
        accent: ink[subtask.priority],
        noteId: note.id,
      })),
      ...todoCalendar.todos.map((todo) => ({
        id: TODO + todo.id,
        title: todo.title,
        date: dueAt(todo),
        hasTime: Boolean(todo.dueTime),
        source: details(
          todo.priority,
          todo.parentId ? `↳ ${todo.parentTitle || "A todo"}` : "",
          "To-do",
          todo.workspaceTitle && todo.listTitle ? `${todo.workspaceTitle} › ${todo.listTitle}` : todo.listTitle || "Inbox",
        ),
        accent: ink[todo.priority],
      })),
    ],
    onComplete: (item) => complete(item.id),
    onMove: (item, day) =>
      apply(item.id, (entry) => {
        const due = { dueDate: format(day, "yyyy-MM-dd"), dueTime: entry.dueTime };
        // A time already gone on the new day falls away, leaving the day.
        return due.dueTime && dueAt(due) < new Date() ? { ...due, dueTime: "" } : due;
      }),
    onClear: (item) => apply(item.id, () => ({ dueDate: "", dueTime: "" })),
  };
}

type CalendarTodo = NonNullable<FunctionReturnType<typeof api.note.queries.todoCalendar>>["todos"][number];

/**
 * The To-do app's open todos, live, as the web's useTodoCalendar keeps them:
 * moves show at once, until the snapshot that includes them arrives.
 */
function useTodoCalendar(connected: boolean) {
  const snapshot = useQuery(api.note.queries.todoCalendar, connected ? {} : "skip");
  const fill = useAction(api.note.actions.syncTodoCalendar);
  const move = useAction(api.note.actions.rescheduleTodo);
  const tick = useAction(api.note.actions.completeTodo);
  // Ticked off since the snapshot: hidden until To-do's next one leaves them out.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const filled = useRef(false);
  const [moves, setMoves] = useState<{ after: number; due: Record<string, Due> }>({ after: 0, due: {} });

  // A connection made before snapshots existed fills its first one here.
  useEffect(() => {
    if (!connected || snapshot !== null || filled.current) return;
    filled.current = true;
    fill().catch(() => undefined);
  }, [connected, snapshot, fill]);

  const syncedAt = snapshot?.syncedAt ?? 0;
  const moved = syncedAt > moves.after ? {} : moves.due;
  const todos = connected
    ? (snapshot?.todos ?? []).flatMap((todo) => {
        if (ticked.has(todo.id)) return [];
        const due = moved[todo.id];
        return !due ? [todo] : due.dueDate ? [{ ...todo, ...due }] : [];
      })
    : [];

  async function reschedule(todo: CalendarTodo, due: Due) {
    setMoves({ after: syncedAt, due: { ...moved, [todo.id]: due } });
    try {
      await move({ todoId: todo.id, ...due });
    } catch (error) {
      setMoves((current) => ({ ...current, due: Object.fromEntries(Object.entries(current.due).filter(([id]) => id !== todo.id)) }));
      showError(error);
    }
  }

  async function complete(todo: CalendarTodo) {
    setTicked((current) => new Set(current).add(todo.id));
    try {
      await tick({ id: todo.id, completed: true });
    } catch (error) {
      setTicked((current) => {
        const next = new Set(current);
        next.delete(todo.id);
        return next;
      });
      showError(error);
    }
  }

  return { todos, reschedule, complete };
}
