import type { components } from "./api-schema";

/**
 * "What's on now, and what's next" for a weekly timetable. Pure functions
 * over the API's shapes, so the boundary rules are tested directly
 * (schedule.test.ts) rather than through a rendered page.
 *
 * Times are the school's local wall-clock times ("08:45:00"), compared
 * with the browser's local time: the timetable is a weekly pattern with no
 * dates or time zones in it (ADR 0026).
 */

export type Weekday = components["schemas"]["DayOfWeek"];
type Slot = Pick<components["schemas"]["ScheduleSlotRead"], "id" | "class_id" | "day_of_week" | "period_id">;
type Period = Pick<components["schemas"]["PeriodRead"], "id" | "name" | "start_time" | "end_time">;

export type SlotStatus = "past" | "now" | "upcoming";

export interface PlannedSlot {
  slotId: string;
  classId: string;
  period: Period;
  status: SlotStatus;
}

export interface DayPlan {
  /** null on weekends: the API's timetable is Monday–Friday. */
  weekday: Weekday | null;
  items: PlannedSlot[];
  now: PlannedSlot | null;
  next: PlannedSlot | null;
}

const WEEKDAYS: (Weekday | null)[] = [null, "monday", "tuesday", "wednesday", "thursday", "friday", null];

export function weekdayOf(date: Date): Weekday | null {
  return WEEKDAYS[date.getDay()] ?? null;
}

/** Minutes after midnight for "HH:MM" or "HH:MM:SS". */
export function minutesOf(time: string): number {
  const [h = "0", m = "0"] = time.split(":");
  return Number(h) * 60 + Number(m);
}

export function planDay(slots: Slot[], periods: Period[], at: Date): DayPlan {
  const weekday = weekdayOf(at);
  if (!weekday) return { weekday, items: [], now: null, next: null };

  const periodsById = new Map(periods.map((p) => [p.id, p]));
  const minute = at.getHours() * 60 + at.getMinutes();

  const items = slots
    .filter((slot) => slot.day_of_week === weekday)
    .flatMap((slot) => {
      // A slot can outlive its period only through a race with an admin
      // deleting it (the API refuses while slots use it); skip, don't crash.
      const period = periodsById.get(slot.period_id);
      return period ? [{ slot, period }] : [];
    })
    .sort((a, b) => minutesOf(a.period.start_time) - minutesOf(b.period.start_time))
    .map(({ slot, period }): PlannedSlot => {
      const start = minutesOf(period.start_time);
      const end = minutesOf(period.end_time);
      // End-exclusive: at 08:45 a period that ends at 08:45 is over.
      const status: SlotStatus = minute < start ? "upcoming" : minute < end ? "now" : "past";
      return { slotId: slot.id, classId: slot.class_id, period, status };
    });

  return {
    weekday,
    items,
    now: items.find((item) => item.status === "now") ?? null,
    next: items.find((item) => item.status === "upcoming") ?? null,
  };
}
