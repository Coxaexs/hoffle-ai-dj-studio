const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { spawn } = require('child_process');
const http = require('http');
const net = require('net');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
let mainWindow = null;
let backendProc = null;
let backendPort = parseInt(process.env.HOFFLE_PORT || '8742', 10);

function findFreePort(startPort) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => resolve(findFreePort(startPort + 1)));
    server.listen(startPort, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function resolvePython() {
  const isWin = process.platform === 'win32';
  const candidates = (
    isWin
      ? [
          process.env.HOFFLE_PYTHON,
          path.join(PROJECT_ROOT, '.venv', 'Scripts', 'python.exe'),
          path.join(PROJECT_ROOT, '.venv', 'bin', 'python'),
          'python',
        ]
      : [
          process.env.HOFFLE_PYTHON,
          path.join(PROJECT_ROOT, '.venv', 'bin', 'python'),
          path.join(PROJECT_ROOT, '.venv', 'Scripts', 'python.exe'),
          'python3',
        ]
  ).filter(Boolean);
  for (const c of candidates) {
    if (c === 'python3' || c === 'python' || fs.existsSync(c)) return c;
  }
  return isWin ? 'python' : 'python3';
}

function waitForHealth(port, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const probe = () => {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        if (res.statusCode === 200) {
          res.resume();
          resolve();
        } else {
          res.resume();
          retry();
        }
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() > deadline) {
        reject(new Error('Hoffle AI DJ backend did not respond in time.'));
      } else {
        setTimeout(probe, 250);
      }
    };
    probe();
  });
}

async function startBackend() {
  if (process.env.HOFFLE_EXTERNAL_BACKEND === '1') {
    await waitForHealth(backendPort, 15000);
    return;
  }
  backendPort = await findFreePort(backendPort);
  const py = resolvePython();
  const env = {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    PYTHONUTF8: '1',
    HOFFLE_HOST: '127.0.0.1',
    HOFFLE_PORT: String(backendPort),
  };
  backendProc = spawn(py, ['-m', 'backend.server', '--host', '127.0.0.1', '--port', String(backendPort)], {
    cwd: PROJECT_ROOT,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  backendProc.stdout.on('data', (d) => process.stdout.write(`[backend] ${d}`));
  backendProc.stderr.on('data', (d) => process.stderr.write(`[backend] ${d}`));
  backendProc.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`Backend exited with code ${code}`);
    }
    backendProc = null;
  });
  await waitForHealth(backendPort, 30000);
}

function stopBackend() {
  if (backendProc && !backendProc.killed) {
    const pid = backendProc.pid;
    try {
      if (process.platform === 'win32' && pid) {
        spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      } else {
        backendProc.kill('SIGTERM');
      }
    } catch {
      // ignore
    }
    backendProc = null;
  }
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#07090d',
    title: 'Hoffle AI DJ Studio',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 14 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // keep real-time 48kHz AudioWorklet crisp in background!
    },
  });

  const targetUrl = process.env.HOFFLE_DEV_URL || `http://127.0.0.1:${backendPort}`;
  await mainWindow.loadURL(targetUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Native OS dialogs
ipcMain.handle('hoffle:openFolder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Choose Music Folder',
  });
  return res.canceled || !res.filePaths.length ? null : res.filePaths[0];
});

ipcMain.handle('hoffle:openAudioFiles', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    title: 'Add Audio Files to Hoffle AI DJ Studio',
    filters: [
      {
        name: 'Audio Files',
        extensions: ['mp3', 'flac', 'ogg', 'opus', 'wav', 'm4a', 'aac', 'aiff', 'aif', 'wma', 'webm'],
      },
    ],
  });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.on('hoffle:openExternal', (_ev, url) => {
  if (typeof url === 'string' && url.startsWith('http')) {
    shell.openExternal(url);
  }
});

// Allow smooth AudioWorklet autoplay without click friction inside Electron
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

app.whenReady().then(async () => {
  try {
    await startBackend();
    await createWindow();
  } catch (err) {
    dialog.showErrorBox('Hoffle AI DJ Studio — Startup Error', String(err));
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopBackend();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  stopBackend();
});
