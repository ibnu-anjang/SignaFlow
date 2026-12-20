import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapGreenSpeedNotice } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { parseJsonBody, upsertGreenSpeedSchema } from '@/server/validators';

const uuidSchema = z.string().uuid();

const greenSpeedInclude = {
  device: { select: { name: true } },
};

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID green speed tidak valid.', 400);
  }

  const parsed = await parseJsonBody(request, upsertGreenSpeedSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await prisma.greenSpeedNotice.findUnique({ where: { id } });
  if (!existing) {
    return apiError('GREEN_SPEED_NOT_FOUND', 'Data green speed tidak ditemukan.', 404);
  }

  const data = parsed.data;
  if (data.deviceId) {
    const device = await prisma.device.findUnique({
      where: { id: data.deviceId },
      select: { id: true },
    });
    if (!device) {
      return apiError('DEVICE_NOT_FOUND', 'Perangkat Kiosk tidak ditemukan.', 404);
    }
  }

  const updated = await prisma.greenSpeedNotice.update({
    where: { id },
    data: {
      title: data.title,
      speedText: data.speedText,
      notes: data.notes ?? null,
      measuredAt: new Date(data.measuredAt),
      deviceId: data.deviceId,
      startDate: new Date(`${data.startDate}T00:00:00.000Z`),
      endDate: data.endDate ? new Date(`${data.endDate}T00:00:00.000Z`) : null,
      daysOfWeek: Array.from(new Set(data.daysOfWeek)).sort((a, b) => a - b),
      startTime: data.startTime,
      endTime: data.endTime,
      ...(data.queueOrder !== undefined ? { queueOrder: data.queueOrder } : {}),
      priority: data.priority,
      isActive: data.isActive,
    },
    include: greenSpeedInclude,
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
    eventType: 'GREEN_SPEED_UPDATE',
    message: `${auth.user.role} (${auth.user.email}) memperbarui Green Speed "${updated.speedText}" (${updated.title}).`,
  });

  return apiOk({ greenSpeed: mapGreenSpeedNotice(updated) });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID green speed tidak valid.', 400);
  }

  const parsed = await parseJsonBody(
    request,
    z.object({
      isActive: z.boolean(),
      exclusive: z.boolean().optional(),
    }),
  );
  if (!parsed.ok) return parsed.response;

  const existing = await prisma.greenSpeedNotice.findUnique({ where: { id } });
  if (!existing) {
    return apiError('GREEN_SPEED_NOT_FOUND', 'Data green speed tidak ditemukan.', 404);
  }

  if (parsed.data.isActive && parsed.data.exclusive) {
    await prisma.greenSpeedNotice.updateMany({
      where: { isActive: true, id: { not: id } },
      data: { isActive: false },
    });
  }

  const updated = await prisma.greenSpeedNotice.update({
    where: { id },
    data: { isActive: parsed.data.isActive },
    include: greenSpeedInclude,
  });

  await notifyManifestUpdated(parsed.data.exclusive ? null : updated.deviceId);
  await recordActivityLog({
    deviceId: updated.deviceId,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'GREEN_SPEED_TOGGLE',
    message: `${auth.user.role} (${auth.user.email}) ${updated.isActive ? 'menampilkan' : 'menyembunyikan'} Green Speed "${updated.speedText}" di layar TV.`,
  });
  return apiOk({ greenSpeed: mapGreenSpeedNotice(updated) });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID green speed tidak valid.', 400);
  }

  const existing = await prisma.greenSpeedNotice.findUnique({ where: { id } });
  if (!existing) {
    return apiError('GREEN_SPEED_NOT_FOUND', 'Data green speed tidak ditemukan.', 404);
  }

  await prisma.greenSpeedNotice.delete({ where: { id } });
  await notifyManifestUpdated(existing.deviceId);
  await recordActivityLog({
    deviceId: existing.deviceId,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'GREEN_SPEED_DELETE',
    message: `${auth.user.role} (${auth.user.email}) menghapus Green Speed "${existing.speedText}".`,
  });

  return apiOk({ deletedId: id });
}
