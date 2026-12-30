"use client";
import { useEffect, useRef, useState } from "react";
import Editor, { loader, type Monaco } from "@monaco-editor/react";
import { Check, Copy, Download, Plus, RotateCcw, X } from "lucide-react";
import { languages } from "@/lib/languages";
import minLight from "@/lib/themes/min-light.json";
import minDark from "@/lib/themes/min-dark.json";
import { useCompilerStore } from "@/store/useCompilerStore";
import { Button } from "./ui/button";

loader.config({ paths: { vs: "/monaco/vs" } });

const LANG_CONFIG: Record<string, { control: Set<string>; constants: Set<string>; pattern: RegExp }> = {
  cpp: {
    control: new Set([
      "if", "else", "for", "while", "do", "switch", "case", "return", "sizeof",
      "alignof", "decltype", "static_assert", "catch", "throw", "new", "delete",
      "typeid", "noexcept", "namespace", "using", "class", "struct", "enum",
      "template", "typename", "public", "private", "protected", "virtual", "override",
    ]),
    constants: new Set(["true", "false", "nullptr", "NULL"]),
    pattern:
      /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|^[ \t]*#[^\n]*|\b([A-Za-z_]\w*)\b(?=\s*\()|\b(true|false|nullptr|NULL)\b/gm,
  },
  javascript: {
    control: new Set([
      "if", "else", "for", "while", "do", "switch", "case", "return", "typeof",
      "instanceof", "catch", "throw", "new", "delete", "void", "await", "async",
      "function", "class", "import", "export", "super", "try", "finally", "yield",
    ]),
    constants: new Set(["true", "false", "null", "undefined", "NaN", "Infinity"]),
    pattern:
      /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b([A-Za-z_$][\w$]*)\b(?=\s*\()|\b(true|false|null|undefined|NaN|Infinity)\b/gm,
  },
  typescript: {
    control: new Set([
      "if", "else", "for", "while", "do", "switch", "case", "return", "typeof",
      "instanceof", "catch", "throw", "new", "delete", "void", "await", "async",
      "function", "class", "import", "export", "super", "try", "finally", "yield",
      "type", "interface", "enum", "keyof", "as", "is",
    ]),
    constants: new Set(["true", "false", "null", "undefined", "NaN", "Infinity"]),
    pattern:
      /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b([A-Za-z_$][\w$]*)\b(?=\s*\()|\b(true|false|null|undefined|NaN|Infinity)\b/gm,
  },
  python: {
    control: new Set([
      "if", "elif", "else", "for", "while", "return", "yield", "def", "class",
      "import", "from", "as", "with", "except", "raise", "assert", "del", "lambda",
      "and", "or", "not", "in", "is", "pass", "break", "continue", "async", "await",
    ]),
    constants: new Set(["True", "False", "None"]),
    pattern:
      /#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b([A-Za-z_]\w*)\b(?=\s*\()|\b(True|False|None)\b/gm,
  },
};

let semanticRegistered = false;

function defineThemes(monaco: Monaco) {
  monaco.editor.defineTheme("min-light", { base: "vs", inherit: false, ...minLight });
  monaco.editor.defineTheme("min-dark", { base: "vs-dark", inherit: false, ...minDark });

  // Apply consistent semantic highlighting across all supported languages.
  if (!semanticRegistered) {
    semanticRegistered = true;
    const legend = { tokenTypes: ["function", "enumMember"], tokenModifiers: [] as string[] };
    for (const [langId, cfg] of Object.entries(LANG_CONFIG)) {
      monaco.languages.registerDocumentSemanticTokensProvider(langId, {
        getLegend: () => legend,
        provideDocumentSemanticTokens(model) {
          const text = model.getValue();
          const data: number[] = [];
          let prevLine = 0;
          let prevChar = 0;

          const lineStarts: number[] = [0];
          for (let i = 0; i < text.length; i++) {
            if (text.charCodeAt(i) === 10) lineStarts.push(i + 1);
          }

          const getPos = (offset: number) => {
            let lo = 0;
            let hi = lineStarts.length - 1;
            while (lo < hi) {
              const mid = (lo + hi + 1) >> 1;
              if (lineStarts[mid] <= offset) lo = mid;
              else hi = mid - 1;
            }
            return { line: lo, col: offset - lineStarts[lo] };
          };

          cfg.pattern.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = cfg.pattern.exec(text)) !== null) {
            const fnName = match[1];
            const constName = match[2];
            let tokenType = -1;
            let tokenText = "";

            if (fnName && !cfg.control.has(fnName)) {
              tokenType = 0;
              tokenText = fnName;
            } else if (constName && cfg.constants.has(constName)) {
              tokenType = 1;
              tokenText = constName;
            } else {
              continue;
            }

            const { line, col } = getPos(match.index);
            const deltaLine = line - prevLine;
            const deltaStart = deltaLine === 0 ? col - prevChar : col;
            data.push(deltaLine, deltaStart, tokenText.length, tokenType, 0);
            prevLine = line;
            prevChar = col;
          }

          return { data: new Uint32Array(data) };
        },
        releaseDocumentSemanticTokens() {},
      });
    }
  }
}

