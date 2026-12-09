#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// The mechanical half of the analyze checklist (specs/README.md).
//
//   node spec-lint.mjs <change-folder> [--draft] [--root <dir>]
//   node spec-lint.mjs --self-check [--root <dir>]
//
// --draft allows up to three [NEEDS CLARIFICATION] markers (before the
// owner answers them). Exit 0: no findings. 1: findings. 2: usage error.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { projectRoot, loadProject, loadConstitution, loadState, resolveOwner, impactAreas, listFiles, rel, ROLES, regulatedProblems, deploymentOf, checklistItems, CHECKLISTS, architectureProblems, docStatus } from "./lib/project.mjs";
import { loadChange, sliceDependencies } from "./lib/change.mjs";
import { modelTableProblems, approvedModelProblems } from "./lib/models.mjs";
import { settingsDrift } from "./lib/settings.mjs";

const USAGE = "usage: spec-lint.mjs <change-folder> [--draft] [--root <dir>] | --self-check [--root <dir>]";

function main(argv) {
  const args = [...argv];
  const rootFlag = takeOption(args, "--root");
  const draft = takeFlag(args, "--draft");
  const selfCheck = takeFlag(args, "--self-check");
  if (selfCheck) {
    if (args.length > 0) return usage();
    const root = projectRoot(rootFlag);
    if (!root) return fail("no specs/project.md at --root, or here or above; run /flagship:init first, or pass --root");
    const code = report(checkRepo(root), "Self-check passed: project.md, constitution.md and state.md parse, and every file has one owner.");
    // A note, not a failure: the guard reads specs/project.md live, so a
    // stale deny rule only blocks more than it should, and a missing one is
    // still caught by the guard.
    const drift = settingsDrift(root, loadProject(root));
    const off = drift ? drift.missing.length + drift.stale.length : 0;
    if (off > 0) console.log(`note: .claude/settings.json has ${off} deny rule${off === 1 ? "" : "s"} out of step with specs/project.md (protected branches, owner-only commands). Run: node .flagship/scripts/settings.mjs --write`);
    return code;
  }
  if (args.length !== 1) return usage();
  const folder = path.resolve(args[0]);
  if (!existsSync(path.join(folder, "proposal.md"))) return fail(`${args[0]}: no proposal.md; is this a change folder?`);
  const root = projectRoot(rootFlag, folder);
  if (!root) return fail("no specs/project.md at --root or above the change folder");
  return report(checkChange(root, folder, { draft }), `${rel(root, folder)}: passes the mechanical analyze checks.`);
}

