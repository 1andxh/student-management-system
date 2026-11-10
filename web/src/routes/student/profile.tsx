import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "../../components/ui/page-header";
import { Skeleton } from "../../components/ui/skeleton";
import { student } from "../../lib/queries";

export const Route = createFileRoute("/student/profile")({
  component: StudentProfile,
});

const longDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long", year: "numeric" });
const STATUS = { active: "Enrolled", inactive: "Inactive", graduated: "Graduated", withdrawn: "Withdrawn" } as const;

/** Read-only: students can't edit their own record, and there's no
 *  student change-request flow (teachers have one, ADR 0014). */
function StudentProfile() {
  const me = useQuery(student.me());
  return (
    <>
      <PageHeader title="Profile" description="Your details as the school holds them." />
      <div className="mt-8 max-w-3xl">
        {!me.data ? (
          <Skeleton className="h-64 w-full rounded-lg" />
        ) : (
          <>
            <dl className="grid gap-x-6 gap-y-5 rounded-lg bg-surface p-6 shadow-card sm:grid-cols-2">
              {[
                ["Name", `${me.data.first_name} ${me.data.last_name}`],
                ["Student number", me.data.student_number, true],
                ["Date of birth", longDate.format(new Date(`${me.data.date_of_birth}T00:00:00`))],
                ["Email", me.data.email],
                ["Guardian", me.data.guardian_name],
                ["Guardian’s phone", me.data.guardian_phone, true],
                ["Status", STATUS[me.data.enrollment_status]],
              ].map(([term, value, mono]) => (
                <div key={String(term)}>
                  <dt className="text-small text-ink-3">{term}</dt>
                  <dd className={`mt-0.5 font-medium ${mono ? "font-mono" : ""}`}>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-small text-ink-3">Something wrong? Ask the school office to correct it.</p>
          </>
        )}
      </div>
    </>
  );
}
