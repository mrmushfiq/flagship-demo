#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// The review packet: a pull request's diff set against its approved spec.
//
//   node trace.mjs [<change-folder>] [--base <ref>] [--head <ref>] [--slice <name>] [--json] [--root <dir>]
//
// Without a folder, finds the change folder the diff touches (open or
// archived in this pull request); a diff with none is a tier-0 change.
// --base defaults to origin/<base branch> from specs/project.md.
//
// Prints Markdown, or JSON with --json:
// - findings: changed files no task covers (scope creep), unowned files,
//   requirements with no test, tests the plan names that don't exist, and
//   a tier-0 diff that touches a high-impact path;
// - the changed files, riskiest first (high-impact, then data, infra,
//   server ...), with owner, task and lines;
// - each requirement and scenario with its test, and whether the test
//   changed in this pull request (changed, unchanged, missing, or manual
//   for a test-plan row whose Kind is "manual").
// Exit 0: no findings. 1: findings. 2: usage error.

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectRoot, loadProject, resolveOwner, impactAreas, rel } from "./lib/project.mjs";
import { loadChange, changeIdOf } from "./lib/change.mjs";
import { compile } from "./lib/glob.mjs";
import { changedFiles, refExists } from "./lib/git.mjs";

const USAGE = "usage: trace.mjs [<change-folder>] [--base <ref>] [--head <ref>] [--slice <name>] [--json] [--root <dir>]";
const KIND_RANK = ["data", "infra", "server", "shared", "client", "tests", "docs", "specs"];
const TEST_FILE = /(\.|_)(test|spec)\.[a-z]+$|(^|\/)(__tests__|e2e|tests?)\//i;

function main(argv) {
  const args = [...argv];
  const rootFlag = takeOption(args, "--root");
  const baseFlag = takeOption(args, "--base");
  const head = takeOption(args, "--head") ?? "HEAD";
  const sliceFlag = takeOption(args, "--slice");
  const json = takeFlag(args, "--json");
  if (args.length > 1 || args.some((arg) => arg.startsWith("--"))) return usage();
  const root = projectRoot(rootFlag, args[0] ?? process.cwd());
  if (!root) return fail("no specs/project.md at --root, or here or above; run /flagship:init first, or pass --root");
  const project = loadProject(root);
  const base = baseFlag ?? defaultBase(root, project);
  if (!base) return fail(`no base to compare with: pass --base (origin/${project.branches.base} was not found)`);
  if (!refExists(root, base)) return fail(`${base}: no such commit`);
  if (!refExists(root, head)) return fail(`${head}: no such commit`);

  let folder = args[0] ? path.resolve(args[0]) : null;
  if (folder && !existsSync(path.join(folder, "proposal.md"))) return fail(`${args[0]}: no proposal.md; is this a change folder?`);
  const result = trace(root, project, { base, head, folder, slice: sliceFlag });
  if (result.usage) return fail(result.usage);
  console.log(json ? JSON.stringify(result, null, 2) : packet(result));
  return result.findings.length > 0 ? 1 : 0;
}

export function defaultBase(root, project) {
  const branch = project.branches.base;
  for (const ref of [`origin/${branch}`, branch]) if (refExists(root, ref)) return ref;
  return null;
}

