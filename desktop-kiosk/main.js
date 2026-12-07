const { app, BrowserWindow, ipcMain, powerSaveBlocker, shell } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const { pathToFileURL } = require('url');

// Cegah membuka 2 jendela SignaFlow Kiosk bersamaan
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

// Izinkan sertifikat SSL lokal Caddy (localhost / IP LAN)
app.commandLine.appendSwitch('ignore-certificate-errors');

const userDataDir = app.getPath('userData');
const configPath = path.join(userDataDir, 'config.json');
const manifestPath = path.join(userDataDir, 'manifest.json');
const mediaDir = path.join(userDataDir, 'media');

let mainWindow = null;
let powerBlockerId = null;
let sseReq = null;
let sseRetryTimer = null;
let sseBackoffMs = 3000;
let pairPollTimer = null;
let pairRetryTimer = null;
let heartbeatTimer = null;
let syncInFlight = false;
let syncQueued = false;
const startTimeMs = Date.now();

const state = {
  serverUrl: 'https://localhost',
  deviceKey: null,
  deviceToken: null,
  pairingCode: null,
  autoStart: false,
  preserveAspect: true,
  rotationDeg: 0,
  online: false,
  syncProgress: 100,
  syncStatus: 'Memulai...',
  cachedFileCount: 0,
  totalAssetCount: 0,
  clockOffsetMs: 0,
  manifest: null,
  localUrls: {},
  mediaDir,
  lastError: null,
};

function ensureDirs() {
  if (!fs.existsSync(userDataDir)) fs.mkdirSync(userDataDir, { recursive: true });
  if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true });
}

function getFreeStorageMb() {
  try {
    if (typeof fs.statfsSync === 'function') {
      const stat = fs.statfsSync(mediaDir);
      return Math.round((Number(stat.bavail) * Number(stat.bsize)) / (1024 * 1024));
    }
  } catch {}
  return null;
}

function applyAutoStartSetting(enabled) {
  if (process.platform === 'win32' || process.platform === 'darwin') {
    try {
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
    } catch {}
  }
}

