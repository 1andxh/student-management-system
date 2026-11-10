# 0033. Student screens

## Status
Accepted (frontend Stage F5).

## Context
F5 built the student's side of the SPA: Today, Timetable, Grades, My classes and Profile. Every endpoint a student uses already exists and is self-scoped server-side:
- `/students/me`, `/timetable/me`;
- `/enrollments` and `/grades` (ADR 0018, 0023);
- open reference reads such as `/classes/{id}`, `/assessments?class_id=` and `/teachers`.

So F5 needed **no backend changes**. Probed with a real student token before designing:
- the class gradebook and section rosters return **403**, so a student can't see classmates' marks or the section's membership;
- everything the screens need returns 200.

## Decision
- **Today is shared with teachers.** `NowCard`, `DaySchedule`, the greeting and the date line moved to `web/src/components/schedule/today.tsx` instead of being copied.
  - The two roles differ only in the detail line, passed in as `infoFor(classId)`: a teacher sees the *section* (it tells two of their lessons apart), a student sees the *teacher* (they're always in their own section).
  - Linking also differs, through an optional `link` component: teachers' rows link to the class page, and students have none.
  - This is a small injected function and component, not boolean props (ADR 0030).
- **The timetable is a week grid on wide screens and one day at a time on phones** (`Timetable` in `components/schedule/week-grid.tsx`).
  - At 390px a five-day grid either scrolls sideways with nothing hinting that Wednesday to Friday exist, or truncates every teacher's name. Students mostly read it on a phone.
  - The phone view is a Mon–Fri day switcher (the shared Tabs), opening on today.
  - The two layouts are switched by CSS breakpoint, with no measuring.
  - The grid is a real table (row and column headers), so a screen reader announces "Tuesday, Period 2: Science".
- **Grades show only the student's own marks:** one card per class, each assessment's score/max and percentage, and their own average.
  - There are no class averages or comparisons, by design and also by API: the gradebook is refused to students.
  - **"Not graded yet" is neutral, not red pen.** On a teacher's screen red pen means "needs your attention". For a student an ungraded assessment isn't theirs to act on (ADR 0029's rule for red pen).
  - Averages use the same equal-weight, ungraded-excluded rule as the teacher's gradebook (`lib/gradebook.ts`).
- **Profile is read-only.** Students have no change-request flow (teachers do, ADR 0014), so the page says to ask the school office.
- **Data:**
  - `useMyClasses` joins the student's enrollments to their classes. Each class is fetched once under its own cache key and reused across screens.
  - `/timetable/me` shares one cache key between roles, since the endpoint answers with the caller's own slots either way.
  - The school directory now resolves teacher names too, from the open `/teachers` list.

## Security review
**Not run, deliberately.** CLAUDE.md requires a `security-auditor` pass for changes touching auth, sessions, secrets or RBAC. F5 adds no endpoints, changes no permissions, and only displays data the API already scopes to the caller. Its privacy rests on server-side scoping that ADR 0018/0023's reviews covered, and the 403s on the gradebook and rosters were re-confirmed with a student token.

## Consequences
- **Two existing API exposures were noted while probing, and not changed here:**
  - Any signed-in user, students included, can read teacher records including email (`GET /teachers`, `/teachers/{id}`).
  - A student can list the assessments of *any* class, not just their own (`GET /assessments?class_id=`); they're names, dates and maximums.
  
  Both predate the frontend. Solomon agreed both should be fixed; they're tracked in `docs/follow-ups.md`.
- Seed data only schedules Mondays, so Today and the timetable look sparse on other days. That's a data limitation, not a bug.
