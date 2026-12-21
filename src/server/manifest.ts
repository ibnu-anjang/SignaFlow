import type { DeviceManifestDTO, MediaAssetDTO } from '@/types/contracts';
import { computeManifestHash } from '@/server/crypto';
import { getVenueTimezone } from '@/server/env';
import { resolveLayoutByIdOrCode } from '@/server/layout-presets';
import { formatDateOnly, mapPlaylist, mapScreenLayout } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { getConnectedDeviceIds, sendKioskEvent } from '@/server/sse';
import { recordActivityLog } from '@/server/activity-log';

interface ManifestCacheEntry {
  manifest: DeviceManifestDTO;
  cachedAtMs: number;
}

const MANIFEST_CACHE_TTL_MS = 60_000;
const globalForManifest = globalThis as unknown as {
  __signaflowManifestCache?: Map<string, ManifestCacheEntry>;
};
const manifestCache: Map<string, ManifestCacheEntry> =
  globalForManifest.__signaflowManifestCache ?? new Map();
if (!globalForManifest.__signaflowManifestCache) {
  globalForManifest.__signaflowManifestCache = manifestCache;
}

export function invalidateManifestCache(deviceId?: string | null): void {
  if (deviceId) {
    manifestCache.delete(deviceId);
  } else {
    manifestCache.clear();
  }
}

const playlistInclude = {
  items: {
    orderBy: { sortOrder: 'asc' as const },
    include: {
      mediaAsset: {
        include: {
          targetZone: {
            select: { id: true, code: true, label: true, width: true, height: true },
          },
        },
      },
    },
  },
};

export async function buildDeviceManifest(
  deviceId: string,
): Promise<DeviceManifestDTO | null> {
  const cached = manifestCache.get(deviceId);
  if (cached && Date.now() - cached.cachedAtMs < MANIFEST_CACHE_TTL_MS) {
    return {
      ...cached.manifest,
      serverTimestampMs: Date.now(),
    };
  }

  const device = await prisma.device.findUnique({
    where: { id: deviceId },
    include: {
      layout: {
        include: {
          zones: { orderBy: { sortOrder: 'asc' } },
        },
      },
      fallbackPlaylist: {
        include: playlistInclude,
      },
    },
  });

  if (!device) return null;

  const resolvedLayout =
    device.layout ?? (await resolveLayoutByIdOrCode({ layoutMode: 'FULLSCREEN' }));
  if (!resolvedLayout) {
    throw new Error('Tidak ada ScreenLayout di database.');
  }

  const mappedLayout = mapScreenLayout(resolvedLayout);

  const [schedules, greenSpeeds] = await Promise.all([
    prisma.schedule.findMany({
      where: {
        isActive: true,
        OR: [{ deviceId: device.id }, { deviceId: null }],
        playlist: { isActive: true },
        zone: { layoutId: resolvedLayout.id },
      },
      orderBy: [{ queueOrder: 'asc' }, { priority: 'desc' }, { updatedAt: 'desc' }],
      include: {
        zone: { select: { id: true, code: true } },
        playlist: {
          include: playlistInclude,
        },
      },
    }),
    prisma.greenSpeedNotice.findMany({
      where: {
        isActive: true,
        OR: [{ deviceId: device.id }, { deviceId: null }],
      },
      orderBy: [{ queueOrder: 'asc' }, { priority: 'desc' }, { updatedAt: 'desc' }, { measuredAt: 'desc' }],
    }),
  ]);

  const fallbackPlaylist =
    device.fallbackPlaylist && device.fallbackPlaylist.isActive
      ? mapPlaylist(device.fallbackPlaylist)
      : null;

  const mappedSchedules = schedules.map((s) => ({
    id: s.id,
    name: s.name,
    zoneId: s.zoneId,
    zone: s.zone.code,
    startDate: formatDateOnly(s.startDate),
    endDate: s.endDate ? formatDateOnly(s.endDate) : null,
    daysOfWeek: s.daysOfWeek,
    startTime: s.startTime,
    endTime: s.endTime,
    queueOrder: s.queueOrder,
    priority: s.priority,
    playlist: mapPlaylist(s.playlist),
  }));

  const mappedGreenSpeeds = greenSpeeds.map((g) => ({
    id: g.id,
    title: g.title,
    speedText: g.speedText,
    notes: g.notes,
    measuredAt: g.measuredAt.toISOString(),
    startDate: formatDateOnly(g.startDate),
    endDate: g.endDate ? formatDateOnly(g.endDate) : null,
    daysOfWeek: g.daysOfWeek,
    startTime: g.startTime,
    endTime: g.endTime,
    queueOrder: g.queueOrder,
    priority: g.priority,
  }));

  const assetMap = new Map<string, MediaAssetDTO>();
  if (fallbackPlaylist) {
    for (const item of fallbackPlaylist.items) {
      assetMap.set(item.mediaAsset.id, item.mediaAsset);
    }
  }
  for (const sched of mappedSchedules) {
    for (const item of sched.playlist.items) {
      assetMap.set(item.mediaAsset.id, item.mediaAsset);
    }
  }

  const requiredAssets = Array.from(assetMap.values());

  const ticker = {
    enabled: device.tickerEnabled,
    text: device.tickerText,
    showClock: device.showClock,
  };

  const hashBasis = {
    deviceId: device.id,
    layout: mappedLayout,
    fallbackPlaylist,
    schedules: mappedSchedules,
    greenSpeeds: mappedGreenSpeeds,
    ticker,
  };

  const manifestHash = computeManifestHash(hashBasis);
  const now = Date.now();

  const built: DeviceManifestDTO = {
    deviceId: device.id,
    deviceName: device.name,
    layoutMode: mappedLayout.code,
    layout: mappedLayout,
    manifestHash,
    generatedAtIso: new Date(now).toISOString(),
    serverTimestampMs: now,
    timezone: getVenueTimezone(),
    fallbackPlaylist,
    schedules: mappedSchedules,
    greenSpeeds: mappedGreenSpeeds,
    ticker,
    requiredAssets,
  };

  manifestCache.set(device.id, { manifest: built, cachedAtMs: now });
  return built;
}

