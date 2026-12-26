import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Codeframe — Offline Compiler",
  description: "A fast, minimal workspace for C++, JavaScript, TypeScript, and Python.",
};

// Apply persisted theme and mono font before first paint to prevent light/dark flash.
const initScript = `(() => {
  try {
    const raw = localStorage.getItem("compiler_settings");
    const s = raw ? JSON.parse(raw) : {};
    const dark = s.theme === "dark" || (s.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    if (dark) document.documentElement.classList.add("dark");
    if (typeof s.fontFamily === "string" && s.fontFamily.trim()) {
      document.documentElement.style.setProperty("--font-mono", s.fontFamily);
    }
  } catch {}
})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: initScript }} />
        <link
          rel="icon"
          href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2318181b'/%3E%3Cpath d='m8 12 5 4-5 4m8 0h7' fill='none' stroke='white' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
