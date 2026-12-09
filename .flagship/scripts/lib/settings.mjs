// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// The deny rules Flagship keeps in .claude/settings.json in step with
// specs/project.md: pushes to each protected branch, and each owner-only
// command. The guard reads specs/project.md live; these rules are Claude
// Code's own early stop, written once by init, so they drift when the
// project changes. .flagship/claude-deny.json lists the entries Flagship
// wrote, so a sync removes only those and never touches yours.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const SETTINGS = ".claude/settings.json";
export const LEDGER = ".flagship/claude-deny.json";

/** The deny entries specs/project.md calls for. */
export function denyEntries({ protectedBranches = [], ownerOnly = [] }) {
  return [
    // Not "main:*": Claude Code reads a trailing ":*" as prefix syntax and
    // then doesn't expand the other "*", so that rule would never match.
    ...protectedBranches.flatMap((name) => [`Bash(git push * ${name})`, `Bash(git push * *:${name})`, `Bash(git push * *:refs/heads/${name})`]),
    ...ownerOnly.map((command) => `Bash(${command}*)`),
  ];
}

const PUSH_RULE = /^Bash\(git push \* (?:\*:(?:refs\/heads\/)?)?[^\s*]+\)$/;

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/**
 * How .claude/settings.json differs from what specs/project.md calls for.
 * Returns null when there is no settings file, else { missing, stale,
 * invalid }. Stale entries are ones Flagship wrote (per the ledger; without
 * one, the push rules it writes) that the project no longer calls for.
 */
export function settingsDrift(root, project) {
  const file = path.join(root, SETTINGS);
  if (!existsSync(file)) return null;
  const settings = readJson(file);
  if (settings === null) return { missing: [], stale: [], invalid: true };
  const deny = settings.permissions?.deny ?? [];
  const expected = denyEntries({ protectedBranches: project.branches.protected, ownerOnly: project.ownerOnly });
  const ledger = readJson(path.join(root, LEDGER))?.deny ?? deny.filter((entry) => PUSH_RULE.test(entry));
  return {
    missing: expected.filter((entry) => !deny.includes(entry)),
    stale: ledger.filter((entry) => !expected.includes(entry) && deny.includes(entry)),
    invalid: false,
  };
}

/** Brings the deny list in step and rewrites the ledger. Returns the drift it fixed. */
export function syncSettings(root, project) {
  const drift = settingsDrift(root, project);
  if (drift === null || drift.invalid) return drift;
  const file = path.join(root, SETTINGS);
  const settings = readJson(file);
  settings.permissions ??= {};
  const deny = (settings.permissions.deny ?? []).filter((entry) => !drift.stale.includes(entry));
  settings.permissions.deny = [...deny, ...drift.missing];
  if (drift.missing.length > 0 || drift.stale.length > 0) writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
  writeLedger(root, denyEntries({ protectedBranches: project.branches.protected, ownerOnly: project.ownerOnly }));
  return drift;
}

export function writeLedger(root, entries) {
  mkdirSync(path.join(root, ".flagship"), { recursive: true });
  const ledger = {
    note: "Written by Flagship: the deny entries it manages in .claude/settings.json, from specs/project.md. Sync them with: node .flagship/scripts/settings.mjs --write",
    deny: entries,
  };
  writeFileSync(path.join(root, LEDGER), JSON.stringify(ledger, null, 2) + "\n");
}
