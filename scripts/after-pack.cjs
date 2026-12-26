const fs = require("node:fs");
const path = require("node:path");

// electron-builder omits node_modules from extraResources by default.
// Copy .next/standalone/node_modules explicitly so Next.js server.js runs offline.
exports.default = async function afterPack(context) {
  const src = path.join(process.cwd(), ".next", "standalone", "node_modules");
  const dest = path.join(context.appOutDir, "resources", "standalone", "node_modules");
  if (!fs.existsSync(src)) {
    throw new Error(`Missing standalone node_modules at ${src}. Run npm run prepare:desktop first.`);
  }
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, verbatimSymlinks: true });
  console.log(`  • copied standalone node_modules -> ${dest}`);
};
