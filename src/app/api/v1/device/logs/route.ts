import type { Prisma } from '@prisma/client';
import { humanizeClientLogMessage } from '@/server/activity-log';
import { requireDeviceAuth } from '@/server/auth-guard';
import { apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';
import { deviceLogsBatchSchema, parseJsonBody } from '@/server/validators';

export async function POST(request: Request) {
  const auth = await requireDeviceAuth(request);
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, deviceLogsBatchSchema);
  if (!parsed.ok) return parsed.response;

  const result = await prisma.deviceLog.createMany({
    data: parsed.data.logs.map((item) => ({
      deviceId: auth.device.id,
      source: 'TV',
      level: item.level,
      eventType: item.eventType,
      message: humanizeClientLogMessage(item.eventType, item.message),
      metadata: (item.metadata ?? {}) as Prisma.InputJsonValue,
    })),
  });

  return apiOk({ insertedCount: result.count }, 201);
}
