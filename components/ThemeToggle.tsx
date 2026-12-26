"use client";
import { Sun, Moon } from "lucide-react";
import { useCompilerStore } from "@/store/useCompilerStore";
import { Button } from "./ui/button";
export default function ThemeToggle() {
  const dark = useCompilerStore(s => s.settings.theme === "dark");
  const update = useCompilerStore(s => s.update);
  const label = `Switch to ${dark ? "light" : "dark"} theme`;
  return <Button variant="outline" className="icon-button" aria-label={label} title={label} onClick={() => update({ theme: dark ? "light" : "dark" })}>
    {dark ? <Moon size={16} /> : <Sun size={16} />}
  </Button>;
}
