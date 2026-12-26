import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isLanguage, languages, type Language } from "@/lib/languages";
import type { ExecutionResult } from "@/lib/types";

export const maxDuration = 30;
const MAX_CODE_LENGTH = 200_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;
const COMPILE_TIMEOUT_MS = 8_000;
const RUN_TIMEOUT_MS = 5_000;

// Skip remote Judge0 for 60s after it fails (e.g. HTTP 502) so fallback stays fast.
let judge0CooldownUntil = 0;
const JUDGE0_COOLDOWN_MS = 60_000;

// Cache compiled C++ binaries by source hash so re-running with new input skips recompilation.
const CPP_CACHE_DIR = join(tmpdir(), "codeframe-bin-cache");
const CPP_CACHE_MAX = 8;
const cppBinCache = new Map<string, string>();
let tsModuleCache: typeof import("typescript") | null = null;

async function getCachedCppBin(hash: string): Promise<string | null> {
  const bin = cppBinCache.get(hash);
  if (!bin) return null;
  try {
    await access(bin);
    // Refresh LRU order.
    cppBinCache.delete(hash);
    cppBinCache.set(hash, bin);
    return bin;
  } catch {
    cppBinCache.delete(hash);
    return null;
  }
}

function storeCppBin(hash: string, bin: string) {
  cppBinCache.delete(hash);
  cppBinCache.set(hash, bin);
  while (cppBinCache.size > CPP_CACHE_MAX) {
    const oldest = cppBinCache.entries().next().value;
    if (!oldest) break;
    const [oldHash, oldBin] = oldest;
    cppBinCache.delete(oldHash);
    void unlink(oldBin).catch(() => {});
  }
}

// Lazily build a precompiled header for <bits/stdc++.h> so C++ compiles in ~0.7s instead of ~6s.
const PCH_DIR = join(tmpdir(), "codeframe-pch");
const PCH_BITS_DIR = join(PCH_DIR, "bits");
const PCH_FILE = join(PCH_BITS_DIR, "stdc++.h.gch");
let pchState: "idle" | "building" | "ready" | "failed" = "idle";
let pchPromise: Promise<boolean> | null = null;

async function ensureCppPch(): Promise<boolean> {
  if (pchState === "ready") return true;
  if (pchState === "failed") return false;
  if (pchPromise) return pchPromise;

  pchState = "building";
  pchPromise = (async () => {
    try {
      await access(PCH_FILE);
      pchState = "ready";
      return true;
    } catch {
      // Not built yet; build it once.
    }
    try {
      await mkdir(PCH_BITS_DIR, { recursive: true });
      const stub = join(PCH_BITS_DIR, "stdc++.h");
      await writeFile(stub, '#include_next <bits/stdc++.h>\n', "utf8");
      const out = await runProcess(
        "g++",
        ["-std=c++20", "-O0", "-pipe", "-x", "c++-header", stub, "-o", PCH_FILE],
        { cwd: PCH_DIR, timeoutMs: 30_000 }
      );
      if (!out.spawnError && !out.timedOut && out.exitCode === 0) {
        pchState = "ready";
        return true;
      }
      pchState = "failed";
      return false;
    } catch {
      pchState = "failed";
      return false;
    }
  })();

  return pchPromise;
}

function respond(result: ExecutionResult, status = 200, stage = "run") {
  return Response.json(result, {
    status,
    headers: { "X-Execution-Status": stage },
  });
}

function fail(error: string, status = 200, stage = "error") {
  return respond(
    { stdout: "", stderr: "", exitCode: -1, signal: null, compileOutput: "", error },
    status,
    stage
  );
}

interface ProcessOutcome {
  stdout: string;
  stderr: string;
  exitCode: number;
  signal: string | null;
  timedOut: boolean;
  spawnError?: string;
}

