import type {
  Device,
  DeviceLog,
  GreenSpeedNotice,
  LayoutZone,
  MediaAsset,
  Playlist,
  PlaylistItem,
  Schedule,
  ScreenLayout,
} from '@prisma/client';
import {
  SCREEN_CANVAS_HEIGHT,
  SCREEN_CANVAS_WIDTH,
  type DeviceLogDTO,
  type DeviceStatus,
  type DeviceSummaryDTO,
  type GreenSpeedNoticeDTO,
  type LayoutZoneDTO,
  type MediaAssetDTO,
  type PlaylistDTO,
  type ScheduleDTO,
  type ScreenLayoutDTO,
} from '@/types/contracts';
import { formatAspectRatio } from '@/server/layout-geometry';
import { evaluateMediaForZone } from '@/server/storage';

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function mapLayoutZone(zone: LayoutZone): LayoutZoneDTO {
  return {
    id: zone.id,
    layoutId: zone.layoutId,
    code: zone.code,
    label: zone.label,
    x: zone.x,
    y: zone.y,
    width: zone.width,
    height: zone.height,
    sortOrder: zone.sortOrder,
    aspectRatioLabel: formatAspectRatio(zone.width, zone.height),
  };
}

export function mapScreenLayout(
  layout: ScreenLayout & {
    zones: LayoutZone[];
    _count?: { devices?: number };
  },
): ScreenLayoutDTO {
  const sortedZones = [...layout.zones].sort((a, b) => a.sortOrder - b.sortOrder);
  return {
    id: layout.id,
    code: layout.code,
    name: layout.name,
    description: layout.description,
    canvasWidth: layout.canvasWidth,
    canvasHeight: layout.canvasHeight,
    isSystem: layout.isSystem,
    zones: sortedZones.map(mapLayoutZone),
    ...(layout._count?.devices !== undefined ? { deviceCount: layout._count.devices } : {}),
    updatedAt: layout.updatedAt.toISOString(),
  };
}

export type MediaAssetWithZone = MediaAsset & {
  targetZone?: Pick<LayoutZone, 'id' | 'code' | 'label' | 'width' | 'height'> | null;
};

export function mapMediaAsset(
  asset: MediaAssetWithZone,
  explicitWarnings?: string[],
): MediaAssetDTO {
  const zoneSpec = asset.targetZone
    ? {
        id: asset.targetZone.id,
        code: asset.targetZone.code,
        label: asset.targetZone.label,
        width: asset.targetZone.width,
        height: asset.targetZone.height,
      }
    : undefined;

  const warnings =
    explicitWarnings ??
    evaluateMediaForZone(asset.width, asset.height, asset.type, zoneSpec);

  return {
    id: asset.id,
    title: asset.title,
    fileName: asset.fileName,
    publicUrl: asset.publicUrl,
    mimeType: asset.mimeType,
    type: asset.type,
    sizeBytes: Number(asset.sizeBytes),
    checksumSha256: asset.checksumSha256,
    width: asset.width,
    height: asset.height,
    durationSeconds: asset.durationSeconds,
    targetZoneId: asset.targetZoneId,
    targetZone: asset.targetZone?.code ?? 'FREE',
    targetZoneLabel: asset.targetZone?.label ?? null,
    fitMode: asset.fitMode,
    warnings,
    createdAt: asset.createdAt.toISOString(),
  };
}

export type PlaylistWithRelations = Playlist & {
  items: Array<PlaylistItem & { mediaAsset: MediaAssetWithZone }>;
  createdBy?: { id: string; fullName: string; email: string } | null;
  schedules?: Array<
    Pick<
      Schedule,
      'id' | 'name' | 'zoneId' | 'startDate' | 'endDate' | 'startTime' | 'endTime' | 'isActive'
    > & {
      zone: Pick<LayoutZone, 'code'>;
      device?: { name: string } | null;
    }
  >;
  fallbackForDevice?: Array<Pick<Device, 'id' | 'name'>>;
};

export function mapPlaylist(playlist: PlaylistWithRelations): PlaylistDTO {
  const sortedItems = [...playlist.items].sort((a, b) => a.sortOrder - b.sortOrder);
  const items = sortedItems.map((item) => ({
    id: item.id,
    sortOrder: item.sortOrder,
    durationSeconds: item.durationSeconds,
    transition: item.transition,
    mediaAsset: mapMediaAsset(item.mediaAsset),
  }));

  const totalDurationSeconds = items.reduce(
    (sum, item) => sum + item.durationSeconds,
    0,
  );

  return {
    id: playlist.id,
    name: playlist.name,
    description: playlist.description,
    isActive: playlist.isActive,
    version: playlist.version,
    totalDurationSeconds,
    itemCount: items.length,
    items,
    ...(playlist.createdBy !== undefined ? { createdBy: playlist.createdBy } : {}),
    createdAt: playlist.createdAt.toISOString(),
    ...(playlist.schedules
      ? {
          usedInSchedules: playlist.schedules.map((s) => ({
            id: s.id,
            name: s.name,
            zoneId: s.zoneId,
            zone: s.zone.code,
            startDate: formatDateOnly(s.startDate),
            endDate: s.endDate ? formatDateOnly(s.endDate) : null,
            startTime: s.startTime,
            endTime: s.endTime,
            isActive: s.isActive,
            deviceName: s.device?.name ?? null,
          })),
        }
      : {}),
    ...(playlist.fallbackForDevice
      ? {
          usedAsFallbackByDevices: playlist.fallbackForDevice.map((d) => ({
            id: d.id,
            name: d.name,
          })),
        }
      : {}),
    updatedAt: playlist.updatedAt.toISOString(),
  };
}

