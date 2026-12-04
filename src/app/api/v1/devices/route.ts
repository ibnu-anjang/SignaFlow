import type { Prisma } from '@prisma/client';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiOk } from '@/server/http';
import { mapDeviceSummary } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { buildPaginationMeta, parseTableQuery } from '@/server/query-params';

const uuidSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const tq = parseTableQuery(sp, 'pairedAt', [
    'pairedAt',
    'name',
    'lastHeartbeatAt',
    'createdAt',
  ]);

  const where: Prisma.DeviceWhereInput = {
    status: { not: 'UNPAIRED' },
  };

  if (tq.q) {
    where.OR = [
      { name: { contains: tq.q, mode: 'insensitive' } },
      { location: { contains: tq.q, mode: 'insensitive' } },
      { deviceKey: { contains: tq.q, mode: 'insensitive' } },
    ];
  }

  const rawLayoutId = sp.get('layoutId');
  if (rawLayoutId && uuidSchema.safeParse(rawLayoutId).success) {
    where.layoutId = rawLayoutId;
  } else {
    const rawLayout = sp.get('layoutMode')?.trim().toUpperCase();
    if (rawLayout) {
      where.layout = { code: rawLayout };
    }
  }

  const devices = await prisma.device.findMany({
    where,
    orderBy: [{ [tq.sortBy]: tq.sortDir }, { createdAt: 'desc' }],
    include: {
      layout: { select: { id: true, code: true, name: true, canvasWidth: true, canvasHeight: true } },
      fallbackPlaylist: { select: { name: true } },
      currentPlaylist: { select: { name: true } },
      currentMedia: { select: { title: true } },
    },
  });

  let mapped = devices.map(mapDeviceSummary);

  const rawStatus = sp.get('status')?.toUpperCase();
  if (rawStatus === 'ONLINE' || rawStatus === 'STALE' || rawStatus === 'OFFLINE') {
    mapped = mapped.filter((d) => d.status === rawStatus);
  }

  const total = mapped.length;
  const paged = tq.isPaginated
    ? mapped.slice(tq.skip, tq.skip + tq.limit)
    : mapped;

  return apiOk({
    items: paged,
    meta: buildPaginationMeta(total, tq.page, tq.isPaginated ? tq.limit : Math.max(total, 1)),
  });
}
