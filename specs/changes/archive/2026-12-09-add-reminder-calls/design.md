# Design: Reminder calls for tomorrow's appointments

## Approach

The server owns the rule. A new module in `src/appointments/` works out
which appointments start tomorrow (the calendar day after "now" in the
server's local time zone), builds the reminder-call rows from an explicit
allow-list of fields, and sets or clears an appointment's call mark. Every
function takes `now` so tests can pin the clock.

The mark is a new field on the in-memory appointment record,
`reminderCalled` (boolean, `false` in the seed). It lives in the same
array `createApp` already holds, so every desk talking to one server
process sees the same marks, and a restart resets them. There is no
database (constitution, Constraints).

`src/server.mjs` gets three routes under a new resource,
`/api/reminder-calls` (see Contracts). The existing
`GET /api/appointments` is not changed: `listAppointments` already maps
to an allow-list, so the new field never reaches it. `createApp` gains an
optional `now` function (default `() => new Date()`) so server tests can
fix "tomorrow"; when no `appointments` are passed it seeds them from
`now()`.

Mark and undo require the media type `application/json`. An HTML form on
another site cannot send that content type without a CORS preflight, and
the server answers no preflight, so a page elsewhere cannot mark calls in
a desk's browser (IN-04, request forgery). The body is ignored.

The request handler is wrapped so that any error it throws answers a
fixed 500 and logs nothing from the request. Today the handler is
`async` with no `try`/`catch`, so a throw would end the process and
reset every mark (threat model F6). The `:id` path segment is matched
raw against the id pattern and never URL-decoded, which removes one way
to throw.

The page gets a "Reminder calls" section above "Appointments". `app.js`
loads `GET /api/reminder-calls` separately from the appointment list, so
a failure in one never blanks the other. Rows and buttons are built with
`createElement` and `textContent` only (frontend role note). After a
mark or undo the page replaces that row from the response; on 409 it
shows the day-changed message and reloads the list; on any other failure
it leaves the row as it was and shows the save-error message. A polite
live region announces state changes. Every visible string comes from
`copy.md` by key.

The obvious alternative, adding `reminderCalled` to `GET /api/appointments`
and letting the browser pick tomorrow's rows, is ruled out in decision
0001: "tomorrow" would follow each browser's clock and time zone, and the
appointment rule would leave `src/appointments/`.

## Files

| File | Owner | Change |
|---|---|---|
| `test/reminders.test.mjs` | backend-engineer | New: unit tests for the tomorrow filter, mark, undo, refusals and the field allow-list |
| `test/server.test.mjs` | backend-engineer | Route tests for `/api/reminder-calls` (200, 404, 409, 415, exact error bodies), "never exposes a phone number" on GET, POST and DELETE, `GET /api/appointments` unchanged |
| `test/appointments.test.mjs` | backend-engineer | Extend "never exposes a phone number"; the list does not expose `reminderCalled` |
| `src/appointments/appointments.mjs` | backend-engineer | Seed records gain `reminderCalled: false` |
| `src/appointments/reminders.mjs` | backend-engineer | New: `isTomorrow`, `listReminderCalls`, `setReminderCalled` |
| `src/server.mjs` | backend-engineer | Three routes; `createApp({ appointments, now })`; handler wrapped so any throw answers 500 |
| `public/index.html` | frontend-engineer | Reminder-calls section, table, status/live region |
| `public/app.js` | frontend-engineer | Load, render, mark, undo, errors, announcements |
| `public/styles.css` | frontend-engineer | Needs-a-call and called row styles; narrow-screen layout |

Owners from `owners.mjs`, run 2026-12-09.

## Contracts

This is the contract both slices build against. The `backend` slice
delivers it and its tests pin it; the `frontend` slice builds against
this text and does not change it. Any change to it after approval is a
change to the spec and goes back to the owner.

Owned by `backend-engineer` (`src/server.mjs`, `src/appointments/reminders.mjs`);
`frontend-engineer` consumes the HTTP routes only.

### Shared type: `ReminderCallRow`

The only shape any reminder route returns, in a JSON array or alone:

| Key | Type | Value |
|---|---|---|
| `id` | string | The appointment id, matching `^[A-Za-z0-9_-]{1,64}$` |
| `startsAt` | string | ISO 8601 UTC timestamp, as in `GET /api/appointments` |
| `reason` | string | The appointment's reason |
| `patientName` | string | The patient's name, or `"Unknown patient"` when the record is missing (as in `GET /api/appointments`) |
| `called` | boolean | `a.reminderCalled === true` for the appointment record `a`: `true` when the reminder call was marked as made, `false` otherwise (also when the field is missing) |

Exactly these five keys, no others. Never a phone number, or any other
patient field (R7, owner's answer 1a).

```json
{ "id": "a3", "startsAt": "2026-03-03T11:00:00.000Z", "reason": "Vaccination", "patientName": "Cleo Placeholder", "called": false }
```

### Routes

Every response from these routes, success or error, has
`Content-Type: application/json`. Query strings are ignored. Paths are
matched exactly: `/api/reminder-calls` for the list and
`^/api/reminder-calls/[^/]+$` for one appointment; the `[^/]+` segment
is `:id`, taken raw and never URL-decoded.

| Route | Request | Success | Errors |
|---|---|---|---|
| `GET /api/reminder-calls` | no body | 200, `ReminderCallRow[]`: every appointment that starts tomorrow, sorted by `startsAt` ascending; `[]` when none | 500 below; any other path or method falls through to the existing 404 |
| `POST /api/reminder-calls/:id` | header `Content-Type` whose media type is `application/json` (see 415); body ignored, the page sends `{}` | 200, the `ReminderCallRow` with `called: true` (also when it was already `true`) | 415, 404, 409, 500 below |
| `DELETE /api/reminder-calls/:id` | same as POST | 200, the `ReminderCallRow` with `called: false` (also when it was already `false`) | 415, 404, 409, 500 below |

### Errors

| Status | Body (exactly) | When |
|---|---|---|
| 415 | `{"error":"unsupported media type"}` | POST or DELETE on a path matching `^/api/reminder-calls/[^/]+$` whose media type is not exactly `application/json`. The media type is the `Content-Type` header's part before the first `;`, trimmed and lower-cased; a missing header is an empty media type. `application/json; charset=utf-8` passes; `application/jsonx`, `text/json` and `application/json-patch+json` do not. |
| 404 | `{"error":"not found"}` | `:id` doesn't match `^[A-Za-z0-9_-]{1,64}$`, or no appointment has that id; also every other method or path, as today (for example `POST /api/reminder-calls`, `POST /api/reminder-calls/a3/x`, `OPTIONS` or `PUT` on any path), whatever its content type |
| 409 | `{"error":"not tomorrow"}` | The appointment exists but does not start tomorrow (server local day, at the moment the request arrives) |
| 500 | `{"error":"server error"}` | Anything the handler throws, on any route. Nothing from the request (path, headers, body) is logged. The server keeps running. |

- For POST and DELETE on `^/api/reminder-calls/[^/]+$`, checks run in
  this order: media type (415), then id pattern and existence (404),
  then tomorrow (409). A refused request changes nothing.
- No response sends an `Access-Control-Allow-*` header; `OPTIONS` on any
  path is a plain 404.
- Error bodies never echo the id and never name a patient (VI).

### How the page uses the routes

- **Load:** a GET that answers a non-2xx status, fails on the network, or
  returns a body that is not a JSON array shows `reminders.error.load` in
  place of the list. The appointment list loads on its own and still
  shows its rows (R6).
- **Mark or undo:** 409 means "the day changed": show
  `reminders.error.dayChanged` and reload the list (R5). Every other
  non-2xx status, or a network failure, is a save error: keep the row,
  show `reminders.error.save`, and enable the button again (R6).
- **Times:** shown in the browser's local time zone, formatted like the
  existing appointment table. The server decides "tomorrow" in its own
  local zone; on the clinic network both are the clinic's zone.

### Unchanged

- `GET /api/appointments` keeps its shape: `{ id, startsAt, reason, patientName }`.
  It never carries `reminderCalled` or a phone number.

### Stored shape

Appointment records gain `reminderCalled: boolean`, `false` in the seed.

### Server module (backend only)

`src/appointments/reminders.mjs`, used by `src/server.mjs`:

- `isTomorrow(startsAt: string, now: Date): boolean`
- `listReminderCalls(appointments, now: Date): ReminderCallRow[]`
- `setReminderCalled(appointments, id: string, called: boolean, now: Date): { status: 200 | 404 | 409, row?: ReminderCallRow }`
- `createApp({ appointments?, now? })`, where `now` is a function returning a `Date` (default `() => new Date()`), so tests can fix "tomorrow". When `appointments` isn't passed, the default is `seedAppointments(now())`.

## Slices

`tasks.md` splits the build into two slices, merged through the
integration branch `flagship/add-reminder-calls` (owner's answer 4b):

| Slice | Owner | Files | Depends on |
|---|---|---|---|
| `backend` | backend-engineer | `src/**`, `test/**` | none: merges first |
| `frontend` | frontend-engineer | `public/**` | `backend`; holds the closing tasks |

How the branches go:

1. The main session commits the spec and the design-doc edits
   (`docs/architecture/overview.md`, decision 0001) on
   `flagship/add-reminder-calls`, from `dev`, and pushes it.
2. Both slices branch from it: `flagship/add-reminder-calls.backend` and
   `flagship/add-reminder-calls.frontend`. The frontend can start from
   the Contracts above while `backend` is being built or reviewed.
3. The `backend` slice's pull request goes into
   `flagship/add-reminder-calls` and merges first.
4. Before T010, the frontend slice merges `flagship/add-reminder-calls`
   (now holding the backend) into its branch, so it is checked against
   the real routes. T010's results go in the frontend slice's pull
   request, which also carries the archive (T011) and the
   `specs/state.md` update (T012), and merges into
   `flagship/add-reminder-calls`.
5. The main session opens the pull request from
   `flagship/add-reminder-calls` into `dev`.

Each slice's pull request keeps `npm test` green (IV): the `backend`
slice brings its tests and code together.

## Architecture

The change adds a component (the reminder-calls module,
`src/appointments/reminders.mjs`), adds public contract routes, and adds
a stored field (how data is stored and moves between the server and the
page). So the overview is updated, and a decision record covers the API
shape and storage, which were picked over reasonable alternatives.

| Doc | Change |
|---|---|
| `docs/architecture/overview.md` | Fills in the placeholder from the code as it will be after this change: context (no database; in-memory data; clinic network over the VPN), components (adds Reminder calls), the appointment-list and reminder-call data flows (full patient record looked up, allow-list keeps the name only, phone stays on the server; list, mark, undo and the 409 path), where it runs; adds the reminder routes and the `reminderCalled` field |
| `docs/decisions/0001-serve-reminder-calls-from-their-own-endpoint.md` | New, **Proposed**: the server decides "tomorrow" and serves reminder calls from `/api/reminder-calls` with POST and DELETE, and keeps the mark as a field on the appointment record. Rules out a field or a `?day=` query on `GET /api/appointments`, browser-side marks, a nested route, PUT/PATCH with a body, and a Set of called ids |

## Research

None.

## Test plan

No browser test harness exists, and adding one would be a dependency
(Article III), so the page's scenarios are checked by `qa-engineer` in a
browser, following "How to see it". Unit and route tests run under
`npm test`.

| Requirement / scenario | Test file | Test name | Kind |
|---|---|---|---|
| R1 / Two of five appointments are tomorrow | `test/reminders.test.mjs` | lists only tomorrow's appointments in time order | unit |
| R1 / Two of five appointments are tomorrow | `test/server.test.mjs` | GET /api/reminder-calls returns tomorrow's two appointments | unit |
| R1 / Two of five appointments are tomorrow | browser | reminder list shows two rows, 11:00 first | manual |
| R1 / Midnight boundaries | `test/reminders.test.mjs` | includes 00:00 and 23:59 tomorrow, excludes 23:59 today and 00:00 the day after | unit |
| R1 / No appointments tomorrow | `test/reminders.test.mjs` | returns an empty list when nothing is tomorrow | unit |
| R1 / No appointments tomorrow | browser | empty message shows, no rows | manual |
| R2 / One called, one not | `test/reminders.test.mjs` | reports called true and false per appointment | unit |
| R2 / One called, one not | browser | needs-a-call and called rows differ in text | manual |
| R2 / All calls made | browser | all-done message shows when every row is called | manual |
| R3 / Mark one as called | `test/reminders.test.mjs` | marking tomorrow's appointment sets called | unit |
| R3 / Mark one as called | `test/server.test.mjs` | POST /api/reminder-calls/:id returns the row with called true | unit |
| R3 / Mark one as called | browser | row changes to called without a reload | manual |
| R3 / Another desk sees the mark | `test/server.test.mjs` | a mark shows in a later GET /api/reminder-calls | unit |
| R3 / Another desk sees the mark | browser | second window shows the mark after load | manual |
| R3 / Marking twice | `test/reminders.test.mjs` | marking twice succeeds and stays called | unit |
| R4 / Undo a mistaken mark | `test/reminders.test.mjs` | undo sets called back to false; undo of an unmarked one succeeds | unit |
| R4 / Undo a mistaken mark | `test/server.test.mjs` | DELETE /api/reminder-calls/:id returns the row with called false | unit |
| R4 / Undo a mistaken mark | browser | undo button returns the row to needs-a-call | manual |
| R5 / Unknown appointment | `test/server.test.mjs` | POST for an unknown id answers 404 and changes nothing | unit |
| R5 / Appointment is not tomorrow | `test/reminders.test.mjs` | refuses an appointment that is not tomorrow | unit |
| R5 / Appointment is not tomorrow | `test/server.test.mjs` | POST for today's appointment answers 409 with no patient name | unit |
| R5 / Request not sent as JSON | `test/server.test.mjs` | POST without a JSON content type answers 415 and changes nothing; `application/json; charset=utf-8` passes; `application/jsonx`, `text/json` and a missing header answer 415; a non-JSON POST to `/api/reminder-calls` or `/api/reminder-calls/a3/x` answers 404 | unit |
| Contracts / no CORS headers (threat model F5) | `test/server.test.mjs` | OPTIONS /api/reminder-calls/:id sends no Access-Control-Allow-* header | unit |
| Contracts / 500 (threat model F6) | `test/server.test.mjs` | a malformed request target answers without crashing, and the server still answers a following request | unit |
| R5 / The day changed while the page was open | browser | a 409 shows the day-changed message and reloads the list (simulate by stubbing the response in dev tools) | manual |
| R6 / List fails to load | browser | load-error message shows and the appointment list still loads (block `/api/reminder-calls` in dev tools) | manual |
| R6 / Mark fails to save | browser | row keeps its state, save-error shows, button works again (stop the server, press mark) | manual |
| R7 / Reminder-call list carries no phone number | `test/reminders.test.mjs` | rows have exactly id, startsAt, reason, patientName, called | unit |
| R7 / Reminder-call list carries no phone number | `test/server.test.mjs` | never exposes a phone number: GET /api/reminder-calls, POST and DELETE bodies hold no seeded phone number | unit |
| R7 / Mark response carries no phone number | `test/server.test.mjs` | POST response has exactly the five fields and no phone | unit |
| R7 / Undo response carries no phone number | `test/server.test.mjs` | DELETE response has exactly the five fields and no phone | unit |
| R7 / requirement (no route carries a phone number): `GET /api/appointments` | `test/appointments.test.mjs` | never exposes a phone number (or the reminderCalled field) | unit |
| R7 / Page shows no phone number | browser | search the loaded page's text for each seeded phone number; none found | manual |
| R8 / Mark with the keyboard | browser | Tab to a mark button, Enter marks it, focus stays in the row, screen reader announces | manual |
| R8 / Narrow screen | browser | at 360 px wide every row's time, name, state and button show without sideways scroll | manual |

## Constitution check

| Article | How it is met |
|---|---|
| I | New routes return only `id`, `startsAt`, `reason`, `patientName`, `called` from an explicit allow-list; no phone number on any route or the page (owner's answer 1a, 2026-12-09); tests extend "never exposes a phone number" to the GET, POST and DELETE responses. The owner confirmed on 2026-12-09 that `reason` is needed, because staff tell the patient what the visit is for (H-02, minimum necessary; threat model F8). |
| II | Tests use the seed's made-up patients and fixed dates; no new patient data. |
| III | Node standard library only; no change to `package.json`. |
| IV | Unit and route tests come before the code (`tasks.md`); `npm test` must stay green. |
| V | **Minimum necessary: met** through Article I and R7: a five-key allow-list with no phone number, and `reason` kept because the owner confirmed staff need it (2026-12-09). **Role check and audit log: waived by the owner (@mrmushfiq), 2026-12-09:** "demo app with made-up patients only; sign-in and an audit log come before any real data." Not met: the app has no sign-in, so no route checks a role, and there is no audit log; this change adds a view and a change of patient-related data with neither. Only these two are waived. The closing task T012 adds a Known issues line for the gap and "Add sign-in, an audit log and TLS" to Next in `specs/state.md`. |
| VI | Error bodies are fixed strings with no patient name or id; nothing new is logged; tests use fake data. |
| VII | **TLS: not met (waived).** The server speaks plain HTTP; waived by the owner (@mrmushfiq), 2026-12-09, for demo data only: "demo app with made-up patients only; sign-in and an audit log come before any real data." **Encryption at rest: not applicable:** data lives only in process memory, with no files or backups. **SSO/MFA: not met (waived)**, same waiver and reason. Tracked by the same Known issues line and Next item as V. |
| VIII | Tier 3 with patient data on an internal-onprem path: the `security-reviewer` drafts the threat model below and a person signs it off. |
| IX | Built only after the owner approves this spec; merged by pull request into `dev`. |
| X | Agents (the builders) author every slice pull request, and the main session authors the pull request from `flagship/add-reminder-calls` into `dev`. @mrmushfiq, as code owner, reviews and approves each one and is never their author. No agent approves. |
| XI | `record.md` holds each security finding from the threat model and how it was fixed or waived. A person's `waived` row quoting the 2026-12-09 reason ("demo app with made-up patients only; sign-in and an audit log come before any real data.") covers F1 to F4; the owner records it at approval. |

## Threat model

Drafted by the `security-reviewer` at analyze, 2026-12-09, from the design (Approach, Contracts, Risks), the spec delta, `tasks.md` and the code as it is on `dev` (`src/server.mjs`, `src/appointments/appointments.mjs`, `src/patients/patients.mjs`, `public/**`, `test/**`). The routes aren't built yet. Items marked `checked` are checked against the design and the current code, and the backend slice's tests (T001 to T003) must pin them. Deployment: `src/**` and `public/**` are `internal-onprem`. Checklists that apply: `specs/security/hipaa.md` and `specs/security/internal.md`.

**Owner's waiver in force.** On 2026-12-09 the owner (@mrmushfiq) waived Articles V and VII for this change: "demo app with made-up patients only; sign-in and an audit log come before any real data." The waiver accepts these gaps for demo data. It doesn't close them, and every item it affects is marked `finding` below.

### Data flow

- **In:** patient and appointment records are seeded in process memory at start (`src/patients/patients.mjs`, `src/appointments/appointments.mjs`). Desk browsers send `GET /api/reminder-calls`, and `POST` or `DELETE /api/reminder-calls/:id`. The only inputs the server uses are the method, the path (the appointment `id`), the `Content-Type` header and the server clock. The body is ignored.
- **Stored:** a new boolean `reminderCalled` on each in-memory appointment record. It isn't written to a file, a database or a backup, and a restart resets it.
- **Out:** JSON responses to desk browsers, each holding `ReminderCallRow` objects (`id`, `startsAt`, `reason`, `patientName`, `called`). The page renders them with `textContent`. Button names and a polite live region speak the patient's name to screen-reader users. The browser's HTTP cache may keep the responses (see F5). Nothing new goes to a log, and the only log line is the startup message (`src/server.mjs:37`). No vendor, analytics or outside service is involved.

### Patient data

- **Fields:** the patient's name, the appointment reason (health-related, for example "Vaccination" or "Lab results"), the start time, the appointment id and the called state. The phone number stays on the server: `listReminderCalls` maps to an explicit five-key allow-list, and the tests extend "never exposes a phone number" to GET, POST and DELETE (R7, owner's answer 1a).
- **Who can read them:** anyone who can reach the server's port. There is no sign-in (waived), and the server listens on every interface (`createApp().listen(port)`, `src/server.mjs:37`).
- **Logs and error reports:** none. Error bodies are fixed strings that never echo the id or name a patient (Contracts, Errors).
- **URLs:** the path carries the appointment id (`/api/reminder-calls/a3`), never a patient id or name. If a TLS proxy is added later (F4), its access logs will hold appointment ids and should be treated as sensitive.
- **Third parties:** none. Build agents see only the made-up seed data (Article II).

### Attack paths

1. **Insider or stolen VPN laptop.** Anyone on the clinic network reads tomorrow's names and reasons, and marks or undoes any call, so a patient is missed or called twice. Nothing stops it beyond network reach, and nothing records who did it. Waived (F1, F2, F3).
2. **Cross-site request forgery.** A page a desk visits posts to the app. Mark and undo require `Content-Type: application/json`, which a cross-site form or simple request can't send. DELETE always needs a preflight, and the server answers `OPTIONS` with a plain 404 and no CORS headers (`src/server.mjs:26`), so the preflight fails. This stops it, provided the route tests pin it (F5).
3. **DNS rebinding.** An internet page a desk opens rebinds its hostname to the app's internal address. The page is then same-origin: it can read `/api/reminder-calls` and `/api/appointments`, sending names off-site, and it can mark calls. Nothing stops this today, because the server doesn't check the `Host` header (F5).
4. **Remote crash wipes every mark.** One malformed request makes the async request handler throw. Node treats the unhandled rejection as fatal, and the restart resets every "called" mark. Nothing stops it today; to be verified (F6).
5. **Clickjacking.** Another page frames the app and tricks a desk into pressing Mark or Undo. Nothing stops it today, because there is no `frame-ancestors` or `X-Frame-Options` header. Low impact (F5). Cross-site scripting through a patient name is stopped by `textContent` only (frontend role note, T008).

### hipaa (internal-onprem: src/\*\*, public/\*\*)

| ID | Status | Note |
|---|---|---|
| H-01 | finding | No route or page checks a role; the app has no sign-in. Waived by the owner (Article V, 2026-12-09); not resolved. See F1. |
| H-02 | finding | Field minimisation is met by design: a five-key allow-list with no phone number (R7, Contracts), pinned by T001 and T002. Without roles, every person on the network sees the same data; that part is waived (Article V). The owner should confirm `reason` is needed for a reminder call. See F1, F8. |
| H-03 | finding | No user accounts at all, so no unique user IDs. Waived (Article VII); not resolved. See F3. |
| H-04 | n/a | This change adds no access restriction that could block emergency access. Every record is already open to everyone on the network (F1). Break-glass access, and logging its use, must come with the sign-in work. |
| H-05 | finding | No sessions, so no automatic logoff. The page stays open on shared desks, showing names, with live Mark and Undo buttons. Waived (sign-in, Articles V and VII); not resolved. See F3. |
| H-06 | finding | Viewing the list and every mark or undo is logged nowhere (who, which appointment, when, from where). Waived (Article V); not resolved. See F2. |
| H-07 | finding | Changes are validated: content type, then id pattern, then tomorrow only; a refused request changes nothing (Contracts). But they aren't traceable: anyone can silently undo another desk's mark, and no one is recorded. Traceability is waived with the audit log (Article V). A remote crash can also reset every mark (F6, verify). See F2, F6. |
| H-08 | finding | No authentication, single sign-on or MFA; reaching the network is enough. Waived (Article VII); not resolved. See F3. |
| H-09 | finding | Plain HTTP; the code sets up no TLS, and the server listens on all interfaces (`src/server.mjs:37`). Waived (Article VII); not resolved. See F4. |
| H-10 | n/a | No patient data at rest: marks and seed data live only in process memory and reset on restart. No file, database, backup or snapshot is added. Host swap and core dumps belong to whoever runs the server. |
| H-11 | checked | Nothing new is logged; error bodies are fixed strings with no id or name (Contracts, Errors); tests use only the made-up seed patients (Article II); no outside service is called. Whether a business associate agreement covers the approved models is a vendor fact (VERIFY); this change sends those models only fake data either way. The unexpected-error path is covered in F6. |

### internal (internal-onprem: src/\*\*, public/\*\*)

| ID | Status | Note |
|---|---|---|
| IN-01 | finding | Anyone on the network can look up tomorrow's patients and their reasons, with no role check and no record of who viewed what. Exposure is limited to tomorrow's appointments and five fields. Waived (Article V); not resolved. See F1, F2. |
| IN-02 | finding | There are no credentials to steal: one VPN login or one network foothold reaches everything. No single sign-on or MFA. Waived (Article VII); not resolved. See F3. |
| IN-03 | finding | On shared workstations the page stays open with no session, logoff or re-sign-in before Mark or Undo. Waived (Articles V and VII); not resolved. See F3. API responses carry no `Cache-Control: no-store` (F5). |
| IN-04 | finding | Cross-site scripting: `textContent` only (role note, T008). Injection: no database or shell, and ids must match `^[A-Za-z0-9_-]{1,64}$`. Request forgery: the JSON content type plus no CORS preflight stops it (Approach), and tests must pin it. No server-side requests to user URLs. Open: no `Host` check (DNS rebinding) and no framing or nosniff headers. See F5. |
| IN-05 | finding | Any of tomorrow's appointments can be marked or undone by anyone; nothing limits which records a person may touch (waived, Article V). 404 versus 409 tells a caller whether an appointment id exists, but reveals no patient data. See F1. |
| IN-06 | finding | Traffic between the desk browser and the server is plain HTTP inside the network. Waived (Article VII); not resolved. See F4. |
| IN-07 | finding | No export, CSV, download or copy is added, and tests use fake data. But reminder-list responses may sit in the browser cache on shared desks, because there is no `Cache-Control: no-store`. See F5. |
| IN-08 | finding | No new dependency (Article III; `package.json` unchanged). `engines` allows Node 20, which reached end of life on 2026-04-30 (VERIFY against the Node.js release schedule). Patching of the on-prem host can't be checked from the repo. See F7. |

### Findings

- **F1. No access control or role check. Blocking before any real patient data; waived by the owner for this change, not resolved.** H-01, H-02, IN-01, IN-05; Article V. The new routes in `src/server.mjs` (T006) and the page check no role, so anyone who reaches the port can read tomorrow's names and reasons and mark or undo any call. **Fix:** sign-in with a front-desk role checked on every `/api/*` route and on the page, before any real data; scope what each role sees. This is the Next item T012 adds ("Add sign-in and an audit log").
- **F2. No audit log; marks aren't traceable. Blocking before any real patient data; waived, not resolved.** H-06, H-07, IN-01; Article V. Viewing the list, marking and undoing leave no record, and one desk can silently undo another's mark. **Fix:** an append-only log the app can't edit or delete: who, which appointment, when, from where, and the action (view list, mark, undo). Store who made each mark next to `reminderCalled`. This comes with the sign-in work in F1.
- **F3. No unique users, single sign-on, MFA, sessions or automatic logoff. Blocking before any real patient data; waived, not resolved.** H-03, H-05, H-08, IN-02, IN-03; Article VII. **Fix:** sign in through the clinic's single sign-on with MFA; short sessions with logoff after inactivity on shared desks; nothing trusted for its network address.
- **F4. No TLS. Blocking before any real patient data; waived, not resolved.** H-09, IN-06; Article VII. `src/server.mjs:37` serves plain HTTP on every interface. **Fix:** put a TLS layer in front of the server (`node:https` or a reverse proxy on the host) and bind the Node process to localhost behind it. This is infrastructure: an agent may write it and its rollback, but a person applies it (Article XII). No task in `tasks.md` applies infrastructure today.
- **F5. No `Host` check, framing protection or cache headers. Non-blocking for demo data; fix before real data.** IN-04, IN-07, IN-03. `src/server.mjs:10-33` doesn't check `Host`, sends no `frame-ancestors` or `X-Frame-Options`, no `X-Content-Type-Options: nosniff`, and no `Cache-Control: no-store`. **Fix:**
  - In T006, refuse a request whose `Host` isn't on a configured allow-list, which stops DNS rebinding.
  - Refuse POST or DELETE whose `Origin` (or `Sec-Fetch-Site`) is cross-site, as a second line behind the content-type rule.
  - Add `Cache-Control: no-store` to `/api/*` responses, and `Content-Security-Policy: frame-ancestors 'none'` plus `X-Content-Type-Options: nosniff` to every response.
  - In T002, test that `OPTIONS /api/reminder-calls/:id` returns no `Access-Control-Allow-*` header, so the forgery defence in Approach stays pinned.

  Adding security headers triggers the Auth and security area, so the owner may prefer a separate change.
- **F6. A malformed request may crash the process and wipe every mark. Non-blocking; VERIFY.** H-07, H-11. Pre-existing at `src/server.mjs:11-12`: the handler is `async` and has no try/catch. If anything in it throws, the process exits on Node 15 and later; one example would be `new URL(req.url, ...)` on an absolute-form request target with an invalid port. Applying `decodeURIComponent` to `:id` would add another throw (`URIError`). **To verify:** a route test that sends a raw request with a malformed target and checks the server still answers. **Fix in T006:** wrap the handler so any error answers a fixed `500 {"error":"server error"}`, logs nothing from the request, and never decodes `:id` (match the raw segment against the id pattern).
- **F7. Runtime and host patching unverified. Non-blocking; VERIFY.** IN-08. `package.json` allows `node >=20`; Node 20 is past end of life (VERIFY date), and CI tests on 22. **Fix:** name who patches the on-prem host and which supported Node version it runs. Raise `engines` in a separate change (`/*` and Dependencies area).
- **F8. The owner should confirm the minimum necessary. Non-blocking.** H-02. Each row carries `reason`, a health detail. Button names and the live region speak patient names aloud at a shared desk (R8, copy keys `reminders.action.*Label` and `reminders.announce.*`). **Fix:** the owner confirms `reason` is needed for the call when approving R7; otherwise drop it from `ReminderCallRow`. The spoken names are an accessibility need and can stay.
- **F9. The waiver must be recorded, and its condition isn't enforced. Blocking at merge if absent from `record.md`; otherwise non-blocking.** Article XI; Articles V and VII. **Fix:**
  - `record.md` names the waiver of V and VII: owner, date, reason, and the items it covers (F1 to F4).
  - The waiver applies to this change only and doesn't carry over to later changes.
  - T012's Known issues line and Next item stay until sign-in and the audit log land. Nothing in the code stops real data being loaded, and the gate's patient-data scan doesn't detect names or phone numbers.

**Regulatory notes.** The H-items follow the checklist's summary of 45 CFR 164.312 and the minimum necessary standard. I didn't read the regulation in this run (VERIFY). The January 2025 proposed update to the HIPAA Security Rule would make encryption and MFA mandatory: re-check its status before relying on it.

Drafted by the `security-reviewer` agent, Claude Opus 5.5 (`claude-opus-5-5`); the harness didn't report the effort level.
Sign-off: a person, not this review.

## Risks

- **Marks lost on restart.** A restart during the day resets every mark
  and the desk may call patients twice. Accepted by the constitution's
  in-memory constraint; stated in Out of scope so the desk knows.
- **More than one server process.** Marks are per process; two processes
  would disagree. Today the app runs as one process (`npm start`); the
  overview records it.
- **Anyone on the network can mark any of tomorrow's appointments.**
  No sign-in or role check (IN-01, IN-05, H-01). The JSON content-type
  rule stops forged form posts from other sites only. Waived by the
  owner for demo data (Constitution check, V and VII); it must be closed
  before any real patient data.
- **Server and desk disagree on "tomorrow"** near midnight or across time
  zones. The server decides; a 409 makes the page reload the list
  (R5, "The day changed while the page was open").
- **Two desks press at once.** Both succeed; marking is idempotent and
  the last write wins. With undo (R4), one desk could undo another's
  mark; the next load shows the result.
- **Slice drift.** The frontend slice builds against `design.md`
  Contracts while the backend is in review. The backend's route tests
  pin every status and body in Contracts, and the frontend's pull
  request waits for the backend slice to merge.

## Known gap to record

The builder's last closing task (T012) adds to `specs/state.md`: under
Known issues, a line that the app has no sign-in, role check, audit log,
TLS or SSO/MFA (Articles V and VII, waived by the owner for demo data on
2026-12-09); and under Next, "Add sign-in, an audit log and TLS".

The server hardening from threat model F5 (Host allow-list,
Origin/Sec-Fetch-Site check, `Cache-Control: no-store`, `frame-ancestors`,
nosniff) is out of scope here. It is its own Next item, which the main
session adds: "Harden the server: Host allow-list, Origin check, no-store
and framing headers (security finding F5 from add-reminder-calls)".

## How to see it

1. `npm test`: all tests pass, including `test/reminders.test.mjs`.
2. `PORT=3100 npm start` (check the port is free with `lsof -ti tcp:3100`),
   then open http://localhost:3100.
3. Above "Appointments", the "Reminder calls" section lists the two
   seeded appointments for tomorrow (Cleo Placeholder at 11:00, Dev
   Testperson at 14:15), both needing a call. No phone number appears.
4. Press the mark button on the first row: it changes to called. Open
   the page in a second window: it shows called there too.
5. Mark the second row: the all-done message shows. Press undo on one:
   it needs a call again.
6. Stop the server and press a button: the save-error message shows and
   the row keeps its state. Stop the server when done.
