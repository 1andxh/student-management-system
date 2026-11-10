import { Link } from "@tanstack/react-router";

import type { ClassLabel } from "../../lib/school";

/** A class as a card linking to its page. Subject first (what), then the
 *  group (who), then room/term (where/when) in decreasing emphasis. */
export function ClassCard({ classId, label }: { classId: string; label: ClassLabel }) {
  return (
    <Link
      to="/teacher/classes/$classId"
      params={{ classId }}
      className="group block rounded-lg bg-surface p-5 shadow-card outline-none transition-shadow duration-150 ease-soft hover:shadow-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <p className="text-lead font-semibold">{label.subject}</p>
      <p className="mt-0.5 text-ink-2">{label.group ?? "No section"}</p>
      <p className="mt-4 text-small text-ink-3">{[label.room, label.term && `${label.term} term`].filter(Boolean).join(" · ")}</p>
    </Link>
  );
}
