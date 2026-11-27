// Copies the generated IDL and TS types out of `target/` (git-ignored) into
// `idl/` and `types/` (committed).
//
// Why this exists: `target/` is ignored wholesale, and git cannot un-ignore a file
// whose parent directory is excluded. The committed IDL is the machine-readable
// program spec a reviewer reads first, so it has to live somewhere git will keep.

import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const name = "imali_circles";

const idlSrc = join(root, "target", "idl", `${name}.json`);
const typesSrc = join(root, "target", "types", `${name}.ts`);

if (!existsSync(idlSrc)) {
  console.error(`✗ ${idlSrc} not found. Run \`anchor build\` first.`);
  process.exit(1);
}

mkdirSync(join(root, "idl"), { recursive: true });
copyFileSync(idlSrc, join(root, "idl", `${name}.json`));
console.log(`✓ idl/${name}.json`);

if (existsSync(typesSrc)) {
  mkdirSync(join(root, "types"), { recursive: true });
  copyFileSync(typesSrc, join(root, "types", `${name}.ts`));
  console.log(`✓ types/${name}.ts`);
} else {
  console.warn(`! ${typesSrc} not found (skipped)`);
}

try {
  const idl = JSON.parse(readFileSync(join(root, "idl", `${name}.json`), "utf8"));
  console.log(`  address   : ${idl.address ?? idl.metadata?.address ?? "?"}`);
  console.log(`  instructions: ${idl.instructions?.length ?? 0}`);
  console.log(`  accounts  : ${idl.accounts?.length ?? 0}`);
  console.log(`  events    : ${idl.events?.length ?? 0}`);
} catch (err) {
  console.warn(`! could not parse IDL: ${err.message}`);
}
