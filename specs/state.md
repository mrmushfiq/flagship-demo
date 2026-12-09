# State
Updated: 2026-12-09

## Now
| Change | Tier | Step | Waiting on |
|---|---|---|---|

## Next
1. Search appointments by patient name.
2. Show today's appointment count in the header.
3. Add sign-in, an audit log and TLS.
4. Harden the server: Host allow-list, Origin check, no-store and framing headers (security finding F5 from add-reminder-calls).
5. Line up patient names across rows of the reminder-call list at phone width (design follow-up, finding F16 from add-reminder-calls).
6. Upstream the trace fix to the Flagship plugin: test-plan rows with Kind "manual" are manual checks, not missing files (fixed locally in `.flagship/scripts/trace.mjs` by #5; the next `flagship init` would overwrite it).

## Recently merged
- fix-readme-capabilities (tier 0): `specs/README.md` lists `reminder-calls` as a capability instead of "none yet", 2026-12-09.
- add-reminder-calls (tier 3): reminder-call list for tomorrow's appointments with mark and undo, 2026-12-09. Spec: `specs/reminder-calls/spec.md`; archive: `specs/changes/archive/2026-12-09-add-reminder-calls/`.
(keep the last five; the archive keeps the rest)

## Waiting on the owner
- nothing

## Known issues
- No sign-in, role check, audit log, TLS or SSO/MFA (Articles V and VII), waived by the owner for demo data on 2026-12-09 in add-reminder-calls
