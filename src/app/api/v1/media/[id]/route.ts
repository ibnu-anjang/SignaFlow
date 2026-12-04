import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';
import { deleteStoredMedia } from '@/server/storage';

const uuidSchema = z.string().uuid();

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
    return apiError(
      'MEDIA_IN_USE',
      `File media tidak bisa dihapus karena masih dipakai di playlist: ${playlistNames.join(', ')}.`,
      409,
      { playlists: playlistNames },
    );
  }

  await prisma.mediaAsset.delete({ where: { id } });
  await deleteStoredMedia(asset.fileName);

  return apiOk({ deletedId: id });
}
