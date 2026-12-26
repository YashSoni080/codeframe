import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NextResponse } from "next/server";

const execFileAsync = promisify(execFile);

const EXCLUDED_PATTERN = /emoji|signwriting|symbol|dingbat|nerd font icon|braille|music|math|fallback/i;

let cachedFonts: string[] | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 60_000;

export async function GET() {
  if (cachedFonts && Date.now() - cachedAt < CACHE_TTL_MS) {
    return NextResponse.json({ fonts: cachedFonts, source: "system" });
  }

  try {
    const { stdout } = await execFileAsync("fc-list", [":spacing=100", ":", "family"], {
      timeout: 3000,
      maxBuffer: 1024 * 512,
    });

    const unique = new Set<string>();
    for (const rawLine of stdout.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      // Some entries list aliases like "Fira Code,Fira Code Light"; take the base family name.
      const primary = line.split(",")[0].trim();
      if (!primary || EXCLUDED_PATTERN.test(primary)) continue;
      unique.add(primary);
    }

    const fonts = Array.from(unique).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    if (fonts.length > 0) {
      cachedFonts = fonts;
      cachedAt = Date.now();
      return NextResponse.json({ fonts, source: "system" });
    }
  } catch {
    // fc-list is unavailable (e.g., serverless/non-Linux environments); fall through cleanly.
  }

  return NextResponse.json({ fonts: [], source: "fallback" });
}
