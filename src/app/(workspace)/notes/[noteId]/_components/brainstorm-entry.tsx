"use client";

import type { CSSProperties } from "react";
import { BellIcon, CheckIcon, ListChecksIcon, Maximize2Icon, Minimize2Icon, RepeatIcon, SendIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { sortSubtasks, type Subtask, type SubtaskChanges, type Task, type TaskChanges } from "@/lib/templates/brainstorming";
import { DUE_INK, dueMark } from "@/lib/todo/due";
import { describeRecurrence } from "@/lib/todo/recurrence";
import { describeReminder, reminderChoices, resolveReminders } from "@/lib/todo/reminders";
import { cn } from "@/lib/utils";
import { Band, DueBand, PRIORITY_INK, PriorityBand, ReminderBand, RepeatBand } from "./brainstorm-entry-fields";
import { BrainstormMove, type MoveTarget } from "./brainstorm-move";
import { BrainstormSubtasks } from "./brainstorm-subtasks";

/**
 * One task on the brainstorm sheet, as a card lifted off the page. Minimized,
 * it reads as a printed entry: priority down its edge, distance to the due
 * date in the gutter. Maximized, it holds every field a To-do app todo carries.
 */
export function BrainstormEntry({
  task,
  open,
  onOpenChange,
  onChange,
  onRemove,
  onAddSubtask,
  onUpdateSubtask,
  onRemoveSubtask,
  moveTargets,
  onMove,
  onSend,
  sendDisabled,
}: {
  task: Task;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (changes: TaskChanges) => void;
  onRemove: () => void;
  onAddSubtask: (changes: SubtaskChanges) => void;
  onUpdateSubtask: (subtask: Subtask, changes: SubtaskChanges) => void;
  onRemoveSubtask: (subtask: Subtask) => void;
  moveTargets: MoveTarget[];
  /** Left out while the card is an unsaved draft. */
  onMove?: (noteId: string) => void;
  /** Sends just this task to the note's To-do list; left out until it can go. */
  onSend?: () => void;
  sendDisabled?: boolean;
}) {
  if (task.transferred) return <TransferredEntry task={task} open={open} onOpenChange={onOpenChange} />;
  const due = dueMark(task.dueDate, task.dueTime);
  const done = task.subtasks.filter((subtask) => subtask.completed).length;
  const label = task.title || "Untitled task";

  return (
    <li
      style={{ "--ink": task.priority === "none" ? "var(--border)" : PRIORITY_INK[task.priority] } as CSSProperties}
      className={cn(
        "relative overflow-hidden rounded-xl border bg-card pl-4 transition-shadow duration-200 motion-reduce:transition-none dark:bg-secondary/60",
        open
          ? "border-foreground/15 shadow-[0_2px_4px_rgb(0_0_0/0.04),0_16px_32px_-12px_rgb(0_0_0/0.18)] dark:border-foreground/20"
          : "border-border shadow-[0_1px_2px_rgb(0_0_0/0.05),0_4px_12px_-6px_rgb(0_0_0/0.1)] hover:shadow-[0_1px_2px_rgb(0_0_0/0.05),0_8px_20px_-8px_rgb(0_0_0/0.16)]",
      )}
    >
      {/* Priority runs down the card's edge, as the margin rule does down the sheet. */}
      <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-(--ink)" />

      <div className="flex items-start gap-3 py-3 pr-2">
        {open ? (
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Textarea
              aria-label="Task title"
              placeholder="What needs doing?"
              defaultValue={task.title}
              autoFocus={!task.title}
              rows={1}
              className="min-h-0 resize-none overflow-hidden rounded-none border-0 bg-transparent p-0 font-serif text-lg leading-snug font-medium shadow-none focus-visible:ring-0 md:text-lg dark:bg-transparent"
              onBlur={(event) => {
                const title = event.target.value.trim();
                if (title && title !== task.title) onChange({ title });
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
            />
            <Textarea
              aria-label="Task note"
              placeholder="Anything worth remembering"
              defaultValue={task.description}
              rows={1}
              className="min-h-0 resize-none overflow-hidden rounded-none border-0 bg-transparent p-0 text-sm leading-relaxed text-muted-foreground shadow-none focus-visible:ring-0 md:text-sm dark:bg-transparent"
              // Saved as it's typed; the store debounces the sync.
              onChange={(event) => onChange({ description: event.target.value })}
            />
          </div>
        ) : (
          <button type="button" className="flex min-w-0 flex-1 flex-col gap-1 rounded-sm text-left" onClick={() => onOpenChange(true)}>
            <span className={cn("font-serif text-lg leading-snug", !task.title && "text-muted-foreground/60")}>{label}</span>
            {(task.description || task.recurrence || task.reminders.length > 0 || task.subtasks.length > 0) && (
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {task.description && <span className="line-clamp-1 max-w-full">{task.description}</span>}
                {task.recurrence && (
                  <span className="flex items-center gap-1">
                    <RepeatIcon className="size-3" />
                    {describeRecurrence(task.recurrence)}
                  </span>
                )}
                {task.reminders.length > 0 && (
                  <span className="flex items-center gap-1 tabular-nums">
                    <BellIcon className="size-3" />
                    {task.reminders.length}
                  </span>
                )}
                {task.subtasks.length > 0 && (
                  <span className="flex items-center gap-1 tabular-nums">
                    <ListChecksIcon className="size-3" />
                    {done}/{task.subtasks.length}
                  </span>
                )}
              </span>
            )}
          </button>
        )}
        <span title={due.long} className={cn("w-14 shrink-0 pt-1.5 text-right font-mono text-xs tabular-nums", DUE_INK[due.tone])}>
          {due.short}
        </span>
        {onSend && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            disabled={sendDisabled}
            aria-label={`Send ${label} to To-do`}
            title="Send to To-do"
            onClick={onSend}
          >
            <SendIcon />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-expanded={open}
          aria-label={open ? `Minimize ${label}` : `Maximize ${label}`}
          onClick={() => onOpenChange(!open)}
        >
          {open ? <Minimize2Icon /> : <Maximize2Icon />}
        </Button>
      </div>

      {open && (
        <div className="flex flex-col pr-4 pb-3">
          <DueBand
            entryId={task.id}
            dueDate={task.dueDate}
            dueTime={task.dueTime}
            // Without a due date there is nothing to repeat from.
            onChange={(next) => onChange(next.dueDate ? next : { ...next, recurrence: undefined })}
          />
          <ReminderBand
            choices={reminderChoices(task.reminders, task.dueDate, task.dueTime)}
            dueDate={task.dueDate}
            dueTime={task.dueTime}
            onChange={(choices) => onChange({ reminders: resolveReminders(choices, task.dueDate, task.dueTime) })}
          />
          {task.dueDate && <RepeatBand recurrence={task.recurrence} onChange={(recurrence) => onChange({ recurrence })} />}
          <PriorityBand value={task.priority} onChange={(priority) => onChange({ priority })} />

          <BrainstormSubtasks
            subtasks={task.subtasks}
            parentTitle={task.title}
            onAdd={onAddSubtask}
            onUpdate={onUpdateSubtask}
            onRemove={onRemoveSubtask}
          />

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/70 pt-3">
            <div className="flex flex-wrap items-center gap-1">
              <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={onRemove}>
                <Trash2Icon data-icon="inline-start" />
                Delete task
              </Button>
              {onMove && <BrainstormMove targets={moveTargets} onMove={onMove} />}
            </div>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              <Minimize2Icon data-icon="inline-start" />
              Minimize
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * A task that now lives in To-do: a carbon left on the sheet, struck through
 * once To-do says it's done. It maximizes to show its fields but can't be
 * edited or deleted here.
 */
function TransferredEntry({ task, open, onOpenChange }: { task: Task; open: boolean; onOpenChange: (open: boolean) => void }) {
  const done = task.subtasks.filter((subtask) => subtask.completed).length;
  const label = task.title || "Untitled task";
  const due = dueMark(task.dueDate, task.dueTime);
  return (
    <li
      style={{ "--ink": task.priority === "none" ? "var(--border)" : PRIORITY_INK[task.priority] } as CSSProperties}
      className="relative overflow-hidden rounded-xl border border-dashed border-border pl-4"
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-(--ink) opacity-40" />
      <div className="flex items-start gap-3 py-3 pr-2">
        <button type="button" className="flex min-w-0 flex-1 flex-col gap-1 rounded-sm text-left" onClick={() => onOpenChange(!open)}>
          <span
            className={cn(
              "font-serif text-lg leading-snug text-muted-foreground",
              task.completed && "line-through decoration-(--ink) decoration-2",
            )}
          >
            {label}
          </span>
          {!open && task.subtasks.length > 0 && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
              <ListChecksIcon className="size-3" />
              {done}/{task.subtasks.length}
            </span>
          )}
        </button>
        <span
          className={cn(
            "mt-1 flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
            task.completed ? "border-transparent bg-foreground text-background" : "text-muted-foreground",
          )}
        >
          {task.completed && <CheckIcon className="size-3" />}
          {task.completed ? "Done in To-do" : "In To-do"}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-expanded={open}
          aria-label={open ? `Minimize ${label}` : `Maximize ${label}`}
          onClick={() => onOpenChange(!open)}
        >
          {open ? <Minimize2Icon /> : <Maximize2Icon />}
        </Button>
      </div>

      {open && (
        <div className="flex flex-col pr-4 pb-3 text-sm">
          {task.description && <p className="pb-2.5 leading-relaxed whitespace-pre-wrap text-muted-foreground">{task.description}</p>}
          <Band label="Due">
            <span className="pt-1">{task.dueDate ? due.long : "No due date"}</span>
          </Band>
          <Band label="Remind">
            <span className="pt-1">{task.reminders.length ? task.reminders.map(describeReminder).join(", ") : "No reminder"}</span>
          </Band>
          {task.recurrence && (
            <Band label="Repeats">
              <span className="pt-1">{describeRecurrence(task.recurrence)}</span>
            </Band>
          )}
          <Band label="Priority">
            <span className="pt-1 capitalize">{task.priority === "none" ? "None" : task.priority}</span>
          </Band>
          {task.subtasks.length > 0 && (
            <Band label={`Subtasks ${done}/${task.subtasks.length}`}>
              <ul className="flex flex-col gap-1.5 pt-1">
                {sortSubtasks(task.subtasks).map((subtask) => (
                  <li key={subtask.id} className={cn("flex items-start gap-2", subtask.completed && "text-muted-foreground line-through")}>
                    <CheckIcon className={cn("mt-0.5 size-3.5 shrink-0", !subtask.completed && "invisible")} />
                    {subtask.title || "Untitled subtask"}
                  </li>
                ))}
              </ul>
            </Band>
          )}
          <p className="border-t border-border/70 pt-3 text-xs text-muted-foreground">Sent to To-do. Edit it there; ticking it off still shows here.</p>
        </div>
      )}
    </li>
  );
}
