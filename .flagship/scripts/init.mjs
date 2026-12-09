#!/usr/bin/env node
// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// The mechanical half of /flagship:init.
//
//   node init.mjs --detect [--root <dir>]
//       Prints JSON: what was found, and a draft answers object for the
//       skill to confirm with the owner.
//   node init.mjs --write <answers.json> [--root <dir>] [--dry-run]
//       Writes the files from the answers. Never replaces an existing
//       AGENTS.md, spec file or PR template: it reports them and saves the
//       proposed text in a temp folder for the skill to merge. Merges both
//       settings files, keeping every existing key.
//
// Exit 0: done. 1: problems in the answers. 2: usage error.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listFiles, loadProject as loadProjectText, ROLES, KINDS, PROFILES, RULE_FILES, DEPLOYMENT_TYPES, DEFAULT_SECURITY_AREAS } from "./lib/project.mjs";
import { addPack, packsDir } from "./packs.mjs";
import { generate as generateCodeowners } from "./codeowners.mjs";
import { detect as detectBranches } from "./branches.mjs";
import { DEFAULT_DATA_FILES } from "./lib/scan.mjs";
import { compile } from "./lib/glob.mjs";
import { denyEntries, writeLedger } from "./lib/settings.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MARKETPLACE = { flagship: { source: { source: "github", repo: "mrmushfiq/flagship" } } };

function main(argv) {
  const args = [...argv];
  const rootFlag = takeOption(args, "--root");
  const root = path.resolve(rootFlag ?? process.cwd());
  if (args[0] === "--detect" && args.length === 1) {
    console.log(JSON.stringify(detect(root), null, 2));
    return 0;
  }
  if (args[0] === "--write" && args[1]) {
    const dryRun = args.includes("--dry-run");
    const answers = JSON.parse(readFileSync(args[1], "utf8"));
    return write(root, answers, { dryRun });
  }
  console.error("usage: init.mjs --detect [--root <dir>] | --write <answers.json> [--root <dir>] [--dry-run]");
  return 2;
}

// ---------------------------------------------------------------- detect

const CLIENT_DIRS = ["src/components", "src/app", "src/pages", "src/routes", "src/styles", "app", "pages", "components", "client", "web", "frontend", "public", "styles"];
const SERVER_DIRS = ["src/server", "src/api", "server", "api", "backend"];
const DATA_DIRS = ["db", "src/db", "src/lib/db", "drizzle", "prisma", "migrations", "alembic", "supabase/migrations"];
const INFRA_DIRS = ["infra", "terraform", "k8s", "helm", "pulumi", "deploy", ".circleci"];
const TEST_DIRS = ["e2e", "tests/e2e", "cypress", "playwright"];
const ROUTE_FILE = /(^|\/)route\.(ts|js|mjs|tsx|jsx)$/;

const TRIGGERS = {
  "Data model": "schema change, migration, changes to a stored shape or a shared type",
  "Auth and security": "permissions, sessions, CSP or security headers, secrets handling",
  Money: "prices, charges, rounding, tax",
  "Patient data": "new patient fields; logging, exporting or downloading patient data; sending it to a third party; a new screen or endpoint that shows it",
  "Public contracts": "API request or response shape, webhooks, exported SDK types",
  "Infra and deploy": "deploy, CI, environment, runtime config",
  "User data leaving the device": "anything that sends user content to a server or third party",
  Dependencies: "any new dependency or major upgrade",
  "High-value surfaces": "flows the owner names as business-critical",
};

