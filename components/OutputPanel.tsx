"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Trash2 } from "lucide-react";
import type { Language } from "@/lib/languages";
import { useCompilerStore } from "@/store/useCompilerStore";
import { Button } from "./ui/button";

const MIN_IO_SPLIT = 20;
const MAX_IO_SPLIT = 80;

// Strip comments and string literals before checking whether a program reads from stdin.
function stripCommentsAndStrings(code: string, language: Language): string {
  if (language === "python") {
    return code.replace(
      /#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,
      " "
    );
  }
  return code.replace(
    /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g,
    " "
  );
}

function codeReadsInput(code: string, language: Language): boolean {
  const cleaned = stripCommentsAndStrings(code, language);
  if (language === "cpp") {
    return /\b(cin|wcin|scanf|sscanf|fscanf|getline|getchar|fgetc|getc|fgets|gets|read)\b/.test(cleaned);
  }
  if (language === "python") {
    return /\b(input\s*\(|sys\.stdin|fileinput\b)/.test(cleaned);
  }
  // javascript / typescript
  return /\b(readline|process\.stdin|readFileSync\s*\(\s*0\b|prompt\s*\()/.test(cleaned);
}

export default function OutputPanel() {
  const settings = useCompilerStore(s => s.settings);
  const code = useCompilerStore(s => s.code);
  const status = useCompilerStore(s => s.status);
  const result = useCompilerStore(s => s.result);
  const transcript = useCompilerStore(s => s.transcript);
  const sessionId = useCompilerStore(s => s.sessionId);
  const elapsed = useCompilerStore(s => s.elapsed);
  const stdin = useCompilerStore(s => s.stdin);
  const input = useCompilerStore(s => s.input);
  const sendInput = useCompilerStore(s => s.sendInput);
  const clearOutput = useCompilerStore(s => s.clearOutput);

  const [ioSplit, setIoSplit] = useState(45);
  const [lineInput, setLineInput] = useState("");
  const [manualInputOpen, setManualInputOpen] = useState(false);
  const ioDragging = useRef(false);
  const ioRef = useRef<HTMLDivElement>(null);
  const consoleRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const busy = status === "Running" || status === "Compiling";
  const runningInteractive = settings.outputMode === "console" && status === "Running" && Boolean(sessionId);
  const expectsInput = useMemo(
    () => codeReadsInput(code, settings.language),
    [code, settings.language]
  );
  const interactiveActive = runningInteractive && (expectsInput || manualInputOpen);

  useEffect(() => {
    if (!runningInteractive) {
      setManualInputOpen(false);
      setLineInput("");
    }
  }, [runningInteractive]);

  useEffect(() => {
    if (interactiveActive) {
      inputRef.current?.focus();
    }
  }, [interactiveActive]);

  useEffect(() => {
    if (settings.outputMode === "console" && consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [transcript, result, interactiveActive, settings.outputMode]);

  function startIoResize(e: ReactPointerEvent<HTMLDivElement>) {
    ioDragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    document.body.classList.add("is-resizing-row");
  }

  function onIoResize(e: ReactPointerEvent<HTMLDivElement>) {
    if (!ioDragging.current || !ioRef.current) return;
    const rect = ioRef.current.getBoundingClientRect();
    const pct = ((e.clientY - rect.top) / rect.height) * 100;
    setIoSplit(Math.min(MAX_IO_SPLIT, Math.max(MIN_IO_SPLIT, pct)));
  }

  function stopIoResize(e: ReactPointerEvent<HTMLDivElement>) {
    if (!ioDragging.current) return;
    ioDragging.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
    document.body.classList.remove("is-resizing-row");
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!interactiveActive) return;
    const value = lineInput;
    setLineInput("");
    void sendInput(value);
  }

  const timedOut = status === "Timeout" || result?.exitCode === 124;
  const badge = timedOut ? "Timeout" : result?.error ? "Error" : status;
  const messages = [result?.compileOutput, result?.stderr, result?.error];
  if (timedOut && !messages.includes("Execution timed out")) messages.push("Execution timed out");
  if (result && badge === "Runtime Error" && !messages.some(Boolean)) {
    messages.push(
      result.signal
        ? `Program terminated with signal ${result.signal}.`
        : `Program exited with code ${result.exitCode}.`
    );
  }
  const diagnostics = messages.filter(Boolean).join("\n");

  const metaParts: string[] = [];
  if (result) {
    metaParts.push(`${(elapsed / 1000).toFixed(2)}s`);
    if (typeof result.memory === "number" && result.memory > 0) {
      metaParts.push(`${(result.memory / 1024).toFixed(1)} MB`);
    }
  }

  const hasConsoleContent = transcript.length > 0 || Boolean(result?.stdout) || Boolean(diagnostics);

  return (
    <section className="panel output-panel" aria-label="Output">
      <div className="panel-head">
        <h2>Output</h2>
        <div className="run-status" role="status">
          {metaParts.length > 0 && (
            <span className="run-meta" aria-label="Execution metrics">
              {metaParts.join(" · ")}
            </span>
          )}
          <span className="status" data-status={badge}>
            {busy ? <span className="spinner" /> : <span className="status-dot" />}
            {badge}
          </span>
          {result && !busy && (
            <Button
              variant="ghost"
              className="icon-button clear-button"
              onClick={clearOutput}
              aria-label="Clear output"
              title="Clear output"
            >
              <Trash2 size={14} />
            </Button>
          )}
        </div>
      </div>
      {settings.outputMode === "io" ? (
        <div
          className="io-body"
          ref={ioRef}
          style={{ ["--io-split" as string]: `${ioSplit}%` }}
        >
          <div className="io-pane">
            <label htmlFor="stdin">Input</label>
            <textarea
              id="stdin"
              spellCheck={false}
              value={stdin}
              onChange={e => input(e.target.value)}
              placeholder="Enter program input..."
            />
          </div>
          <div
            className="io-splitter"
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize input and output panes"
            onPointerDown={startIoResize}
            onPointerMove={onIoResize}
            onPointerUp={stopIoResize}
            onPointerCancel={stopIoResize}
            onDoubleClick={() => setIoSplit(45)}
          />
          <div className="io-pane">
            <h3 id="output-label">Output</h3>
            <pre aria-labelledby="output-label" className="io-box">
              {result?.stdout}
              {diagnostics && (
                <>
                  {result?.stdout && !result.stdout.endsWith("\n") ? "\n" : ""}
                  <span className="error-text">{diagnostics}</span>
                </>
              )}
            </pre>
          </div>
        </div>
      ) : (
        <div
          className="console-body"
          ref={consoleRef}
          onClick={() => {
            if (interactiveActive) inputRef.current?.focus();
          }}
        >
          {transcript.length > 0 ? (
            <pre className="console-stream">
              {transcript.map((entry, idx) => (
                <span
                  key={idx}
                  className={
                    entry.kind === "stderr" || entry.kind === "compile"
                      ? "error-text"
                      : entry.kind === "stdin"
                        ? "console-stdin-echo"
                        : undefined
                  }
                >
                  {entry.text}
                </span>
              ))}
              {result?.error && <span className="error-text">{`\n${result.error}`}</span>}
            </pre>
          ) : (
            <>
              {result?.stdout && <pre>{result.stdout}</pre>}
              {diagnostics && <pre className="error-text">{diagnostics}</pre>}
            </>
          )}

          {interactiveActive && (
            <form className="console-input-row" onSubmit={handleSubmit}>
              <span className="console-prompt" aria-hidden="true">›</span>
              <input
                ref={inputRef}
                type="text"
                className="console-input"
                value={lineInput}
                onChange={e => setLineInput(e.target.value)}
                placeholder="Type input and press Enter…"
                spellCheck={false}
                autoComplete="off"
                aria-label="Console input"
              />
            </form>
          )}

          {runningInteractive && !interactiveActive && (
            <button
              type="button"
              className="console-show-input"
              onClick={() => setManualInputOpen(true)}
            >
              Send input…
            </button>
          )}

          {!hasConsoleContent && !interactiveActive && (
            <p className="empty-state">
              {status === "Compiling"
                ? "Compiling…"
                : busy
                  ? "Running code…"
                  : "Press Ctrl+Enter or click Run to execute."}
            </p>
          )}
          {result && status === "Success" && !hasConsoleContent && (
            <p className="empty-state">Program finished without output.</p>
          )}
          {result && status === "Stopped" && !hasConsoleContent && (
            <p className="empty-state">Program stopped.</p>
          )}
        </div>
      )}
    </section>
  );
}
