"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarClockIcon, CheckIcon, MoveIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const pad = (n: number) => String(n).padStart(2, "0");
const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
/** The hour a time starts from when a day was picked without one. */
const DEFAULT_HOUR = 17;
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** Something else due on the calendar, which can be moved or taken off it. */
export type AgendaItem = {
  id: string;
  title: string;
  date: Date;
  hasTime: boolean;
  /** Where it lives and goes, e.g. "High · To-do · Home › Errands". */
  source?: string;
  /** Priority ink down the row's edge; none leaves it plain. */
  accent?: string;
  /** Where opening it goes, when it lives in Notes. */
  href?: string;
};
export type Agenda = {
  items: AgendaItem[];
  onMove: (item: AgendaItem, day: Date) => void;
  onClear: (item: AgendaItem) => void;
  /** Ticks it off; it then leaves the calendar. */
  onComplete?: (item: AgendaItem) => void;
};

/** The next 5-minute slot from now, where a past time moves to. */
function nextSlot() {
  const next = new Date();
  next.setMinutes(Math.ceil((next.getMinutes() + 1) / 5) * 5, 0, 0);
  return next;
}

/**
 * The date and time picker from the Tickets app: a trigger that opens a
 * dialog with a calendar on the left and hour and minute columns on the right
 * (on wider screens; phones type the time), plus a typed time for anything off the
 * 5-minute grid. Cancel, Escape and clicking outside restore the value.
 *
 * `hasTime` lets a value be a day alone, as a To-do app due date can be:
 * picking a day keeps it that way until an hour or minute is chosen, and
 * `optionalTime` offers "No time" to go back to a day alone. `disablePast`
 * greys out the days, hours and minutes already gone. `agenda` marks the
 * days other things are due, lists those on the day clicked, and lets each be
 * moved to another day or taken off the calendar.
 */
