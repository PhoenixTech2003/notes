import { format, isValid, parse } from "date-fns";

/**
 * How a To-do app entry repeats, ported from its `convex/todos/recurrence.ts`
 * so a brainstormed task carries a rule the To-do app accepts unchanged.
 */
export type RecurrenceFreq = "daily" | "weekly" | "monthly" | "yearly";

export type RecurrenceRule = {
  freq: RecurrenceFreq;
  /** Every N days/weeks/months/years. */
  interval: number;
  /** Weekly only: which days, 0 = Sunday. Empty means "same day as the due date". */
  weekdays?: number[];
  /** Last date the series may land on, inclusive. `yyyy-MM-dd`. */
  until?: string;
  /** Total number of occurrences in the series. */
  count?: number;
};

export const WEEKDAY_LABEL = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WORKING_WEEK = [1, 2, 3, 4, 5];

/** The four rules worth a single tap. Everything else is Custom. */
export const RECURRENCE_PRESETS: { label: string; rule: RecurrenceRule }[] = [
  { label: "Daily", rule: { freq: "daily", interval: 1 } },
  { label: "Weekdays", rule: { freq: "weekly", interval: 1, weekdays: WORKING_WEEK } },
  { label: "Weekly", rule: { freq: "weekly", interval: 1 } },
  { label: "Monthly", rule: { freq: "monthly", interval: 1 } },
];

const normalizeInterval = (interval: number) => Math.max(1, Math.round(interval));
const sortedDays = (weekdays: number[]) => Array.from(new Set(weekdays)).sort((a, b) => a - b);

function sameDays(a: number[], b: number[]) {
  const left = sortedDays(a);
  const right = sortedDays(b);
  return left.length === right.length && left.every((day, i) => day === right[i]);
}

export function sameRecurrence(a?: RecurrenceRule, b?: RecurrenceRule) {
  if (!a || !b) return a === b;
  return (
    a.freq === b.freq &&
    normalizeInterval(a.interval) === normalizeInterval(b.interval) &&
    sameDays(a.weekdays ?? [], b.weekdays ?? []) &&
    a.until === b.until &&
    a.count === b.count
  );
}

const everyLabel = (interval: number, unit: string) =>
  interval === 1 ? `Every ${unit}` : `Every ${interval} ${unit}s`;

/** The rule in plain words: "Every 2 weeks on Mon, Thu, 10 times". */
export function describeRecurrence(rule: RecurrenceRule) {
  const interval = normalizeInterval(rule.interval);
  const weekdays = rule.weekdays ?? [];
  let base: string;

  if (rule.freq === "weekly" && weekdays.length > 0) {
    base =
      interval === 1 && sameDays(weekdays, WORKING_WEEK)
        ? "Every weekday"
        : `${everyLabel(interval, "week")} on ${sortedDays(weekdays).map((day) => WEEKDAY_LABEL[day]).join(", ")}`;
  } else {
    const unit = { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[rule.freq];
    base = everyLabel(interval, unit);
  }

  if (rule.count !== undefined) return `${base}, ${rule.count} times`;
  if (rule.until) {
    const until = parse(rule.until, "yyyy-MM-dd", new Date());
    if (isValid(until)) return `${base}, until ${format(until, "d MMM yyyy")}`;
  }
  return base;
}

/** Reads a stored rule, or nothing when it is missing or malformed. */
export function parseRecurrence(value: string | undefined): RecurrenceRule | undefined {
  if (!value) return undefined;
  try {
    const rule: unknown = JSON.parse(value);
    if (
      typeof rule === "object" && rule !== null &&
      "freq" in rule && ["daily", "weekly", "monthly", "yearly"].includes(String(rule.freq)) &&
      "interval" in rule && typeof rule.interval === "number"
    ) return rule as RecurrenceRule;
  } catch {}
  return undefined;
}
