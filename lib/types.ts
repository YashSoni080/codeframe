import type { Language } from "./languages";

export const FALLBACK_MONO_STACK = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

export function fontStack(family: string): string {
  const clean = family.trim().replace(/^['"]|['"]$/g, "");
  if (!clean || clean === "System Mono") return FALLBACK_MONO_STACK;
  const quoted = /[\s-]/.test(clean) ? `'${clean}'` : clean;
  return `${quoted}, ${FALLBACK_MONO_STACK}`;
}

export const defaultFonts: string[] = [
  "Cascadia Code",
  "Fira Code",
  "Google Sans Code NF",
  "Monaspace Argon Frozen",
  "Victor Mono",
  "JetBrains Mono",
  "Source Code Pro",
  "Consolas",
  "Ubuntu Sans Mono",
  "DejaVu Sans Mono",
  "Liberation Mono",
  "System Mono",
];

export interface EditorTab {
  id: string;
  name: string;
  language: Language;
  code: string;
}

export interface Settings {
  theme: "dark" | "light";
  fontFamily: string;
  fontSize: number;
  ligatures: boolean;
  autocomplete: boolean;
  wordWrap: boolean;
  outputMode: "console" | "io";
  language: Language;
}

export interface ExecutionResult {
  stdout: string;
  stderr: string;
  compileOutput: string;
  exitCode: number;
  signal: string | null;
  error?: string;
  cpuTime?: string | null;
  memory?: number | null;
}

export interface ConsoleEntry {
  kind: "stdout" | "stderr" | "stdin" | "compile";
  text: string;
}

export type Status =
  | "Ready"
  | "Compiling"
  | "Running"
  | "Success"
  | "Compile Error"
  | "Runtime Error"
  | "Timeout"
  | "Stopped";
