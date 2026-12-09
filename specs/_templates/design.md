# Design: <change title>

## Approach

<How it works, in a few short paragraphs. Why this way and not the
obvious alternative, if there is one.>

## Files

| File | Owner | Change |
|---|---|---|
| `<path>` | <from owners.mjs> | <what changes> |

## Ownership exceptions

<Only when the owner allowed a role to edit a file it doesn't own, for
this change only. Delete the section otherwise.>

| File | Role | Owner's yes |
|---|---|---|

## Contracts

<Types, data shapes or routes shared between roles, and who owns each.
"None" if the change is one role.>

## Architecture

<Does this change alter the architecture? It does when it adds, removes
or splits a component or service; adds an external integration or a new
runtime dependency; changes how data moves between components or where
it is stored; changes where something runs or what it is exposed to; or
changes a public contract (an API, an event, a file format).

If none applies, write "No change." and nothing else.

Otherwise list each design doc this change updates (a current doc from
"## Architecture" in specs/project.md, or a new one in its folder) and
each decision record it adds. The planner edits those files in the same
step, so the owner approves the actual text and diagram with the spec;
they are committed with the spec and land in the same pull request as
the code. Never list a reference doc.>

| Doc | Change |
|---|---|
| `docs/architecture/overview.md` | <what changes, such as "adds the export worker to the component diagram"> |
| `docs/decisions/0004-<title>.md` | <new decision: what it decides> |

## Research

<Facts the design relies on that came from outside the repo: framework
docs, vendor pages, legal sources. Each with the URL and the date read.
"None" if there are none.>

## Test plan

| Requirement / scenario | Test file | Test name | Kind |
|---|---|---|---|
| R1 / <scenario name> | `<path>` | <sentence> | unit |

## Constitution check

<One row per article of specs/constitution.md this change touches, by
number. An article the change must break goes to the owner as a
question, not here.>

| Article | How it is met |
|---|---|
| | |

## Threat model
<!-- Only for a tier-3 change whose files are in a security area and a
path under ## Deployment in specs/project.md (spec-lint says when). The
security-reviewer drafts it; the main session pastes it here; a person
signs it off by approving the spec. Delete this section otherwise.
Data flow, where patient data goes, attack paths, then one table per
checklist in specs/security/ that applies, every item marked checked,
n/a (with why) or finding:

### hipaa (internal-onprem: services/records/**)
| ID | Status | Note |
|---|---|---|
| H-01 | checked | ... |
-->

## Risks

- <What could go wrong, and how the plan reduces it.>

## How to see it

<The exact command, the URL or screen to open, and what the owner should
see.>
