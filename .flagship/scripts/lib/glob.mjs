// copied by flagship init for the CI gate; do not edit. Rerun /flagship:init to update.
// Path patterns for the Owners and High-impact tables.
//
// - A pattern with no slash matches a file name at any depth: `*.md`,
//   `Dockerfile*`.
// - A pattern with a slash is anchored at the repo root: `src/app/**`.
//   A leading slash anchors a slash-free pattern: `/*` is every top-level file.
// - `**` matches any number of folders, `*` anything within one name,
//   `?` one character.
// - A pattern with no wildcard matches that exact file only. Write a folder
//   as `folder/**`.

const WILDCARD = /[*?]/;

/** Compiles a pattern into a matcher with its specificity. */
export function compile(pattern) {
  const source = pattern.trim();
  const anchored = source.includes("/");
  const body = source.replace(/^\//, "");
  const regex = new RegExp("^" + (anchored ? "" : "(?:.*/)?") + toRegex(body) + "$");
  return { pattern: source, test: (path) => regex.test(path), specificity: specificity(body, anchored) };
}

/**
 * Specificity, compared left to right:
 * 1. a literal path beats any glob,
 * 2. more leading literal folders beat fewer (a longer prefix),
 * 3. a file-name pattern beats a folder pattern (`.../**` or `.../*`),
 * 4. more literal characters beat fewer.
 * Two rows with equal specificity that match the same file collide.
 */
function specificity(body, anchored) {
  const segments = body.split("/");
  const literal = !WILDCARD.test(body) ? 1 : 0;
  let prefix = 0;
  if (anchored) {
    for (const segment of segments) {
      if (WILDCARD.test(segment)) break;
      prefix++;
    }
  }
  const last = segments.at(-1);
  const fileName = last !== "**" && last !== "*" ? 1 : 0;
  const literalChars = body.replace(/[*?/]/g, "").length;
  return [literal, prefix, fileName, literalChars];
}

export function compareSpecificity(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function toRegex(body) {
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (char === "*" && body[i + 1] === "*") {
      const slashAfter = body[i + 2] === "/";
      const atStart = i === 0 || body[i - 1] === "/";
      if (atStart && slashAfter) {
        out += "(?:.*/)?";
        i += 2;
      } else {
        out += ".*";
        i += 1;
      }
    } else if (char === "*") {
      out += "[^/]*";
    } else if (char === "?") {
      out += "[^/]";
    } else {
      out += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return out;
}