function detect(root) {
  const files = listFiles(root);
  const has = (p) => existsSync(path.join(root, p));
  const isDir = (p) => has(p) && statSync(path.join(root, p)).isDirectory();
  const pkg = readJson(path.join(root, "package.json"));
  const packages = workspacePackages(root, pkg, isDir);
  const deps = {};
  for (const manifest of [pkg, ...packages.map((dir) => readJson(path.join(root, dir, "package.json")))]) {
    Object.assign(deps, manifest?.dependencies ?? {}, manifest?.devDependencies ?? {});
  }
  const pyproject = has("pyproject.toml") ? readFileSync(path.join(root, "pyproject.toml"), "utf8") : "";
  const requirements = has("requirements.txt") ? readFileSync(path.join(root, "requirements.txt"), "utf8") : "";
  const python = pyproject + "\n" + requirements;

  const packageManager = has("pnpm-lock.yaml")
    ? "pnpm"
    : has("yarn.lock")
      ? "yarn"
      : has("bun.lockb") || has("bun.lock")
        ? "bun"
        : has("package-lock.json") || pkg
          ? "npm"
          : null;
  const frameworks = [
    ["next", "Next.js"], ["react", "React"], ["vue", "Vue"], ["nuxt", "Nuxt"], ["svelte", "Svelte"], ["@sveltejs/kit", "SvelteKit"],
    ["astro", "Astro"], ["@remix-run/react", "Remix"], ["express", "Express"], ["fastify", "Fastify"], ["hono", "Hono"], ["@nestjs/core", "NestJS"],
    ["prisma", "Prisma"], ["@prisma/client", "Prisma"], ["drizzle-orm", "Drizzle"], ["typescript", "TypeScript"], ["tailwindcss", "Tailwind CSS"],
  ]
    .filter(([dep]) => dep in deps)
    .map(([, name]) => name);
  for (const [word, name] of [["django", "Django"], ["flask", "Flask"], ["fastapi", "FastAPI"], ["sqlalchemy", "SQLAlchemy"]]) {
    if (new RegExp(`\\b${word}\\b`, "i").test(python)) frameworks.push(name);
  }
  if (has("go.mod")) frameworks.push("Go");
  const testRunners = [["vitest", "Vitest"], ["jest", "Jest"], ["@playwright/test", "Playwright"], ["cypress", "Cypress"], ["mocha", "Mocha"]]
    .filter(([dep]) => dep in deps)
    .map(([, name]) => name);
  if (/\bpytest\b/.test(python)) testRunners.push("pytest");
  const ci = files.filter((file) => file.startsWith(".github/workflows/") || file === ".gitlab-ci.yml" || file.startsWith(".circleci/"));
  const docker = files.filter((file) => /(^|\/)(Dockerfile[^/]*|docker-compose[^/]*\.ya?ml|compose\.ya?ml)$/.test(file));
  const iac = INFRA_DIRS.filter(isDir);

  const rows = [];
  const add = (patterns, owner, kind, why) => {
    if (patterns.length === 0) return;
    rows.push({ patterns, owner, kind, why });
  };
  for (const dir of CLIENT_DIRS.filter(isDir)) add([`${dir}/**`], "frontend-engineer", "client", "client folder");
  for (const dir of ["src/app", "app"].filter(isDir)) {
    const routes = files.filter((file) => file.startsWith(`${dir}/`) && ROUTE_FILE.test(file));
    const extensions = [...new Set(routes.map((file) => file.split(".").pop()))];
    if (extensions.length > 0) add(extensions.map((ext) => `${dir}/**/route.${ext}`), "backend-engineer", "server", "route handlers inside the app folder");
    if (isDir(`${dir}/api`)) add([`${dir}/api/**`], "backend-engineer", "server", "API routes");
  }
  if (isDir("src/pages/api")) add(["src/pages/api/**"], "backend-engineer", "server", "API routes");
  for (const dir of SERVER_DIRS.filter(isDir)) add([`${dir}/**`], "backend-engineer", "server", "server folder");
  const dataDirs = DATA_DIRS.filter(isDir);
  add(dataDirs.map((dir) => `${dir}/**`), "backend-engineer", "data", "schema and migrations");
  const infraPatterns = [
    ...(docker.some((file) => /Dockerfile/.test(file)) ? ["Dockerfile*"] : []),
    ...(docker.some((file) => /compose/.test(file)) ? ["docker-compose*.yml", "compose*.yml"].filter((p) => docker.some((file) => compile(p).test(file))) : []),
    ...(ci.some((file) => file.startsWith(".github/workflows/")) ? [".github/workflows/**"] : []),
    ...(has(".gitlab-ci.yml") ? [".gitlab-ci.yml"] : []),
    ...iac.map((dir) => `${dir}/**`),
  ];
  add(infraPatterns, "backend-engineer", "infra", "Docker, CI and infrastructure as code");
  for (const pkgDir of packages) {
    if (rows.some((row) => row.patterns.includes(`${pkgDir}/**`))) continue;
    const name = path.basename(pkgDir);
    if (/^(web|ui|frontend|client|app|site|www|mobile|docs-site)$/.test(name)) add([`${pkgDir}/**`], "frontend-engineer", "client", "workspace package");
    else if (/^(api|server|backend|worker|workers|functions|jobs)$/.test(name)) add([`${pkgDir}/**`], "backend-engineer", "server", "workspace package");
    else if (/^(db|database|prisma|data)$/.test(name)) add([`${pkgDir}/**`], "backend-engineer", "data", "workspace package");
    else add([`${pkgDir}/**`], null, "shared", "workspace package: a shared package needs an owner you choose");
  }
  const testDirs = TEST_DIRS.filter(isDir);
  add(testDirs.map((dir) => `${dir}/**`), "qa-engineer", "tests", "end-to-end tests");
  add([...(isDir("docs") ? ["docs/**"] : []), "*.md"], "planner", "docs", "docs");
  add(["specs/**"], "planner", "specs", "specs (written by init)");
  // init itself writes .claude/settings.json, .github/copilot/settings.json,
  // the PR template, the CI workflow and .flagship/scripts/, so those
  // folders get an owner even before they exist.
  const hidden = [...new Set([...topLevelDirs(root).filter((dir) => dir.startsWith(".") && dir !== ".git"), ".claude", ".github", ".flagship"])].sort();
  add(hidden.map((dir) => `${dir}/**`), "backend-engineer", "infra", "tool configuration, repository settings and templates");
  add(["/*"], "backend-engineer", "infra", "top-level files: package manifests, lockfiles and config");

  const owners = rows.map(({ patterns, owner, kind }) => ({ patterns, owner, kind }));
  const unassigned = unassignedGroups(files, owners);

  const highImpact = detectHighImpact({ files, isDir, dataDirs, infraPatterns, rows });
  const commands = detectCommands({ pkg, packageManager, has, python, deps });
  const existing = {
    agentsMd: has("AGENTS.md"),
    claudeMd: has("CLAUDE.md"),
    claudeSettings: has(".claude/settings.json"),
    copilotSettings: has(".github/copilot/settings.json"),
    specs: has("specs/README.md") || has("specs/project.md"),
    prTemplate: has(".github/PULL_REQUEST_TEMPLATE.md") || has(".github/pull_request_template.md"),
    codeowners: has(".github/CODEOWNERS") || has("CODEOWNERS") || has("docs/CODEOWNERS"),
    ruleFiles: files.filter((file) => /^(\.cursor\/rules\/|\.claude\/rules\/|\.github\/instructions\/)|^\.github\/copilot-instructions\.md$|^\.cursorrules$|^CONTRIBUTING\.md$/.test(file)),
    handoffDocs: files.filter((file) => /(handoff|hand-off|status|todo|roadmap)[^/]*\.md$/i.test(file) && !file.startsWith("specs/")),
  };

  const branches = detectBranches(root);
  const architecture = detectArchitecture(root, files);
  return {
    root,
    packageManager,
    frameworks: [...new Set(frameworks)],
    testRunners,
    ci,
    docker,
    iac,
    packages,
    existing,
    unassigned,
    questions: [
      ...owners.filter((row) => !row.owner).map((row) => `Who owns ${row.patterns.join(", ")} (shared)?`),
      ...unassigned.map((group) => `Who owns ${group.pattern} (${group.files} files no row covers)?`),
      ...commands.unsure.map((name) => `What is the ${name} command?`),
      ...(branches.question ? [branches.question] : []),
    ],
    answers: {
      project: pkg?.name ?? path.basename(root),
      product: pkg?.description ?? "",
      stack: stackLines(frameworks, testRunners, packageManager, docker, ci),
      commands: commands.found,
      owners,
      highImpact,
      ownerOnly: [],
      secretFiles: [".env", ".env.local"],
      copySources: [],
      capabilities: [],
      roleNotes: {},
      areaRules: [],
      ci: true,
      branches: { base: branches.base, protected: branches.protected },
      profile: "standard",
      ruleReviewers: [],
      sensitive: { patient: null, allowed: [], dataFiles: DEFAULT_DATA_FILES },
      approvedModels: [],
      architecture,
    },
  };
}