export function mapSchedule(
  schedule: Schedule & {
    playlist: Pick<Playlist, 'name'>;
    device: Pick<Device, 'name'> | null;
    zone: Pick<LayoutZone, 'id' | 'code' | 'label' | 'layoutId'> & {
      layout: Pick<ScreenLayout, 'name'>;
    };
  },
): ScheduleDTO {
  return {
    id: schedule.id,
    name: schedule.name,
    playlistId: schedule.playlistId,
    playlistName: schedule.playlist.name,
    deviceId: schedule.deviceId,
    deviceName: schedule.device?.name ?? null,
    zoneId: schedule.zoneId,
    zone: schedule.zone.code,
    zoneLabel: schedule.zone.label,
    layoutId: schedule.zone.layoutId,
    layoutName: schedule.zone.layout.name,
    startDate: formatDateOnly(schedule.startDate),
    endDate: schedule.endDate ? formatDateOnly(schedule.endDate) : null,
    daysOfWeek: schedule.daysOfWeek,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    queueOrder: schedule.queueOrder,
    priority: schedule.priority,
    isActive: schedule.isActive,
    updatedAt: schedule.updatedAt.toISOString(),
  };
}

export function mapGreenSpeedNotice(
  notice: GreenSpeedNotice & {
    device: Pick<Device, 'name'> | null;
  },
): GreenSpeedNoticeDTO {
  return {
    id: notice.id,
    title: notice.title,
    speedText: notice.speedText,
    notes: notice.notes,
    measuredAt: notice.measuredAt.toISOString(),
    deviceId: notice.deviceId,
    deviceName: notice.device?.name ?? null,
    startDate: formatDateOnly(notice.startDate),
    endDate: notice.endDate ? formatDateOnly(notice.endDate) : null,
    daysOfWeek: notice.daysOfWeek,
    startTime: notice.startTime,
    endTime: notice.endTime,
    queueOrder: notice.queueOrder,
    priority: notice.priority,
    isActive: notice.isActive,
    updatedAt: notice.updatedAt.toISOString(),
  };
}

export function computeLiveDeviceStatus(device: Device): DeviceStatus {
  if (device.status === 'UNPAIRED') return 'UNPAIRED';
  if (!device.lastHeartbeatAt) return device.status;

  const ageSeconds = (Date.now() - device.lastHeartbeatAt.getTime()) / 1000;
  if (ageSeconds < 45) return 'ONLINE';
  if (ageSeconds <= 120) return 'STALE';
  return 'OFFLINE';
}

export type DeviceWithSummaryRelations = Device & {
  layout: Pick<ScreenLayout, 'id' | 'code' | 'name' | 'canvasWidth' | 'canvasHeight'> | null;
  fallbackPlaylist: Pick<Playlist, 'name'> | null;
  currentPlaylist: Pick<Playlist, 'name'> | null;
  currentMedia: Pick<MediaAsset, 'title'> | null;
};

export function mapDeviceSummary(device: DeviceWithSummaryRelations): DeviceSummaryDTO {
  return {
    id: device.id,
    deviceKey: device.deviceKey,
    name: device.name,
    location: device.location,
    status: computeLiveDeviceStatus(device),
    layoutId: device.layoutId,
    layoutName: device.layout?.name ?? 'Fullscreen Vertikal (9:16)',
    layoutMode: device.layout?.code ?? 'FULLSCREEN',
    canvasWidth: device.layout?.canvasWidth ?? SCREEN_CANVAS_WIDTH,
    canvasHeight: device.layout?.canvasHeight ?? SCREEN_CANVAS_HEIGHT,
    fallbackPlaylistId: device.fallbackPlaylistId,
    fallbackPlaylistName: device.fallbackPlaylist?.name ?? null,
    currentManifestHash: device.currentManifestHash,
    currentPlaylistId: device.currentPlaylistId,
    currentPlaylistName: device.currentPlaylist?.name ?? null,
    currentMediaId: device.currentMediaId,
    currentMediaTitle: device.currentMedia?.title ?? null,
    syncProgress: device.syncProgress,
    freeStorageMb: device.freeStorageMb,
    tickerText: device.tickerText,
    tickerEnabled: device.tickerEnabled,
    showClock: device.showClock,
    lastHeartbeatAt: device.lastHeartbeatAt?.toISOString() ?? null,
    pairedAt: device.pairedAt?.toISOString() ?? null,
  };
}

export function mapDeviceLog(log: DeviceLog): DeviceLogDTO {
  return {
    id: log.id,
    deviceId: log.deviceId,
    source: log.source,
    actorEmail: log.actorEmail,
    level: log.level,
    eventType: log.eventType,
    message: log.message,
    metadata:
      typeof log.metadata === 'object' && log.metadata !== null && !Array.isArray(log.metadata)
        ? (log.metadata as Record<string, unknown>)
        : {},
    createdAt: log.createdAt.toISOString(),
  };
}