export function DateTimePicker({
  value,
  hasTime = true,
  onChange,
  placeholder = "Pick a date and time",
  title = "Pick a date and time",
  showTime = true,
  optionalTime = false,
  disablePast = false,
  agenda,
  className,
}: {
  value: Date | undefined;
  hasTime?: boolean;
  onChange: (value: Date | undefined, hasTime: boolean) => void;
  placeholder?: string;
  /** Dialog heading, e.g. "When is it due?" */
  title?: string;
  /** False for a day alone: the dialog shows only the calendar. */
  showTime?: boolean;
  optionalTime?: boolean;
  disablePast?: boolean;
  agenda?: Agenda;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // The day whose agenda is listed: the last one clicked.
  const [day, setDay] = useState(() => value ?? new Date());
  // The agenda item waiting for a new day: the next day clicked moves it.
  const [moving, setMoving] = useState<AgendaItem | null>(null);
  const columns = useRef<HTMLDivElement>(null);
  // Value when the dialog opened: Cancel, Escape and clicking outside restore it.
  const original = useRef<{ value: Date | undefined; hasTime: boolean }>({ value: undefined, hasTime });
  const timed = showTime && hasTime && !!value;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Only today has hours and minutes that are already gone.
  const onToday = disablePast && value?.toDateString() === now.toDateString();
  const isPast = (h: number, m: number) => onToday && (h < now.getHours() || (h === now.getHours() && m <= now.getMinutes()));
  const pastHour = (h: number) => onToday && h < now.getHours();
  const pastMinute = (m: number) => isPast(timed ? value.getHours() : DEFAULT_HOUR, m);
  const label = value ? (timed ? `${dateFmt.format(value)}, ${timeFmt.format(value)}` : dateFmt.format(value)) : undefined;

  function onOpenChange(next: boolean) {
    if (next) {
      original.current = { value, hasTime };
      setDay(value ?? new Date());
    } else onChange(original.current.value, original.current.hasTime);
    setMoving(null);
    setOpen(next);
  }

  // Bring the selected hour and minute into view when the dialog opens.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() =>
      columns.current?.querySelectorAll("[data-selected=true]").forEach((el) => el.scrollIntoView({ block: "center" })),
    );
    return () => cancelAnimationFrame(frame);
  }, [open]);

  function update(change: { day?: Date; hours?: number; minutes?: number }) {
    const next = new Date(change.day ?? value ?? new Date());
    const settingTime = change.hours !== undefined || change.minutes !== undefined;
    if (!settingTime && !timed) {
      next.setHours(0, 0, 0, 0);
      return onChange(next, false);
    }
    next.setHours(
      change.hours ?? (timed ? value.getHours() : DEFAULT_HOUR),
      change.minutes ?? (timed ? value.getMinutes() : 0),
      0,
      0,
    );
    onChange(disablePast && next < new Date() ? nextSlot() : next, true);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn("min-w-0 justify-start font-normal", !value && "text-muted-foreground", className)}
          />
        }
      >
        <CalendarClockIcon data-icon="inline-start" />
        <span className="truncate">{label ?? placeholder}</span>
      </DialogTrigger>
      {/* The dialog never scrolls: the header and the time and buttons stay put, the agenda gives way first. */}
      <DialogContent className="flex max-h-[calc(100svh-2rem)] w-auto max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-fit">
        <DialogHeader className="shrink-0 border-b px-5 pt-5 pb-4">
          <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
          <DialogDescription>{label ?? (showTime ? "Choose a day, then a time." : "Choose a day.")}</DialogDescription>
        </DialogHeader>
        {/* Scrolls, without a bar, only on screens too short for the calendar itself. */}
        <div className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="flex shrink-0 flex-col sm:flex-row">
            <Calendar
              mode="single"
              selected={value}
              defaultMonth={value}
              disabled={disablePast ? { before: today } : undefined}
              captionLayout="dropdown"
              modifiers={{ due: agenda?.items.map((item) => item.date) ?? [] }}
              modifiersClassNames={{
                due: "after:pointer-events-none after:absolute after:bottom-1 after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-primary",
              }}
              onDayClick={(clicked, modifiers) => {
                if (modifiers.disabled) return;
                setDay(clicked);
                if (!moving) return;
                agenda?.onMove(moving, clicked);
                setMoving(null);
              }}
              onSelect={(day) => !moving && day && update({ day })}
              className="mx-auto bg-transparent p-3 [--cell-size:--spacing(10)]"
            />
            {/* Phones type the time below instead: the tap grids would crowd out the calendar. */}
            {showTime && (
              <div ref={columns} className="hidden sm:flex sm:h-[22.5rem] sm:flex-row sm:border-l">
                <TimeColumn label="Hour" options={HOURS} selected={timed ? value.getHours() : undefined} disabled={pastHour} onSelect={(hours) => update({ hours })} />
                <TimeColumn
                  label="Minute"
                  options={MINUTES}
                  selected={timed ? value.getMinutes() : undefined}
                  disabled={pastMinute}
                  onSelect={(minutes) => update({ minutes })}
                  className="border-t sm:border-t-0 sm:border-l"
                />
              </div>
            )}
          </div>
          {agenda && (
            <AgendaList
              items={agenda.items.filter((item) => sameDay(item.date, day)).sort((a, b) => a.date.getTime() - b.date.getTime())}
              day={day}
              moving={moving}
              onMove={setMoving}
              onClear={(item) => {
                agenda.onClear(item);
                if (moving?.id === item.id) setMoving(null);
              }}
              onComplete={
                agenda.onComplete &&
                ((item) => {
                  agenda.onComplete?.(item);
                  if (moving?.id === item.id) setMoving(null);
                })
              }
            />
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-t p-3">
          {showTime && (
            <TimeInput
              key={timed ? `${value.getHours()}:${value.getMinutes()}` : "empty"}
              value={timed ? value : undefined}
              isPast={isPast}
              onSubmit={(hours, minutes) => update({ hours, minutes })}
            />
          )}
          <div className="ml-auto flex gap-2">
            {optionalTime && timed && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  const day = new Date(value);
                  day.setHours(0, 0, 0, 0);
                  onChange(day, false);
                }}
              >
                No time
              </Button>
            )}
            <DialogClose render={<Button type="button" variant="ghost" />}>Cancel</DialogClose>
            <Button type="button" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** What else is due on the day clicked, each movable to another day or off the calendar. */