function loadConfig() {
  ensureDirs();
  let cfg = {};
  if (fs.existsSync(configPath)) {
    try {
      cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch {}
  }
  state.serverUrl = (cfg.serverUrl || 'https://localhost').replace(/\/+$/, '');
  state.deviceKey = cfg.deviceKey || `win-kiosk-${crypto.randomUUID()}`;
  state.deviceToken = cfg.deviceToken || null;
  state.autoStart = Boolean(cfg.autoStart);
  state.preserveAspect = cfg.preserveAspect !== undefined ? Boolean(cfg.preserveAspect) : true;
  state.rotationDeg = [0, 90, 180, 270].includes(cfg.rotationDeg) ? cfg.rotationDeg : 0;
  saveConfig();
  applyAutoStartSetting(state.autoStart);

  if (fs.existsSync(manifestPath)) {
    try {
      state.manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      rebuildLocalUrlsFromDisk();
      state.syncStatus = `Cache Lokal Siap (${state.cachedFileCount}/${state.totalAssetCount} file)`;
    } catch {}
  }
}

function saveConfig() {
  fs.writeFileSync(
    configPath,
    JSON.stringify(
      {
        serverUrl: state.serverUrl,
        deviceKey: state.deviceKey,
        deviceToken: state.deviceToken,
        autoStart: state.autoStart,
        preserveAspect: state.preserveAspect,
        rotationDeg: state.rotationDeg,
      },
      null,
      2,
    ),
  );
}

function getLocalAssetPath(asset) {
  const safeName = path.basename(asset.fileName || 'asset').replace(/[^a-zA-Z0-9._-]/g, '_');
  return path.join(mediaDir, `${asset.id}_${safeName}`);
}

function rebuildLocalUrlsFromDisk() {
  const map = {};
  let count = 0;
  const assets = state.manifest?.requiredAssets || [];
  for (const asset of assets) {
    const filePath = getLocalAssetPath(asset);
    if (fs.existsSync(filePath)) {
      map[asset.id] = pathToFileURL(filePath).href;
      count++;
    }
  }
  state.localUrls = map;
  state.cachedFileCount = count;
  state.totalAssetCount = assets.length;
  state.syncProgress = assets.length === 0 ? 100 : Math.round((count / assets.length) * 100);
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function requestJson(method, apiPath, bodyObj, token) {
  return new Promise((resolve, reject) => {
    const fullUrl = new URL(apiPath, state.serverUrl);
    const isHttps = fullUrl.protocol === 'https:';
    const mod = isHttps ? https : http;
    const payload = bodyObj !== undefined ? JSON.stringify(bodyObj) : null;

    const headers = { Accept: 'application/json' };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) headers.Authorization = `Bearer ${token}`;

    const req = mod.request(
      fullUrl,
      {
        method,
        headers,
        timeout: 12000,
        ...(isHttps ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            const json = JSON.parse(raw);
            resolve({ status: res.statusCode, json });
          } catch {
            reject(new Error(`Invalid JSON (${res.statusCode})`));
          }
        });
      },
    );

    req.on('timeout', () => req.destroy(new Error('Request timeout')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function sendTelemetryLog(level, eventType, message, metadata) {
  if (!state.deviceToken) return;
  try {
    await requestJson(
      'POST',
      '/api/v1/device/logs',
      {
        logs: [{ level, eventType, message, ...(metadata ? { metadata } : {}) }],
      },
      state.deviceToken,
    );
  } catch {}
}

// Download dengan idle socket timeout (aman untuk video 200-250MB di Wi-Fi lambat!)
function downloadFile(publicUrl, destPath) {
  return new Promise((resolve, reject) => {
    const fullUrl = new URL(publicUrl, state.serverUrl);
    const isHttps = fullUrl.protocol === 'https:';
    const mod = isHttps ? https : http;
    const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`;

    const cleanupTmp = () => {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}
    };

    const req = mod.get(
      fullUrl,
      {
        ...(isHttps ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Download HTTP ${res.statusCode}`));
          return;
        }
        // Reset timeout setiap ada data masuk (60s idle, bukan 60s total)
        res.setTimeout(60000, () => {
          req.destroy(new Error('Koneksi download terhenti (idle > 60 detik)'));
        });

        const out = fs.createWriteStream(tmpPath);
        res.pipe(out);
        out.on('finish', () => {
          out.close(() => {
            try {
              fs.renameSync(tmpPath, destPath);
              resolve();
            } catch (err) {
              cleanupTmp();
              reject(err);
            }
          });
        });
        out.on('error', (err) => {
          cleanupTmp();
          reject(err);
        });
      },
    );

    req.setTimeout(30000, () => req.destroy(new Error('Koneksi awal download timeout')));
    req.on('error', (err) => {
      cleanupTmp();
      reject(err);
    });
  });
}

function pushStateToRenderer() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('kiosk:state', { ...state });
  }
}

async function syncAssetsToDisk(manifest) {
  const assets = manifest.requiredAssets || [];
  const keepPaths = new Set();
  let downloaded = 0;
  let failed = 0;

  for (let i = 0; i < assets.length; i++) {
    const asset = assets[i];
    const destPath = getLocalAssetPath(asset);
    keepPaths.add(destPath);

    let valid = false;
    if (fs.existsSync(destPath)) {
      try {
        const hash = await sha256File(destPath);
        valid = hash === asset.checksumSha256;
      } catch {}
    }

    if (!valid) {
      state.syncStatus = `Mengunduh aset ${i + 1}/${assets.length}: ${asset.fileName}`;
      state.syncProgress = Math.round((i / Math.max(1, assets.length)) * 100);
      pushStateToRenderer();
      try {
        await downloadFile(asset.publicUrl, destPath);
        const hash = await sha256File(destPath);
        if (hash !== asset.checksumSha256) {
          try { fs.unlinkSync(destPath); } catch {}
          throw new Error(`Checksum SHA-256 tidak cocok untuk ${asset.fileName}`);
        }
        downloaded++;
        rebuildLocalUrlsFromDisk();
        pushStateToRenderer();
      } catch (err) {
        failed++;
        state.lastError = `Gagal unduh ${asset.fileName}: ${err.message}`;
        await sendTelemetryLog('ERROR', 'ASSET_DOWNLOAD_FAILED', state.lastError, {
          assetId: asset.id,
          fileName: asset.fileName,
        });
      }
    }
  }

  // Bersihkan file cache lama & sisa .tmp hanya jika semua aset berhasil dicek tanpa gagal
  if (failed === 0) {
    for (const existing of fs.readdirSync(mediaDir)) {
      const full = path.join(mediaDir, existing);
      if (!keepPaths.has(full)) {
        try { fs.unlinkSync(full); } catch {}
      }
    }
  }

  rebuildLocalUrlsFromDisk();
  if (failed > 0) {
    state.syncStatus = `Sebagian gagal (${failed} file) • ${state.cachedFileCount}/${assets.length} lokal`;
  } else {
    state.lastError = null;
    state.syncStatus =
      downloaded > 0
        ? `Tersinkron (${downloaded} file baru disimpan ke disk)`
        : `Siap Offline (${state.cachedFileCount} file di disk)`;
  }
}

