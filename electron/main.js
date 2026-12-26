const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

let serverProcess = null;
let mainWindow = null;
let splashWindow = null;
let warmingUp = false;

// Use a fixed localhost port so Chromium localStorage (settings, tabs, drafts) persists across launches.
const PREFERRED_PORT = 47831;

function getPort(preferred = PREFERRED_PORT) {
  return new Promise((resolve, reject) => {
    const tryListen = port => {
      const srv = net.createServer();
      srv.once("error", err => {
        if (port !== 0 && err.code === "EADDRINUSE") {
          tryListen(0);
          return;
        }
        reject(err);
      });
      srv.listen(port, "127.0.0.1", () => {
        const addr = srv.address();
        srv.close(() => resolve(addr.port));
      });
    };
    tryListen(preferred);
  });
}

function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, res => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() >= deadline) {
          reject(new Error("Timed out waiting for local Codeframe server."));
          return;
        }
        setTimeout(attempt, 100);
      });
      req.setTimeout(1000, () => req.destroy());
    };
    attempt();
  });
}

function fetchJson(url, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, res => {
      let data = "";
      res.on("data", chunk => {
        data += chunk;
      });
      res.on("end", () => {
        try {
          resolve(JSON.parse(data));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on("error", reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error("Request timed out"));
    });
  });
}

function splashHtml() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    height: 100vh;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 28px 32px;
    background: #1a1a1a;
    color: #e0e0e0;
    font-family: "Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
    border: 1px solid #303030;
    user-select: none;
    overflow: hidden;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 18px;
  }
  .logo {
    width: 28px;
    height: 28px;
    border-radius: 6px;
    background: #2a2a2a;
    border: 1px solid #3a3a3a;
    display: grid;
    place-items: center;
    font-family: ui-monospace, monospace;
    font-weight: 700;
    font-size: 13px;
    color: #fafafa;
  }
  h1 {
    font-size: 16px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #fafafa;
  }
  .title {
    font-size: 13px;
    font-weight: 500;
    color: #e0e0e0;
    margin-bottom: 6px;
  }
  .stage {
    font-size: 12px;
    color: #888888;
    min-height: 16px;
    margin-bottom: 16px;
  }
  .track {
    width: 100%;
    height: 3px;
    border-radius: 999px;
    background: #2c2c2c;
    overflow: hidden;
  }
  .bar {
    height: 100%;
    width: 40%;
    border-radius: 999px;
    background: #e0e0e0;
    animation: slide 1.15s ease-in-out infinite;
  }
  @keyframes slide {
    0% { transform: translateX(-100%); }
    50% { transform: translateX(120%); }
    100% { transform: translateX(260%); }
  }
</style>
</head>
<body>
  <div class="brand">
    <div class="logo">&gt;_</div>
    <h1>Codeframe</h1>
  </div>
  <div class="title">Warming up compilers…</div>
  <div class="stage" id="stage">Starting local runtime…</div>
  <div class="track"><div class="bar"></div></div>
</body>
</html>`;
}

function stageLabel(status) {
  const s = status?.stages || {};
  const active = [];
  if (s.cpp === "running" || s.cpp === "pending") active.push("C++ compiler");
  if (s.typescript === "running" || s.typescript === "pending") active.push("TypeScript");
  if (s.javascript === "running" || s.javascript === "pending") active.push("JavaScript");
  if (s.python === "running" || s.python === "pending") active.push("Python");
  if (active.length === 0) return "Ready";
  if (active.length === 1) return `Preparing ${active[0]}…`;
  return `Preparing ${active[0]} (${active.length} remaining)…`;
}

async function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 420,
    height: 196,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    center: true,
    show: true,
    backgroundColor: "#1a1a1a",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  await splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(splashHtml())}`);
}

async function setSplashStage(text) {
  if (!splashWindow || splashWindow.isDestroyed()) return;
  try {
    await splashWindow.webContents.executeJavaScript(
      `document.getElementById("stage").textContent = ${JSON.stringify(text)};`
    );
  } catch {
    // Splash may have closed.
  }
}

function closeSplash() {
  if (!splashWindow) return;
  if (!splashWindow.isDestroyed()) splashWindow.close();
  splashWindow = null;
}

async function waitForWarmup(url, timeoutMs = 240_000) {
  const deadline = Date.now() + timeoutMs;
  const warmupUrl = `${url}/api/warmup?wait=0`;
  while (Date.now() < deadline) {
    try {
      const status = await fetchJson(warmupUrl, 5000);
      await setSplashStage(stageLabel(status));
      if (status?.ready) return status;
    } catch (err) {
      console.error("Warm-up poll error:", err?.message || err);
    }
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  console.warn("Warm-up timed out after", timeoutMs, "ms; opening editor anyway.");
  return null;
}

function resolveStandaloneDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "standalone");
  }
  return path.join(__dirname, "..", ".next", "standalone");
}

function stopServer() {
  if (!serverProcess) return;
  try {
    serverProcess.kill("SIGTERM");
  } catch {
    // Process may have already exited.
  }
  serverProcess = null;
}

async function createWindow() {
  warmingUp = true;
  Menu.setApplicationMenu(null);

  const port = await getPort();
  const standaloneDir = resolveStandaloneDir();
  const serverEntry = path.join(standaloneDir, "server.js");
  const url = `http://127.0.0.1:${port}`;

  let serverStderr = "";
  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: standaloneDir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      OFFLINE_MODE: "true",
    },
    stdio: ["ignore", "ignore", "pipe"],
  });

  serverProcess.stderr?.on("data", chunk => {
    serverStderr = (serverStderr + chunk.toString("utf8")).slice(-2000);
  });

  serverProcess.on("exit", code => {
    if (code && code !== 0 && !mainWindow) {
      console.error("Codeframe server exited:", code, serverStderr);
    }
    serverProcess = null;
  });

  try {
    await waitForServer(url);
  } catch (err) {
    throw new Error(`${err.message}${serverStderr ? `\n\n${serverStderr}` : ""}`);
  }

  await createSplashWindow();
  try {
    await waitForWarmup(url);
  } catch (err) {
    console.error("Warm-up failed:", err?.message || err);
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 480,
    title: "Codeframe",
    backgroundColor: "#1f1f1f",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//.test(target)) void shell.openExternal(target);
    return { action: "deny" };
  });

  await mainWindow.loadURL(url);
  closeSplash();
  warmingUp = false;

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  void createWindow().catch(err => {
    warmingUp = false;
    closeSplash();
    console.error("Failed to launch Codeframe:", err);
    dialog.showErrorBox("Codeframe failed to start", String(err?.message || err));
    stopServer();
    app.quit();
  });
});

app.on("before-quit", stopServer);
app.on("window-all-closed", () => {
  if (warmingUp) return;
  stopServer();
  app.quit();
});
