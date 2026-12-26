"use client";
import { create } from "zustand";
import { languages } from "@/lib/languages";
import { read, restore, save } from "@/lib/storage";
import { fontStack, type Settings, type ExecutionResult, type Status } from "@/lib/types";

const defaults: Settings = {
  theme: "light",
  language: "cpp",
  outputMode: "console",
  fontFamily: fontStack("Cascadia Code"),
  fontSize: 14,
  ligatures: true,
  autocomplete: true,
};

function buffers(language: Settings["language"]) {
  return {
    code: read(`compiler_draft_${language}`) ?? languages[language].template,
    stdin: read(`compiler_stdin_${language}`) ?? "",
  };
}

function apply(settings: Settings) {
  const root = document.documentElement;
  root.classList.toggle("dark", settings.theme === "dark");
  root.style.setProperty("--font-mono", settings.fontFamily);
  root.style.setProperty("--editor-font-size", `${Math.min(16, Math.max(12, settings.fontSize - 1))}px`);
}

interface Workspace {
  settings: Settings;
  code: string;
  stdin: string;
  hydrated: boolean;
  status: Status;
  result: ExecutionResult | null;
  elapsed: number;
  hydrate(): void;
  update(patch: Partial<Settings>): void;
  edit(code: string): void;
  input(stdin: string): void;
  resetCode(): void;
  clearOutput(): void;
  run(): Promise<void>;
}

export const useCompilerStore = create<Workspace>((set, get) => ({
  settings: defaults,
  code: languages.cpp.template,
  stdin: "",
  hydrated: false,
  status: "Ready",
  result: null,
  elapsed: 0,
  hydrate() {
    const settings = restore(defaults);
    apply(settings);
    set({ settings, ...buffers(settings.language), hydrated: true });
  },
  update(patch) {
    const state = get();
    if (patch.language && state.status === "Running") return;
    const settings = { ...state.settings, ...patch };
    apply(settings);
    save("compiler_settings", JSON.stringify(settings));
    set(
      settings.language !== state.settings.language
        ? { settings, ...buffers(settings.language), status: "Ready", result: null, elapsed: 0 }
        : { settings }
    );
  },
  edit(code) {
    save(`compiler_draft_${get().settings.language}`, code);
    set({ code });
  },
  input(stdin) {
    save(`compiler_stdin_${get().settings.language}`, stdin);
    set({ stdin });
  },
  resetCode() {
    const lang = get().settings.language;
    const template = languages[lang].template;
    save(`compiler_draft_${lang}`, template);
    set({ code: template, status: "Ready", result: null, elapsed: 0 });
  },
  clearOutput() {
    if (get().status === "Running") return;
    set({ status: "Ready", result: null, elapsed: 0 });
  },
  async run() {
    const { settings, code, stdin, status, hydrated } = get();
    if (!hydrated || status === "Running") return;
    if (!code.trim()) {
      set({
        status: "Runtime Error",
        elapsed: 0,
        result: { stdout: "", stderr: "", compileOutput: "", exitCode: -1, signal: null, error: "Write some code before running." },
      });
      return;
    }
    set({ status: "Running", result: null, elapsed: 0 });
    const start = performance.now();
    try {
      const res = await fetch("/api/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: settings.language, code, stdin }),
        signal: AbortSignal.timeout(30000),
      });
      const result: ExecutionResult = await res.json();
      if (typeof result.exitCode !== "number") throw new Error("Invalid execution response.");
      const stage = res.headers.get("X-Execution-Status");
      const nextStatus: Status =
        stage === "timeout"
          ? "Timeout"
          : stage === "compile"
            ? "Compile Error"
            : result.exitCode === 0 && !result.signal && !result.error
              ? "Success"
              : "Runtime Error";
      set({ result, status: nextStatus, elapsed: performance.now() - start });
    } catch (err) {
      const timeout = err instanceof Error && err.name === "TimeoutError";
      set({
        status: timeout ? "Timeout" : "Runtime Error",
        elapsed: performance.now() - start,
        result: {
          stdout: "",
          stderr: "",
          compileOutput: "",
          exitCode: -1,
          signal: null,
          error: timeout ? "Execution request timed out." : "Could not reach the execution service. Please try again.",
        },
      });
    }
  },
}));