// Mutex mencegah 2 sinkronisasi bersamaan menimpa file .tmp
async function fetchAndSyncManifest() {
  if (!state.deviceToken) return;
  if (syncInFlight) {
    syncQueued = true;
    return;
  }
  syncInFlight = true;
  try {
    const { status, json } = await requestJson('GET', '/api/v1/device/manifest', undefined, state.deviceToken);
    if (status === 401) {
      clearPairingAndRestart();
      return;
    }
    if (!json?.ok) {
      state.lastError = json?.error?.message || 'Gagal mengambil manifest';
      pushStateToRenderer();
      return;
    }
    state.online = true;
    state.lastError = null;
    state.manifest = json.data;
    if (typeof json.data.serverTimestampMs === 'number') {
      state.clockOffsetMs = json.data.serverTimestampMs - Date.now();
    }
    fs.writeFileSync(manifestPath, JSON.stringify(state.manifest, null, 2));
    rebuildLocalUrlsFromDisk();
    pushStateToRenderer();

    await syncAssetsToDisk(state.manifest);
    pushStateToRenderer();
  } catch (err) {
    state.online = false;
    state.syncStatus = `Mode Offline (${state.cachedFileCount}/${state.totalAssetCount} file lokal)`;
    state.lastError = err.message;
    pushStateToRenderer();
  } finally {
    syncInFlight = false;
    if (syncQueued) {
      syncQueued = false;
      setImmediate(() => fetchAndSyncManifest());
    }
  }
}

async function clearLocalMediaCacheAndResync() {
  try {
    for (const file of fs.readdirSync(mediaDir)) {
      try { fs.unlinkSync(path.join(mediaDir, file)); } catch {}
    }
    rebuildLocalUrlsFromDisk();
    state.syncStatus = 'Cache dibersihkan, mengunduh ulang...';
    pushStateToRenderer();
    await sendTelemetryLog('INFO', 'CACHE_CLEARED', 'Cache media lokal dibersihkan oleh perintah CLEAR_CACHE.');
    await fetchAndSyncManifest();
  } catch (err) {
    state.lastError = `Gagal bersihkan cache: ${err.message}`;
    pushStateToRenderer();
  }
}

async function handleRemoteCommand(command) {
  if (command === 'UNPAIR_DEVICE') {
    clearPairingAndRestart();
  } else if (command === 'SYNC_MANIFEST') {
    await fetchAndSyncManifest();
  } else if (command === 'CLEAR_CACHE') {
    await clearLocalMediaCacheAndResync();
  } else if (command === 'RELOAD_PLAYER') {
    mainWindow?.webContents.reload();
  }
}

function clearSseRetry() {
  if (sseRetryTimer) {
    clearTimeout(sseRetryTimer);
    sseRetryTimer = null;
  }
}

// Server mengirim PING tiap 25 detik. Kalau 70 detik tidak ada data sama sekali,
// koneksi dianggap "mati diam-diam" (Wi-Fi/AP putus tanpa FIN) lalu disambung ulang.
const SSE_WATCHDOG_MS = 70000;
let sseWatchdogTimer = null;

function clearSseWatchdog() {
  if (sseWatchdogTimer) {
    clearTimeout(sseWatchdogTimer);
    sseWatchdogTimer = null;
  }
}

function armSseWatchdog(req) {
  clearSseWatchdog();
  sseWatchdogTimer = setTimeout(() => {
    if (req !== sseReq) return;
    state.online = false;
    pushStateToRenderer();
    try { req.destroy(new Error('SSE watchdog timeout')); } catch {}
    sseReq = null;
    scheduleSseReconnect();
  }, SSE_WATCHDOG_MS);
}

function stopSse() {
  clearSseRetry();
  clearSseWatchdog();
  if (sseReq) {
    try {
      sseReq.removeAllListeners();
      sseReq.on('error', () => {});
      sseReq.destroy();
    } catch {}
    sseReq = null;
  }
}

