#!/usr/bin/env node
// `anchor build` does not compile with the cargo on your PATH. It shells out to
// the SBF toolchain, whose cargo is older, and the one shipped today reports
// 1.84.0 while our own machines report 1.10x. Cargo 1.84 cannot parse a
// manifest that declares `edition = "2024"`: the build stops with
// "feature `edition2024` is required" before compiling a single line of ours.
//
// Nothing here asks for such a crate. They arrive through caret requirements
// buried in anchor's tree, each resolving to its newest release:
//
//   solana-program 2.3.0   -> blake3 ^1.5          -> 1.8.8   -> digest 0.11
//   borsh-derive 1.8.1     -> proc-macro-crate ^3  -> toml_edit 0.25
//   solana-zk-sdk 2.3.13   -> zeroize ^1           -> 1.9.2   -> edition 2024
//   borsh 0.10.4           -> ahash ^0.8           -> 0.8.14  -> getrandom 0.4
//
// Cargo.lock pins the newest versions that rustc 1.84 still accepts. This
// script checks the lock in seconds and names the crate when something moves;
// the alternative is discovering it six minutes into a CI build.
//
// Usage: node scripts/check-sbf-editions.mjs [max-rust-version]

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ceiling = process.argv[2] ?? process.env.SBF_RUST_VERSION ?? "1.84";

/** Cargo is often missing from a non-interactive PATH on Windows. */
function cargoPath() {
  if (process.env.CARGO) return process.env.CARGO;
  const exe = process.platform === "win32" ? "cargo.exe" : "cargo";
  const local = join(homedir(), ".cargo", "bin", exe);
  return existsSync(local) ? local : exe;
}

const parts = (text) => text.split(".").map((n) => Number.parseInt(n, 10) || 0);

function above(version) {
  const a = parts(version);
  const b = parts(ceiling);
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

let metadata;
try {
  // --locked is deliberate: it turns a stale lockfile into a failure here
  // rather than a silent re-resolve that floats a crate past the compiler
  // six minutes later.
  metadata = JSON.parse(
    execFileSync(cargoPath(), ["metadata", "--locked", "--format-version", "1"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    })
  );
} catch (error) {
  console.error("Could not read Cargo.lock with --locked.\n");
  console.error(String(error.stderr ?? error.message).trim());
  console.error("\nIf the lock really is out of date, run `cargo update`, then re-run");
  console.error("this check before committing it. A fresh resolve can pull in a crate");
  console.error("the SBF toolchain cannot parse.");
  process.exit(1);
}

const offenders = metadata.packages.filter(
  (pkg) => pkg.edition === "2024" || (pkg.rust_version && above(pkg.rust_version))
);

if (offenders.length === 0) {
  console.log(
    `${metadata.packages.length} crates locked, none needing edition 2024 or rustc above ${ceiling}.`
  );
  process.exit(0);
}

offenders.sort((a, b) => a.name.localeCompare(b.name));
console.error(
  `${offenders.length} crate(s) the SBF toolchain (rustc ${ceiling}) cannot compile:\n`
);
for (const pkg of offenders) {
  const needs = [
    pkg.edition === "2024" ? "edition 2024" : null,
    pkg.rust_version ? `rustc ${pkg.rust_version}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  console.error(`  ${pkg.name} ${pkg.version}  (${needs})`);
}
console.error("\nPin it back with `cargo update -p <name> --precise <older>`. The leaves");
console.error("that matter are blake3, proc-macro-crate, indexmap, ahash and zeroize;");
console.error("the rest of the cluster follows from those five.");
process.exit(1);