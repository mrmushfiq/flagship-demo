#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Scans what a pull request adds for secrets and patient-like data: the CI
// backstop to the guard, which only runs where the plugin is on.
//
//   node scan.mjs [--base <ref>] [--head <ref>] [--json] [--root <dir>]
//   node scan.mjs --files <path>... [--json] [--root <dir>]
//
// Only added lines are read. Folders under "Sensitive data > Allowed" in
// specs/project.md are skipped. Findings:
//   secret      always fails
//   patient     fails when "Patient data" is block; a note when warn
//   log         a log line that names a patient field: a note for the
//               reviewer to judge, never a failure
//   exposure    infrastructure code that opens a resource to the internet:
//               fails in a path whose deployment type is internal-*, a
//               note elsewhere
//   tracker     a third-party script added to a page: a note (checklist
//               item PB-04 for public apps)
// Values are never printed in full.
// Exit 0: nothing that fails. 1: findings that fail. 2: usage error.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectRoot, loadProject } from "./lib/project.mjs";
import { loadSensitive, scanText, isAllowed, blockMessage, isIacFile, isPageFile } from "./lib/scan.mjs";
import { deploymentOf } from "./lib/project.mjs";
import { addedLines, refExists } from "./lib/git.mjs";
import { defaultBase } from "./trace.mjs";

const USAGE = "usage: scan.mjs [--base <ref>] [--head <ref>] [--json] [--root <dir>] | --files <path>... [--json] [--root <dir>]";

function main(argv) {
  const args = [...argv];
  const rootFlag = takeOption(args, "--root");
  const baseFlag = takeOption(args, "--base");
  const head = takeOption(args, "--head") ?? "HEAD";
  const json = takeFlag(args, "--json");
  const filesMode = takeFlag(args, "--files");
  if (filesMode ? args.length === 0 : args.length > 0) return usage();
  const root = projectRoot(rootFlag);
  if (!root) return fail("no specs/project.md at --root, or here or above; run /flagship:init first, or pass --root");

  let lines;
  if (filesMode) {
    lines = args.flatMap((file) => {
      const full = path.resolve(file);
      if (!existsSync(full)) return [];
      const relative = path.relative(root, full).split(path.sep).join("/");
      return readFileSync(full, "utf8").split("\n").map((text, i) => ({ path: relative, line: i + 1, text }));
    });
  } else {
    const base = baseFlag ?? defaultBase(root, loadProject(root));
    if (!base || !refExists(root, base)) return fail(`${base ?? "the base branch"}: no such commit`);
    lines = addedLines(root, base, head);
  }
  const result = scan(root, lines);
  if (json) console.log(JSON.stringify(result, null, 2));
  else console.log(report(result));
  return result.failures.length > 0 ? 1 : 0;
}

/** Scans lines of { path, line, text }. Returns { failures, notes }. */
export function scan(root, lines) {
  const config = loadSensitive(root);
  const { deployment } = loadProject(root);
  const failures = [];
  const notes = [];
  for (const { path: file, line, text } of lines) {
    if (isAllowed(file, config)) continue;
    const type = deploymentOf(file, deployment);
    for (const finding of scanText(text, { patient: config.patient !== "off", logs: true, iac: isIacFile(file), page: isPageFile(file) })) {
      const item = { file, line, kind: finding.kind, rule: finding.rule, sample: finding.sample, type };
      const fails =
        finding.kind === "secret" ||
        (finding.kind === "patient" && config.patient === "block") ||
        (finding.kind === "exposure" && type?.startsWith("internal-"));
      (fails ? failures : notes).push(item);
    }
  }
  return { patient: config.patient, allowed: config.allowed, failures, notes };
}

export function report(result) {
  const out = [];
  for (const item of result.failures) {
    const label = { secret: "secret", patient: "patient data", exposure: `internet exposure in ${item.type} code` }[item.kind];
    out.push(`${item.file}:${item.line}: ${label}: ${item.rule} (${item.sample})`);
  }
  if (result.failures.length > 0) {
    const kinds = [...new Set(result.failures.map((item) => item.kind))];
    out.push("");
    for (const kind of kinds) {
      const guidance = blockMessage(kind, { rule: result.failures.find((item) => item.kind === kind).rule }).split("\n").slice(1);
      out.push(`How to fix (${{ secret: "secrets", patient: "patient data", exposure: "internet exposure" }[kind]}):`, ...guidance.map((line) => `- ${line}`), "");
    }
  }
  for (const item of result.notes) {
    const label = {
      log: "for the reviewer: a log line names a patient field",
      patient: `warning: patient data (${item.rule})`,
      exposure: `for the reviewer: ${item.rule}${item.type ? ` (${item.type})` : " (no deployment type)"}`,
      tracker: "for the reviewer: a third-party script on a page; on signed-in pages of a public app it can send patient data out (PB-04)",
    }[item.kind];
    out.push(`${item.file}:${item.line}: ${label}: ${item.sample}`);
  }
  if (out.length === 0) out.push(`No secrets${result.patient === "off" ? "" : " or patient-like data"} in the added lines.`);
  return out.join("\n").trimEnd();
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
