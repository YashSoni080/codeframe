const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

let serverProcess = null;
let mainWindow = null;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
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
  const port = await getFreePort();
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

  Menu.setApplicationMenu(null);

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

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  void createWindow().catch(err => {
    console.error("Failed to launch Codeframe:", err);
    dialog.showErrorBox("Codeframe failed to start", String(err?.message || err));
    stopServer();
    app.quit();
  });
});

app.on("before-quit", stopServer);
app.on("window-all-closed", () => {
  stopServer();
  app.quit();
});
