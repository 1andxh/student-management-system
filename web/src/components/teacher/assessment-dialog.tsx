import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Form } from "react-aria-components";

import { api, unwrap } from "../../lib/api";
import type { components } from "../../lib/api-schema";
import { classes } from "../../lib/queries";
import { Button } from "../ui/button";
import { Dialog, DialogActions } from "../ui/dialog";
import { Notice } from "../ui/notice";
import { SelectField, SelectItem } from "../ui/select-field";
import { TextField } from "../ui/text-field";
import { toast } from "../ui/toast";

type Assessment = components["schemas"]["AssessmentRead"];
type AssessmentType = components["schemas"]["AssessmentType"];

export const ASSESSMENT_TYPES: { id: AssessmentType; label: string }[] = [
  { id: "quiz", label: "Quiz" },
  { id: "assignment", label: "Assignment" },
  { id: "project", label: "Project" },
  { id: "exam", label: "Exam" },
];

/** Create (no `assessment`) or edit an assessment in a dialog. */
export function AssessmentDialog({
  classId,
  assessment,
  isOpen,
  onOpenChange,
}: {
  classId: string;
  assessment?: Assessment;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [type, setType] = useState<AssessmentType>(assessment?.type ?? "quiz");
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: { name: string; type: AssessmentType; date: string; max_score: string }) =>
      assessment
        ? unwrap(api.PATCH("/assessments/{assessment_id}", { params: { path: { assessment_id: assessment.id } }, body }))
        : unwrap(api.POST("/assessments", { body: { ...body, class_id: classId } })),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: classes.assessments(classId).queryKey });
      void queryClient.invalidateQueries({ queryKey: classes.gradebook(classId).queryKey });
      toast({ tone: "success", title: assessment ? `Saved ${saved.name}` : `Added ${saved.name}` });
      onOpenChange(false);
    },
    onError: (e) => setError(e.message),
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    save.mutate({
      name: String(data.get("name")).trim(),
      type,
      date: String(data.get("date")),
      max_score: String(data.get("max_score")).trim(),
    });
  }

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) setError(null);
        onOpenChange(open);
      }}
      title={assessment ? `Edit ${assessment.name}` : "Add assessment"}
      description={assessment ? undefined : "It appears as a new gradebook column, every student ungraded."}
    >
      {({ close }) => (
        <Form onSubmit={onSubmit} className="flex flex-col gap-4">
          {error && <Notice tone="error" title={error} />}
          <TextField label="Name" name="name" defaultValue={assessment?.name} placeholder="Autumn Quiz 2…" isRequired autoFocus />
          <SelectField label="Type" selectedKey={type} onSelectionChange={(key) => setType(key as AssessmentType)}>
            {ASSESSMENT_TYPES.map((t) => (
              <SelectItem key={t.id} id={t.id}>
                {t.label}
              </SelectItem>
            ))}
          </SelectField>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Date" name="date" type="date" defaultValue={assessment?.date} isRequired />
            <TextField
              label="Out of"
              name="max_score"
              inputMode="decimal"
              defaultValue={assessment ? String(Number(assessment.max_score)) : undefined}
              placeholder="20…"
              isRequired
              validate={(v) => (/^\d+(\.\d{1,2})?$/.test(v.trim()) && Number(v) > 0 ? null : "A number above 0, up to 2 decimals.")}
            />
          </div>
          <DialogActions>
            <Button variant="quiet" onPress={close}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isPending={save.isPending}>
              {assessment ? "Save assessment" : "Add assessment"}
            </Button>
          </DialogActions>
        </Form>
      )}
    </Dialog>
  );
}