export async function notifyManifestUpdated(deviceId?: string | null): Promise<void> {
  invalidateManifestCache(deviceId);
  const targetIds = deviceId ? [deviceId] : getConnectedDeviceIds();
  if (targetIds.length === 0) {
    await recordActivityLog({
      deviceId: deviceId ?? null,
      source: 'SERVER',
      level: 'WARN',
      eventType: 'SERVER_SSE_NO_TARGET',
      message: deviceId
        ? 'Pembaruan konten siap dikirim, tetapi TV tujuan sedang tidak terhubung live (TV akan sinkron via heartbeat berikutnya).'
        : 'Pembaruan konten siap dikirim, tetapi saat ini belum ada TV yang terhubung live via SSE (TV akan sinkron saat online).',
    });
    return;
  }

  let pushedCount = 0;
  await Promise.all(
    targetIds.map(async (id) => {
      try {
        const manifest = await buildDeviceManifest(id);
        if (!manifest) return;
        const sent = sendKioskEvent(id, {
          type: 'MANIFEST_UPDATED',
          latestManifestHash: manifest.manifestHash,
          serverTimestampMs: Date.now(),
        });
        if (sent > 0) {
          pushedCount++;
        }
      } catch (err) {
        console.error(`Failed to push MANIFEST_UPDATED to device ${id}:`, err);
        await recordActivityLog({
          deviceId: id,
          source: 'SERVER',
          level: 'ERROR',
          eventType: 'SERVER_SSE_PUSH',
          message: `Gagal membangun atau mengirim pembaruan konten real-time ke TV (${err instanceof Error ? err.message : 'Unknown error'}).`,
        });
      }
    }),
  );

  if (pushedCount > 0) {
    await recordActivityLog({
      deviceId: deviceId ?? null,
      source: 'SERVER',
      level: 'INFO',
      eventType: 'SERVER_SSE_PUSH',
      message: `Server mengirim sinyal sinkronisasi konten terbaru (real-time SSE) ke ${pushedCount} TV yang sedang terhubung.`,
    });
  }
}
