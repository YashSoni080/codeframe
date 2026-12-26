"use client";
import { Play, ChevronDown } from "lucide-react";
import { languages, type Language } from "@/lib/languages";
import { useCompilerStore } from "@/store/useCompilerStore";
import FontSelector from "./FontSelector";
import FullscreenToggle from "./FullscreenToggle";
import ThemeToggle from "./ThemeToggle";
import OutputModeToggle from "./OutputModeToggle";
import { Button } from "./ui/button";

export default function Toolbar() {
  const settings = useCompilerStore(s => s.settings);
  const running = useCompilerStore(s => s.status === "Running");
  const hydrated = useCompilerStore(s => s.hydrated);
  const { update, run } = useCompilerStore.getState();

  return (
    <header className="toolbar" role="group" aria-label="Compiler controls">
      <div className="toolbar-group">
        <label className="select-control">
          <select
            disabled={running}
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
          disabled={!hydrated || running}
          onClick={run}
          aria-label={running ? "Running" : "Run code"}
          title="Run code (Ctrl/Cmd + Enter)"
          className="run-button"
        >
          {running ? <span className="spinner" /> : <Play size={14} fill="currentColor" />}
          <span className="run-label">{running ? "Running" : "Run"}</span>
        </Button>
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