const DECISION_DIRS = ["docs/decisions", "docs/adr", "docs/adrs", "doc/adr", "adr", "docs/architecture/decisions"];
const DESIGN_DOC = /(^|\/)(architecture|design|arch)[^/]*\.md$|^(docs?|doc)\/(architecture|design|arch)\//i;

/**
 * Design docs already in the repo, to register in place: the usual names
 * and folders, and any Markdown file with a mermaid diagram. Docs in the
 * folder are current; docs elsewhere start as reference, and the skill
 * asks the owner which are current. An empty repo gets a starter overview.
 */
function detectArchitecture(root, files) {
  const folder = "docs/architecture";
  const decisions = DECISION_DIRS.find((dir) => files.some((file) => file.startsWith(`${dir}/`))) ?? "docs/decisions";
  const skip = (file) => /^(specs|node_modules|\.github|\.claude|\.flagship|\.agents|\.codex)\//.test(file) || /(^|\/)(CHANGELOG|README|CONTRIBUTING|LICENSE|AGENTS|CLAUDE)\.md$/i.test(file);
  const markdown = files.filter((file) => file.endsWith(".md") && !skip(file) && !file.startsWith(`${decisions}/`));
  const hasMermaid = (file) => {
    try {
      const full = path.join(root, file);
      return statSync(full).size < 1024 * 1024 && /^```mermaid\b/m.test(readFileSync(full, "utf8"));
    } catch {
      return false;
    }
  };
  const found = markdown.filter((file) => DESIGN_DOC.test(file) || hasMermaid(file));
  const title = (file) => {
    try {
      return readFileSync(path.join(root, file), "utf8").match(/^# (.+)$/m)?.[1].trim() ?? "";
    } catch {
      return "";
    }
  };
  const docs = found.filter((file) => !file.startsWith(`${folder}/`)).map((file) => ({ path: file, covers: title(file), status: "reference" }));
  const inFolder = found.filter((file) => file.startsWith(`${folder}/`));
  return { folder, decisions, docs, reviewers: [], overview: found.length === 0, found: inFolder };
}

function detectHighImpact({ files, isDir, dataDirs, infraPatterns, rows }) {
  const dirsNamed = (regex) => {
    const found = new Set();
    for (const file of files) {
      const parts = file.split("/");
      for (let i = 0; i < Math.min(parts.length - 1, 4); i++) {
        if (regex.test(parts[i])) {
          found.add(parts.slice(0, i + 1).join("/") + "/**");
          break;
        }
      }
    }
    return [...found].filter((pattern) => !pattern.startsWith("node_modules"));
  };
  const auth = [...dirsNamed(/^(auth|security|permissions)$/), ...files.filter((file) => /^(src\/)?middleware\.(ts|js)$/.test(file))];
  const billing = dirsNamed(/^(billing|payments?|stripe|checkout|subscriptions?)$/);
  const patient = dirsNamed(/^(patients?|phi|pii|ehr|emr|fhir|hl7|clinical|charts?|encounters?)$/);
  const contracts = rows.filter((row) => row.kind === "server" && row.why === "API routes").flatMap((row) => row.patterns);
  contracts.push(...files.filter((file) => /(^|\/)openapi[^/]*\.(ya?ml|json)$/.test(file)));
  if (isDir("apps/api")) contracts.push("apps/api/**");
  const area = (name, paths, selected) => ({ area: name, paths: [...new Set(paths)], triggers: TRIGGERS[name], selected });
  return [
    area("Data model", dataDirs.map((dir) => `${dir}/**`), true),
    area("Auth and security", auth, true),
    area("Money", billing, billing.length > 0),
    area("Patient data", patient, patient.length > 0),
    area("Public contracts", contracts, true),
    area("Infra and deploy", infraPatterns, true),
    area("User data leaving the device", [], true),
    area("Dependencies", [], true),
    area("High-value surfaces", [], false),
  ];
}

function detectCommands({ pkg, packageManager, has, python, deps }) {
  const found = { install: "", typecheck: "", lint: "", unit: "", build: "", browser: "" };
  const scripts = pkg?.scripts ?? {};
  if (packageManager) {
    const runner = { npm: "npm run", pnpm: "pnpm", yarn: "yarn", bun: "bun run" }[packageManager];
    found.install = { npm: has("package-lock.json") ? "npm ci" : "npm install", pnpm: "pnpm install --frozen-lockfile", yarn: "yarn install --immutable", bun: "bun install --frozen-lockfile" }[packageManager];
    const script = (...names) => names.find((name) => name in scripts);
    const typecheck = script("typecheck", "type-check", "tsc", "check-types");
    found.typecheck = typecheck ? `${runner} ${typecheck}` : has("tsconfig.json") ? "npx tsc --noEmit" : "";
    const lint = script("lint");
    found.lint = lint ? `${runner} ${lint}` : "";
    const unit = script("test:unit", "test");
    found.unit = unit ? (unit === "test" && packageManager === "npm" ? "npm test" : `${runner} ${unit}`) : "";
    const build = script("build");
    found.build = build ? `${runner} ${build}` : "";
    const browser = script("test:e2e", "e2e", "test:browser");
    found.browser = browser
      ? `${runner} ${browser}`
      : "@playwright/test" in deps
        ? "npx playwright test"
        : "cypress" in deps
          ? "npx cypress run"
          : "";
  } else if (python.trim()) {
    found.install = has("uv.lock") ? "uv sync" : has("poetry.lock") ? "poetry install" : "pip install -r requirements.txt";
    found.typecheck = /\bmypy\b/.test(python) ? "mypy ." : /\bpyright\b/.test(python) ? "pyright" : "";
    found.lint = /\bruff\b/.test(python) ? "ruff check ." : /\bflake8\b/.test(python) ? "flake8" : "";
    found.unit = /\bpytest\b/.test(python) ? "pytest" : "";
  } else if (has("go.mod")) {
    Object.assign(found, { install: "go mod download", typecheck: "go vet ./...", lint: "", unit: "go test ./...", build: "go build ./..." });
  }
  const unsure = Object.entries(found)
    .filter(([name, value]) => !value && name !== "browser")
    .map(([name]) => name);
  return { found, unsure };
}

function stackLines(frameworks, testRunners, packageManager, docker, ci) {
  const lines = [];
  if (frameworks.length > 0) lines.push(frameworks.join(", "));
  if (testRunners.length > 0) lines.push(`Tests: ${testRunners.join(", ")}`);
  if (packageManager) lines.push(`Package manager: ${packageManager}`);
  if (docker.length > 0) lines.push("Docker");
  if (ci.length > 0) lines.push(`CI: ${ci.some((file) => file.startsWith(".github/")) ? "GitHub Actions" : ci[0]}`);
  return lines;
}

function workspacePackages(root, pkg, isDir) {
  let globs = Array.isArray(pkg?.workspaces) ? pkg.workspaces : pkg?.workspaces?.packages ?? [];
  const pnpm = path.join(root, "pnpm-workspace.yaml");
  if (existsSync(pnpm)) {
    globs = [...globs, ...[...readFileSync(pnpm, "utf8").matchAll(/^\s*-\s*['"]?([^'"\n]+)['"]?\s*$/gm)].map((m) => m[1])];
  }
  const dirs = [];
  for (const glob of globs) {
    if (glob.startsWith("!")) continue;
    if (glob.endsWith("/*")) {
      const parent = glob.slice(0, -2);
      if (!isDir(parent)) continue;
      for (const name of readdirSync(path.join(root, parent)).sort()) {
        if (isDir(`${parent}/${name}`)) dirs.push(`${parent}/${name}`);
      }
    } else if (isDir(glob)) {
      dirs.push(glob.replace(/\/$/, ""));
    }
  }
  return dirs;
}

function topLevelDirs(root) {
  return readdirSync(root)
    .filter((name) => statSync(path.join(root, name)).isDirectory() && name !== "node_modules")
    .sort();
}

/** Files no row covers, grouped by folder so the owner assigns a folder at a time. */
function unassignedGroups(files, owners) {
  const matchers = owners.flatMap((row) => row.patterns.map(compile));
  const covered = (file) => matchers.some((matcher) => matcher.test(file));
  const prefixes = owners.flatMap((row) => row.patterns).map((pattern) => pattern.split("/")[0]);
  const groups = new Map();
  for (const file of files) {
    if (covered(file)) continue;
    const parts = file.split("/");
    const depth = prefixes.includes(parts[0]) && parts.length > 2 ? 2 : 1;
    const key = parts.slice(0, depth).join("/");
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  return [...groups].map(([dir, count]) => ({ pattern: `${dir}/**`, files: count }));
}

// ---------------------------------------------------------------- write

function write(root, answers, { dryRun }) {
  const problems = validate(answers);
  if (problems.length > 0) {
    for (const problem of problems) console.log(problem);
    return 1;
  }
  const date = answers.date ?? new Date().toISOString().slice(0, 10);
  const templates = templateDir(root);
  const fill = (file, values) => render(readFileSync(path.join(templates, file), "utf8"), values);
  const proposedDir = dryRun ? null : mkdtempSync(path.join(tmpdir(), "flagship-proposed-"));
  const actions = [];

  const writeNew = (target, text, { onlyIfMissing = false } = {}) => {
    const full = path.join(root, target);
    if (existsSync(full)) {
      if (readFileSync(full, "utf8") === text) return actions.push(`same   ${target}`);
      if (onlyIfMissing) return actions.push(`keep   ${target} (exists)`);
      if (proposedDir) {
        const proposed = path.join(proposedDir, target);
        mkdirSync(path.dirname(proposed), { recursive: true });
        writeFileSync(proposed, text);
        return actions.push(`keep   ${target} (exists; merge the proposed text from ${proposed})`);
      }
      return actions.push(`keep   ${target} (exists; a proposed version will be saved to merge)`);
    }
    actions.push(`create ${target}`);
    if (!dryRun) {
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, text);
    }
  };

  const commands = answers.commands ?? {};
  const commandRows = [
    ["Install", commands.install],
    ["Typecheck", commands.typecheck],
    ["Lint", commands.lint],
    ["Unit tests", commands.unit],
    ["Build", commands.build],
    ["Browser tests", commands.browser],
  ].filter(([, command]) => command);
  const fullCheck =
    answers.fullCheck ??
    [commands.typecheck && "typecheck", commands.lint && "lint", commands.unit && "unit tests", commands.build && "build", commands.browser && "then the browser tests the change can affect"]
      .filter(Boolean)
      .join(", ");
  const secretFiles = (answers.secretFiles ?? [".env"]).map((file) => `\`${file}\``).join(", ");
  const base = answers.branches?.base ?? "main";
  const protectedBranches = protectedList(answers);

  writeNew(
    "AGENTS.md",
    fill("AGENTS.md.tmpl", {
      project: answers.project,
      product: answers.product || "<What the product is, in one or two lines.>",
      stack: (answers.stack ?? []).map((line) => `- ${line}`).join("\n") || "- <one line per layer>",
      commands: commandRows.map(([name, command]) => `| ${name} | \`${command}\` |`).join("\n") || "| <check> | `<command>` |",
      fullCheck: fullCheck || "<the checks, in order>",
      portRange: answers.portRange ?? "3100 to 3199",
      base,
      protectedList: protectedBranches.map((name) => `\`${name}\``).join(", ").replace(/, ([^,]+)$/, " or $1"),
      secretFiles: `${secretFiles} or any other \`.env*\` file except \`.env.example\``,
      architectureFolder: architectureAnswers(answers).folder,
      ownerOnlyLine: (answers.ownerOnly ?? []).length > 0 ? `- Owner-only commands, never run by an agent: ${answers.ownerOnly.map((c) => `\`${c}\``).join(", ")}.` : "",
    }).replace(/\n{3,}/g, "\n\n"),
  );

  const claudeMd = path.join(root, "CLAUDE.md");
  if (!existsSync(claudeMd)) {
    writeNew("CLAUDE.md", fill("CLAUDE.md.tmpl", {}));
  } else if (!readFileSync(claudeMd, "utf8").split("\n").some((line) => line.trim() === "@AGENTS.md")) {
    actions.push("change CLAUDE.md (add @AGENTS.md as the first line)");
    if (!dryRun) writeFileSync(claudeMd, "@AGENTS.md\n\n" + readFileSync(claudeMd, "utf8"));
  } else {
    actions.push("same   CLAUDE.md (already imports @AGENTS.md)");
  }

  const profile = answers.profile ?? "standard";
  const architecture = architectureAnswers(answers);
  writeNew("specs/README.md", fill("specs/README.md", { capabilities: list(answers.capabilities, "none yet") }));
  writeNew(
    "specs/project.md",
    fill("specs/project.md", {
      project: answers.project,
      profile,
      base,
      protected: protectedBranches.map((name) => `\`${name}\``).join(", "),
      owners: ownerRows(answers, profile)
        .map((row) => `| ${row.patterns.map((p) => `\`${p}\``).join(", ")} | ${row.owner} | ${row.kind} | ${(row.reviewers ?? []).join(" ")} |`)
        .join("\n"),
      highImpact: (answers.highImpact ?? [])
        .filter((area) => area.selected !== false)
        .map((area) => `| ${area.area} | ${(area.paths ?? []).map((p) => `\`${p}\``).join(", ")} | ${area.triggers ?? ""} | ${(area.reviewers ?? []).join(" ")} |`)
        .join("\n"),
      ownerOnly: bulletList(answers.ownerOnly, "(none yet)"),
      copySources: bulletList(answers.copySources, "(none yet: add the files or folders that hold user-facing strings)"),
      patientData: answers.sensitive?.patient ?? (profile === "regulated" ? "block" : "off"),
      allowed: (answers.sensitive?.allowed ?? []).map((p) => `\`${p}\``).join(", ") || "(none)",
      dataFiles: (answers.sensitive?.dataFiles ?? DEFAULT_DATA_FILES).map((p) => `\`${p}\``).join(", "),
      approvedModels: bulletList(answers.approvedModels, "(none: any model)"),
      deploymentRows: (answers.deployment ?? []).map((row) => `| ${row.paths.map((p) => `\`${p}\``).join(", ")} | \`${row.type}\` |`).join("\n"),
      securityAreas: (answers.securityAreas ?? DEFAULT_SECURITY_AREAS).join(", "),
      architectureFolder: architecture.folder,
      decisionsFolder: architecture.decisions,
      architectureRows: architecture.docs.map((doc) => `| \`${doc.path}\` | ${doc.covers ?? ""} | ${doc.status} |`).join("\n"),
      roleNotes:
        Object.entries(answers.roleNotes ?? {})
          .map(([role, notes]) => `### ${role}\n${notes.map((note) => `- ${note}`).join("\n")}`)
          .join("\n\n") || "(none yet: add notes under a `### <role>` heading)",
    }),
  );
  // The regulated profile starts with the HIPAA and SOC 2 packs unless the
  // answers name others (an empty list for none).
  const packs = answers.packs ?? (profile === "regulated" ? ["hipaa-security", "soc2-change"] : []);
  let constitution = answers.constitution ?? fill("specs/constitution.md", { project: answers.project });
  for (const name of packs) constitution = addPack(constitution, readFileSync(path.join(templates, "packs", `${name}.md`), "utf8")) ?? constitution;
  writeNew("specs/constitution.md", constitution);
  // The security checklists: always in the regulated profile, and whenever
  // the answers give deployment types.
  if (profile === "regulated" || (answers.deployment ?? []).length > 0) {
    for (const name of ["README.md", "hipaa.md", "internal.md", "cloud.md", "public.md"]) writeNew(`specs/security/${name}`, fill(`specs/security/${name}`, {}));
  }
  writeNew(
    "specs/state.md",
    answers.stateText ??
      fill("specs/state.md", {
        date,
        next: (answers.next ?? []).map((item, i) => `${i + 1}. ${item}`).join("\n") || "- none yet",
        knownIssues: bulletList(answers.knownIssues, "- none", { raw: true }),
      }),
  );
  for (const name of ["proposal.md", "spec.md", "design.md", "tasks.md", "tasks-sliced.md", "copy.md", "design-ux.md"]) {
    writeNew(`specs/_templates/${name}`, fill(`specs/_templates/${name}`, {}));
  }
  writeNew("specs/recipes/README.md", fill("specs/recipes/README.md", {}));
  // A repo with no design docs starts with an overview to fill in; one
  // with docs keeps them where they are.
  if (architecture.overview && !listFiles(root).some((file) => file.startsWith(`${architecture.folder}/`) && file.endsWith(".md"))) {
    writeNew(`${architecture.folder}/overview.md`, fill("docs/architecture/overview.md", { project: answers.project, date, decisionsFolder: architecture.decisions }), { onlyIfMissing: true });
  }
  writeNew(`${architecture.decisions}/README.md`, fill("docs/decisions/README.md", {}), { onlyIfMissing: true });
  writeNew("specs/changes/archive/.gitkeep", "");
  const evidenceRows = [commands.typecheck, commands.lint, commands.unit, commands.build, commands.browser]
    .filter(Boolean)
    .map((command) => `| \`${command}\` | |`)
    .join("\n");
  const hasTemplate = existsSync(path.join(root, ".github/pull_request_template.md"));
  if (hasTemplate) actions.push("keep   .github/pull_request_template.md (exists)");
  else writeNew(".github/PULL_REQUEST_TEMPLATE.md", fill(".github/PULL_REQUEST_TEMPLATE.md", { evidenceRows: evidenceRows || "| <check> | |" }), { onlyIfMissing: true });

  for (const area of answers.areaRules ?? []) {
    writeNew(
      `${area.folder.replace(/\/$/, "")}/AGENTS.md`,
      fill("area-AGENTS.md.tmpl", { area: area.area ?? area.folder, rules: area.rules.map((rule) => `- ${rule}`).join("\n") }),
    );
  }

  if (answers.ci !== false) {
    writeNew(".github/workflows/flagship.yml", fill(".github/workflows/flagship.yml", {}));
    copyScripts(root, actions, dryRun);
  }
  // CODEOWNERS from the Reviewers just written. GitHub reads the first of
  // .github/, the root and docs/, so any existing one is kept.
  const existingOwners = [".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS"].find((file) => existsSync(path.join(root, file)));
  if (existingOwners) {
    actions.push(`keep   ${existingOwners} (exists; codeowners.mjs prints the proposed file to merge)`);
  } else if (!dryRun) {
    const { text } = generateCodeowners(loadProjectText(root));
    if (text) writeNew(".github/CODEOWNERS", text);
  } else if (ownerRows(answers, profile).some((row) => row.reviewers.length > 0) || (answers.highImpact ?? []).some((area) => (area.reviewers ?? []).length > 0)) {
    actions.push("create .github/CODEOWNERS (from the Reviewers)");
  }

  mergeJson(root, ".claude/settings.json", claudeSettings(answers), actions, dryRun);
  if (!dryRun) writeLedger(root, managedDeny(answers));
  mergeJson(root, ".github/copilot/settings.json", { extraKnownMarketplaces: MARKETPLACE, enabledPlugins: { "flagship@flagship": true } }, actions, dryRun);

  console.log(dryRun ? "Planned (dry run, nothing written):" : "Done:");
  for (const action of actions) console.log(`  ${action}`);
  if (!dryRun && answers.ci !== false) {
    console.log("\nNext, for a repo admin: make the gate and the reviewers binding with branch protection.");
    console.log("Print the exact command with: node .flagship/scripts/codeowners.mjs --protection");
  }
  if (!dryRun && (answers.deployment ?? []).some((row) => row.type === "internal-cloud")) {
    console.log("\nFor internal-cloud infrastructure, consider adding Checkov (https://www.checkov.io) to CI: it checks Terraform, CloudFormation and Bicep against cloud security rules, beyond the gate's internet-exposure check.");
  }
  return 0;
}

