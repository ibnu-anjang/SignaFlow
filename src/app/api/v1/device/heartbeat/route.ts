import type { RemoteCommandType } from '@/types/contracts';
import { recordActivityLog } from '@/server/activity-log';
import { requireDeviceAuth } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { buildDeviceManifest } from '@/server/manifest';
import { prisma } from '@/server/prisma';
import { heartbeatSchema, parseJsonBody } from '@/server/validators';

export async function POST(request: Request) {
  const auth = await requireDeviceAuth(request);
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, heartbeatSchema);
  if (!parsed.ok) return parsed.response;

  const body = parsed.data;
  const device = auth.device;
  const pendingCommand = (device.pendingCommand as RemoteCommandType | null) ?? null;

  // Validate foreign keys softly so deleted playlist/media doesn't crash heartbeat
  const [validPlaylist, validMedia] = await Promise.all([
    body.currentPlaylistId
      ? prisma.playlist.findUnique({ where: { id: body.currentPlaylistId }, select: { id: true } })
      : null,
    body.currentMediaId
      ? prisma.mediaAsset.findUnique({ where: { id: body.currentMediaId }, select: { id: true } })
      : null,
  ]);

  await prisma.device.update({
    where: { id: device.id },
    data: {
      status: 'ONLINE',
      lastHeartbeatAt: new Date(),
      currentManifestHash: body.currentManifestHash,
      currentPlaylistId: validPlaylist ? validPlaylist.id : null,
      currentMediaId: validMedia ? validMedia.id : null,
      syncProgress: body.syncProgress,
      freeStorageMb: body.freeStorageMb !== null ? Math.round(body.freeStorageMb) : null,
      ...(pendingCommand ? { pendingCommand: null } : {}),
    },
  });

  if (device.status !== 'ONLINE') {
    await recordActivityLog({
      deviceId: device.id,
      source: 'TV',
      level: 'INFO',
      eventType: 'TV_ONLINE',
      message: `TV "${device.name}" kembali ONLINE dan aktif melapor ke server (status sebelumnya: ${device.status}).`,
    });
  }

  if (pendingCommand) {
    await recordActivityLog({
      deviceId: device.id,
      source: 'TV',
      level: 'INFO',
      eventType: 'TV_COMMAND_EXECUTED',
      message: `TV "${device.name}" mengambil dan menjalankan perintah tertunda "${pendingCommand}" dari server.`,
    });
  }

  const manifest = await buildDeviceManifest(device.id);
  if (!manifest) {
    return apiError('DEVICE_NOT_FOUND', 'Perangkat tidak ditemukan.', 404);
  }

  return apiOk({
    serverTimestampMs: Date.now(),
    latestManifestHash: manifest.manifestHash,
    syncRequired: body.currentManifestHash !== manifest.manifestHash,
    pendingCommand,
  });
}
