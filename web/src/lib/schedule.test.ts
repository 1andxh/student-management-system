import { describe, expect, test } from "vitest";

import { planDay, weekdayOf } from "./schedule";

// Ada's real Monday from the seed data: period 1 and period 4.
const periods = [
  { id: "p1", name: "Period 1", start_time: "08:00:00", end_time: "08:45:00" },
  { id: "p2", name: "Period 2", start_time: "08:50:00", end_time: "09:35:00" },
  { id: "p3", name: "Period 3", start_time: "09:50:00", end_time: "10:35:00" },
  { id: "p4", name: "Period 4", start_time: "10:40:00", end_time: "11:25:00" },
];
const slots = [
  // Deliberately out of order: the plan must sort by start time.
  { id: "s4", class_id: "math-8b", day_of_week: "monday" as const, period_id: "p4" },
  { id: "s1", class_id: "math-7a", day_of_week: "monday" as const, period_id: "p1" },
  { id: "s9", class_id: "sci-7a", day_of_week: "tuesday" as const, period_id: "p2" },
];

/** A local time on Monday 9 November 2026. */
const monday = (hhmm: string) => new Date(`2026-11-09T${hhmm}:00`);

describe("weekdayOf", () => {
  test("maps school days to the API's day names", () => {
    expect(weekdayOf(monday("09:00"))).toBe("monday");
    expect(weekdayOf(new Date("2026-11-13T09:00:00"))).toBe("friday");
  });

  test("weekends have no school day", () => {
    expect(weekdayOf(new Date("2026-11-14T09:00:00"))).toBeNull();
    expect(weekdayOf(new Date("2026-11-15T09:00:00"))).toBeNull();
  });
});

describe("planDay", () => {
  test("lists only today's slots, in time order", () => {
    const plan = planDay(slots, periods, monday("07:00"));

    expect(plan.items.map((i) => i.classId)).toEqual(["math-7a", "math-8b"]);
  });

  test("during a period, that class is now and the following one is next", () => {
    const plan = planDay(slots, periods, monday("08:20"));

    expect(plan.now?.classId).toBe("math-7a");
    expect(plan.next?.classId).toBe("math-8b");
    expect(plan.items.map((i) => i.status)).toEqual(["now", "upcoming"]);
  });

  test("a period is over at its end time, not one minute later", () => {
    const plan = planDay(slots, periods, monday("08:45"));

    expect(plan.now).toBeNull();
    expect(plan.items[0]?.status).toBe("past");
    expect(plan.next?.classId).toBe("math-8b");
  });

  test("between classes there is a next but no now", () => {
    const plan = planDay(slots, periods, monday("09:40"));

    expect(plan.now).toBeNull();
    expect(plan.next?.period.name).toBe("Period 4");
  });

  test("after the last class, nothing is now or next", () => {
    const plan = planDay(slots, periods, monday("15:00"));

    expect(plan.now).toBeNull();
    expect(plan.next).toBeNull();
    expect(plan.items.every((i) => i.status === "past")).toBe(true);
  });

  test("weekends have an empty plan", () => {
    const plan = planDay(slots, periods, new Date("2026-11-14T09:00:00"));

    expect(plan.weekday).toBeNull();
    expect(plan.items).toEqual([]);
  });

  test("a slot whose period no longer exists is skipped, not a crash", () => {
    const plan = planDay([...slots, { id: "x", class_id: "ghost", day_of_week: "monday", period_id: "deleted" }], periods, monday("07:00"));

    expect(plan.items.map((i) => i.classId)).toEqual(["math-7a", "math-8b"]);
  });
});
