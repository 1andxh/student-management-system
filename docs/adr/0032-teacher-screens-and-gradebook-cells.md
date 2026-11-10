# 0032. Teacher screens, gradebook cell endpoints and "my change requests"

## Status
Accepted (frontend Stage F4).

## Context
F4 built the teacher's side of the SPA: Today, My classes, a class page with an editable gradebook and an assessments list, and My details. Building it against the real API exposed three gaps a UI can't work around cleanly. All three were brought to Solomon as questions:
1. **Gradebook cells carry a score but no grade id**, and editing needs one (`PATCH /grades/{id}`), while a new grade is `POST /grades`.
2. **Grades can't be removed at all.** A score entered for the wrong student can be overwritten but never cleared.
3. **Teachers can submit a change request (ADR 0014) but only admins can list them.** Only one may be pending at a time, so a teacher's second submit got a bare 409 with no way to see why.

A fourth problem turned up during the build. **Deleting an assessment that has grades returned a 500**: grades reference their assessment `ON DELETE RESTRICT`, and nothing caught the violation.

## Decision
- **Set a score: `PUT /assessments/{assessment_id}/grades/{student_id}`** with `{score}`, chosen over adding grade ids to the gradebook or looking them up on the client.
  - It creates or updates in one call, answering 201 or 200, and is addressed by (assessment, student): the coordinates a grid editor actually has.
  - The client needs no ids and no create-vs-update branching.
  - **Check order is part of the contract:** assessment exists → caller teaches its class → student exists → score within max → (when creating only) the student is actively enrolled. Max score comes before enrollment, unlike `POST /grades`: the score is the thing being set, so its validity is reported first.
  - Updating doesn't re-check enrollment, matching `PATCH /grades/{id}`.
  - **Concurrency:** `set_score` tries at most twice and routes each way the cell can change under it (review F3):
    - It loses an insert race (`uq_grades_assessment_student`, or an error it can't attribute): it updates the winner's row instead of returning 409, because "this cell = score" is still achievable.
    - Its UPDATE finds the row cleared meanwhile (`StaleDataError`): it creates instead of returning a 500.
    - The assessment or student was deleted mid-request (the `grades_*_fkey` constraints): the matching 404, not a false "already has a grade".
    - Constraint names are read the same way as in the timetable domain.
    - Each case has a unit test with an injected race, mutation-checked.
- **Scores are bounded to the column** (`Numeric(6, 2)`): `max_digits=6, decimal_places=2` on `GradeCreate`/`GradeUpdate`. Postgres had been silently rounding `"9.994"`, and `"1e-100000"` crashed the driver with a 500 (review F4, confirmed by a test).
- **Lowering an assessment's `max_score` below a score already given returns 409** ("Some scores are above the new maximum. Lower them first."). That would otherwise leave averages above 100% (review F5). Same reasoning as refusing to delete a graded assessment.
- **Clear a score: `DELETE /assessments/{assessment_id}/grades/{student_id}`.**
  - Same checks on the assessment and ownership, so clearing is never easier than entering. Idempotent: an already-ungraded cell also returns 204.
  - **Only while the student is actively enrolled,** otherwise 409. Re-entering a grade needs an active enrollment, so this keeps every clear reversible (review F1, Solomon's decision).
- **Every grade change is audited,** in the existing audit log (ADR 0011).
  - `grade.created`, `grade.updated` and `grade.cleared` record who, when, and the score before and after.
  - This covers *every* path: the older `POST /grades` and `PATCH /grades/{id}` as well as the new endpoints, or the trail would have a side door.
  - The grade write and its audit entry commit in one transaction (`GradeService._write_audited`, ADR 0011's flush-then-commit pattern), so a change can't be durable without its record. A unit test makes the audit write fail and checks the grade change rolls back.
- **My change requests: `GET /teachers/me/change-requests`.**
  - The caller's own requests, every status, newest first, paginated with `X-Total-Count`.
  - It uses the same gate as `POST /teachers/me/change-requests`: a linked Teacher record, otherwise 404 (ADR 0014).
  - It's scoped by that record's id in the query, so no parameter can widen it.
- **Deleting an assessment with grades returns 409** ("This assessment has grades. Clear them before deleting it.") instead of a 500.
  - `RESTRICT` stays on purpose, since academic records don't vanish as a side effect.
  - The pre-check (`AssessmentRepository.has_grades`) narrows the race window. A grade landing in between still hits the constraint, which gets the same 409 (the ADR 0004 pattern).
  - `AssessmentRepository.remove` now rolls back on failure, as `add` already did, and so does `GradeRepository.remove` (review F6).
- **Frontend data:**
  - A class from the API is only ids, so readable labels ("Mathematics · Grade 7, Section A") are joined on the client from the subject, section, grade-level and term lists.
  - Those lists are fetched whole (the API caps a page at 200) and cached for five minutes (`web/src/lib/queries.ts`, `school.ts`).
  - Every query key lives in `queries.ts`, so a mutation invalidates exactly what it changed.
- **"Now / next" is a pure function** (`planDay`, `web/src/lib/schedule.ts`), tested at its boundaries:
  - a period is over *at* its end time;
  - between periods there is a next but no now;
  - weekends have no plan;
  - a slot whose period is gone is skipped.
- **The gradebook grid** (`components/teacher/gradebook.tsx`) works like a spreadsheet:
  - Arrow keys move between cells; Enter, F2 or typing a digit starts editing. Clicking into a cell selects the old score, so typing replaces it rather than appending ("15" then "18" is 18, not 1518).
  - Enter saves and moves down, Esc cancels, Tab saves and moves on. Delete clears the cell, with an **Undo** toast: an undo window is how a quick destructive action stays forgiving without a confirm dialog.
  - Saves are optimistic and roll back on failure, then the gradebook is refetched.
  - Typed scores stay strings, so "18.1" reaches the backend's decimal exactly.
  - Averages give each assessment equal weight whatever its point scale, and leave ungraded cells out rather than counting them as zero (`lib/gradebook.ts`, tested).
- **The class page's tab is in the URL** (`?tab=assessments`).

### How the backend part was built
- **The contract was settled in full first.** `qa-engineer` then wrote 30 tests against it while the main thread built the frontend data layer, which touched neither `tests/` nor `src/`.
- **Red was confirmed independently:** 30 failed, all 404/405 for missing routes or a missing method, before any implementation.
- **One process slip:** to compare against a baseline, the test-writing agent ran `git stash`/`git stash pop`. That's outside its test-only remit, and it briefly stashed uncommitted CLAUDE.md and README edits. They were verified intact afterwards. Future test-writing briefs should say not to touch git state at all.
- **The `list`-shadowing bug** (CLAUDE.md) struck a fourth time. `TeacherChangeRequestRepository.list_by_teacher_id` must be defined *above* `list()`, because inside a class body `list[...]` in a later annotation resolves to the method. There's a comment at the spot.

### Security review (post-implementation)
A `security-auditor` pass found **no authorization bypass**. Role gates and class ownership run before any read or write on every new and changed endpoint, consistent with ADRs 0018, 0019 and 0022. Outcome:
- **F1 (Medium, design): grades could be hard-deleted with no trail,** and irreversibly for students no longer actively enrolled. Brought to Solomon. Decided: audit every grade change, and allow clearing only while actively enrolled (see Decision). Soft-delete was the alternative not taken.
- **Fixed directly:**
  - **F2:** toasts survived logout. An unread error toast named a student to the next person on a shared computer, and its Undo could act under the next user's session. `endSession` now clears toasts as well as the query cache.
  - **F3:** concurrency gaps in `set_score` gave a 500 or a false 409.
  - **F4:** score precision was unbounded.
  - **F5:** `max_score` could be lowered below existing scores.
  - **F6:** `GradeRepository.remove` didn't roll back on failure.
- **Noted, not changed:**
  - **F7:** `TeacherChangeRequestRead` shows the reviewing admin's user id to the teacher. It's useless without admin-only `/users`.
  - **F9:** the race handling is tested against fakes, not two real Postgres sessions. That's hard to make deterministic inside the per-test transaction fixtures; a gap worth closing if these paths change.
- **F8 (ADR 0032 missing)** was written while the review ran.

## Consequences
- **The gradebook's `scores` shape is unchanged.** Clients that only read it are unaffected; cell writes should use the new endpoints rather than `POST`/`PATCH /grades`.
- **Clearing a grade deletes the row, but the audit log keeps who cleared it and the score it had,** and while the student is enrolled it can be re-entered. If grade history must be *queryable* per student, not just auditable, revisit with soft-delete.
- **The audit log now grows with every score entered.** It's paginated (ADR 0020), and only super admins can read it.
- **Deleting an assessment that has grades means clearing every grade first.** That's deliberately tedious, as the cost of never losing grades as a side effect.
- **Follow-up, not F4's to fix:** an *unhandled* exception produces a 500 that browsers report as a CORS error. Starlette routes uncaught exceptions to `ServerErrorMiddleware`, which sits outside the CORS middleware, so the response carries no CORS headers. The SPA then can't read the response and shows "Couldn't reach the server" instead of the real failure. Seen first-hand here on the graded-assessment delete before its 409 fix was deployed.