function checkChange(root, folder, { draft = false } = {}) {
  const findings = [];
  const at = (file, line, message) => findings.push(`${rel(root, file)}${line ? `:${line}` : ""}: ${message}`);
  const project = loadProject(root);
  const constitution = loadConstitution(root);
  findings.push(...project.problems);
  const change = loadChange(folder);
  const proposalFile = path.join(folder, "proposal.md");
  const { proposal } = change;

  // Tier
  if (proposal.tier === null || Number.isNaN(proposal.tier)) {
    at(proposalFile, null, 'no "**Tier:**" line in Impact (tier 1, 2 or 3, with the reason)');
  } else if (proposal.tier === 0) {
    at(proposalFile, proposal.tierLine, "tier 0 changes have no change folder; open a pull request instead");
  }

  // Clarifications
  const markers = [];
  for (const file of change.markdownFiles) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (line.includes("[NEEDS CLARIFICATION")) markers.push({ file, line: i + 1 });
      });
  }
  const allowed = draft ? 3 : 0;
  if (markers.length > allowed) {
    for (const marker of markers) at(marker.file, marker.line, "[NEEDS CLARIFICATION] left");
    at(folder, null, `${markers.length} [NEEDS CLARIFICATION] markers; at most ${allowed} ${draft ? "in a draft" : "before approval"}`);
  }

  // Requirements and scenarios
  const requirements = new Map();
  if (change.specs.length === 0 && proposal.tier !== 0) at(folder, null, "no spec delta (specs/<capability>/spec.md)");
  for (const spec of change.specs) {
    const names = new Set();
    for (const req of spec.requirements) {
      if (requirements.has(req.number)) at(spec.file, req.line, `R${req.number} is used twice`);
      requirements.set(req.number, req);
      if (names.has(req.name)) at(spec.file, req.line, `requirement name "${req.name}" is used twice in this capability`);
      names.add(req.name);
      if (req.scenarios.length === 0) at(spec.file, req.line, `R${req.number} has no "#### Scenario:"`);
      for (const scenario of req.scenarios) {
        const missing = ["given", "when", "then"].filter((part) => !scenario[part]).map((part) => part.toUpperCase());
        if (missing.length > 0) at(spec.file, scenario.line, `scenario "${scenario.name}" has no ${missing.join(", ")}`);
      }
    }
  }

  // Tasks
  const tasksFile = path.join(folder, "tasks.md");
  if (!change.tasks) {
    at(folder, null, "no tasks.md");
  } else {
    checkTasks(change, requirements, project, proposal, tasksFile, at);
    if (change.tasks.slices.length > 0) checkSlices(change, tasksFile, path.join(folder, "design.md"), at);
  }

  // Architecture: considered, and only real design docs listed.
  if (change.design && project.architecture.present) checkArchitecture(root, change, project, path.join(folder, "design.md"), at, { draft });

  // Threat model
  if (change.tasks) checkThreatModel(root, change, project, proposal, path.join(folder, "design.md"), at);

  // Design
  const designFile = path.join(folder, "design.md");
  if (!change.design) {
    if (proposal.tier >= 2) at(folder, null, `no design.md (required for tier ${proposal.tier})`);
  } else {
    checkDesign(change, constitution, root, designFile, at, findings);
  }

  // Copy
  if (proposal.copy) {
    const copyFile = path.join(folder, "copy.md");
    if (!change.copy) {
      at(proposalFile, proposal.copyLine, "Copy: yes, but there is no copy.md");
    } else {
      for (const row of change.copy.sources) {
        if (row.claim && !row.source) at(copyFile, row.line, `claim "${row.claim}" has no source`);
      }
    }
  }
  return findings;
}

function checkTasks(change, requirements, project, proposal, tasksFile, at) {
  const { tasks } = change.tasks;
  const exceptions = change.design?.exceptions ?? [];
  const cited = new Set();
  const areasHit = new Map();
  let previous = 0;
  for (const task of tasks) {
    if (task.number <= previous) at(tasksFile, task.line, `${task.id} is out of order (after T${String(previous).padStart(3, "0")})`);
    previous = Math.max(previous, task.number);
    if (!task.role) at(tasksFile, task.line, `${task.id} names no owner role ("[frontend-engineer]")`);
    else if (!ROLES.includes(task.role)) at(tasksFile, task.line, `${task.id}: unknown role "${task.role}"`);
    task.refs.forEach((ref) => cited.add(ref));
    for (const ref of task.refs) {
      if (!requirements.has(ref)) at(tasksFile, task.line, `${task.id} cites R${ref}, which no spec defines`);
    }

    for (const file of task.files) {
      for (const area of impactAreas(file, project.highImpact)) {
        if (!areasHit.has(area)) areasHit.set(area, { task, file });
      }
    }
    if (task.closing) continue;

    if (task.refs.length === 0) at(tasksFile, task.line, `${task.id} cites no requirement (R1, ...) and is not a closing task`);
    if (task.files.length === 0) at(tasksFile, task.line, `${task.id} has no "Files:" line`);
    const owners = new Map();
    for (const file of task.files) {
      const result = resolveOwner(file, project.owners);
      const line = task.filesLine ?? task.line;
      if (!result) {
        at(tasksFile, line, `${task.id}: ${file} has no owner in specs/project.md`);
        continue;
      }
      if (result.collision) {
        at(tasksFile, line, `${task.id}: ${file} matches equally specific Owners rows (${result.collision.map((row) => row.pattern).join(", ")})`);
        continue;
      }
      const excepted = exceptions.some((exception) => exception.file === file && exception.role === task.role);
      const owner = excepted ? task.role : result.owner;
      if (!owners.has(owner)) owners.set(owner, []);
      owners.get(owner).push(file);
    }
    if (owners.size > 1) {
      const list = [...owners].map(([owner, files]) => `${owner}: ${files.join(", ")}`).join("; ");
      at(tasksFile, task.line, `${task.id} spans more than one owner (${list}); split it`);
    } else if (owners.size === 1 && task.role) {
      const [owner, files] = [...owners][0];
      if (owner !== task.role) {
        at(tasksFile, task.line, `${task.id} is for ${task.role}, but ${files.join(", ")} belongs to ${owner}`);
      }
    }
  }
  for (const number of requirements.keys()) {
    if (!cited.has(number)) at(tasksFile, null, `R${number} has no task`);
  }
  if (proposal.tier !== 3) {
    for (const [area, { task, file }] of areasHit) {
      at(tasksFile, task.line, `${task.id} touches ${file}, in the high-impact area "${area}", but the proposal is tier ${proposal.tier}; make it tier 3`);
    }
  }
}

