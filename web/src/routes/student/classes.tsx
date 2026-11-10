import { createFileRoute } from "@tanstack/react-router";

import { EmptyState } from "../../components/ui/empty-state";
import { PageHeader } from "../../components/ui/page-header";
import { Skeleton } from "../../components/ui/skeleton";
import { useSchoolDirectory } from "../../lib/school";
import { useMyClasses } from "../../lib/use-my-classes";

export const Route = createFileRoute("/student/classes")({
  component: StudentClasses,
});

const STATUS = { active: null, dropped: "Dropped", completed: "Completed" } as const;

function StudentClasses() {
  const myClasses = useMyClasses();
  const directory = useSchoolDirectory();
  const loading = myClasses.isPending || directory.isPending;
  const rows = myClasses.rows
    .map((r) => ({ ...r, label: directory.labelFor(r.cls) }))
    // Current classes first, then by subject.
    .sort((a, b) => Number(a.enrollment.status !== "active") - Number(b.enrollment.status !== "active") || a.label.subject.localeCompare(b.label.subject));

  return (
    <>
      <PageHeader title="My classes" description="What you’re enrolled in this year." />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {loading
          ? Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-32 w-full rounded-lg" />)
          : rows.map(({ cls, enrollment, label }) => (
              <div key={cls.id} className={`rounded-lg bg-surface p-5 shadow-card ${enrollment.status !== "active" ? "opacity-75" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="text-lead font-semibold">{label.subject}</p>
                  {STATUS[enrollment.status] && <span className="rounded-full bg-inset px-2 py-0.5 text-caption font-medium text-ink-2">{STATUS[enrollment.status]}</span>}
                </div>
                <p className="mt-0.5 text-ink-2">{label.teacher ?? "Teacher to be confirmed"}</p>
                {/* No section here: it's always the student's own. */}
                <p className="mt-4 text-small text-ink-3">{[label.room, label.term && `${label.term} term`].filter(Boolean).join(" · ")}</p>
              </div>
            ))}
      </div>
      {!loading && rows.length === 0 && (
        <div className="mt-8 rounded-lg bg-surface shadow-card">
          <EmptyState title="You aren’t enrolled in any classes yet" description="When you’re assigned to a section, you’re enrolled in all of its classes." />
        </div>
      )}
    </>
  );
}
