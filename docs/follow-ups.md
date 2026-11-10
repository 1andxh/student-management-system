# Follow-ups

Known issues found along the way and deliberately left for later, each with where it was found. This is the one place to look for "what's open"; the ADRs carry the reasoning. Move an item to its fixing ADR when it's done.

## Agreed to fix

- **Students can read teacher records, including email.** `GET /teachers` and `GET /teachers/{id}` are open to any signed-in user. A student needs a teacher's *name* (timetable, grades), not their email or hire date. Likely fix: a narrower public read model for non-admin callers, or scope the full record to admins and the teacher themself. Found probing student access (ADR 0033).
- **Students can list the assessments of any class.** `GET /assessments?class_id=…` isn't scoped for students: they can enumerate other classes' assessments (names, dates, maximums). Teachers are already scoped to their own classes (ADR 0019). Likely fix: scope students to classes they're enrolled in, returning the same 404/empty pattern as their other self-scoped reads (ADR 0023). Found probing student access (ADR 0033).

## Open

- **Unhandled 500s reach the browser as CORS errors.** Starlette sends uncaught exceptions to `ServerErrorMiddleware`, which sits outside the CORS middleware, so the 500 response has no CORS headers. The SPA then can't read the response at all, and shows "Couldn't reach the server" instead of the real failure. Likely fix: turn unhandled exceptions into JSON responses inside the middleware stack, so CORS still wraps them. Found when an undeployed fix made a delete crash (ADR 0032).
- **Rate limits see the Docker gateway, not the client.** Inside Docker every request comes from `172.19.0.1`, so all browsers share one per-IP budget (5 sign-ins a minute). A real deployment must pass the client IP through from its proxy before the limits mean anything. Found setting up Docker on macOS (CLAUDE.md).
- **Safari and the Secure refresh cookie on `http://127.0.0.1` are unverified.** Chrome is verified; WebKit has historically refused Secure cookies over plain-http localhost. If it does, sign-in works, but the session can't be restored and ends after 30 minutes. The escape hatch is `REFRESH_COOKIE_SECURE=false` locally (ADR 0027).
- **Race handling is tested against fakes, not real Postgres.** The grade-cell races (ADR 0032) and the refresh-rotation retry (ADR 0031) have unit tests with injected interleavings, not two concurrent real sessions. That's hard to make deterministic inside the per-test transaction fixtures.
- **Teachers see the reviewing admin's user id on their change requests** (`TeacherChangeRequestRead.reviewed_by`). Harmless today, since `/users` is admin-only; a slimmer read model would remove it (ADR 0032, F7).
