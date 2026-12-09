// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Parses a change folder: specs/changes/<id>/ with proposal.md, spec deltas,
// design.md, tasks.md and copy.md.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { section, table, tables, codeSpans, unquote } from "./markdown.mjs";

export function loadChange(folder) {
  const read = (name) => {
    const file = path.join(folder, name);
    return existsSync(file) ? readFileSync(file, "utf8") : null;
  };
  const proposalText = read("proposal.md");
  const tasksText = read("tasks.md");
  const designText = read("design.md");
  const copyText = read("copy.md");
  return {
    folder,
    id: path.basename(folder).replace(/^\d{4}-\d{2}-\d{2}-/, ""),
    title: proposalText?.match(/^# (.+)$/m)?.[1].trim() ?? null,
    proposal: proposalText === null ? null : parseProposal(proposalText),
    specs: listSpecFiles(folder).map((file) => parseSpec(file, readFileSync(file, "utf8"))),
    tasks: tasksText === null ? null : parseTasks(tasksText),
    design: designText === null ? null : parseDesign(designText),
    copy: copyText === null ? null : parseCopy(copyText),
    markdownFiles: listMarkdown(folder),
  };
}

/**
 * A short fingerprint of what the owner approves: every Markdown file in
 * the change folder. It leaves out what legitimately changes after the
 * approval: the audit record (record*.md), the Status line in
 * proposal.md, the ticks in tasks.md, and the Threat model section of
 * design.md (the security reviewer updates it as findings are fixed; the
 * area's reviewers sign it off on the pull request). It survives the move
 * into the archive and a squash merge.
 */
export function specFingerprint(folder) {
  const hash = createHash("sha256");
  const files = listMarkdown(folder)
    .map((file) => path.relative(folder, file).split(path.sep).join("/"))
    .filter((name) => !/^record(-[a-z0-9-]+)?\.md$/.test(name))
    .sort();
  for (const name of files) {
    let text = readFileSync(path.join(folder, name), "utf8").replace(/\r\n/g, "\n");
    if (name === "proposal.md") text = text.split("\n").filter((line) => !line.includes("**Status:**")).join("\n");
    if (name === "tasks.md") text = text.replace(/^(\s*- )\[[xX]\]/gm, "$1[ ]");
    if (name === "design.md") text = text.replace(/^## Threat model[ \t]*\n[\s\S]*?(?=^## |(?![\s\S]))/m, "");
    text = text.split("\n").map((line) => line.trimEnd()).join("\n").trim();
    hash.update(`${name}\n${text}\n\0`);
  }
  return hash.digest("hex").slice(0, 12);
}

/** The change id a repo path belongs to, open or archived, or null. */
export function changeIdOf(file) {
  const match = file.match(/^specs\/changes\/(?:archive\/\d{4}-\d{2}-\d{2}-)?([^/]+)\/(.+)$/);
  if (!match || match[1] === "archive" || match[1].startsWith(".")) return null;
  return match[1];
}

export function parseProposal(text) {
  const lines = text.split("\n");
  const find = (label) => {
    const i = lines.findIndex((line) => line.includes(`**${label}:**`));
    if (i === -1) return null;
    return { value: lines[i].split(`**${label}:**`)[1].trim(), line: i + 1 };
  };
  const tier = find("Tier");
  const status = find("Status");
  const copy = find("Copy");
  const models = find("Models");
  const target = find("Pull request into");
  return {
    tier: tier ? Number(tier.value.match(/\d/)?.[0] ?? NaN) : null,
    tierLine: tier?.line ?? null,
    tierText: tier?.value ?? null,
    status: status?.value ?? null,
    approved: status ? /^Approved\b/i.test(status.value) : false,
    copy: copy ? /^yes\b/i.test(copy.value) : false,
    copyLine: copy?.line ?? null,
    // The branch this change's pull request targets, when not the repo's base.
    target: target ? target.value.replace(/`/g, "").match(/^[\w./-]+/)?.[0] ?? null : null,
    models: models ? parseModelEscalations(models.value) : {},
    modelsLine: models?.line ?? null,
  };
}

/** "backend-engineer: opus high; architect: fable" -> { role: { model, effort } } */
export function parseModelEscalations(value) {
  const result = {};
  if (/^none\b/i.test(value) || value === "") return result;
  for (const part of value.split(";")) {
    const match = part.trim().match(/^`?([\w-]+)`?\s*:\s*`?([\w.-]+)`?(?:\s+`?(low|medium|high|xhigh|max)`?)?/);
    if (match) result[match[1]] = { model: match[2], effort: match[3] ?? null };
  }
  return result;
}

function parseSpec(file, text) {
  const lines = text.split("\n");
  const requirements = [];
  let current = null;
  let scenario = null;
  lines.forEach((line, i) => {
    const req = line.match(/^### R(\d+)\. Requirement: (.+)$/);
    if (req) {
      current = { number: Number(req[1]), name: req[2].trim(), line: i + 1, scenarios: [] };
      requirements.push(current);
      scenario = null;
      return;
    }
    if (/^#{1,3} /.test(line)) {
      current = null;
      scenario = null;
      return;
    }
    const sc = line.match(/^#### Scenario: (.+)$/);
    if (sc && current) {
      scenario = { name: sc[1].trim(), line: i + 1, given: false, when: false, then: false };
      current.scenarios.push(scenario);
      return;
    }
    if (scenario) {
      if (/\*\*GIVEN\*\*/.test(line)) scenario.given = true;
      if (/\*\*WHEN\*\*/.test(line)) scenario.when = true;
      if (/\*\*THEN\*\*/.test(line)) scenario.then = true;
    }
  });
  return { file, requirements };
}

/**
 * tasks.md. A change for one builder lists its tasks under "## Tests
 * first", "## Implementation" and "## Close". A change split for a team
 * groups them into slices, each built and reviewed in its own pull request:
 *
 *   Merge: integration            (or: Merge: flag `appointment-reminders`)
 *
 *   ## Slice: contract
 *   Owner: backend-engineer
 *   Assignee: @ana                (optional)
 *   Depends on: none
 *
 *   ### Tests first
 *   - [ ] T001 [backend-engineer] ...
 */
export function parseTasks(text) {
  const lines = text.split("\n");
  const tasks = [];
  const slices = [];
  let closing = false;
  let current = null;
  let slice = null;
  let merge = null;
  lines.forEach((line, i) => {
    const mergeLine = line.match(/^Merge:\s*(.+)$/);
    if (mergeLine && !slice) {
      const mode = mergeLine[1].trim().match(/^(integration|flag)\b/i)?.[1].toLowerCase() ?? null;
      merge = { mode, flag: codeSpans(mergeLine[1])[0] ?? null, text: mergeLine[1].trim(), line: i + 1 };
      return;
    }
    const sliceHeading = line.match(/^## Slice:\s*(.+)$/);
    if (sliceHeading) {
      slice = { name: unquote(sliceHeading[1].trim()), owner: null, assignee: null, dependsOn: [], dependsLine: null, line: i + 1 };
      slices.push(slice);
      closing = false;
      current = null;
      return;
    }
    const heading = line.match(/^(##|###) (.+)$/);
    if (heading) {
      if (heading[1] === "##") slice = null;
      closing = heading[2].trim().toLowerCase() === "close";
      current = null;
      return;
    }
    if (slice && !current) {
      const meta = line.match(/^(Owner|Assignee|Depends on):\s*(.*)$/i);
      if (meta) {
        const key = meta[1].toLowerCase();
        const value = meta[2].trim();
        if (key === "owner") slice.owner = unquote(value);
        else if (key === "assignee") slice.assignee = unquote(value) || null;
        else {
          slice.dependsOn = /^none\b/i.test(value) || value === "" ? [] : value.split(",").map((name) => unquote(name.trim())).filter(Boolean);
          slice.dependsLine = i + 1;
        }
        return;
      }
    }
    const task = line.match(/^- \[([ xX])\] (T\d+)\s+(.*)$/);
    if (task) {
      const rest = task[3];
      const role = rest.match(/\[([a-z][a-z-]+)\]/)?.[1] ?? null;
      const refs = [...rest.matchAll(/\(([^)]*)\)/g)]
        .flatMap((match) => [...match[1].matchAll(/\bR(\d+)\b/g)].map((ref) => Number(ref[1])));
      current = {
        id: task[2],
        number: Number(task[2].slice(1)),
        done: task[1] !== " ",
        role,
        parallel: /\[P\]/.test(rest),
        refs,
        files: [],
        filesLine: null,
        closing,
        slice: slice?.name ?? null,
        line: i + 1,
        text: rest,
      };
      tasks.push(current);
      return;
    }
    const files = line.match(/^\s+Files:\s*(.+)$/);
    if (files && current) {
      current.files.push(...codeSpans(files[1]));
      current.filesLine = i + 1;
    }
  });
  return { tasks, slices, merge };
}

/** The branch a slice is built on: flagship/<id>.<slice>. */
export function sliceBranch(id, slice) {
  return `flagship/${id}.${slice}`;
}

/** Every slice a slice waits for, directly or through others. Null on a cycle. */
export function sliceDependencies(slices, name, seen = new Set()) {
  if (seen.has(name)) return null;
  const slice = slices.find((item) => item.name === name);
  if (!slice) return new Set();
  const all = new Set();
  for (const dependency of slice.dependsOn) {
    all.add(dependency);
    const deeper = sliceDependencies(slices, dependency, new Set([...seen, name]));
    if (deeper === null) return null;
    for (const item of deeper) all.add(item);
  }
  return all;
}

function parseDesign(text) {
  const lines = text.split("\n");
  const check = section(text, "Constitution check");
  const constitution = check
    ? {
        line: check.startLine,
        rows: (table(check.lines, check.firstLine)?.rows ?? [])
          .map((row) => ({ article: articleOf(row.cells[0] ?? ""), cell: row.cells[0] ?? "", line: row.line }))
          .filter((row) => row.cell !== ""),
      }
    : null;
  const plan = section(text, "Test plan");
  const exceptions = section(text, "Ownership exceptions");
  const contracts = section(text, "Contracts") ?? section(text, "Contract");
  const threat = section(text, "Threat model");
  const architecture = section(text, "Architecture");
  const planRows = plan ? table(plan.lines, plan.firstLine)?.rows ?? [] : [];
  return {
    constitution,
    // "R1 / <scenario>" | `<test file>` | <test name> | <kind>
    testPlan: planRows
      .map((row) => ({
        requirement: Number((row.cells[0] ?? "").match(/^R(\d+)\b/)?.[1] ?? NaN),
        scenario: (row.cells[0] ?? "").replace(/^R\d+\s*\/\s*/, "").trim(),
        file: unquote(row.cells[1] ?? ""),
        name: row.cells[2] ?? "",
        kind: row.cells[3] ?? "",
        line: row.line,
      }))
      .filter((row) => row.file || !Number.isNaN(row.requirement)),
    // The first column of the test plan: "R1 / <scenario name>".
    testPlanText: plan ? (table(plan.lines, plan.firstLine)?.rows ?? []).map((row) => row.cells[0] ?? "").join("\n") : null,
    testPlanLine: plan?.startLine ?? null,
    exceptions: exceptions
      ? (table(exceptions.lines, exceptions.firstLine)?.rows ?? []).map((row) => ({
          file: unquote(row.cells[0] ?? ""),
          role: unquote(row.cells[1] ?? ""),
          line: row.line,
        }))
      : [],
    // The shared shapes slices build against; "None." counts as empty.
    contracts: contracts
      ? { line: contracts.startLine, empty: contracts.lines.join("\n").replace(/<!--[\s\S]*?-->/g, "").trim().replace(/^none\.?$/i, "") === "" }
      : null,
    // | ID | Status | Note |: one row per checklist item the reviewer marked.
    threatModel: threat
      ? {
          line: threat.startLine,
          // One table per checklist, each under its own ### heading.
          rows: tables(uncomment(threat.lines), threat.firstLine).filter((found) => /^id$/i.test(found.headers[0] ?? "")).flatMap((found) => found.rows).map((row) => ({
            id: unquote(row.cells[0] ?? "").replace(/\*/g, ""),
            status: (row.cells[1] ?? "").trim().toLowerCase().match(/^(checked|n\/a|finding)\b/)?.[1] ?? null,
            note: (row.cells[2] ?? "").trim(),
            line: row.line,
          })),
        }
      : null,
    // "No change.", or | Doc | Change |: the design docs and decision
    // records this change edits, with the spec.
    architecture: architecture ? parseArchitectureSection(architecture) : null,
    lineCount: lines.length,
  };
}

function parseArchitectureSection(found) {
  const lines = uncomment(found.lines);
  const rows = (table(lines, found.firstLine)?.rows ?? [])
    .map((row) => ({ doc: codeSpans(row.cells[0] ?? "")[0] ?? unquote(row.cells[0] ?? ""), change: (row.cells[1] ?? "").trim(), line: row.line }))
    .filter((row) => row.doc && !/[<>]/.test(row.doc));
  const prose = lines.filter((line) => !line.trim().startsWith("|")).join("\n").trim();
  return { line: found.startLine, noChange: rows.length === 0 && /^no change\b/i.test(prose), rows };
}

/** Lines with HTML comments blanked, so line numbers still match. */
function uncomment(lines) {
  return lines.join("\n").replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, "")).split("\n");
}

/** "II", "II. Tests first", "Art. II", "Article II" -> "II" */
function articleOf(cell) {
  return cell.replace(/^(Art\.|Article)\s*/i, "").match(/^([IVXLCDM]+)\b/)?.[1] ?? null;
}

function parseCopy(text) {
  const sources = section(text, "Sources");
  const rows = sources ? table(sources.lines, sources.firstLine)?.rows ?? [] : [];
  return {
    sources: rows.map((row) => ({ claim: row.cells[0] ?? "", source: row.cells[1] ?? "", line: row.line })),
  };
}

function listSpecFiles(folder) {
  const specsDir = path.join(folder, "specs");
  if (!existsSync(specsDir)) return [];
  return listMarkdown(specsDir).filter((file) => path.basename(file) === "spec.md");
}

function listMarkdown(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return listMarkdown(full);
    return name.endsWith(".md") ? [full] : [];
  });
}