/**
 * A change split for a team: every task in one slice, one owner per slice,
 * no file in two slices, dependencies that exist and don't loop, and a
 * contract to build against when slices wait on each other.
 */
function checkSlices(change, tasksFile, designFile, at) {
  const { tasks, slices, merge } = change.tasks;
  const names = new Set();
  for (const slice of slices) {
    if (names.has(slice.name)) at(tasksFile, slice.line, `slice "${slice.name}" is named twice`);
    names.add(slice.name);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slice.name)) at(tasksFile, slice.line, `slice "${slice.name}": use lowercase letters, digits and dashes (it becomes the branch flagship/${change.id}.${slice.name})`);
    if (!slice.owner) at(tasksFile, slice.line, `slice "${slice.name}" has no "Owner:" line`);
    else if (!ROLES.includes(slice.owner)) at(tasksFile, slice.line, `slice "${slice.name}": unknown owner "${slice.owner}"`);
    if (slice.assignee && !/^@[A-Za-z0-9-]+$/.test(slice.assignee)) at(tasksFile, slice.line, `slice "${slice.name}": assignee "${slice.assignee}" is not a GitHub @handle`);
    if (slice.dependsLine === null) at(tasksFile, slice.line, `slice "${slice.name}" has no "Depends on:" line (write "none" for the first slice)`);
    if (!tasks.some((task) => task.slice === slice.name)) at(tasksFile, slice.line, `slice "${slice.name}" has no tasks`);
  }
  for (const task of tasks) {
    if (!task.slice) {
      at(tasksFile, task.line, `${task.id} is outside every slice; in a sliced change each task belongs to one "## Slice:"`);
      continue;
    }
    const slice = slices.find((item) => item.name === task.slice);
    if (slice?.owner && task.role && task.role !== slice.owner) {
      at(tasksFile, task.line, `${task.id} is for ${task.role}, but slice "${slice.name}" is owned by ${slice.owner}; one owner per slice`);
    }
  }
  const fileSlices = new Map();
  for (const task of tasks.filter((item) => item.slice && !item.closing)) {
    for (const file of task.files) {
      if (!fileSlices.has(file)) fileSlices.set(file, new Set());
      fileSlices.get(file).add(task.slice);
    }
  }
  for (const [file, owners] of fileSlices) {
    if (owners.size > 1) at(tasksFile, null, `${file} is in more than one slice (${[...owners].join(", ")}); two pull requests would change it`);
  }
  let waits = false;
  for (const slice of slices) {
    for (const dependency of slice.dependsOn) {
      waits = true;
      if (dependency === slice.name) at(tasksFile, slice.dependsLine, `slice "${slice.name}" depends on itself`);
      else if (!names.has(dependency)) at(tasksFile, slice.dependsLine, `slice "${slice.name}" depends on "${dependency}", which is not a slice`);
    }
    if (sliceDependencies(slices, slice.name) === null) at(tasksFile, slice.dependsLine, `slice "${slice.name}" is in a dependency loop`);
  }
  // The first slice carries the spec onto the branch; every other slice
  // builds on it, so it must come first.
  const [first, ...rest] = slices;
  if (first && first.dependsOn.length > 0) at(tasksFile, first.line, `the first slice ("${first.name}") must depend on nothing: it lands first and carries the spec`);
  for (const slice of rest) {
    const all = sliceDependencies(slices, slice.name);
    if (all && first && !all.has(first.name)) at(tasksFile, slice.dependsLine ?? slice.line, `slice "${slice.name}" must depend on "${first.name}", directly or through another slice: the first slice lands first`);
  }
  const closers = new Set(tasks.filter((task) => task.closing && task.slice).map((task) => task.slice));
  if (closers.size > 1) at(tasksFile, null, `closing tasks are in more than one slice (${[...closers].join(", ")}); put them in the last one`);
  for (const name of closers) {
    const all = sliceDependencies(slices, name) ?? new Set();
    const missing = slices.filter((slice) => slice.name !== name && !all.has(slice.name)).map((slice) => slice.name);
    if (missing.length > 0) at(tasksFile, null, `slice "${name}" closes the change (archive), so it must depend on every other slice; it doesn't wait for ${missing.join(", ")}`);
  }
  if (!merge) at(tasksFile, null, 'no "Merge:" line: "Merge: integration" (slices merge into flagship/<id>, then one pull request to the base) or "Merge: flag `<name>`" (each slice merges into the base behind a feature flag)');
  else if (!merge.mode) at(tasksFile, merge.line, `"Merge: ${merge.text}": use integration or flag`);
  else if (merge.mode === "flag" && !merge.flag) at(tasksFile, merge.line, 'a flag merge names the flag: Merge: flag `<name>`');
  if (waits && (!change.design || !change.design.contracts || change.design.contracts.empty)) {
    at(designFile, change.design?.contracts?.line ?? null, 'slices depend on each other, so design.md needs a "## Contracts" section: the endpoints, request and response shapes, errors and shared types they build against');
  }
}

