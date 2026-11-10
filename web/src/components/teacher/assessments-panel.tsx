import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { api, unwrap } from "../../lib/api";
import type { components } from "../../lib/api-schema";
import { classes } from "../../lib/queries";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../ui/dialog";
import { EmptyState } from "../ui/empty-state";
import { Cell, Column, Row, Table, TableBody, TableFrame, TableHeader } from "../ui/table";
import { toast } from "../ui/toast";
import { ASSESSMENT_TYPES, AssessmentDialog } from "./assessment-dialog";

type Assessment = components["schemas"]["AssessmentRead"];
type Gradebook = components["schemas"]["ClassGradebookRead"];

const longDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const typeLabel = Object.fromEntries(ASSESSMENT_TYPES.map((t) => [t.id, t.label]));

export function AssessmentsPanel({ classId, assessments, gradebook }: { classId: string; assessments: Assessment[]; gradebook: Gradebook | undefined }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Assessment | "new" | null>(null);
  const [deleting, setDeleting] = useState<Assessment | null>(null);

  const remove = useMutation({
    mutationFn: (a: Assessment) => unwrap(api.DELETE("/assessments/{assessment_id}", { params: { path: { assessment_id: a.id } } })),
    onSuccess: (_d, a) => {
      void queryClient.invalidateQueries({ queryKey: classes.assessments(classId).queryKey });
      void queryClient.invalidateQueries({ queryKey: classes.gradebook(classId).queryKey });
      toast({ tone: "success", title: `Deleted ${a.name}` });
    },
  });

  const gradedCount = (id: string) => gradebook?.students.filter((s) => (s.scores[id] ?? null) !== null).length ?? 0;
  const roster = gradebook?.students.length ?? 0;
  const sorted = [...assessments].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="primary" onPress={() => setEditing("new")}>
          Add assessment
        </Button>
      </div>
      <TableFrame>
        <Table aria-label="Assessments">
          <TableHeader>
            <Column id="name" isRowHeader>
              Assessment
            </Column>
            <Column id="type">Type</Column>
            <Column id="date">Date</Column>
            <Column id="max" kind="number">
              Out of
            </Column>
            <Column id="graded" kind="number">
              Graded
            </Column>
            <Column id="actions" kind="number">
              <span className="sr-only">Actions</span>
            </Column>
          </TableHeader>
          <TableBody
            items={sorted}
            renderEmptyState={() => (
              <EmptyState
                title="No assessments yet"
                description="Add one and it appears as a gradebook column, ready for scores."
                action={
                  <Button variant="primary" onPress={() => setEditing("new")}>
                    Add assessment
                  </Button>
                }
              />
            )}
          >
            {(a) => {
              const graded = gradedCount(a.id);
              return (
                <Row id={a.id}>
                  <Cell>
                    <span className="font-medium">{a.name}</span>
                  </Cell>
                  <Cell>{typeLabel[a.type]}</Cell>
                  <Cell>
                    <span className="font-mono text-small text-ink-2">{longDate.format(new Date(`${a.date}T00:00:00`))}</span>
                  </Cell>
                  <Cell kind="number">{String(Number(a.max_score))}</Cell>
                  <Cell kind="number">
                    <span className={graded < roster ? "text-red-pen" : undefined}>
                      {graded} of {roster}
                    </span>
                  </Cell>
                  <Cell kind="number">
                    <span className="inline-flex gap-1">
                      <Button size="sm" variant="quiet" onPress={() => setEditing(a)} aria-label={`Edit ${a.name}`}>
                        Edit
                      </Button>
                      <Button size="sm" variant="quiet" onPress={() => setDeleting(a)} aria-label={`Delete ${a.name}`}>
                        Delete
                      </Button>
                    </span>
                  </Cell>
                </Row>
              );
            }}
          </TableBody>
        </Table>
      </TableFrame>

      {editing && (
        <AssessmentDialog
          key={editing === "new" ? "new" : editing.id}
          classId={classId}
          assessment={editing === "new" ? undefined : editing}
          isOpen
          onOpenChange={(open) => !open && setEditing(null)}
        />
      )}
      <ConfirmDialog
        isOpen={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "assessment"}?`}
        description="Its column leaves the gradebook. An assessment that already has grades can’t be deleted until they’re cleared."
        confirmLabel="Delete assessment"
        onConfirm={async () => {
          if (deleting) await remove.mutateAsync(deleting);
        }}
      />
    </div>
  );
}
