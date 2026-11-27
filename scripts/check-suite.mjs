// Checks `tests/imali_circles.ts` against `idl/imali_circles.json`.
//
// The on-chain suite needs a validator, a built program and the Anchor CLI, so it
// is the slowest thing in CI and the last to speak. This runs in about a second and
// catches the mistakes that would otherwise surface as a twenty-minute red build:
// an instruction renamed in Rust but not in the tests, a misspelled account, an
// argument list of the wrong length.
//
// It is deliberately not a TypeScript parser. It walks balanced delimiters and
// reads the two names that matter - the method and the account keys - which is
// enough for one file written in one style.
//
//   node scripts/check-suite.mjs
//
// Exits 1 on the first problem found, listing all of them.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SUITE = "tests/imali_circles.ts";
const IDL = "idl/imali_circles.json";

const src = readFileSync(join(root, SUITE), "utf8");
const idl = JSON.parse(readFileSync(join(root, IDL), "utf8"));

// The IDL mirrors the Rust, so it is snake_case; the client camel-cases it on the
// way in. Both spellings of a name are therefore legitimate here - what is being
// checked is that the name exists at all, not how it is written.
const snake = (s) => s.replace(/([A-Z])/g, "_$1").toLowerCase();
const camel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const sameName = (a, b) => a === b || snake(a) === snake(b) || camel(a) === camel(b);

const byName = new Map(idl.instructions.map((ix) => [ix.name, ix]));
const failures = [];
const seen = new Map();

function skipString(text, i) {
  const quote = text[i];
  i++;
  while (i < text.length) {
    if (text[i] === "\\") i += 2;
    else if (text[i] === quote) return i;
    else i++;
  }
  return i;
}

/** Index of the delimiter closing the one at `from`, or -1. */
function closingOf(from) {
  const open = src[from];
  const close = { "(": ")", "{": "}", "[": "]" }[open];
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = skipString(src, i);
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close && --depth === 0) return i;
  }
  return -1;
}

/** The comma-separated top level entries of the group opened at `from`. */
function segmentsOf(from) {
  const end = closingOf(from);
  if (end < 0) return null;

  const body = src.slice(from + 1, end);
  const parts = [];
  let depth = 0;
  let current = "";

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const stop = skipString(body, i);
      current += body.slice(i, stop + 1);
      i = stop;
      continue;
    }
    if ("({[".includes(ch)) depth++;
    if (")}]".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);

  return { parts: parts.map((p) => p.trim()).filter(Boolean), end };
}

// `program.methods` and the builder name are usually on different lines.
for (const match of src.matchAll(/\.methods\s*\.\s*([A-Za-z0-9_]+)\s*\(/g)) {
  const written = match[1];
  const ix = byName.get(snake(written)) ?? byName.get(written);

  if (!ix) {
    failures.push(`.methods.${written}() is not an instruction in ${IDL}`);
    continue;
  }
  seen.set(ix.name, (seen.get(ix.name) ?? 0) + 1);

  const args = segmentsOf(match.index + match[0].length - 1);
  if (!args) {
    failures.push(`${written}: unbalanced argument list`);
    continue;
  }

  const declared = (ix.args ?? []).map((a) => a.name);
  if (args.parts.length !== declared.length) {
    failures.push(
      `${written}: ${args.parts.length} argument(s) passed, ${IDL} declares ` +
        `${declared.length} (${declared.join(", ") || "none"})`
    );
  }

  // The .accounts({...}) or .accountsPartial({...}) belonging to this call, if any.
  const tail = src.slice(args.end, args.end + 4000);
  const found = tail.search(/\.accounts(Partial)?\s*\(\s*\{/);
  if (found < 0) continue;

  const braceAt = args.end + found + tail.slice(found).indexOf("{");
  const block = segmentsOf(braceAt);
  if (!block) {
    failures.push(`${written}: unbalanced .accounts({...})`);
    continue;
  }

  const allowed = ix.accounts.map((a) => a.name);
  for (const entry of block.parts) {
    if (entry.startsWith("...")) continue; // spread; nothing to check
    const key = (entry.match(/^([A-Za-z0-9_]+)\s*:/) ?? [, entry.split(/\s/)[0]])[1];
    if (!allowed.some((name) => sameName(name, key))) {
      failures.push(
        `${written}: .accounts key "${key}" is not one of [${allowed.join(", ")}]`
      );
    }
  }
}

const uncalled = idl.instructions.map((ix) => ix.name).filter((n) => !seen.has(n));

console.log(`${SUITE} calls ${seen.size} of ${idl.instructions.length} instructions`);
for (const name of [...seen.keys()].sort()) {
  console.log(`  ${name}() x${seen.get(name)}`);
}
if (uncalled.length) console.log(`  never called: ${uncalled.join(", ")}`);

if (failures.length) {
  console.log(`\n${failures.length} problem(s):`);
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}

// An instruction with no case behind it is not a bug in this script, but it is
// worth saying out loud rather than letting the count quietly disagree with the
// README's table.
if (uncalled.length) {
  console.log(`\n${uncalled.length} instruction(s) have no case in the suite.`);
  process.exit(1);
}

console.log("\nEvery instruction name, account key and argument count matches the IDL.");
