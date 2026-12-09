# Tasks: <change title>

Branch: `flagship/<change-id>`
Merge: integration

<!--
A change split for a team: each slice is one engineer's part, built on
its own branch (flagship/<change-id>.<slice>) and reviewed in its own pull
request. The first slice lands first and carries the spec; the others
depend on it. The last slice depends on every other slice and closes the
change.

Merge: integration       slices merge into flagship/<change-id>; when
                         all are in, one pull request takes it to the base.
                         No feature flag needed. The default.
Merge: flag `<name>`     each slice merges into the base, hidden behind a
                         feature flag the first slice adds. Smaller pull
                         requests; needs a flag system.

Each task's role matches its slice's Owner. No file is in two slices.
Assignee is a GitHub handle, or leave the line out.
-->

## Slice: contract
Owner: <owner role>
Assignee: @<handle>
Depends on: none

- [ ] T001 [<owner role>] Add the shared types and stub endpoints from `design.md` Contracts (R1)
      Files: `<path>`

## Slice: backend
Owner: backend-engineer
Assignee: @<handle>
Depends on: contract

### Tests first

- [ ] T002 [backend-engineer] <what> (R1)
      Files: `<path>`

### Implementation

- [ ] T003 [backend-engineer] <what> (R1)
      Files: `<path>`

## Slice: frontend
Owner: frontend-engineer
Assignee: @<handle>
Depends on: contract

### Tests first

- [ ] T004 [P] [frontend-engineer] <what> (R2)
      Files: `<path>`

### Implementation

- [ ] T005 [frontend-engineer] <what> (R2)
      Files: `<path>`

## Slice: integration
Owner: qa-engineer
Depends on: backend, frontend

- [ ] T006 [qa-engineer] Run the acceptance scenarios against the merged slices (R1, R2)
      Files: `<e2e path>`

### Close

- [ ] T0xx [qa-engineer] Run the full check from `AGENTS.md` and record each result in the pull request
- [ ] T0xx [qa-engineer] Archive: apply the deltas to `specs/<capability>/spec.md` and move this folder to `specs/changes/archive/<yyyy-mm-dd>-<change-id>/`
- [ ] T0xx [qa-engineer] Update `specs/state.md`: move this change from Now to Recently merged (keep five)
      Files: `specs/state.md`
