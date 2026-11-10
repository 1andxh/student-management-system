import { useQueries } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { DaySchedule, greeting, NowCard, todayLine, type ClassInfo, type ClassLink } from "../../components/schedule/today";
import { ClassCard } from "../../components/teacher/class-card";
import { EmptyState } from "../../components/ui/empty-state";
import { PageHeader } from "../../components/ui/page-header";
import { Skeleton } from "../../components/ui/skeleton";
import { reference, teacher } from "../../lib/queries";
import { planDay } from "../../lib/schedule";
import { useSchoolDirectory } from "../../lib/school";
import { useNow } from "../../lib/use-now";

export const Route = createFileRoute("/teacher/")({
  component: TeacherToday,
});

/** Teachers have a page per class, so Today's rows link to it. */
const ToClassPage: ClassLink = ({ classId, className, children }) => (
  <Link to="/teacher/classes/$classId" params={{ classId }} className={className}>
    {children}
  </Link>
);

function TeacherToday() {
  const now = useNow();
  const [me, myClasses, timetable, periods] = useQueries({
    queries: [teacher.me(), teacher.myClasses(), teacher.myTimetable(), reference.periods()],
  });
  const directory = useSchoolDirectory();

  const classesById = new Map(myClasses.data?.map((c) => [c.id, c]));
  const plan = timetable.data && periods.data ? planDay(timetable.data, periods.data, now) : null;
  // A teacher already knows who teaches it; what tells two of their lessons
  // apart is the group.
  const infoFor = (classId: string): ClassInfo | null => {
    const cls = classesById.get(classId);
    if (!cls) return null;
    const label = directory.labelFor(cls);
    return { subject: label.subject, detail: label.group, room: label.room };
  };

  return (
    <>
      <PageHeader title={me.data ? `${greeting(now)}, ${me.data.first_name}` : greeting(now)} description={todayLine(now, plan)} />
      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="space-y-6">
          {plan ? <NowCard plan={plan} infoFor={infoFor} now={now} link={ToClassPage} /> : <Skeleton className="h-36 w-full rounded-lg" />}
          {plan && plan.items.length > 0 && <DaySchedule plan={plan} infoFor={infoFor} link={ToClassPage} />}
        </div>
        <section aria-labelledby="my-classes">
          <h2 id="my-classes" className="text-small font-medium text-ink-2">
            My classes
          </h2>
          <div className="mt-3 grid gap-3">
            {myClasses.isPending || directory.isPending
              ? Array.from({ length: 2 }, (_, i) => <Skeleton key={i} className="h-28 w-full rounded-lg" />)
              : myClasses.data?.map((cls) => <ClassCard key={cls.id} classId={cls.id} label={directory.labelFor(cls)} />)}
            {myClasses.data?.length === 0 && (
              <div className="rounded-lg bg-surface shadow-card">
                <EmptyState title="You aren’t teaching any classes yet" description="An admin assigns classes to teachers." />
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
