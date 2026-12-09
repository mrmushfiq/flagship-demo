#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Where you are, for the skills: the base branch, the protected branches,
// your current branch, and a change's branch and pull request target.
//
//   node branches.mjs [--change <id>] [--root <dir>]
//   node branches.mjs --detect [--root <dir>]
//
// Prints JSON:
//   base, protected        from "## Branches" in specs/project.md
//   current, clean         git's view of this checkout
//   switch                 your preference for switching to a pull request
//                          branch: git config flagship.switch (ask, always,
//                          never; default ask). Per person, never committed.
//   change                 with --change: its branch, the base it targets
//                          (proposal.md "Pull request into", else the base),
//                          whether you are on it, and the worktree that has
//                          it checked out, if any.
//   backMerge              when the base isn't main: commits on origin/main
//                          that the base lacks (a hotfix to merge back).
//   --detect               the branches init proposes: the base and the
//                          release branches found on origin.
// Exit 0. 2: usage error.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectRoot, findRoot, loadProject } from "./lib/project.mjs";
import { parseProposal } from "./lib/change.mjs";
import { git, currentBranch, refExists } from "./lib/git.mjs";

const USAGE = "usage: branches.mjs [--change <id>] [--root <dir>] | --detect [--root <dir>]";
const SWITCH = ["ask", "always", "never"];

function main(argv) {
  const args = [...argv];
  const rootFlag = takeOption(args, "--root");
  const changeId = takeOption(args, "--change");
  const detectMode = args[0] === "--detect";
  if (detectMode) args.shift();
  if (args.length > 0) return usage();
  if (detectMode) {
    console.log(JSON.stringify(detect(path.resolve(rootFlag ?? process.cwd())), null, 2));
    return 0;
  }
  const root = rootFlag ? projectRoot(rootFlag) : findRoot();
  if (!root) {
    console.error("no specs/project.md at --root, or here or above; run /flagship:init first, or pass --root");
    return 2;
  }
  console.log(JSON.stringify(where(root, changeId), null, 2));
  return 0;
}

export function where(root, changeId = null) {
  const { branches } = loadProject(root);
  const current = currentBranch(root);
  const status = safe(() => git(root, ["status", "--porcelain", "--untracked-files=no"]), "");
  const preference = safe(() => git(root, ["config", "--get", "flagship.switch"]).trim(), "ask");
  const out = {
    base: branches.base,
    protected: branches.protected,
    current,
    clean: status.trim() === "",
    switch: SWITCH.includes(preference) ? preference : "ask",
  };
  if (changeId) {
    const proposal = path.join(root, "specs", "changes", changeId, "proposal.md");
    const target = existsSync(proposal) ? parseProposal(readFileSync(proposal, "utf8")).target : null;
    const branch = `flagship/${changeId}`;
    out.change = {
      id: changeId,
      branch,
      target: target ?? branches.base,
      onBranch: current === branch,
      exists: refExists(root, branch) || refExists(root, `origin/${branch}`),
      worktree: worktreeWith(root, branch),
    };
  }
  if (branches.base !== "main" && refExists(root, "origin/main") && refExists(root, `origin/${branches.base}`)) {
    const count = Number(safe(() => git(root, ["rev-list", "--count", `origin/${branches.base}..origin/main`]).trim(), "0"));
    out.backMerge = count > 0 ? { commits: count, message: `main has ${count} commit${count === 1 ? "" : "s"} that ${branches.base} doesn't (a hotfix?): open a pull request from main into ${branches.base}.` } : null;
  }
  return out;
}

/** The path of another worktree that has `branch` checked out, or null. */
function worktreeWith(root, branch) {
  const list = safe(() => git(root, ["worktree", "list", "--porcelain"]), "");
  let worktree = null;
  for (const line of list.split("\n")) {
    if (line.startsWith("worktree ")) worktree = line.slice(9);
    if (line === `branch refs/heads/${branch}` && path.resolve(worktree) !== path.resolve(root)) return worktree;
  }
  return null;
}

/** The base and release branches init proposes, from origin (or local branches). */
export function detect(root) {
  const refs = safe(() => git(root, ["for-each-ref", "--format=%(refname)", "refs/remotes/origin", "refs/heads"]), "")
    .split("\n")
    .filter(Boolean)
    .map((ref) => ref.replace(/^refs\/remotes\/origin\//, "").replace(/^refs\/heads\//, ""))
    .filter((name) => name !== "HEAD");
  const names = [...new Set(refs)];
  const development = ["dev", "develop", "development"].filter((name) => names.includes(name));
  const release = ["test", "testing", "qa", "staging", "uat", "release"].filter((name) => names.includes(name));
  const production = ["main", "master"].filter((name) => names.includes(name));
  const base = development.length === 1 ? development[0] : production[0] ?? "main";
  const question =
    development.length > 1
      ? `Pull requests could go to ${development.join(" or ")}: which one?`
      : base !== (production[0] ?? "main")
        ? `Pull requests will go to ${base}, and branches start from it. OK?`
        : null;
  return {
    base,
    protected: [...new Set([...production, base, ...release])],
    release,
    question,
  };
}

function safe(fn, fallback) {
  try {
    return fn();
  } catch {
    return fallback;
  }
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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
