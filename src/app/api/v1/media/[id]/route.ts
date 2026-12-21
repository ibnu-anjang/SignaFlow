import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapMediaAsset } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { deleteStoredMedia } from '@/server/storage';
import { parseJsonBody, updateMediaSchema } from '@/server/validators';

const uuidSchema = z.string().uuid();

const mediaDetailInclude = {
  targetZone: {
    select: { id: true, code: true, label: true, width: true, height: true },
  },
  playlistItems: {
    include: {
      playlist: { select: { id: true, name: true, isActive: true } },
    },
  },
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID media tidak valid.', 400);
  }

  const asset = await prisma.mediaAsset.findUnique({
    where: { id },
    include: mediaDetailInclude,
  });

  if (!asset) {
    return apiError('MEDIA_NOT_FOUND', 'File media tidak ditemukan.', 404);
  }

  const usedInPlaylists = Array.from(
    new Map(asset.playlistItems.map((i) => [i.playlist.id, i.playlist])).values(),
  );

  return apiOk({
    asset: mapMediaAsset(asset),
    usedInPlaylists,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID media tidak valid.', 400);
  }

  const parsed = await parseJsonBody(request, updateMediaSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await prisma.mediaAsset.findUnique({ where: { id } });
  if (!existing) {
    return apiError('MEDIA_NOT_FOUND', 'File media tidak ditemukan.', 404);
  }

  const { title, fitMode, targetZoneId, durationSeconds } = parsed.data;
  if (targetZoneId) {
    const zone = await prisma.layoutZone.findUnique({
      where: { id: targetZoneId },
      select: { id: true },
    });
    if (!zone) {
      return apiError('ZONE_NOT_FOUND', 'Zona target tidak ditemukan.', 404);
    }
  }

  const updated = await prisma.mediaAsset.update({
    where: { id },
    data: {
      ...(title !== undefined ? { title } : {}),
      ...(fitMode !== undefined ? { fitMode } : {}),
      ...(targetZoneId !== undefined ? { targetZoneId } : {}),
      ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    },
    include: {
      targetZone: {
        select: { id: true, code: true, label: true, width: true, height: true },
      },
    },
  });

  await recordActivityLog({
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'MEDIA_UPDATE',
    message: `${auth.user.role} (${auth.user.email}) memperbarui detail media "${updated.title}" (Fit: ${updated.fitMode}).`,
  });

  await notifyManifestUpdated();
  return apiOk({ asset: mapMediaAsset(updated) });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID media tidak valid.', 400);
  }

  const asset = await prisma.mediaAsset.findUnique({
    where: { id },
    include: {
      playlistItems: {
        include: {
          playlist: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!asset) {
    return apiError('MEDIA_NOT_FOUND', 'File media tidak ditemukan.', 404);
  }

  if (asset.playlistItems.length > 0) {
    const playlistNames = Array.from(
      new Set(asset.playlistItems.map((i) => i.playlist.name)),
    );
    await recordActivityLog({
      source: 'CMS',
      actorEmail: auth.user.email,
      level: 'WARN',
      eventType: 'MEDIA_DELETE_BLOCKED',
      message: `${auth.user.role} (${auth.user.email}) mencoba menghapus media "${asset.title}", ditolak karena masih dipakai di playlist: ${playlistNames.join(', ')}.`,
    });
    return apiError(
      'MEDIA_IN_USE',
      `File media tidak bisa dihapus karena masih dipakai di playlist: ${playlistNames.join(', ')}.`,
      409,
      { playlists: playlistNames },
    );
  }

  await prisma.mediaAsset.delete({ where: { id } });
  await deleteStoredMedia(asset.fileName);

  await recordActivityLog({
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'MEDIA_DELETE',
    message: `${auth.user.role} (${auth.user.email}) menghapus permanen media "${asset.title}".`,
  });

  return apiOk({ deletedId: id });
}
