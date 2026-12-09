# clinic-reminders constitution

**Version**: 1.0.0 | **Ratified**: 2026-12-09 | **Last Amended**: 2026-12-09

## Principles

### I. The front desk sees only what it needs
- MUST NOT return a patient's phone number (or any field beyond name) from an appointment-list API or page unless a spec approved by the owner adds it.
- SHOULD map patient records to an explicit allow-list of fields at the API boundary, never spread whole records.
**Why:** front-desk screens are shared and visible; the less patient data on them, the less can leak. **Checked by:** `test/appointments.test.mjs` ("never exposes a phone number"), code review, Patient data high-impact review.

### II. Made-up data only
- MUST use only fictional patients: invented names, phone numbers in the 555-01xx range, and the fake values the scan accepts (SSN 000-00-0000, MRN 00000, a 1900 birth date).
- MUST NOT commit real patient data, exports or database dumps.
**Why:** this is a demo and sample project; every patient in it is made up (README). **Checked by:** the patient-data scan (block) in the Flagship gate.

### III. No runtime dependencies
- MUST run on Node 20 or later with only the Node standard library.
- SHOULD treat any new dependency as a high-impact change that the owner approves in the spec.
**Why:** "No dependencies; Node 20 or later" (README) keeps the app small and the supply chain empty. **Checked by:** Dependencies high-impact area, code review of `package.json`.

### IV. Tests pass before merge
- MUST keep `npm test` green on every pull request.
- SHOULD add a test with each behaviour change, using `node:test`.
**Why:** CI runs `npm test` on every pull request and on pushes to main and dev. **Checked by:** `.github/workflows/ci.yml`, QA review.

### V. Patient data is need-to-know
- MUST check the signed-in person's role on every screen and endpoint that shows or changes patient data, and show each role only what its work needs.
- MUST log every view, change and export of patient data (who, which record, when, from where) where the app can't edit or delete the log.
**Why:** HIPAA's access, minimum necessary and audit safeguards. **Checked by:** the security reviewer's threat model (H-01, H-02, H-06).

### VI. Patient data stays where it belongs
- MUST NOT put patient data in logs, error messages, analytics, tests or fixtures; tests use fake values only.
- MUST NOT send patient data to a service, including an AI model, without a business associate agreement; agents run only on the Approved models in `specs/project.md`.
**Why:** a leak through a log or a vendor is a breach. **Checked by:** the CI gate's Sensitive data check and the self-check's Approved models; the threat model (H-11).

### VII. Encrypted and signed in, everywhere
- MUST use TLS for all traffic carrying patient data, inside the network too, and encrypt it at rest, backups included.
- MUST sign people in as themselves through single sign-on with MFA; nothing is trusted for its network address.
**Why:** a VPN decides who reaches an app, not what they do inside it. **Checked by:** the threat model (H-03, H-08, H-09, H-10) and the cloud checklist for internal-cloud apps.

### VIII. Sensitive changes get a security review
- MUST give a tier-3 change that touches a security area a threat model in `design.md` that marks every applicable checklist item in `specs/security/`.
- MUST have a person sign off the threat model; the security-reviewer agent drafts it and never approves.
**Why:** the risky changes get a second, independent look before they are built. **Checked by:** `spec-lint` (the CI gate's Spec lint check) and the audit record's approval row.

### IX. Changes are approved, then reviewed
- MUST have the owner approve a change's spec before it is built, and a code owner approve its pull request before it merges.
- MUST merge only through a pull request that passes the Flagship gate; nobody pushes to a protected branch.
**Why:** SOC 2 change management: authorized, tested, approved. **Checked by:** the CI gate (Spec approved, Audit record) and branch protection (`codeowners.mjs --protection`).

### X. Nobody approves their own work
- MUST NOT let the author of a pull request approve it; an agent acts as the author and never approves.
- MUST have a rule-file reviewer approve any change to the rules: `specs/project.md`, `specs/constitution.md`, `.github/CODEOWNERS`, `.github/workflows/**`, `.flagship/**`.
**Why:** separation of duties. **Checked by:** CODEOWNERS with required code owner review, and the audit record (an approval or waiver is a person's).

### XI. Every change leaves a record
- MUST keep the change's `record.md`: who approved, which agent and model built it, which checks ran, and how each finding was fixed or waived, with a reason.
**Why:** an auditor can follow any change from request to merge. **Checked by:** the CI gate's Audit record and Trace checks.

### XII. Agents write deploys; people run them
- MUST NOT let an agent apply infrastructure, run a migration on a shared database or deploy; it writes the change and its rollback.
**Why:** production changes go through the pipeline, with a person accountable. **Checked by:** the guard's owner-only commands and the architect's review of infrastructure changes.

## Constraints
- Node 20+, ES modules, no npm dependencies, no build step.
- Server: `node:http` in `src/server.mjs`; front end: plain HTML, CSS and JS in `public/`.
- Data is in-memory seed data; there is no database.
- Staff tool, run on internal servers (internal-onprem); never exposed to the internet.

## Workflow
- Every change starts as a spec (`/flagship:propose`) and is built only after the owner approves it (`/flagship:apply`).
- Branches start from `dev` and pull requests go to `dev`; `main` and `dev` are protected.
- @mrmushfiq approves pull requests touching high-impact areas and the rule files.
- Agents never deploy, and never merge.

## Governance
- The constitution wins over specs, briefs, agent files and AGENTS.md.
- Only the owner amends it, through `/flagship:constitution`, and the
  amendment goes through a tier-0 pull request.
- Versioning: MAJOR when a principle is removed or redefined, MINOR when
  one is added or materially expanded, PATCH for wording.
- Compliance: checked at analyze (the design's Constitution check), in
  code review, and by the architect on high-impact changes. A change that
  must break a principle stops and asks the owner. It is never decided in
  a design.