/** main, master, the base and any other protected branch, in that order. */
function protectedList(answers) {
  return [...new Set(["main", "master", answers.branches?.base ?? "main", ...(answers.branches?.protected ?? [])])];
}

/**
 * The Owners rows to write. The regulated profile gives each file that holds
 * rules its own row with the rule reviewers, so changing a rule needs a
 * person's approval.
 */
function ownerRows(answers, profile) {
  return withArchitectureRows(ruleRows(answers, profile), answers, profile);
}

/** The architecture answers, with defaults: the folder, the decisions folder, docs to register, reviewers. */
function architectureAnswers(answers) {
  const given = answers.architecture ?? {};
  const docs = (given.docs ?? []).filter((doc) => doc && doc.path);
  return {
    folder: (given.folder ?? "docs/architecture").replace(/\/+$/, ""),
    decisions: (given.decisions ?? "docs/decisions").replace(/\/+$/, ""),
    docs,
    reviewers: given.reviewers ?? [],
    overview: given.overview ?? !docs.some((doc) => doc.status === "current"),
  };
}

/**
 * The architecture folder and the decision records get rows of their own,
 * so they are owned even before they exist. With architecture reviewers
 * (in the regulated profile, the rule reviewers when none are named), so
 * does each current doc elsewhere.
 */
