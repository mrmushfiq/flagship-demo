// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Content scanning: secrets and patient-like data in text an agent writes
// (the guard) or a pull request adds (scan.mjs, in the CI gate).
//
// Simple patterns, so the result is predictable and cheap. They catch the
// common formats, not every form of sensitive data: a name and an address
// in free text don't match. Human review covers the rest.
//
// Clearly fake values pass, so tests have a way to say "fake":
//   SSN 000-00-0000 (any 000-, 666- or 9xx- number), a Medicare number
//   starting with 0 (0AA0-AA0-AA00; real ones start 1 to 9), MRN 00000,
//   any date of birth in 1900 (1900-01-01).

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { compile } from "./glob.mjs";

export const SECRET_RULES = [
  { rule: "AWS access key", regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { rule: "AWS secret key", regex: /aws_secret_access_key\s*["']?\s*[:=]\s*["']?[A-Za-z0-9/+=]{40}\b/i },
  { rule: "GitHub token", regex: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/ },
  { rule: "Slack token", regex: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { rule: "private key", regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/ },
  { rule: "Google API key", regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { rule: "Anthropic API key", regex: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { rule: "OpenAI API key", regex: /\bsk-(?:proj-)?[A-Za-z0-9]{32,}\b/ },
  { rule: "live payment key", regex: /\b[rs]k_live_[0-9a-zA-Z]{20,}\b/ },
  { rule: "Azure storage key", regex: /\b(?:AccountKey|SharedAccessKey)=[A-Za-z0-9+/]{40,}={0,2}/ },
  { rule: "JSON web token", regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  {
    rule: "password in a connection string",
    regex: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"`]+:([^\s@/'"`]{3,})@[^\s'"`]+/i,
    // Placeholders and environment references are not secrets.
    keep: (match) => !/^(\$\{?\w+\}?|<[^>]*>|\*+|x+|password|pass|pwd|secret|changeme|example|test|%s|\{\w*\})$/i.test(match[1]),
  },
];

export const PATIENT_RULES = [
  { rule: "social security number", regex: /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/ },
  {
    rule: "Medicare number (MBI)",
    regex: /\b[1-9][AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y]{2}\d{2}\b/,
  },
  {
    rule: "medical record number",
    regex: /\b(?:MRN|medical[ _]record[ _](?:number|no\.?|num|#))["']?\s*[:#=]?\s*["']?([A-Z0-9-]*\d{5,})/i,
    keep: (match) => /[1-9]/.test(match[1]),
  },
  {
    rule: "date of birth",
    regex: /\b(?:DOB|date[ _]?of[ _]?birth|birth[ _]?date)["']?\s*[:=]\s*["']?(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})/i,
    keep: (match) => ![match[1], match[3]].includes("1900"),
  },
];

/** Log lines that name patient fields: flagged for a reviewer, never blocked. */
export const LOG_RULE = {
  rule: "patient field in a log line",
  regex:
    /\b(?:console\.(?:log|info|warn|error|debug)|logger\.\w+|log\.(?:info|warn|warning|error|debug|trace)|logging\.\w+|print|println|System\.out\.print\w*|fmt\.Print\w*)\s*\(.*\b(?:ssn|social_?security\w*|dob|date_?of_?birth|birth_?date|mrn|medical_?record\w*|diagnos\w*|patient\w*)\b/i,
};

/** Infrastructure code that makes a resource reachable from the internet. */
export const EXPOSURE_RULES = [
  { rule: "open to the internet (0.0.0.0/0)", regex: /["'\s=:[]0\.0\.0\.0\/0\b|["'\s=:[]::\/0\b/ },
  { rule: "public storage ACL", regex: /\bacl\s*[:=]\s*["']?public-read/i },
  { rule: "public access block turned off", regex: /\b(?:block_public_acls|block_public_policy|restrict_public_buckets|ignore_public_acls)\s*[:=]\s*false\b/i },
  { rule: "publicly accessible database", regex: /\bpublicly_accessible\s*[:=]\s*true\b|"PubliclyAccessible"\s*:\s*true/i },
  { rule: "internet-facing load balancer", regex: /internet-facing|\binternal\s*=\s*false\b/i },
  { rule: "Azure public network access", regex: /\b(?:public_network_access_enabled|allow_blob_public_access|allow_nested_items_to_be_public)\s*[:=]\s*true\b|publicNetworkAccess["']?\s*:\s*["']Enabled/i },
  { rule: "Kubernetes LoadBalancer service", regex: /^\s*type:\s*LoadBalancer\b/ },
];

/** A script from another site added to a page: analytics and tracking can send patient data out. */
export const TRACKER_RULE = {
  rule: "third-party script on a page",
  regex: /<script[^>]+src=["']?(?:https?:)?\/\/|googletagmanager|google-analytics|gtag\(|\bfbq\(|connect\.facebook\.net|hotjar|mixpanel|segment\.(?:com|io)|fullstory|heap(?:analytics)?\.|amplitude|posthog|clarity\.ms/i,
};

const IAC_FILE = /\.(?:tf|tfvars|hcl|bicep)$|(?:^|\/)(?:k8s|kubernetes|helm|charts|infra|terraform|cloudformation|cdk|deploy|pulumi)\/.+\.(?:ya?ml|json|ts|py)$/i;
const PAGE_FILE = /\.(?:html?|jsx|tsx|vue|svelte|astro|erb|hbs|liquid|php|ejs)$/i;

export const isIacFile = (file) => IAC_FILE.test(file);
export const isPageFile = (file) => PAGE_FILE.test(file);

export const DEFAULT_DATA_FILES = ["*.dump", "*.bak", "exports/**", "dumps/**"];
const MODES = ["block", "warn", "off"];

/**
 * The "## Sensitive data" section of specs/project.md. Secrets are always
 * blocked, so they have no line:
 *   - Patient data: `block`         (block | warn | off; default off)
 *   - Allowed: `test/fixtures/**`   (folders of fake data, scanned never)
 *   - Data files: `*.dump`, ...     (agents never open these)
 */
export function sensitiveConfig(projectText) {
  const lines = sectionLines(projectText ?? "", "Sensitive data");
  const value = (label) => {
    const line = lines.find((item) => new RegExp(`^\\s*[-*]\\s*${label}:`, "i").test(item));
    if (!line) return null;
    const spans = [...line.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
    if (spans.length > 0) return spans;
    return line.split(":").slice(1).join(":").split(",").map((item) => item.trim()).filter((item) => item && !item.startsWith("("));
  };
  const patient = (value("Patient data")?.[0] ?? "off").toLowerCase();
  const dataFiles = value("Data files");
  return {
    patient: MODES.includes(patient) ? patient : "off",
    allowed: value("Allowed") ?? [],
    dataFiles: dataFiles ?? DEFAULT_DATA_FILES,
    present: lines.length > 0,
  };
}

export function loadSensitive(root) {
  const file = path.join(root, "specs", "project.md");
  return sensitiveConfig(existsSync(file) ? readFileSync(file, "utf8") : "");
}

/** True when a repo path is under an allowed (fake data) folder. */
export function isAllowed(file, config) {
  const relative = String(file).replace(/^\.\//, "");
  return config.allowed.some((pattern) => compile(pattern).test(relative));
}

/** True when a repo path is a data file agents never open. */
export function isDataFile(file, config) {
  const relative = String(file).replace(/^\.\//, "");
  return config.dataFiles.some((pattern) => compile(pattern).test(relative));
}

/**
 * Findings in a piece of text: { kind: "secret" | "patient" | "log", rule,
 * sample, line }. sample is shortened, so a report never repeats the value.
 */
export function scanText(text, { patient = false, logs = false, iac = false, page = false } = {}) {
  const findings = [];
  const lines = String(text).split("\n");
  lines.forEach((line, i) => {
    for (const { rule, regex, keep } of SECRET_RULES) {
      const match = line.match(regex);
      if (match && (!keep || keep(match))) findings.push({ kind: "secret", rule, sample: redact(match[0]), line: i + 1 });
    }
    if (patient) {
      for (const { rule, regex, keep } of PATIENT_RULES) {
        const match = line.match(regex);
        if (match && (!keep || keep(match))) findings.push({ kind: "patient", rule, sample: redact(match[0]), line: i + 1 });
      }
    }
    if (logs && LOG_RULE.regex.test(line)) findings.push({ kind: "log", rule: LOG_RULE.rule, sample: line.trim().slice(0, 80), line: i + 1 });
    if (iac) {
      const hit = EXPOSURE_RULES.find(({ regex }) => regex.test(line));
      if (hit) findings.push({ kind: "exposure", rule: hit.rule, sample: line.trim().slice(0, 80), line: i + 1 });
    }
    if (page && TRACKER_RULE.regex.test(line)) findings.push({ kind: "tracker", rule: TRACKER_RULE.rule, sample: line.trim().slice(0, 80), line: i + 1 });
  });
  return findings;
}

function redact(value) {
  return value.length <= 6 ? "…" : `${value.slice(0, 4)}…`;
}

/**
 * What a person reads when something is blocked: what was found, what to do
 * instead, and how to get an exception and who approves it.
 */
export function blockMessage(kind, { file = null, rule }) {
  const where = file ? ` in ${file}` : "";
  if (kind === "secret") {
    return [
      `flagship guard: blocked. This looks like a real ${rule}${where}.`,
      "Do instead: read it from an environment variable or your secret store (process.env.API_KEY, AWS Secrets Manager, Azure Key Vault); never write a real key into code, tests or logs.",
      "If it is a fake value that only looks real: put it in a folder listed under \"Sensitive data > Allowed\" in specs/project.md. Adding a folder there is its own pull request, approved by whoever reviews specs/project.md (the Reviewers on its row in the Owners table; in the regulated profile, the rule-file reviewers).",
      "If a real key was exposed: rotate it now; deleting it from the file doesn't remove it from history.",
    ].join("\n");
  }
  if (kind === "patient") {
    return [
      `flagship guard: blocked. This looks like patient data (${rule})${where}.`,
      "Do instead: use clearly fake values, which pass the check: SSN 000-00-0000, Medicare number 0AA0-AA0-AA00, MRN 00000, a date of birth in 1900 (1900-01-01). Never copy real records into code, fixtures, snapshots or logs.",
      "If it is fake data that only looks real: put it in a folder listed under \"Sensitive data > Allowed\" in specs/project.md. Adding a folder there is its own pull request, approved by whoever reviews specs/project.md (the Reviewers on its row in the Owners table; in the regulated profile, the rule-file reviewers).",
      "If real patient data was written anywhere: stop and tell your privacy or security officer; it may be a reportable breach.",
    ].join("\n");
  }
  if (kind === "data-file") {
    return [
      `flagship guard: blocked. ${file} is a data file (\"Sensitive data > Data files\" in specs/project.md); agents never open data dumps or exports.`,
      "Do instead: work from the schema, a small fake sample in an allowed folder, or a description of the data. A person opens the file if needed.",
      "If this kind of file holds no real data: take its pattern out of \"Data files\" in specs/project.md, in its own pull request, approved by whoever reviews specs/project.md (the Reviewers on its row in the Owners table; in the regulated profile, the rule-file reviewers).",
    ].join("\n");
  }
  if (kind === "exposure") {
    return [
      `flagship: this makes a resource reachable from the internet (${rule})${where}, but the path is an internal app (Deployment in specs/project.md).`,
      "Do instead: keep it private: reach it over the VPN or a private endpoint, and restrict network rules to your internal ranges.",
      "If it really must be public: it isn't an internal app any more. Change its type to public under Deployment in specs/project.md, in its own pull request, approved by whoever reviews specs/project.md (the Reviewers on its row in the Owners table; in the regulated profile, the rule-file reviewers), and run the public checklist (specs/security/public.md).",
    ].join("\n");
  }
  throw new Error(`unknown block kind ${kind}`);
}

function sectionLines(text, title) {
  const start = text.search(new RegExp(`^## ${title}\\s*$`, "m"));
  if (start === -1) return [];
  const out = [];
  for (const line of text.slice(start).split("\n").slice(1)) {
    if (/^#{1,2} /.test(line)) break;
    out.push(line);
  }
  return out;
}
