# Security checklists

The security reviewer works through these for a tier-3 change that
touches patient data, auth or infrastructure. Which lists apply depends
on the deployment type of the paths the change touches (`## Deployment`
in `specs/project.md`):

| Deployment type | Checklists |
|---|---|
| `internal-onprem`: staff tools on your own servers, reached over the VPN | `hipaa.md`, `internal.md` |
| `internal-cloud`: staff tools on AWS or Azure in a private network, over the VPN | `hipaa.md`, `internal.md`, `cloud.md` |
| `public`: patient-facing apps on the open internet | `hipaa.md`, `internal.md`, `cloud.md`, `public.md` |

A VPN controls who can reach an app, not what they can do once inside,
so internal apps need the same safeguards as public ones. What changes
by type is where the risk concentrates.

In `design.md`, under `## Threat model`, the reviewer marks every item of
every list that applies, by its ID: `checked` (how, in a few words),
`n/a` (why it doesn't apply) or `finding` (what is wrong). `spec-lint`
and the CI gate fail when an item is missing. The script checks only
that nothing was skipped; whether each mark is right is the reviewer's
judgment, signed off by the area's human reviewers.

Edit these lists to fit your organization. Keep the IDs: the threat
models of past changes refer to them.
