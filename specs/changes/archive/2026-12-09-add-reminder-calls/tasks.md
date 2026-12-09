# Tasks: Reminder calls for tomorrow's appointments

Branch: `flagship/add-reminder-calls`
Merge: integration

<!--
Owner's answer 4b (2026-12-09): slices for a team, merged through an
integration branch. Each slice is built on flagship/add-reminder-calls.<slice>
and reviewed in its own pull request into flagship/add-reminder-calls.
When both are in, one pull request takes flagship/add-reminder-calls into
dev. No feature flag. Both slices are assigned to @mrmushfiq.

Before any slice starts, the main session commits the spec and the
design-doc edits on flagship/add-reminder-calls (from dev) and pushes
it; both slice branches start from it. Every slice builds against
design.md "Contracts". The backend slice merges first and delivers the
contract. The frontend slice merges flagship/add-reminder-calls (with
the backend in it) into its branch before T010, records T010's results
in its own pull request, and closes the change. The main session opens
the pull request from flagship/add-reminder-calls into dev. No file is
in two slices.
-->

## Slice: backend
Owner: backend-engineer
Assignee: @mrmushfiq
Depends on: none

### Tests first

- [x] T001 [backend-engineer] Write unit tests for the reminder rules with a fixed `now`: tomorrow filter and time order, midnight boundaries, empty list, called state per row, mark, mark twice, undo and undo of an unmarked one, refusal of an appointment not tomorrow and of an unknown id, and rows holding exactly the five `ReminderCallRow` keys (R1, R2, R3, R4, R5, R7)
      Files: `test/reminders.test.mjs`
- [x] T002 [P] [backend-engineer] Write route tests with `createApp({ appointments, now })` that pin design.md Contracts: GET /api/reminder-calls; POST and DELETE /api/reminder-calls/:id with 200, 404, 409 and 415 and their exact error bodies; check order 415, 404, 409; the exact media-type rule (`application/json; charset=utf-8` passes; `application/jsonx`, `text/json` and a missing header answer 415); 415 only on paths matching `^/api/reminder-calls/[^/]+$` (a non-JSON POST to `/api/reminder-calls` or `/api/reminder-calls/a3/x` answers 404); a refused request changes nothing; a mark shows in a later GET; `OPTIONS /api/reminder-calls/a3` returns no `Access-Control-Allow-*` header (threat model F5); a raw request with a malformed request target gets an answer and the server still answers a following request (threat model F6); extend "never exposes a phone number" to the GET, POST and DELETE responses; GET /api/appointments keeps its four fields (R1, R3, R4, R5, R7)
      Files: `test/server.test.mjs`
- [x] T003 [P] [backend-engineer] Extend "never exposes a phone number" so the appointment list also never carries `reminderCalled` (R7)
      Files: `test/appointments.test.mjs`

### Implementation

- [x] T004 [P] [backend-engineer] Add `reminderCalled: false` to every seeded appointment record (R3)
      Files: `src/appointments/appointments.mjs`
- [x] T005 [P] [backend-engineer] Add `isTomorrow`, `listReminderCalls` and `setReminderCalled` with an explicit five-key allow-list and `called: a.reminderCalled === true`, until T001 passes (R1, R2, R3, R4, R5, R7)
      Files: `src/appointments/reminders.mjs`
- [x] T006 [backend-engineer] Add the three `/api/reminder-calls` routes exactly as design.md Contracts: exact path match, raw `:id` segment matched against the id pattern and never passed to `decodeURIComponent`, media type compared exactly (part before `;`, trimmed, lower-cased, equal to `application/json`), check order 415, 404, 409, fixed error bodies, JSON content type on every response, no CORS headers. Add the `now` option on `createApp`, with `appointments` defaulting to `seedAppointments(now())`. Wrap the request handler so any thrown error answers a fixed `500 {"error":"server error"}` and logs nothing from the request (threat model F6). Done when T002 and T003 pass (R1, R3, R4, R5, R7)
      Files: `src/server.mjs`

## Slice: frontend
Owner: frontend-engineer
Assignee: @mrmushfiq
Depends on: backend

### Tests first

No automated test task in this slice. The project has no browser test
harness, and adding one would be a new dependency (Article III). Tests
live in `test/**`, which `backend-engineer` owns, so a frontend test
there would put one file's owner in two slices. The contract this slice
consumes is pinned by the backend slice's route tests (T002). The page's
scenarios are the manual rows of design.md "Test plan", checked in a
browser against the integration branch at review (step 9).

### Implementation

- [x] T007 [frontend-engineer] Add the reminder-calls section above Appointments: heading, table with header cells, loading row, and a polite live region, using strings from `copy.md` and the layout in `design-ux.md` (R1, R2, R8)
      Files: `public/index.html`
- [x] T008 [frontend-engineer] Load and render `GET /api/reminder-calls` apart from the appointment list; show `reminders.error.load` when the GET answers non-2xx, fails on the network or returns a body that is not an array, while the appointment list still loads; times in the browser's local zone, formatted like the existing table; needs-a-call and called rows; mark (POST) and undo (DELETE) with `Content-Type: application/json` and body `{}`; replace the row from the response; on 409 show the day-changed message and reload; on any other failure keep the row, show the save error and re-enable the button; empty, all-done and load-error states; button names include the patient's name; announce changes; `textContent` only, never `innerHTML`; no phone number anywhere (R1, R2, R3, R4, R5, R6, R7, R8)
      Files: `public/app.js`
- [x] T009 [P] [frontend-engineer] Style needs-a-call and called rows (text plus style, not color alone), visible focus, and a layout that fits 360 px without sideways scroll, from `design-ux.md`. At 48rem and below (`@media (max-width: 48rem)`), the page's side padding drops from 2rem to 1rem for the whole page, Appointments included: header `padding: 1rem`, main `padding: 1.25rem 1rem` (design-ux.md Tokens, "Phone gutter"; owner's answer 4a, 2026-12-09) (R2, R8)
      Files: `public/styles.css`

### Close

- [x] T010 [frontend-engineer] Merge `flagship/add-reminder-calls` (with the backend slice in it) into this slice's branch, run the full check from `AGENTS.md`, and record each result in this slice's pull request
- [x] T011 [frontend-engineer] Archive: apply the deltas to `specs/reminder-calls/spec.md` and move this folder to `specs/changes/archive/<yyyy-mm-dd>-add-reminder-calls/`
- [x] T012 [frontend-engineer] Update `specs/state.md`: move this change from Now to Recently merged (keep five); add under Known issues "No sign-in, role check, audit log, TLS or SSO/MFA (Articles V and VII), waived by the owner for demo data on 2026-12-09 in add-reminder-calls"; add "Add sign-in, an audit log and TLS" to Next
      Files: `specs/state.md`
