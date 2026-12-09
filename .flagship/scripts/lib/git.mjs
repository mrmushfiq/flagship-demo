// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Git helpers for the scripts that read a pull request's diff.
// Every call is read-only.

import { execFileSync } from "node:child_process";

export function git(root, args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
}

/** True when `ref` names a commit. */
export function refExists(root, ref) {
  try {
    git(root, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

/** True when `ancestor` is reachable from `descendant`. */
export function isAncestor(root, ancestor, descendant) {
  try {
    git(root, ["merge-base", "--is-ancestor", ancestor, descendant]);
    return true;
  } catch {
    return false;
  }
}

/**
 * The files a pull request changes: base...head (from the merge base, as
 * GitHub shows it). Each entry: { path, status, from, added, deleted }.
 * status is A, M, D or R (a rename keeps its old path in `from`).
 */
export function changedFiles(root, base, head = "HEAD") {
  const range = `${base}...${head}`;
  const entries = new Map();
  const status = git(root, ["diff", "--name-status", "-M", "-z", range]).split("\0").filter(Boolean);
  for (let i = 0; i < status.length; ) {
    const code = status[i][0];
    if (code === "R" || code === "C") {
      entries.set(status[i + 2], { path: status[i + 2], status: code, from: status[i + 1], added: 0, deleted: 0 });
      i += 3;
    } else {
      entries.set(status[i + 1], { path: status[i + 1], status: code, from: null, added: 0, deleted: 0 });
      i += 2;
    }
  }
  const numstat = git(root, ["diff", "--numstat", "-M", "-z", range]).split("\0");
  for (let i = 0; i < numstat.length; i++) {
    const match = numstat[i].match(/^(\d+|-)\t(\d+|-)\t(.*)$/s);
    if (!match) continue;
    let file = match[3];
    if (file === "") {
      // A rename: the next two fields are the old and new paths.
      file = numstat[i + 2];
      i += 2;
    }
    const entry = entries.get(file);
    if (entry) {
      entry.added = match[1] === "-" ? 0 : Number(match[1]);
      entry.deleted = match[2] === "-" ? 0 : Number(match[2]);
    }
  }
  return [...entries.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/** Lines the diff adds, per file: [{ path, line, text }]. */
export function addedLines(root, base, head = "HEAD") {
  const out = git(root, ["diff", "-U0", "--no-color", "--no-ext-diff", "-M", `${base}...${head}`]);
  const lines = [];
  let file = null;
  let line = 0;
  for (const raw of out.split("\n")) {
    if (raw.startsWith("+++ ")) {
      file = raw === "+++ /dev/null" ? null : raw.slice(4).replace(/^b\//, "");
      continue;
    }
    const hunk = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      line = Number(hunk[1]);
      continue;
    }
    if (!file || raw.startsWith("--- ")) continue;
    if (raw.startsWith("+")) {
      lines.push({ path: file, line, text: raw.slice(1) });
      line++;
    }
  }
  return lines;
}

/** Lines the diff removes from one file. */
export function removedLines(root, base, head, file) {
  const out = git(root, ["diff", "-U0", "--no-color", "--no-ext-diff", `${base}...${head}`, "--", file]);
  return out.split("\n").filter((raw) => raw.startsWith("-") && !raw.startsWith("--- "));
}

export function currentBranch(root) {
  try {
    return git(root, ["symbolic-ref", "--short", "HEAD"]).trim();
  } catch {
    return null;
  }
}
