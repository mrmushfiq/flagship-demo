#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Resolved model and effort per role, and where each value came from.
//
//   node models.mjs [--role <r>] [--change <dir>] [--target claude|copilot|codex] [--root <dir>]
//
// Prints JSON. For Claude Code, `launch` is what to pass when launching the
// agent (null means pass nothing; the agent file's value applies).
// Exit 0: resolved. 1: an unknown model id or alias, a model outside
// Approved models, or a bad Models row. 2: usage error.

import path from "node:path";
import { existsSync } from "node:fs";
import { findRoot, projectRoot, loadProject, ROLES } from "./lib/project.mjs";
import { loadChange } from "./lib/change.mjs";
import { resolveRole, modelTableProblems, claudeModelProblem, approvedModelProblems } from "./lib/models.mjs";

const USAGE = "usage: models.mjs [--role <role>] [--change <dir>] [--target claude|copilot|codex] [--root <dir>]";
const TARGETS = ["claude", "copilot", "codex"];

function main(argv) {
  const args = [...argv];
  const role = takeOption(args, "--role");
  const changeDir = takeOption(args, "--change");
  const target = takeOption(args, "--target") ?? "claude";
  const rootFlag = takeOption(args, "--root");
  if (args.length > 0 || !TARGETS.includes(target) || (role && !ROLES.includes(role))) return usage();

  // Without --root, no project.md means Flagship's defaults; a --root that
  // has none is a mistake.
  const root = rootFlag ? projectRoot(rootFlag) : findRoot(changeDir ?? process.cwd());
  if (rootFlag && !root) {
    console.error(`${rootFlag}: no specs/project.md`);
    return 2;
  }
  const project = root ? loadProject(root) : null;
  let change = null;
  if (changeDir) {
    if (!existsSync(path.join(changeDir, "proposal.md"))) {
      console.error(`${changeDir}: no proposal.md`);
      return 2;
    }
    change = loadChange(path.resolve(changeDir));
  }

  const problems = project ? modelTableProblems(project) : [];
  for (const [escalated, value] of Object.entries(change?.proposal?.models ?? {})) {
    if (!ROLES.includes(escalated)) problems.push(`proposal.md Models: unknown role "${escalated}"`);
    const problem = claudeModelProblem(value.model);
    if (problem) problems.push(`proposal.md Models: ${problem}`);
  }

  const roles = {};
  for (const name of role ? [role] : ROLES) {
    const resolved = resolveRole(name, target, { project, change });
    if (resolved.problem) problems.push(`${name}: ${resolved.problem}`);
    delete resolved.problem;
    roles[name] = resolved;
  }
  const approved = approvedModelProblems(project, change);
  problems.push(...approved.problems);
  const output = { target, approvedModels: project?.approvedModels ?? [], approvedNotes: approved.notes, repo: project ? "specs/project.md" : "none (Flagship defaults)", change: change?.id ?? null, roles, problems };
  console.log(JSON.stringify(output, null, 2));
  return problems.length > 0 ? 1 : 0;
}

function takeOption(args, name) {
  const i = args.indexOf(name);
  if (i === -1) return null;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
}

function usage() {
  console.error(USAGE);
  return 2;
}

process.exitCode = main(process.argv.slice(2));
