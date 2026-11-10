import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type KeyboardEvent } from "react";

import { api, unwrap } from "../../lib/api";
import type { components } from "../../lib/api-schema";
import { averagePercent, parseScore } from "../../lib/gradebook";
import { classes } from "../../lib/queries";
import { toast } from "../ui/toast";

type Gradebook = components["schemas"]["ClassGradebookRead"];
type Column = Gradebook["assessments"][number];
type Row = Gradebook["students"][number];

const percent = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const shortDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

/** "20.00" → "20", "18.50" → "18.5": scores as a person writes them. */
function trimScore(value: string): string {
  return String(Number(value));
}

/**
 * The class gradebook (ADR 0029's signature screen), editable in place.
 *
 * Keyboard model, like a spreadsheet: arrow keys move between score cells;
 * Enter, F2 or typing a digit starts editing; Enter saves, Esc cancels,
 * Tab saves and moves on; Delete/Backspace clears a graded cell (with an
 * Undo toast, so a slip is one click to reverse).
 *
 * Saves go through PUT/DELETE /assessments/{id}/grades/{student_id}
 * (ADR 0032): addressed by (assessment, student), which is all the grid
 * knows. They're applied to the cached gradebook immediately and rolled
 * back if the server refuses.
 */
export function GradebookGrid({ classId, gradebook }: { classId: string; gradebook: Gradebook }) {
  const gridRef = useRef<HTMLTableElement>(null);
  const { setScore, clearScore } = useGradeMutations(classId);
  const { assessments, students } = gradebook;

  // Move focus to the cell at (row, col), if it exists.
  function focusCell(row: number, col: number) {
    gridRef.current?.querySelector<HTMLElement>(`[data-cell="${row}:${col}"]`)?.focus();
  }

  return (
    <div className="overflow-hidden rounded-lg bg-surface shadow-card">
      {/* `relative`: contains the sr-only text inside cells, or it widens
          the page on phones (the F2a bug). */}
      <div className="relative overflow-x-auto">
        <table ref={gridRef} className="w-full border-collapse text-left">
          <caption className="sr-only">
            Gradebook. Arrow keys move between scores; Enter edits; Delete clears.
          </caption>
          <thead>
            <tr className="border-b border-line bg-inset text-small text-ink-3">
              {/* w-full on the Student column makes it take the spare width;
                  score columns shrink to their content (min-w-28), so one
                  assessment doesn't stretch across the whole table. */}
              <th scope="col" className="sticky left-0 z-[1] w-full bg-inset px-5 py-2.5 font-medium">
                Student
              </th>
              {assessments.map((a) => (
                <th key={a.assessment_id} scope="col" className="min-w-28 whitespace-nowrap px-3 py-2.5 text-right font-medium">
                  <span className="block text-ink-2">{a.name}</span>
                  <span className="block font-mono text-caption font-normal">
                    /{trimScore(a.max_score)} · {shortDate.format(new Date(`${a.date}T00:00:00`))}
                  </span>
                </th>
              ))}
              <th scope="col" className="min-w-24 px-5 py-2.5 text-right font-medium">
                Average
              </th>
            </tr>
          </thead>
          <tbody>
            {students.map((student, row) => {
              const avg = averagePercent(assessments.map((a) => ({ score: student.scores[a.assessment_id] ?? null, max: a.max_score })));
              return (
                <tr key={student.student_id} className="group/row border-b border-line last:border-b-0">
                  <th scope="row" className="sticky left-0 z-[1] bg-surface px-5 py-2 text-left font-normal transition-colors duration-150 ease-soft group-hover/row:bg-row-hover">
                    <span className="block font-medium">
                      {student.last_name}, {student.first_name}
                    </span>
                    <span className="block font-mono text-caption text-ink-3">{student.student_number}</span>
                  </th>
                  {assessments.map((assessment, col) => (
                    <td key={assessment.assessment_id} className="p-1 text-right transition-colors duration-150 ease-soft group-hover/row:bg-row-hover">
                      <ScoreCell
                        row={row}
                        col={col}
                        student={student}
                        assessment={assessment}
                        value={student.scores[assessment.assessment_id] ?? null}
                        onMove={(dRow, dCol) => focusCell(row + dRow, col + dCol)}
                        onSave={(score) => setScore.mutate({ assessment, student, score })}
                        onClear={(previous) => clearScore.mutate({ assessment, student, previous })}
                      />
                    </td>
                  ))}
                  <td className="px-5 py-2 text-right font-mono font-medium transition-colors duration-150 ease-soft group-hover/row:bg-row-hover">
                    {avg === null ? <span className="text-ink-3">—</span> : `${percent.format(avg)}%`}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-line bg-inset text-small">
              <th scope="row" className="sticky left-0 z-[1] bg-inset px-5 py-2.5 text-left font-medium text-ink-2">
                Class
              </th>
              {assessments.map((a) => {
                const cells = students.map((s) => ({ score: s.scores[a.assessment_id] ?? null, max: a.max_score }));
                const avg = averagePercent(cells);
                const ungraded = cells.filter((c) => c.score === null).length;
                return (
                  <td key={a.assessment_id} className="px-4 py-2.5 text-right">
                    <span className="block font-mono text-ink-2">{avg === null ? "—" : `${percent.format(avg)}%`}</span>
                    {ungraded > 0 && <span className="block text-caption font-medium text-red-pen">{ungraded} ungraded</span>}
                  </td>
                );
              })}
              <td className="px-5 py-2.5 text-right font-mono text-ink-2">
                {(() => {
                  const all = averagePercent(students.flatMap((s) => assessments.map((a) => ({ score: s.scores[a.assessment_id] ?? null, max: a.max_score }))));
                  return all === null ? "—" : `${percent.format(all)}%`;
                })()}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

interface ScoreCellProps {
  row: number;
  col: number;
  student: Row;
  assessment: Column;
  value: string | null;
  onMove: (dRow: number, dCol: number) => void;
  onSave: (score: string) => void;
  onClear: (previous: string) => void;
}

function ScoreCell({ row, col, student, assessment, value, onMove, onSave, onClear }: ScoreCellProps) {
  const [draft, setDraft] = useState<string | null>(null); // null = not editing
  const [error, setError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const max = Number(assessment.max_score);
  const who = `${student.first_name} ${student.last_name}`;

  function startEditing(initial: string) {
    setError(null);
    setDraft(initial);
  }

  /** Validate and save. Returns false (stay in the cell) if invalid. */
  function commit(): boolean {
    if (draft === null) return true;
    const parsed = parseScore(draft, max);
    if (parsed.kind === "invalid") {
      setError(parsed.message);
      return false;
    }
    if (parsed.kind === "clear") {
      if (value !== null) onClear(value);
    } else if (value === null || Number(parsed.value) !== Number(value)) {
      onSave(parsed.value);
    }
    setDraft(null);
    setError(null);
    return true;
  }

  function onButtonKey(event: KeyboardEvent<HTMLButtonElement>) {
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      onMove(...move);
    } else if (event.key === "Enter" || event.key === "F2") {
      event.preventDefault();
      startEditing(value === null ? "" : trimScore(value));
    } else if ((event.key === "Delete" || event.key === "Backspace") && value !== null) {
      event.preventDefault();
      onClear(value);
    } else if (/^[0-9.]$/.test(event.key)) {
      // Typing over a cell starts a fresh entry, as in a spreadsheet.
      event.preventDefault();
      startEditing(event.key);
    }
  }

  function onInputKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      if (commit()) {
        buttonRef.current?.focus();
        onMove(1, 0); // like a spreadsheet: Enter saves and moves down
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      setDraft(null);
      setError(null);
      requestAnimationFrame(() => buttonRef.current?.focus());
    }
  }

  if (draft !== null) {
    const errorId = `cell-error-${row}-${col}`;
    return (
      <div className="relative">
        <input
          autoFocus
          // Select what's there, so typing replaces the score (as in a
          // spreadsheet) instead of appending to it: "15" then "18" must be
          // 18, not 1518. A cell opened by typing a digit holds just that
          // digit, and selecting it is harmless.
          onFocus={(e) => e.currentTarget.select()}
          aria-label={`${assessment.name}, ${who}, out of ${trimScore(assessment.max_score)}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          inputMode="decimal"
          autoComplete="off"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onKeyDown={onInputKey}
          onBlur={() => {
            if (!commit()) setDraft(null); // leaving an invalid entry discards it
          }}
          className={`h-9 w-full rounded-md border bg-field px-2 text-right font-mono text-body outline-none shadow-[0_0_0_3px_var(--accent-tint)] ${error ? "border-red-pen shadow-[0_0_0_3px_var(--red-pen-tint)]" : "border-accent"}`}
        />
        {error && (
          <p id={errorId} role="alert" className="absolute right-0 top-full z-10 mt-1 w-max max-w-56 rounded-md bg-overlay px-2.5 py-1.5 text-left text-caption font-medium text-red-pen shadow-overlay">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      data-cell={`${row}:${col}`}
      onClick={() => startEditing(value === null ? "" : trimScore(value))}
      onKeyDown={onButtonKey}
      aria-label={`${assessment.name}, ${who}: ${value === null ? "not graded" : `${trimScore(value)} out of ${trimScore(assessment.max_score)}`}`}
      className="flex h-9 w-full items-center justify-end rounded-md px-2 font-mono outline-none transition-colors duration-150 ease-soft hover:bg-inset focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
    >
      {value === null ? (
        <span aria-hidden="true" className="inline-flex h-6 min-w-10 items-center justify-center rounded-sm bg-red-pen-tint px-2 text-small font-medium text-red-pen">
          —
        </span>
      ) : (
        trimScore(value)
      )}
    </button>
  );
}

/**
 * Set/clear with an optimistic update on the cached gradebook. On failure
 * the cache is rolled back and the server's message (e.g. "Score cannot
 * exceed the assessment's max score.") is shown; either way the gradebook
 * is refetched afterwards, so the grid ends on the server's truth.
 */
function useGradeMutations(classId: string) {
  const queryClient = useQueryClient();
  const key = classes.gradebook(classId).queryKey;

  function patchCell(assessmentId: string, studentId: string, score: string | null) {
    queryClient.setQueryData(key, (book) =>
      book && {
        ...book,
        students: book.students.map((s) =>
          s.student_id === studentId ? { ...s, scores: { ...s.scores, [assessmentId]: score } } : s,
        ),
      },
    );
  }

  async function snapshot() {
    await queryClient.cancelQueries({ queryKey: key });
    return queryClient.getQueryData(key);
  }

  const setScore = useMutation({
    mutationFn: ({ assessment, student, score }: { assessment: Column; student: Row; score: string }) =>
      unwrap(
        api.PUT("/assessments/{assessment_id}/grades/{student_id}", {
          params: { path: { assessment_id: assessment.assessment_id, student_id: student.student_id } },
          body: { score },
        }),
      ),
    onMutate: async ({ assessment, student, score }) => {
      const previous = await snapshot();
      patchCell(assessment.assessment_id, student.student_id, score);
      return { previous };
    },
    onError: (error, { student }, context) => {
      queryClient.setQueryData(key, context?.previous);
      toast({ tone: "error", title: `Couldn’t save ${student.first_name}’s score`, description: error.message });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });

  const clearScore = useMutation({
    mutationFn: ({ assessment, student }: { assessment: Column; student: Row; previous: string }) =>
      unwrap(
        api.DELETE("/assessments/{assessment_id}/grades/{student_id}", {
          params: { path: { assessment_id: assessment.assessment_id, student_id: student.student_id } },
        }),
      ),
    onMutate: async ({ assessment, student }) => {
      const previous = await snapshot();
      patchCell(assessment.assessment_id, student.student_id, null);
      return { previous };
    },
    onSuccess: (_data, { assessment, student, previous }) => {
      toast({
        tone: "info",
        title: `Cleared ${student.first_name}’s ${assessment.name} score`,
        action: { label: "Undo", onAction: () => setScore.mutate({ assessment, student, score: previous }) },
      });
    },
    onError: (error, { student }, context) => {
      queryClient.setQueryData(key, context?.previous);
      toast({ tone: "error", title: `Couldn’t clear ${student.first_name}’s score`, description: error.message });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });

  return { setScore, clearScore };
}
