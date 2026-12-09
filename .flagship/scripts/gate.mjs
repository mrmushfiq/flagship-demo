#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// The Flagship gate: every check a pull request must pass, run in CI.
//
//   node gate.mjs --base <ref> [--head <ref>] [--head-ref <branch>] [--pr <number>] [--out <file>] [--root <dir>]
//       Runs the checks and writes the review packet (Markdown) to --out,
//       to $GITHUB_STEP_SUMMARY when set, and to stdout. With --pr (and gh
//       signed in, as GH_TOKEN in CI), each approval or waiver the pull
//       request adds to the audit record must name someone who opened the
//       pull request or approved it on GitHub.
//   node gate.mjs --post <file> --pr <number>
//       Posts the packet as one pull request comment, or updates the one
//       posted before (needs gh and GH_TOKEN; GITHUB_REPOSITORY names the repo).
//
// Checks, in order: the repo self-check; CODEOWNERS matches the Reviewers
// in specs/project.md; the sensitive-data scan of the added lines; the
// change's spec is approved (and, with an audit record, unchanged since); spec-lint on the change folder; the audit
// record (required in the regulated profile, or when the change has one);
// check-copy when it has copy.md; and the trace (every changed file has an
// owner and a task, every requirement a test). A pull request with no
// change folder is tier 0: the spec, record and copy checks are skipped.
// Exit 0: every check passed. 1: a check failed. 2: usage error.

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectRoot, loadProject, rel } from "./lib/project.mjs";
import { loadChange, changeIdOf } from "./lib/change.mjs";
import { git, refExists, changedFiles } from "./lib/git.mjs";
import { trace, packet as tracePacket, defaultBase, findChangeFolder } from "./trace.mjs";
import { scan, report as scanReport } from "./scan.mjs";
import { checkRecord, recordName, fingerprintProblem, addedRows, verifyPeople } from "./record.mjs";
import { addedLines } from "./lib/git.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MARKER = "<!-- flagship-gate -->";
const USAGE = "usage: gate.mjs --base <ref> [--head <ref>] [--head-ref <branch>] [--pr <number>] [--out <file>] [--root <dir>] | --post <file> --pr <number>";

