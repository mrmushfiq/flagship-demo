<!-- HIPAA security: who sees patient data, where it may go, encryption, and a security review for sensitive changes. -->
### {{N}}. Patient data is need-to-know
- MUST check the signed-in person's role on every screen and endpoint that shows or changes patient data, and show each role only what its work needs.
- MUST log every view, change and export of patient data (who, which record, when, from where) where the app can't edit or delete the log.
**Why:** HIPAA's access, minimum necessary and audit safeguards. **Checked by:** the security reviewer's threat model (H-01, H-02, H-06).

### {{N}}. Patient data stays where it belongs
- MUST NOT put patient data in logs, error messages, analytics, tests or fixtures; tests use fake values only.
- MUST NOT send patient data to a service, including an AI model, without a business associate agreement; agents run only on the Approved models in `specs/project.md`.
**Why:** a leak through a log or a vendor is a breach. **Checked by:** the CI gate's Sensitive data check and the self-check's Approved models; the threat model (H-11).

### {{N}}. Encrypted and signed in, everywhere
- MUST use TLS for all traffic carrying patient data, inside the network too, and encrypt it at rest, backups included.
- MUST sign people in as themselves through single sign-on with MFA; nothing is trusted for its network address.
**Why:** a VPN decides who reaches an app, not what they do inside it. **Checked by:** the threat model (H-03, H-08, H-09, H-10) and the cloud checklist for internal-cloud apps.

### {{N}}. Sensitive changes get a security review
- MUST give a tier-3 change that touches a security area a threat model in `design.md` that marks every applicable checklist item in `specs/security/`.
- MUST have a person sign off the threat model; the security-reviewer agent drafts it and never approves.
**Why:** the risky changes get a second, independent look before they are built. **Checked by:** `spec-lint` (the CI gate's Spec lint check) and the audit record's approval row.
