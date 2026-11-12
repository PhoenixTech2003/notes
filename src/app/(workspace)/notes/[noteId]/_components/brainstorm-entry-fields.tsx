"use client";

import { createContext, use, useState, type ReactNode } from "react";
import { addDays, addHours, format, parse, startOfDay, startOfHour } from "date-fns";
import { BellIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { entryValues, followDue, type Priority, type Task, type TodoListLink } from "@/lib/templates/brainstorming";
import type { CalendarTodo } from "@/hooks/use-todo-calendar";
import {
  describeRecurrence,
  RECURRENCE_PRESETS,
  sameRecurrence,
  WEEKDAY_LABEL,
  type RecurrenceFreq,
  type RecurrenceRule,
} from "@/lib/todo/recurrence";
import { DateTimePicker, type Agenda } from "./date-time-picker";
import { describeReminder, MAX_REMINDERS, reminderOffsets, resolveReminders, type ReminderChoice } from "@/lib/todo/reminders";

/**
 * The fields the To-do app composes a todo and a subtask from, laid out as
 * ruled bands on the note sheet.
 */

/** A choice chip: pressed reads as ink laid down. */
const CHIP =
  "h-7 border-border px-2 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90";

/** A row of the entry: its label sits in the same column on every band. */
export function Band({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-2 border-t border-border/70 py-2.5">
      <span className="w-16 shrink-0 pt-1.5 text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
    </div>
  );
}

export function Chip({
  pressed,
  onClick,
  disabled,
  children,
  ...props
}: {
  pressed: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
  "aria-label"?: string;
  "aria-expanded"?: boolean;
}) {
  return (
    <Toggle variant="outline" size="sm" className={CHIP} pressed={pressed} disabled={disabled} onPressedChange={onClick} {...props}>
      {children}
    </Toggle>
  );
}

const Chips = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-1.5">{children}</div>;

/** A panel that unfolds in place beneath its band, never floating over it. */
function Leaf({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <Collapsible open={open}>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden rounded-lg bg-muted/50 transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

const dateKey = (date: Date) => format(date, "yyyy-MM-dd");
const parseDate = (value: string) => parse(value, "yyyy-MM-dd", new Date());

const QUICK_DAYS = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "Next week", days: 7 },
];

type Due = { dueDate: string; dueTime: string };
const dueAt = ({ dueDate, dueTime }: Due) => parse(`${dueDate} ${dueTime || "00:00"}`, "yyyy-MM-dd HH:mm", new Date());

/** A brainstorming task, the note it is written in and the To-do list that note sends to. */
export type NoteTask = { noteId: string; noteTitle: string; link: TodoListLink | null; task: Task };

/**
 * Every brainstorming note's tasks and the To-do app's, so a due-date
 * calendar can show and move what else is due.
 */
export const DueAgendaContext = createContext<{
  /** The note the calendar is open in; its tasks carry no source label. */
  noteId: string;
  tasks: NoteTask[];
  reschedule: (entry: NoteTask, due: Due) => void;
  todos: CalendarTodo[];
  rescheduleTodo: (todo: CalendarTodo, due: Due) => void;
  /** Ticks a To-do todo or subtask off. */
  completeTodo: (todo: CalendarTodo) => void;
  /** Writes values to a note: how subtasks are moved and tasks ticked off. */
  update: (noteId: string, values: Record<string, string>) => void;
} | null>(null);

const TODO = "todo:";

const entryKey = ({ noteId, task }: NoteTask) => `${noteId}:${task.id}`;
const PRIORITY_LABEL: Record<Priority, string> = { none: "", low: "Low", medium: "Medium", high: "High" };
/** What an agenda row says under its title: priority, then where it lives, then where it goes. */
const details = (priority: Priority | undefined, ...parts: string[]) =>
  [priority && PRIORITY_LABEL[priority], ...parts].filter(Boolean).join(" · ");
const accent = (priority: Priority | undefined) => (priority && priority !== "none" ? PRIORITY_INK[priority] : undefined);

/** Every note's other dated tasks and the To-do app's, as the due-date calendar lists them. */
function useDueAgenda(entryId: string | undefined): Agenda | undefined {
  const context = use(DueAgendaContext);
  if (!context) return undefined;
  const { noteId, tasks, reschedule, todos, rescheduleTodo, completeTodo, update } = context;
  // Moving or clearing reaches the note task or To-do todo the item stands for.
  function apply(id: string, due: (entry: Due) => Due) {
    const todo = id.startsWith(TODO) && todos.find((entry) => TODO + entry.id === id);
    if (todo) return rescheduleTodo(todo, due(todo));
    const entry = tasks.find((candidate) => entryKey(candidate) === id);
    if (entry) return reschedule(entry, due(entry.task));
    const part = subtasks.find((candidate) => candidate.id === id);
    if (part) update(part.noteId, entryValues(part.subtask.id, followDue(part.subtask, due(part.subtask))));
  }
  function complete(id: string) {
    const todo = id.startsWith(TODO) && todos.find((entry) => TODO + entry.id === id);
    if (todo) return completeTodo(todo);
    const entry = tasks.find((candidate) => entryKey(candidate) === id);
    const part = subtasks.find((candidate) => candidate.id === id);
    const owner = entry?.noteId ?? part?.noteId;
    const entryId = entry?.task.id ?? part?.subtask.id;
    if (owner && entryId) update(owner, entryValues(entryId, { completed: true }));
  }
  // Every open task's open subtasks that have a day of their own.
  const subtasks = tasks.filter((entry) => !entry.task.completed).flatMap((entry) =>
    entry.task.subtasks
      .filter((subtask) => subtask.dueDate && !subtask.completed && subtask.id !== entryId)
      .map((subtask) => ({ id: `${entry.noteId}:${subtask.id}`, noteId: entry.noteId, noteTitle: entry.noteTitle, parent: entry.task, subtask })),
  );
  return {
    items: [
      ...tasks
        .filter((entry) => entry.task.dueDate && !entry.task.completed && !(entry.noteId === noteId && entry.task.id === entryId))
        .map((entry) => ({
          id: entryKey(entry),
          title: entry.task.title || "Untitled task",
          date: dueAt(entry.task),
          hasTime: Boolean(entry.task.dueTime),
          source: details(
            entry.task.priority,
            entry.noteId === noteId ? "This note" : `Notes · ${entry.noteTitle || "Untitled"}`,
            entry.link ? `${entry.link.workspaceTitle} › ${entry.link.listTitle}` : "No To-do list yet",
          ),
          accent: accent(entry.task.priority),
          href: `/notes/${entry.noteId}`,
        })),
      ...subtasks.map((part) => ({
        id: part.id,
        title: part.subtask.title || "Untitled subtask",
        date: dueAt(part.subtask),
        hasTime: Boolean(part.subtask.dueTime),
        source: details(
          part.subtask.priority,
          `↳ ${part.parent.title || "Untitled task"}`,
          part.noteId === noteId ? "This note" : `Notes · ${part.noteTitle || "Untitled"}`,
        ),
        accent: accent(part.subtask.priority),
        href: `/notes/${part.noteId}`,
      })),
      ...todos.map((todo) => ({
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
        accent: accent(todo.priority),
      })),
    ],
    onComplete: (item) => complete(item.id),
    onMove: (item, day) =>
      apply(item.id, (entry) => {
        const due = { dueDate: dateKey(day), dueTime: entry.dueTime };
        // A time already gone on the new day falls away, leaving the day.
        return due.dueTime && dueAt(due) < new Date() ? { ...due, dueTime: "" } : due;
      }),
    onClear: (item) => apply(item.id, () => ({ dueDate: "", dueTime: "" })),
  };
}

/** A due date, with a time only when one is added, as the To-do app asks for it. */
export function DueBand({
  entryId,
  dueDate,
  dueTime,
  onChange,
}: {
  /** The task this is the due date of, left out of the calendar's agenda. */
  entryId?: string;
  dueDate: string;
  dueTime: string;
  onChange: (due: Due) => void;
}) {
  const quickDate = (days: number) => dateKey(addDays(startOfDay(new Date()), days));
  const agenda = useDueAgenda(entryId);

  return (
    <Band label="Due">
      <Chips>
        {QUICK_DAYS.map((quick) => {
          const active = quickDate(quick.days) === dueDate;
          return (
            <Chip key={quick.label} pressed={active} onClick={() => onChange(active ? { dueDate: "", dueTime: "" } : { dueDate: quickDate(quick.days), dueTime })}>
              {quick.label}
            </Chip>
          );
        })}
      </Chips>
      <div className="flex items-center gap-1.5">
        <DateTimePicker
          title="When is it due?"
          placeholder="Pick a date"
          value={dueDate ? dueAt({ dueDate, dueTime }) : undefined}
          hasTime={Boolean(dueTime)}
          optionalTime
          disablePast
          agenda={agenda}
          onChange={(value, hasTime) =>
            onChange(value ? { dueDate: dateKey(value), dueTime: hasTime ? format(value, "HH:mm") : "" } : { dueDate: "", dueTime: "" })
          }
        />
        {dueDate && (
          <Button variant="ghost" size="icon-xs" aria-label="Clear due date" onClick={() => onChange({ dueDate: "", dueTime: "" })}>
            <XIcon />
          </Button>
        )}
      </div>
    </Band>
  );
}

/** Monday-first, as the week reads on a calendar. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const FREQ_UNITS: { freq: RecurrenceFreq; label: string }[] = [
  { freq: "daily", label: "Days" },
  { freq: "weekly", label: "Weeks" },
  { freq: "monthly", label: "Months" },
  { freq: "yearly", label: "Years" },
];

/** How a todo comes back: the To-do app's presets, or a custom rule. Needs a due date. */
export function RepeatBand({ recurrence, onChange }: { recurrence?: RecurrenceRule; onChange: (rule?: RecurrenceRule) => void }) {
  const [custom, setCustom] = useState(false);
  const matchedPreset = recurrence ? RECURRENCE_PRESETS.find((preset) => sameRecurrence(preset.rule, recurrence)) : undefined;
  const isCustomRule = Boolean(recurrence) && !matchedPreset;
  const rule: RecurrenceRule = recurrence ?? { freq: "weekly", interval: 1 };
  const endsOn = rule.until !== undefined ? "on" : rule.count !== undefined ? "after" : "never";
  const patchRule = (next: Partial<RecurrenceRule>) => onChange({ ...rule, ...next });
  const pick = (next?: RecurrenceRule) => {
    onChange(next);
    setCustom(false);
  };

  const toggleWeekday = (day: number) => {
    const current = rule.weekdays ?? [];
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
    patchRule({ weekdays: next.length ? next.sort((a, b) => a - b) : undefined });
  };

  const setEnds = (kind: "never" | "on" | "after") => {
    if (kind === "never") patchRule({ until: undefined, count: undefined });
    if (kind === "on") patchRule({ until: dateKey(addDays(startOfDay(new Date()), 30)), count: undefined });
    if (kind === "after") patchRule({ count: 10, until: undefined });
  };

  return (
    <Band label="Repeats">
      <Chips>
        <Chip pressed={!recurrence} onClick={() => pick(undefined)}>Never</Chip>
        {RECURRENCE_PRESETS.map((preset) => (
          <Chip key={preset.label} pressed={matchedPreset === preset} onClick={() => pick(preset.rule)}>
            {preset.label}
          </Chip>
        ))}
        <Chip
          pressed={custom || isCustomRule}
          aria-expanded={custom}
          onClick={() => {
            if (!recurrence) onChange(rule);
            setCustom((open) => !open);
          }}
        >
          {isCustomRule ? describeRecurrence(rule) : "Custom"}
        </Chip>
      </Chips>

      <Leaf open={custom}>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
          <span className="w-12 shrink-0 text-xs font-medium text-muted-foreground">Every</span>
          <Input
            type="number"
            min={1}
            max={365}
            value={rule.interval}
            aria-label="Interval"
            className="h-7 w-14 text-center font-mono text-sm tabular-nums"
            onChange={(event) => patchRule({ interval: Math.max(1, Number(event.target.value) || 1) })}
          />
          {FREQ_UNITS.map((unit) => (
            <Chip key={unit.freq} pressed={rule.freq === unit.freq} onClick={() => patchRule({ freq: unit.freq, weekdays: unit.freq === "weekly" ? rule.weekdays : undefined })}>
              {unit.label}
            </Chip>
          ))}
        </div>

        {rule.freq === "weekly" && (
          <div className="flex items-center gap-2 border-t border-border/70 px-3 py-2.5">
            <span className="w-12 shrink-0 text-xs font-medium text-muted-foreground">On</span>
            <div className="flex gap-1">
              {WEEK_ORDER.map((day) => (
                <Chip key={day} pressed={(rule.weekdays ?? []).includes(day)} aria-label={WEEKDAY_LABEL[day]} onClick={() => toggleWeekday(day)}>
                  <span className="w-3">{WEEKDAY_LABEL[day].charAt(0)}</span>
                </Chip>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border/70 px-3 py-2.5">
          <span className="w-12 shrink-0 text-xs font-medium text-muted-foreground">Ends</span>
          <Chip pressed={endsOn === "never"} onClick={() => setEnds("never")}>Never</Chip>
          <Chip pressed={endsOn === "on"} onClick={() => setEnds("on")}>On date</Chip>
          <Chip pressed={endsOn === "after"} onClick={() => setEnds("after")}>After</Chip>
          {endsOn === "on" && rule.until && (
            <DateTimePicker
              title="When does it stop repeating?"
              value={parseDate(rule.until)}
              showTime={false}
              onChange={(value) => value && patchRule({ until: dateKey(value) })}
            />
          )}
          {endsOn === "after" && (
            <span className="flex items-center gap-1.5">
              <Input
                type="number"
                min={1}
                max={999}
                value={rule.count ?? 10}
                aria-label="Number of times"
                className="h-7 w-16 text-center font-mono text-sm tabular-nums"
                onChange={(event) => patchRule({ count: Math.max(1, Number(event.target.value) || 1) })}
              />
              <span className="text-xs text-muted-foreground">times</span>
            </span>
          )}
        </div>
      </Leaf>
    </Band>
  );
}

/**
 * Push reminders, as many as wanted up to the To-do app's limit. Relative
 * choices toggle on and off and follow the due date; "Add a time" fixes a moment.
 */
export function ReminderBand({
  choices,
  onChange,
  dueDate,
  dueTime,
}: {
  choices: ReminderChoice[];
  onChange: (choices: ReminderChoice[]) => void;
  dueDate: string;
  dueTime: string;
}) {
  // When the band opened: enough to tell a past reminder from a future one.
  const [now] = useState(() => Date.now());
  const offsets = dueDate ? reminderOffsets(dueTime) : [];
  const moments = resolveReminders(choices, dueDate, dueTime);
  const full = choices.length >= MAX_REMINDERS;
  const hasOffset = (offset: number) => choices.some((choice) => "offset" in choice && choice.offset === offset);
  const toggle = (offset: number) =>
    onChange(hasOffset(offset) ? choices.filter((choice) => !("offset" in choice && choice.offset === offset)) : [...choices, { offset }]);
  const replace = (index: number, at: number) => onChange(choices.map((choice, i) => (i === index ? { at } : choice)));

  return (
    <Band label="Remind me">
      <Chips>
        <Chip pressed={!choices.length} onClick={() => onChange([])}>Off</Chip>
        {offsets.map(({ label, offset }) => (
          <Chip key={offset} pressed={hasOffset(offset)} disabled={!hasOffset(offset) && full} onClick={() => toggle(offset)}>
            {label}
          </Chip>
        ))}
        <Chip
          pressed={false}
          disabled={full}
          onClick={() =>
            // An hour after the last reminder, or at the next full hour.
            onChange([...choices, { at: moments.length ? moments[moments.length - 1] + 3_600_000 : addHours(startOfHour(now), 1).getTime() }])
          }
        >
          Add a time
        </Chip>
      </Chips>

      {choices.map((choice, index) =>
        "at" in choice ? (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <DateTimePicker
              title="When should it remind you?"
              value={new Date(choice.at)}
              onChange={(value) => value && replace(index, value.getTime())}
            />
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove the reminder at ${describeReminder(choice.at)}`}
              onClick={() => onChange(choices.filter((_, i) => i !== index))}
            >
              <XIcon />
            </Button>
          </div>
        ) : null,
      )}

      {moments.length > 0 && (
        <ul className="flex flex-col gap-1">
          {moments.map((at) => (
            <li key={at} className={`flex items-center gap-2 text-xs ${at > now ? "text-muted-foreground" : "text-destructive"}`}>
              <BellIcon className="size-3.5" />
              {at > now ? `Push notification ${describeReminder(at)}` : `${describeReminder(at)} has passed. Pick a later one.`}
            </li>
          ))}
        </ul>
      )}
      {!dueDate && (!choices.length || choices.some((choice) => "offset" in choice)) && (
        <p className="text-xs text-muted-foreground">Add a due date for reminders relative to it.</p>
      )}
    </Band>
  );
}

/** Priority ink, shared by the margin and the priority choices. `none` leaves the margin bare. */
export const PRIORITY_INK: Record<Priority, string> = {
  none: "transparent",
  low: "var(--text-blue)",
  medium: "var(--text-ochre)",
  high: "var(--text-red)",
};

const PRIORITY_OPTIONS: { value: Priority; label: string }[] = [
  { value: "none", label: "None" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export function PriorityBand({ value, onChange }: { value: Priority; onChange: (priority: Priority) => void }) {
  return (
    <Band label="Priority">
      <div role="radiogroup" aria-label="Priority" className="flex flex-wrap gap-1">
        {PRIORITY_OPTIONS.map((option) => (
          <Toggle
            key={option.value}
            role="radio"
            aria-checked={value === option.value}
            variant="outline"
            size="sm"
            pressed={value === option.value}
            onPressedChange={() => onChange(option.value)}
            className={`${CHIP} gap-1.5`}
          >
            {/* Each option is the stroke it will print in the margin. */}
            <span aria-hidden className="h-3.5 w-[3px] rounded-[1px]" style={{ background: option.value === "none" ? "var(--margin)" : PRIORITY_INK[option.value] }} />
            {option.label}
          </Toggle>
        ))}
      </div>
    </Band>
  );
}