/**
 * A tier-3 change that touches a security area (patient data, auth,
 * infrastructure by default) in a path with a deployment type needs a
 * threat model that marks every item of that type's checklists.
 */
function checkThreatModel(root, change, project, proposal, designFile, at) {
  if (proposal.tier !== 3 || project.deployment.length === 0) return;
  const types = new Set();
  for (const task of change.tasks.tasks) {
    for (const file of task.files) {
      const areas = impactAreas(file, project.highImpact);
      if (!areas.some((area) => project.securityAreas.includes(area))) continue;
      const type = deploymentOf(file, project.deployment);
      if (type) types.add(type);
    }
  }
  if (types.size === 0) return;
  const lists = [...new Set([...types].flatMap((type) => CHECKLISTS[type]))];
  const model = change.design?.threatModel ?? null;
  if (!model) {
    at(designFile, null, `no "## Threat model": this tier-3 change touches ${[...types].join(" and ")} code in a security area, so the security reviewer marks every item of ${lists.map((name) => `specs/security/${name}.md`).join(", ")}`);
    return;
  }
  const marked = new Map(model.rows.map((row) => [row.id, row]));
  for (const name of lists) {
    const items = checklistItems(root, name);
    if (items === null) {
      at(designFile, model.line, `specs/security/${name}.md is missing; restore it from Flagship's templates (init writes them in the regulated profile, or when deployment types are set)`);
      continue;
    }
    for (const id of items) {
      const row = marked.get(id);
      if (!row) at(designFile, model.line, `threat model doesn't mark ${id} (specs/security/${name}.md): checked, n/a or finding`);
      else if (!row.status) at(designFile, row.line, `threat model row ${id}: status must be checked, n/a or finding`);
      else if (row.status === "n/a" && !/[a-z]{2}/i.test(row.note.replace(/^(n\/a|none|-|tbd|\.\.\.)$/i, ""))) at(designFile, row.line, `threat model row ${id}: n/a needs a reason in Note (why the item doesn't apply to this change)`);
    }
  }
}

