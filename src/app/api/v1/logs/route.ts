import { NextRequest } from 'next/server';
import type { LogLevel, Prisma } from '@prisma/client';
import { requireAdminSession } from '@/server/auth-guard';
import { getHumanEventLabel } from '@/server/activity-log';
import { apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const level = sp.get('level')?.trim().toUpperCase();
  const source = sp.get('source')?.trim().toUpperCase();
  const deviceId = sp.get('deviceId')?.trim();
  const q = sp.get('q')?.trim();
  const limit = Math.min(200, Math.max(10, Number(sp.get('limit') || 100)));

  const baseFilter: Prisma.DeviceLogWhereInput = {
    ...(source && ['CMS', 'TV', 'SERVER'].includes(source) ? { source } : {}),
    ...(deviceId === 'NONE' ? { deviceId: null } : deviceId ? { deviceId } : {}),
    ...(q
      ? {
          OR: [
            { eventType: { contains: q, mode: 'insensitive' } },
            { message: { contains: q, mode: 'insensitive' } },
            { actorEmail: { contains: q, mode: 'insensitive' } },
            { device: { name: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const where: Prisma.DeviceLogWhereInput = {
    ...baseFilter,
    ...(level && ['INFO', 'WARN', 'ERROR'].includes(level) ? { level: level as LogLevel } : {}),
  };

  const [logs, infoCount, warnCount, errorCount] = await Promise.all([
    prisma.deviceLog.findMany({
      where,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        device: { select: { id: true, name: true, location: true, status: true } },
      },
    }),
    prisma.deviceLog.count({ where: { ...baseFilter, level: 'INFO' } }),
    prisma.deviceLog.count({ where: { ...baseFilter, level: 'WARN' } }),
    prisma.deviceLog.count({ where: { ...baseFilter, level: 'ERROR' } }),
  ]);

  return apiOk({
    counts: {
      total: infoCount + warnCount + errorCount,
      info: infoCount,
      warn: warnCount,
      error: errorCount,
    },
    items: logs.map((l) => ({
      id: l.id,
      deviceId: l.deviceId,
      deviceName: l.device?.name ?? (l.source === 'SERVER' ? 'Server Sinkronisasi' : 'CMS Operasional'),
      deviceLocation: l.device?.location ?? l.actorEmail ?? null,
      source: l.source,
      actorEmail: l.actorEmail,
      level: l.level,
      eventType: l.eventType,
      eventLabel: getHumanEventLabel(l.eventType),
      message: l.message,
      metadata: l.metadata,
      createdAt: l.createdAt.toISOString(),
    })),
  });
}
