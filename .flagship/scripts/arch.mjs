#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// A light check of the design docs registered under "## Architecture" in
// specs/project.md, for doc-sync to report after a merge. It never runs a
// renderer: it reads the text.
//
//   node arch.mjs [--max-age <days>] [--json] [--root <dir>]
//
// For each current doc:
//   - each ```mermaid block starts with a known diagram type and is closed;
//   - each repo path it names in backticks (src/server/export/**) exists;
//   - "Last verified: <yyyy-mm-dd>" is there and no older than --max-age
//     days (default 180).
// For each decision record: named NNNN-title.md, with a Status of
// Proposed, Accepted, Superseded, Deprecated or Rejected.
// Reference docs are history and aren't checked.
// Exit 0: nothing to report. 1: findings. 2: usage error.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectRoot, loadProject, architectureDocs, listFiles } from "./lib/project.mjs";
import { compile } from "./lib/glob.mjs";

const USAGE = "usage: arch.mjs [--max-age <days>] [--json] [--root <dir>]";
const DIAGRAMS = /^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(-v2)?|erDiagram|journey|gantt|pie|mindmap|timeline|gitGraph|quadrantChart|requirementDiagram|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|block-beta|architecture-beta|sankey-beta|xychart-beta|packet-beta|kanban|radar-beta|treemap-beta)\b/;
const STATUSES = /^(proposed|accepted|superseded|deprecated|rejected)\b/i;

function main(argv) {
  const args = [...argv];
  const take = (name) => {
    const i = args.indexOf(name);
    return i === -1 ? null : args.splice(i, 2)[1];
  };
  const rootFlag = take("--root");
  const maxAge = Number(take("--max-age") ?? 180);
  const json = args.includes("--json");
  if (args.filter((arg) => arg !== "--json").length > 0 || !Number.isFinite(maxAge)) {
    console.error(USAGE);
    return 2;
  }
  const root = projectRoot(rootFlag);
  if (!root) {
    console.error("no specs/project.md at --root, or here or above; run /flagship:init first, or pass --root");
    return 2;
  }
  const project = loadProject(root);
  if (!project.architecture.present) {
    console.log('specs/project.md has no "## Architecture" section: no design docs to check.');
    return 0;
  }
  const findings = check(root, project, { maxAge, today: new Date() });
  if (json) console.log(JSON.stringify(findings, null, 2));
  else if (findings.length === 0) console.log("The design docs hold up: diagrams parse, the paths they name exist, each was verified recently, and the decision records are well formed.");
  else for (const finding of findings) console.log(finding);
  return findings.length > 0 ? 1 : 0;
}

export function check(root, project, { maxAge = 180, today = new Date() } = {}) {
  const findings = [];
  const files = listFiles(root);
  for (const doc of architectureDocs(root, project).filter((item) => item.status === "current")) {
    const full = path.join(root, doc.path);
    if (!existsSync(full)) {
      findings.push(`${doc.path}: registered as current, but it doesn't exist`);
      continue;
    }
    const lines = readFileSync(full, "utf8").split("\n");
    findings.push(...diagramProblems(doc.path, lines));
    findings.push(...pathProblems(doc.path, lines, files));
    const verified = lines.map((line) => line.match(/^\**Last verified:?\**:?\s*(\d{4}-\d{2}-\d{2})/i)?.[1]).find(Boolean);
    if (!verified) findings.push(`${doc.path}: no "Last verified: <yyyy-mm-dd>" line; whoever checks the doc against the code adds it`);
    else {
      const days = Math.floor((today - new Date(`${verified}T00:00:00Z`)) / 86400000);
      if (days > maxAge) findings.push(`${doc.path}: last verified ${verified}, ${days} days ago; read it against the code, fix what changed, and update the date`);
    }
  }
  const decisions = project.architecture.decisions;
  if (decisions && existsSync(path.join(root, decisions))) {
    for (const name of readdirSync(path.join(root, decisions)).filter((item) => item.endsWith(".md") && !/^(README|index|template)\.md$/i.test(item))) {
      const where = `${decisions}/${name}`;
      if (!/^\d{4}-[a-z0-9-]+\.md$/.test(name)) findings.push(`${where}: a decision record is named NNNN-title.md`);
      const text = readFileSync(path.join(root, decisions, name), "utf8");
      const status = text.match(/\*\*Status:\*\*\s*(.+)/)?.[1] ?? text.match(/^## Status\s*\n+\s*(.+)/m)?.[1] ?? null;
      if (!status || !STATUSES.test(status.trim())) findings.push(`${where}: no Status of Proposed, Accepted, Superseded, Deprecated or Rejected`);
    }
  }
  return findings;
}

/** Each mermaid block names a diagram type and is closed. */
export function diagramProblems(file, lines) {
  const findings = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^```mermaid\b/.test(lines[i].trim())) continue;
    const start = i;
    let first = null;
    let closed = false;
    for (i = i + 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith("```")) {
        closed = true;
        break;
      }
      if (first === null && line !== "" && !line.startsWith("%%") && line !== "---") first = line;
    }
    if (!closed) findings.push(`${file}:${start + 1}: the mermaid block is never closed`);
    else if (!first || !DIAGRAMS.test(first)) findings.push(`${file}:${start + 1}: the mermaid block doesn't start with a diagram type (flowchart, sequenceDiagram, erDiagram, ...)`);
  }
  return findings;
}

/** Repo paths named in backticks outside code blocks must exist. */
function pathProblems(file, lines, files) {
  const findings = [];
  let fence = false;
  lines.forEach((line, i) => {
    if (line.trim().startsWith("```")) fence = !fence;
    if (fence) return;
    for (const match of line.matchAll(/`([^`\s]+)`/g)) {
      const candidate = match[1].replace(/^\.\//, "");
      if (!/^[\w.-]+\/[\w.*/-]*$/.test(candidate) || /^(https?|git@)/.test(candidate) || candidate.includes("<")) continue;
      const pattern = candidate.endsWith("/") ? `${candidate}**` : candidate;
      const matcher = compile(pattern);
      const exists = files.some((item) => item === candidate || matcher.test(item) || item.startsWith(candidate.endsWith("/") ? candidate : `${candidate}/`));
      if (!exists) findings.push(`${file}:${i + 1}: names \`${candidate}\`, which no longer exists; update the doc to match the code`);
    }
  });
  return findings;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
