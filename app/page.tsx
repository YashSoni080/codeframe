"use client";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import Toolbar from "@/components/Toolbar";
import EditorPanel from "@/components/EditorPanel";
import OutputPanel from "@/components/OutputPanel";
import { exitFullscreenMode } from "@/components/FullscreenToggle";
import { Minimize2 } from "lucide-react";
import { flush } from "@/lib/storage";
import { useCompilerStore } from "@/store/useCompilerStore";

const MIN_SPLIT = 32;
const MAX_SPLIT = 78;

export default function Page() {
  const [split, setSplit] = useState(60);
  const dragging = useRef(false);
  const panelsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    useCompilerStore.getState().hydrate();
    function key(e: KeyboardEvent) {
      if (!e.isComposing && (e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        if (!e.repeat) void useCompilerStore.getState().run();
      }
    }
    const hide = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("keydown", key);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      flush();
      window.removeEventListener("keydown", key);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);

  function startResize(e: ReactPointerEvent<HTMLDivElement>) {
    if (window.innerWidth <= 767) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    document.body.classList.add("is-resizing");
  }

  function onResize(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging.current || !panelsRef.current) return;
    const rect = panelsRef.current.getBoundingClientRect();
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    setSplit(Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, pct)));
  }

  function stopResize(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    dragging.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
    document.body.classList.remove("is-resizing");
  }

  return (
    <main
      className="workspace"
      aria-label="Codeframe workspace"
      style={{ ["--split" as string]: `${split}%` }}
    >
      <Toolbar />
      <div className="panels" ref={panelsRef}>
        <EditorPanel />
        <div
          className="resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize editor and output panels"
          onPointerDown={startResize}
          onPointerMove={onResize}
          onPointerUp={stopResize}
          onPointerCancel={stopResize}
          onDoubleClick={() => setSplit(60)}
        />
        <OutputPanel />
      </div>
      <button
        type="button"
        className="exit-fullscreen-btn"
        aria-label="Exit fullscreen"
        title="Exit fullscreen (Esc)"
        onClick={exitFullscreenMode}
      >
        <Minimize2 size={14} />
        <span>Exit fullscreen</span>
      </button>
    </main>
  );
}
