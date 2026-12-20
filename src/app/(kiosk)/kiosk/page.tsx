'use client';

import React, { useEffect, useRef, useState } from 'react';
import { formatLocalYmd } from '@/lib/api-client';
import type { DeviceManifestDTO, PlaylistDTO, RemoteCommandType } from '@/types/contracts';

const DEVICE_KEY_STORAGE = 'signaflow_kiosk_device_key';
const DEVICE_TOKEN_STORAGE = 'signaflow_kiosk_device_token';
const MANIFEST_CACHE_STORAGE = 'signaflow_kiosk_manifest_cache';

function isActiveNow(
  entry: {
    startDate: string;
    endDate: string | null;
    daysOfWeek: number[];
    startTime: string;
    endTime: string;
  },
  clockOffsetMs: number,
) {
  const now = new Date(Date.now() + clockOffsetMs);
  const ymd = formatLocalYmd(now);
  const day = now.getDay();
  const hhmm = now.toTimeString().slice(0, 5);
  if (ymd < entry.startDate) return false;
  if (entry.endDate && ymd > entry.endDate) return false;
  if (!entry.daysOfWeek.includes(day)) return false;
  if (entry.endTime === '23:59' || entry.endTime === '24:00') {
    return hhmm >= entry.startTime;
  }
  return hhmm >= entry.startTime && hhmm < entry.endTime;
}

function ZonePlayer({ playlist }: { playlist: PlaylistDTO | null }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [playlist?.id, playlist?.version]);

  useEffect(() => {
    if (!playlist || playlist.items.length === 0) return;
    const item = playlist.items[idx % playlist.items.length];
    if (item.mediaAsset.type !== 'IMAGE') return;
    const timer = setTimeout(() => setIdx((i) => i + 1), item.durationSeconds * 1000);
    return () => clearTimeout(timer);
  }, [playlist, idx]);

  if (!playlist || playlist.items.length === 0) {
    return (
      <div className="h-full w-full flex items-center justify-center text-xs text-slate-500 p-4 text-center">
        Belum ada jadwal aktif di zona ini
      </div>
    );
  }

  const item = playlist.items[idx % playlist.items.length];
  const asset = item.mediaAsset;
  const fitClass =
    asset.fitMode === 'FILL'
      ? 'object-fill'
      : asset.fitMode === 'CONTAIN'
        ? 'object-contain'
        : 'object-cover';

  if (asset.type === 'IMAGE') {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={asset.publicUrl} alt={asset.title} className={`h-full w-full ${fitClass}`} />;
  }

  return (
    <video
      key={asset.id + ':' + idx}
      src={asset.publicUrl}
      autoPlay
      muted
      playsInline
      loop={playlist.items.length === 1}
      onEnded={() => {
        if (playlist.items.length > 1) setIdx((i) => i + 1);
      }}
      onError={() => setTimeout(() => setIdx((i) => i + 1), 3000)}
      className={`h-full w-full ${fitClass}`}
    />
  );
}

