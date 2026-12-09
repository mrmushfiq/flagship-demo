# reminder-calls spec

## Purpose
The front desk calls each patient the day before their appointment. The
reminder-call list shows tomorrow's appointments, which of them still need
a call, and lets the desk mark a call as made (or undo the mark), so two
people don't call the same patient twice or skip one. Marks are kept by the
server, in memory, and reset on restart.

## Requirements

### Requirement: Tomorrow's reminder-call list
The front-desk page SHALL show a reminder-call list holding every
appointment that starts on tomorrow's date, and no other appointment,
in start-time order. Tomorrow is the calendar day after today in the
server's local time zone, at the moment the list is requested. Each
entry SHALL show the appointment's time, the patient's name, the reason
and whether the reminder call has been made.

#### Scenario: Two of five appointments are tomorrow
- **GIVEN** five appointments: two today, two tomorrow at 11:00 and 14:15, and one in three days
- **WHEN** the front desk opens the page
- **THEN** the reminder-call list shows exactly the two appointments for tomorrow, the 11:00 one first, each with its time, patient name, reason and call state

#### Scenario: Midnight boundaries
- **GIVEN** appointments at 23:59 today, 00:00 tomorrow, 23:59 tomorrow and 00:00 the day after
- **WHEN** the reminder-call list is requested
- **THEN** it holds the 00:00 tomorrow and 23:59 tomorrow appointments and neither of the others

#### Scenario: No appointments tomorrow
- **GIVEN** no appointment starts tomorrow
- **WHEN** the front desk opens the page
- **THEN** the reminder-call list shows the empty message (copy key `reminders.empty.none`) and no rows

### Requirement: Calls still needed stand out
The reminder-call list SHALL show each appointment that has not been
marked as called as needing a call, in a way that differs from a called
appointment in text and not by color alone. When every appointment for
tomorrow is marked as called, the list SHALL say that no calls are left.

#### Scenario: One called, one not
- **GIVEN** two appointments tomorrow, one marked as called
- **WHEN** the front desk opens the page
- **THEN** the unmarked one shows the needs-a-call state (copy key `reminders.status.needsCall`) and the marked one shows the called state (copy key `reminders.status.called`)

#### Scenario: All calls made
- **GIVEN** two appointments tomorrow, both marked as called
- **WHEN** the front desk opens the page
- **THEN** both rows show the called state and the list shows the all-done message (copy key `reminders.empty.allDone`)

### Requirement: Mark an appointment as called
The front desk SHALL be able to mark one of tomorrow's appointments as
called with a single action on its row. The server SHALL keep the mark,
so that any page that loads the reminder-call list afterwards shows it
as called, until the server restarts. Marking an appointment that is
already marked SHALL succeed and leave it marked.

#### Scenario: Mark one as called
- **GIVEN** an appointment tomorrow that needs a call
- **WHEN** the front desk presses its mark-as-called button
- **THEN** the row changes to the called state without a page reload, and the server's reminder-call list reports it as called

#### Scenario: Another desk sees the mark
- **GIVEN** desk A has marked an appointment tomorrow as called
- **WHEN** desk B loads the page
- **THEN** desk B's reminder-call list shows that appointment as called

#### Scenario: Marking twice
- **GIVEN** an appointment tomorrow already marked as called
- **WHEN** a mark request for it arrives again
- **THEN** the request succeeds and the appointment is still marked as called

### Requirement: Undo a mark
The front desk SHALL be able to set a called appointment for tomorrow
back to needing a call with a single action on its row. Undoing an
appointment that is not marked SHALL succeed and leave it unmarked.

#### Scenario: Undo a mistaken mark
- **GIVEN** an appointment tomorrow marked as called
- **WHEN** the front desk presses its undo button
- **THEN** the row shows the needs-a-call state again without a page reload, and the server's reminder-call list reports it as not called

### Requirement: Refused marks change nothing
The server SHALL refuse a mark or undo request, change no appointment,
and answer with a status a client can act on when: the appointment does
not exist (not found, 404); the appointment does not start tomorrow
(conflict, 409); or the request is not sent as JSON (unsupported media
type, 415). No refusal's body SHALL name a patient.

