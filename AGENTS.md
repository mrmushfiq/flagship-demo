# clinic-reminders

A small front-desk app for a clinic that lists upcoming appointments. Sample project for the Flagship end-to-end example; every patient is made up.

**Start here:** read `specs/state.md` for where things stand. The
constitution is `specs/constitution.md`; it wins over every spec, brief
and agent. How the system is built is in `docs/architecture/` and the
other current docs under "## Architecture" in `specs/project.md`; read
the ones your task needs. A doc marked reference is history, not how the
code works today.

## Stack

- Node 20+ (ES modules), no dependencies
- Server: node:http (src/server.mjs); front end: plain HTML/CSS/JS (public/)
- Tests: node --test
- Package manager: npm
- CI: GitHub Actions

## Checks

| Check | Command |
|---|---|
| Install | `npm install` |
| Unit tests | `npm test` |

Full check before a pull request: unit tests.

**Ports in worktrees.** A dev server or browser test in a worktree uses
a free port, never the default: pick one from 3100 to 3199, check it is
free (`lsof -ti tcp:<port>` prints nothing), pass it in, and stop the
server when done.

## Guardrails

- Never print, log or commit secrets. Never read `.env`, `.env.local` or any other `.env*` file except `.env.example`.
- Don't query production data.
- No push to `main`, `master` or `dev`. Work on a `flagship/<change-id>` branch
  and open a pull request. Only the owner merges.
- No new dependency without a one-line justification in the pull request.

## Pull requests

Branch `flagship/<change-id>` from `origin/dev` and open the pull
request into `dev` (`gh pr create --base dev`). Fill in
`.github/PULL_REQUEST_TEMPLATE.md`. Commit messages are imperative and
say why.

Work goes through specs and agents: `specs/README.md` is the process,
`specs/project.md` the owners, models and role notes, and this file the
facts every agent needs.
