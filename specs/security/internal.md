# Behind the VPN: what still goes wrong

For every deployment type, internal ones included. A VPN limits who can
reach the app; it does nothing about what a signed-in person, or an
attacker with one stolen laptop, can do.

- **IN-01** Inside misuse: staff looking up neighbors, colleagues or public figures. Role checks, minimum necessary and a reviewable log of who viewed which record.
- **IN-02** Stolen credentials: one phished login reaches everything. Single sign-on with MFA; no "internal IP means admin".
- **IN-03** Shared workstations: clinical computers are shared. Short sessions, automatic logoff, sign in again for sensitive actions.
- **IN-04** Web flaws still apply: injection, cross-site scripting and request forgery, and server-side requests to user-supplied URLs that can reach other internal systems.
- **IN-05** Broken object access: changing an ID in a request must not show another patient's record; every lookup checks the record belongs to what the user may see.
- **IN-06** Traffic inside the network: TLS between services, not plain HTTP.
- **IN-07** Data leaving the app: CSV exports and downloads, copies on shared drives, production data copied into development or tests.
- **IN-08** Dependencies and servers: vulnerable packages and unpatched servers (on hospital-managed servers patching is often manual).