export function trace(root, project, { base, head, folder, slice: sliceName = null }) {
  const files = changedFiles(root, base, head);
  const findings = [];
  const notes = [];

  if (!folder) {
    const ids = [...new Set(files.map((file) => changeIdOf(file.path)).filter(Boolean))];
    if (ids.length > 1) return { usage: `the diff touches more than one change folder (${ids.join(", ")}); pass the folder` };
    if (ids.length === 1) folder = findChangeFolder(root, ids[0]);
    if (ids.length === 1 && !folder) return { usage: `the diff touches change ${ids[0]}, but its folder is not in the checkout` };
  }
  const change = folder ? loadChange(folder) : null;
  const slices = change?.tasks?.slices ?? [];
  const slice = sliceName ? slices.find((item) => item.name === sliceName) : null;
  if (sliceName && !slice) return { usage: `no slice "${sliceName}" in ${rel(root, folder)}/tasks.md` };

  const capabilities = new Set((change?.specs ?? []).map((spec) => path.basename(path.dirname(spec.file))));
  // Design docs the approved design.md names are written with the spec.
  const docs = new Set((change?.design?.architecture?.rows ?? []).map((row) => row.doc));
  const exempt = (file) =>
    (change && changeIdOf(file) === change.id) ||
    docs.has(file) ||
    file === "specs/state.md" ||
    [...capabilities].some((capability) => file === `specs/${capability}/spec.md`);
  const allTasks = change?.tasks?.tasks ?? [];
  const tasks = slice ? allTasks.filter((task) => task.slice === slice.name) : allTasks;
  const otherTasks = slice ? allTasks.filter((task) => task.slice !== slice.name) : [];
  const covers = (task, file) => task.files.some((pattern) => pattern === file || compile(pattern).test(file));

  // Riskiest first, with owner and task.
  const rows = files.map((file) => {
    const owner = resolveOwner(file.path, project.owners);
    const areas = impactAreas(file.path, project.highImpact);
    const covering = tasks.filter((task) => covers(task, file.path)).map((task) => task.id);
    // A test the approved test plan names is planned work too.
    if (covering.length === 0 && !slice && (change?.design?.testPlan ?? []).some((row) => row.file === file.path)) covering.push("test plan");
    return {
      path: file.path,
      status: file.status,
      from: file.from,
      added: file.added,
      deleted: file.deleted,
      owner: owner && !owner.collision ? owner.owner : null,
      kind: owner && !owner.collision ? owner.kind : null,
      collision: owner?.collision ? owner.collision.map((row) => row.pattern) : null,
      areas,
      tasks: covering,
      exempt: exempt(file.path),
    };
  });
  rows.sort(
    (a, b) =>
      (b.areas.length > 0) - (a.areas.length > 0) ||
      rank(a.kind) - rank(b.kind) ||
      b.added + b.deleted - (a.added + a.deleted) ||
      a.path.localeCompare(b.path),
  );

  for (const row of rows) {
    if (row.status === "D") continue;
    if (row.collision) findings.push(`${row.path}: matches equally specific Owners rows (${row.collision.join(", ")})`);
    else if (!row.owner) findings.push(`${row.path}: no owner in specs/project.md`);
  }

  if (!change) {
    for (const row of rows.filter((row) => row.areas.length > 0)) {
      findings.push(`${row.path}: high-impact (${row.areas.join(", ")}), but the pull request has no change folder; a tier-0 change can't touch a high-impact path`);
    }
    return { base, head, change: null, tier: 0, slice: null, files: rows, requirements: [], tasks: [], findings, notes };
  }

  for (const row of rows) {
    if (row.exempt || row.tasks.length > 0) continue;
    const elsewhere = otherTasks.filter((task) => covers(task, row.path)).map((task) => `${task.id} (slice ${task.slice})`);
    if (elsewhere.length > 0) findings.push(`${row.path}: belongs to ${elsewhere.join(", ")}, not to slice ${slice.name}`);
    else findings.push(`${row.path}: no task in tasks.md lists it (scope creep); add it to a task and get the owner's yes, or take it out`);
  }

  // A doc change the owner approved must reach the pull request. A slice's
  // pull request is exempt: the docs came with the spec commit.
  if (!slice) {
    const touched = new Set(files.map((file) => file.path));
    for (const doc of docs) {
      if (!touched.has(doc)) findings.push(`${doc}: design.md's Architecture section says this change updates it, but the pull request doesn't change it; commit the approved doc change with the spec`);
    }
  }

  // Requirements and their tests.
  const requirements = [];
  const changed = new Set(files.filter((file) => file.status !== "D").map((file) => file.path));
  const cited = new Set(tasks.flatMap((task) => task.refs));
  const plan = change.design?.testPlan ?? null;
  for (const spec of change.specs) {
    for (const req of spec.requirements) {
      if (slice && !cited.has(req.number)) continue;
      const planned = plan
        ? plan.filter((row) => row.requirement === req.number)
        : allTasks
            .filter((task) => task.refs.includes(req.number))
            .flatMap((task) => task.files.filter((file) => TEST_FILE.test(file)))
            .map((file) => ({ file, scenario: "", name: "" }));
      // A row whose Kind is "manual" is a check a person runs; its Test
      // cell names where (such as "browser"), not a file.
      const tests = planned
        .filter((row) => row.file)
        .map((row) => ({
          file: row.file,
          scenario: row.scenario,
          name: row.name,
          state: isManual(row)
            ? "manual"
            : changed.has(row.file) ? "changed" : existsSync(path.join(root, row.file)) ? "unchanged" : "missing",
        }));
      requirements.push({ number: req.number, name: req.name, scenarios: req.scenarios.map((scenario) => scenario.name), tests });
      if (tests.length === 0) findings.push(`R${req.number} (${req.name}): no test ${plan ? "in the test plan" : "in tasks.md"}`);
      for (const test of tests.filter((item) => item.state === "missing")) {
        if (slice && !tasks.some((task) => covers(task, test.file))) continue;
        findings.push(`R${req.number}: the test plan names ${test.file}, which is not in the pull request or the repo`);
      }
      // Manual checks have no file to change, so only file tests decide this note.
      const fileTests = tests.filter((test) => test.state !== "manual");
      if (fileTests.length > 0 && fileTests.every((test) => test.state === "unchanged")) {
        notes.push(`R${req.number}: its tests exist but none changed in this pull request`);
      }
    }
  }

  const taskRows = tasks.map((task) => ({
    id: task.id,
    role: task.role,
    done: task.done,
    closing: task.closing,
    files: task.files.map((file) => ({ file, changed: files.some((row) => covers({ files: [file] }, row.path)) })),
  }));
  for (const task of taskRows) {
    if (task.closing || task.files.length === 0) continue;
    if (!task.files.some((file) => file.changed)) notes.push(`${task.id}: none of its files changed`);
  }

  return {
    base,
    head,
    change: { id: change.id, folder: rel(root, folder), title: change.title, tier: change.proposal?.tier ?? null, status: change.proposal?.status ?? null },
    tier: change.proposal?.tier ?? null,
    slice: slice?.name ?? null,
    files: rows,
    requirements,
    tasks: taskRows,
    findings,
    notes,
  };
}

