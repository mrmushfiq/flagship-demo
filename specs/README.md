# Specs

How a change goes from an idea to merged code. From OpenSpec: living
specs, change folders, requirement deltas and archiving. From GitHub Spec
Kit: a versioned constitution with a constitution check, marked
clarifications, ordered test-first tasks, and a consistency check before
anyone builds.

- `specs/constitution.md`: the principles. It wins over everything here.
- `specs/project.md`: owners, high-impact areas, design docs, models,
  role notes.
- `specs/state.md`: where things stand. Any tool starts there.
- The design docs listed under "## Architecture" in `specs/project.md`:
  how the system is built today, with diagrams, and the decision records
  behind it.

## Folders

```text
specs/
  README.md                 this file
  constitution.md           principles, versioned
  project.md                owners, high-impact areas, models, role notes
  state.md                  where things stand
  _templates/               copy these to start a change
  recipes/                  known kinds of change (tier 1)
  <capability>/spec.md      living spec: how the product behaves now
  changes/<change-id>/      an open change
    proposal.md             why, what, scope, tier, clarifications
    specs/<capability>/spec.md   the delta to that living spec
    design.md               how: approach, files, tests, constitution check
    tasks.md                ordered tasks with owners
    copy.md                 every new user-facing word (when there is any)
    design-ux.md            the visual spec (when the look changes)
  changes/archive/<date>-<change-id>/   merged changes
```

A capability is one area of the product, named in kebab-case. This
project's capabilities: `reminder-calls`. Living specs are written the
first time a change touches a capability; nobody backfills the whole
product.

## The lifecycle

| Step | Who | Output | Gate |
|---|---|---|---|
| 1. Propose | `planner` | `proposal.md`, spec delta, `design.md`, `tasks.md`; edits to the design docs and a decision record when the architecture changes | |
| 2. Clarify | main session asks the owner | answers recorded in `proposal.md` | No open `[NEEDS CLARIFICATION]` |
| 3. Copy | `content-writer` | `copy.md` with sources | Only if words change |
| 4. Visual | `ux-designer` | `design-ux.md` | Only if the look changes |
| 5. Analyze | main session runs `spec-lint`; `architect` for high-impact changes and any change that edits a design doc; `security-reviewer` when a high-impact change touches a security area in a deployment path | findings fixed in the folder | Checklist below passes |
| 6. Approve | owner | `Status: Approved <date> by owner` in `proposal.md` | **Owner** |
| 7. Branch | main session | spec (with its design doc edits) committed on `flagship/<change-id>` (from the base in `specs/project.md`) and pushed | |
| 8. Build | `frontend-engineer`, `backend-engineer` | pull request | Full check green |
| 9. Check | `code-reviewer`, `qa-engineer`, `ux-designer` (visual) | review, acceptance map, critique | |
| 10. Fix | builder | commits on the same pull request | **Owner** approves each fix round |
| 11. Merge | owner, plus a reviewer from CODEOWNERS when one is named | merged into the base | **Owner** |
| 12. Tidy | main session, `doc-sync` | worktrees removed, docs checked (`arch.mjs` for the design docs) | |

The archive happens inside the pull request (the closing tasks), so
`main` never has a merged change that isn't in the living specs.

Approval in step 6 covers steps 7 to 9 for that change: branching,
building, pushing the branch, opening the pull request, review, QA and
the visual critique. It does not cover fixes from findings, merging,
changed copy, production migrations, infrastructure applies, spend, or
widening the change. Each of those needs its own yes. The approval is
written into `proposal.md` so any tool can see it.

## Tiers

The steps above are the full flow, tier 2. Most changes don't need all
of it. `propose` picks the tier by the first rule that matches and says
which rule matched. Taking a shortcut (tier 0 or 1) is the owner's call:
`propose` always asks first. When unsure, it asks about the specific
doubt and recommends the higher tier.

