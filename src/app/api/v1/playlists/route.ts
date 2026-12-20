import type { Prisma } from '@prisma/client';
import { NextRequest } from 'next/server';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { getVenueTimezone } from '@/server/env';
import { apiError, apiOk } from '@/server/http';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapPlaylist, mapSchedule } from '@/server/mappers';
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

  const { name, description, isActive, items, publish } = parsed.data;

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

  // Validate optional 1-step publish target (TV + Zone) before creating
  if (publish) {
    const zone = await prisma.layoutZone.findUnique({ where: { id: publish.zoneId } });
    if (!zone) {
      return apiError('ZONE_NOT_FOUND', 'Zona layout tujuan tayang tidak ditemukan.', 404);
    }
    if (publish.deviceId) {
      const dev = await prisma.device.findUnique({
        where: { id: publish.deviceId },
        select: { id: true, name: true, layoutId: true },
      });
      if (!dev) {
        return apiError('DEVICE_NOT_FOUND', 'Perangkat TV tujuan tidak ditemukan.', 404);
      }
      if (dev.layoutId && zone.layoutId !== dev.layoutId) {
        const devLayout = await prisma.screenLayout.findUnique({
          where: { id: dev.layoutId },
          select: { name: true, code: true },
        });
        return apiError(
          'ZONE_LAYOUT_MISMATCH',
          `Zona ${zone.code} bukan milik layout TV "${dev.name}" (${devLayout?.name ?? devLayout?.code ?? '-'}).`,
          400,
        );
      }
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

  if (!publish) {
    await recordActivityLog({
      source: 'CMS',
      actorEmail: auth.user.email,
      level: 'INFO',
      eventType: 'PLAYLIST_CREATE',
      message: `${auth.user.role} (${auth.user.email}) membuat playlist "${created.name}" dengan ${created.items.length} media.`,
    });
    return apiOk({ playlist: mapPlaylist(created) }, 201);
  }

  const todayYmd = new Intl.DateTimeFormat('en-CA', {
    timeZone: getVenueTimezone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const maxOrder = await prisma.schedule.aggregate({
    where: { zoneId: publish.zoneId },
    _max: { queueOrder: true },
  });

  const createdSchedule = await prisma.schedule.create({
    data: {
      name: publish.scheduleName || name,
      playlistId: created.id,
      deviceId: publish.deviceId,
      zoneId: publish.zoneId,
      startDate: new Date(`${publish.startDate ?? todayYmd}T00:00:00.000Z`),
      endDate: publish.endDate ? new Date(`${publish.endDate}T00:00:00.000Z`) : null,
      daysOfWeek: Array.from(new Set(publish.daysOfWeek ?? [0, 1, 2, 3, 4, 5, 6])).sort((a, b) => a - b),
      startTime: publish.startTime ?? '00:00',
      endTime: publish.endTime ?? '23:59',
      queueOrder: publish.queueOrder ?? (maxOrder._max.queueOrder ?? 0) + 1,
      priority: 50,
      isActive: true,
      createdById: auth.user.id,
    },
    include: {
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
    },
  });

  await notifyManifestUpdated(createdSchedule.deviceId);
  await recordActivityLog({
    deviceId: createdSchedule.deviceId,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'PLAYLIST_CREATE',
    message: `${auth.user.role} (${auth.user.email}) membuat playlist "${created.name}" (${created.items.length} media) & langsung menayangkannya ke zona "${createdSchedule.zone.label}".`,
  });

  return apiOk(
    {
      playlist: mapPlaylist(created),
      schedule: mapSchedule(createdSchedule),
    },
    201,
  );
}
