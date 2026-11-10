import { useQueries } from "@tanstack/react-query";

import type { components } from "./api-schema";
import { reference } from "./queries";

type ClassRead = components["schemas"]["ClassRead"];

export interface ClassLabel {
  /** "Mathematics" */
  subject: string;
  /** "Grade 7, Section A", or null for a class not attached to a section. */
  group: string | null;
  /** "Ada Lovelace" */
  teacher: string | null;
  room: string | null;
  term: string | null;
}

/**
 * A class from the API is only ids (subject, section, term). This joins it
 * with the reference lists into something a person can read. Missing
 * references degrade to a placeholder instead of breaking the page.
 */
export function useSchoolDirectory() {
  const [subjects, sections, gradeLevels, terms, teachers] = useQueries({
    queries: [reference.subjects(), reference.sections(), reference.gradeLevels(), reference.terms(), reference.teachers()],
  });

  const subjectsById = new Map(subjects.data?.map((s) => [s.id, s]));
  const sectionsById = new Map(sections.data?.map((s) => [s.id, s]));
  const gradeLevelsById = new Map(gradeLevels.data?.map((g) => [g.id, g]));
  const termsById = new Map(terms.data?.map((t) => [t.id, t]));
  const teachersById = new Map(teachers.data?.map((t) => [t.id, t]));

  function labelFor(cls: Pick<ClassRead, "subject_id" | "section_id" | "term_id" | "room" | "teacher_id">): ClassLabel {
    const section = cls.section_id ? sectionsById.get(cls.section_id) : undefined;
    const level = section ? gradeLevelsById.get(section.grade_level_id) : undefined;
    return {
      subject: subjectsById.get(cls.subject_id)?.name ?? "Class",
      group: section ? `${level?.name ?? "Grade"}, Section ${section.name}` : null,
      teacher: (() => {
        const t = teachersById.get(cls.teacher_id);
        return t ? `${t.first_name} ${t.last_name}` : null;
      })(),
      room: cls.room ?? null,
      term: termsById.get(cls.term_id)?.name ?? null,
    };
  }

  return {
    isPending: subjects.isPending || sections.isPending || gradeLevels.isPending || terms.isPending || teachers.isPending,
    labelFor,
  };
}

const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

/** "08:45:00" → the user's locale format ("08:45" or "8:45 AM"). */
export function formatTime(value: string): string {
  const [h = "0", m = "0"] = value.split(":");
  const date = new Date();
  date.setHours(Number(h), Number(m), 0, 0);
  return time.format(date);
}
