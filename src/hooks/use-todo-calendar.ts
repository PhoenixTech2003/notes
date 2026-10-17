"use client";

import { useAction } from "convex/react";
import { useEffect, useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { addMonths, endOfMonth, format, startOfMonth, subMonths } from "date-fns";
import { api } from "../../convex/_generated/api";
import { toast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/error-message";

export type CalendarTodo = FunctionReturnType<typeof api.note.actions.todoCalendar>[number];

const day = (date: Date) => format(date, "yyyy-MM-dd");

/**
 * The To-do app's open todos due from last month to a year ahead, for the
 * due-date calendar, and moving them to another day. Empty until To-do is
 * connected; the calendar works without them if To-do can't be reached.
 */
export function useTodoCalendar(connected: boolean) {
  const load = useAction(api.note.actions.todoCalendar);
  const move = useAction(api.note.actions.rescheduleTodo);
  const [todos, setTodos] = useState<CalendarTodo[]>([]);

  function refresh() {
    if (!connected) return;
    const now = new Date();
    load({ from: day(startOfMonth(subMonths(now, 1))), to: day(endOfMonth(addMonths(now, 12))) })
      .then(setTodos)
      .catch(() => undefined);
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps -- load once To-do is connected; the calendar refreshes as it opens
  useEffect(refresh, [connected]);

  async function reschedule(todo: CalendarTodo, due: { dueDate: string; dueTime: string }) {
    // Shown at once; a todo taken off the calendar drops out of the list.
    setTodos((current) => current.flatMap((entry) => (entry.id !== todo.id ? [entry] : due.dueDate ? [{ ...entry, ...due }] : [])));
    try {
      await move({ todoId: todo.id, ...due });
    } catch (cause) {
      toast.add({ type: "error", title: "Unable to move this To-do task", description: errorMessage(cause) });
    }
    refresh();
  }

  return { todos: connected ? todos : [], refresh, reschedule };
}
