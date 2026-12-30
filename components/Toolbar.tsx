"use client";
import { Play, Square, ChevronDown } from "lucide-react";
import { languages, type Language } from "@/lib/languages";
import { useCompilerStore } from "@/store/useCompilerStore";
import FontSelector from "./FontSelector";
import FullscreenToggle from "./FullscreenToggle";
import ThemeToggle from "./ThemeToggle";
import OutputModeToggle from "./OutputModeToggle";
import { Button } from "./ui/button";

export default function Toolbar() {
  const settings = useCompilerStore(s => s.settings);
  const status = useCompilerStore(s => s.status);
  const sessionId = useCompilerStore(s => s.sessionId);
  const hydrated = useCompilerStore(s => s.hydrated);
  const { update, run, stop } = useCompilerStore.getState();

  const busy = status === "Running" || status === "Compiling";

  return (
    <header className="toolbar" role="group" aria-label="Compiler controls">
      <div className="toolbar-group">
        <label className="select-control">
          <select
            disabled={busy}
            aria-label="Language"
            value={settings.language}
            onChange={e => update({ language: e.target.value as Language })}
          >
            {Object.entries(languages).map(([id, config]) => (
              <option key={id} value={id}>
                {config.label}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
        <Button
          disabled={!hydrated || busy}
          onClick={run}
          aria-label={busy ? status : "Run code"}
          title="Run code (Ctrl/Cmd + Enter)"
          className="run-button"
        >
          {busy ? <span className="spinner" /> : <Play size={14} fill="currentColor" />}
          <span className="run-label">{busy ? status : "Run"}</span>
        </Button>
        {busy && sessionId && (
          <Button
            variant="outline"
            onClick={stop}
            aria-label="Stop running program"
            title="Stop program"
            className="stop-button"
          >
            <Square size={12} fill="currentColor" />
            <span className="run-label">Stop</span>
          </Button>
        )}
      </div>
      <div className="toolbar-group output-tools">
        <OutputModeToggle />
        <div className="preferences">
          <FontSelector />
          <FullscreenToggle />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
