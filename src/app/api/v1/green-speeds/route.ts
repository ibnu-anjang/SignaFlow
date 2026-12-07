import type { Prisma } from '@prisma/client';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapGreenSpeedNotice } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { buildPaginationMeta, parseTableQuery } from '@/server/query-params';
import { parseJsonBody, upsertGreenSpeedSchema } from '@/server/validators';

const greenSpeedInclude = {
  device: { select: { name: true } },
};

const uuidSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const tq = parseTableQuery(sp, 'priority', [
    'priority',
    'measuredAt',
    'updatedAt',
    'title',
  ]);

  const where: Prisma.GreenSpeedNoticeWhereInput = {};
  if (tq.q) {
    where.OR = [
      { title: { contains: tq.q, mode: 'insensitive' } },
      { speedText: { contains: tq.q, mode: 'insensitive' } },
      { notes: { contains: tq.q, mode: 'insensitive' } },
    ];
  }

  const rawDeviceId = sp.get('deviceId');
  if (rawDeviceId === 'broadcast') {
    where.deviceId = null;
  } else if (rawDeviceId && uuidSchema.safeParse(rawDeviceId).success) {
    where.deviceId = rawDeviceId;
  }

  const rawActive = sp.get('isActive');
  if (rawActive === 'true') where.isActive = true;
  if (rawActive === 'false') where.isActive = false;

  const [total, items] = await Promise.all([
    prisma.greenSpeedNotice.count({ where }),
    prisma.greenSpeedNotice.findMany({
      where,
      orderBy: [{ [tq.sortBy]: tq.sortDir }, { measuredAt: 'desc' }],
      include: greenSpeedInclude,
      ...(tq.isPaginated ? { skip: tq.skip, take: tq.limit } : {}),
    }),
  ]);

  return apiOk({
    items: items.map(mapGreenSpeedNotice),
    meta: buildPaginationMeta(total, tq.page, tq.isPaginated ? tq.limit : Math.max(total, 1)),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, upsertGreenSpeedSchema);
  if (!parsed.ok) return parsed.response;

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

  if (data.replaceActive) {
    await prisma.greenSpeedNotice.updateMany({
      where: {
        isActive: true,
        ...(data.deviceId ? { OR: [{ deviceId: data.deviceId }, { deviceId: null }] } : {}),
      },
      data: { isActive: false },
    });
  }

  const created = await prisma.greenSpeedNotice.create({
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
      priority: data.priority,
      isActive: data.isActive,
      createdById: auth.user.id,
    },
    include: greenSpeedInclude,
  });

  await notifyManifestUpdated(data.replaceActive ? null : created.deviceId);

  return apiOk({ greenSpeed: mapGreenSpeedNotice(created) }, 201);
}
