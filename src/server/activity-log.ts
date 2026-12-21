import type { LogLevel, Prisma } from '@prisma/client';
import { prisma } from '@/server/prisma';

export type LogSource = 'CMS' | 'TV' | 'SERVER';

export interface ActivityLogInput {
  deviceId?: string | null;
  source?: LogSource;
  actorEmail?: string | null;
  level?: LogLevel;
  eventType: string;
  message: string;
  metadata?: Record<string, unknown>;
}

const PRUNE_INTERVAL_MS = 24 * 60 * 60_000;
const INFO_LOG_RETENTION_DAYS = 30;
const globalForPrune = globalThis as unknown as { __signaflowLastLogPruneMs?: number };

/**
 * Merekam log aktivitas ke database dengan aman (non-blocking agar tidak menggagalkan proses utama).
 * Sekaligus melakukan pemangkasan ringan log INFO > 30 hari maksimal 1x per 24 jam agar tabel tetap ringan.
 */
export async function recordActivityLog(input: ActivityLogInput): Promise<void> {
  try {
    await prisma.deviceLog.create({
      data: {
        deviceId: input.deviceId ?? null,
        source: input.source ?? 'CMS',
        actorEmail: input.actorEmail ?? null,
        level: input.level ?? 'INFO',
        eventType: input.eventType.slice(0, 64),
        message: input.message,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });

    const now = Date.now();
    const lastPruned = globalForPrune.__signaflowLastLogPruneMs ?? 0;
    if (now - lastPruned > PRUNE_INTERVAL_MS) {
      globalForPrune.__signaflowLastLogPruneMs = now;
      const cutoff = new Date(now - INFO_LOG_RETENTION_DAYS * 86_400_000);
      await prisma.deviceLog.deleteMany({
        where: { level: 'INFO', createdAt: { lt: cutoff } },
      });
    }
  } catch (err) {
    console.error('recordActivityLog failed:', err);
  }
}

const EVENT_LABELS: Record<string, string> = {
  CMS_LOGIN: 'Login CMS Berhasil',
  CMS_LOGIN_FAILED: 'Percobaan Login Gagal',
  MEDIA_UPLOAD: 'Upload Media Baru',
  MEDIA_UPLOAD_WARNING: 'Upload Media dengan Catatan Ukuran',
  MEDIA_UPLOAD_REJECTED: 'Upload Media Ditolak',
  MEDIA_UPDATE: 'Edit Detail Media',
  MEDIA_DELETE: 'Hapus Media',
  MEDIA_DELETE_BLOCKED: 'Hapus Media Ditolak (Sedang Dipakai)',
  PLAYLIST_CREATE: 'Buat Playlist Baru',
  PLAYLIST_UPDATE: 'Ubah Playlist',
  PLAYLIST_DELETE: 'Hapus Playlist',
  SCHEDULE_CREATE: 'Buat Jadwal Tayang',
  SCHEDULE_UPDATE: 'Ubah Jadwal Tayang',
  SCHEDULE_TOGGLE: 'Ubah Status Aktif Jadwal',
  SCHEDULE_REORDER: 'Ubah Urutan Antrian Jadwal',
  SCHEDULE_DELETE: 'Hapus Jadwal Tayang',
  SCHEDULE_MISMATCH: 'Jadwal Salah Layout TV',
  GREEN_SPEED_CREATE: 'Input Green Speed',
  GREEN_SPEED_UPDATE: 'Ubah Green Speed',
  GREEN_SPEED_TOGGLE: 'Ubah Status Green Speed',
  GREEN_SPEED_REORDER: 'Ubah Antrian Green Speed',
  GREEN_SPEED_DISABLE_ALL: 'Matikan Semua Green Speed di TV',
  GREEN_SPEED_DELETE: 'Hapus Green Speed',
  TICKER_UPDATE: 'Update Running Text & Jam Live',
  LAYOUT_CREATE: 'Buat Layout TV Baru',
  LAYOUT_UPDATE: 'Edit Struktur Layout TV',
  LAYOUT_DELETE: 'Hapus Layout TV',
  DEVICE_PAIR_REQUEST: 'TV Meminta Kode Pairing',
  DEVICE_PAIRED: 'TV Berhasil Dipasangkan',
  DEVICE_PAIR_FAILED: 'Pairing TV Gagal',
  DEVICE_UPDATE: 'Ubah Pengaturan / Layout TV',
  DEVICE_DELETE: 'Hapus Perangkat TV',
  REMOTE_COMMAND: 'Perintah Jarak Jauh ke TV',
  SERVER_SSE_PUSH: 'Sinkronisasi Real-Time Server ke TV',
  SERVER_SSE_NO_TARGET: 'Pembaruan Konten (TV Belum Tersambung Live)',
  TV_SSE_CONNECTED: 'TV Tersambung Jalur Real-Time (SSE)',
  TV_ONLINE: 'TV Kembali Online',
  TV_COMMAND_EXECUTED: 'TV Menjalankan Perintah Server',
  PLAYER_BOOT: 'Aplikasi TV Kiosk Dinyalakan',
  SYNC_COMPLETED: 'Sinkronisasi Konten di TV Selesai',
  SYNC_ERROR: 'Gagal Sinkronisasi di TV',
  PLAYBACK_ERROR: 'Gagal Memutar Media di TV',
  OFFLINE_FALLBACK: 'TV Berjalan Mode Offline Cache',
};

export function getHumanEventLabel(eventType: string): string {
  return EVENT_LABELS[eventType] || eventType.replace(/_/g, ' ');
}

export function humanizeClientLogMessage(eventType: string, rawMessage: string): string {
  const msg = rawMessage.trim();
  if (!msg) return getHumanEventLabel(eventType);
  if (eventType === 'PLAYER_BOOT' && !msg.includes('dinyalakan')) {
    return `Aplikasi TV Kiosk dinyalakan (${msg}).`;
  }
  if (eventType === 'SYNC_COMPLETED' && !msg.includes('berhasil')) {
    return `TV berhasil mengunduh dan menyinkronkan konten terbaru (${msg}).`;
  }
  return msg;
}
