import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { resolveLayoutByIdOrCode } from '@/server/layout-presets';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapDeviceSummary } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { sendKioskEvent } from '@/server/sse';
import { parseJsonBody, updateDeviceSchema } from '@/server/validators';

const uuidSchema = z.string().uuid();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID perangkat tidak valid.', 400);
  }

  const parsed = await parseJsonBody(request, updateDeviceSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await prisma.device.findUnique({ where: { id } });
  if (!existing) {
    return apiError('DEVICE_NOT_FOUND', 'Perangkat Kiosk tidak ditemukan.', 404);
  }

  const { name, location, layoutId, layoutMode, fallbackPlaylistId, tickerText, tickerEnabled, showClock } = parsed.data;

  let nextLayoutId: string | undefined;
  if (layoutId !== undefined || layoutMode !== undefined) {
    const resolvedLayout = await resolveLayoutByIdOrCode({ layoutId, layoutMode });
    if (!resolvedLayout) {
      return apiError('LAYOUT_NOT_FOUND', 'Layout layar tidak ditemukan.', 404);
    }
    nextLayoutId = resolvedLayout.id;
  }

  if (fallbackPlaylistId) {
    const exists = await prisma.playlist.findUnique({
      where: { id: fallbackPlaylistId },
      select: { id: true },
    });
    if (!exists) {
      return apiError('PLAYLIST_NOT_FOUND', 'Fallback playlist tidak ditemukan.', 404);
    }
  }

  const updated = await prisma.device.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(location !== undefined ? { location } : {}),
      ...(nextLayoutId !== undefined ? { layoutId: nextLayoutId } : {}),
      ...(fallbackPlaylistId !== undefined ? { fallbackPlaylistId } : {}),
      ...(tickerText !== undefined ? { tickerText } : {}),
      ...(tickerEnabled !== undefined ? { tickerEnabled } : {}),
      ...(showClock !== undefined ? { showClock } : {}),
    },
    include: {
      layout: { select: { id: true, code: true, name: true, canvasWidth: true, canvasHeight: true } },
      fallbackPlaylist: { select: { name: true } },
      currentPlaylist: { select: { name: true } },
      currentMedia: { select: { title: true } },
    },
  });

  if (
    nextLayoutId !== undefined ||
    fallbackPlaylistId !== undefined ||
    tickerText !== undefined ||
    tickerEnabled !== undefined ||
    showClock !== undefined
  ) {
    await notifyManifestUpdated(updated.id);
  }

  await recordActivityLog({
    deviceId: updated.id,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'DEVICE_UPDATE',
    message: `${auth.user.role} (${auth.user.email}) memperbarui pengaturan TV "${updated.name}" (layout: ${updated.layout?.name ?? '-'}).`,
  });

  return apiOk({
    device: mapDeviceSummary(updated),
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID perangkat tidak valid.', 400);
  }

  const existing = await prisma.device.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!existing) {
    return apiError('DEVICE_NOT_FOUND', 'Perangkat Kiosk tidak ditemukan.', 404);
  }

  sendKioskEvent(id, {
    type: 'REMOTE_COMMAND',
    command: 'UNPAIR_DEVICE',
    issuedAtMs: Date.now(),
  });

  await recordActivityLog({
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'WARN',
    eventType: 'DEVICE_DELETE',
    message: `${auth.user.role} (${auth.user.email}) menghapus perangkat TV "${existing.name}" dari sistem.`,
  });

  await prisma.device.delete({ where: { id } });
  return apiOk({ deletedId: id, name: existing.name });
}
