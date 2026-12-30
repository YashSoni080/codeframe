"use client";
import { create } from "zustand";
import { isLanguage, languages, type Language } from "@/lib/languages";
import { read, restore, save } from "@/lib/storage";
import {
  fontStack,
  type ConsoleEntry,
  type EditorTab,
  type ExecutionResult,
  type Settings,
  type Status,
} from "@/lib/types";

const defaults: Settings = {
  theme: "light",
  language: "cpp",
  outputMode: "console",
  fontFamily: fontStack("Cascadia Code"),
  fontSize: 14,
  ligatures: true,
  autocomplete: true,
  wordWrap: false,
};

function makeId() {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function extFor(language: Language): string {
  return languages[language].filename.split(".").pop() ?? "txt";
}

function nextTabName(tabs: EditorTab[], language: Language): string {
  const ext = extFor(language);
  const used = new Set(tabs.map(t => t.name.toLowerCase()));
  if (!used.has(`main.${ext}`)) return `main.${ext}`;
  for (let i = 2; i < 100; i++) {
    const candidate = `file${i}.${ext}`;
    if (!used.has(candidate)) return candidate;
  }
  return `file-${Date.now()}.${ext}`;
}

function loadInitialTabs(fallbackLanguage: Language): { tabs: EditorTab[]; activeTabId: string } {
  try {
    const raw = read("compiler_tabs");
    if (raw) {
      const parsed = JSON.parse(raw) as { tabs?: unknown; activeTabId?: unknown };
      if (Array.isArray(parsed.tabs)) {
        const valid: EditorTab[] = parsed.tabs.filter(
          (t): t is EditorTab =>
            Boolean(t) &&
            typeof t === "object" &&
            typeof (t as EditorTab).id === "string" &&
            typeof (t as EditorTab).name === "string" &&
            isLanguage((t as EditorTab).language) &&
            typeof (t as EditorTab).code === "string"
        );
        if (valid.length > 0) {
          const active = valid.find(t => t.id === parsed.activeTabId) ?? valid[0];
          return { tabs: valid, activeTabId: active.id };
        }
      }
    }
  } catch {
    // Ignore corrupt localStorage data and migrate from legacy drafts.
  }

  const migratedCode = read(`compiler_draft_${fallbackLanguage}`) ?? languages[fallbackLanguage].template;
  const firstTab: EditorTab = {
    id: makeId(),
    name: languages[fallbackLanguage].filename,
    language: fallbackLanguage,
    code: migratedCode,
  };
  return { tabs: [firstTab], activeTabId: firstTab.id };
}

function persistTabs(tabs: EditorTab[], activeTabId: string) {
  save("compiler_tabs", JSON.stringify({ tabs, activeTabId }));
}

function apply(settings: Settings) {
  const root = document.documentElement;
  root.classList.toggle("dark", settings.theme === "dark");
  root.style.setProperty("--font-mono", settings.fontFamily);
  root.style.setProperty("--editor-font-size", `${Math.min(16, Math.max(12, settings.fontSize - 1))}px`);
}

function appendEntry(entries: ConsoleEntry[], kind: ConsoleEntry["kind"], text: string): ConsoleEntry[] {
  if (!text) return entries;
  const last = entries[entries.length - 1];
  if (last && last.kind === kind) {
    return [...entries.slice(0, -1), { kind, text: last.text + text }];
  }
  return [...entries, { kind, text }];
}

const initialTab: EditorTab = {
  id: "initial",
  name: languages.cpp.filename,
  language: "cpp",
  code: languages.cpp.template,
};

let activeAbortController: AbortController | null = null;

interface Workspace {
  settings: Settings;
  tabs: EditorTab[];
  activeTabId: string;
  code: string;
  stdin: string;
  hydrated: boolean;
  status: Status;
  result: ExecutionResult | null;
  transcript: ConsoleEntry[];
  sessionId: string | null;
  elapsed: number;
  hydrate(): void;
  update(patch: Partial<Settings>): void;
  edit(code: string): void;
  input(stdin: string): void;
  addTab(): void;
  selectTab(id: string): void;
  closeTab(id: string): void;
  renameTab(id: string, name: string): void;
  resetCode(): void;
  clearOutput(): void;
  sendInput(line: string): Promise<void>;
  stop(): Promise<void>;
  run(): Promise<void>;
}

export const useCompilerStore = create<Workspace>((set, get) => ({
  settings: defaults,
  tabs: [initialTab],
  activeTabId: initialTab.id,
  code: languages.cpp.template,
  stdin: "",
  hydrated: false,
  status: "Ready",
  result: null,
  transcript: [],
  sessionId: null,
  elapsed: 0,
  hydrate() {
    const settings = restore(defaults);
    const { tabs, activeTabId } = loadInitialTabs(settings.language);
    const active = tabs.find(t => t.id === activeTabId) ?? tabs[0];
    const nextSettings = { ...settings, language: active.language };
    apply(nextSettings);
    // Input and Output always start clean on every launch (not restored from localStorage).
    set({
      settings: nextSettings,
      tabs,
      activeTabId: active.id,
      code: active.code,
      stdin: "",
      status: "Ready",
      result: null,
      transcript: [],
      sessionId: null,
      elapsed: 0,
      hydrated: true,
    });
  },
  update(patch) {
    const state = get();
    const busy = state.status === "Running" || state.status === "Compiling";
    if (patch.language && busy) return;
    const settings = { ...state.settings, ...patch };
    apply(settings);
    save("compiler_settings", JSON.stringify(settings));

    if (patch.language && patch.language !== state.settings.language) {
      const nextLang = patch.language;
      const newExt = extFor(nextLang);
      const nextCode = languages[nextLang].template;
      const tabs = state.tabs.map(tab => {
        if (tab.id !== state.activeTabId) return tab;
        const base = tab.name.replace(/\.[^.]+$/, "");
        const updatedName = `${base || "main"}.${newExt}`;
        return { ...tab, language: nextLang, name: updatedName, code: nextCode };
      });
      persistTabs(tabs, state.activeTabId);
      set({
        settings,
        tabs,
        code: nextCode,
        stdin: "",
        status: "Ready",
        result: null,
        transcript: [],
        sessionId: null,
        elapsed: 0,
      });
      return;
    }

    set({ settings });
  },
  edit(code) {
    const { tabs, activeTabId } = get();
    const nextTabs = tabs.map(tab => (tab.id === activeTabId ? { ...tab, code } : tab));
    persistTabs(nextTabs, activeTabId);
    set({ tabs: nextTabs, code });
  },
  input(stdin) {
    // Keep stdin transient (in-memory only) so it clears on app restart and language switch.
    set({ stdin });
  },
  addTab() {
    const state = get();
    const lang = state.settings.language;
    const newTab: EditorTab = {
      id: makeId(),
      name: nextTabName(state.tabs, lang),
      language: lang,
      code: languages[lang].template,
    };
    const tabs = [...state.tabs, newTab];
    persistTabs(tabs, newTab.id);
    set({
      tabs,
      activeTabId: newTab.id,
      code: newTab.code,
      stdin: "",
      status: "Ready",
      result: null,
      transcript: [],
      sessionId: null,
      elapsed: 0,
    });
  },
  selectTab(id) {
    const state = get();
    const busy = state.status === "Running" || state.status === "Compiling";
    if (busy || id === state.activeTabId) return;
    const target = state.tabs.find(t => t.id === id);
    if (!target) return;
    const languageChanged = target.language !== state.settings.language;
    const nextSettings = { ...state.settings, language: target.language };
    persistTabs(state.tabs, target.id);
    save("compiler_settings", JSON.stringify(nextSettings));
    set({
      settings: nextSettings,
      activeTabId: target.id,
      code: target.code,
      stdin: languageChanged ? "" : state.stdin,
      status: "Ready",
      result: null,
      transcript: [],
      sessionId: null,
      elapsed: 0,
    });
  },
  closeTab(id) {
    const state = get();
    if (state.tabs.length <= 1) return;
    const idx = state.tabs.findIndex(t => t.id === id);
    if (idx === -1) return;
    const tabs = state.tabs.filter(t => t.id !== id);
    if (id !== state.activeTabId) {
      persistTabs(tabs, state.activeTabId);
      set({ tabs });
      return;
    }
    const nextActive = tabs[Math.min(idx, tabs.length - 1)];
    const languageChanged = nextActive.language !== state.settings.language;
    const nextSettings = { ...state.settings, language: nextActive.language };
    persistTabs(tabs, nextActive.id);
    save("compiler_settings", JSON.stringify(nextSettings));
    set({
      settings: nextSettings,
      tabs,
      activeTabId: nextActive.id,
      code: nextActive.code,
      stdin: languageChanged ? "" : state.stdin,
      status: "Ready",
      result: null,
      transcript: [],
      sessionId: null,
      elapsed: 0,
    });
  },
  renameTab(id, name) {
    const clean = name.trim();
    if (!clean) return;
    const { tabs, activeTabId } = get();
    const nextTabs = tabs.map(tab => (tab.id === id ? { ...tab, name: clean } : tab));
    persistTabs(nextTabs, activeTabId);
    set({ tabs: nextTabs });
  },
  resetCode() {
    const { tabs, activeTabId, settings } = get();
    const template = languages[settings.language].template;
    const nextTabs = tabs.map(tab => (tab.id === activeTabId ? { ...tab, code: template } : tab));
    persistTabs(nextTabs, activeTabId);
    set({ tabs: nextTabs, code: template, status: "Ready", result: null, transcript: [], sessionId: null, elapsed: 0 });
  },
  clearOutput() {
    const { status } = get();
    if (status === "Running" || status === "Compiling") return;
    set({ status: "Ready", result: null, transcript: [], sessionId: null, elapsed: 0 });
  },
  async sendInput(line) {
    const { sessionId, transcript } = get();
    if (!sessionId) return;
    const data = `${line}\n`;
    set({ transcript: appendEntry(transcript, "stdin", data) });
    try {
      await fetch("/api/execute/input", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sessionId, data }),
      });
    } catch {
      // Session may have already exited.
    }
  },
  async stop() {
    const { sessionId } = get();
    if (sessionId) {
      try {
        await fetch("/api/execute/stop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: sessionId }),
        });
      } catch {
        // Ignore network errors while stopping.
      }
    }
    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
  },
  async run() {
    const { settings, code, stdin, status, hydrated } = get();
    if (!hydrated || status === "Running" || status === "Compiling") return;
    if (!code.trim()) {
      set({
        status: "Runtime Error",
        elapsed: 0,
        transcript: [],
        sessionId: null,
        result: { stdout: "", stderr: "", compileOutput: "", exitCode: -1, signal: null, error: "Write some code before running." },
      });
      return;
    }

    const start = performance.now();

    // Interactive streaming path for Console mode.
    if (settings.outputMode === "console") {
      activeAbortController?.abort();
      const controller = new AbortController();
      activeAbortController = controller;
      set({ status: "Running", result: null, transcript: [], sessionId: null, elapsed: 0 });

      let stdout = "";
      let stderr = "";
      let compileOutput = "";

      try {
        const res = await fetch("/api/execute/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: settings.language, code }),
          signal: controller.signal,
        });

        // Fall back to batch execution when interactive streaming isn't available (e.g. serverless/remote).
        if (res.status === 501) {
          activeAbortController = null;
          const batchRes = await fetch("/api/execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ language: settings.language, code, stdin }),
            signal: AbortSignal.timeout(30000),
          });
          const result: ExecutionResult = await batchRes.json();
          const stage = batchRes.headers.get("X-Execution-Status");
          const nextStatus: Status =
            stage === "timeout"
              ? "Timeout"
              : stage === "compile"
                ? "Compile Error"
                : result.exitCode === 0 && !result.signal && !result.error
                  ? "Success"
                  : "Runtime Error";
          set({ result, status: nextStatus, elapsed: performance.now() - start, sessionId: null });
          return;
        }

        if (!res.body) throw new Error("No execution stream returned.");

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            const event = JSON.parse(line) as {
              type: string;
              id?: string;
              phase?: string;
              data?: string;
              exitCode?: number;
              signal?: string | null;
              cpuTime?: string;
              timedOut?: boolean;
              stopped?: boolean;
              error?: string;
              stage?: string;
            };

            if (event.type === "session" && event.id) {
              set({ sessionId: event.id });
            } else if (event.type === "phase") {
              set({ status: event.phase === "compiling" ? "Compiling" : "Running" });
            } else if (event.type === "stdout" && event.data) {
              stdout += event.data;
              set(s => ({ transcript: appendEntry(s.transcript, "stdout", event.data!) }));
            } else if (event.type === "stderr" && event.data) {
              stderr += event.data;
              set(s => ({ transcript: appendEntry(s.transcript, "stderr", event.data!) }));
            } else if (event.type === "compile" && event.data) {
              compileOutput += event.data;
              set(s => ({ transcript: appendEntry(s.transcript, "compile", event.data!) }));
            } else if (event.type === "done") {
              const exitCode = typeof event.exitCode === "number" ? event.exitCode : -1;
              const nextStatus: Status = event.stopped
                ? "Stopped"
                : event.timedOut || event.stage === "timeout"
                  ? "Timeout"
                  : event.stage === "compile"
                    ? "Compile Error"
                    : exitCode === 0 && !event.signal && !event.error
                      ? "Success"
                      : "Runtime Error";
              set({
                sessionId: null,
                status: nextStatus,
                elapsed: performance.now() - start,
                result: {
                  stdout,
                  stderr,
                  compileOutput,
                  exitCode,
                  signal: event.signal ?? null,
                  cpuTime: event.cpuTime ?? null,
                  error: event.error,
                },
              });
            }
          }
        }
      } catch (err) {
        if (controller.signal.aborted) {
          set({
            sessionId: null,
            status: "Stopped",
            elapsed: performance.now() - start,
            result: { stdout, stderr, compileOutput, exitCode: 130, signal: null },
          });
        } else {
          set({
            sessionId: null,
            status: "Runtime Error",
            elapsed: performance.now() - start,
            result: {
              stdout,
              stderr,
              compileOutput,
              exitCode: -1,
              signal: null,
              error: "Could not reach the execution service. Please try again.",
            },
          });
        }
      } finally {
        if (activeAbortController === controller) {
          activeAbortController = null;
        }
      }
      return;
    }

    // Batch execution path for I/O Format mode.
    set({ status: "Running", result: null, transcript: [], sessionId: null, elapsed: 0 });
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
