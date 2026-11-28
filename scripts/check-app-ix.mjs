// Checks the app's instruction builders against `idl/imali_circles.json`.
//
// `tests/imali_circles.ts` exercises the program through Anchor's generated
// client, where the method name, the account names and the argument list are all
// type-checked by TypeScript. The app cannot use that client: it builds
// instructions at request time from a method name held in a string, against
// accounts assembled by hand in `lib/server/accounts.ts`. Every one of those
// three facts is unchecked by the compiler and unexercised by any local run —
// this laptop cannot reach devnet, and no browser test creates a circle.
//
// So the failure this guards against is specific: the create path is off by one
// argument, or names an account that the program no longer has, and the only
// place it shows up is a 409 in front of a judge.
//
// It reads the two files as text and compares them to the IDL. Not a parser —
// it walks balanced delimiters, which is enough for one codebase written in one
// style, and it fails loudly rather than skipping anything it does not
// understand.
//
//   node scripts/check-app-ix.mjs
//
// Exits 1 on the first pass that finds a problem, listing all of them.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const IDL = "idl/imali_circles.json";
const ACCOUNTS = "app/src/lib/server/accounts.ts";
const ROUTES = ["app/src/app/api/tx/route.ts", "app/src/app/api/agent/route.ts"];

const idl = JSON.parse(readFileSync(join(root, IDL), "utf8"));
const byName = new Map(idl.instructions.map((ix) => [ix.name, ix]));

// The IDL is snake_case because it mirrors the Rust; the client camel-cases on
// the way in. Both spellings are legitimate at a call site.
const snake = (s) => s.replace(/([A-Z])/g, "_$1").toLowerCase();
const camel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const resolve = (written) => byName.get(snake(written)) ?? byName.get(written) ?? null;

const failures = [];
const fail = (message) => failures.push(message);

/** Index just past the string literal opening at `i`. */
function skipString(text, i) {
  const quote = text[i];
  i++;
  while (i < text.length) {
    if (text[i] === "\\") i += 2;
    else if (text[i] === quote) return i + 1;
    else i++;
  }
  return i;
}

/** Index of the delimiter closing the one at `from`, or -1. */
function closingOf(text, from) {
  const open = text[from];
  const close = { "(": ")", "{": "}", "[": "]" }[open];
  if (!close) return -1;
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = skipString(text, i) - 1;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close && --depth === 0) return i;
  }
  return -1;
}

/** The comma-separated top-level entries of the group opened at `from`. */
function entriesOf(text, from) {
  const end = closingOf(text, from);
  if (end < 0) return null;
  const body = text.slice(from + 1, end);
  const parts = [];
  let depth = 0;
  let current = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const stop = skipString(body, i);
      current += body.slice(i, stop);
      i = stop - 1;
      continue;
    }
    if ("({[".includes(ch)) depth++;
    if (")}]".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return { parts: parts.filter(Boolean), end };
}

/** Collapse whitespace so a message about a multi-line entry stays one line. */
const flat = (s) => s.replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------- builders ---
//
// Each builder in accounts.ts serves exactly one instruction (bar the pair that
// share a bundle). Naming the pairing here is the assertion: if the program
// gains an account, the IDL changes and this list stops matching.

const BUILDER_FOR = {
  createCircleAccounts: ["create_circle"],
  initPolicyAccounts: ["init_agent_policy"],
  rotationAccounts: ["commit_rotation", "start_circle"],
  circleMemberAccounts: ["join_circle", "contribute"],
  markLateAccounts: ["mark_late"],
  payoutAccounts: ["execute_payout"],
};

const accountsSrc = readFileSync(join(root, ACCOUNTS), "utf8");
const builderKeys = new Map();