function scheduleSseReconnect() {
  clearSseRetry();
  if (!state.deviceToken) return;
  const delay = sseBackoffMs;
  sseBackoffMs = Math.min(30000, Math.round(sseBackoffMs * 1.5));
  sseRetryTimer = setTimeout(() => {
    if (state.deviceToken) connectSSE();
  }, delay);
}

function connectSSE() {
  stopSse();
  if (!state.deviceToken) return;

  const fullUrl = new URL('/api/v1/device/stream', state.serverUrl);
  const isHttps = fullUrl.protocol === 'https:';
  const mod = isHttps ? https : http;

  const req = mod.get(
    fullUrl,
    {
      headers: { Authorization: `Bearer ${state.deviceToken}` },
      ...(isHttps ? { rejectUnauthorized: false } : {}),
    },
    (res) => {
      if (req !== sseReq) return;
      if (res.statusCode === 401) {
        clearPairingAndRestart();
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        scheduleSseReconnect();
        return;
      }
      sseBackoffMs = 3000;
      state.online = true;
      pushStateToRenderer();
      armSseWatchdog(req);
      // Event yang terlewat selama SSE putus tidak dikirim ulang server → selalu sync saat tersambung lagi
      fetchAndSyncManifest();

      let buf = '';
      res.on('data', (chunk) => {
        armSseWatchdog(req);
        buf += chunk.toString('utf8');
        const parts = buf.split('\n\n');
        buf = parts.pop() || '';
        for (const msg of parts) {
          const line = msg.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.type === 'MANIFEST_UPDATED') {
              fetchAndSyncManifest();
            } else if (ev.type === 'REMOTE_COMMAND' && ev.command) {
              handleRemoteCommand(ev.command);
            }
          } catch {}
        }
      });

      const onClosed = () => {
        if (req !== sseReq) return;
        clearSseWatchdog();
        sseReq = null;
        scheduleSseReconnect();
      };
      res.on('end', onClosed);
      res.on('close', onClosed);
      res.on('error', onClosed);
    },
  );

  req.on('error', () => {
    if (req !== sseReq) return;
    clearSseWatchdog();
    sseReq = null;
    state.online = false;
    state.syncStatus = `Mode Offline (${state.cachedFileCount}/${state.totalAssetCount} file lokal)`;
    pushStateToRenderer();
    scheduleSseReconnect();
  });

  req.setTimeout(0);
  sseReq = req;
}

async function sendHeartbeatNow() {
  if (!state.deviceToken) return;
  try {
    const { status, json } = await requestJson(
      'POST',
      '/api/v1/device/heartbeat',
      {
        currentManifestHash: state.manifest?.manifestHash || null,
        currentPlaylistId: null,
        currentMediaId: null,
        syncProgress: state.syncProgress,
        freeStorageMb: getFreeStorageMb(),
        uptimeSeconds: Math.round((Date.now() - startTimeMs) / 1000),
      },
      state.deviceToken,
    );
    if (status === 401) {
      clearPairingAndRestart();
      return;
    }
    state.online = true;
    if (typeof json?.data?.serverTimestampMs === 'number') {
      state.clockOffsetMs = json.data.serverTimestampMs - Date.now();
    }
    if (json?.data?.pendingCommand) {
      await handleRemoteCommand(json.data.pendingCommand);
    }
    if (json?.data?.syncRequired) {
      await fetchAndSyncManifest();
    }
    if (!sseReq && !sseRetryTimer && state.deviceToken) {
      connectSSE();
    }
    pushStateToRenderer();
  } catch {
    state.online = false;
    state.syncStatus = `Mode Offline (${state.cachedFileCount}/${state.totalAssetCount} file lokal)`;
    pushStateToRenderer();
  }
}

function startHeartbeatLoop() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(sendHeartbeatNow, 30000);
}

function stopPairingTimers() {
  if (pairPollTimer) {
    clearInterval(pairPollTimer);
    pairPollTimer = null;
  }
  if (pairRetryTimer) {
    clearTimeout(pairRetryTimer);
    pairRetryTimer = null;
  }
}

