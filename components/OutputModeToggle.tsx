"use client";
import { useCompilerStore } from "@/store/useCompilerStore";
export default function OutputModeToggle() {
  const mode = useCompilerStore(s => s.settings.outputMode);
  const update = useCompilerStore(s => s.update);
  return <div className="segmented" role="group" aria-label="Output mode">
    <button aria-pressed={mode === "console"} onClick={() => update({ outputMode: "console" })}>Console</button>
    <button aria-pressed={mode === "io"} onClick={() => update({ outputMode: "io" })}>I/O Format</button>
  </div>;
}