/**
 * design.md says "No change." or lists the design docs it updates: current
 * docs, new docs in the architecture folder, or new decision records. The
 * planner edits them with the spec, so outside a draft they exist.
 */
function checkArchitecture(root, change, project, designFile, at, { draft }) {
  const arch = change.design.architecture;
  if (!arch) {
    at(designFile, null, 'no "## Architecture" section: write "No change." or list the design docs this change updates (see specs/_templates/design.md)');
    return;
  }
  if (!arch.noChange && arch.rows.length === 0) {
    at(designFile, arch.line, '"## Architecture" says neither "No change." nor which design docs this change updates');
    return;
  }
  const decisions = project.architecture.decisions;
  for (const row of arch.rows) {
    const status = docStatus(root, project, row.doc);
    if (status === "reference") at(designFile, row.line, `${row.doc} is a reference doc (history only): don't update it; describe the change in a current doc, or a new one in ${project.architecture.folder ?? "the architecture folder"}/`);
    else if (status === "decision") {
      if (!new RegExp(`^${decisions.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/\\d{4}-[a-z0-9-]+\\.md$`).test(row.doc)) at(designFile, row.line, `${row.doc}: a decision record is named ${decisions}/NNNN-title.md, numbered after the last one`);
    } else if (status === null) at(designFile, row.line, `${row.doc} isn't a design doc under "## Architecture" in specs/project.md: put it in ${project.architecture.folder ?? "the architecture folder"}/, or register it there first (a rule change)`);
    if (!draft && status !== "reference" && !existsSync(path.join(root, row.doc))) at(designFile, row.line, `${row.doc} doesn't exist: the planner writes the doc change with the spec, so the owner approves the actual text`);
  }
}

function checkDesign(change, constitution, root, designFile, at, findings) {
  const { design } = change;
  if (!design.constitution) {
    at(designFile, null, 'no "## Constitution check" section');
  } else {
    if (constitution.problems.some((problem) => problem.endsWith("missing"))) findings.push(...constitution.problems);
    const known = new Set(constitution.articles.map((article) => article.roman));
    for (const row of design.constitution.rows) {
      if (/^none\b/i.test(row.cell)) continue;
      if (!row.article) at(designFile, row.line, `"${row.cell}" is not an article number (I, II, ...)`);
      else if (!known.has(row.article)) at(designFile, row.line, `article ${row.article} is not in specs/constitution.md`);
    }
  }
  const scenarios = change.specs.flatMap((spec) => spec.requirements.flatMap((req) => req.scenarios.map((scenario) => ({ req, scenario }))));
  if (design.testPlanText === null) {
    if (scenarios.length > 0) at(designFile, null, 'no "## Test plan" section');
    return;
  }
  const plan = design.testPlanText.toLowerCase();
  for (const { req, scenario } of scenarios) {
    if (!plan.includes(scenario.name.toLowerCase())) {
      at(designFile, design.testPlanLine, `test plan does not name R${req.number} scenario "${scenario.name}"`);
    }
  }
}

function checkRepo(root) {
  const findings = [];
  const project = loadProject(root);
  findings.push(...project.problems);
  findings.push(...modelTableProblems(project));
  findings.push(...regulatedProblems(project));
  findings.push(...approvedModelProblems(project).problems);
  findings.push(...loadConstitution(root).problems);
  findings.push(...loadState(root).problems);
  findings.push(...architectureProblems(root, project));
  if (project.owners.length > 0) {
    for (const file of listFiles(root)) {
      const result = resolveOwner(file, project.owners);
      if (!result) findings.push(`unowned: ${file}`);
      else if (result.collision) findings.push(`collision: ${file} (${result.collision.map((row) => `\`${row.pattern}\` line ${row.line}`).join(", ")})`);
    }
  }
  return findings;
}

function report(findings, okMessage) {
  if (findings.length === 0) {
    console.log(okMessage);
    return 0;
  }
  for (const finding of findings) console.log(finding);
  console.log(`${findings.length} finding${findings.length === 1 ? "" : "s"}.`);
  return 1;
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

process.exitCode = main(process.argv.slice(2));
