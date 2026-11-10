import { useQueries } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import type { ClassInfo } from "../../components/schedule/today";
import { Timetable } from "../../components/schedule/week-grid";
import { EmptyState } from "../../components/ui/empty-state";
import { PageHeader } from "../../components/ui/page-header";
import { Skeleton } from "../../components/ui/skeleton";
import { reference, teacher } from "../../lib/queries";
import { useSchoolDirectory } from "../../lib/school";
import { useMyClasses } from "../../lib/use-my-classes";
import { useNow } from "../../lib/use-now";

export const Route = createFileRoute("/student/timetable")({
  component: StudentTimetable,
});

function StudentTimetable() {
  const now = useNow();
  const [timetable, periods] = useQueries({ queries: [teacher.myTimetable(), reference.periods()] });
  const directory = useSchoolDirectory();
  const myClasses = useMyClasses();

  const infoFor = (classId: string): ClassInfo | null => {
    const cls = myClasses.byId.get(classId);
    if (!cls) return null;
    const label = directory.labelFor(cls);
    return { subject: label.subject, detail: label.teacher, room: label.room };
  };

  return (
    <>
      <PageHeader title="Timetable" description="Your section’s week. The same every week of the term." />
      <div className="mt-8">
        {!timetable.data || !periods.data ? (
          <Skeleton className="h-80 w-full rounded-lg" />
        ) : timetable.data.length === 0 ? (
          <div className="rounded-lg bg-surface shadow-card">
            <EmptyState title="No timetable yet" description="Your section’s classes haven’t been scheduled yet." />
          </div>
        ) : (
          <Timetable slots={timetable.data} periods={periods.data} infoFor={infoFor} now={now} />
        )}
      </div>
    </>
  );
}
