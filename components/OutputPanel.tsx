"use client";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Trash2 } from "lucide-react";
import { useCompilerStore } from "@/store/useCompilerStore";
import { Button } from "./ui/button";

const MIN_IO_SPLIT = 20;
const MAX_IO_SPLIT = 80;

export default function OutputPanel() {
  const settings = useCompilerStore(s => s.settings);
  const status = useCompilerStore(s => s.status);
  const result = useCompilerStore(s => s.result);
  const elapsed = useCompilerStore(s => s.elapsed);
  const stdin = useCompilerStore(s => s.stdin);
  const input = useCompilerStore(s => s.input);
  const clearOutput = useCompilerStore(s => s.clearOutput);

  const [ioSplit, setIoSplit] = useState(45);
  const ioDragging = useRef(false);
  const ioRef = useRef<HTMLDivElement>(null);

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

  const running = status === "Running";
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
    if (result.cpuTime) metaParts.push(`CPU ${result.cpuTime}s`);
    if (typeof result.memory === "number" && result.memory > 0) {
      metaParts.push(`${(result.memory / 1024).toFixed(1)} MB`);
    }
  }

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
            {running ? <span className="spinner" /> : <span className="status-dot" />}
            {badge}
          </span>
          {result && !running && (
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
        <div className="console-body">
          {result?.stdout && <pre>{result.stdout}</pre>}
          {diagnostics && <pre className="error-text">{diagnostics}</pre>}
          {!result && (
            <p className="empty-state">
              {running ? "Running code…" : "Press Ctrl+Enter or click Run to execute."}
            </p>
          )}
          {result && !diagnostics && !result.stdout && (
            <p className="empty-state">Program finished without output.</p>
          )}
        </div>
      )}
    </section>
  );
}