function runProcess(
  command: string,
  args: string[],
  options: { cwd: string; stdin?: string; timeoutMs: number }
): Promise<ProcessOutcome> {
  return new Promise(resolve => {
    let stdout = "";
    let stderr = "";
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let timedOut = false;
    let settled = false;

    const child = spawn(command, args, {
      cwd: options.cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, options.timeoutMs);

    const finish = (outcome: ProcessOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(outcome);
    };

    child.stdout.on("data", (chunk: Buffer) => {
      if (stdoutBytes >= MAX_OUTPUT_BYTES) return;
      const remaining = MAX_OUTPUT_BYTES - stdoutBytes;
      const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
      stdout += slice.toString("utf8");
      stdoutBytes += slice.length;
    });

    child.stderr.on("data", (chunk: Buffer) => {
      if (stderrBytes >= MAX_OUTPUT_BYTES) return;
      const remaining = MAX_OUTPUT_BYTES - stderrBytes;
      const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
      stderr += slice.toString("utf8");
      stderrBytes += slice.length;
    });

    child.on("error", err => {
      finish({ stdout, stderr, exitCode: -1, signal: null, timedOut: false, spawnError: err.message });
    });

    child.on("close", (code, signal) => {
      finish({
        stdout,
        stderr,
        exitCode: timedOut ? 124 : (code ?? -1),
        signal: signal ? String(signal) : null,
        timedOut,
      });
    });

    child.stdin.on("error", () => {
      // Ignore EPIPE when a program exits before reading stdin.
    });
    if (options.stdin) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
  });
}

async function runLocal(language: Language, code: string, stdin: string): Promise<{ result: ExecutionResult; stage: string } | null> {
  if (process.env.VERCEL || process.env.ENABLE_LOCAL_EXEC === "false") {
    return null;
  }

  const workDir = await mkdtemp(join(tmpdir(), "codeframe-"));
  try {
    const startNs = process.hrtime.bigint();
    let runCmd = "";
    let runArgs: string[] = [];

    if (language === "python") {
      const file = join(workDir, "main.py");
      await writeFile(file, code, "utf8");
      runCmd = "python3";
      runArgs = ["-u", file];
    } else if (language === "javascript") {
      const file = join(workDir, "main.js");
      await writeFile(file, code, "utf8");
      runCmd = "node";
      runArgs = ["--no-warnings", file];
    } else if (language === "typescript") {
      if (!tsModuleCache) {
        tsModuleCache = await import("typescript");
      }
      const ts = tsModuleCache;
      const transpiled = ts.transpileModule(code, {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
        },
        reportDiagnostics: true,
        fileName: "main.ts",
      });
      const errors = (transpiled.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error);
      if (errors.length > 0) {
        const msg = errors
          .map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
          .join("\n");
        return {
          result: { stdout: "", stderr: "", compileOutput: msg, exitCode: 1, signal: null },
          stage: "compile",
        };
      }
      const file = join(workDir, "main.js");
      await writeFile(file, transpiled.outputText, "utf8");
      runCmd = "node";
      runArgs = ["--no-warnings", file];
    } else if (language === "cpp") {
      const hash = createHash("sha256").update(code).digest("hex").slice(0, 24);
      const cached = await getCachedCppBin(hash);
      if (cached) {
        runCmd = cached;
        runArgs = [];
      } else {
        await mkdir(CPP_CACHE_DIR, { recursive: true });
        const src = join(workDir, "main.cpp");
        const bin = join(CPP_CACHE_DIR, `bin-${hash}`);
        await writeFile(src, code, "utf8");
        const hasPch = await ensureCppPch();
        const args = hasPch
          ? ["-std=c++20", "-O0", "-pipe", "-I", PCH_DIR, src, "-o", bin]
          : ["-std=c++20", "-O0", "-pipe", src, "-o", bin];
        const compiled = await runProcess("g++", args, {
          cwd: workDir,
          timeoutMs: COMPILE_TIMEOUT_MS,
        });
        if (compiled.spawnError) return null;
        if (compiled.timedOut) {
          return {
            result: { stdout: "", stderr: "", compileOutput: "Compilation timed out.", exitCode: 124, signal: null },
            stage: "timeout",
          };
        }
        if (compiled.exitCode !== 0) {
          return {
            result: {
              stdout: "",
              stderr: "",
              compileOutput: compiled.stderr || compiled.stdout || "Compilation failed.",
              exitCode: compiled.exitCode,
              signal: compiled.signal,
            },
            stage: "compile",
          };
        }
        storeCppBin(hash, bin);
        runCmd = bin;
        runArgs = [];
      }
    } else {
      return null;
    }

    const out = await runProcess(runCmd, runArgs, { cwd: workDir, stdin, timeoutMs: RUN_TIMEOUT_MS });
    if (out.spawnError) return null;

    const elapsedSec = Number(process.hrtime.bigint() - startNs) / 1e9;
    return {
      result: {
        stdout: out.stdout,
        stderr: out.stderr,
        compileOutput: "",
        exitCode: out.exitCode,
        signal: out.signal,
        cpuTime: elapsedSec.toFixed(3),
      },
      stage: out.timedOut ? "timeout" : "run",
    };
  } finally {
    void rm(workDir, { recursive: true, force: true });
  }
}

