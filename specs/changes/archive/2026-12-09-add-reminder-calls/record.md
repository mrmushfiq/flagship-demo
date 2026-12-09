# Audit record

Append-only. Flagship's skills add a row at each step; never edit or
delete one. The CI gate checks that rows are only added.

| When (UTC) | Who | Event | Detail | Commit |
|---|---|---|---|---|
| 2026-12-09 06:10 | security-reviewer | finding | F1 [blocking before real data] security-reviewer: no access control or role check on the reminder-call routes or page (H-01, H-02, IN-01, IN-05; Article V) |  |
| 2026-12-09 06:10 | security-reviewer | finding | F2 [blocking before real data] security-reviewer: no audit log; view, mark and undo are not traceable (H-06, H-07, IN-01; Article V) |  |
| 2026-12-09 06:10 | security-reviewer | finding | F3 [blocking before real data] security-reviewer: no unique users, SSO, MFA, sessions or automatic logoff (H-03, H-05, H-08, IN-02, IN-03; Article VII) |  |
| 2026-12-09 06:10 | security-reviewer | finding | F4 [blocking before real data] security-reviewer: no TLS; plain HTTP on every interface (H-09, IN-06; Article VII) |  |
| 2026-12-09 06:10 | security-reviewer | finding | F5 [non-blocking] security-reviewer: no Host check, framing protection, nosniff or Cache-Control no-store; OPTIONS/CORS not pinned by a test (IN-03, IN-04, IN-07) |  |
| 2026-12-09 06:10 | security-reviewer | finding | F6 [non-blocking, verify] security-reviewer: async handler has no catch; a malformed request may crash the process and wipe every mark (H-07, H-11) |  |
| 2026-12-09 06:10 | security-reviewer | finding | F7 [non-blocking, verify] security-reviewer: engines allows Node 20 (end of life); host patching owner unnamed (IN-08) |  |
| 2026-12-09 06:10 | security-reviewer | finding | F8 [non-blocking] security-reviewer: owner to confirm the appointment reason is needed on the reminder list (H-02) |  |
| 2026-12-09 06:10 | security-reviewer | finding | F9 [blocking at merge if absent] security-reviewer: record the owner's waiver of Articles V and VII here; it applies to this change only |  |
| 2026-12-09 06:10 | @mrmushfiq | note | Owner waived Articles V and VII for this change on 2026-12-09: "demo app with made-up patients only; sign-in and an audit log come before any real data." This change only. |  |
| 2026-12-09 06:15 | @mrmushfiq | waived | F1: demo app with made-up patients only; sign-in and an audit log come before any real data (owner, 2026-12-09; covers TLS per answer 1a) |  |
| 2026-12-09 06:15 | @mrmushfiq | waived | F2: demo app with made-up patients only; sign-in and an audit log come before any real data (owner, 2026-12-09; covers TLS per answer 1a) |  |
| 2026-12-09 06:15 | @mrmushfiq | waived | F3: demo app with made-up patients only; sign-in and an audit log come before any real data (owner, 2026-12-09; covers TLS per answer 1a) |  |
| 2026-12-09 06:15 | @mrmushfiq | waived | F4: demo app with made-up patients only; sign-in and an audit log come before any real data (owner, 2026-12-09; covers TLS per answer 1a) |  |
| 2026-12-09 06:15 | @mrmushfiq | fixed | F9 waiver of Articles V and VII recorded in this record (note and waived rows for F1 to F4) |  |
| 2026-12-09 06:15 | @mrmushfiq | approved | spec, tier 3 fp:f83ab2a23851 |  |
| 2026-12-09 06:21 | agent:backend-engineer | fixed | F6: handler catches errors and answers a fixed 500; malformed-target test in test/server.test.mjs (slice backend, PR #2) | `b60ddd2` |
| 2026-12-09 06:25 | @mrmushfiq | waived | F5: no-CORS pinned in b60ddd2; the rest is out of scope, tracked in Next. |  |
| 2026-12-09 06:25 | @mrmushfiq | waived | F7: demo app; raise engines to Node 22 before real data. |  |
| 2026-12-09 06:25 | @mrmushfiq | waived | F8: owner's answer 3a: the reason is needed for the call. |  |
| 2026-12-09 06:43 | @mrmushfiq | opened | #4 into dev (integration branch, both slices merged) | `314dcab` |
| 2026-12-09 06:43 | @mrmushfiq | check | final: npm test 48/48; copy check 19/19; audit record holds; trace vs origin/dev: no scope findings, 13 manual browser rows flagged (trace reads the browser cell as a file); QA ran them on #3 | `314dcab` |
