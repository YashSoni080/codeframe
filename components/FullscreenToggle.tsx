"use client";
import { useEffect, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { Button } from "./ui/button";

export function exitFullscreenMode() {
  document.documentElement.classList.remove("is-fullscreen");
  window.dispatchEvent(new Event("codeframe:fullscreenchange"));
  if (document.fullscreenElement) {
    void document.exitFullscreen().catch(() => {});
  }
}

export function useFullscreenMode() {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const sync = () => {
      setIsFullscreen(document.documentElement.classList.contains("is-fullscreen"));
    };

    const onFullscreenChange = () => {
      if (!document.fullscreenElement && document.documentElement.classList.contains("is-fullscreen")) {
        document.documentElement.classList.remove("is-fullscreen");
      }
      sync();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && document.documentElement.classList.contains("is-fullscreen")) {
        exitFullscreenMode();
      }
    };

    sync();
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("codeframe:fullscreenchange", sync);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("codeframe:fullscreenchange", sync);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  async function toggle() {
    const next = !document.documentElement.classList.contains("is-fullscreen");
    document.documentElement.classList.toggle("is-fullscreen", next);
    setIsFullscreen(next);
    try {
      if (next && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Even if the browser blocks native fullscreen, editor + output still expand to 100% viewport.
    }
  }

  return { isFullscreen, toggle };
}

export default function FullscreenToggle() {
  const { isFullscreen, toggle } = useFullscreenMode();
  const label = isFullscreen ? "Exit fullscreen" : "Fullscreen editor & output";
  return (
    <Button
      variant="outline"
      className="icon-button"
      aria-label={label}
      title={label}
      onClick={toggle}
    >
      {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
    </Button>
  );
}