function main(argv) {
  const args = [...argv];
  const postFile = takeOption(args, "--post");
  if (postFile) {
    const pr = takeOption(args, "--pr");
    if (!pr || args.length > 0) return usage();
    return post(postFile, pr);
  }
  const rootFlag = takeOption(args, "--root");
  const baseFlag = takeOption(args, "--base");
  const head = takeOption(args, "--head") ?? "HEAD";
  const headRef = takeOption(args, "--head-ref");
  const out = takeOption(args, "--out");
  const prNumber = takeOption(args, "--pr");
  if (args.length > 0) return usage();
  if (prNumber !== null && !/^\d+$/.test(prNumber)) return fail(`--pr ${prNumber}: not a pull request number`);
  const root = projectRoot(rootFlag);
  if (!root) return fail("no specs/project.md at --root, or here or above; run /flagship:init first, or pass --root");
  const project = loadProject(root);
  const base = baseFlag ?? defaultBase(root, project);
  if (!base || !refExists(root, base)) return fail(`${base ?? "the base branch"}: no such commit; fetch it first (actions/checkout with fetch-depth: 0)`);
  if (!refExists(root, head)) return fail(`${head}: no such commit`);

  const pr = prNumber ? { number: prNumber, ...prPeople(root, prNumber) } : null;
  const result = gate(root, project, { base, head, headRef, pr });
  const text = render(result);
  if (out) writeFileSync(out, text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  console.log(text);
  return result.checks.some((check) => check.status === "fail") ? 1 : 0;
}

/** Runs every check. Returns { checks, trace }. */
export function gate(root, project, { base, head, headRef, pr = null }) {
  const checks = [];
  const add = (name, status, detail, fix = null, notes = []) => checks.push({ name, status, detail, fix, notes });
  const script = (name, args) => {
    const run = spawnSync(process.execPath, [path.join(HERE, name), ...args], { cwd: root, encoding: "utf8" });
    return { code: run.status, output: (run.stdout + run.stderr).trim() };
  };

  const self = script("spec-lint.mjs", ["--self-check", "--root", root]);
  add("Repo self-check", self.code === 0 ? "pass" : "fail", self.output, "Fix `specs/project.md`, `specs/constitution.md` or `specs/state.md` as listed; an unowned file needs an Owners row.");

  const owners = script("codeowners.mjs", ["--check", "--root", root]);
  add("CODEOWNERS in step", owners.code === 0 ? "pass" : "fail", owners.output, "Change reviewers only in `specs/project.md`, then run `node .flagship/scripts/codeowners.mjs --write` and commit `.github/CODEOWNERS` in the same pull request.");

  const scanned = scan(root, addedLines(root, base, head));
  add(
    "Sensitive data",
    scanned.failures.length === 0 ? "pass" : "fail",
    scanReport({ ...scanned, notes: [] }),
    "Each finding above says what to do instead and who approves an exception. A real key stays in the branch history: rotate it.",
    scanned.notes.map((item) => `${item.file}:${item.line}: ${{ log: "a log line names a patient field", patient: `possible patient data (${item.rule})`, exposure: `${item.rule}${item.type ? ` (${item.type})` : ""}`, tracker: "a third-party script on a page (PB-04 for public apps)" }[item.kind]}: \`${item.sample.replace(/`/g, "'")}\``),
  );

  // The pull request that sets Flagship up has nothing to trace against yet.
  if (!fileAt(root, base, "specs/project.md")) {
    add("Spec approved", "skip", `${base} has no specs/project.md: this pull request sets Flagship up. The spec, audit record, copy and trace checks start with the next pull request.`);
    add("Trace", "skip", "Setup pull request.");
    return { checks, trace: null };
  }

  // A promotion (dev into main) or a back-merge (main into dev) comes from
  // a protected branch: each change in it passed the gate on its way there.
  if (headRef && project.branches.protected.includes(headRef)) {
    add("Spec approved", "skip", `Promotion pull request from ${headRef}: each change in it passed the gate on its way into ${headRef}.`);
    add("Trace", "skip", "Promotion pull request.");
    return { checks, trace: null };
  }

  const { folder, slice, many } = locateChange(root, base, head, headRef);
  const change = folder ? loadChange(folder) : null;
  if (many) {
    add("Spec approved", "fail", `This pull request changes ${many.length} change folders: ${many.join(", ")}.`, "One pull request carries one change. Move the other change's files to its own branch and pull request.");
    add("Trace", "skip", "More than one change folder.");
    return { checks, trace: null };
  }
  if (!change) {
    add("Spec approved", "skip", "No change folder in this pull request: tier 0.");
  } else {
    const status = change.proposal?.status ?? "";
    const approved = /^(Approved|Merged)\b/i.test(status);
    // With a record, the approval row carries the spec's fingerprint: an
    // edit after approval fails here even if Status still says Approved.
    const changed = approved ? fingerprintProblem(root, folder) : null;
    add(
      "Spec approved",
      approved && !changed ? "pass" : "fail",
      [`${rel(root, folder)}/proposal.md: Status: ${status || "(none)"}`, changed].filter(Boolean).join("\n"),
      "The owner reads the spec and approves it (`/flagship:propose` or `/flagship:apply` asks), which sets `**Status:** Approved <date> by owner` and records the approval with the spec's fingerprint. Any edit to the spec after approval needs a new approval.",
    );
    const lint = script("spec-lint.mjs", [folder, "--root", root]);
    add("Spec lint", lint.code === 0 ? "pass" : "fail", lint.output, "Fix each finding in the change folder; the owner approves the spec again if its meaning changed.");
    const hasRecord = existsSync(path.join(folder, "record.md")) || (slice && existsSync(path.join(folder, recordName(slice))));
    if (project.profile === "regulated" || hasRecord) {
      const problems = checkRecord(root, folder, { base, head, slice, fingerprint: false });
      // Who: the names in the record are text; GitHub's view of the pull
      // request is not. Without --pr, the names aren't checked.
      const notes = [];
      if (pr?.error) problems.push(`couldn't ask GitHub who opened and approved #${pr.number}: ${pr.error}. The workflow passes GH_TOKEN to this step`);
      else if (pr) problems.push(...verifyPeople(addedRows(root, folder, base, slice), pr, pr.number));
      else notes.push("The people named in the record weren't checked against GitHub (no --pr).");
      add(
        "Audit record",
        problems.length === 0 ? "pass" : "fail",
        problems.join("\n") || ["Append-only, approved by a person, built, and every finding fixed or waived.", ...notes].join(" "),
        "The skills write the record as the change goes: `/flagship:propose` records the approval, `/flagship:apply` the build, checks and findings. A finding needs a fixed row, or a waived row by a person with a reason. Never edit or delete a row; add one that corrects it.",
      );
    } else {
      add("Audit record", "skip", "Not required outside the regulated profile, and this change has none.");
    }
    const copy = path.join(folder, "copy.md");
    if (existsSync(copy)) {
      const result = script("check-copy.mjs", [copy, "--root", root]);
      add("Approved copy", result.code === 0 ? "pass" : "fail", result.output, "Use the approved words from `copy.md` exactly, or change `copy.md` and get the owner's yes for the new words.");
    } else {
      add("Approved copy", "skip", "No copy.md.");
    }
  }

  const traced = trace(root, project, { base, head, folder, slice });
  if (traced.usage) {
    add("Trace", "fail", traced.usage);
    return { checks, trace: null };
  }
  add(
    "Trace",
    traced.findings.length === 0 ? "pass" : "fail",
    traced.findings.join("\n") || "Every changed file has an owner and a task; every requirement has a test.",
    "A file no task lists: take it out, or add it to a task in `tasks.md` and get the owner's yes (the spec goes back to Draft until then). A requirement with no test: add the test the test plan names. A file with no owner: add an Owners row in `specs/project.md` that covers it. A file matching two equally specific Owners rows: make one row more specific. Either is a rule change, approved by whoever reviews `specs/project.md`.",
  );
  return { checks, trace: traced };
}

