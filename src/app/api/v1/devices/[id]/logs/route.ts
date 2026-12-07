import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { mapDeviceLog } from '@/server/mappers';
import { prisma } from '@/server/prisma';

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID perangkat tidak valid.', 400);
  }

  const device = await prisma.device.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!device) {
    return apiError('DEVICE_NOT_FOUND', 'Perangkat Kiosk tidak ditemukan.', 404);
  }

  const logs = await prisma.deviceLog.findMany({
    where: { deviceId: id },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  return apiOk({
    items: logs.map(mapDeviceLog),
  });
}
