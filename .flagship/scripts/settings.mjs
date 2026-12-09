#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Keeps the deny rules in .claude/settings.json in step with
// specs/project.md: a push to each protected branch, and each owner-only
// command. Only the entries Flagship wrote change; yours are kept.
//
//   node settings.mjs [--check] [--root <dir>]   what is out of step (the default)
//   node settings.mjs --write [--root <dir>]     fix it
//
// Exit 0: in step (or fixed). 1: out of step. 2: usage error.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectRoot, loadProject } from "./lib/project.mjs";
import { SETTINGS, settingsDrift, syncSettings } from "./lib/settings.mjs";

const USAGE = "usage: settings.mjs [--check | --write] [--root <dir>]";

function main(argv) {
  const args = [...argv];
  const i = args.indexOf("--root");
  const rootFlag = i === -1 ? null : args.splice(i, 2)[1];
  const write = args.includes("--write");
  const rest = args.filter((arg) => arg !== "--write" && arg !== "--check");
  if (rest.length > 0 || (write && args.includes("--check"))) {
    console.error(USAGE);
    return 2;
  }
  const root = projectRoot(rootFlag);
  if (!root) {
    console.error("no specs/project.md at --root, or here or above; run /flagship:init first, or pass --root");
    return 2;
  }
  const project = loadProject(root);
  const drift = write ? syncSettings(root, project) : settingsDrift(root, project);
  if (drift === null) {
    console.log(`No ${SETTINGS}: nothing to keep in step.`);
    return 0;
  }
  if (drift.invalid) {
    console.log(`${SETTINGS} is not valid JSON; fix it first.`);
    return 1;
  }
  const lines = [...drift.missing.map((entry) => `${write ? "added" : "missing"}: ${entry}`), ...drift.stale.map((entry) => `${write ? "removed" : "stale"}: ${entry}`)];
  for (const line of lines) console.log(line);
  if (lines.length === 0) console.log(`${SETTINGS} is in step with specs/project.md.`);
  else if (write) console.log(`Updated ${SETTINGS}. Commit it with the specs/project.md change.`);
  else console.log(`${SETTINGS} is out of step with specs/project.md (protected branches, owner-only commands). Run: node .flagship/scripts/settings.mjs --write`);
  return lines.length > 0 && !write ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