export default function KioskPage() {
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [manifest, setManifest] = useState<DeviceManifestDTO | null>(null);
  const [statusLabel, setStatusLabel] = useState('Memulai...');
  const [hideCursor, setHideCursor] = useState(false);
  const [tick, setTick] = useState(0);
  const [clockNow, setClockNow] = useState(() => new Date());
  const manifestRef = useRef<DeviceManifestDTO | null>(null);
  const clockOffsetRef = useRef(0);
  const sseAbortRef = useRef<AbortController | null>(null);
  const sseRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto-hide cursor & status pill slightly when idle during playback
  useEffect(() => {
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const resetIdle = () => {
      setHideCursor(false);
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => setHideCursor(true), 3000);
    };
    resetIdle();
    window.addEventListener('pointermove', resetIdle);
    return () => {
      window.removeEventListener('pointermove', resetIdle);
      if (idleTimer) clearTimeout(idleTimer);
    };
  }, []);

  // Re-evaluate schedule windows every 15s & live clock every 1s
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 15000);
    const c = setInterval(() => setClockNow(new Date(Date.now() + clockOffsetRef.current)), 1000);
    return () => {
      clearInterval(t);
      clearInterval(c);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let hbTimer: ReturnType<typeof setInterval> | null = null;
    let sseBackoffMs = 3000;
    let syncInFlight = false;
    let syncQueued = false;

    function getDeviceKey() {
      let key = localStorage.getItem(DEVICE_KEY_STORAGE);
      if (!key) {
        key = 'kiosk-web-' + crypto.randomUUID();
        localStorage.setItem(DEVICE_KEY_STORAGE, key);
      }
      return key;
    }

    function clearSseRetry() {
      if (sseRetryRef.current) {
        clearTimeout(sseRetryRef.current);
        sseRetryRef.current = null;
      }
    }

    async function handleRemoteCommand(command: RemoteCommandType, token: string) {
      if (command === 'UNPAIR_DEVICE') {
        localStorage.removeItem(DEVICE_TOKEN_STORAGE);
        localStorage.removeItem(MANIFEST_CACHE_STORAGE);
        manifestRef.current = null;
        setManifest(null);
        startPairing();
      } else if (command === 'SYNC_MANIFEST') {
        await loadManifest(token);
      } else if (command === 'CLEAR_CACHE') {
        localStorage.removeItem(MANIFEST_CACHE_STORAGE);
        await loadManifest(token);
      } else if (command === 'RELOAD_PLAYER') {
        window.location.reload();
      }
    }

    async function loadManifest(token: string) {
      if (syncInFlight) {
        syncQueued = true;
        return;
      }
      syncInFlight = true;
      try {
        const res = await fetch('/api/v1/device/manifest', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          await handleRemoteCommand('UNPAIR_DEVICE', token);
          return;
        }
        const json = await res.json();
        if (json.ok && active) {
          const data = json.data as DeviceManifestDTO;
          if (typeof data.serverTimestampMs === 'number') {
            clockOffsetRef.current = data.serverTimestampMs - Date.now();
          }
          manifestRef.current = data;
          setManifest(data);
          try {
            localStorage.setItem(MANIFEST_CACHE_STORAGE, JSON.stringify(data));
          } catch {}
          setStatusLabel(`Online • ${data.deviceName}`);
        }
      } catch {
        if (active && manifestRef.current) {
          setStatusLabel(`Offline (Cache) • ${manifestRef.current.deviceName}`);
        }
      } finally {
        syncInFlight = false;
        if (syncQueued && active) {
          syncQueued = false;
          void loadManifest(token);
        }
      }
    }

    function scheduleSseReconnect(token: string) {
      clearSseRetry();
      if (!active) return;
      const delay = sseBackoffMs;
      sseBackoffMs = Math.min(30000, Math.round(sseBackoffMs * 1.5));
      sseRetryRef.current = setTimeout(() => {
        if (active) startSse(token);
      }, delay);
    }

    function startSse(token: string) {
      clearSseRetry();
      if (sseAbortRef.current) sseAbortRef.current.abort();
      const ctrl = new AbortController();
      sseAbortRef.current = ctrl;

      fetch('/api/v1/device/stream', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
        signal: ctrl.signal,
      })
        .then(async (res) => {
          if (res.status === 401) {
            await handleRemoteCommand('UNPAIR_DEVICE', token);
            return;
          }
          if (!res.ok || !res.body) {
            scheduleSseReconnect(token);
            return;
          }
          sseBackoffMs = 3000;
          // Event selama SSE putus tidak dikirim ulang → selalu tarik manifest terbaru saat tersambung
          loadManifest(token);
          const reader = res.body.getReader();
          const dec = new TextDecoder();
          let buf = '';
          // Watchdog: server PING tiap 25 dtk, kalau 70 dtk sunyi → putus diam-diam, sambung ulang
          let watchdog: ReturnType<typeof setTimeout> | null = null;
          const armWatchdog = () => {
            if (watchdog) clearTimeout(watchdog);
            watchdog = setTimeout(() => ctrl.abort(), 70000);
          };
          armWatchdog();
          try {
            while (active) {
              const { done, value } = await reader.read();
              if (done) break;
              armWatchdog();
              buf += dec.decode(value, { stream: true });
              const parts = buf.split('\n\n');
              buf = parts.pop() || '';
              for (const msg of parts) {
                const line = msg.split('\n').find((l) => l.startsWith('data: '));
                if (!line) continue;
                let ev: { type?: string; command?: string };
                try {
                  ev = JSON.parse(line.slice(6));
                } catch {
                  continue;
                }
                if (ev.type === 'MANIFEST_UPDATED') {
                  await loadManifest(token);
                } else if (ev.type === 'REMOTE_COMMAND' && ev.command) {
                  await handleRemoteCommand(ev.command as RemoteCommandType, token);
                  if (ev.command === 'UNPAIR_DEVICE') return;
                }
              }
            }
          } catch {
            // dibatalkan watchdog / jaringan putus → lanjut reconnect di bawah
          } finally {
            if (watchdog) clearTimeout(watchdog);
          }
          if (active && sseAbortRef.current === ctrl) scheduleSseReconnect(token);
        })
        .catch(() => {
          if (active && sseAbortRef.current === ctrl) {
            if (manifestRef.current) setStatusLabel(`Offline (Cache) • ${manifestRef.current.deviceName}`);
            scheduleSseReconnect(token);
          }
        });
    }

    async function sendHeartbeat(token: string) {
      try {
        const res = await fetch('/api/v1/device/heartbeat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            currentManifestHash: manifestRef.current?.manifestHash ?? null,
            currentPlaylistId: null,
            currentMediaId: null,
            syncProgress: 100,
            freeStorageMb: null,
            uptimeSeconds: Math.round(performance.now() / 1000),
          }),
        });
        if (res.status === 401) {
          await handleRemoteCommand('UNPAIR_DEVICE', token);
          return;
        }
        const json = await res.json();
        if (json.ok && active) {
          if (typeof json.data.serverTimestampMs === 'number') {
            clockOffsetRef.current = json.data.serverTimestampMs - Date.now();
          }
          if (manifestRef.current) setStatusLabel(`Online • ${manifestRef.current.deviceName}`);
          if (json.data.pendingCommand) {
            await handleRemoteCommand(json.data.pendingCommand as RemoteCommandType, token);
          }
          if (json.data.syncRequired) {
            await loadManifest(token);
          }
        }
      } catch {
        if (active && manifestRef.current) {
          setStatusLabel(`Offline (Cache) • ${manifestRef.current.deviceName}`);
        }
      }
    }

    async function bootPaired(token: string) {
      // Restore cached manifest immediately so offline reload displays without delay
      const cachedRaw = localStorage.getItem(MANIFEST_CACHE_STORAGE);
      if (cachedRaw) {
        try {
          const cached = JSON.parse(cachedRaw) as DeviceManifestDTO;
          manifestRef.current = cached;
          setManifest(cached);
          setStatusLabel(`Cache Lokal • ${cached.deviceName}`);
        } catch {}
      }
      await loadManifest(token);
      await sendHeartbeat(token);
      startSse(token);
      if (hbTimer) clearInterval(hbTimer);
      hbTimer = setInterval(() => sendHeartbeat(token), 30000);
    }

    async function startPairing() {
      clearSseRetry();
      if (sseAbortRef.current) sseAbortRef.current.abort();
      if (hbTimer) clearInterval(hbTimer);
      if (pollTimer) clearInterval(pollTimer);
      setStatusLabel('Menunggu Pairing');
      const deviceKey = getDeviceKey();
      try {
        const reqRes = await fetch('/api/v1/device/pair/request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceKey }),
        });
        const reqJson = await reqRes.json();
        if (!reqJson.ok || !active) return;
        setPairingCode(reqJson.data.pairingCode);

        pollTimer = setInterval(async () => {
          try {
            const res = await fetch(`/api/v1/device/pair/status?deviceKey=${encodeURIComponent(deviceKey)}`);
            const json = await res.json();
            if (json.ok && json.data.paired && json.data.deviceToken) {
              if (pollTimer) clearInterval(pollTimer);
              localStorage.setItem(DEVICE_TOKEN_STORAGE, json.data.deviceToken);
              setPairingCode(null);
              await bootPaired(json.data.deviceToken);
            }
          } catch {}
        }, 2500);
      } catch {
        if (active) setTimeout(() => startPairing(), 5000);
      }
    }

    const token = localStorage.getItem(DEVICE_TOKEN_STORAGE);
    if (token) bootPaired(token);
    else startPairing();

    return () => {
      active = false;
      clearSseRetry();
      if (pollTimer) clearInterval(pollTimer);
      if (hbTimer) clearInterval(hbTimer);
      if (sseAbortRef.current) sseAbortRef.current.abort();
    };
  }, []);

  if (!manifest) {
    return (
      <div className="min-h-screen w-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="text-sm font-bold tracking-widest text-emerald-400 uppercase">SignaFlow Kiosk Player</div>
        <div className="mt-6 font-mono text-6xl sm:text-7xl font-extrabold tracking-[0.2em] text-emerald-400 bg-slate-900 border border-slate-800 rounded-2xl px-8 py-5">
          {pairingCode || '------'}
        </div>
        <p className="mt-4 text-sm text-slate-400 max-w-md">
          Masukkan kode 6 digit ini pada menu <strong>Perangkat TV</strong> di CMS Admin SignaFlow untuk menghubungkan layar ini.
        </p>
      </div>
    );
  }

  void tick;
  const cw = manifest.layout?.canvasWidth || 1080;
  const ch = manifest.layout?.canvasHeight || 1920;
  const zones = manifest.layout?.zones || [];
  const offset = clockOffsetRef.current;
  const activeGs = (manifest.greenSpeeds || [])
    .filter((g) => isActiveNow(g, offset))
    .sort((a, b) => (a.queueOrder ?? 1) - (b.queueOrder ?? 1) || b.priority - a.priority)[0];
  const ticker = manifest.ticker ?? { enabled: false, text: null, showClock: false };
  const hasTickerText = Boolean(ticker.enabled && ticker.text);
  const showFooterBar = Boolean(activeGs || hasTickerText || ticker.showClock);

  return (
    <div className={`relative h-screen w-screen overflow-hidden bg-slate-950 ${hideCursor ? 'cursor-none' : ''}`}>
      <div
        className={`fixed top-3 right-3 z-30 rounded-full bg-slate-900/75 border border-slate-700 px-3 py-1 text-[11px] font-medium text-slate-200 transition-opacity duration-500 ${
          hideCursor ? 'opacity-0 pointer-events-none' : 'opacity-90'
        }`}
      >
        {statusLabel}
      </div>

      {zones.map((slot) => {
        const matches = manifest.schedules
          .filter((s) => (s.zoneId === slot.id || s.zone === slot.code) && isActiveNow(s, offset))
          .sort((a, b) => (a.queueOrder ?? 1) - (b.queueOrder ?? 1) || b.priority - a.priority);

        let playlist: PlaylistDTO | null = null;
        if (matches.length === 1) {
          playlist = matches[0].playlist;
        } else if (matches.length > 1) {
          const mergedItems = matches.flatMap((m) => m.playlist.items);
          playlist = {
            ...matches[0].playlist,
            id: matches.map((m) => `${m.id}:v${m.playlist.version}`).join('|'),
            version: matches.reduce((sum, m) => sum + m.playlist.version, 0),
            items: mergedItems,
            itemCount: mergedItems.length,
          };
        } else if (zones.length === 1 || slot.code === 'FULL') {
          playlist = manifest.fallbackPlaylist;
        }

        return (
          <div
            key={slot.id}
            className="absolute overflow-hidden bg-slate-950"
            style={{
              left: `${(slot.x / cw) * 100}%`,
              top: `${(slot.y / ch) * 100}%`,
              width: `${(slot.width / cw) * 100}%`,
              height: `${(slot.height / ch) * 100}%`,
            }}
          >
            <ZonePlayer playlist={playlist} />
          </div>
        );
      })}

      {/* UNIFIED BOTTOM BAR (Anti-Timpa: Green Speed + Running Text + Jam Live) */}
      {showFooterBar && (
        <div className="fixed inset-x-0 bottom-0 z-20 h-16 bg-slate-950/92 backdrop-blur-md border-t border-slate-700/80 flex items-center text-white shadow-2xl">
          {activeGs && (
            <div className="shrink-0 h-full px-4 bg-emerald-950/95 border-r border-emerald-500/50 flex items-center gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 leading-none">
                  {activeGs.title}
                </div>
                {activeGs.notes && (
                  <div className="text-[11px] text-emerald-100/90 mt-0.5 max-w-[200px] truncate">{activeGs.notes}</div>
                )}
              </div>
              <div className="text-right">
                <div className="text-lg sm:text-xl font-extrabold text-emerald-300 leading-none">{activeGs.speedText}</div>
                <div className="text-[10px] text-emerald-200/80 mt-0.5">
                  {new Date(activeGs.measuredAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            </div>
          )}

          <div className="flex-1 min-w-0 overflow-hidden px-4">
            {hasTickerText ? (
              <div className="sf-marquee-track text-sm sm:text-base font-semibold tracking-wide text-slate-100">
                {ticker.text}
              </div>
            ) : activeGs && !ticker.showClock ? (
              <div className="text-xs text-slate-300 truncate">{activeGs.notes || ''}</div>
            ) : null}
          </div>

          {ticker.showClock && (
            <div className="shrink-0 h-full px-4 bg-slate-900/95 border-l border-slate-700/80 flex flex-col items-end justify-center">
              <div className="font-mono text-lg sm:text-xl font-extrabold text-white leading-none">
                {clockNow.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                <span className="text-[11px] font-semibold text-emerald-400 ml-1">WIB</span>
              </div>
              <div className="text-[10px] text-slate-300 mt-1">
                {clockNow.toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short' })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
