# Reminder calls for tomorrow's appointments

**Change id:** `add-reminder-calls`
**Status:** Approved 2026-12-09 by owner
**Comes from:** `specs/state.md`, Next item 1: "Reminder calls: show which of tomorrow's appointments still need a reminder call, and let the front desk mark one as called."

## Why

The front desk calls each patient the day before their appointment to
remind them. Today the app lists appointments but cannot say which of
tomorrow's patients have already been called, so two people at the desk
can call the same patient twice or skip one. This change gives the desk
one shared list of tomorrow's appointments with a "called" mark. We'll
know it worked when a mark made at one desk shows at another desk after
a reload, and no appointment for tomorrow is left without a mark at the
end of the day.

## What changes

- A new "Reminder calls" list on the front-desk page shows every
  appointment that starts tomorrow, in time order, with the patient's
  name, the reason, and whether the reminder call has been made.
- Appointments that still need a call are visibly different from the
  ones already called; when none are left, or there are no appointments
  tomorrow, the list says so.
- Each appointment that still needs a call has a button to mark it as
  called. The mark is kept by the server, so every desk sees it.
- A called appointment has an undo button that sets it back to needing a
  call, for marks made by mistake.
- Clear messages when the list can't load or a mark can't be saved.
- Three new API routes: a list of tomorrow's reminder calls, a way to
  mark one as called, and a way to undo the mark. The existing
  appointment list API does not change.
- No phone number appears on the page or in any API response.

## Out of scope

- Placing calls, dialing, texting or emailing patients from the app.
- Showing a phone number anywhere. Staff dial from the clinic's existing
  system (owner's answer, 2026-12-09).
- Keeping marks across a server restart. Data is in-memory seed data
  (constitution, Constraints); a restart resets every mark to "not
  called".
- Reminder calls for any day other than tomorrow, or a history of past
  calls.
- Notes on a call (no answer, left a message, wrong number).
- Sign-in, roles and an audit log for the whole app. The owner waived
  Articles V and VII for this change on 2026-12-09 (see Clarifications
  and `design.md` Constitution check); "Add sign-in, an audit log and
  TLS" goes into Next in `specs/state.md`.
- TLS. The server stays on plain HTTP; the owner's Article VII waiver
  covers it for demo data only (Clarifications, 2026-12-09).
- The rest of the server hardening from security finding F5: a Host
  allow-list, an Origin or Sec-Fetch-Site check, `Cache-Control:
  no-store`, `frame-ancestors` and nosniff headers. That is a separate
  later change, the Next item "Harden the server: Host allow-list,
  Origin check, no-store and framing headers (security finding F5 from
  add-reminder-calls)". This change keeps only the test that no CORS
  headers are sent.

## Impact

- **Capabilities:** `reminder-calls` (ADDED; new capability, no living spec yet)
- **Tier:** 3. Tasks touch `src/appointments/**` (Data model: appointments gain a stored "reminder called" state, a change to a stored shape) and `src/server.mjs` (Public contracts: new API routes, one of which changes data); and the planner found the Patient data trigger "a new screen or endpoint that shows it" (the new list shows patient names).
- **Recipe:** none
- **Roles:** `backend-engineer` (server, rules, tests), `frontend-engineer` (page), `content-writer` (`copy.md`), `ux-designer` (`design-ux.md`), `architect` and `security-reviewer` at analyze
- **Slices:** two, built by a team flow and merged through an integration branch (`Merge: integration`): `backend` (lands first, delivers the contract) then `frontend` (waits for `backend`, holds the closing tasks). Both assigned to @mrmushfiq. See `tasks.md`.
- **Copy:** yes, see `copy.md`
- **Look:** yes, see `design-ux.md` (a new section, buttons and two row states on the page)
- **Models:** `backend-engineer: opus high` and `frontend-engineer: opus high`, from the `builder (high-impact)` row of the Models table, for the owner to approve with this spec
- **Pull request into:** `dev`

## Decisions this relies on

- No accepted decisions bear on this change (there are none yet).
- **Proposed:** `docs/decisions/0001-serve-reminder-calls-from-their-own-endpoint.md`, added by this change: the server works out "tomorrow" and serves the reminder-call list from its own route, rather than adding a field to the appointment list and filtering in the browser.

## Clarifications

- 2026-12-09: Tier 3, chosen by the main session, 2026-12-09 (Data model: `src/appointments/**`; Public contracts: `src/server.mjs`; Patient data trigger: a new screen or endpoint that shows it).
- 2026-12-09: Defaults the planner used, with no question asked:
  - "Tomorrow" is the calendar day after today in the server's local time zone, checked when each request arrives. The seed data is already laid out in the server's local time.
  - Marks live in the server's memory with the appointments, so all desks share them; they reset on restart (constitution, Constraints: in-memory seed data, no database).
  - Marking an appointment that is already marked is not an error; it stays marked.
  - Only tomorrow's appointments can be marked; any other appointment is refused.
- 2026-12-09: Q: Does the reminder-call list show the patient's phone number (Article I)? A: No (1a). Don't show it anywhere; staff dial from the clinic's existing system. R7 stays as minimum data, and the tests extend "never exposes a phone number" to the new GET, POST and DELETE responses.
- 2026-12-09: Q: Articles V and VII need a role check, an audit log and SSO with MFA, which the app does not have. How is that handled? A: An owner-signed waiver for this change (2a), by the owner (@mrmushfiq), 2026-12-09. Reason, in the owner's words: "demo app with made-up patients only; sign-in and an audit log come before any real data." The closing task that updates `specs/state.md` adds a Known issues line for the gap and "Add sign-in, an audit log and TLS" to Next (wording updated by the owner's answer below on TLS).
- 2026-12-09: Q: Can the front desk undo a "called" mark? A: Yes (3a). Keep R4, the DELETE route and the undo copy keys.
- 2026-12-09: Q: One pull request or slices for a team? A: Slices for a team (4b), merged through an integration branch: slices merge into `flagship/add-reminder-calls`, then one pull request from there into `dev`, no feature flag. Both slices assigned to @mrmushfiq. The owner picked this to see how slices work, though one engineer does both.
- 2026-12-09: Q: Does the Article VII waiver also cover plain HTTP with no TLS (architect finding 2)? A: Yes (1a), for demo data only, with the same reason word for word: "demo app with made-up patients only; sign-in and an audit log come before any real data." Article VII stands as: TLS not met (waived); encryption at rest not applicable (in memory, no files or backups); SSO/MFA not met (waived). Under Article V, minimum necessary is met (Article I and R7); only the role check and the audit log are waived. The Next item T012 adds becomes "Add sign-in, an audit log and TLS".
- 2026-12-09: Q: Does the rest of security finding F5 (Host allow-list, Origin or Sec-Fetch-Site check, `Cache-Control: no-store`, `frame-ancestors`, nosniff) belong in this change? A: No (2a). It is out of scope and becomes a separate later change, the Next item "Harden the server: Host allow-list, Origin check, no-store and framing headers (security finding F5 from add-reminder-calls)", which the main session adds to `specs/state.md`.
- 2026-12-09: Q: Is `reason` needed on the reminder list (security finding F8, H-02)? A: Yes, keep it (3a): staff tell the patient what the visit is for (minimum necessary).
- 2026-12-09: Q: On phones, does the side padding change for the whole page? A: Yes (4a). At 48rem and below the page's side padding drops from 2rem to 1rem for the whole page, Appointments included, as `design-ux.md` records; T009 carries it.
