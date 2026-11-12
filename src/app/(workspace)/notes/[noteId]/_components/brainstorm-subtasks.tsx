"use client";

import { useId, useState } from "react";
import { BellIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { sortSubtasks, type Priority, type Subtask, type SubtaskChanges } from "@/lib/templates/brainstorming";
import { DUE_INK, dueMark } from "@/lib/todo/due";
import { reminderChoices, resolveReminders, type ReminderChoice } from "@/lib/todo/reminders";
import { DueBand, PRIORITY_INK, PriorityBand, ReminderBand } from "./brainstorm-entry-fields";

/**
 * A task's subtasks. In the To-do app a subtask is a task in its own right:
 * a title, a note, a due date, reminders and a priority, ticked off on its
 * own, and listed the way To-do lists them.
 */
export function BrainstormSubtasks({
  subtasks,
  parentTitle,
  onAdd,
  onUpdate,
  onRemove,
}: {
  subtasks: Subtask[];
  parentTitle: string;
  onAdd: (changes: SubtaskChanges) => void;
  onUpdate: (subtask: Subtask, changes: SubtaskChanges) => void;
  onRemove: (subtask: Subtask) => void;
}) {
  // `null` writes a new subtask; a subtask edits that one.
  const [editing, setEditing] = useState<Subtask | null | undefined>(undefined);
  const done = subtasks.filter((subtask) => subtask.completed).length;

  return (
    <section className="flex flex-col border-t border-border/70 pt-2.5">
      <div className="flex items-center gap-3">
        <h3 className="w-16 shrink-0 text-xs font-medium text-muted-foreground">Subtasks</h3>
        {subtasks.length > 0 && (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {done}/{subtasks.length}
          </span>
        )}
        <Button variant="ghost" size="xs" className="ml-auto text-muted-foreground" onClick={() => setEditing(null)}>
          <PlusIcon data-icon="inline-start" />
          Add subtask
        </Button>
      </div>

      {subtasks.length ? (
        <ul className="mt-1 ml-19">
          {sortSubtasks(subtasks).map((subtask) => {
            const due = dueMark(subtask.dueDate, subtask.dueTime);
            return (
              <li key={subtask.id} className="flex items-start gap-2.5 py-1.5">
                {/* Its priority, as the stroke a task carries down its edge. */}
                <span
                  aria-hidden
                  className={`mt-0.5 h-4 w-[3px] shrink-0 rounded-full ${subtask.completed ? "opacity-30" : ""}`}
                  style={{ background: PRIORITY_INK[subtask.priority] }}
                />
                <Checkbox
                  className="mt-0.5"
                  aria-label={`${subtask.title} done`}
                  checked={subtask.completed}
                  onCheckedChange={(completed) => onUpdate(subtask, { completed })}
                />
                <button type="button" className="flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-sm text-left" onClick={() => setEditing(subtask)}>
                  <span className={`text-sm ${subtask.completed ? "text-muted-foreground line-through decoration-muted-foreground/50" : ""}`}>
                    {subtask.title}
                    {subtask.priority !== "none" && <span className="sr-only">, {subtask.priority} priority</span>}
                  </span>
                  {(subtask.description || subtask.reminders.length > 0) && (
                    <span className="flex max-w-full items-center gap-3 text-xs text-muted-foreground">
                      {subtask.description && <span className="line-clamp-1">{subtask.description}</span>}
                      {subtask.reminders.length > 0 && (
                        <span className="flex shrink-0 items-center gap-1 tabular-nums">
                          <BellIcon className="size-3" />
                          {subtask.reminders.length}
                        </span>
                      )}
                    </span>
                  )}
                </button>
                <span title={due.long} className={`w-16 shrink-0 text-right font-mono text-xs tabular-nums ${DUE_INK[due.tone]}`}>
                  {due.short}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="ml-19 py-1.5 text-sm text-muted-foreground">No subtasks yet. Break this down if it helps.</p>
      )}

      <Dialog open={editing !== undefined} onOpenChange={(open) => !open && setEditing(undefined)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit subtask" : "New subtask"}</DialogTitle>
            {parentTitle && <DialogDescription>{parentTitle}</DialogDescription>}
          </DialogHeader>
          {editing !== undefined && (
            <SubtaskForm
              subtask={editing ?? undefined}
              onSave={(changes) => {
                if (editing) onUpdate(editing, changes);
                else onAdd(changes);
                setEditing(undefined);
              }}
              onDelete={
                editing
                  ? () => {
                      onRemove(editing);
                      setEditing(undefined);
                    }
                  : undefined
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** The To-do app's subtask form: title, note, due date, reminders and priority. */
function SubtaskForm({
  subtask,
  onSave,
  onDelete,
}: {
  subtask?: Subtask;
  onSave: (changes: SubtaskChanges) => void;
  onDelete?: () => void;
}) {
  const id = useId();
  const [title, setTitle] = useState(subtask?.title ?? "");
  const [description, setDescription] = useState(subtask?.description ?? "");
  const [due, setDue] = useState({ dueDate: subtask?.dueDate ?? "", dueTime: subtask?.dueTime ?? "" });
  const [priority, setPriority] = useState<Priority>(subtask?.priority ?? "none");
  // Held relative to the due date while editing, so they follow it.
  const [reminders, setReminders] = useState<ReminderChoice[]>(() =>
    reminderChoices(subtask?.reminders ?? [], subtask?.dueDate, subtask?.dueTime),
  );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim()) return;
        onSave({
          title: title.trim(),
          description: description.trim(),
          ...due,
          priority,
          reminders: resolveReminders(reminders, due.dueDate, due.dueTime),
        });
      }}
    >
      <Field>
        <FieldLabel htmlFor={`${id}-title`}>Title</FieldLabel>
        <Input id={`${id}-title`} value={title} placeholder="One concrete step" autoComplete="off" autoFocus={!subtask} onChange={(event) => setTitle(event.target.value)} />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-note`}>Note</FieldLabel>
        <Textarea id={`${id}-note`} value={description} placeholder="Optional" onChange={(event) => setDescription(event.target.value)} />
      </Field>
      <div className="border-b border-border/70">
        <DueBand dueDate={due.dueDate} dueTime={due.dueTime} onChange={setDue} />
        <ReminderBand choices={reminders} onChange={setReminders} dueDate={due.dueDate} dueTime={due.dueTime} />
        <PriorityBand value={priority} onChange={setPriority} />
      </div>
      <DialogFooter className="items-center">
        {onDelete && (
          <Button type="button" variant="ghost" className="mr-auto text-muted-foreground hover:text-destructive" onClick={onDelete}>
            <Trash2Icon data-icon="inline-start" />
            Delete subtask
          </Button>
        )}
        <Button type="submit" disabled={!title.trim()}>
          {subtask ? "Save changes" : "Add subtask"}
        </Button>
      </DialogFooter>
    </form>
  );
}
