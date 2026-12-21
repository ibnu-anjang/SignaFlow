import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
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

  if ((command === 'UNPAIR_DEVICE' || command === 'CLEAR_CACHE') && auth.user.role !== 'ADMIN') {
    return apiError(
      'FORBIDDEN',
      `Akses ditolak. Perintah ${command} hanya untuk ADMIN (role kamu: ${auth.user.role}).`,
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
    // Kirim live via SSE dulu; hanya simpan sebagai pendingCommand jika TV sedang tidak tersambung
    // (mencegah perintah dieksekusi 2x: sekali via SSE, sekali lagi via heartbeat).
    const delivered = sendKioskEvent(id, {
      type: 'REMOTE_COMMAND',
      command,
      issuedAtMs: Date.now(),
    });

    await prisma.device.update({
      where: { id },
      data: { pendingCommand: delivered > 0 ? null : command },
    });
  }

  const commandHumanMap: Record<string, string> = {
    SYNC_MANIFEST: 'Sinkronisasi Paksa Konten',
    RELOAD_PLAYER: 'Muat Ulang Layar Player',
    CLEAR_CACHE: 'Bersihkan Cache Offline',
    UNPAIR_DEVICE: 'Putus Pairing TV',
  };

  await recordActivityLog({
    deviceId: id,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: command === 'UNPAIR_DEVICE' ? 'WARN' : 'INFO',
    eventType: 'REMOTE_COMMAND',
    message: `${auth.user.role} (${auth.user.email}) mengirim perintah "${commandHumanMap[command] || command}" ke TV "${device.name}".`,
  });

  return apiOk({
    deviceId: id,
    command,
    dispatched: true,
  });
}
