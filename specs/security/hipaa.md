# HIPAA safeguards (every deployment type)

From the HIPAA Security Rule's technical safeguards (45 CFR 164.312) and
the minimum necessary standard. They apply whatever the network. A
proposed update to the Security Rule, published in January 2025, would
make encryption and MFA mandatory; check its status before treating
these items as the whole rule.

- **H-01** Access control: every screen and endpoint that shows or changes patient data checks the signed-in user's role.
- **H-02** Minimum necessary: each role sees only the patient data its work needs, in staff tools as much as patient ones.
- **H-03** Unique user IDs: every person signs in as themselves; no shared or generic accounts.
- **H-04** Emergency access: break-glass access to any record is possible, and every use is logged and reviewed.
- **H-05** Automatic logoff: sessions end after inactivity; sensitive actions ask to sign in again.
- **H-06** Audit controls: every view, change and export of patient data is logged (who, which record, when, from where), and the app can't edit or delete those logs.
- **H-07** Integrity: patient data can't be changed silently; changes are validated and traceable.
- **H-08** Authentication: people sign in through single sign-on with MFA; nothing is trusted because of its network address.
- **H-09** Transmission security: all traffic carrying patient data uses TLS, inside the network too.
- **H-10** Encryption at rest: databases, files, backups and snapshots holding patient data are encrypted.
- **H-11** No patient data in logs, error messages, analytics, tests or fixtures, or sent to a service (including an AI model) without a business associate agreement.