for (const builder of Object.keys(BUILDER_FOR)) {
  const at = accountsSrc.indexOf(`export function ${builder}(`);
  if (at < 0) {
    fail(`${ACCOUNTS}: ${builder}() is gone, but the routes still call it`);
    continue;
  }
  const bodyAt = accountsSrc.indexOf("return {", at);
  if (bodyAt < 0) {
    fail(`${ACCOUNTS}: ${builder}() no longer returns an object literal`);
    continue;
  }
  const entries = entriesOf(accountsSrc, bodyAt + "return ".length);
  if (!entries) {
    fail(`${ACCOUNTS}: ${builder}() returns an unbalanced object literal`);
    continue;
  }
  // `creator,` and `policy: policyPda(circle)` both declare `creator`/`policy`.
  const keys = entries.parts
    .filter((entry) => !entry.startsWith("..."))
    .map((entry) => /^([A-Za-z_$][\w$]*)/.exec(entry)?.[1])
    .filter(Boolean);
  builderKeys.set(builder, keys);

  for (const instruction of BUILDER_FOR[builder]) {
    if (!byName.has(instruction)) {
      fail(`${builder}() is paired with ${instruction}(), which the IDL does not declare`);
    }
  }
}

/**
 * Everything the instruction declares must arrive, and nothing else.
 *
 * Checked against a call site rather than a builder, because no single builder
 * supplies a whole bundle: `execute_payout`'s `cranker` is written out at the
 * call site, and the member routes spread a bundle that is built one line above.
 */
function assertAccounts(source, keys, ix) {
  const declared = ix.accounts.map((account) => account.name);
  const supplied = new Set(keys.map(snake));

  for (const name of declared) {
    if (!supplied.has(name)) {
      fail(`${source} does not supply "${name}", which ${ix.name}() requires`);
    }
  }
  for (const key of keys) {
    if (!declared.some((name) => name === snake(key))) {
      fail(`${source} supplies "${key}", which ${ix.name}() does not declare`);
    }
  }
}

// An optional account is resolved by running out of keys, so anything declared
// after one is skipped without a word. This is the trap the Rust documents; it
// is cheap to keep checking here, because the IDL is where it can go wrong.
for (const ix of idl.instructions) {
  const optional = ix.accounts.filter((account) => account.optional);
  if (!optional.length) continue;
  const last = ix.accounts[ix.accounts.length - 1];
  for (const account of optional) {
    if (account.name !== last.name) {
      fail(`${ix.name}(): optional "${account.name}" is not the last account ("${last.name}" is)`);
    }
  }
}

// ---------------------------------------------------------------- routes ---
//
// The call sites are the half the compiler cannot see: a method name in a
// string, and an argument list whose length nothing checks.

const ARG_KIND = { u64: "BN", i64: "BN", u128: "BN", u8: "number", u16: "number", u32: "number" };
const callSites = [];

