import type { Prisma } from '@prisma/client';
import { NextRequest } from 'next/server';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { mapPlaylist } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { buildPaginationMeta, parseTableQuery } from '@/server/query-params';
import { parseJsonBody, upsertPlaylistSchema } from '@/server/validators';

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

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const tq = parseTableQuery(sp, 'updatedAt', ['updatedAt', 'name', 'version', 'createdAt']);

  const where: Prisma.PlaylistWhereInput = {};
  if (tq.q) {
    where.OR = [
      { name: { contains: tq.q, mode: 'insensitive' } },
      { description: { contains: tq.q, mode: 'insensitive' } },
    ];
  }

  const rawActive = sp.get('isActive');
  if (rawActive === 'true') where.isActive = true;
  if (rawActive === 'false') where.isActive = false;

  const [total, playlists] = await Promise.all([
    prisma.playlist.count({ where }),
    prisma.playlist.findMany({
      where,
      orderBy: { [tq.sortBy]: tq.sortDir },
      include: playlistInclude,
      ...(tq.isPaginated ? { skip: tq.skip, take: tq.limit } : {}),
    }),
  ]);

  return apiOk({
    items: playlists.map(mapPlaylist),
    meta: buildPaginationMeta(total, tq.page, tq.isPaginated ? tq.limit : Math.max(total, 1)),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, upsertPlaylistSchema);
  if (!parsed.ok) return parsed.response;

  const { name, description, isActive, items } = parsed.data;

  // Verify all mediaAssetIds exist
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

  // Normalize sortOrder to sequential 0..N-1 to honor uq_playlist_item_order
  const normalizedItems = [...items]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item, idx) => ({
      mediaAssetId: item.mediaAssetId,
      sortOrder: idx,
      durationSeconds: item.durationSeconds,
      transition: item.transition,
    }));

  const created = await prisma.playlist.create({
    data: {
      name,
      description: description ?? null,
      isActive,
      createdById: auth.user.id,
      items: {
        create: normalizedItems,
      },
    },
    include: playlistInclude,
  });

  return apiOk({ playlist: mapPlaylist(created) }, 201);
}
