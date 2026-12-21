import type { Prisma } from '@prisma/client';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { getVenueTimezone } from '@/server/env';
import { apiError, apiOk } from '@/server/http';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapGreenSpeedNotice } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { buildPaginationMeta, parseTableQuery } from '@/server/query-params';
import { parseJsonBody, upsertGreenSpeedSchema } from '@/server/validators';

function getTodayVenueYmd(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: getVenueTimezone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDaysUtc(date: Date, deltaDays: number): Date {
  return new Date(date.getTime() + deltaDays * 86_400_000);
}

const greenSpeedInclude = {
  device: { select: { name: true } },
};

const uuidSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const hasCustomSort = sp.has('sortBy');
  const tq = parseTableQuery(sp, 'queueOrder', [
    'queueOrder',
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

  // Filter scope tanggal: today (berlaku hari ini) | upcoming (besok / jadwal mendatang)
  const scope = sp.get('scope')?.toLowerCase();
  if (scope === 'today' || scope === 'upcoming') {
    const todayDate = new Date(`${getTodayVenueYmd()}T00:00:00.000Z`);
    if (scope === 'today') {
      where.startDate = { lte: todayDate };
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        { OR: [{ endDate: null }, { endDate: { gte: todayDate } }] },
      ];
    } else {
      where.startDate = { gt: todayDate };
    }
  }

  const [total, items] = await Promise.all([
    prisma.greenSpeedNotice.count({ where }),
    prisma.greenSpeedNotice.findMany({
      where,
      orderBy: hasCustomSort
        ? [{ [tq.sortBy]: tq.sortDir }, { measuredAt: 'desc' }]
        : [{ queueOrder: 'asc' }, { priority: 'desc' }, { updatedAt: 'desc' }],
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

  const newStartDate = new Date(`${data.startDate}T00:00:00.000Z`);
  const newEndDate = data.endDate ? new Date(`${data.endDate}T00:00:00.000Z`) : null;
  const todayYmd = getTodayVenueYmd();
  const todayDate = new Date(`${todayYmd}T00:00:00.000Z`);

  if (data.replaceActive) {
    const deviceScope: Prisma.GreenSpeedNoticeWhereInput = data.deviceId
      ? { OR: [{ deviceId: data.deviceId }, { deviceId: null }] }
      : {};

    if (data.startDate > todayYmd) {
      // Penjadwalan H+1 / Besok: JANGAN matikan Green Speed hari ini!
      // Potong endDate notice aktif lama menjadi H-1 agar hari ini tetap tayang & besok otomatis berganti.
      const dayBeforeNewStart = addDaysUtc(newStartDate, -1);
      await prisma.greenSpeedNotice.updateMany({
        where: {
          isActive: true,
          ...deviceScope,
          startDate: { lt: newStartDate },
          OR: [{ endDate: null }, { endDate: { gte: newStartDate } }],
        },
        data: { endDate: dayBeforeNewStart },
      });

      // Nonaktifkan duplikat notice lain yang memang dimulai pada/setelah tanggal besok tsb
      await prisma.greenSpeedNotice.updateMany({
        where: {
          isActive: true,
          ...deviceScope,
          startDate: newEndDate ? { gte: newStartDate, lte: newEndDate } : { gte: newStartDate },
        },
        data: { isActive: false },
      });
    } else {
      // Push untuk hari ini: nonaktifkan hanya notice hari ini/lama, pertahankan jadwal besok (startDate > today)
      await prisma.greenSpeedNotice.updateMany({
        where: {
          isActive: true,
          ...deviceScope,
          startDate: { lte: todayDate },
        },
        data: { isActive: false },
      });
    }
  }

  let nextQueueOrder = data.queueOrder;
  if (nextQueueOrder === undefined) {
    const maxOrder = await prisma.greenSpeedNotice.aggregate({ _max: { queueOrder: true } });
    nextQueueOrder = (maxOrder._max.queueOrder ?? 0) + 1;
  }

  const created = await prisma.greenSpeedNotice.create({
    data: {
      title: data.title,
      speedText: data.speedText,
      notes: data.notes ?? null,
      measuredAt: new Date(data.measuredAt),
      deviceId: data.deviceId,
      startDate: newStartDate,
      endDate: newEndDate,
      daysOfWeek: Array.from(new Set(data.daysOfWeek)).sort((a, b) => a - b),
      startTime: data.startTime,
      endTime: data.endTime,
      queueOrder: nextQueueOrder,
      priority: data.priority,
      isActive: data.isActive,
      createdById: auth.user.id,
    },
    include: greenSpeedInclude,
  });

  await notifyManifestUpdated(data.replaceActive ? null : created.deviceId);
  await recordActivityLog({
    deviceId: created.deviceId,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'GREEN_SPEED_CREATE',
    message: `${auth.user.role} (${auth.user.email}) mengisi Green Speed "${created.speedText}" (${created.title}, Antri #${created.queueOrder}) mulai ${data.startDate} ke ${created.device?.name ?? 'Semua TV'}.`,
  });

  return apiOk({ greenSpeed: mapGreenSpeedNotice(created) }, 201);
}