async function runJudge0(language: Language, code: string, stdin: string) {
  const config = languages[language];
  const response = await fetch("https://ce.judge0.com/submissions?base64_encoded=false&wait=true", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      language_id: config.judge0Id,
      source_code: code,
      stdin,
    }),
  });
  if (!response.ok) {
    throw new Error(`Judge0 HTTP ${response.status}`);
  }
  const data = await response.json().catch(() => null);
  const status = data?.status?.id;
  if (!Number.isInteger(status) || status < 3) {
    throw new Error("Judge0 did not return a completed submission.");
  }
  const accepted = status === 3;
  const result: ExecutionResult = {
    stdout: data.stdout ?? "",
    stderr: data.stderr || data.message || (!accepted && !data.compile_output ? data.status.description : "") || "",
    compileOutput: data.compile_output ?? "",
    exitCode: accepted ? 0 : (data.exit_code ?? -1),
    signal: data.exit_signal ? String(data.exit_signal) : null,
    cpuTime: typeof data.time === "string" ? data.time : null,
    memory: typeof data.memory === "number" ? data.memory : null,
  };
  const stage = status === 5 ? "timeout" : status === 6 ? "compile" : "run";
  return { result, stage };
}

async function runWandbox(language: Language, code: string, stdin: string) {
  const config = languages[language];
  const response = await fetch("https://wandbox.org/api/compile.json", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(18000),
    body: JSON.stringify({
      compiler: config.wandboxCompiler,
      code,
      stdin,
    }),
  });
  if (!response.ok) {
    throw new Error(`Wandbox HTTP ${response.status}`);
  }
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== "object") {
    throw new Error("Invalid Wandbox response.");
  }
  const exitCode = Number.parseInt(String(data.status ?? ""), 10);
  const compileOutput = String(data.compiler_error ?? data.compiler_output ?? "");
  const stdout = String(data.program_output ?? "");
  const stderr = String(data.program_error ?? "");
  const signal = data.signal ? String(data.signal) : null;
  const parsedExit = Number.isNaN(exitCode) ? (compileOutput ? 1 : 0) : exitCode;
  const stage = compileOutput && parsedExit !== 0 && !stdout && !stderr ? "compile" : "run";

  return {
    result: {
      stdout,
      stderr,
      compileOutput,
      exitCode: parsedExit,
      signal,
    } satisfies ExecutionResult,
    stage,
  };
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (
    !body ||
    !isLanguage(body.language) ||
    typeof body.code !== "string" ||
    !body.code.trim() ||
    body.code.length > MAX_CODE_LENGTH ||
    (body.stdin !== undefined && typeof body.stdin !== "string")
  ) {
    return fail("Provide a supported language, nonempty code, and a string for stdin.", 400);
  }

  const language = body.language as Language;
  const code = body.code;
  const stdin = body.stdin ?? "";

  // 1. Fast local execution when running on a machine with compilers installed.
  const local = await runLocal(language, code, stdin).catch(() => null);
  if (local) {
    return respond(local.result, 200, local.stage);
  }

  if (process.env.OFFLINE_MODE === "true") {
    const hints: Record<Language, string> = {
      cpp: "g++",
      python: "python3",
      javascript: "node",
      typescript: "node",
    };
    return fail(`Required compiler/runtime (${hints[language]}) is not installed on this system.`);
  }

  // 2. Remote Judge0 (skipped briefly after a failure to stay responsive).
  if (Date.now() >= judge0CooldownUntil) {
    try {
      const { result, stage } = await runJudge0(language, code, stdin);
      return respond(result, 200, stage);
    } catch {
      judge0CooldownUntil = Date.now() + JUDGE0_COOLDOWN_MS;
    }
  }

  // 3. Remote Wandbox fallback.
  try {
    const { result, stage } = await runWandbox(language, code, stdin);
    return respond(result, 200, stage);
  } catch (fallbackError) {
    if (fallbackError instanceof Error && fallbackError.name === "TimeoutError") {
      return fail("Execution request timed out.", 200, "timeout");
    }
    return fail("Execution service is currently unavailable. Please try again.");
  }
}
