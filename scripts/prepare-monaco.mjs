import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

// Serve Monaco and its workers from the same origin without a runtime CDN dependency.
await mkdir("public/monaco", { recursive: true });
const target = "public/monaco/vs";
await cp("node_modules/monaco-editor/min/vs", target, {
  recursive: true,
  filter: path => !/\.(ttf|otf|woff2?|eot)$/i.test(path),
});
// Remove the previous generated icon font when upgrading an existing workspace.
await rm(`${target}/base/browser/ui/codicons/codicon/codicon.ttf`, { force: true });
const stylesheet = `${target}/editor/editor.main.css`;
const css = await readFile(stylesheet, "utf8");
await writeFile(stylesheet, css.replace(/url\([^)]*codicon\.ttf\) format\("truetype"\)/g, 'local("codicon")'));
