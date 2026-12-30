"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { defaultFonts, fontStack } from "@/lib/types";
import { useCompilerStore } from "@/store/useCompilerStore";
import { Button } from "./ui/button";

function primaryName(stack: string): string {
  const first = stack.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
  return first === "ui-monospace" ? "System Mono" : first;
}

let cachedSystemFonts: string[] | null = null;

export default function FontSelector() {
  const { fontFamily, fontSize, ligatures, autocomplete, wordWrap } = useCompilerStore(s => s.settings);
  const update = useCompilerStore(s => s.update);
  const [open, setOpen] = useState(false);
  const [systemFonts, setSystemFonts] = useState<string[] | null>(cachedSystemFonts);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (cachedSystemFonts !== null) return;
    let active = true;
    fetch("/api/fonts")
      .then(res => res.json())
      .then((data: { fonts?: string[] }) => {
        const list = Array.isArray(data.fonts) ? data.fonts : [];
        cachedSystemFonts = list;
        if (active) setSystemFonts(list);
      })
      .catch(() => {
        cachedSystemFonts = [];
        if (active) setSystemFonts([]);
      });
    return () => { active = false; };
  }, []);

  const currentName = primaryName(fontFamily);

  const fontOptions = useMemo(() => {
    const base = systemFonts && systemFonts.length > 0 ? [...systemFonts, "System Mono"] : defaultFonts;
    const set = new Set(base);
    if (currentName && !set.has(currentName)) {
      return [currentName, ...Array.from(set)];
    }
    return Array.from(set);
  }, [systemFonts, currentName]);

  useEffect(() => {
    if (!open) return;
    function dismiss(e: Event) {
      if (e.target instanceof Node && !container.current?.contains(e.target)) setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div className="font-control" ref={container}>
      <Button
        ref={trigger}
        variant="ghost"
        className="icon-button font-trigger"
        aria-label="Editor font settings"
        title="Editor font settings"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Aa
      </Button>
      {open && (
        <div className="font-popover" role="group" aria-label="Editor font settings">
          <div className="popover-field">
            <label htmlFor="editor-font-family">
              <span>Editor font</span>
              {systemFonts && systemFonts.length > 0 && (
                <span className="font-badge">{systemFonts.length} local</span>
              )}
            </label>
            <select
              id="editor-font-family"
              value={currentName}
              onChange={e => update({ fontFamily: fontStack(e.target.value) })}
            >
              {fontOptions.map(name => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className="popover-field">
            <label htmlFor="editor-font-size">Font size</label>
            <select
              id="editor-font-size"
              value={fontSize}
              onChange={e => update({ fontSize: Number(e.target.value) })}
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={11 + i}>
                  {11 + i} px
                </option>
              ))}
            </select>
          </div>
          <label className="popover-toggle">
            <span>Font ligatures</span>
            <input
              type="checkbox"
              checked={ligatures}
              onChange={e => update({ ligatures: e.target.checked })}
            />
          </label>
          <label className="popover-toggle">
            <span>Autocomplete</span>
            <input
              type="checkbox"
              checked={autocomplete}
              onChange={e => update({ autocomplete: e.target.checked })}
            />
          </label>
          <label className="popover-toggle">
            <span>Word wrap</span>
            <input
              type="checkbox"
              checked={wordWrap}
              onChange={e => update({ wordWrap: e.target.checked })}
            />
          </label>
        </div>
      )}
    </div>
  );
}