function withArchitectureRows(rows, answers, profile) {
  const architecture = architectureAnswers(answers);
  const reviewers = architecture.reviewers.length > 0 ? architecture.reviewers : profile === "regulated" ? answers.ruleReviewers ?? [] : [];
  const patterns = [`${architecture.folder}/**`, `${architecture.decisions}/**`];
  if (reviewers.length > 0) patterns.push(...architecture.docs.filter((doc) => doc.status === "current" && !doc.path.startsWith(`${architecture.folder}/`)).map((doc) => doc.path));
  const out = [...rows];
  for (const pattern of patterns) {
    const existing = out.find((row) => row.patterns.length === 1 && row.patterns[0] === pattern);
    if (existing) continue;
    out.push({ patterns: [pattern], owner: "planner", kind: "docs", reviewers });
  }
  return out;
}

function ruleRows(answers, profile) {
  let rows = answers.owners.map((row) => ({ ...row, reviewers: row.reviewers ?? [] }));
  const ruleReviewers = answers.ruleReviewers ?? [];
  if (profile !== "regulated" && ruleReviewers.length === 0) return rows;
  for (const rule of RULE_FILES) {
    const shared = rows.find((row) => row.patterns.includes(rule.pattern));
    if (shared && shared.patterns.length === 1 && shared.reviewers.length > 0) continue;
    // Take the pattern out of a shared row, so it gets reviewers of its own.
    if (shared) rows = rows.map((row) => (row === shared ? { ...row, patterns: row.patterns.filter((p) => p !== rule.pattern) } : row)).filter((row) => row.patterns.length > 0);
    const isSpec = rule.pattern.startsWith("specs/");
    rows.push({ patterns: [rule.pattern], owner: shared?.owner ?? (isSpec ? "planner" : "backend-engineer"), kind: shared?.kind ?? (isSpec ? "specs" : "infra"), reviewers: ruleReviewers });
  }
  return rows;
}

