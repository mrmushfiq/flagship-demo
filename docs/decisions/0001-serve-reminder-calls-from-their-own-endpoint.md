# 0001. Serve reminder calls from their own endpoint

- **Status:** Accepted
- **Date:** 2026-12-09
- **Change:** `add-reminder-calls`

## Context

The front desk needs the list of tomorrow's appointments with a shared
"reminder called" mark it can set and undo. "Tomorrow" has to mean the
same day at every desk, and every desk has to see the mark. The
constitution keeps data in memory with no database (Constraints) and
limits what an appointment-list API returns to the patient's name
(Article I). The role notes in `specs/project.md` keep appointment rules
in `src/appointments/`. `GET /api/appointments` is an existing public
contract.

## Decision

The server works out tomorrow's appointments (the calendar day after
today in the server's local time zone) and serves them from a new
resource, `GET /api/reminder-calls`, with `POST` (mark) and `DELETE`
(undo) on `/api/reminder-calls/:id`, neither taking a body. The mark is
a `reminderCalled` boolean field on the in-memory appointment record.
`GET /api/appointments` does not change.

## Options considered

- **Add `reminderCalled` to `GET /api/appointments` and filter in the
  browser**: "tomorrow" would follow each desk's clock and time zone, so
  two desks could disagree; the rule would move out of
  `src/appointments/`; and it changes an existing contract for every
  caller.
- **`GET /api/appointments?day=tomorrow` returning a `called` field**:
  the server would decide the day, but one path would return two
  shapes depending on a query, so the allow-list that keeps the
  appointment list to the name (Article I) grows a query-dependent
  branch, and the existing "never exposes a phone number" test has to
  cover both. The mark still needs its own write route, so the list and
  the mark would sit on different resources.
- **Keep marks in the browser (`localStorage`)**: no server change, but
  each desk would see only its own marks, which defeats the point of a
  shared list.
- **Nested route `/api/appointments/:id/reminder-call`**: the write
  would sit under `/api/appointments`, whose list shows every day and no
  called state, so the page would read from one resource and write to
  another. It would also put a "not tomorrow" refusal (409) on a path
  where any day's id is otherwise valid. And a later role check for
  reminder calls (threat model F1) would have to target a sub-path of
  appointments instead of one `/api/reminder-calls` prefix.
- **`PUT` or `PATCH /api/reminder-calls/:id` with a body `{called}`**:
  one route instead of two, but the server would have to read, parse
  and validate a JSON body. That adds a 400 case for malformed or
  non-boolean bodies, and a parse path that can throw (threat model F6).
  POST and DELETE need no body, and both are already idempotent in this
  contract.
- **A Set of called appointment ids held in `createApp`, instead of a
  field on the record**: it would leave the appointment record's shape
  unchanged and would grow easily into a Map that also stores who made
  each mark (threat model F2). Not chosen because:
  - the mark reads with its own record, so there is no second structure
    to keep in step with appointment ids;
  - the existing allow-list in `listAppointments` already keeps the
    field out of the appointment list;
  - the security review of this change assessed the field, and
    switching now would make the reviewed threat model stale.

  Revisit when sign-in and the audit log land.

## Consequences

- The appointment list contract stays as it is; the reminder routes can
  change without touching it.
- One place decides "tomorrow"; a page open across midnight gets a 409
  and reloads.
- Marks are per server process and reset on restart. Running more than
  one process, or keeping marks across restarts, would need storage and
  a new decision.
- Recording who made a mark (with sign-in and the audit log) will need
  more than a boolean: a richer field or a separate Map. That is a new
  decision then.
- The new routes change patient-related data with no sign-in or audit
  log, the same gap the app already has (Articles V and VII). The owner
  waived both for this change on 2026-12-09, for demo data only; sign-in
  and an audit log come before any real data.
