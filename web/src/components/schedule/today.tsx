import { minutesOf, type DayPlan, type PlannedSlot } from "../../lib/schedule";
import { formatTime } from "../../lib/school";

/** What a schedule row shows for a class: shared by teacher and student
 *  Today, which differ only in the detail line (teachers see the section,
 *  students see who teaches it) and in whether a row links anywhere. */
export interface ClassInfo {
  subject: string;
  detail: string | null;
  room: string | null;
}

/** Wraps a row or the Now card in a link when the viewer has a page to go
 *  to (teachers: the class page). Students have none, so it's optional. */
export type ClassLink = React.ComponentType<{ classId: string; className: string; children: React.ReactNode }>;

function Wrap({ link: Link, classId, className, children }: { link?: ClassLink; classId: string; className: string; children: React.ReactNode }) {
  return Link ? (
    <Link classId={classId} className={className}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

const interactive =
  "outline-none transition-shadow duration-150 ease-soft hover:shadow-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** The one thing to know at a glance: where you should be. */
export function NowCard({ plan, infoFor, now, link }: { plan: DayPlan; infoFor: (classId: string) => ClassInfo | null; now: Date; link?: ClassLink }) {
  const current = plan.now;
  const shown = current ?? plan.next;

  if (!shown) {
    const weekend = !plan.weekday;
    const none = plan.items.length === 0;
    return (
      <div className="rounded-lg bg-surface p-6 shadow-card">
        <p className="text-title font-semibold">{weekend || none ? "No classes today" : "That’s all for today"}</p>
        <p className="mt-1 text-ink-2">{weekend ? "It’s the weekend." : none ? "Nothing on the timetable for today." : "The last class has finished."}</p>
      </div>
    );
  }

  const info = infoFor(shown.classId);
  const start = minutesOf(shown.period.start_time);
  const end = minutesOf(shown.period.end_time);
  const minute = now.getHours() * 60 + now.getMinutes();
  const progress = current ? Math.min(1, Math.max(0, (minute - start) / (end - start))) : 0;

  return (
    <Wrap link={link} classId={shown.classId} className={`block rounded-lg bg-surface p-6 shadow-card ${link ? interactive : ""}`}>
      <div className="flex items-center justify-between gap-4">
        <span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-0.5 text-small font-medium ${current ? "bg-accent-tint text-accent-ink" : "bg-inset text-ink-2"}`}>
          {current && <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />}
          {current ? "Now" : `Next at ${formatTime(shown.period.start_time)}`}
        </span>
        <span className="font-mono text-small text-ink-3">{current ? `until ${formatTime(shown.period.end_time)}` : shown.period.name}</span>
      </div>
      <p className="mt-4 text-display font-semibold">{info?.subject ?? "Class"}</p>
      <p className="mt-1 text-lead text-ink-2">{[info?.detail, info?.room].filter(Boolean).join(" · ")}</p>
      {current && (
        // Progress through the period: scaleX on a full-width bar (transform
        // only, ADR 0029). Announced as a progressbar, not just painted.
        <div
          role="progressbar"
          aria-label={`${shown.period.name} progress`}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-6 h-1.5 overflow-hidden rounded-full bg-well"
        >
          <div className="h-full origin-left rounded-full bg-accent transition-transform duration-500 ease-soft" style={{ transform: `scaleX(${progress})` }} />
        </div>
      )}
    </Wrap>
  );
}

export function DaySchedule({ plan, infoFor, link }: { plan: DayPlan; infoFor: (classId: string) => ClassInfo | null; link?: ClassLink }) {
  return (
    <section aria-labelledby="today-schedule" className="rounded-lg bg-surface shadow-card">
      <h2 id="today-schedule" className="px-5 pb-2 pt-4 text-small font-medium text-ink-2">
        Today’s schedule
      </h2>
      <ol className="divide-y divide-line">
        {plan.items.map((item) => (
          <li key={item.slotId}>
            <ScheduleRow item={item} info={infoFor(item.classId)} link={link} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function ScheduleRow({ item, info, link }: { item: PlannedSlot; info: ClassInfo | null; link?: ClassLink }) {
  const isNow = item.status === "now";
  const isPast = item.status === "past";
  const row = `grid grid-cols-[6rem_1fr_auto] items-center gap-4 px-5 py-3.5 ${isNow ? "bg-accent-tint/60" : ""} ${
    link ? "outline-none transition-colors duration-150 ease-soft hover:bg-row-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent" : ""
  }`;
  return (
    <Wrap link={link} classId={item.classId} className={row}>
      {/* Start on its own line, end beneath: a "10:40 AM–11:25 AM" range
          wraps mid-way in a narrow column. */}
      <span className="whitespace-nowrap font-mono">
        <span className={`block text-small ${isPast ? "text-ink-3" : "text-ink-2"}`}>{formatTime(item.period.start_time)}</span>
        <span className="block text-caption text-ink-3">until {formatTime(item.period.end_time)}</span>
      </span>
      <span className="min-w-0">
        <span className={`block truncate font-medium ${isPast ? "text-ink-3" : "text-ink"}`}>{info?.subject ?? "Class"}</span>
        <span className="block truncate text-small text-ink-3">{[item.period.name, info?.detail].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="flex items-center gap-3 text-small text-ink-3">
        {info?.room}
        {isNow && (
          <span aria-current="time" className="rounded-full bg-accent px-2 py-0.5 text-caption font-medium text-on-accent">
            Now
          </span>
        )}
      </span>
    </Wrap>
  );
}

const greetings = ["Good morning", "Good afternoon", "Good evening"] as const;
export function greeting(now: Date): string {
  const h = now.getHours();
  return greetings[h < 12 ? 0 : h < 17 ? 1 : 2];
}

const longDate = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" });
export function todayLine(now: Date, plan: DayPlan | null): string {
  const n = plan?.items.length ?? 0;
  return `${longDate.format(now)}${plan?.weekday ? ` · ${n === 0 ? "no classes" : n === 1 ? "1 class" : `${n} classes`} today` : ""}`;
}
