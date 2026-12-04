import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { resolveZoneByIdOrCode } from '@/server/layout-presets';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapSchedule } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { parseJsonBody, upsertScheduleSchema } from '@/server/validators';

const uuidSchema = z.string().uuid();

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

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID jadwal tidak valid.', 400);
  }

  const parsed = await parseJsonBody(request, upsertScheduleSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await prisma.schedule.findUnique({ where: { id } });
  if (!existing) {
    return apiError('SCHEDULE_NOT_FOUND', 'Jadwal tidak ditemukan.', 404);
  }

  const data = parsed.data;
  const playlist = await prisma.playlist.findUnique({
    where: { id: data.playlistId },
    select: { id: true },
  });
  if (!playlist) {
    return apiError('PLAYLIST_NOT_FOUND', 'Playlist yang dipilih tidak ditemukan.', 404);
  }

  if (data.deviceId) {
    const device = await prisma.device.findUnique({
      where: { id: data.deviceId },
      select: { id: true },
    });
    if (!device) {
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

  const updated = await prisma.schedule.update({
    where: { id },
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
      priority: data.priority,
      isActive: data.isActive,
    },
    include: scheduleInclude,
  });

  if (existing.deviceId && existing.deviceId !== updated.deviceId) {
    await notifyManifestUpdated(existing.deviceId);
  }
  await notifyManifestUpdated(updated.deviceId);

  return apiOk({ schedule: mapSchedule(updated) });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID jadwal tidak valid.', 400);
  }

  const existing = await prisma.schedule.findUnique({ where: { id } });
  if (!existing) {
    return apiError('SCHEDULE_NOT_FOUND', 'Jadwal tidak ditemukan.', 404);
  }

  await prisma.schedule.delete({ where: { id } });
  await notifyManifestUpdated(existing.deviceId);

  return apiOk({ deletedId: id });
}