/** The folder for a change id in the checkout: open, or archived. */
export function findChangeFolder(root, id) {
  const open = path.join(root, "specs", "changes", id);
  if (existsSync(path.join(open, "proposal.md"))) return open;
  const archive = path.join(root, "specs", "changes", "archive");
  if (!existsSync(archive)) return null;
  const matches = readdirSync(archive)
    .filter((name) => statSync(path.join(archive, name)).isDirectory())
    .filter((name) => name.replace(/^\d{4}-\d{2}-\d{2}-/, "") === id).sort();
  return matches.length > 0 ? path.join(archive, matches.at(-1)) : null;
}

/** A test-plan row whose Kind cell is "manual" (any case). */
function isManual(row) {
  return (row.kind ?? "").trim().toLowerCase() === "manual";
}

function rank(kind) {
  const i = KIND_RANK.indexOf(kind);
  return i === -1 ? KIND_RANK.length : i;
}

/** The packet as Markdown, for a pull request comment. */
export function packet(result) {
  const out = [];
  const title = result.change
    ? `${result.change.title ? `${result.change.title} ` : ""}(\`${result.change.id}\`), tier ${result.tier ?? "?"}${result.slice ? `, slice \`${result.slice}\`` : ""}`
    : "no change folder (tier 0)";
  const added = result.files.reduce((sum, file) => sum + file.added, 0);
  const deleted = result.files.reduce((sum, file) => sum + file.deleted, 0);
  out.push(`### Review packet: ${title}`, "");
  out.push(
    [
      result.change ? `Spec: \`${result.change.folder}/\`` : null,
      result.change?.status ? `Status: ${result.change.status}` : null,
      `${result.files.length} file${result.files.length === 1 ? "" : "s"} changed (+${added} −${deleted}) against \`${result.base}\``,
    ]
      .filter(Boolean)
      .join(" · "),
    "",
  );
  out.push("#### Findings", "");
  out.push(...(result.findings.length > 0 ? result.findings.map((finding) => `- ${finding}`) : ["None."]), "");

  out.push("#### Files, riskiest first", "");
  if (result.files.length === 0) out.push("No files changed.", "");
  else {
    out.push("| File | Owner | Why it ranks here | Lines | Task |", "|---|---|---|---|---|");
    for (const file of result.files) {
      const why = file.areas.length > 0 ? `High-impact: ${file.areas.join(", ")}` : file.kind ?? "unowned";
      const task = !result.change ? "tier 0" : file.tasks.join(", ") || (file.exempt ? "spec" : "**none**");
      const name = file.status === "D" ? `~~\`${file.path}\`~~ (deleted)` : file.from ? `\`${file.path}\` (from \`${file.from}\`)` : `\`${file.path}\``;
      out.push(`| ${name} | ${file.owner ?? "**none**"} | ${why} | +${file.added} −${file.deleted} | ${task} |`);
    }
    out.push("");
  }

  if (result.change) {
    out.push("#### Requirements and tests", "");
    if (result.requirements.length === 0) out.push("No requirements.", "");
    else {
      out.push("| Requirement | Scenario | Test | In this pull request |", "|---|---|---|---|");
      for (const req of result.requirements) {
        if (req.tests.length === 0) out.push(`| R${req.number}. ${req.name} | ${req.scenarios.join("; ")} | **none** | |`);
        for (const test of req.tests) {
          out.push(`| R${req.number}. ${req.name} | ${test.scenario || req.scenarios.join("; ")} | \`${test.file}\`${test.name ? `: ${test.name}` : ""} | ${test.state} |`);
        }
      }
      out.push("");
    }
  }
  if (result.notes.length > 0) {
    out.push("#### Notes", "", ...result.notes.map((note) => `- ${note}`), "");
  }
  return out.join("\n").trimEnd() + "\n";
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