export default function EditorPanel() {
  const settings = useCompilerStore(s => s.settings);
  const tabs = useCompilerStore(s => s.tabs);
  const activeTabId = useCompilerStore(s => s.activeTabId);
  const code = useCompilerStore(s => s.code);
  const hydrated = useCompilerStore(s => s.hydrated);
  const edit = useCompilerStore(s => s.edit);
  const addTab = useCompilerStore(s => s.addTab);
  const selectTab = useCompilerStore(s => s.selectTab);
  const closeTab = useCompilerStore(s => s.closeTab);
  const renameTab = useCompilerStore(s => s.renameTab);
  const resetCode = useCompilerStore(s => s.resetCode);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const monacoRef = useRef<Monaco | null>(null);
  const activeTab = tabs.find(t => t.id === activeTabId) ?? tabs[0];
  const language = languages[settings.language];
  const activeFilename = activeTab?.name ?? language.filename;
  const isModified = code !== language.template;

  useEffect(() => () => clearTimeout(timer.current), []);

  // Re-measure font metrics whenever font settings change so cursors and selections stay aligned.
  useEffect(() => {
    const monaco = monacoRef.current;
    if (!monaco) return;
    let cancelled = false;
    const remeasure = () => {
      if (!cancelled) monaco.editor.remeasureFonts();
    };
    remeasure();
    void document.fonts?.ready.then(remeasure);
    return () => { cancelled = true; };
  }, [settings.fontFamily, settings.fontSize, settings.ligatures]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setCopyError(false);
    } catch {
      setCopyError(true);
      setCopied(false);
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setCopied(false); setCopyError(false); }, 1600);
  }

  function download() {
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = activeFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function startRename(id: string, currentName: string) {
    setRenamingId(id);
    setRenameDraft(currentName);
  }

  function commitRename() {
    if (renamingId && renameDraft.trim()) {
      renameTab(renamingId, renameDraft.trim());
    }
    setRenamingId(null);
  }

  return (
    <section className="panel" aria-label="Source editor">
      <div className="panel-head editor-head">
        <div className="tab-bar" role="tablist" aria-label="Open files">
          {tabs.map(tab => {
            const active = tab.id === activeTabId;
            const renaming = renamingId === tab.id;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={active}
                className={`editor-tab${active ? " is-active" : ""}`}
                onClick={() => { if (!renaming) selectTab(tab.id); }}
                onDoubleClick={() => startRename(tab.id, tab.name)}
                title={`${tab.name} (double-click to rename)`}
              >
                {renaming ? (
                  <input
                    className="tab-rename-input"
                    value={renameDraft}
                    autoFocus
                    onClick={e => e.stopPropagation()}
                    onChange={e => setRenameDraft(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={e => {
                      if (e.key === "Enter") commitRename();
                      if (e.key === "Escape") setRenamingId(null);
                    }}
                  />
                ) : (
                  <>
                    <span className="tab-lang-dot" data-lang={tab.language} aria-hidden="true" />
                    <span className="tab-label">{tab.name}</span>
                  </>
                )}
                {tabs.length > 1 && (
                  <button
                    type="button"
                    className="tab-close"
                    aria-label={`Close ${tab.name}`}
                    onClick={e => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            className="tab-add"
            onClick={addTab}
            aria-label="New tab"
            title="New tab"
          >
            <Plus size={14} />
          </button>
        </div>
        <div className="panel-actions">
          {isModified && (
            <Button
              variant="ghost"
              className="compact-button"
              onClick={resetCode}
              aria-label="Reset code to template"
              title="Reset to template"
            >
              <RotateCcw size={14} />
              <span className="action-label">Reset</span>
            </Button>
          )}
          <Button
            variant="ghost"
            className="compact-button"
            onClick={download}
            aria-label={`Download ${activeFilename}`}
            title={`Download ${activeFilename}`}
          >
            <Download size={14} />
            <span className="action-label">Download</span>
          </Button>
          <Button
            variant="ghost"
            className="compact-button"
            onClick={copy}
            aria-label="Copy code"
            title="Copy code"
          >
            {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
            <span className="action-label">{copied ? "Copied" : copyError ? "Failed" : "Copy"}</span>
          </Button>
        </div>
      </div>
      <div className="editor-body">
        {hydrated && (
          <Editor
            height="100%"
            path={`${activeTabId}/${activeFilename}`}
            language={settings.language}
            value={code}
            theme={`min-${settings.theme}`}
            beforeMount={defineThemes}
            onMount={(ed, monaco) => {
              monacoRef.current = monaco;
              ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                void useCompilerStore.getState().run();
              });
              void document.fonts?.ready.then(() => monaco.editor.remeasureFonts());
            }}
            onChange={value => edit(value ?? "")}
            options={{
              fontFamily: settings.fontFamily,
              fontSize: settings.fontSize,
              fontLigatures: settings.ligatures,
              quickSuggestions: settings.autocomplete,
              suggestOnTriggerCharacters: settings.autocomplete,
              acceptSuggestionOnEnter: settings.autocomplete ? "on" : "off",
              parameterHints: { enabled: settings.autocomplete },
              wordBasedSuggestions: settings.autocomplete ? "matchingDocuments" : "off",
              wordWrap: settings.wordWrap ? "on" : "off",
              lineNumbers: "on",
              lineNumbersMinChars: 3,
              minimap: { enabled: false },
              stickyScroll: { enabled: false },
              autoIndent: "full",
              matchBrackets: "always",
              bracketPairColorization: { enabled: false },
              tabSize: 4,
              automaticLayout: true,
              scrollBeyondLastLine: false,
              folding: false,
              overviewRulerLanes: 0,
              scrollbar: { useShadows: false, verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
              padding: { top: 12, bottom: 12 },
              lineHeight: Math.round(settings.fontSize * 1.6),
              cursorSmoothCaretAnimation: "on",
              smoothScrolling: true,
              renderLineHighlight: "line",
              "semanticHighlighting.enabled": true,
              fixedOverflowWidgets: true,
            }}
          />
        )}
      </div>
    </section>
  );
}
