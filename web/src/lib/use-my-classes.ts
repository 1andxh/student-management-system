import { useQueries, useQuery } from "@tanstack/react-query";

import type { components } from "./api-schema";
import { classes, student } from "./queries";

type Enrollment = components["schemas"]["EnrollmentRead"];
type ClassRead = components["schemas"]["ClassRead"];

/** A student's enrollments joined to their classes: enrollments give class
 *  ids (self-scoped, ADR 0023), each class is then fetched once and cached
 *  under its own key, so other screens reuse it. */
export function useMyClasses() {
  const enrollments = useQuery(student.myEnrollments());
  const classQueries = useQueries({
    queries: (enrollments.data ?? []).map((e) => classes.detail(e.class_id)),
  });
  const byId = new Map(classQueries.flatMap((q) => (q.data ? [[q.data.id, q.data] as const] : [])));
  const rows: { enrollment: Enrollment; cls: ClassRead }[] = (enrollments.data ?? []).flatMap((enrollment) => {
    const cls = byId.get(enrollment.class_id);
    return cls ? [{ enrollment, cls }] : [];
  });
  return {
    isPending: enrollments.isPending || classQueries.some((q) => q.isPending),
    rows,
    byId,
  };
}
