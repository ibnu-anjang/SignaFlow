import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { generateDeviceToken } from '@/server/crypto';
import { apiError, apiOk } from '@/server/http';
import { ensureSystemLayouts, resolveLayoutByIdOrCode } from '@/server/layout-presets';
import { mapDeviceSummary } from '@/server/mappers';
import { pendingDeviceTokens } from '@/server/pairing-store';
import { prisma } from '@/server/prisma';
import { claimPairingCodeSchema, parseJsonBody } from '@/server/validators';

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  if ((await prisma.screenLayout.count()) === 0) {
    await ensureSystemLayouts();
  }

  const parsed = await parseJsonBody(request, claimPairingCodeSchema);
  if (!parsed.ok) return parsed.response;

  const { pairingCode, name, location, layoutId, layoutMode, fallbackPlaylistId } = parsed.data;

  const device = await prisma.device.findUnique({
    where: { pairingCode },
  });

  if (!device) {
    await recordActivityLog({
      source: 'CMS',
      actorEmail: auth.user.email,
      level: 'WARN',
      eventType: 'DEVICE_PAIR_FAILED',
      message: `${auth.user.role} (${auth.user.email}) mencoba memasangkan kode "${pairingCode}", tetapi kode tidak ditemukan.`,
    });
    return apiError('PAIRING_CODE_NOT_FOUND', 'Kode pairing 6 digit tidak ditemukan.', 404);
  }

  if (!device.pairingExpiresAt || device.pairingExpiresAt.getTime() < Date.now()) {
    await recordActivityLog({
      deviceId: device.id,
      source: 'CMS',
      actorEmail: auth.user.email,
      level: 'WARN',
      eventType: 'DEVICE_PAIR_FAILED',
      message: `Pairing TV dengan kode "${pairingCode}" gagal karena kode sudah kadaluarsa.`,
    });
    return apiError(
      'PAIRING_CODE_EXPIRED',
      'Kode pairing sudah kadaluarsa. Muat ulang layar Kiosk untuk kode baru.',
      410,
    );
  }

  const resolvedLayout = await resolveLayoutByIdOrCode({ layoutId, layoutMode });
  if (!resolvedLayout) {
    return apiError('LAYOUT_NOT_FOUND', 'Layout layar yang dipilih tidak ditemukan.', 404);
  }

  if (fallbackPlaylistId) {
    const exists = await prisma.playlist.findUnique({
      where: { id: fallbackPlaylistId },
      select: { id: true },
    });
    if (!exists) {
      return apiError('PLAYLIST_NOT_FOUND', 'Fallback playlist tidak ditemukan.', 404);
    }
  }

  const { rawToken, tokenHash } = generateDeviceToken();

  const updated = await prisma.device.update({
    where: { id: device.id },
    data: {
      name,
      location: location ?? null,
      layoutId: resolvedLayout.id,
      fallbackPlaylistId: fallbackPlaylistId ?? null,
      pairingCode: null,
      pairingExpiresAt: null,
      tokenHash,
      status: 'ONLINE',
      pairedAt: new Date(),
      lastHeartbeatAt: new Date(),
    },
    include: {
      layout: { select: { id: true, code: true, name: true, canvasWidth: true, canvasHeight: true } },
      fallbackPlaylist: { select: { name: true } },
      currentPlaylist: { select: { name: true } },
      currentMedia: { select: { title: true } },
    },
  });

  pendingDeviceTokens.set(updated.id, {
    rawToken,
    expiresAtMs: Date.now() + 2 * 60_000,
  });

  await recordActivityLog({
    deviceId: updated.id,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'DEVICE_PAIRED',
    message: `${auth.user.role} (${auth.user.email}) berhasil memasangkan TV baru "${updated.name}" dengan layout "${resolvedLayout.name}".`,
  });

  return apiOk({
    device: mapDeviceSummary(updated),
  });
}
