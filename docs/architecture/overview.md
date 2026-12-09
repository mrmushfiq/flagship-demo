# clinic-reminders: architecture overview

Last verified: 2026-12-09

How the system is built today: its parts, how data moves between them,
and where it runs. It is a current doc: when a change alters what it
describes, the change updates it in the same pull request (see
"## Architecture" in `specs/project.md`). Keep each diagram small and
about one thing.

## Context

Who and what the system talks to. Front-desk staff use a browser on the
clinic network (over the VPN). There is no database and no outside service: all data
is in-memory seed data inside the one server process.

```mermaid
flowchart LR
  desk([Front-desk browser]) -- HTTP --> app[clinic-reminders server]
  app --> mem[(In-memory seed data)]
```

## Components

| Component | Path | What it does |
|---|---|---|
| Server | `src/server.mjs` | `node:http` server: JSON API routes and static files from `public/` |
| Appointments | `src/appointments/appointments.mjs` | Seeds appointments relative to today; lists them with the patient's name only |
| Reminder calls | `src/appointments/reminders.mjs` | Picks tomorrow's appointments (server local day); sets and clears the `reminderCalled` mark |
| Patients | `src/patients/patients.mjs` | Made-up patient records (name, phone); looked up by id |
| Front-desk page | `public/` | Plain HTML, CSS and JS; renders both lists with `textContent` |

Stored shape: an appointment record is `{ id, patientId, startsAt,
reason, reminderCalled }`. A patient record is `{ id, name, phone }`.
Both live only in memory and reset when the server restarts.

## Data flow

### Appointment list

`GET /api/appointments` returns every appointment in time order as
`{ id, startsAt, reason, patientName }`. The patient's phone number
never leaves the server.

```mermaid
flowchart LR
  page[Front-desk page] -- GET /api/appointments --> server[Server]
  server --> appts[Appointments]
  appts -- "lookup (full record)" --> patients[Patients]
  server -- "{id, startsAt, reason, patientName}" --> page
  note["The phone stops at Appointments: its allow-list keeps the name only"] -.- appts
```

### Reminder calls

`GET /api/reminder-calls` returns tomorrow's appointments as
`{ id, startsAt, reason, patientName, called }`.
`POST /api/reminder-calls/:id` marks one as called and
`DELETE /api/reminder-calls/:id` clears the mark; both need the media
type application/json and answer with the same row shape, or 415, 404
or 409 (not tomorrow). Any error thrown while handling a request answers
500 and the server keeps running. The mark is kept in the server's memory,
so every desk sees it until a restart. Patient names go to the page;
phone numbers do not. Decision:
`docs/decisions/0001-serve-reminder-calls-from-their-own-endpoint.md`.

Loading the list:

```mermaid
sequenceDiagram
  participant Page as Front-desk page
  participant Server
  participant Rem as Reminder calls
  participant Pat as Patients
  Page->>Server: GET /api/reminder-calls
  Server->>Rem: tomorrow's rows (now)
  Rem->>Pat: findPatient(patientId)
  Pat-->>Rem: full record (name, phone)
  Note over Rem: allow-list keeps the name only and drops the phone
  Rem-->>Server: ReminderCallRow[]
  Server-->>Page: 200, rows with patient name and called
```

Marking or undoing one (415 and 404 refusals are left out):

```mermaid
sequenceDiagram
  participant Page as Front-desk page
  participant Server
  participant Rem as Reminder calls
  Page->>Server: POST (mark) or DELETE (undo) /api/reminder-calls/:id
  Server->>Rem: set reminderCalled to true or false (now)
  alt appointment starts tomorrow
    Rem-->>Server: updated row
    Server-->>Page: 200, updated row
  else not tomorrow
    Rem-->>Server: 409
    Server-->>Page: 409, error "not tomorrow"
    Page->>Server: GET /api/reminder-calls (reload)
  end
```

## Where it runs

`internal-onprem` (`## Deployment` in `specs/project.md`): staff tool on
the clinic's own servers, reached from the clinic network (over the
VPN), never exposed to the
internet. One Node 20+ process (`npm start`), listening on plain HTTP on
`PORT` (default 3000); the code itself sets up no TLS. There is no
sign-in, role check or audit log in the app today.

## Decisions

The decision records behind this design are in `docs/decisions/`.

- `0001-serve-reminder-calls-from-their-own-endpoint.md` (Accepted)
