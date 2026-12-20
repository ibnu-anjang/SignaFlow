import type { Prisma } from '@prisma/client';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { ensureSystemLayouts, resolveZoneByIdOrCode } from '@/server/layout-presets';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapSchedule } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { buildPaginationMeta, parseTableQuery } from '@/server/query-params';
import { parseJsonBody, upsertScheduleSchema } from '@/server/validators';

const scheduleInclude = {
  playlist: { select: { name: true } },
  device: { select: { name: true } },
  zone: {
    select: {
      id: true,
      code: true,
      label: true,
      layoutId: true,
      layout: { select: { name: true } },
    },
  },
};

const uuidSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const hasCustomSort = sp.has('sortBy');
  const tq = parseTableQuery(sp, 'queueOrder', [
    'queueOrder',
    'priority',
    'updatedAt',
    'startDate',
    'name',
  ]);

  const where: Prisma.ScheduleWhereInput = {};
  if (tq.q) {
    where.OR = [
      { name: { contains: tq.q, mode: 'insensitive' } },
      { playlist: { name: { contains: tq.q, mode: 'insensitive' } } },
    ];
  }

  const rawZoneId = sp.get('zoneId');
  if (rawZoneId && uuidSchema.safeParse(rawZoneId).success) {
    where.zoneId = rawZoneId;
  } else {
    const rawZone = sp.get('zone')?.trim().toUpperCase();
    if (rawZone) {
      where.zone = { code: rawZone };
    }
  }

  const rawDeviceId = sp.get('deviceId');
  if (rawDeviceId === 'broadcast') {
    where.deviceId = null;
  } else if (rawDeviceId && uuidSchema.safeParse(rawDeviceId).success) {
    where.deviceId = rawDeviceId;
  }

  const rawActive = sp.get('isActive');
  if (rawActive === 'true') where.isActive = true;
  if (rawActive === 'false') where.isActive = false;

  const [total, schedules] = await Promise.all([
    prisma.schedule.count({ where }),
    prisma.schedule.findMany({
      where,
      orderBy: hasCustomSort
        ? [{ [tq.sortBy]: tq.sortDir }, { updatedAt: 'desc' }]
        : [{ queueOrder: 'asc' }, { priority: 'desc' }, { updatedAt: 'desc' }],
      include: scheduleInclude,
      ...(tq.isPaginated ? { skip: tq.skip, take: tq.limit } : {}),
    }),
  ]);

  return apiOk({
    items: schedules.map(mapSchedule),
    meta: buildPaginationMeta(total, tq.page, tq.isPaginated ? tq.limit : Math.max(total, 1)),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  if ((await prisma.screenLayout.count()) === 0) {
    await ensureSystemLayouts();
  }

  const parsed = await parseJsonBody(request, upsertScheduleSchema);
  if (!parsed.ok) return parsed.response;

  const data = parsed.data;

  const playlist = await prisma.playlist.findUnique({
    where: { id: data.playlistId },
    select: { id: true },
  });
  if (!playlist) {
    return apiError('PLAYLIST_NOT_FOUND', 'Playlist yang dipilih tidak ditemukan.', 404);
  }

  let targetDevice: { id: string; name: string; layoutId: string | null } | null = null;
  if (data.deviceId) {
    targetDevice = await prisma.device.findUnique({
      where: { id: data.deviceId },
      select: { id: true, name: true, layoutId: true },
    });
    if (!targetDevice) {
      return apiError('DEVICE_NOT_FOUND', 'Perangkat Kiosk yang dipilih tidak ditemukan.', 404);
    }
  }

  const resolvedZone = await resolveZoneByIdOrCode({
    zoneId: data.zoneId,
    zoneCode: data.zone,
  });
  if (!resolvedZone) {
    return apiError('ZONE_NOT_FOUND', 'Zona layout yang dipilih tidak ditemukan.', 404);
  }

  if (targetDevice?.layoutId && resolvedZone.layoutId !== targetDevice.layoutId) {
    const devLayout = await prisma.screenLayout.findUnique({
      where: { id: targetDevice.layoutId },
      select: { name: true, code: true },
    });
    await recordActivityLog({
      deviceId: targetDevice.id,
      source: 'CMS',
      actorEmail: auth.user.email,
      level: 'WARN',
      eventType: 'SCHEDULE_MISMATCH',
      message: `${auth.user.role} (${auth.user.email}) gagal membuat jadwal "${data.name}": zona ${resolvedZone.label} bukan milik layout TV "${targetDevice.name}" (${devLayout?.name ?? devLayout?.code ?? '-'}).`,
    });
    return apiError(
      'ZONE_LAYOUT_MISMATCH',
      `Zona ${resolvedZone.code} tidak ada di layout TV "${targetDevice.name}" (${devLayout?.name ?? devLayout?.code ?? '-'}). Pilih zona yang sesuai layout TV tersebut.`,
      400,
    );
  }

  let nextQueueOrder = data.queueOrder;
  if (nextQueueOrder === undefined) {
    const maxOrder = await prisma.schedule.aggregate({
      where: { zoneId: resolvedZone.id },
      _max: { queueOrder: true },
    });
    nextQueueOrder = (maxOrder._max.queueOrder ?? 0) + 1;
  }

  const created = await prisma.schedule.create({
    data: {
      name: data.name,
      playlistId: data.playlistId,
      deviceId: data.deviceId,
      zoneId: resolvedZone.id,
      startDate: new Date(`${data.startDate}T00:00:00.000Z`),
      endDate: data.endDate ? new Date(`${data.endDate}T00:00:00.000Z`) : null,
      daysOfWeek: Array.from(new Set(data.daysOfWeek)).sort((a, b) => a - b),
      startTime: data.startTime,
      endTime: data.endTime,
      queueOrder: nextQueueOrder,
      priority: data.priority,
      isActive: data.isActive,
      createdById: auth.user.id,
    },
    include: scheduleInclude,
  });

  await notifyManifestUpdated(created.deviceId);
  await recordActivityLog({
    deviceId: created.deviceId,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'SCHEDULE_CREATE',
    message: `${auth.user.role} (${auth.user.email}) membuat jadwal "${created.name}" (Antri #${created.queueOrder}) di zona "${created.zone.label}" untuk ${created.device?.name ?? 'Semua TV'}.`,
  });

  return apiOk({ schedule: mapSchedule(created) }, 201);
}
