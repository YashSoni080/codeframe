import { isLanguage } from "./languages";
import { fontStack, type Settings } from "./types";

const pending = new Map<string, { value: string; timer: ReturnType<typeof setTimeout> }>();
function commit(key: string) {
  const item = pending.get(key);
  if (!item) return;
  clearTimeout(item.timer);
  try { localStorage.setItem(key, item.value); } catch { /* Storage may be unavailable. */ }
  pending.delete(key);
}
export function save(key: string, value: string) {
  clearTimeout(pending.get(key)?.timer);
  pending.set(key, { value, timer: setTimeout(() => commit(key), 800) });
}
export function flush() { pending.forEach((_, key) => commit(key)); }
export function read(key: string) {
  try { return pending.get(key)?.value ?? localStorage.getItem(key); } catch { return null; }
}
export function restore(defaults: Settings): Settings {
  let stored: Record<string, unknown> = {};
  try { stored = JSON.parse(read("compiler_settings") || "{}") || {}; } catch { stored = {}; }

  let fontFamily = defaults.fontFamily;
  if (typeof stored.fontFamily === "string" && stored.fontFamily.trim()) {
    const primaryFace = stored.fontFamily.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
    if (primaryFace && primaryFace !== "ui-monospace") {
      fontFamily = fontStack(primaryFace);
    } else {
      fontFamily = fontStack("System Mono");
    }
  }

  return {
    language: isLanguage(stored.language) ? stored.language : defaults.language,
    theme: stored.theme === "light" || stored.theme === "dark" ? stored.theme :
      matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    fontFamily,
    fontSize: typeof stored.fontSize === "number" && Number.isInteger(stored.fontSize) && stored.fontSize >= 11 && stored.fontSize <= 22
      ? stored.fontSize : defaults.fontSize,
    ligatures: typeof stored.ligatures === "boolean" ? stored.ligatures : defaults.ligatures,
    autocomplete: typeof stored.autocomplete === "boolean" ? stored.autocomplete : defaults.autocomplete,
    wordWrap: typeof stored.wordWrap === "boolean" ? stored.wordWrap : defaults.wordWrap,
    outputMode: stored.outputMode === "io" ? "io" : "console",
  };
}
