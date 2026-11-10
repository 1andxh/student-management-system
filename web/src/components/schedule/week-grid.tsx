import { useState } from "react";

import type { components } from "../../lib/api-schema";
import { Tab, TabList, TabPanel, Tabs } from "../ui/tabs";
import { minutesOf, weekdayOf, type Weekday } from "../../lib/schedule";
import { formatTime } from "../../lib/school";
import type { ClassInfo } from "./today";

type Slot = components["schemas"]["ScheduleSlotRead"];
type Period = components["schemas"]["PeriodRead"];

const DAYS: { key: Weekday; label: string; short: string }[] = [
  { key: "monday", label: "Monday", short: "Mon" },
  { key: "tuesday", label: "Tuesday", short: "Tue" },
  { key: "wednesday", label: "Wednesday", short: "Wed" },
  { key: "thursday", label: "Thursday", short: "Thu" },
  { key: "friday", label: "Friday", short: "Fri" },
];

/**
 * A weekly timetable: periods down, Monday–Friday across, today's column
 * and the period in progress highlighted. A real table (row and column
 * headers), so a screen reader announces "Tuesday, Period 2: Science".
 * Scrolls sideways on phones with the period column pinned.
 */
export function WeekGrid({ slots, periods, infoFor, now }: { slots: Slot[]; periods: Period[]; infoFor: (classId: string) => ClassInfo | null; now: Date }) {
  const sorted = [...periods].sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time));
  const at = new Map(slots.map((s) => [`${s.day_of_week}:${s.period_id}`, s]));
  const today = weekdayOf(now);
  const minute = now.getHours() * 60 + now.getMinutes();

  return (
    <div className="overflow-hidden rounded-lg bg-surface shadow-card">
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[44rem] table-fixed border-collapse text-left">
          <caption className="sr-only">Weekly timetable</caption>
          <colgroup>
            <col className="w-28" />
            {DAYS.map((d) => (
              <col key={d.key} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-line bg-inset text-small">
              <th scope="col" className="sticky left-0 z-[1] bg-inset px-4 py-2.5 font-medium text-ink-3">
                <span className="sr-only">Period</span>
              </th>
              {DAYS.map((d) => (
                <th key={d.key} scope="col" className={`px-3 py-2.5 font-medium ${d.key === today ? "text-accent-ink" : "text-ink-3"}`}>
                  <abbr title={d.label} className="no-underline">
                    {d.short}
                  </abbr>
                  {d.key === today && <span className="ml-1.5 text-caption">· today</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((period) => {
              const inProgress = minute >= minutesOf(period.start_time) && minute < minutesOf(period.end_time);
              return (
                <tr key={period.id} className="border-b border-line last:border-b-0">
                  <th scope="row" className="sticky left-0 z-[1] bg-surface px-4 py-3 align-top font-normal">
                    <span className="block text-small font-medium">{period.name}</span>
                    <span className="block font-mono text-caption text-ink-3">{formatTime(period.start_time)}</span>
                  </th>
                  {DAYS.map((d) => {
                    const slot = at.get(`${d.key}:${period.id}`);
                    const info = slot ? infoFor(slot.class_id) : null;
                    const isNow = d.key === today && inProgress && slot;
                    return (
                      <td key={d.key} className={`p-1.5 align-top ${d.key === today ? "bg-accent-tint/30" : ""}`}>
                        {slot ? (
                          <div className={`h-full rounded-md px-2.5 py-2 ${isNow ? "bg-accent-tint ring-1 ring-accent/40" : "bg-inset"}`}>
                            <span className="block truncate text-small font-medium">{info?.subject ?? "Class"}</span>
                            <span className="block truncate text-caption text-ink-3">{[info?.room, info?.detail].filter(Boolean).join(" · ")}</span>
                            {isNow && <span className="mt-1 block text-caption font-medium text-accent-ink">Now</span>}
                          </div>
                        ) : (
                          <span className="sr-only">Free</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * The timetable for any screen: the week grid where there's room, one day at
 * a time on phones. A five-column grid at 390px either scrolls sideways with
 * nothing hinting there's more (Wed–Fri off-screen) or truncates every
 * teacher's name, and students mostly read this on a phone. Switched by CSS
 * breakpoint, so nothing is measured in JavaScript.
 */
export function Timetable(props: { slots: Slot[]; periods: Period[]; infoFor: (classId: string) => ClassInfo | null; now: Date }) {
  return (
    <>
      <div className="hidden md:block">
        <WeekGrid {...props} />
      </div>
      <div className="md:hidden">
        <DayView {...props} />
      </div>
    </>
  );
}

function DayView({ slots, periods, infoFor, now }: { slots: Slot[]; periods: Period[]; infoFor: (classId: string) => ClassInfo | null; now: Date }) {
  const today = weekdayOf(now);
  const [day, setDay] = useState<Weekday>(today ?? "monday");
  const sorted = [...periods].sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time));
  const at = new Map(slots.map((s) => [`${s.day_of_week}:${s.period_id}`, s]));
  const minute = now.getHours() * 60 + now.getMinutes();

  return (
    <Tabs selectedKey={day} onSelectionChange={(key) => setDay(key as Weekday)}>
      <TabList aria-label="Day">
        {DAYS.map((d) => (
          <Tab key={d.key} id={d.key}>
            <abbr title={d.label} className={`no-underline ${d.key === today ? "text-accent-ink" : ""}`}>
              {d.short}
            </abbr>
          </Tab>
        ))}
      </TabList>
      {DAYS.map((d) => (
        <TabPanel key={d.key} id={d.key}>
          <ol className="divide-y divide-line rounded-lg bg-surface shadow-card">
            {sorted.map((period) => {
              const slot = at.get(`${d.key}:${period.id}`);
              const info = slot ? infoFor(slot.class_id) : null;
              const isNow = d.key === today && slot && minute >= minutesOf(period.start_time) && minute < minutesOf(period.end_time);
              return (
                <li key={period.id} className={`grid grid-cols-[5.5rem_1fr] items-center gap-4 px-4 py-3 ${isNow ? "bg-accent-tint/60" : ""}`}>
                  <span className="whitespace-nowrap">
                    <span className="block text-small font-medium">{period.name}</span>
                    <span className="block font-mono text-caption text-ink-3">{formatTime(period.start_time)}</span>
                  </span>
                  {slot ? (
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium">{info?.subject ?? "Class"}</span>
                        {isNow && <span className="rounded-full bg-accent px-2 py-0.5 text-caption font-medium text-on-accent">Now</span>}
                      </span>
                      <span className="block truncate text-small text-ink-3">{[info?.room, info?.detail].filter(Boolean).join(" · ")}</span>
                    </span>
                  ) : (
                    <span className="text-small text-ink-3">Free</span>
                  )}
                </li>
              );
            })}
          </ol>
        </TabPanel>
      ))}
    </Tabs>
  );
}
