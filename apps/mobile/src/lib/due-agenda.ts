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
};
export type Agenda = {
  items: AgendaItem[];
  onMove: (item: AgendaItem, day: Date) => void;
  onClear: (item: AgendaItem) => void;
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

  const tasks = Object.values(notes)
    .filter((note) => !note.deleted && note.templateKey === brainstorming.key && isLive(folders, note.folderId))
    .flatMap((note) =>
      readTasks(note.templateValues)
        .filter((task) => !task.transferred && task.dueDate && !(note.id === noteId && task.id === taskId))
        .map((task) => ({ note, task, link: readLink(note.templateValues) })),
    );

  function apply(id: string, due: (entry: Due) => Due) {
    const todo = id.startsWith(TODO) && todoCalendar.todos.find((entry) => TODO + entry.id === id);
    if (todo) return todoCalendar.reschedule(todo, due(todo));
    const entry = tasks.find(({ note, task }) => `${note.id}:${task.id}` === id);
    if (!entry) return;
    const next = due(entry.task);
    // Without a due date there is nothing to repeat from.
    const values = entryValues(entry.task.id, followDue(entry.task, next.dueDate ? next : { ...next, recurrence: undefined }));
    actions.updateNoteTemplateValues(entry.note.id, values).catch(showError);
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
      })),
      ...todoCalendar.todos.map((todo) => ({
        id: TODO + todo.id,
        title: todo.title,
        date: dueAt(todo),
        hasTime: Boolean(todo.dueTime),
        source: details(todo.priority, "To-do", todo.workspaceTitle && todo.listTitle ? `${todo.workspaceTitle} › ${todo.listTitle}` : todo.listTitle || "Inbox"),
        accent: ink[todo.priority],
      })),
    ],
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

  return { todos, reschedule };
}
