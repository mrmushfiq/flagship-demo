#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Checks that every approved word in a change's copy.md ships in the code
// exactly. The owner approves copy by reading copy.md; this proves the code
// carries those words and not a paraphrase.
//
//   node check-copy.mjs <copy.md> [--root <dir>]
//
// Reads the Text column of the "## Strings" table and every paragraph and
// list item under "## Long text". Searches the paths listed under
// "## Copy sources" in specs/project.md (test files skipped). Whitespace,
// JS string escapes, HTML entities and JSX spacing are normalized; quotes
// and wording are not. Each missing string is reported with the closest
// match found.
//
// Exit 0: all found. 1: missing strings. 2: usage error.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { projectRoot, loadProject, rel } from "./lib/project.mjs";
import { section, table } from "./lib/markdown.mjs";

const TEXT_FILE = /\.(tsx?|jsx?|mjs|cjs|vue|svelte|astro|html?|md|mdx|json|ya?ml|po|properties|strings|xml|py|rb|go|swift|kt|java|php|erb|liquid|hbs|txt)$/i;
const TEST_FILE = /(\.|_)(test|spec)\.[a-z]+$|(^|\/)(__tests__|e2e|tests?)\//i;

function main(argv) {
  const args = [...argv];
  const rootFlag = takeOption(args, "--root");
  if (args.length !== 1) return usage();
  const copyPath = path.resolve(args[0]);
  if (!existsSync(copyPath)) return fail(`${args[0]}: not found`);
  const root = projectRoot(rootFlag, path.dirname(copyPath));
  if (!root) return fail("no specs/project.md at --root or above the copy file");
  const { copySources } = loadProject(root);
  if (copySources.length === 0) return fail('specs/project.md lists no "## Copy sources"; add the files or folders that hold user-facing strings');

  const expected = extractCopy(readFileSync(copyPath, "utf8"));
  const files = copySources.flatMap((source) => listFiles(path.join(root, source)));
  if (files.length === 0) return fail(`no text files found under the Copy sources (${copySources.join(", ")})`);
  const sources = files.map((file) => ({ file: rel(root, file), text: readFileSync(file, "utf8") }));
  const haystack = sources.map((source) => normalize(source.text)).join("\n");

  const missing = expected.filter((text) => !haystack.includes(normalize(text)));
  if (missing.length === 0) {
    console.log(`All ${expected.length} approved strings in ${rel(root, copyPath)} appear in the Copy sources.`);
    return 0;
  }
  const candidates = sources.flatMap(candidateLines);
  console.log(`${missing.length} of ${expected.length} approved strings are missing or changed:`);
  for (const text of missing) {
    console.log(`- "${text}"`);
    const closest = closestMatch(normalize(text), candidates);
    console.log(closest ? `  closest: "${closest.text}" (${closest.where})` : "  closest: none");
  }
  return 1;
}

/** The approved strings: the Strings table's Text column, then Long text. */
function extractCopy(markdown) {
  const texts = [];
  const strings = section(markdown, "Strings");
  if (strings) {
    const found = table(strings.lines, strings.firstLine);
    const column = found ? found.headers.findIndex((header) => /^text$/i.test(header)) : -1;
    for (const row of found?.rows ?? []) {
      const cell = ((column >= 0 ? row.cells[column] : row.cells.at(-1)) ?? "").replaceAll("<br>", "\n");
      if (isCopy(cell)) texts.push(cell);
    }
  }
  const longText = section(markdown, "Long text");
  if (longText) {
    let paragraph = [];
    const flush = () => {
      if (paragraph.length > 0 && isCopy(paragraph.join(" "))) texts.push(paragraph.join(" "));
      paragraph = [];
    };
    for (const raw of longText.lines) {
      const line = raw.trim();
      if (line === "" || line.startsWith("#") || line.startsWith("<!--")) {
        flush();
        continue;
      }
      const item = line.match(/^(?:[-*]|\d+\.)\s+(.+)$/);
      if (item) {
        flush();
        const text = item[1].replace(/^\*\*(.+)\*\*$/, "$1");
        if (isCopy(text)) texts.push(text);
        continue;
      }
      paragraph.push(line);
    }
    flush();
  }
  return [...new Set(texts)];
}

function isCopy(text) {
  const trimmed = text.trim();
  return /[A-Za-z]{2,}/.test(trimmed) && !/^<.*>$/.test(trimmed) && !/^none\.?$/i.test(trimmed);
}

/** Collapses the ways code spells the same words. */
function normalize(text) {
  return text
    .replace(/\{\s*["'` ]\s*["'`]?\s*\}/g, " ") // JSX {" "}
    .replace(/\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})/g, (_, braced, plain) => String.fromCodePoint(parseInt(braced ?? plain, 16)))
    .replace(/\\n|\\r|\\t/g, " ")
    .replace(/\\(["'`\\])/g, "$1")
    .replace(/&nbsp;|&#160;| /g, " ")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&apos;|&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lines and string literals a near-miss could be found in. */
function candidateLines(source) {
  const out = [];
  source.text.split("\n").forEach((line, i) => {
    const where = `${source.file}:${i + 1}`;
    const literals = [...line.matchAll(/"((?:[^"\\]|\\.){3,})"|'((?:[^'\\]|\\.){3,})'|`([^`]{3,})`/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    const pieces = literals.length > 0 ? literals : [line.replace(/<[^>]*>/g, " ")];
    for (const piece of pieces) {
      const text = normalize(piece);
      if (/[A-Za-z]{3,}/.test(text)) out.push({ text, where });
    }
  });
  return out;
}

function closestMatch(text, candidates) {
  let best = null;
  for (const candidate of candidates) {
    const score = dice(text, candidate.text);
    if (!best || score > best.score) best = { ...candidate, score };
  }
  return best && best.score >= 0.4 ? best : null;
}

/** Bigram similarity, 0 to 1. Cheap and good enough to point at a near miss. */
function dice(a, b) {
  if (a === b) return 1;
  const grams = (text) => {
    const lower = text.toLowerCase();
    const map = new Map();
    for (let i = 0; i < lower.length - 1; i++) map.set(lower.slice(i, i + 2), (map.get(lower.slice(i, i + 2)) ?? 0) + 1);
    return map;
  };
  const left = grams(a);
  const right = grams(b);
  let overlap = 0;
  for (const [gram, count] of left) overlap += Math.min(count, right.get(gram) ?? 0);
  const total = Math.max(1, a.length - 1 + b.length - 1);
  return (2 * overlap) / total;
}

function listFiles(target) {
  if (!existsSync(target)) return [];
  if (!statSync(target).isDirectory()) return [target];
  return readdirSync(target).flatMap((name) => {
    if (name === "node_modules" || name.startsWith(".")) return [];
    const full = path.join(target, name);
    if (statSync(full).isDirectory()) return TEST_FILE.test(`${name}/`) ? [] : listFiles(full);
    return TEXT_FILE.test(name) && !TEST_FILE.test(name) ? [full] : [];
  });
}

function takeOption(args, name) {
  const i = args.indexOf(name);
  if (i === -1) return null;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
}

function usage() {
  console.error("usage: check-copy.mjs <copy.md> [--root <dir>]");
  return 2;
}

function fail(message) {
  console.error(message);
  return 2;
}

process.exitCode = main(process.argv.slice(2));