#### Scenario: Unknown appointment
- **GIVEN** no appointment with id `zz9`
- **WHEN** a mark request for `zz9` arrives
- **THEN** the server answers 404 and every appointment's call state is unchanged

#### Scenario: Appointment is not tomorrow
- **GIVEN** an appointment that starts today
- **WHEN** a mark request for it arrives
- **THEN** the server answers 409, the appointment stays unmarked, and the response body holds no patient name

#### Scenario: Request not sent as JSON
- **GIVEN** an appointment tomorrow that needs a call
- **WHEN** a mark request for it arrives with content type `application/x-www-form-urlencoded`
- **THEN** the server answers 415 and the appointment stays unmarked

#### Scenario: The day changed while the page was open
- **GIVEN** the page loaded the list before midnight and an appointment on it now starts today
- **WHEN** the front desk presses that row's mark-as-called button after midnight
- **THEN** the page shows the day-changed message (copy key `reminders.error.dayChanged`) and reloads the list for the new tomorrow

### Requirement: Failures are shown and nothing is lost
When the reminder-call list cannot be loaded, the page SHALL show the
load-error message in place of the list and the appointment list SHALL
still load. When a mark or undo cannot be saved (the server is
unreachable or answers with an error other than 409), the row SHALL keep
its previous state, the page SHALL show the save-error message, and the
button SHALL be usable again.

#### Scenario: List fails to load
- **GIVEN** the reminder-call route answers 500 or cannot be reached
- **WHEN** the front desk opens the page
- **THEN** the reminder-call section shows the load-error message (copy key `reminders.error.load`) and the appointment list shows its rows as before

#### Scenario: Mark fails to save
- **GIVEN** the page shows an appointment that needs a call and the server then stops answering
- **WHEN** the front desk presses its mark-as-called button
- **THEN** the row still shows the needs-a-call state, the save-error message (copy key `reminders.error.save`) shows, and the button can be pressed again

### Requirement: Only the patient data the call list needs
The reminder-call list and every mark or undo response SHALL carry, for
each appointment, only its id, start time, reason, the patient's name
and whether the call has been made. No response from any route and
nothing on the page SHALL contain a patient's phone number; the front
desk dials from the clinic's existing system. The reason stays because
staff tell the patient what the visit is for (owner, 2026-12-09).

#### Scenario: Reminder-call list carries no phone number
- **GIVEN** tomorrow's appointments are for patients who have phone numbers on record
- **WHEN** the reminder-call list is requested
- **THEN** each entry has exactly the fields id, start time, reason, patient name and called, and no field or value holds a phone number

#### Scenario: Mark response carries no phone number
- **GIVEN** an appointment tomorrow for a patient with a phone number on record
- **WHEN** it is marked as called
- **THEN** the response has exactly the fields id, start time, reason, patient name and called, and no field or value holds a phone number

#### Scenario: Undo response carries no phone number
- **GIVEN** an appointment tomorrow, marked as called, for a patient with a phone number on record
- **WHEN** its mark is undone
- **THEN** the response has exactly the fields id, start time, reason, patient name and called, and no field or value holds a phone number

#### Scenario: Page shows no phone number
- **GIVEN** the page has loaded both lists
- **WHEN** the front desk reads the page
- **THEN** no seeded patient's phone number appears anywhere in its text

### Requirement: Keyboard and narrow screens
The reminder-call list SHALL be usable with a keyboard alone and on a
screen 360 CSS pixels wide. Each mark and undo button SHALL be reachable
with Tab, work with Enter and Space, and have an accessible name that
includes the patient's name. A change of a row's state SHALL be
announced to screen readers.

#### Scenario: Mark with the keyboard
- **GIVEN** the page is open and nothing has focus
- **WHEN** the front desk presses Tab until a mark-as-called button has focus and presses Enter
- **THEN** that row changes to the called state, focus stays in that row, and a screen reader announces the change

#### Scenario: Narrow screen
- **GIVEN** a browser window 360 CSS pixels wide
- **WHEN** the front desk opens the page
- **THEN** every reminder-call row's time, patient name, state and button are visible without scrolling sideways
