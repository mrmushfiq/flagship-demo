// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Small Markdown helpers shared by the scripts: sections, tables, code spans.
// Line numbers are 1-based and refer to the whole file.

/**
 * The lines of a section whose heading text equals `title` (case-insensitive),
 * up to the next heading of the same or a higher level.
 * Returns null when the heading is missing.
 */
export function section(markdown, title, level = 2) {
  const lines = markdown.split("\n");
  const marker = "#".repeat(level) + " ";
  const start = lines.findIndex(
    (line) => line.startsWith(marker) && line.slice(marker.length).trim().toLowerCase() === title.toLowerCase(),
  );
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const heading = lines[i].match(/^(#+) /);
    if (heading && heading[1].length <= level) {
      end = i;
      break;
    }
  }
  return { startLine: start + 1, lines: lines.slice(start + 1, end), firstLine: start + 2 };
}

/**
 * The first pipe table in `lines`. Each row keeps its file line number.
 * `firstLine` is the file line number of lines[0].
 */
export function table(lines, firstLine = 1) {
  const start = lines.findIndex((line) => line.trim().startsWith("|"));
  if (start === -1) return null;
  const headers = splitRow(lines[start]);
  const rows = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith("|")) break;
    if (isRule(line)) continue;
    rows.push({ cells: splitRow(line), line: firstLine + i });
  }
  return { headers, rows };
}

/** Every pipe table in `lines`, in order. */
export function tables(lines, firstLine = 1) {
  const found = [];
  let i = 0;
  while (i < lines.length) {
    const rest = table(lines.slice(i), firstLine + i);
    if (!rest) break;
    found.push(rest);
    const start = lines.slice(i).findIndex((line) => line.trim().startsWith("|"));
    i += start + 1 + rest.rows.length + 1;
  }
  return found;
}

/** The first table under a `## title` heading, or null. */
export function sectionTable(markdown, title, level = 2) {
  const found = section(markdown, title, level);
  if (!found) return null;
  return table(found.lines, found.firstLine);
}

export function splitRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll("\\|", "|"));
}

function isRule(line) {
  return /^\|[\s|:-]+\|$/.test(line);
}

/** Text inside backticks, in order. */
export function codeSpans(text) {
  return [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
}

/** Bullet items (`- x`) in a list of lines, with their line numbers. */
export function bullets(lines, firstLine = 1) {
  const items = [];
  lines.forEach((line, i) => {
    const match = line.match(/^\s*[-*] (.+)$/);
    if (match) items.push({ text: match[1].trim(), line: firstLine + i });
  });
  return items;
}

/** Strips one pair of surrounding backticks, if any. */
export function unquote(text) {
  return text.trim().replace(/^`(.*)`$/, "$1");
}
