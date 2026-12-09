#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// The audit record: who approved a change, which agent and model built it,
// what checked it, and what happened to each finding. One append-only
// table, record.md, in the change folder; it moves to the archive with the
// spec. The skills write it; nobody edits it by hand. A sliced change keeps
// the approval in record.md and each slice's rows in record-<slice>.md, so
// two slices never append to one file at once (git would conflict).
//
//   node record.mjs <change-folder> --event <event> --detail "<text>" [--who <who>] [--commit <sha>] [--slice <name>]
//       Appends a row. --who: a person as @login (default: you, from gh,
//       else git config user.name), or an agent as agent:<role>.
//   node record.mjs <change-folder> --check [--slice <name>] [--base <ref>] [--head <ref>] [--root <dir>]
//       What the gate checks: rows only added since --base, a person's
//       approval, a "built" row for every builder with tasks, every
//       finding fixed or waived (a waiver by a person, with a reason), and
//       every commit named in the record part of the pull request.
//
// Events: approved, opened, built, check, review, finding, fixed, waived, note.
//   approved "spec, tier 2": the script adds the spec's fingerprint
//            (fp:<12 hex>), so the gate can tell if the spec changed since
//   opened   "#42 into dev": the pull request, so a later check can find
//            its commits after a squash merge (GitHub keeps them under
//            refs/pull/42/head)
//   finding  Detail starts with an id: "F1 [blocking] code-reviewer: ..."
//   fixed    Detail starts with the finding id: "F1"
//   waived   "F2: <reason>", by a person
// Exit 0: done or the record holds up. 1: problems. 2: usage error.

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectRoot, loadProject, rel, BUILDERS } from "./lib/project.mjs";
import { loadChange, changeIdOf, specFingerprint } from "./lib/change.mjs";
import { table } from "./lib/markdown.mjs";
import { git, refExists, isAncestor } from "./lib/git.mjs";

export const EVENTS = ["approved", "opened", "built", "check", "review", "finding", "fixed", "waived", "note"];
const USAGE =
  'usage: record.mjs <change-folder> --event <event> --detail "<text>" [--who <who>] [--commit <sha>] [--slice <name>] | <change-folder> --check [--slice <name>] [--base <ref>] [--head <ref>] [--root <dir>]';
const HEADER = [
  "# Audit record",
  "",
  "Append-only. Flagship's skills add a row at each step; never edit or",
  "delete one. The CI gate checks that rows are only added.",
  "",
  "| When (UTC) | Who | Event | Detail | Commit |",
  "|---|---|---|---|---|",
  "",
].join("\n");

function main(argv) {
  const args = [...argv];
  const rootFlag = takeOption(args, "--root");
  const check = takeFlag(args, "--check");
  const base = takeOption(args, "--base");
  const head = takeOption(args, "--head") ?? "HEAD";
  const event = takeOption(args, "--event");
  const detail = takeOption(args, "--detail");
  const who = takeOption(args, "--who");
  const commit = takeOption(args, "--commit");
  const slice = takeOption(args, "--slice");
  if (args.length !== 1) return usage();
  const folder = path.resolve(args[0]);
  if (!existsSync(path.join(folder, "proposal.md"))) return fail(`${args[0]}: no proposal.md; is this a change folder?`);
  const root = projectRoot(rootFlag, folder);
  if (!root) return fail("no specs/project.md at --root or above the change folder");

  if (check) {
    const problems = checkRecord(root, folder, { base, head, slice });
    for (const problem of problems) console.log(problem);
    if (problems.length === 0) console.log(`${rel(root, folder)}: the audit record holds up: append-only, approved by a person, built, and every finding resolved.`);
    return problems.length > 0 ? 1 : 0;
  }
  if (!event || !EVENTS.includes(event) || !detail) return usage();
  const fp = event === "approved" && isSpecApproval(detail) && !/\bfp:/.test(detail) ? ` fp:${specFingerprint(folder)}` : "";
  const row = { when: new Date().toISOString().slice(0, 16).replace("T", " "), who: who && who !== "me" ? who : me(root), event, detail: detail + fp, commit: commit ?? "" };
  const problem = rowProblem(row);
  if (problem) return fail(problem);
  const name = recordName(slice);
  append(folder, row, name);
  console.log(`Recorded in ${rel(root, folder)}/${name}: ${row.event} by ${row.who}${fp ? ` (spec fingerprint ${fp.trim().slice(3)})` : ""}.`);
  return 0;
}

