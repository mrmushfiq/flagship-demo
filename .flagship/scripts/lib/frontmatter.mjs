// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// A minimal reader and writer for the YAML frontmatter Flagship uses:
// `key: value` lines, where a value is a plain or quoted string, a boolean,
// or a flow list `[a, b]`. Nothing nested.

export function parseFrontmatter(text) {
  if (!text.startsWith("---\n")) return { data: {}, body: text };
  const end = text.indexOf("\n---", 4);
  if (end === -1) return { data: {}, body: text };
  const data = {};
  for (const line of text.slice(4, end).split("\n")) {
    const match = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (match) data[match[1]] = parseValue(match[2].trim());
  }
  const body = text.slice(end + 4).replace(/^\r?\n/, "");
  return { data, body };
}

function parseValue(raw) {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw.startsWith("[") && raw.endsWith("]")) {
    return raw
      .slice(1, -1)
      .split(",")
      .map((item) => unquoteYaml(item.trim()))
      .filter(Boolean);
  }
  return unquoteYaml(raw);
}

function unquoteYaml(raw) {
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) return JSON.parse(raw);
  if (raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'")) return raw.slice(1, -1).replaceAll("''", "'");
  return raw;
}

/** Writes frontmatter in key order. Strings are quoted only when needed. */
export function stringifyFrontmatter(data) {
  const lines = ["---"];
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) continue;
    lines.push(`${key}: ${formatValue(value)}`);
  }
  lines.push("---");
  return lines.join("\n") + "\n";
}

function formatValue(value) {
  if (typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return "[" + value.map((item) => JSON.stringify(item)).join(", ") + "]";
  const text = String(value);
  return /^[\w ./()<>-]+$/.test(text) && !/^(true|false)$/.test(text) && !/^\d/.test(text) ? text : JSON.stringify(text);
}
