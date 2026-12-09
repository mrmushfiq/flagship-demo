# Audit record

Append-only. Flagship's skills add a row at each step; never edit or
delete one. The CI gate checks that rows are only added.

| When (UTC) | Who | Event | Detail | Commit |
|---|---|---|---|---|
| 2026-12-09 06:21 | agent:backend-engineer | built | T001-T006; opus, effort high (models.mjs launch) | `b60ddd2` |
| 2026-12-09 06:21 | agent:backend-engineer | opened | #2 into flagship/add-reminder-calls | `b60ddd2` |
| 2026-12-09 06:21 | agent:backend-engineer | fixed | F6: request handler catches errors and answers a fixed 500; test sends a malformed target and checks the next request is answered | `b60ddd2` |
| 2026-12-09 06:21 | agent:backend-engineer | check | trace --slice backend: no findings; 7 files, all in backend tasks; browser rows missing by design (frontend slice) | `b60ddd2` |
| 2026-12-09 06:21 | agent:backend-engineer | check | copy check: 15 of 19 strings missing; all are page strings the frontend slice (T007-T008) adds | `b60ddd2` |
| 2026-12-09 06:23 | agent:code-reviewer | review | PR #2: code matches Contracts, overview and ADR 0001; no blocking; 1 should-fix (TZ), 4 nits; gate red on F5/F7/F8 and slice copy | `94777b8` |
| 2026-12-09 06:23 | agent:code-reviewer | finding | F10 [should-fix] code-reviewer: tomorrow tests run only in CI's zone; a UTC-based isTomorrow would pass if CI is UTC; add a non-UTC TZ child-process test | `94777b8` |
| 2026-12-09 06:23 | agent:security-reviewer | review | PR #2: F6 verified fixed; no-CORS test pinned; no threat-model row changes status (notes only); 1 should-fix (N1), 3 nits; F5/F7/F8 need owner rows | `94777b8` |
| 2026-12-09 06:23 | agent:security-reviewer | finding | F11 [should-fix] security-reviewer: routes match on URL-normalised pathname, not the raw path; /x/../a3, %2e%2e and //host/ targets reach a3, unlike Contracts 'matched exactly' | `94777b8` |
| 2026-12-09 06:24 | agent:architect | review | PR #2: matches Contracts, ADR 0001 and overview; no doc edit needed; Content-Length fine; 1 should-fix (Article X authorship), 4 nits | `94777b8` |
| 2026-12-09 06:24 | agent:architect | finding | F12 [should-fix] architect: GitHub lists the owner as PR author while the owner is the only required code-owner reviewer (Article X); open agent PRs from a bot account | `94777b8` |
| 2026-12-09 06:25 | @mrmushfiq | waived | F12: solo demo repo; a real team gives agents a bot account or adds a second reviewer. |  |
| 2026-12-09 06:25 | @mrmushfiq | note | Owner accepts that the Approved copy check cannot pass on the backend slice; the frontend slice brings the strings. Fix round: F10, F11. |  |
| 2026-12-09 06:29 | agent:backend-engineer | fixed | F10: non-UTC child-process tomorrow tests in test/reminders.test.mjs; code-reviewer verified by UTC-day mutation | `32c65a5` |
| 2026-12-09 06:29 | agent:code-reviewer | review | Fix round re-check: F10 verified fixed; F11 code and nits correct; scope T001-T006 only; 2 nits | `32c65a5` |
| 2026-12-09 06:30 | agent:backend-engineer | fixed | F11: reminder routes match the raw path; dot segments, backslashes and non-origin targets answer 404; security-reviewer probed 53 bypass targets, none marked | `32c65a5` |
| 2026-12-09 06:30 | agent:security-reviewer | review | Fix round re-check: F11, N2, N3 verified fixed; no new findings; threat-model statuses unchanged | `32c65a5` |