export function recordName(slice = null) {
  return slice ? `record-${slice}.md` : "record.md";
}

export function append(folder, row, name = "record.md") {
  const file = path.join(folder, name);
  if (!existsSync(file)) writeFileSync(file, HEADER);
  const cell = (value) => String(value).replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();
  const text = readFileSync(file, "utf8");
  appendFileSync(file, `${text.endsWith("\n") ? "" : "\n"}| ${[row.when, row.who, row.event, row.detail, row.commit ? `\`${row.commit}\`` : ""].map(cell).join(" | ")} |\n`);
}

/** You, as the record names people: @login from gh, else git's user.name. */
function me(root) {
  try {
    return `@${execFileSync("gh", ["api", "user", "--jq", ".login"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()}`;
  } catch {
    try {
      return git(root, ["config", "user.name"]).trim() || "unknown";
    } catch {
      return "unknown";
    }
  }
}

function rowProblem(row) {
  if (["approved", "waived"].includes(row.event) && /^(unknown|me)?$/i.test(row.who.trim())) return `${row.event === "approved" ? "an approval" : "a waiver"} names a person: --who @login (sign in with gh auth login, or set git config user.name)`;
  if (row.event === "approved" && isAgent(row.who)) return "an approval is a person's: --who must be @login, not an agent";
  if (row.event === "waived" && isAgent(row.who)) return "a waiver is a person's: --who must be @login, not an agent";
  if (row.event === "waived" && !/^F\d+\s*:\s*\S/.test(row.detail)) return 'a waiver names the finding and a reason: --detail "F2: <reason>"';
  if (["finding", "fixed"].includes(row.event) && !/^F\d+\b/.test(row.detail)) return `--detail for ${row.event} starts with the finding id (F1, F2, ...)`;
  if (row.event === "built" && !/^agent:[a-z-]+/.test(row.who)) return "built is an agent's row: --who agent:<role>";
  if (row.event === "opened" && !/^#\d+\b/.test(row.detail)) return 'opened names the pull request: --detail "#42 into <target>"';
  return null;
}

const isAgent = (who) => /^agent:/.test(who);
const isSpecApproval = (detail) => /^spec\b/i.test(detail.trim());

/**
 * Whether the spec is still the one the owner approved: the newest spec
 * approval by a person must carry the fingerprint the folder has now.
 * Returns a problem, or null.
 */
export function fingerprintProblem(root, folder, rows = null) {
  const file = path.join(folder, "record.md");
  if (!rows && !existsSync(file)) return null;
  const all = rows ?? readRecord(readFileSync(file, "utf8"));
  const approval = all.filter((row) => row.event === "approved" && !isAgent(row.who) && isSpecApproval(row.detail)).at(-1);
  if (!approval) return null;
  const where = `${rel(root, folder)}/record.md:${approval.line}`;
  const recorded = approval.detail.match(/\bfp:([0-9a-f]{12})\b/)?.[1];
  if (!recorded) return `${where}: the spec approval has no fingerprint (fp:...); record the approval with record.mjs, which adds it`;
  const now = specFingerprint(folder);
  if (recorded !== now) return `${where}: the spec changed after ${approval.who} approved it (fingerprint ${recorded} then, ${now} now). The owner reads it again and approves it, which records a new approval; until then Status is Draft`;
  return null;
}

export function readRecord(text) {
  return (table(text.split("\n"), 1)?.rows ?? []).map((row) => ({
    when: row.cells[0] ?? "",
    who: row.cells[1] ?? "",
    event: row.cells[2] ?? "",
    detail: row.cells[3] ?? "",
    commit: (row.cells[4] ?? "").replace(/`/g, ""),
    line: row.line,
  }));
}

