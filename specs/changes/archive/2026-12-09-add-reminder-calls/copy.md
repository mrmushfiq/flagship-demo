# Copy: Reminder calls for tomorrow's appointments

**Status:** Approved 2026-12-09 by owner

Written by the `content-writer`, 2026-12-09. Builders use these strings
exactly; `check-copy` checks them. A change to any of them needs the
owner's approval again. `{name}` is the patient's name from
`patientName`. The column headers reuse the Appointments table's "When",
"Patient" and "Reason" on purpose, so the two tables read the same.

The two button labels (`markCalledLabel`, `undoLabel`) start with the
button's visible text, unbroken, then a colon and the patient's name.
That way a voice-control user can say what they see on the button. This
follows the ux-designer's rule that a button's accessible name contains
its visible text. Both labels use the same pattern.

## Strings

| Where (i18n key or file and field) | Text |
|---|---|
| `reminders.heading` | Reminder calls for tomorrow |
| `reminders.col.when` | When |
| `reminders.col.patient` | Patient |
| `reminders.col.reason` | Reason |
| `reminders.col.status` | Call |
| `reminders.loading` | Loading… |
| `reminders.status.needsCall` | Needs a call |
| `reminders.status.called` | Called |
| `reminders.action.markCalled` | Mark as called |
| `reminders.action.markCalledLabel` | Mark as called: {name} |
| `reminders.action.undo` | Undo |
| `reminders.action.undoLabel` | Undo called mark: {name} |
| `reminders.announce.called` | {name} marked as called. |
| `reminders.announce.undone` | {name} needs a call again. |
| `reminders.empty.none` | No appointments tomorrow. |
| `reminders.empty.allDone` | All of tomorrow's patients have been called. |
| `reminders.error.load` | Reminder calls didn't load. Reload the page to try again. |
| `reminders.error.save` | That change wasn't saved. Try again. |
| `reminders.error.dayChanged` | The date has changed. The list now shows the next day's appointments. |

## Example data

Seeded patients only (`src/patients/patients.mjs`): Cleo Placeholder and
Dev Testperson have appointments tomorrow. No phone number in any
string, and no string may tell staff to read a number from this app: the
owner decided on 2026-12-09 that staff dial from the clinic's existing
system (R7).

## Sources

No claims. The strings state only what the page does (R1 to R8); none
makes a health, legal, safety or financial claim.

| Claim | Source (primary) | Checked |
|---|---|---|

## Left out

None. No string mentions a phone number, dialing, or reading a number
from this app (owner's decision, 2026-12-09). No string promises marks
survive a server restart, since they don't (proposal, Out of scope).
