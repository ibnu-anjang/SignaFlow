import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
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
    return apiError(
      'ZONE_LAYOUT_MISMATCH',
      `Zona ${resolvedZone.code} tidak ada di layout TV "${targetDevice.name}" (${devLayout?.name ?? devLayout?.code ?? '-'}). Pilih zona yang sesuai layout TV tersebut.`,
      400,
    );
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
      ...(data.queueOrder !== undefined ? { queueOrder: data.queueOrder } : {}),
      priority: data.priority,
      isActive: data.isActive,
    },
    include: scheduleInclude,
  });

  if (!existing.deviceId || !updated.deviceId) {
    await notifyManifestUpdated(null);
  } else if (existing.deviceId !== updated.deviceId) {
    await Promise.all([
      notifyManifestUpdated(existing.deviceId),
      notifyManifestUpdated(updated.deviceId),
    ]);
  } else {
    await notifyManifestUpdated(updated.deviceId);
  }

  await recordActivityLog({
    deviceId: updated.deviceId,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'SCHEDULE_UPDATE',
    message: `${auth.user.role} (${auth.user.email}) mengubah jadwal "${updated.name}" (zona: ${updated.zone.label}, ${updated.startTime}–${updated.endTime}).`,
  });

  return apiOk({ schedule: mapSchedule(updated) });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID jadwal tidak valid.', 400);
  }

  const parsed = await parseJsonBody(request, z.object({ isActive: z.boolean() }));
  if (!parsed.ok) return parsed.response;

  const existing = await prisma.schedule.findUnique({ where: { id } });
  if (!existing) {
    return apiError('SCHEDULE_NOT_FOUND', 'Jadwal tidak ditemukan.', 404);
  }

  const updated = await prisma.schedule.update({
    where: { id },
    data: { isActive: parsed.data.isActive },
    include: scheduleInclude,
  });

  await notifyManifestUpdated(updated.deviceId);
  await recordActivityLog({
    deviceId: updated.deviceId,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'SCHEDULE_TOGGLE',
    message: `${auth.user.role} (${auth.user.email}) ${updated.isActive ? 'mengaktifkan' : 'menonaktifkan'} jadwal "${updated.name}" di TV.`,
  });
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
  await recordActivityLog({
    deviceId: existing.deviceId,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'SCHEDULE_DELETE',
    message: `${auth.user.role} (${auth.user.email}) menghapus jadwal "${existing.name}".`,
  });

  return apiOk({ deletedId: id });
}
