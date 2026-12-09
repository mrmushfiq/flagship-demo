# Visual design: Reminder calls for tomorrow's appointments

**Status:** Draft
**Direction:** follows the existing design (one page, plain tables, the header's navy as the only accent). No direction choice was needed: `design.md` already places a new section above Appointments, and the 360 px layout has one sensible answer.

Every visible string is named by its `copy.md` key. The wording is the content-writer's; nothing here depends on it except the length notes under "Copy dependencies".

## Screens

### Front-desk page: Reminder calls section

Structure, in DOM order, inside `<main>` before the existing `<h2>Appointments</h2>`:

1. `<section class="reminders" aria-labelledby="reminders-heading">`
2. `<h2 id="reminders-heading" tabindex="-1">` with `reminders.heading`. `tabindex="-1"` only so the page can move focus here (see Focus order); it is not in the Tab order.
3. `<p id="reminders-notice" class="reminders-message" hidden>`: one-off notices (`reminders.error.save`, `reminders.error.dayChanged`).
4. `<p id="reminders-status" class="reminders-message" hidden>`: the list's own status (`reminders.empty.none`, `reminders.empty.allDone`, `reminders.error.load`).
5. `<table class="reminders-table" role="table">`, then `<thead role="rowgroup">` with one `<tr role="row">` of four `<th role="columnheader" scope="col">` (`reminders.col.when`, `reminders.col.patient`, `reminders.col.reason`, `reminders.col.status`), then `<tbody id="reminder-calls" role="rowgroup">`.
6. `<p id="reminders-live" class="visually-hidden" role="status" aria-live="polite" aria-atomic="true"></p>`: empty in the HTML, so it exists before anything is announced.

The explicit table roles are needed because the phone layout changes `display` on table elements, and some browsers (Safari) then drop the table semantics. Put them in the markup at every width (rows built in `app.js` get `role="row"` and `role="cell"` too). They do nothing at desktop width.

Each row (`<tr role="row" data-state="needs-call|called">`) has four cells, with classes for the phone grid:

| Cell | Class | Content |
|---|---|---|
| 1 | `r-when` | Start time, using the same `Intl.DateTimeFormat` as the Appointments list (short weekday + time), so both lists read alike and the day is visible if the date rolls over |
| 2 | `r-patient` | `patientName` |
| 3 | `r-reason` | `reason` |
| 4 | `r-status` | A `div.r-status-inner` holding the state label (`span.reminder-state`) and one `<button type="button">` |

- **Desktop (1280 px; applies above 48rem):** top to bottom: header (unchanged), then the Reminder calls heading, any notice, any status message, the table, a 2rem gap, then Appointments (unchanged). The table is full width of `main` (max 52rem, as today) with `table-layout: fixed`: When column 8.5rem, Status column 18rem, Patient and Reason share the rest. Fixed widths keep the columns from moving when a row changes state. In the status cell the label sits on the left and the button on the right (`display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: .5rem`). Between 48rem and about 60rem, if the final wording is long, the label stacks above the button. That was checked at 800 px with long stand-in wording and is acceptable.
- **Phone (360 px; applies at 48rem and below):**
  - Header and `main` side padding drop from 2rem to 1rem (see Tokens; this also affects Appointments).
  - The reminder table reflows into one block per appointment. The `thead` is hidden visually but kept for screen readers (clip pattern, not `display: none`). `table` and `tbody` are `display: block`, and each `tr` is a two-column grid (`grid-template-columns: auto 1fr; column-gap: .75rem; row-gap: .25rem; padding: .75rem; border-bottom: 1px solid #e3e6eb`), with no cell padding or borders:
    - line 1: When (`white-space: nowrap`), then Patient;
    - line 2, under Patient: Reason at .875rem;
    - line 3, spanning both columns: the status cell, label left and button right, wrapping the button under the label if the wording is too long.
  - The loading cell (`td[colspan]`) spans both grid columns. Buttons are at least 2.75rem (44 px) tall.
  - Nothing scrolls sideways: checked with short and long stand-in wording in a true 360 px viewport. The existing Appointments table also fits at 360 px; its cells wrap, as they do today.
- **Components:**
  - Reused: page header, `h2`, and the existing `table`/`th`/`td` styles (borders, header type, cell padding).
  - New, because the page has no button, badge or message today:
    - `.btn` with `.btn-primary` (mark) and `.btn-secondary` (undo);
    - `.reminder-state`, a pill-shaped state label;
    - `.reminders-message`, a message line with a 4px left bar in three tones (`data-tone` unset, `success` or `error`);
    - `.visually-hidden`, a utility for the live region.
  - No icons, no new font, no dependency.
- **States:**
  - **Loading:** the table shows with its header and one row, `<td colspan="4">` with `reminders.loading` (the same pattern as the Appointments loading row). Notice and status are hidden. Nothing is announced.
  - **Empty (no appointments tomorrow, R1):** the table is `hidden`, so no rows and no header. Status shows `reminders.empty.none`, neutral tone.
  - **Some calls needed (success):** the table with rows in `startsAt` order. Status is hidden.
  - **All done (R2):** the table shows every row in the called state. Status shows `reminders.empty.allDone`, success tone, above the table. It appears on load when every row is called, and right after the mark that completes the list. It goes away when any row is undone.
  - **Load error (R6):** the table is `hidden`. Status shows `reminders.error.load`, error tone. There is no retry control (no copy key for one; reloading the page retries). The Appointments list loads and shows as normal, because the two fetches are independent.
  - **Saving (one row):** the pressed button gets `aria-disabled="true"`, `opacity: .6` and `cursor: progress`. Clicks and keys on it are ignored until the request ends. Do **not** use the `disabled` attribute: it drops focus to `<body>` and breaks R8's "focus stays in that row". The label and the other rows don't change, and the other rows' buttons stay usable.
  - **Save error (R6):** the row keeps its previous state and its button is usable again, with focus still on it. Notice shows `reminders.error.save`, error tone.
  - **Day changed (409, R5):** the list reloads (the loading row shows briefly), then notice shows `reminders.error.dayChanged`, neutral tone, above the new rows or the new empty status.
  - **Notice lifetime:** the notice clears on the next successful mark or undo, and is replaced by the next notice. The status is recomputed every time the rows render.
- **Row states (R2: they differ in text, not only color):**

  | | Needs a call | Called |
  |---|---|---|
  | `tr[data-state]` | `needs-call` | `called` |
  | Time, name, reason | Default text `#1d2430`; patient name weight 600 | Muted `#5b6575`, name weight 400, so finished rows recede |
  | State label | `reminders.status.needsCall`; amber pill, weight 600 | `reminders.status.called`; green pill, weight 400 |
  | Button | `.btn-primary` (filled navy), text `reminders.action.markCalled`, `aria-label` = `reminders.action.markCalledLabel` with `{name}` | `.btn-secondary` (white, navy border and text), text `reminders.action.undo`, `aria-label` = `reminders.action.undoLabel` with `{name}` |

  Rows never re-sort or move when their state changes. They stay in time order, so the next row is where the eye expects it.
- **Announcements (R8):** use only `#reminders-live`. The visible notice and status are not live regions, so nothing is read twice.
  - After a mark: `reminders.announce.called` with `{name}`. If that mark completes the list, add `reminders.empty.allDone` after it, in the same update.
  - After an undo: `reminders.announce.undone` with `{name}`.
  - On a save error: `reminders.error.save`. On a day change: `reminders.error.dayChanged`.
  - Nothing is announced on the first load or while loading.
  - To repeat the same text (for example two save errors in a row), clear the region and then set it.
- **Focus order:**
  1. The page header has no focusable items. Tab goes to the first reminder row's button, then each following row's button in time order, then on into Appointments (which has no focusable items) and out of the page.
  2. Each button is a native `<button type="button">`, so Enter and Space both work.
  3. After a successful mark, focus goes to the same row's undo button. After a successful undo, it goes to the same row's mark button. Either update the button in place or focus the new one after replacing the row. Focus never falls to `<body>` or the top of the page.
  4. After a save error, focus stays on the pressed button.
  5. After a day change, focus moves to `#reminders-heading`, because the pressed row may be gone.
  6. Focus is visible on every button at all widths: `:focus-visible { outline: 3px solid #1f4e79; outline-offset: 2px; }`. The 2px offset leaves a white gap, so the ring shows against the filled navy button too.

## Tokens

The stylesheet has no CSS custom properties. Colors and spacing are literal values, and this change keeps it that way (adding a variable system would mean restyling existing rules). "Now" is the value already in `public/styles.css`; "—" means the value is new.

| Token | Now | Change |
|---|---|---|
| Text | `#1d2430` | Reused: row text, needs-call name |
| Muted text | `#5b6575` (`th`) | Reused for called-row text (5.9:1 on white) and the neutral message bar |
| Navy | `#1f4e79` (header) | Reused: primary button fill (white text 8.7:1), secondary button text and border, focus ring |
| Row border | `#e3e6eb` | Reused: phone row divider |
| Surface | `white` on page `#f6f7f9` | Reused: table and message background |
| Needs-call label | — | New: bg `#fff4d6`, text `#7a4b00` (6.8:1), border `#e8c36a` |
| Called label | — | New: bg `#e6f4ea`, text `#1e6b3a` (5.7:1), border `#a8d5b5` |
| Success message | — | New: text and 4px left bar `#1e6b3a` on white (6.5:1) |
| Error message | — | New: bg `#fdecec`, text and 4px left bar `#9b1c1c` (7.1:1) |
| Cell padding | `.6rem .8rem` | Reused for desktop cells and the message padding |
| Section gap | — | New: `.reminders { margin-bottom: 2rem }`; `.reminders h2 { margin-top: 0 }` |
| Message spacing | — | New: `margin: 0 0 .75rem`, `border-left: 4px solid` |
| Status cell gap | — | New: `.5rem` |
| Label type | — | New: `.875rem`, weight 600 (needs call) or 400 (called), `padding: .125rem .5rem`, `border-radius: 999px`, `white-space: nowrap` |
| Button | — | New: `font: inherit; font-size: .875rem; font-weight: 600; padding: 0 .9rem; border-radius: 4px; border: 1px solid #1f4e79; min-height: 2.5rem` (2.75rem at phone width) |
| Phone breakpoint | none | New: `@media (max-width: 48rem)` |
| Phone gutter | header `1rem 2rem`, main `1.5rem 2rem` | **Delta** at ≤48rem: header `padding: 1rem`, main `padding: 1.25rem 1rem` (whole page, Appointments included) |
| Phone row | — | New: grid, `padding: .75rem`, gaps `.75rem` / `.25rem`; reason `.875rem` |
| Motion | none | None added: no transitions or animation, so reduced motion needs no extra rule |

All contrast ratios were computed against WCAG 2 relative luminance. The labels' meaning is carried by their text, so their borders don't need 3:1.

## Must not change

- The Appointments section: its heading, columns, loading row, data, order and desktop styles. Only the phone gutter delta above touches it.
- The header's content and look, including the "Demo data" note (only its side padding changes at phone width).
- The existing rules in `public/styles.css`. Add new rules; don't edit the existing selectors, except to add the phone-gutter media query.
- No phone number and no patient field other than the name, anywhere on the page: not in text, `aria-label`, `title` or `data-*` attributes (R7, owner's answer 1a).
- Text is set with `textContent` only (frontend role note). No icons, no new font, no dependency.
- Rows stay in time order and never move when marked or undone.
- Every string comes from `copy.md` by key; none is written into this spec or the code by hand.

## Copy dependencies

These are for the content-writer, through the main session. They are needs, not wording.

- `reminders.action.markCalledLabel` must contain the visible `reminders.action.markCalled` text, ideally at the start, and the same for `reminders.action.undoLabel` and `reminders.action.undo`. That way voice-control users can say what they see (WCAG 2.5.3, label in name).
- Lengths that keep each phone row's label and button on one line at 360 px: state labels up to about 20 characters, button text up to about 14. Longer still works (the button wraps under the label), but every row gets taller.
- `reminders.heading` should make "tomorrow" clear, since the rows show only a weekday and time.

## For the owner

- **Phone gutter for the whole page. Decided 2026-12-09 by the owner: (a).** At 48rem and below, side padding goes from 2rem to 1rem for the header and `main`, so Appointments gets it too. This gives the reminder rows about 32 px more room at 360 px. (Option (b), keeping 2rem, was not chosen.)

## Screenshots

Outside the repo; mockups use the seeded patients and stand-in wording, not `copy.md`.

- Current page, desktop: `/private/tmp/claude-501/-Users-mushfiq-Documents-projects-flagship-demo/fc6a3c1e-1a7e-4c02-b85e-6c76f699a7f6/scratchpad/shots/current-desktop-1280.png`
- Proposed page, desktop 1280 (one called, one needing a call, focus on the mark button): `/private/tmp/claude-501/-Users-mushfiq-Documents-projects-flagship-demo/fc6a3c1e-1a7e-4c02-b85e-6c76f699a7f6/scratchpad/shots/mock-page-desktop-1280.png`
- Every state, desktop 1280: `/private/tmp/claude-501/-Users-mushfiq-Documents-projects-flagship-demo/fc6a3c1e-1a7e-4c02-b85e-6c76f699a7f6/scratchpad/shots/mock-states-desktop-1280.png`
- Every state, 800 px, long wording: `/private/tmp/claude-501/-Users-mushfiq-Documents-projects-flagship-demo/fc6a3c1e-1a7e-4c02-b85e-6c76f699a7f6/scratchpad/shots/mock-states-long-800.png`
- 360 px: current page, then the proposal with short and with long wording: `/private/tmp/claude-501/-Users-mushfiq-Documents-projects-flagship-demo/fc6a3c1e-1a7e-4c02-b85e-6c76f699a7f6/scratchpad/shots/phone-360-current-vs-mock.png`
- Every state at 360 px, short and long wording: `/private/tmp/claude-501/-Users-mushfiq-Documents-projects-flagship-demo/fc6a3c1e-1a7e-4c02-b85e-6c76f699a7f6/scratchpad/shots/phone-360-states.png`