const COPY_NOTE = "// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.";

/** Copies the plugin's scripts to .flagship/scripts/, which the CI gate runs. */
function copyScripts(root, actions, dryRun) {
  const walk = (dir) =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      return statSync(full).isDirectory() ? walk(full) : name.endsWith(".mjs") ? [full] : [];
    });
  let changed = 0;
  let kept = 0;
  for (const full of walk(HERE)) {
    const relative = path.relative(HERE, full).split(path.sep).join("/");
    const target = path.join(root, ".flagship", "scripts", relative);
    const source = readFileSync(full, "utf8");
    const text = source.startsWith("#!") ? source.replace(/^(#!.*\n)/, `$1${COPY_NOTE}\n`) : `${COPY_NOTE}\n${source}`;
    if (existsSync(target)) {
      const current = readFileSync(target, "utf8");
      if (current === text) continue;
      if (!current.includes("flagship")) {
        kept++;
        continue;
      }
    }
    changed++;
    if (!dryRun) {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, text);
    }
  }
  actions.push(changed === 0 ? "same   .flagship/scripts/" : `copy   .flagship/scripts/ (${changed} files, for the CI gate)`);
  if (kept > 0) actions.push(`keep   ${kept} files in .flagship/scripts/ that Flagship didn't write`);
  // The constitution packs, so packs.mjs works from .flagship/scripts/ too.
  const packs = packsDir();
  if (packs && !dryRun) {
    for (const name of readdirSync(packs).filter((file) => file.endsWith(".md"))) {
      mkdirSync(path.join(root, ".flagship", "packs"), { recursive: true });
      writeFileSync(path.join(root, ".flagship", "packs", name), readFileSync(path.join(packs, name), "utf8"));
    }
  }
}

