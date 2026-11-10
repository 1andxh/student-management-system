import { useQueries, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { EmptyState } from "../../components/ui/empty-state";
import { PageHeader } from "../../components/ui/page-header";
import { Skeleton } from "../../components/ui/skeleton";
import type { components } from "../../lib/api-schema";
import { averagePercent } from "../../lib/gradebook";
import { classes, student } from "../../lib/queries";
import { useSchoolDirectory, type ClassLabel } from "../../lib/school";
import { useMyClasses } from "../../lib/use-my-classes";

export const Route = createFileRoute("/student/grades")({
  component: StudentGrades,
});

type Assessment = components["schemas"]["AssessmentRead"];
type Grade = components["schemas"]["GradeRead"];

const percent = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const shortDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const trim = (v: string) => String(Number(v));

/**
 * The student's own marks, one card per class. Only their own: the API
 * answers /grades with the caller's grades whatever is asked (ADR 0018),
 * and refuses the class gradebook to students — so there are no class
 * averages or comparisons here, by design.
 */
function StudentGrades() {
  const myClasses = useMyClasses();
  const grades = useQuery(student.myGrades());
  const directory = useSchoolDirectory();
  const active = myClasses.rows.filter((r) => r.enrollment.status === "active");
  const assessmentQueries = useQueries({ queries: active.map((r) => classes.assessments(r.cls.id)) });

  const gradeByAssessment = new Map((grades.data ?? []).map((g) => [g.assessment_id, g]));
  const loading = myClasses.isPending || grades.isPending || directory.isPending || assessmentQueries.some((q) => q.isPending);

  const cards = active
    .map((row, i) => ({ row, label: directory.labelFor(row.cls), assessments: assessmentQueries[i]?.data ?? [] }))
    .sort((a, b) => a.label.subject.localeCompare(b.label.subject));

  const overall = averagePercent(
    cards.flatMap((c) => c.assessments.map((a) => ({ score: gradeByAssessment.get(a.id)?.score ?? null, max: a.max_score }))),
  );

  return (
    <>
      <PageHeader
        title="Grades"
        description={overall === null ? "Your marks, by class." : `Your marks, by class. Overall average ${percent.format(overall)}%.`}
      />
      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        {loading
          ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-44 w-full rounded-lg" />)
          : cards.map((c) => <ClassGrades key={c.row.cls.id} label={c.label} assessments={c.assessments} gradeFor={(id) => gradeByAssessment.get(id)} />)}
      </div>
      {!loading && cards.length === 0 && (
        <div className="mt-8 rounded-lg bg-surface shadow-card">
          <EmptyState title="No classes yet" description="Once you’re enrolled in classes, your marks appear here." />
        </div>
      )}
    </>
  );
}

function ClassGrades({ label, assessments, gradeFor }: { label: ClassLabel; assessments: Assessment[]; gradeFor: (assessmentId: string) => Grade | undefined }) {
  const sorted = [...assessments].sort((a, b) => a.date.localeCompare(b.date));
  const avg = averagePercent(sorted.map((a) => ({ score: gradeFor(a.id)?.score ?? null, max: a.max_score })));

  return (
    <section aria-label={label.subject} className="rounded-lg bg-surface shadow-card">
      <header className="flex items-start justify-between gap-4 px-5 pb-3 pt-4">
        <div className="min-w-0">
          <h2 className="text-lead font-semibold">{label.subject}</h2>
          <p className="text-small text-ink-3">{label.teacher ?? "—"}</p>
        </div>
        {avg === null ? (
          // Quiet when there's nothing to average: an empty state shouldn't
          // be the loudest thing on the card. And only when there *are*
          // assessments — otherwise the body already says there are none.
          sorted.length > 0 && <p className="pt-1 text-small text-ink-3">No marks yet</p>
        ) : (
          <div className="text-right">
            <p className="font-mono text-title font-semibold">{percent.format(avg)}%</p>
            <p className="text-caption text-ink-3">average</p>
          </div>
        )}
      </header>
      {sorted.length === 0 ? (
        <p className="border-t border-line px-5 py-4 text-small text-ink-3">No assessments yet.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {sorted.map((a) => {
            const grade = gradeFor(a.id);
            return (
              <li key={a.id} className="flex items-center justify-between gap-4 px-5 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{a.name}</span>
                  <span className="block font-mono text-caption text-ink-3">{shortDate.format(new Date(`${a.date}T00:00:00`))}</span>
                </span>
                {grade ? (
                  <span className="text-right font-mono">
                    <span className="block font-medium">
                      {trim(grade.score)}
                      <span className="text-ink-3"> / {trim(a.max_score)}</span>
                    </span>
                    <span className="block text-caption text-ink-3">{percent.format((Number(grade.score) / Number(a.max_score)) * 100)}%</span>
                  </span>
                ) : (
                  // Neutral, not red pen: for a student "not graded yet"
                  // isn't something to act on (ADR 0029).
                  <span className="text-small text-ink-3">Not graded yet</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
