import { NextRequest } from 'next/server';
import type { LogLevel, Prisma } from '@prisma/client';
import { requireAdminSession } from '@/server/auth-guard';
import { apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const level = sp.get('level')?.trim().toUpperCase();
  const deviceId = sp.get('deviceId')?.trim();
  const q = sp.get('q')?.trim();
  const limit = Math.min(200, Math.max(10, Number(sp.get('limit') || 100)));

  const where: Prisma.DeviceLogWhereInput = {
    ...(level && ['INFO', 'WARN', 'ERROR'].includes(level) ? { level: level as LogLevel } : {}),
    ...(deviceId ? { deviceId } : {}),
    ...(q
      ? {
          OR: [
            { eventType: { contains: q, mode: 'insensitive' } },
            { message: { contains: q, mode: 'insensitive' } },
            { device: { name: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const logs = await prisma.deviceLog.findMany({
    where,
    take: limit,
    orderBy: { createdAt: 'desc' },
    include: {
      device: { select: { id: true, name: true, location: true, status: true } },
    },
  });

  return apiOk({
    items: logs.map((l) => ({
      id: l.id,
      deviceId: l.deviceId,
      deviceName: l.device.name,
      deviceLocation: l.device.location,
      level: l.level,
      eventType: l.eventType,
      message: l.message,
      metadata: l.metadata,
      createdAt: l.createdAt.toISOString(),
    })),
  });
}