function validate(answers) {
  const problems = [];
  if (!answers.project) problems.push("answers: project is required");
  if (!Array.isArray(answers.owners) || answers.owners.length === 0) problems.push("answers: owners must list at least one row");
  for (const [i, row] of (answers.owners ?? []).entries()) {
    if (!Array.isArray(row.patterns) || row.patterns.length === 0) problems.push(`answers: owners[${i}] has no patterns`);
    if (!ROLES.includes(row.owner)) problems.push(`answers: owners[${i}] (${row.patterns?.join(", ")}) needs an owner role, got "${row.owner}"`);
    if (!KINDS.includes(row.kind)) problems.push(`answers: owners[${i}] kind "${row.kind}" is not one of ${KINDS.join(", ")}`);
  }
  if (answers.profile && !PROFILES.includes(answers.profile)) problems.push(`answers: profile "${answers.profile}" is not one of ${PROFILES.join(", ")}`);
  if (answers.profile === "regulated") {
    if ((answers.ruleReviewers ?? []).length === 0) problems.push("answers: the regulated profile needs ruleReviewers: the people or team (@org/team) who approve changes to the rule files");
    for (const area of (answers.highImpact ?? []).filter((item) => item.selected !== false)) {
      if ((area.reviewers ?? []).length === 0) problems.push(`answers: the regulated profile needs reviewers for the high-impact area "${area.area}"`);
    }
  }
  for (const [i, row] of (answers.deployment ?? []).entries()) {
    if (!Array.isArray(row.paths) || row.paths.length === 0) problems.push(`answers: deployment[${i}] has no paths`);
    if (!DEPLOYMENT_TYPES.includes(row.type)) problems.push(`answers: deployment[${i}] type "${row.type}" is not one of ${DEPLOYMENT_TYPES.join(", ")}`);
  }
  for (const name of answers.packs ?? []) {
    if (!existsSync(path.join(packsDir() ?? "", `${name}.md`))) problems.push(`answers: no constitution pack "${name}"`);
  }
  for (const area of answers.areaRules ?? []) {
    if (!area.folder || !Array.isArray(area.rules) || area.rules.length === 0) problems.push(`answers: areaRules entries need a folder and rules`);
  }
  for (const doc of answers.architecture?.docs ?? []) {
    if (!doc?.path) problems.push("answers: architecture docs need a path");
    else if (!["current", "reference"].includes(doc.status)) problems.push(`answers: architecture doc ${doc.path}: status "${doc.status}" must be current or reference`);
  }
  return problems;
}