function AgendaList({
  items,
  day,
  moving,
  onMove,
  onClear,
  onComplete,
}: {
  items: AgendaItem[];
  day: Date;
  moving: AgendaItem | null;
  onMove: (item: AgendaItem | null) => void;
  onClear: (item: AgendaItem) => void;
  onComplete?: (item: AgendaItem) => void;
}) {
  return (
    // No width of its own (w-0), so long titles truncate at the calendar's width instead of widening the dialog.
    <section className="flex min-h-24 w-0 min-w-full shrink flex-col border-t px-3 py-2">
      <p role="status" className="shrink-0 truncate px-1 pb-1 text-xs text-muted-foreground">
        {moving ? `Pick a new day for “${moving.title}”.` : `Also due on ${dayFmt.format(day)}`}
      </p>
      {items.length ? (
        // Rows share one height, so four fit before the list scrolls.
        <ul className="flex max-h-44 min-h-0 flex-1 flex-col overflow-y-auto">
          {items.map((item) => (
            <li
              key={item.id}
              className="relative flex h-11 shrink-0 items-center gap-2 rounded-md pr-1 pl-2.5 data-[moving=true]:bg-muted"
              data-moving={moving?.id === item.id}
            >
              {item.accent && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-full" style={{ background: item.accent }} />}
              {onComplete && (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={false}
                  aria-label={`Tick off “${item.title}”`}
                  onClick={() => onComplete(item)}
                  className="group/tick flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input transition-colors hover:border-primary"
                >
                  <CheckIcon aria-hidden className="hidden size-3 text-primary group-hover/tick:block" />
                </button>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                {item.href ? (
                  <Link href={item.href} className="truncate text-sm hover:underline">
                    {item.title}
                  </Link>
                ) : (
                  <span className="truncate text-sm">{item.title}</span>
                )}
                {item.source && <span className="truncate text-xs text-muted-foreground">{item.source}</span>}
              </span>
              {item.hasTime && <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{timeFmt.format(item.date)}</span>}
              <Button
                type="button"
                variant={moving?.id === item.id ? "secondary" : "ghost"}
                size="icon-xs"
                aria-pressed={moving?.id === item.id}
                aria-label={`Move “${item.title}” to another day`}
                onClick={() => onMove(moving?.id === item.id ? null : item)}
              >
                <MoveIcon />
              </Button>
              <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove the due date from “${item.title}”`} onClick={() => onClear(item)}>
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-1 pb-1 text-sm text-muted-foreground/70">Nothing else is due that day.</p>
      )}
    </section>
  );
}

const digitsOnly = (raw: string) => raw.replace(/\D/g, "").slice(0, 2);

/**
 * Typed time for anything the 5-minute columns don't offer, e.g. 19:07:
 * separate hour and minute inputs with a fixed colon between them.
 */
function TimeInput({
  value,
  isPast,
  onSubmit,
}: {
  value: Date | undefined;
  isPast: (hours: number, minutes: number) => boolean;
  onSubmit: (hours: number, minutes: number) => void;
}) {
  const [hh, setHh] = useState(value ? pad(value.getHours()) : "");
  const [mm, setMm] = useState(value ? pad(value.getMinutes()) : "");
  const [error, setError] = useState<string | null>(null);
  const minutesRef = useRef<HTMLInputElement>(null);
  const hoursRef = useRef<HTMLInputElement>(null);
  const id = useId();

  function commit(h = hh, m = mm) {
    if (!h && !m) return setError(null);
    if (!h || !m) return setError("Enter both the hour and the minutes.");
    const hours = Number(h);
    const minutes = Number(m);
    if (hours > 23) return setError("Hours go from 00 to 23.");
    if (minutes > 59) return setError("Minutes go from 00 to 59.");
    if (isPast(hours, minutes)) return setError("That time has already passed.");
    setError(null);
    onSubmit(hours, minutes);
  }

  const onEnter = (event: React.KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    commit();
  };
  const fieldClass = "h-8 w-11 px-0 text-center tabular-nums";

  return (
    <div className="flex flex-col gap-1">
      <div
        className="flex items-center gap-1.5"
        onBlur={(event) => {
          // Commit once focus leaves both inputs, not when moving between them.
          if (!event.currentTarget.contains(event.relatedTarget)) commit();
        }}
      >
        <label htmlFor={`${id}-h`} className="pr-0.5 pl-1 text-sm text-muted-foreground">
          Time
        </label>
        <Input
          ref={hoursRef}
          id={`${id}-h`}
          aria-label="Hour"
          value={hh}
          inputMode="numeric"
          autoComplete="off"
          placeholder="HH"
          aria-invalid={!!error || undefined}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            const next = digitsOnly(event.target.value);
            setHh(next);
            setError(null);
            if (next.length === 2) minutesRef.current?.focus();
          }}
          onKeyDown={onEnter}
          className={fieldClass}
        />
        <span aria-hidden className="font-semibold text-muted-foreground">
          :
        </span>
        <Input
          ref={minutesRef}
          aria-label="Minutes"
          value={mm}
          inputMode="numeric"
          autoComplete="off"
          placeholder="MM"
          aria-invalid={!!error || undefined}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            const next = digitsOnly(event.target.value);
            setMm(next);
            setError(null);
            if (next.length === 2 && hh) commit(hh, next);
          }}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && !mm) hoursRef.current?.focus();
            onEnter(event);
          }}
          className={fieldClass}
        />
      </div>
      {error && <p className="max-w-52 pl-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}

function TimeColumn({
  label,
  options,
  selected,
  disabled,
  onSelect,
  className,
}: {
  label: string;
  options: number[];
  selected: number | undefined;
  disabled: (value: number) => boolean;
  onSelect: (value: number) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <p className="px-3 pt-2 text-xs text-muted-foreground">{label}</p>
      <ScrollArea className="min-h-0 flex-1">
        <div role="listbox" aria-label={label} className="grid grid-cols-6 gap-1 p-2 sm:flex sm:flex-col">
          {options.map((option) => {
            const active = option === selected;
            return (
              <Button
                key={option}
                type="button"
                role="option"
                aria-selected={active}
                data-selected={active}
                size="sm"
                variant={active ? "default" : "ghost"}
                className="tabular-nums sm:w-12"
                disabled={disabled(option)}
                onClick={() => onSelect(option)}
              >
                {pad(option)}
              </Button>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