| Tier | Rule | Agents | Owner approves |
|---|---|---|---|
| 3. High-impact | A task touches a path in `specs/project.md` High-impact, the planner finds one of its triggers, or the owner says so | Full flow, plus `architect` in step 5 and as a second reviewer in step 9; builders use the `builder (high-impact)` model | Spec and copy; each fix round; merge |
| 0. Tiny | No user-visible behavior changes and no new words for users: a typo, a doc fix, a patch or minor dependency bump, a test fix | None. The main session opens a plain pull request; no change folder | The shortcut; merge |
| 1. Recipe | Follows a recipe in `specs/recipes/` with nothing outside it | `content-writer` if words change, then one builder at `medium` effort, then `code-reviewer` at `low` | The shortcut; copy; each fix round; merge |
| 2. New | Anything else | The full flow above | Spec and copy; each fix round; merge |

**Tier 1 in detail.** The recipe is the plan, so there is no planner, no
`design.md` and no separate QA:

1. The main session writes `proposal.md`, the spec delta and `tasks.md`
   from the recipe's "Tier-1 change folder" section. Copying, not
   designing.
2. `content-writer` writes `copy.md` and picks the facts the recipe lists
   under "Facts the content-writer picks". No one else picks them, so
   the spec and the copy can't disagree.
3. The main session runs the analyze checklist, including that the
   spec's facts match `copy.md`. The owner approves the copy.
4. The builder runs at `medium` effort. Its tasks include the recipe's
   test lists, which are the tests.
5. `check-copy` must pass before review. The reviewer then reads the
   diff against the recipe only.
6. No `doc-sync` run: the builder's closing tasks update the lines the
   recipe names and `specs/state.md`.

A recipe is written after the same kind of change has run at tier 2 at
least once. A tier-0 or tier-1 change that hits something its tier
doesn't cover (a high-impact path, a gap in the recipe) stops and asks
to move up. No change moves down a tier without the owner's yes.

The tier, who chose it and the date go in `proposal.md` under
Clarifications; for tier 0, in the pull request description.

## Change ids

Verb-led kebab case, unique: `add-export-csv`, `fix-date-parsing`,
`change-footer-links`. On archive, the folder gets the merge date in
front: `2026-12-04-add-export-csv`.

## Formats

### Requirements (spec deltas and living specs)

```markdown
## ADDED Requirements

### R1. Requirement: CSV export
The task list SHALL offer an export of the visible tasks as a CSV file,
one row per task.

#### Scenario: User exports two tasks
- **GIVEN** a user whose list shows two tasks
- **WHEN** they press Export
- **THEN** a file named `tasks.csv` downloads with a header row and two rows
```

- Sections: `## ADDED Requirements`, `## MODIFIED Requirements`,
  `## REMOVED Requirements`. Use only the ones you need.
- Each requirement has a unique name across its capability, says SHALL
  or MUST, and has at least one scenario with GIVEN, WHEN and THEN.
- A MODIFIED requirement copies the whole requirement from the living
  spec and edits it. A REMOVED requirement gives the name and a reason.
- In a change, requirements are numbered R1, R2, ... in the order they
  appear (`### R1. Requirement: <name>`), so tasks and tests can point
  at them. The numbers are dropped on archive; the name is what matches.
- The spec says what, not how. No file names, functions or libraries
  unless the requirement is about them.

### Clarifications

In any file, `[NEEDS CLARIFICATION: question]` marks something the
planner could not decide. At most three per change. The main session
asks them as multiple-choice questions, then records the answer in
`proposal.md` under Clarifications, dated, and removes the marker.

### Tasks

```markdown
- [ ] T001 [backend-engineer] Test the CSV builder (R1)
      Files: `src/server/export/csv.test.ts`
- [ ] T002 [P] [frontend-engineer] Test the Export button (R1)
      Files: `src/components/ExportButton.test.tsx`
```

- Numbered T001, T002, ... in the order they run. Tests come before the
  code they test.
- The owner role in brackets, from `owners.mjs`. Files listed.
  Requirement ids in parentheses. A task whose files have more than one
  owner is split.
- `[P]` means the task touches no file an earlier unfinished task
  touches, so it can run in parallel.
- The tasks under `## Close` are always: run the full check; archive the
  change; update `specs/state.md`.

### Architecture