for (const route of ROUTES) {
  const src = readFileSync(join(root, route), "utf8");
  const needle = "buildInstruction(";

  for (let at = src.indexOf(needle); at >= 0; at = src.indexOf(needle, at + needle.length)) {
    const open = at + needle.length - 1;
    const entries = entriesOf(src, open);
    if (!entries || entries.parts.length < 3) {
      fail(`${route}: buildInstruction(...) takes three arguments; found ${entries?.parts.length ?? 0}`);
      continue;
    }

    const [rawMethod, rawArgs, rawAccounts] = entries.parts;
    const line = src.slice(0, at).split("\n").length;

    // A ternary is fine - both branches must exist and agree with the arguments.
    // Only the branches, though: the condition in this route compares against
    // "join", which is an action name here and not an instruction.
    const branches = rawMethod.includes("?") ? rawMethod.slice(rawMethod.indexOf("?")) : rawMethod;
    const methods = [...branches.matchAll(/"([A-Za-z0-9_]+)"/g)].map((m) => m[1]);
    if (!methods.length) {
      fail(`${route}:${line}: buildInstruction() is called with a method name that is not a string literal`);
      continue;
    }

    const argsAt = rawArgs.indexOf("[");
    const args = argsAt >= 0 ? entriesOf(rawArgs, argsAt) : null;
    if (!args) {
      fail(`${route}:${line}: the argument list is not a literal array`);
      continue;
    }

    for (const method of methods) {
      const ix = resolve(method);
      if (!ix) {
        fail(`${route}:${line}: "${method}" is not an instruction in ${IDL}`);
        continue;
      }
      callSites.push({ route, line, method, ix, args: args.parts });

      const declared = ix.args ?? [];
      if (args.parts.length !== declared.length) {
        fail(
          `${route}:${line}: ${method}() passes ${args.parts.length} argument(s); ` +
            `the IDL declares ${declared.length} (${declared.map((a) => a.name).join(", ") || "none"})`
        );
      }

      declared.forEach((arg, index) => {
        const passed = args.parts[index];
        if (passed === undefined) return;
        const kind = ARG_KIND[arg.type];
        if (!kind) return;
        const isBn = passed.startsWith("new BN(") || passed.startsWith("BN(");
        if (kind === "BN" && !isBn) {
          // Anchor serialises a u64 from a BN; a JavaScript number above 2^53
          // silently loses precision and a small one is rejected outright.
          fail(`${route}:${line}: ${method}() passes "${flat(passed)}" for ${arg.name} (${arg.type}); needs new BN(...)`);
        }
        if (kind === "number" && isBn) {
          fail(`${route}:${line}: ${method}() passes a BN for ${arg.name} (${arg.type}); needs a number`);
        }
      });
    }

    // A builder used here must be the one declared for that instruction.
    const named = /([A-Za-z_$][\w$]*)\(/.exec(rawAccounts)?.[1];
    if (named && BUILDER_FOR[named]) {
      for (const method of methods) {
        const ix = resolve(method);
        if (ix && !BUILDER_FOR[named].includes(ix.name)) {
          fail(`${route}:${line}: ${named}() is the bundle for ${BUILDER_FOR[named].join("/")}, not ${ix.name}()`);
        }
      }
    }

    // The accounts Anchor actually receives: whatever the call site writes out,
    // plus every key of the bundle it hands over, whether that bundle is named
    // in the call or built into a local a few lines above.
    const keys = new Set();
    if (rawAccounts.trimStart().startsWith("{")) {
      for (const entry of entriesOf(rawAccounts, rawAccounts.indexOf("{"))?.parts ?? []) {
        if (entry.startsWith("...")) continue;
        const key = /^([A-Za-z_$][\w$]*)/.exec(entry)?.[1];
        if (key) keys.add(key);
      }
    }
    if (named && builderKeys.has(named)) {
      for (const key of builderKeys.get(named)) keys.add(key);
    }

    // `accounts`, `{ ...accounts }` and `{ cranker, ...accounts }` all hand over
    // a bundle that was built into a local earlier in the same function.
    const handedOver = [...rawAccounts.matchAll(/\.\.\.\s*([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
    if (/^[A-Za-z_$][\w$]*$/.test(rawAccounts.trim())) handedOver.push(rawAccounts.trim());

    for (const spread of handedOver) {
      const re = new RegExp(`(?:const|let)\\s+${spread}\\s*=\\s*([A-Za-z_$][\\w$]*)\\s*\\(`, "g");
      const builder = [...src.slice(0, at).matchAll(re)].at(-1)?.[1];
      if (builder && builderKeys.has(builder)) {
        for (const key of builderKeys.get(builder)) keys.add(key);
      } else {
        fail(`${route}:${line}: cannot tell which builder ${spread} refers to`);
      }
    }

    for (const method of methods) {
      const ix = resolve(method);
      if (ix) assertAccounts(`${route}:${line} ${method}()`, [...keys], ix);
    }
  }
}

// ---------------------------------------------------------------- report ---

console.log(`${ACCOUNTS}: ${builderKeys.size} builders`);
for (const [builder, keys] of builderKeys) {
  console.log(`  ${builder}() -> ${BUILDER_FOR[builder].join(", ")} [${keys.join(", ")}]`);
}

console.log(`\n${ROUTES.length} route files: ${callSites.length} buildInstruction() call(s)`);
for (const site of callSites) {
  const accounts = site.ix.accounts.filter((a) => !a.optional).length;
  console.log(`  ${site.route}:${site.line} ${site.method}() ${site.args.length} arg(s), ${accounts}+ account(s)`);
}

const optional = idl.instructions.flatMap((ix) =>
  ix.accounts.filter((a) => a.optional).map((a) => `${ix.name}() -> ${a.name}`)
);
if (optional.length) console.log(`\nOptional, and last: ${optional.join(", ")}`);

if (failures.length) {
  console.log(`\n${failures.length} problem(s):`);
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}

console.log("\nEvery builder, call site and argument list matches the IDL.");
