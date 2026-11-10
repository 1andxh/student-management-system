import { queryOptions } from "@tanstack/react-query";

import { api, unwrap } from "./api";

/**
 * Every server read the screens use, as TanStack Query options: one place
 * for each cache key, so a mutation can invalidate exactly what it changed
 * (e.g. setting a score invalidates that class's gradebook, nothing else).
 *
 * Reference lists (subjects, sections, …) are small and rarely change, so
 * they're fetched whole (the API caps a page at 200) and kept fresh for
 * five minutes instead of refetched on every screen.
 */

const REFERENCE = { staleTime: 5 * 60_000 } as const;
const ALL = { limit: 200 } as const;

export const reference = {
  subjects: () =>
    queryOptions({ queryKey: ["subjects"], queryFn: () => unwrap(api.GET("/subjects", { params: { query: ALL } })), ...REFERENCE }),
  sections: () =>
    queryOptions({ queryKey: ["sections"], queryFn: () => unwrap(api.GET("/sections", { params: { query: ALL } })), ...REFERENCE }),
  gradeLevels: () =>
    queryOptions({ queryKey: ["grade-levels"], queryFn: () => unwrap(api.GET("/grade-levels", { params: { query: ALL } })), ...REFERENCE }),
  terms: () =>
    queryOptions({ queryKey: ["terms"], queryFn: () => unwrap(api.GET("/terms", { params: { query: ALL } })), ...REFERENCE }),
  teachers: () =>
    queryOptions({ queryKey: ["teachers"], queryFn: () => unwrap(api.GET("/teachers", { params: { query: ALL } })), ...REFERENCE }),
  periods: () =>
    queryOptions({ queryKey: ["periods"], queryFn: () => unwrap(api.GET("/periods", { params: { query: ALL } })), ...REFERENCE }),
};

export const teacher = {
  me: () => queryOptions({ queryKey: ["teachers", "me"], queryFn: () => unwrap(api.GET("/teachers/me")) }),
  myClasses: () => queryOptions({ queryKey: ["teachers", "me", "classes"], queryFn: () => unwrap(api.GET("/teachers/me/classes")) }),
  myTimetable: () => queryOptions({ queryKey: ["timetable", "me"], queryFn: () => unwrap(api.GET("/timetable/me")) }),
  myChangeRequests: () =>
    queryOptions({
      queryKey: ["teachers", "me", "change-requests"],
      queryFn: () => unwrap(api.GET("/teachers/me/change-requests", { params: { query: ALL } })),
    }),
};

/** A student's own data. Every one of these is self-scoped server-side
 *  (ADR 0023): the API answers with the caller's rows whatever is asked. */
export const student = {
  me: () => queryOptions({ queryKey: ["students", "me"], queryFn: () => unwrap(api.GET("/students/me")) }),
  myEnrollments: () =>
    queryOptions({ queryKey: ["enrollments", "me"], queryFn: () => unwrap(api.GET("/enrollments", { params: { query: ALL } })) }),
  myGrades: () => queryOptions({ queryKey: ["grades", "me"], queryFn: () => unwrap(api.GET("/grades", { params: { query: ALL } })) }),
};

export const classes = {
  detail: (classId: string) =>
    queryOptions({
      queryKey: ["classes", classId],
      queryFn: () => unwrap(api.GET("/classes/{class_id}", { params: { path: { class_id: classId } } })),
    }),
  gradebook: (classId: string) =>
    queryOptions({
      queryKey: ["classes", classId, "gradebook"],
      queryFn: () => unwrap(api.GET("/classes/{class_id}/gradebook", { params: { path: { class_id: classId } } })),
    }),
  assessments: (classId: string) =>
    queryOptions({
      queryKey: ["classes", classId, "assessments"],
      queryFn: () => unwrap(api.GET("/assessments", { params: { query: { class_id: classId, ...ALL } } })),
    }),
};
