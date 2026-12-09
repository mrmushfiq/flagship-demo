// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Reads a target repo's Flagship files: specs/project.md, specs/constitution.md
// and specs/state.md. Parsers return what they found plus a list of problems,
// so scripts can report every problem at once.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { section, sectionTable, table, codeSpans, bullets, unquote } from "./markdown.mjs";
import { compile, compareSpecificity } from "./glob.mjs";

export const ROLES = [
  "planner",
  "content-writer",
  "ux-designer",
  "architect",
  "frontend-engineer",
  "backend-engineer",
  "qa-engineer",
  "code-reviewer",
  "security-reviewer",
  "doc-sync",
];
export const BUILDERS = ["frontend-engineer", "backend-engineer"];
export const KINDS = ["client", "server", "data", "infra", "shared", "tests", "docs", "specs"];

/** Walks up from `start` to the folder holding specs/project.md, or null. */
export function findRoot(start = process.cwd()) {
  let dir = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(dir, "specs", "project.md"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * The repo root: --root if given and it holds specs/project.md, else the
 * nearest folder at or above start that does. Null if neither; callers
 * treat that as a usage error (exit 2), not a finding.
 */
export function projectRoot(rootFlag, start = process.cwd()) {
  if (!rootFlag) return findRoot(start);
  const root = path.resolve(rootFlag);
  return existsSync(path.join(root, "specs", "project.md")) ? root : null;
}

/** Splits a table cell of patterns: backticked spans, or comma-separated text. */
export function patternsIn(cell) {
  const spans = codeSpans(cell);
  if (spans.length > 0) return spans;
  return cell
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function loadProject(root) {
  const file = path.join(root, "specs", "project.md");
  const problems = [];
  if (!existsSync(file)) {
    return { owners: [], highImpact: [], ownerOnly: [], copySources: [], models: [], branches: parseBranches(""), profile: "standard", approvedModels: [], deployment: [], securityAreas: DEFAULT_SECURITY_AREAS, architecture: parseArchitecture("", () => "", []), problems: [`${rel(root, file)}: missing`] };
  }
  const text = readFileSync(file, "utf8");
  const where = (line) => `${rel(root, file)}:${line}`;

  const owners = [];
  const ownersTable = sectionTable(text, "Owners");
  if (!ownersTable) problems.push(`${rel(root, file)}: no "## Owners" table`);
  for (const row of ownersTable?.rows ?? []) {
    const [patternCell = "", owner = "", kind = "", reviewerCell = ""] = row.cells;
    const patterns = patternsIn(patternCell);
    if (patterns.length === 0) problems.push(`${where(row.line)}: Owners row has no pattern`);
    if (!ROLES.includes(owner)) problems.push(`${where(row.line)}: unknown owner "${owner}"`);
    if (!KINDS.includes(kind)) problems.push(`${where(row.line)}: unknown kind "${kind}" (use ${KINDS.join(", ")})`);
    const reviewers = reviewersIn(reviewerCell, where(row.line), problems);
    owners.push({ patterns, owner, kind, reviewers, line: row.line, matchers: patterns.map(compile) });
  }

  const highImpact = [];
  const impactTable = sectionTable(text, "High-impact");
  if (!impactTable) problems.push(`${rel(root, file)}: no "## High-impact" table`);
  for (const row of impactTable?.rows ?? []) {
    const [area = "", pathCell = "", triggers = "", reviewerCell = ""] = row.cells;
    if (!area) problems.push(`${where(row.line)}: High-impact row has no area`);
    const patterns = patternsIn(pathCell);
    const reviewers = reviewersIn(reviewerCell, where(row.line), problems);
    highImpact.push({ area, patterns, triggers, reviewers, line: row.line, matchers: patterns.map(compile) });
  }

  const ownerOnlySection = section(text, "Owner-only commands");
  const ownerOnly = ownerOnlySection
    ? bullets(ownerOnlySection.lines, ownerOnlySection.firstLine).map((item) => unquote(item.text))
    : [];

  const copySection = section(text, "Copy sources");
  const copySources = copySection
    ? bullets(copySection.lines, copySection.firstLine).map((item) => unquote(item.text))
    : [];

  const models = [];
  const modelsTable = sectionTable(text, "Models");
  for (const row of modelsTable?.rows ?? []) {
    const [role = "", claudeModel = "", claudeEffort = "", copilotModel = "", codexModel = "", codexEffort = ""] =
      row.cells.map(unquote);
    models.push({ role, claudeModel, claudeEffort, copilotModel, codexModel, codexEffort, line: row.line });
  }

  const deployment = [];
  const deploymentSection = section(text, "Deployment");
  const deploymentTable = deploymentSection ? table(deploymentSection.lines, deploymentSection.firstLine) : null;
  for (const row of deploymentTable?.rows ?? []) {
    const [pathCell = "", typeCell = ""] = row.cells;
    const patterns = patternsIn(pathCell);
    const type = unquote(typeCell);
    if (patterns.length === 0) problems.push(`${where(row.line)}: Deployment row has no paths`);
    if (!DEPLOYMENT_TYPES.includes(type)) problems.push(`${where(row.line)}: unknown deployment type "${type}" (use ${DEPLOYMENT_TYPES.join(", ")})`);
    deployment.push({ patterns, type, line: row.line, matchers: patterns.map(compile) });
  }
  const reviewLine = deploymentSection ? bullets(deploymentSection.lines, deploymentSection.firstLine).find((item) => /^security review for:/i.test(item.text)) : null;
  const securityAreas = reviewLine ? patternsIn(reviewLine.text.replace(/^security review for:\s*/i, "")) : DEFAULT_SECURITY_AREAS;

  const approvedSection = section(text, "Approved models");
  const approvedModels = approvedSection ? bullets(approvedSection.lines, approvedSection.firstLine).map((item) => unquote(item.text.split(/\s+[—–(-]\s*/)[0].trim())).filter(Boolean) : [];

  const profileSection = section(text, "Profile");
  const profileItem = profileSection ? bullets(profileSection.lines, profileSection.firstLine).find((item) => /^profile:/i.test(item.text)) : null;
  const profile = profileItem ? unquote(profileItem.text.replace(/^profile:\s*/i, "")).toLowerCase() : "standard";
  if (!PROFILES.includes(profile)) problems.push(`${where(profileItem.line)}: unknown profile "${profile}" (use ${PROFILES.join(" or ")})`);

  const architecture = parseArchitecture(text, where, problems);

  return { owners, highImpact, ownerOnly, copySources, models, approvedModels, deployment, securityAreas, architecture, branches: parseBranches(text), profile, problems, file };
}

export const DOC_STATUSES = ["current", "reference"];

/**
 * The "## Architecture" section: the design docs agents read and keep up
 * to date.
 *   - Folder: `docs/architecture/`         every .md in it is current
 *   - Decision records: `docs/decisions/`  NNNN-title.md, one per decision
 *   | Doc | Covers | Status |              docs elsewhere, and any doc
 *   | `ARCHITECTURE.md` | ... | current |  marked reference (history only)
 * Without the section: { present: false } and nothing is required.
 */
export function parseArchitecture(text, where, problems) {
  const found = section(text, "Architecture");
  if (!found) return { present: false, folder: null, decisions: null, docs: [], line: null };
  const items = bullets(found.lines, found.firstLine);
  const value = (label) => {
    const item = items.find((entry) => entry.text.toLowerCase().startsWith(label));
    return item ? patternsIn(item.text.split(":").slice(1).join(":"))[0]?.replace(/\/+$/, "") ?? null : null;
  };
  const docs = [];
  for (const row of table(found.lines, found.firstLine)?.rows ?? []) {
    const [docCell = "", covers = "", statusCell = ""] = row.cells;
    const doc = patternsIn(docCell)[0] ?? "";
    const status = unquote(statusCell).toLowerCase();
    if (!doc) problems.push(`${where(row.line)}: Architecture row has no doc`);
    if (!DOC_STATUSES.includes(status)) problems.push(`${where(row.line)}: Architecture doc status "${status}" must be current or reference`);
    docs.push({ path: doc, covers, status, line: row.line });
  }
  return { present: true, folder: value("folder"), decisions: value("decision records"), docs, line: found.startLine };
}

/**
 * Every registered design doc: each .md in the folder (current unless the
 * table says reference) and each table row. [{ path, covers, status }]
 */
export function architectureDocs(root, project) {
  const arch = project.architecture;
  if (!arch?.present) return [];
  const listed = new Map(arch.docs.filter((doc) => doc.path).map((doc) => [doc.path, doc]));
  const inFolder = arch.folder ? listFiles(root).filter((file) => file.startsWith(`${arch.folder}/`) && file.endsWith(".md")) : [];
  for (const file of inFolder) if (!listed.has(file)) listed.set(file, { path: file, covers: "", status: "current", line: null });
  return [...listed.values()];
}

/** How a path relates to the design docs: "current", "reference", "decision", "new" (in the folder) or null. */
export function docStatus(root, project, file) {
  const arch = project.architecture;
  if (!arch?.present) return null;
  const doc = architectureDocs(root, project).find((item) => item.path === file);
  if (doc) return doc.status;
  if (arch.decisions && file.startsWith(`${arch.decisions}/`)) return "decision";
  if (arch.folder && file.startsWith(`${arch.folder}/`) && file.endsWith(".md")) return "new";
  return null;
}

/** Self-check problems: registered docs that don't exist. */
export function architectureProblems(root, project) {
  const problems = [];
  for (const doc of project.architecture?.docs ?? []) {
    if (doc.path && !existsSync(path.join(root, doc.path))) problems.push(`specs/project.md:${doc.line}: Architecture doc ${doc.path} doesn't exist; fix the path, or take the row out`);
  }
  return problems;
}

export const DEPLOYMENT_TYPES = ["internal-onprem", "internal-cloud", "public"];
export const DEFAULT_SECURITY_AREAS = ["Patient data", "Auth and security", "Infra and deploy"];

/** The checklists in specs/security/ that each deployment type must clear. */
export const CHECKLISTS = {
  "internal-onprem": ["hipaa", "internal"],
  "internal-cloud": ["hipaa", "internal", "cloud"],
  public: ["hipaa", "internal", "cloud", "public"],
};

/** The deployment type of a repo path: the most specific Deployment row, or null. */
export function deploymentOf(filePath, deployment) {
  let best = null;
  for (const row of deployment) {
    for (const matcher of row.matchers) {
      if (matcher.test(filePath) && (!best || compareSpecificity(matcher.specificity, best.specificity) > 0)) best = { type: row.type, specificity: matcher.specificity };
    }
  }
  return best?.type ?? null;
}

/** Item IDs (**H-01**) of one checklist in specs/security/, or null when the file is missing. */
export function checklistItems(root, name) {
  const file = path.join(root, "specs", "security", `${name}.md`);
  if (!existsSync(file)) return null;
  return [...readFileSync(file, "utf8").matchAll(/^\s*[-*]\s+\*\*([A-Z]{1,4}-\d{2,3})\*\*/gm)].map((match) => match[1]);
}

export const PROFILES = ["standard", "regulated"];

/**
 * The files that hold the rules. In the regulated profile a human reviewer
 * must approve any change to them, so nobody loosens a rule in their own
 * pull request. One sample path per rule file, for resolveOwner.
 */
export const RULE_FILES = [
  { pattern: "specs/project.md", sample: "specs/project.md" },
  { pattern: "specs/constitution.md", sample: "specs/constitution.md" },
  { pattern: ".github/CODEOWNERS", sample: ".github/CODEOWNERS" },
  { pattern: ".github/workflows/**", sample: ".github/workflows/flagship.yml" },
  { pattern: ".flagship/**", sample: ".flagship/scripts/gate.mjs" },
];

/** A GitHub user (@name), team (@org/team) or email, as CODEOWNERS takes them. */
const REVIEWER = /^(@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\/[A-Za-z0-9._-]+)?|[^\s@`]+@[^\s@`]+\.[^\s@`]+)$/;

/** The reviewers in a table cell: `@org/team`, `@user` or emails, comma- or space-separated. */
export function reviewersIn(cell, where, problems) {
  const items = cell
    .replace(/`/g, "")
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  for (const item of items) {
    if (!REVIEWER.test(item)) problems.push(`${where}: "${item}" is not a reviewer (use @user, @org/team or an email)`);
  }
  return items.filter((item) => REVIEWER.test(item));
}

/**
 * Problems only the regulated profile has: a high-impact area or a rule file
 * with no human reviewer.
 */
export function regulatedProblems(project) {
  if (project.profile !== "regulated") return [];
  const problems = [];
  for (const area of project.highImpact) {
    if (area.reviewers.length === 0) {
      problems.push(`specs/project.md:${area.line}: High-impact area "${area.area}" has no reviewers; the regulated profile needs a person or team (@org/team) to approve changes there`);
    }
  }
  for (const doc of (project.architecture?.docs ?? []).filter((item) => item.status === "current" && item.path)) {
    const result = resolveOwner(doc.path, project.owners);
    const row = result && !result.collision ? project.owners.find((candidate) => candidate.line === result.line) : null;
    if (result && !result.collision && (!row || row.reviewers.length === 0)) {
      problems.push(`specs/project.md:${result.line}: ${doc.path} is a current architecture doc, but its Owners row (\`${result.pattern}\`) has no reviewers; give it reviewers (such as @org/architects), so a person approves each change to the design`);
    }
  }
  if (project.architecture?.folder) {
    const sample = `${project.architecture.folder}/overview.md`;
    const result = resolveOwner(sample, project.owners);
    const row = result && !result.collision ? project.owners.find((candidate) => candidate.line === result.line) : null;
    if (result && !result.collision && (!row || row.reviewers.length === 0)) {
      problems.push(`specs/project.md:${result.line}: ${project.architecture.folder}/ holds the architecture docs, but its Owners row (\`${result.pattern}\`) has no reviewers; give it reviewers (such as @org/architects), so a person approves each change to the design`);
    }
  }
  for (const rule of RULE_FILES) {
    const result = resolveOwner(rule.sample, project.owners);
    if (!result) {
      problems.push(`specs/project.md: ${rule.pattern} holds rules, but no Owners row covers it; add a row for it with reviewers, so nobody loosens a rule in their own pull request`);
      continue;
    }
    if (result.collision) continue;
    const row = project.owners.find((candidate) => candidate.line === result.line);
    if (!row || row.reviewers.length === 0) {
      problems.push(`specs/project.md:${result.line}: ${rule.pattern} holds rules, but its Owners row (\`${result.pattern}\`) has no reviewers; give it its own row with reviewers, so nobody loosens a rule in their own pull request`);
    }
  }
  return problems;
}

/**
 * The "## Branches" section: where pull requests go and which branches
 * agents never push to. Without it: main, and main and master protected.
 *   - Pull requests go to: `dev`
 *   - Protected: `main`, `dev`
 */
export function parseBranches(text) {
  const found = section(text, "Branches");
  const items = found ? bullets(found.lines, found.firstLine) : [];
  const value = (label) => items.find((item) => item.text.toLowerCase().startsWith(label))?.text.split(":").slice(1).join(":") ?? null;
  const base = value("pull requests go to") ? patternsIn(value("pull requests go to"))[0] ?? "main" : "main";
  const listed = value("protected") ? patternsIn(value("protected")) : [];
  return { base, protected: [...new Set(["main", "master", base, ...listed])] };
}

/**
 * The owner of one repo-relative path. Returns { owner, kind, pattern, line },
 * { collision: [rows] } when two equally specific rows match, or null.
 */
export function resolveOwner(filePath, owners) {
  const candidates = [];
  for (const row of owners) {
    for (const matcher of row.matchers) {
      if (matcher.test(filePath)) candidates.push({ row, matcher });
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => compareSpecificity(b.matcher.specificity, a.matcher.specificity));
  const best = candidates[0];
  const tied = candidates.filter(
    (candidate) =>
      candidate.row !== best.row && compareSpecificity(candidate.matcher.specificity, best.matcher.specificity) === 0,
  );
  if (tied.length > 0) {
    return { collision: [best, ...tied].map(({ row, matcher }) => ({ pattern: matcher.pattern, owner: row.owner, line: row.line })) };
  }
  return { owner: best.row.owner, kind: best.row.kind, pattern: best.matcher.pattern, line: best.row.line, candidates };
}

/** The high-impact areas whose paths match a repo-relative path. */
export function impactAreas(filePath, highImpact) {
  return highImpact.filter((area) => area.matchers.some((matcher) => matcher.test(filePath))).map((area) => area.area);
}

const IGNORED_DIRS = new Set([".git", "node_modules", ".next", "dist", "build", "coverage", ".turbo", ".venv", "__pycache__"]);

/** Every file in the repo: git's view when it is a git repo, else a walk. */
export function listFiles(root) {
  if (existsSync(path.join(root, ".git"))) {
    try {
      const out = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { cwd: root, encoding: "utf8" });
      return out.split("\n").filter(Boolean).filter((file) => !file.startsWith(".claude/worktrees/")).sort();
    } catch {
      // Not a usable git repo; fall back to walking.
    }
  }
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (IGNORED_DIRS.has(name)) continue;
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else files.push(rel(root, full));
    }
  };
  walk(root);
  return files.sort();
}

const ROMAN = /^(?:M{0,3})(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;

export function loadConstitution(root) {
  const file = path.join(root, "specs", "constitution.md");
  const problems = [];
  if (!existsSync(file)) return { articles: [], problems: [`${rel(root, file)}: missing`] };
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  const versionLine = lines.findIndex((line) => line.includes("**Version**"));
  let version = null;
  let ratified = null;
  let amended = null;
  if (versionLine === -1) {
    problems.push(`${rel(root, file)}: no "**Version**: x.y.z | **Ratified**: ... | **Last Amended**: ..." line`);
  } else {
    const line = lines[versionLine];
    version = line.match(/\*\*Version\*\*:\s*(\d+\.\d+\.\d+)/)?.[1] ?? null;
    ratified = line.match(/\*\*Ratified\*\*:\s*([\w-]+)/)?.[1] ?? null;
    amended = line.match(/\*\*Last Amended\*\*:\s*([\w-]+)/)?.[1] ?? null;
    const where = `${rel(root, file)}:${versionLine + 1}`;
    if (!version) problems.push(`${where}: Version is not x.y.z`);
    if (!ratified || !/^(\d{4}-\d{2}-\d{2}|pending)$/.test(ratified)) problems.push(`${where}: Ratified is not a date (YYYY-MM-DD) or "pending"`);
    if (!amended || !/^(\d{4}-\d{2}-\d{2}|pending)$/.test(amended)) problems.push(`${where}: Last Amended is not a date (YYYY-MM-DD) or "pending"`);
  }

  const articles = [];
  lines.forEach((line, i) => {
    const match = line.match(/^### ([IVXLCDM]+)\. (.+)$/);
    if (!match || !ROMAN.test(match[1])) return;
    articles.push({ roman: match[1], name: match[2].trim(), line: i + 1, number: romanToNumber(match[1]) });
  });
  articles.forEach((article, i) => {
    const end = articles[i + 1]?.line ?? lines.length;
    const body = lines.slice(article.line, end - 1).join("\n");
    article.checkedBy = /\*\*Checked by:\*\*\s*\S/.test(body);
    if (!article.checkedBy) problems.push(`${rel(root, file)}:${article.line}: article ${article.roman} has no "**Checked by:**"; a principle nobody can check is a wish`);
    if (article.number !== i + 1) problems.push(`${rel(root, file)}:${article.line}: article ${article.roman} is out of order`);
  });
  if (articles.length === 0) problems.push(`${rel(root, file)}: no articles ("### I. <name>")`);
  return { version, ratified, amended, articles, problems, file };
}

export function numberToRoman(number) {
  const pairs = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let out = "";
  for (const [value, letters] of pairs) {
    while (number >= value) {
      out += letters;
      number -= value;
    }
  }
  return out;
}

export function romanToNumber(roman) {
  const values = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let i = 0; i < roman.length; i++) {
    const value = values[roman[i]];
    const next = values[roman[i + 1]] ?? 0;
    total += value < next ? -value : value;
  }
  return total;
}

export function loadState(root) {
  const file = path.join(root, "specs", "state.md");
  const problems = [];
  if (!existsSync(file)) return { now: [], problems: [`${rel(root, file)}: missing`] };
  const text = readFileSync(file, "utf8");
  const updated = text.match(/^Updated:\s*(\d{4}-\d{2}-\d{2})\s*$/m)?.[1] ?? null;
  if (!updated) problems.push(`${rel(root, file)}: no "Updated: YYYY-MM-DD" line`);
  const nowTable = sectionTable(text, "Now");
  if (!nowTable) problems.push(`${rel(root, file)}: no "## Now" table`);
  const now = (nowTable?.rows ?? [])
    .map((row) => ({ change: unquote(row.cells[0] ?? ""), tier: row.cells[1], step: row.cells[2], waitingOn: row.cells[3], line: row.line }))
    .filter((row) => row.change);
  const lineCount = text.trimEnd().split("\n").length;
  if (lineCount > 50) problems.push(`${rel(root, file)}: ${lineCount} lines; keep it near 40 (pointers, not history)`);
  return { updated, now, problems, file };
}

export function rel(root, file) {
  return path.relative(root, file).split(path.sep).join("/");
}