A change alters the architecture when it adds, removes or splits a
component or service; adds an external integration or a new runtime
dependency; changes how data moves between components or where it is
stored; changes where something runs or what it is exposed to; or
changes a public contract (an API, an event, a file format).

- Tier 0 and 1 never do: a change that would stops and moves up.
- In tiers 2 and 3, `design.md` has a `## Architecture` section: "No
  change.", or a table of the design docs and decision records it edits.
- The planner edits those docs with the spec, so the owner approves the
  actual text and diagrams. They are committed with the spec and reach
  the base in the same pull request as the code. The trace needs no task
  for them, and fails if one doesn't reach the pull request.
- Current docs describe the code as it is: the folder under "##
  Architecture" in `specs/project.md`, and the table rows marked current.
  Reference docs are history: never updated, never treated as current.
- A decision record is `NNNN-title.md` in the decision records folder,
  `Proposed` until the owner approves the change, then `Accepted`. An
  accepted decision's text never changes; a new record supersedes it.

### Constitution check

`design.md` has one row per constitution article the change touches, by
number (`II`), and how it is met. A change that must break an article
stops and asks the owner; it is never decided in a design.

## Analyze checklist (step 5)

Run `spec-lint` first; it checks the items marked (script). The main
session reasons only about the rest.

- [ ] (script) No `[NEEDS CLARIFICATION]` left.
- [ ] (script) Every requirement has a scenario with GIVEN, WHEN and
      THEN; names are unique.
- [ ] Every scenario could be checked by a test.
- [ ] (script) Every requirement has a task, and every task cites a
      requirement or is a closing task.
- [ ] (script) Tasks run in order, name an owner role, list their files,
      and each task's files belong to its role.
- [ ] (script) No task touches a high-impact path unless the change is
      tier 3.
- [ ] (script) The test plan in `design.md` names every scenario.
- [ ] (script) The Constitution check cites only articles that exist.
- [ ] (script) `design.md` says "No change." under `## Architecture`, or
      lists only current docs, new docs in the folder and new decision
      records, all written.
- [ ] The Architecture section is true: a trigger applies exactly when
      docs are listed, and the edited diagrams match the design.
- [ ] The Constitution check is true, and no article is broken.
- [ ] Nothing contradicts a living spec, an accepted decision, or another
      open change.
- [ ] (script) If the proposal says `Copy: yes`, `copy.md` exists and
      every claim has a source.
- [ ] Every user-facing string is in `copy.md`.
- [ ] The change fits in one pull request a reviewer can read in one
      sitting.

## Archiving

The builder's second closing task:

1. For each delta in `changes/<id>/specs/<capability>/spec.md`, apply it
   to `specs/<capability>/spec.md` (create it from the template if
   missing, with a Purpose paragraph and one `## Requirements` heading):
   add ADDED requirements, replace MODIFIED ones by name, delete REMOVED
   ones. Drop the R-numbers.
2. Move `changes/<id>/` to `changes/archive/<yyyy-mm-dd>-<id>/`, using
   the day the pull request is expected to merge.

## Worktrees and ports

In Claude Code, builders, QA and the designer run in their own git
worktrees. A worktree has no local env files; nobody copies them in.
Browser tests in a worktree run on a free port (the port rule in
`AGENTS.md`), so they never reuse another checkout's dev server. Stop
any server you start.

## Running it

- `/flagship:next` says where things stand and what to do next.
- `/flagship:propose <goal>` picks the tier, runs steps 1 to 6 for it,
  and stops for approval. A tier-0 change it does as a pull request,
  after the owner agrees to the shortcut.
- `/flagship:apply <change-id>` runs steps 7 to 9 after approval and
  stops with the results.
- `/flagship:recipe <archived-change>` writes a recipe after a tier-2
  change merges.

### Running it in Copilot

Use the `flagship` agent: it is the main session. It runs the same
skills, launches the same roles, and stops at the same owner gates.
Builders run one at a time in the main checkout, with no worktrees.

### Switching tools

Any tool starts from `AGENTS.md`, then `specs/state.md`. The change
folder holds everything else. No separate handoff is needed.
