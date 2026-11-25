"use client";

import { useRef, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { useValue } from "@legendapp/state/react";
import { ArrowUpIcon, LinkIcon, Maximize2Icon, Minimize2Icon, SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useConnectTodo } from "@/hooks/use-connect-todo";
import { useTodoCalendar } from "@/hooks/use-todo-calendar";
import { errorMessage } from "@/lib/error-message";
import {
  addSubtaskValues,
  brainstorming,
  addTaskValues,
  entryValues,
  followDue,
  linkValues,
  moveTaskValues,
  newId,
  readLink,
  readTasks,
  removeSubtaskValues,
  removeTaskValues,
  type Task,
} from "@/lib/templates/brainstorming";
import { ItemActionsMenu } from "../../../../_components/item-actions-menu";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { useWorkspace } from "../../../../_components/workspace-provider";
import { api } from "../../../../../../convex/_generated/api";
import { BrainstormEntry } from "./brainstorm-entry";
import type { MoveTarget } from "./brainstorm-move";
import { DueAgendaContext, type NoteTask } from "./brainstorm-entry-fields";
import { TodoDestination } from "./todo-destination";

/**
 * A brainstorming note: ideas written down as To-do app tasks, each a card
 * on the note's sheet that minimizes to a line or maximizes to its fields. Tasks sync as note template values and go to
 * the To-do app all at once or one card at a time.
 */
export function BrainstormPage({ noteId }: { noteId: string }) {
  const { store, updateNote, updateNoteTemplateValues } = useWorkspace();
  const note = useValue(store.notes$[noteId]);
  const trail = useValue(() => store.getTrail(note.folderId));
  const error = useValue(store.errors$[noteId]);
  const syncing = useValue(() => store.inFlight$.get() > 0 || store.unsynced$.get());
  const online = useValue(store.online$);
  const tasks = readTasks(note.templateValues);
  // A note without tasks shows a blank first card, saved once something is written on it.
  const [draft] = useState<Task>(() => ({ id: newId("t"), title: "", description: "", dueDate: "", dueTime: "", reminders: [], priority: "none", subtasks: [], transferred: false, completed: false }));
  const cards = tasks.length ? tasks : [draft];
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set(cards[0].transferred ? [] : [cards[0].id]));
  const editable = tasks.filter((task) => !task.transferred);
  const allOpen = editable.length > 0 && editable.every((task) => openIds.has(task.id));
  const unsent = editable.filter((task) => task.title).length;
  const link = readLink(note.templateValues);
  const otherNotes = useValue(() =>
    Object.values(store.notes$.get()).filter(
      (other) => other.id !== noteId && !other.deleted && other.templateKey === brainstorming.key && store.getTrail(other.folderId).length,
    ),
  );
  const moveTargets = otherNotes.map((other): MoveTarget => ({
    noteId: other.id,
    title: other.title,
    trail: store.getTrail(other.folderId).map((folder) => folder.name).join(" › "),
  }));
  // Tasks still in every other brainstorming note, for the due-date calendar.
  const otherTasks = otherNotes.flatMap((other) =>
    readTasks(other.templateValues)
      // Dated, or with a dated subtask.
      .filter((task) => !task.transferred && (task.dueDate || task.subtasks.some((subtask) => subtask.dueDate)))
      .map((task): NoteTask => ({ noteId: other.id, noteTitle: other.title, link: readLink(other.templateValues), task })),
  );
  const agendaTasks = [...editable.map((task): NoteTask => ({ noteId, noteTitle: note.title, link, task })), ...otherTasks];
  const connection = useQuery(api.global.queries.todoConnection);
  const { connect, connecting } = useConnectTodo();
  const todoCalendar = useTodoCalendar(Boolean(connection));
  const send = useAction(api.note.actions.sendToTodo);
  // "all", or the one task being sent.
  const [sending, setSending] = useState<string | null>(null);
  // The server sends what it holds, so wait until this device has synced.
  const canSend = Boolean(connection && link) && !sending && !syncing && online;
  const [nextLine, setNextLine] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  /** Adds the composer's line as a task: opened to fill in, or with `stay`, left shut for the next idea. */
  function addNextLine(stay: boolean) {
    const title = nextLine.trim();
    if (!title) return;
    const id = newId("t");
    save(addTaskValues(tasks, { title }, id));
    setNextLine("");
    if (!stay) setOpen(id, true);
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }));
  }

  function save(values: Record<string, string>) {
    if (!tasks.length) values = { ...addTaskValues(tasks, {}, draft.id), ...values };
    updateNoteTemplateValues(noteId, values).catch((cause: unknown) =>
      store.errors$[noteId].set(cause instanceof Error ? cause.message : "Unable to save this change."),
    );
  }

  function setOpen(id: string, open: boolean) {
    setOpenIds((current) => {
      const next = new Set(current);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function reschedule({ noteId: owner, task }: NoteTask, due: { dueDate: string; dueTime: string }) {
    // Without a due date there is nothing to repeat from.
    const values = entryValues(task.id, followDue(task, due.dueDate ? due : { ...due, recurrence: undefined }));
    if (owner === noteId) return save(values);
    updateNoteTemplateValues(owner, values).catch((cause: unknown) =>
      toast.add({ type: "error", title: "Unable to move this task", description: errorMessage(cause) }),
    );
  }

  /** Moves a task between notes: written to the target first, so a failure never loses it. */
  async function move(fromId: string, toId: string, taskId: string, index?: number) {
    const values = (id: string) => store.notes$[id].peek()?.templateValues ?? {};
    const { from, to } = moveTaskValues(values(fromId), values(toId), taskId, index);
    await updateNoteTemplateValues(toId, to);
    await updateNoteTemplateValues(fromId, from);
  }

  function moveTask(task: Task, toId: string) {
    const index = tasks.findIndex((other) => other.id === task.id);
    const target = store.notes$[toId].peek()?.title || "Untitled";
    move(noteId, toId, task.id)
      .then(() =>
        toast.add({
          title: `Moved to ${target}`,
          description: task.title || undefined,
          actionProps: {
            children: "Undo",
            onClick: () =>
              void move(toId, noteId, task.id, index).catch((cause: unknown) =>
                toast.add({ type: "error", title: "Unable to undo the move", description: errorMessage(cause) }),
              ),
          },
        }),
      )
      .catch((cause: unknown) => toast.add({ type: "error", title: "Unable to move this task", description: errorMessage(cause) }));
  }

  function rename(title: string) {
    const next = title.trim();
    if (next !== note.title) void updateNote(noteId, { title: next });
  }

  /** Sends every open task, or just `task`. */
  async function sendToTodo(task?: Task) {
    setSending(task?.id ?? "all");
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const count = await send({ noteId, timeZone, ...(task ? { entryId: task.id } : {}) });
      const where = link ? `${link.workspaceTitle} › ${link.listTitle}` : "To-do";
      toast.add(task
        ? { title: "Sent to To-do", description: `${task.title} is in ${where}.` }
        : { title: count === 1 ? "Sent 1 task to To-do" : `Sent ${count} tasks to To-do`, description: `They’re in ${where}.` });
    } catch (cause) {
      toast.add({ type: "error", title: "Unable to send to To-do", description: errorMessage(cause) });
    } finally {
      setSending(null);
    }
  }

  return (
    <>
      <WorkspaceHeader trail={trail} current={note.title || "Untitled"}>
        <span role="status" className="mr-1 text-xs text-muted-foreground">
          {error ? "Sync needs attention" : !online ? "Saved on this device" : syncing ? "Saved locally · syncing…" : "Synced"}
        </span>
        {connection === null ? (
          <Button variant="outline" size="sm" disabled={connecting} onClick={() => void connect()}>
            <LinkIcon data-icon="inline-start" />
            Connect To-do
          </Button>
        ) : connection ? (
          <>
            <TodoDestination link={link} onChange={(next) => save(linkValues(next))} />
            <Button
              variant="outline"
              size="sm"
              disabled={!canSend || !unsent}
              title={!link ? "Choose a To-do list first" : syncing ? "Waiting for this note to sync" : undefined}
              onClick={() => void sendToTodo()}
            >
              <SendIcon data-icon="inline-start" />
              {sending === "all" ? "Sending…" : unsent ? `Send ${unsent} to To-do` : "All sent"}
            </Button>
          </>
        ) : null}
        <ItemActionsMenu item={{ kind: "note", note }} align="end" trigger={<Button variant="ghost" size="icon-sm" />} />
      </WorkspaceHeader>

      {error && (
        <div role="alert" className="flex items-center gap-3 border-b px-6 py-2 text-sm text-destructive">
          <p>{error}</p>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => store.retry()}>Retry</Button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Bottom padding keeps the last card clear of the floating composer. */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-2 pt-3 pb-28 sm:px-6 sm:pt-6">
        <div className="note-sheet">
          {/* Keyed by the title so a rename from elsewhere shows up here. */}
          <Textarea
            key={note.title}
            defaultValue={note.title}
            maxLength={200}
            placeholder="Untitled"
            aria-label="Note title"
            spellCheck={false}
            rows={1}
            className="min-h-0 resize-none overflow-hidden rounded-none border-0 bg-transparent p-0 font-serif text-3xl leading-tight font-semibold tracking-tight shadow-none placeholder:text-muted-foreground/60 focus-visible:ring-0 md:text-4xl dark:bg-transparent"
            onBlur={(event) => rename(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
          />
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <p className="max-w-prose text-sm text-muted-foreground">
              One idea per card. Maximize a task to set when it’s due, when to remind you, how it repeats, how much it matters and what it breaks down into. Sent tasks live in To-do and tick off here when you finish them there.
            </p>
            {editable.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => setOpenIds(allOpen ? new Set() : new Set(editable.map((task) => task.id)))}
              >
                {allOpen ? <Minimize2Icon data-icon="inline-start" /> : <Maximize2Icon data-icon="inline-start" />}
                {allOpen ? "Minimize all" : "Maximize all"}
              </Button>
            )}
          </div>

          <DueAgendaContext
            value={{
              noteId,
              tasks: agendaTasks,
              reschedule,
              todos: todoCalendar.todos,
              rescheduleTodo: todoCalendar.reschedule,
              completeTodo: (todo) => void todoCalendar.complete(todo),
              update: (owner, values) =>
                owner === noteId
                  ? save(values)
                  : updateNoteTemplateValues(owner, values).catch((cause: unknown) =>
                      toast.add({ type: "error", title: "Unable to save this change", description: errorMessage(cause) }),
                    ),
            }}
          >
            <ol className="mt-6 flex flex-col gap-3">
              {cards.map((task) => (
                <BrainstormEntry
                  key={task.id}
                  task={task}
                  open={openIds.has(task.id)}
                  onOpenChange={(open) => setOpen(task.id, open)}
                  onChange={(changes) => save(entryValues(task.id, followDue(task, changes)))}
                  onRemove={() => tasks.length && save(removeTaskValues(tasks, task))}
                  onAddSubtask={(changes) => save(addSubtaskValues(task, changes))}
                  onUpdateSubtask={(subtask, changes) => save(entryValues(subtask.id, changes))}
                  onRemoveSubtask={(subtask) => save(removeSubtaskValues(task, subtask))}
                  moveTargets={moveTargets}
                  onMove={tasks.length ? (toId) => moveTask(task, toId) : undefined}
                  onSend={connection && link && tasks.length && task.title ? () => void sendToTodo(task) : undefined}
                  sendDisabled={!canSend}
                />
              ))}
            </ol>
          </DueAgendaContext>
        </div>
      </div>
      {/* The composer floats over the sheet's foot, like the phone's. */}
      <form
        className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-3 pb-4 sm:px-6 sm:pb-6"
        onSubmit={(event) => {
          event.preventDefault();
          addNextLine(false);
        }}
      >
        <label className="pointer-events-auto flex w-full max-w-[52rem] cursor-text items-center gap-3 rounded-full border bg-card py-2 pr-2 pl-5 shadow-lg transition-colors focus-within:border-ring/60">
          <Input
            value={nextLine}
            aria-label="New task"
            placeholder="Add a task"
            autoComplete="off"
            className="h-auto flex-1 rounded-none border-0 bg-transparent p-0 text-base shadow-none placeholder:text-muted-foreground/60 focus-visible:ring-0 md:text-base dark:bg-transparent"
            onChange={(event) => setNextLine(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              addNextLine(event.shiftKey);
            }}
          />
          <span aria-hidden className="hidden shrink-0 font-mono text-xs text-muted-foreground/40 sm:inline">
            ⏎ open · ⇧⏎ next
          </span>
          <Button type="submit" size="icon" aria-label="Add task" disabled={!nextLine.trim()} className="shrink-0 rounded-full">
            <ArrowUpIcon />
          </Button>
        </label>
      </form>
      </div>
    </>
  );
}