async function startPairingFlow() {
  stopSse();
  stopPairingTimers();
  state.pairingCode = null;
  state.syncStatus = 'Meminta kode pairing 6 digit...';
  pushStateToRenderer();

  try {
    const { json } = await requestJson('POST', '/api/v1/device/pair/request', {
      deviceKey: state.deviceKey,
    });
    if (!json?.ok) throw new Error(json?.error?.message || 'Gagal meminta kode');
    state.online = true;
    state.lastError = null;
    state.pairingCode = json.data.pairingCode;
    state.syncStatus = 'Menunggu klaim kode di CMS Admin/Operator...';
    pushStateToRenderer();

    pairPollTimer = setInterval(async () => {
      try {
        const res = await requestJson(
          'GET',
          `/api/v1/device/pair/status?deviceKey=${encodeURIComponent(state.deviceKey)}`,
        );
        if (res.json?.ok && res.json.data?.paired && res.json.data?.deviceToken) {
          stopPairingTimers();
          state.deviceToken = res.json.data.deviceToken;
          state.pairingCode = null;
          saveConfig();
          await bootPairedMode();
        }
      } catch {}
    }, 2500);
  } catch (err) {
    state.online = false;
    state.lastError = `Tidak bisa terhubung ke ${state.serverUrl}: ${err.message}`;
    state.syncStatus = 'Gagal terhubung ke server';
    pushStateToRenderer();
    pairRetryTimer = setTimeout(() => {
      if (!state.deviceToken) startPairingFlow();
    }, 5000);
  }
}

async function bootPairedMode() {
  sendTelemetryLog('INFO', 'KIOSK_BOOT', `Desktop Kiosk dimulai (${process.platform}, v${app.getVersion()}).`);
  connectSSE();
  startHeartbeatLoop();
  await fetchAndSyncManifest();
  await sendHeartbeatNow();
}

function clearPairingAndRestart() {
  stopSse();
  stopPairingTimers();
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  state.deviceToken = null;
  state.manifest = null;
  state.localUrls = {};
  state.cachedFileCount = 0;
  state.totalAssetCount = 0;
  saveConfig();
  if (fs.existsSync(manifestPath)) {
    try { fs.unlinkSync(manifestPath); } catch {}
  }
  startPairingFlow();
}

function createWindow() {
  const startWindowed = process.argv.includes('--windowed');
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    fullscreen: !startWindowed,
    autoHideMenuBar: true,
    backgroundColor: '#020617',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer.html'));
  mainWindow.webContents.on('did-finish-load', () => {
    pushStateToRenderer();
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

ipcMain.handle('kiosk:get-state', () => ({ ...state }));
ipcMain.handle('kiosk:save-settings', async (_e, payload) => {
  const cleaned = String(payload?.serverUrl || state.serverUrl).trim().replace(/\/+$/, '');
  if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
    throw new Error('URL harus diawali http:// atau https://');
  }
  const serverChanged = cleaned !== state.serverUrl;
  state.serverUrl = cleaned;
  if (typeof payload?.autoStart === 'boolean') {
    state.autoStart = payload.autoStart;
    applyAutoStartSetting(state.autoStart);
  }
  if (typeof payload?.preserveAspect === 'boolean') {
    state.preserveAspect = payload.preserveAspect;
  }
  if ([0, 90, 180, 270].includes(Number(payload?.rotationDeg))) {
    state.rotationDeg = Number(payload.rotationDeg);
  }
  saveConfig();
  pushStateToRenderer();
  if (serverChanged) {
    if (state.deviceToken) await bootPairedMode();
    else await startPairingFlow();
  }
  return { ...state };
});
ipcMain.handle('kiosk:clear-cache', async () => {
  await clearLocalMediaCacheAndResync();
  return { ...state };
});
ipcMain.handle('kiosk:reset-pairing', () => {
  clearPairingAndRestart();
  return { ...state };
});
ipcMain.handle('kiosk:open-media-dir', () => {
  shell.openPath(mediaDir);
});
ipcMain.handle('kiosk:toggle-fullscreen', () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});
ipcMain.handle('kiosk:report-playback-error', async (_e, msg) => {
  await sendTelemetryLog('ERROR', 'PLAYBACK_ERROR', String(msg || 'Gagal memutar media'));
});
ipcMain.handle('kiosk:quit', () => {
  app.quit();
});

app.whenReady().then(async () => {
  // Cegah layar TV tidur / screensaver Windows
  powerBlockerId = powerSaveBlocker.start('prevent-display-sleep');
  loadConfig();
  createWindow();
  if (state.deviceToken) {
    await bootPairedMode();
  } else {
    await startPairingFlow();
  }
});

app.on('window-all-closed', () => {
  stopSse();
  stopPairingTimers();
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
    powerSaveBlocker.stop(powerBlockerId);
  }
  app.quit();
});
