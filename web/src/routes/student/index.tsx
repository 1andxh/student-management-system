import { useQueries } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { DaySchedule, greeting, NowCard, todayLine, type ClassInfo } from "../../components/schedule/today";
import { PageHeader } from "../../components/ui/page-header";
import { Skeleton } from "../../components/ui/skeleton";
import { reference, student, teacher } from "../../lib/queries";
import { planDay } from "../../lib/schedule";
import { useSchoolDirectory } from "../../lib/school";
import { useMyClasses } from "../../lib/use-my-classes";
import { useNow } from "../../lib/use-now";

export const Route = createFileRoute("/student/")({
  component: StudentToday,
});

function StudentToday() {
  const now = useNow();
  // /timetable/me answers with the caller's own slots: a teacher's lessons,
  // or the student's section's week. Same endpoint, same cache key.
  const [me, timetable, periods] = useQueries({ queries: [student.me(), teacher.myTimetable(), reference.periods()] });
  const directory = useSchoolDirectory();
  const myClasses = useMyClasses();

  const plan = timetable.data && periods.data ? planDay(timetable.data, periods.data, now) : null;
  // A student is always in their own section; what tells lessons apart for
  // them is who teaches it.
  const infoFor = (classId: string): ClassInfo | null => {
    const cls = myClasses.byId.get(classId);
    if (!cls) return null;
    const label = directory.labelFor(cls);
    return { subject: label.subject, detail: label.teacher, room: label.room };
  };

  return (
    <>
      <PageHeader title={me.data ? `${greeting(now)}, ${me.data.first_name}` : greeting(now)} description={todayLine(now, plan)} />
      <div className="mt-8 max-w-3xl space-y-6">
        {plan ? <NowCard plan={plan} infoFor={infoFor} now={now} /> : <Skeleton className="h-36 w-full rounded-lg" />}
        {plan && plan.items.length > 0 && <DaySchedule plan={plan} infoFor={infoFor} />}
      </div>
    </>
  );
}