/** The change folder and slice: from the diff, else from the branch name. */
function fileAt(root, ref, file) {
  try {
    git(root, ["cat-file", "-e", `${ref}:${file}`]);
    return true;
  } catch {
    return false;
  }
}

function locateChange(root, base, head, headRef) {
  const ids = [...new Set(changedFiles(root, base, head).map((file) => changeIdOf(file.path)).filter(Boolean))];
  const fromBranch = headRef?.match(/^flagship\/([a-z0-9][a-z0-9-]*)(?:\.([a-z0-9-]+))?$/);
  if (ids.length > 1) return { folder: null, slice: null, many: ids };
  const id = ids.length === 1 ? ids[0] : fromBranch?.[1] ?? null;
  const slice = fromBranch && fromBranch[1] === id ? fromBranch[2] ?? null : null;
  if (!id) return { folder: null, slice: null };
  return { folder: findChangeFolder(root, id), slice };
}

export function render({ checks, trace: traced }) {
  const icon = { pass: "✅ pass", fail: "❌ fail", skip: "– skipped" };
  const failed = checks.filter((check) => check.status === "fail");
  const out = [MARKER, "## Flagship gate", ""];
  out.push(failed.length === 0 ? "Every check passed." : `${failed.length} check${failed.length === 1 ? "" : "s"} failed. Each says how to fix it below.`, "");
  out.push("| Check | Result |", "|---|---|", ...checks.map((check) => `| ${check.name} | ${icon[check.status]} |`), "");
  const notes = checks.flatMap((check) => check.notes ?? []);
  if (notes.length > 0) out.push("**For the reviewer to judge** (not failures):", "", ...notes.map((note) => `- ${note}`), "");
  for (const check of failed) {
    out.push(`<details open><summary><b>${check.name}</b>: what failed and how to fix it</summary>`, "", "```text", check.detail || "(no output)", "```", "");
    if (check.fix) out.push(`**How to fix:** ${check.fix}`, "");
    out.push("</details>", "");
  }
  if (traced) out.push(tracePacket(traced));
  return out.join("\n").trimEnd() + "\n";
}

/** Who opened the pull request and who approved it: { author, approvers } or { error }. */
function prPeople(root, number) {
  try {
    const data = JSON.parse(execFileSync("gh", ["pr", "view", number, "--json", "author,reviews"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
    return {
      author: data.author?.login ?? null,
      approvers: (data.reviews ?? []).filter((review) => review.state === "APPROVED").map((review) => review.author?.login).filter(Boolean),
    };
  } catch (error) {
    return { error: String(error.stderr || error.message).trim().split("\n")[0] || "gh failed" };
  }
}

/** Creates or updates the one gate comment on the pull request. */
function post(file, pr) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) return fail("GITHUB_REPOSITORY is not set");
  if (!/^\d+$/.test(pr)) return fail(`--pr ${pr}: not a pull request number`);
  const body = readFileSync(file, "utf8");
  const gh = (args) => execFileSync("gh", args, { encoding: "utf8", input: JSON.stringify({ body }), stdio: ["pipe", "pipe", "pipe"] });
  let mine;
  try {
    const comments = JSON.parse(gh(["api", "--paginate", "--slurp", `repos/${repo}/issues/${pr}/comments`]) || "[]").flat();
    mine = comments.find((comment) => typeof comment.body === "string" && comment.body.startsWith(MARKER));
    if (mine) gh(["api", "--method", "PATCH", `repos/${repo}/issues/comments/${mine.id}`, "--input", "-"]);
    else gh(["api", "--method", "POST", `repos/${repo}/issues/${pr}/comments`, "--input", "-"]);
  } catch (error) {
    const reason = String(error.stderr || error.message).trim().split("\n")[0];
    return fail(`couldn't post the gate comment on #${pr}: ${reason}. The workflow needs "pull-requests: write" and GH_TOKEN; the gate's result itself is in the job summary.`);
  }
  console.log(`${mine ? "Updated" : "Posted"} the gate comment on #${pr}.`);
  return 0;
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

function fail(message) {
  console.error(message);
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
