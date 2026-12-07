import type { DeviceManifestDTO, MediaAssetDTO } from '@/types/contracts';
import { computeManifestHash } from '@/server/crypto';
import { getVenueTimezone } from '@/server/env';
import { resolveLayoutByIdOrCode } from '@/server/layout-presets';
import { formatDateOnly, mapPlaylist, mapScreenLayout } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { getConnectedDeviceIds, sendKioskEvent } from '@/server/sse';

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
      orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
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
      orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }, { measuredAt: 'desc' }],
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

  const hashBasis = {
    deviceId: device.id,
    layout: mappedLayout,
    fallbackPlaylist,
    schedules: mappedSchedules,
    greenSpeeds: mappedGreenSpeeds,
  };

  const manifestHash = computeManifestHash(hashBasis);
  const now = Date.now();

  return {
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
    requiredAssets,
  };
}

export async function notifyManifestUpdated(deviceId?: string | null): Promise<void> {
  const targetIds = deviceId ? [deviceId] : getConnectedDeviceIds();
  await Promise.all(
    targetIds.map(async (id) => {
      try {
        const manifest = await buildDeviceManifest(id);
        if (!manifest) return;
        sendKioskEvent(id, {
          type: 'MANIFEST_UPDATED',
          latestManifestHash: manifest.manifestHash,
          serverTimestampMs: Date.now(),
        });
      } catch (err) {
        console.error(`Failed to push MANIFEST_UPDATED to device ${id}:`, err);
      }
    }),
  );
}
