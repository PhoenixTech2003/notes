import { addDays, format } from "date-fns";

/**
 * Push reminders as the To-do app keeps them, ported from its
 * `convex/notifications/reminderTimes.ts`: an entry reminds at any number of
 * absolute moments (epoch ms, ascending). While an entry is being edited a
 * reminder is held relative to the due moment, so it follows the due date.
 */
export type ReminderChoice = { offset: number } | { at: number };

export const MAX_REMINDERS = 10;

/** Minutes before the due moment. A day without a time is due at 09:00. */
export function reminderOffsets(dueTime: string | null | undefined) {
  return dueTime
    ? [
        { label: "At due time", offset: 0 },
        { label: "10 minutes before", offset: 10 },
        { label: "1 hour before", offset: 60 },
        { label: "1 day before", offset: 1440 },
      ]
    : [
        { label: "That morning (09:00)", offset: 0 },
        { label: "The day before (09:00)", offset: 1440 },
      ];
}

export function resolveReminder(choice: ReminderChoice, dueDate: string | null | undefined, dueTime: string | null | undefined) {
  if ("at" in choice) return choice.at;
  if (!dueDate) return null;
  const due = new Date(`${dueDate}T${dueTime || "09:00"}:00`);
  // Whole days step by calendar day so the time survives DST changes.
  return choice.offset % 1440 === 0 ? addDays(due, -choice.offset / 1440).getTime() : due.getTime() - choice.offset * 60_000;
}

export function sortReminders(list: number[]) {
  return [...new Set(list)].sort((a, b) => a - b);
}

/** The form choices for saved reminders, presets where they match. */
export function reminderChoices(list: number[], dueDate: string | null | undefined, dueTime: string | null | undefined): ReminderChoice[] {
  return list.map((at) => {
    const preset = dueDate ? reminderOffsets(dueTime).find(({ offset }) => resolveReminder({ offset }, dueDate, dueTime) === at) : undefined;
    return preset ? { offset: preset.offset } : { at };
  });
}

/** The moments a form's choices come to, earliest first, without repeats. */
export function resolveReminders(choices: ReminderChoice[], dueDate: string | null | undefined, dueTime: string | null | undefined) {
  return sortReminders(choices.map((choice) => resolveReminder(choice, dueDate, dueTime)).filter((at): at is number => at !== null));
}

export const describeReminder = (at: number) => format(at, "EEE d MMM 'at' HH:mm");

/** Reads a stored reminder list, ignoring anything malformed. */
export function parseReminders(value: string | undefined): number[] {
  if (!value) return [];
  try {
    const list: unknown = JSON.parse(value);
    return Array.isArray(list) ? sortReminders(list.filter((at): at is number => typeof at === "number")) : [];
  } catch {
    return [];
  }
}
