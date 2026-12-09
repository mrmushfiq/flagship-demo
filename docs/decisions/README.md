# Decision records

One file per decision that rules out an alternative someone could
reasonably pick: `NNNN-title.md`, numbered in order (`0001-use-postgres.md`).
The planner drafts one when a change makes such a decision; the owner
accepts it by approving that change's spec.

```markdown
# 0004. Export runs in a background worker

- **Status:** Proposed
- **Date:** 2026-12-07
- **Change:** `add-export-csv`

## Context

What forces the decision: the requirement, the constraint, the numbers.

## Decision

What we will do, in one or two sentences.

## Options considered

- **<Option>**: why not.

## Consequences

What gets easier, what gets harder, and what we now have to look after.
```

- **Status** is Proposed until the owner approves the change that
  carries it, then Accepted. A later decision that replaces it marks it
  `Superseded by NNNN`; nobody edits an accepted decision's text.
- Agents read the decisions a change relies on; the planner cites them in
  `proposal.md`.
