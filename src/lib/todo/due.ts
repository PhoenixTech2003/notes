import { differenceInCalendarDays, format, isValid, parse } from "date-fns";

/**
 * The To-do app's gutter: a fixed-width column of distance, not a date. `−3d`
 * is something you act on; the full date stays in the title attribute.
 */
export type DueTone = "late" | "now" | "soon" | "later" | "none";

export type DueMark = {
  /** Fixed-width mark for the gutter column. */
  short: string;
  /** Full date, for tooltips and screen readers. */
  long: string;
  tone: DueTone;
};

export function parseDue(dueDate?: string, dueTime?: string) {
  if (!dueDate) return undefined;
  const parsed = dueTime
    ? parse(`${dueDate} ${dueTime}`, "yyyy-MM-dd HH:mm", new Date())
    : parse(dueDate, "yyyy-MM-dd", new Date());
  return isValid(parsed) ? parsed : undefined;
}

/** Days → the shortest honest unit. 6d, 3w, 4mo. */
function magnitude(days: number) {
  const n = Math.abs(days);
  if (n < 7) return `${n}d`;
  if (n < 60) return `${Math.round(n / 7)}w`;
  return `${Math.round(n / 30)}mo`;
}

export function dueMark(dueDate?: string, dueTime?: string): DueMark {
  const due = parseDue(dueDate, dueTime);
  if (!due) return { short: "—", long: "No due date", tone: "none" };

  const days = differenceInCalendarDays(due, new Date());
  const long = dueTime ? `${format(due, "EEEE d MMMM yyyy")} at ${dueTime}` : format(due, "EEEE d MMMM yyyy");

  if (days < 0) return { short: `−${magnitude(days)}`, long, tone: "late" };
  if (days === 0) return { short: dueTime ?? "Today", long, tone: "now" };
  return { short: `+${magnitude(days)}`, long, tone: days <= 3 ? "soon" : "later" };
}

/** Only what needs you today carries weight; the rest steps down by distance. */
export const DUE_INK: Record<DueTone, string> = {
  late: "text-destructive",
  now: "text-foreground font-semibold",
  soon: "text-foreground/75",
  later: "text-muted-foreground",
  none: "text-muted-foreground/40",
};
