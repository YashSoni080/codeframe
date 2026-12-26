"use client";
import { create } from "zustand";
import { isLanguage, languages, type Language } from "@/lib/languages";
import { read, restore, save } from "@/lib/storage";
import { fontStack, type EditorTab, type ExecutionResult, type Settings, type Status } from "@/lib/types";

const defaults: Settings = {
  theme: "light",
  language: "cpp",
  outputMode: "console",
  fontFamily: fontStack("Cascadia Code"),
  fontSize: 14,
  ligatures: true,
  autocomplete: true,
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
        const valid: EditorTab[] = parsed.tabs
          .filter(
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

const initialTab: EditorTab = {
  id: "initial",
  name: languages.cpp.filename,
  language: "cpp",
  code: languages.cpp.template,
};

interface Workspace {
  settings: Settings;
  tabs: EditorTab[];
  activeTabId: string;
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
  addTab(): void;
  selectTab(id: string): void;
  closeTab(id: string): void;
  renameTab(id: string, name: string): void;
  resetCode(): void;
  clearOutput(): void;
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
  elapsed: 0,
  hydrate() {
    const settings = restore(defaults);
    const { tabs, activeTabId } = loadInitialTabs(settings.language);
    const active = tabs.find(t => t.id === activeTabId) ?? tabs[0];
    const nextSettings = { ...settings, language: active.language };
    apply(nextSettings);
    set({
      settings: nextSettings,
      tabs,
      activeTabId: active.id,
      code: active.code,
      stdin: read(`compiler_stdin_${active.language}`) ?? "",
      hydrated: true,
    });
  },
  update(patch) {
    const state = get();
    if (patch.language && state.status === "Running") return;
    const settings = { ...state.settings, ...patch };
    apply(settings);
    save("compiler_settings", JSON.stringify(settings));

    if (patch.language && patch.language !== state.settings.language) {
      const prevLang = state.settings.language;
      const nextLang = patch.language;
      const newExt = extFor(nextLang);
      const isStarterOrEmpty =
        !state.code.trim() || state.code === languages[prevLang].template;
      const nextCode = isStarterOrEmpty ? languages[nextLang].template : state.code;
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
        stdin: read(`compiler_stdin_${nextLang}`) ?? state.stdin,
        status: "Ready",
        result: null,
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
    save(`compiler_stdin_${get().settings.language}`, stdin);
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
      status: "Ready",
      result: null,
      elapsed: 0,
    });
  },
  selectTab(id) {
    const state = get();
    if (id === state.activeTabId) return;
    const target = state.tabs.find(t => t.id === id);
    if (!target) return;
    const nextSettings = { ...state.settings, language: target.language };
    persistTabs(state.tabs, target.id);
    save("compiler_settings", JSON.stringify(nextSettings));
    set({
      settings: nextSettings,
      activeTabId: target.id,
      code: target.code,
      stdin: read(`compiler_stdin_${target.language}`) ?? state.stdin,
      status: "Ready",
      result: null,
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
    const nextSettings = { ...state.settings, language: nextActive.language };
    persistTabs(tabs, nextActive.id);
    save("compiler_settings", JSON.stringify(nextSettings));
    set({
      settings: nextSettings,
      tabs,
      activeTabId: nextActive.id,
      code: nextActive.code,
      stdin: read(`compiler_stdin_${nextActive.language}`) ?? state.stdin,
      status: "Ready",
      result: null,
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
    set({ tabs: nextTabs, code: template, status: "Ready", result: null, elapsed: 0 });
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
