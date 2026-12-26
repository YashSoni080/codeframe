import { cp, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const standalone = ".next/standalone";
if (!existsSync(standalone)) {
  throw new Error("Missing .next/standalone. Run `npm run build` first.");
}

const targets = [
  [".next/static", join(standalone, ".next/static")],
  ["public", join(standalone, "public")],
];

for (const [src, dest] of targets) {
  await rm(dest, { recursive: true, force: true });
  await mkdir(join(dest, ".."), { recursive: true });
  await cp(src, dest, { recursive: true });
}

console.log("Prepared offline standalone bundle in .next/standalone");
