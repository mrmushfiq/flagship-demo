<!-- SOC 2 change management: approval before building, separation of duties, a traceable record, no agent deploys. -->
### {{N}}. Changes are approved, then reviewed
- MUST have the owner approve a change's spec before it is built, and a code owner approve its pull request before it merges.
- MUST merge only through a pull request that passes the Flagship gate; nobody pushes to a protected branch.
**Why:** SOC 2 change management: authorized, tested, approved. **Checked by:** the CI gate (Spec approved, Audit record) and branch protection (`codeowners.mjs --protection`).

### {{N}}. Nobody approves their own work
- MUST NOT let the author of a pull request approve it; an agent acts as the author and never approves.
- MUST have a rule-file reviewer approve any change to the rules: `specs/project.md`, `specs/constitution.md`, `.github/CODEOWNERS`, `.github/workflows/**`, `.flagship/**`.
**Why:** separation of duties. **Checked by:** CODEOWNERS with required code owner review, and the audit record (an approval or waiver is a person's).

### {{N}}. Every change leaves a record
- MUST keep the change's `record.md`: who approved, which agent and model built it, which checks ran, and how each finding was fixed or waived, with a reason.
**Why:** an auditor can follow any change from request to merge. **Checked by:** the CI gate's Audit record and Trace checks.

### {{N}}. Agents write deploys; people run them
- MUST NOT let an agent apply infrastructure, run a migration on a shared database or deploy; it writes the change and its rollback.
**Why:** production changes go through the pipeline, with a person accountable. **Checked by:** the guard's owner-only commands and the architect's review of infrastructure changes.