function managedDeny(answers) {
  return denyEntries({ protectedBranches: protectedList(answers), ownerOnly: answers.ownerOnly ?? [] });
}

function claudeSettings(answers) {
  const commands = Object.values(answers.commands ?? {}).filter(Boolean);
  const secrets = answers.secretFiles ?? [".env", ".env.local"];
  return {
    permissions: {
      allow: [
        ...commands.map((command) => `Bash(${command}*)`),
        "Bash(git status*)", "Bash(git diff*)", "Bash(git log*)", "Bash(git show*)", "Bash(git fetch*)", "Bash(git branch*)",
        "Bash(git switch*)", "Bash(git checkout*)", "Bash(git worktree list*)", "Bash(git add*)", "Bash(git commit*)",
        "Bash(git push -u origin flagship/*)", "Bash(git push origin flagship/*)",
        "Bash(gh pr view*)", "Bash(gh pr diff*)", "Bash(gh pr list*)", "Bash(gh pr checks*)", "Bash(gh pr create*)",
        "Bash(gh run view*)", "Bash(gh run list*)", "Bash(lsof -ti tcp:*)", "Bash(rg *)",
        "Bash(node *flagship*/scripts/*)",
      ],
      ask: [
        "Bash(gh pr merge*)", "Bash(git push --force-with-lease*)", "Bash(git worktree remove*)",
        "Bash(npm install*)", "Bash(npm i *)", "Bash(pnpm add*)", "Bash(yarn add*)", "Bash(bun add*)", "Bash(pip install*)",
      ],
      deny: [
        // Named files only: a deny rule beats any allow, so "**/.env*" would
        // also block .env.example. The guard hook blocks every other .env*.
        ...secrets.flatMap((file) => [`Read(./${file})`, `Read(**/${file})`]),
        "Bash(cat .env*)",
        "Bash(git push --force *)", "Bash(git push -f *)",
        // Kept in step with specs/project.md by settings.mjs.
        ...managedDeny(answers),
      ],
    },
    extraKnownMarketplaces: MARKETPLACE,
    enabledPlugins: { "flagship@flagship": true },
  };
}

/** Adds what's missing; never changes or removes an existing value. */
function mergeJson(root, target, additions, actions, dryRun) {
  const full = path.join(root, target);
  const existing = existsSync(full) ? readJson(full) : {};
  if (existing === null) {
    actions.push(`skip   ${target} (not valid JSON; fix it and run init again)`);
    return;
  }
  const added = [];
  const merged = merge(existing, additions, "", added);
  if (added.length === 0) return actions.push(`same   ${target}`);
  actions.push(`${existsSync(full) ? "merge " : "create"} ${target}: adds ${added.length} entr${added.length === 1 ? "y" : "ies"}`);
  for (const entry of added) actions.push(`         + ${entry}`);
  if (!dryRun) {
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, JSON.stringify(merged, null, 2) + "\n");
  }
}

function merge(base, extra, prefix, added) {
  if (Array.isArray(base) && Array.isArray(extra)) {
    const out = [...base];
    for (const item of extra) {
      if (!out.some((existing) => JSON.stringify(existing) === JSON.stringify(item))) {
        out.push(item);
        added.push(`${prefix}: ${typeof item === "string" ? item : JSON.stringify(item)}`);
      }
    }
    return out;
  }
  if (isObject(base) && isObject(extra)) {
    const out = { ...base };
    for (const [key, value] of Object.entries(extra)) {
      const at = prefix ? `${prefix}.${key}` : key;
      if (!(key in out)) {
        out[key] = value;
        added.push(`${at}${isObject(value) || Array.isArray(value) ? "" : `: ${JSON.stringify(value)}`}`);
      } else {
        out[key] = merge(out[key], value, at, added);
      }
    }
    return out;
  }
  return base;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function render(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => (key in values ? values[key] : match));
}

function list(items, empty) {
  return items && items.length > 0 ? items.map((item) => `\`${item}\``).join(", ") : empty;
}

function bulletList(items, empty, { raw = false } = {}) {
  if (!items || items.length === 0) return empty;
  return items.map((item) => (raw ? `- ${item}` : `- \`${item}\``)).join("\n");
}

/** The templates: beside this script in the plugin, or in a vendored copy. */
function templateDir(root) {
  const candidates = [
    path.join(HERE, "..", "skills", "init", "templates"),
    path.join(root, ".claude", "skills", "flagship-init", "templates"),
    path.join(root, ".agents", "skills", "flagship-init", "templates"),
  ];
  const found = candidates.find((dir) => existsSync(path.join(dir, "specs", "README.md")));
  if (!found) throw new Error("init templates not found next to this script or in a vendored copy");
  return found;
}

function readJson(file) {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function takeOption(args, name) {
  const i = args.indexOf(name);
  if (i === -1) return null;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
}

process.exitCode = main(process.argv.slice(2));
