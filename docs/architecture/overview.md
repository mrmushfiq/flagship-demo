# clinic-reminders: architecture overview

Last verified: 2026-12-09

How the system is built today: its parts, how data moves between them,
and where it runs. It is a current doc: when a change alters what it
describes, the change updates it in the same pull request (see
"## Architecture" in `specs/project.md`). Keep each diagram small and
about one thing.

## Context

Who and what the system talks to.

```mermaid
flowchart LR
  user([User]) --> app[clinic-reminders]
  app --> db[(Database)]
```

## Components

| Component | Path | What it does |
|---|---|---|
| <component> | `<path>` | <one line> |

## Data flow

<One diagram per flow that matters: a request, a background job, an
export. Say where sensitive data goes.>

## Where it runs

<Hosting, networks and what is exposed to the internet. See "##
Deployment" in specs/project.md for the types.>

## Decisions

The decision records behind this design are in `docs/decisions/`.
