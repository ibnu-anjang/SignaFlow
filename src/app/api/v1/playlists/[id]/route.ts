import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapPlaylist } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { parseJsonBody, upsertPlaylistSchema } from '@/server/validators';

const uuidSchema = z.string().uuid();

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
  createdBy: {
    select: { id: true, fullName: true, email: true },
  },
  schedules: {
    select: {
      id: true,
      name: true,
      zoneId: true,
      zone: { select: { code: true } },
      startDate: true,
      endDate: true,
      startTime: true,
      endTime: true,
      isActive: true,
      device: { select: { name: true } },
    },
  },
  fallbackForDevice: {
    select: { id: true, name: true },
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
    return apiError('INVALID_ID', 'Format ID playlist tidak valid.', 400);
  }

  const playlist = await prisma.playlist.findUnique({
    where: { id },
    include: playlistInclude,
  });

  if (!playlist) {
    return apiError('PLAYLIST_NOT_FOUND', 'Playlist tidak ditemukan.', 404);
  }

  return apiOk({ playlist: mapPlaylist(playlist) });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID playlist tidak valid.', 400);
  }

  const parsed = await parseJsonBody(request, upsertPlaylistSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await prisma.playlist.findUnique({ where: { id } });
  if (!existing) {
    return apiError('PLAYLIST_NOT_FOUND', 'Playlist tidak ditemukan.', 404);
  }

  const { name, description, isActive, items } = parsed.data;
  const uniqueIds = Array.from(new Set(items.map((i) => i.mediaAssetId)));
  if (uniqueIds.length > 0) {
    const found = await prisma.mediaAsset.count({
      where: { id: { in: uniqueIds } },
    });
    if (found !== uniqueIds.length) {
      return apiError(
        'MEDIA_NOT_FOUND',
        'Salah satu mediaAssetId di dalam playlist tidak ditemukan.',
        404,
      );
    }
  }

  const normalizedItems = [...items]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item, idx) => ({
      mediaAssetId: item.mediaAssetId,
      sortOrder: idx,
      durationSeconds: item.durationSeconds,
      transition: item.transition,
    }));

  const updated = await prisma.$transaction(async (tx) => {
    await tx.playlistItem.deleteMany({ where: { playlistId: id } });
    return tx.playlist.update({
      where: { id },
      data: {
        name,
        description: description ?? null,
        isActive,
        version: { increment: 1 },
        items: {
          create: normalizedItems,
        },
      },
      include: playlistInclude,
    });
  });

  await notifyManifestUpdated();
  await recordActivityLog({
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'PLAYLIST_UPDATE',
    message: `${auth.user.role} (${auth.user.email}) memperbarui playlist "${updated.name}" (${updated.items.length} media).`,
  });

  return apiOk({ playlist: mapPlaylist(updated) });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID playlist tidak valid.', 400);
  }

  const existing = await prisma.playlist.findUnique({ where: { id } });
  if (!existing) {
    return apiError('PLAYLIST_NOT_FOUND', 'Playlist tidak ditemukan.', 404);
  }

  await prisma.playlist.delete({ where: { id } });
  await notifyManifestUpdated();
  await recordActivityLog({
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'PLAYLIST_DELETE',
    message: `${auth.user.role} (${auth.user.email}) menghapus playlist "${existing.name}".`,
  });

  return apiOk({ deletedId: id });
}