/**
 * The gate's checks. A slice's pull request answers for record.md (the
 * approval) and its own record-<slice>.md; the final pull request of a
 * sliced change, and any unsliced one, for every record file. With a
 * feature flag there is no final pull request, so the closing slice's
 * (the one with the closing tasks) answers for every record file.
 */
export function checkRecord(root, folder, { base = null, head = "HEAD", slice: asked = null, fingerprint = true } = {}) {
  const change = loadChange(folder);
  const slice = asked && closesFlaggedChange(change, asked) ? null : asked;
  const slices = change.tasks?.slices ?? [];
  const names = ["record.md", ...(slice ? [recordName(slice)] : slices.map((item) => recordName(item.name)))];
  const problems = [];
  const rows = [];
  for (const name of names) {
    const file = path.join(folder, name);
    const where = `${rel(root, folder)}/${name}`;
    if (!existsSync(file)) {
      problems.push(`${where}: missing; the skills write it as the change goes (approval, build, checks, findings)`);
      continue;
    }
    const text = readFileSync(file, "utf8");
    if (base) {
      // Every version, from the base through each commit of the pull
      // request to now, must start with the one before it.
      let before = baseText(root, base, change.id, name);
      let since = base;
      const commits = revList(root, base, head);
      for (const commit of commits) {
        const at = baseText(root, commit, change.id, name);
        if (at === null) continue;
        if (before !== null && !at.startsWith(before.trimEnd())) {
          problems.push(`${where}: rows were changed or removed in commit ${commit.slice(0, 7)} (since ${since}); the record is append-only (add a row that corrects it instead)`);
        }
        before = at;
        since = commit.slice(0, 7);
      }
      if (before !== null && !text.startsWith(before.trimEnd())) {
        problems.push(`${where}: rows were changed or removed since ${since}; the record is append-only (add a row that corrects it instead)`);
      }
    }
    for (const row of readRecord(text)) {
      rows.push({ ...row, where });
      if (!EVENTS.includes(row.event)) problems.push(`${where}:${row.line}: unknown event "${row.event}"`);
      const problem = rowProblem(row);
      if (problem) problems.push(`${where}:${row.line}: ${problem}`);
    }
  }
  const main = `${rel(root, folder)}/record.md`;
  if (!rows.some((row) => row.event === "approved" && !isAgent(row.who))) problems.push(`${main}: no approval by a person ("approved", by @login)`);
  if (fingerprint) {
    const changed = fingerprintProblem(root, folder, rows.filter((row) => row.where === main));
    if (changed) problems.push(changed);
  }

  const tasks = (change.tasks?.tasks ?? []).filter((task) => !slice || task.slice === slice);
  for (const role of new Set(tasks.filter((task) => BUILDERS.includes(task.role)).map((task) => task.role))) {
    if (!rows.some((row) => row.event === "built" && row.who.startsWith(`agent:${role}`))) problems.push(`${slice ? `${rel(root, folder)}/${recordName(slice)}` : main}: no "built" row for ${role}, which has tasks${slice ? ` in slice ${slice}` : ""} (who built it, on which model)`);
  }
  for (const row of rows.filter((item) => item.event === "finding")) {
    const id = row.detail.match(/^F\d+/)?.[0];
    if (!id) continue;
    const sameFile = rows.filter((item) => item.where === row.where);
    const resolved = sameFile.some((item) => ["fixed", "waived"].includes(item.event) && new RegExp(`^${id}\\b`).test(item.detail));
    if (!resolved) problems.push(`${row.where}: finding ${id} is neither fixed nor waived; the owner decides which`);
  }
  // A squash merge drops the branch's commits from history; GitHub keeps
  // them under the pull request's own ref, which the opened rows name.
  const pullRequests = (where) => rows.filter((item) => item.event === "opened" && (item.where === where || item.where === main)).map((item) => item.detail.match(/^#(\d+)/)[1]);
  for (const row of rows.filter((item) => item.commit)) {
    if (refExists(root, row.commit) && isAncestor(root, row.commit, head)) continue;
    if (pullRequests(row.where).some((number) => inPullRequest(root, number, row.commit))) continue;
    const hint = pullRequests(row.where).length > 0 ? "" : ' (after a squash merge, an "opened" row naming the pull request lets the check find it)';
    if (!refExists(root, row.commit)) problems.push(`${row.where}:${row.line}: commit ${row.commit} doesn't exist${hint}`);
    else problems.push(`${row.where}:${row.line}: commit ${row.commit} isn't part of this pull request's history${hint}`);
  }
  return problems;
}

/** True when the commit is in pull request #number, fetching its ref from origin once. */
function inPullRequest(root, number, commit) {
  const ref = `refs/remotes/origin/pr/${number}`;
  if (!refExists(root, ref)) {
    try {
      git(root, ["fetch", "--quiet", "--no-tags", "origin", `+refs/pull/${number}/head:${ref}`]);
    } catch {
      return false;
    }
  }
  return refExists(root, commit) && isAncestor(root, commit, ref);
}

/** True when the slice holds the closing tasks of a change merged behind a flag. */
function closesFlaggedChange(change, slice) {
  return change.tasks?.merge?.mode === "flag" && (change.tasks.tasks ?? []).some((task) => task.slice === slice && task.closing);
}

/** Commits in base..head that touch the change folders, oldest first. */
function revList(root, base, head) {
  try {
    return git(root, ["rev-list", "--reverse", `${base}..${head}`, "--", "specs/changes"]).split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * The rows a pull request adds to each record file: those after the
 * base's copy (the record is append-only, which checkRecord enforces).
 */
export function addedRows(root, folder, base, slice = null) {
  const change = loadChange(folder);
  const names = ["record.md", ...(slice ? [recordName(slice)] : (change.tasks?.slices ?? []).map((item) => recordName(item.name)))];
  return names.flatMap((name) => {
    const file = path.join(folder, name);
    if (!existsSync(file)) return [];
    const before = baseText(root, base, change.id, name);
    const skip = before === null ? 0 : readRecord(before).length;
    return readRecord(readFileSync(file, "utf8")).slice(skip).map((row) => ({ ...row, where: `${rel(root, folder)}/${name}` }));
  });
}

/**
 * Checks each person's row the pull request adds (an approval or a waiver)
 * against GitHub: the person must have opened the pull request or approved
 * it there. `people` is { author, approvers } from the pull request.
 */
export function verifyPeople(rows, people, pr) {
  const known = new Set([people.author, ...people.approvers].filter(Boolean).map((login) => login.toLowerCase()));
  const problems = [];
  for (const row of rows.filter((item) => ["approved", "waived"].includes(item.event) && !isAgent(item.who))) {
    const login = row.who.trim().match(/^@([A-Za-z0-9-]+)$/)?.[1];
    const what = row.event === "approved" ? "approval" : "waiver";
    if (!login) problems.push(`${row.where}:${row.line}: the ${what} names ${row.who}, which GitHub can't confirm; name the person as @login`);
    else if (!known.has(login.toLowerCase())) problems.push(`${row.where}:${row.line}: the ${what} names @${login}, who neither opened pull request #${pr} nor approved it on GitHub. @${login} approves the pull request on GitHub (a review with "Approve"), and the gate runs again`);
  }
  return problems;
}

/** A record file as it was on the base branch, open or archived, or null. */
function baseText(root, base, id, name) {
  let files = [];
  try {
    files = git(root, ["ls-tree", "-r", "--name-only", base, "specs/changes"]).split("\n");
  } catch {
    return null;
  }
  const match = files.find((file) => file.endsWith(`/${name}`) && changeIdOf(file) === id);
  if (!match) return null;
  try {
    return git(root, ["show", `${base}:${match}`]);
  } catch {
    return null;
  }
}

function takeOption(args, name) {
  const i = args.indexOf(name);
  if (i === -1) return null;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
}

function takeFlag(args, name) {
  const i = args.indexOf(name);
  if (i === -1) return false;
  args.splice(i, 1);
  return true;
}

function usage() {
  console.error(USAGE);
  return 2;
}

function fail(message) {
  console.error(message);
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
