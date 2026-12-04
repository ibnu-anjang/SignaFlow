import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';
import { sendKioskEvent } from '@/server/sse';
import { dispatchCommandSchema, parseJsonBody } from '@/server/validators';

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID perangkat tidak valid.', 400);
  }

  const parsed = await parseJsonBody(request, dispatchCommandSchema);
  if (!parsed.ok) return parsed.response;

  const device = await prisma.device.findUnique({ where: { id } });
  if (!device) {
    return apiError('DEVICE_NOT_FOUND', 'Perangkat Kiosk tidak ditemukan.', 404);
  }

  const { command } = parsed.data;

  if (command === 'UNPAIR_DEVICE' && auth.user.role !== 'ADMIN') {
    return apiError(
      'FORBIDDEN',
      `Akses ditolak. Perintah UNPAIR_DEVICE hanya untuk ADMIN (role kamu: ${auth.user.role}).`,
      403,
    );
  }

  if (command === 'UNPAIR_DEVICE') {
    sendKioskEvent(id, {
      type: 'REMOTE_COMMAND',
      command,
      issuedAtMs: Date.now(),
    });

    await prisma.device.update({
      where: { id },
      data: {
        status: 'UNPAIRED',
        tokenHash: null,
        pendingCommand: null,
        pairingCode: null,
        pairingExpiresAt: null,
      },
    });
  } else {
    await prisma.device.update({
      where: { id },
      data: { pendingCommand: command },
    });

    sendKioskEvent(id, {
      type: 'REMOTE_COMMAND',
      command,
      issuedAtMs: Date.now(),
    });
  }

  await prisma.deviceLog.create({
    data: {
      deviceId: id,
      level: 'INFO',
      eventType: 'REMOTE_COMMAND',
      message: `Admin ${auth.user.email} mengirim perintah ${command}.`,
    },
  });

  return apiOk({
    deviceId: id,
    command,
    dispatched: true,
  });
}
