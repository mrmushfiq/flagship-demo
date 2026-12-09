#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Constitution packs: ready-made principles for a regulated team, numbered
// to follow the articles already in specs/constitution.md.
//
//   node packs.mjs --list
//   node packs.mjs <pack> [--root <dir>]          prints the pack, numbered
//   node packs.mjs <pack> --add [--root <dir>]    adds it to the constitution
//
// --add puts the articles after the last one in "## Principles" and skips a
// pack that is already there. It doesn't bump the version: the
// constitution skill does that, and the owner approves the amendment.
// Exit 0: done. 1: the pack is already in the constitution. 2: usage error.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectRoot, romanToNumber, numberToRoman } from "./lib/project.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const USAGE = "usage: packs.mjs --list | <pack> [--add] [--root <dir>]";

/** The packs folder: in the plugin, or in a vendored init skill. */
export function packsDir(root = null) {
  const candidates = [
    path.join(HERE, "..", "skills", "init", "templates", "packs"),
    path.join(HERE, "..", "packs"), // .flagship/packs, copied by init
    ...(root ? [path.join(root, ".claude", "skills", "flagship-init", "templates", "packs"), path.join(root, ".agents", "skills", "flagship-init", "templates", "packs")] : []),
  ];
  return candidates.find((dir) => existsSync(dir)) ?? null;
}

export function listPacks(dir) {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map((file) => {
      const text = readFileSync(path.join(dir, file), "utf8");
      return { name: file.replace(/\.md$/, ""), summary: text.match(/^<!--\s*([\s\S]*?)\s*-->/)?.[1] ?? "", text };
    });
}

/** The pack's articles numbered from `from`, without its summary comment. */
export function renderPack(text, from) {
  let n = from;
  return text
    .replace(/^<!--[\s\S]*?-->\n/, "")
    .replace(/\{\{N\}\}/g, () => numberToRoman(n++))
    .trimEnd();
}

const ARTICLE = /^### ([IVXLCDM]+)\. (.+)$/;

/** The constitution with the pack added, or null if it is already there. */
export function addPack(constitution, packText) {
  const lines = constitution.split("\n");
  const names = packText.split("\n").map((line) => line.match(/^### \{\{N\}\}\. (.+)$/)?.[1]).filter(Boolean);
  const existing = lines.map((line) => line.match(ARTICLE)).filter(Boolean);
  if (names.some((name) => existing.some((match) => match[2].trim() === name))) return null;
  const last = existing.length > 0 ? Math.max(...existing.map((match) => romanToNumber(match[1]))) : 0;
  const block = renderPack(packText, last + 1);
  const principles = lines.findIndex((line) => /^## Principles\s*$/.test(line));
  let end = lines.findIndex((line, i) => i > principles && /^## /.test(line));
  if (principles === -1) return `${constitution.trimEnd()}\n\n## Principles\n\n${block}\n`;
  if (end === -1) end = lines.length;
  while (end > principles + 1 && lines[end - 1].trim() === "") end--;
  return [...lines.slice(0, end), "", block, "", ...lines.slice(end).filter((line, i) => i > 0 || line.trim() !== "")].join("\n");
}

function main(argv) {
  const args = [...argv];
  const rootFlag = takeOption(args, "--root");
  const list = takeFlag(args, "--list");
  const add = takeFlag(args, "--add");
  const root = projectRoot(rootFlag);
  const dir = packsDir(root);
  if (!dir) return fail("no packs folder next to this script or in a vendored init skill");
  const packs = listPacks(dir);
  if (list) {
    if (args.length > 0) return usage();
    for (const pack of packs) console.log(`${pack.name}: ${pack.summary}`);
    return 0;
  }
  if (args.length !== 1) return usage();
  const pack = packs.find((item) => item.name === args[0]);
  if (!pack) return fail(`no pack "${args[0]}"; packs: ${packs.map((item) => item.name).join(", ")}`);
  const file = root ? path.join(root, "specs", "constitution.md") : null;
  const text = file && existsSync(file) ? readFileSync(file, "utf8") : "";
  if (!add) {
    const last = Math.max(0, ...text.split("\n").map((line) => line.match(ARTICLE)).filter(Boolean).map((match) => romanToNumber(match[1])));
    console.log(renderPack(pack.text, last + 1));
    return 0;
  }
  if (!file || !existsSync(file)) return fail("no specs/constitution.md; run /flagship:init first, or pass --root");
  const next = addPack(text, pack.text);
  if (next === null) {
    console.log(`${pack.name} is already in specs/constitution.md.`);
    return 1;
  }
  writeFileSync(file, next);
  console.log(`Added ${pack.name} to specs/constitution.md. Bump the version (MINOR) and have the owner approve the amendment.`);
  return 0;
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
