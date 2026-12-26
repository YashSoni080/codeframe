export const languages = {
  cpp: {
    label: "C++",
    judge0Id: 105,
    wandboxCompiler: "gcc-13.2.0",
    filename: "main.cpp",
    template:
      '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    cout << "Hello World\\n"; \n\n    return 0;\n}\n',
  },
  javascript: {
    label: "JavaScript",
    judge0Id: 102,
    wandboxCompiler: "nodejs-20.17.0",
    filename: "main.js",
    template: 'console.log("Hello, World!");\n',
  },
  typescript: {
    label: "TypeScript",
    judge0Id: 101,
    wandboxCompiler: "typescript-5.6.2",
    filename: "main.ts",
    template: 'const message: string = "Hello, World!";\nconsole.log(message);\n',
  },
  python: {
    label: "Python",
    judge0Id: 113,
    wandboxCompiler: "cpython-3.14.10",
    filename: "main.py",
    template: 'print("Hello, World!")\n',
  },
} as const;

export type Language = keyof typeof languages;
export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && Object.hasOwn(languages, value);
}
