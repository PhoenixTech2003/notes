"use client";

import { useAction, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { toast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/error-message";

export type CalendarTodo = NonNullable<FunctionReturnType<typeof api.note.queries.todoCalendar>>["todos"][number];
type Due = { dueDate: string; dueTime: string };

/**
 * The To-do app's open todos for the due-date calendar, live: To-do sends a
 * fresh snapshot after every change. Moves show at once, until the snapshot
 * that includes them arrives. Empty until To-do is connected.
 */
export function useTodoCalendar(connected: boolean) {
  const snapshot = useQuery(api.note.queries.todoCalendar, connected ? {} : "skip");
  const fill = useAction(api.note.actions.syncTodoCalendar);
  const move = useAction(api.note.actions.rescheduleTodo);
  const tick = useAction(api.note.actions.completeTodo);
  // Ticked off since the snapshot: hidden until To-do's next one leaves them out.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const filled = useRef(false);
  // Moves made since the snapshot taken at `after`.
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
    } catch (cause) {
      setMoves((current) => ({ ...current, due: Object.fromEntries(Object.entries(current.due).filter(([id]) => id !== todo.id)) }));
      toast.add({ type: "error", title: "Unable to move this To-do task", description: errorMessage(cause) });
    }
  }

  async function complete(todo: CalendarTodo) {
    setTicked((current) => new Set(current).add(todo.id));
    try {
      await tick({ id: todo.id, completed: true });
    } catch (cause) {
      setTicked((current) => {
        const next = new Set(current);
        next.delete(todo.id);
        return next;
      });
      toast.add({ type: "error", title: "Unable to tick this To-do task off", description: errorMessage(cause) });
    }
  }

  return { todos, reschedule, complete };
}
