#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Who owns a file, by the Owners table in specs/project.md.
//
//   node owners.mjs <path>...           owner and matching row per path
//   node owners.mjs --unowned           files no row covers, and collisions
//   node owners.mjs --explain <path>... every row that matches, ranked
//   options: --root <dir>  (default: the folder above specs/project.md)
//
// Exit 0: all resolved. 1: unowned files or collisions. 2: usage error.

import path from "node:path";
import { projectRoot, loadProject, resolveOwner, listFiles } from "./lib/project.mjs";

const USAGE = "usage: owners.mjs <path>... | --unowned | --explain <path>...  [--root <dir>]";

function main(argv) {
  const args = [...argv];
  const rootFlag = takeOption(args, "--root");
  const root = projectRoot(rootFlag);
  if (!root) return fail("no specs/project.md at --root, or here or above; run /flagship:init first, or pass --root");
  const project = loadProject(root);
  if (project.problems.length > 0) {
    for (const problem of project.problems) console.log(problem);
    return 1;
  }

  if (args[0] === "--unowned") return unowned(root, project);
  if (args[0] === "--explain") {
    const paths = args.slice(1);
    if (paths.length === 0 || paths.some((arg) => arg.startsWith("--"))) return usage();
    return Math.max(...paths.map((arg) => explain(toRepoPath(root, arg), project)));
  }
  if (args.length === 0 || args.some((arg) => arg.startsWith("--"))) return usage();

  let findings = 0;
  for (const arg of args) {
    const file = toRepoPath(root, arg);
    const result = resolveOwner(file, project.owners);
    if (!result) {
      console.log(`${file}: unowned`);
      findings++;
    } else if (result.collision) {
      console.log(`${file}: collision between ${describeRows(result.collision)}`);
      findings++;
    } else {
      console.log(`${file}: ${result.owner} (${result.kind}) via \`${result.pattern}\`, project.md:${result.line}`);
    }
  }
  return findings > 0 ? 1 : 0;
}

function unowned(root, project) {
  const files = listFiles(root);
  const missing = [];
  const collisions = [];
  for (const file of files) {
    const result = resolveOwner(file, project.owners);
    if (!result) missing.push(file);
    else if (result.collision) collisions.push(`${file}: ${describeRows(result.collision)}`);
  }
  for (const file of missing) console.log(`unowned: ${file}`);
  for (const line of collisions) console.log(`collision: ${line}`);
  if (missing.length === 0 && collisions.length === 0) {
    console.log(`All ${files.length} files have exactly one owner.`);
    return 0;
  }
  console.log(`${missing.length} unowned, ${collisions.length} collisions, of ${files.length} files.`);
  return 1;
}

function explain(file, project) {
  const result = resolveOwner(file, project.owners);
  if (!result) {
    console.log(`${file}: no row matches`);
    return 1;
  }
  if (result.collision) {
    console.log(`${file}: collision between ${describeRows(result.collision)}`);
    return 1;
  }
  console.log(`${file}: ${result.owner} (${result.kind})`);
  console.log("Matching rows, most specific first (literal, prefix folders, file-name pattern, literal characters):");
  result.candidates.forEach(({ row, matcher }, i) => {
    const mark = i === 0 ? "wins" : "    ";
    console.log(`  ${mark} \`${matcher.pattern}\` -> ${row.owner} [${matcher.specificity.join(", ")}] project.md:${row.line}`);
  });
  return 0;
}

function describeRows(rows) {
  return rows.map((row) => `\`${row.pattern}\` (${row.owner}, project.md:${row.line})`).join(" and ");
}

function toRepoPath(root, arg) {
  const absolute = path.resolve(arg);
  const inside = absolute.startsWith(root + path.sep) ? path.relative(root, absolute) : arg;
  return inside.split(path.sep).join("/").replace(/^\.\//, "");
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

process.exitCode = main(process.argv.slice(2));
