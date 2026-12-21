import { recordActivityLog } from '@/server/activity-log';
import { generatePairingCode } from '@/server/crypto';
import { apiOk } from '@/server/http';
import { ensureSystemLayouts, resolveLayoutByIdOrCode } from '@/server/layout-presets';
import { prisma } from '@/server/prisma';
import { pairingRequestSchema, parseJsonBody } from '@/server/validators';

const PAIRING_TTL_MS = 10 * 60_000;
const POLL_INTERVAL_MS = 2_500;

async function allocateUniquePairingCode(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generatePairingCode();
    const existing = await prisma.device.findUnique({
      where: { pairingCode: code },
      select: { id: true },
    });
    if (!existing) return code;
  }
  throw new Error('Gagal menghasilkan kode pairing unik.');
}

export async function POST(request: Request) {
  const parsed = await parseJsonBody(request, pairingRequestSchema);
  if (!parsed.ok) return parsed.response;

  if ((await prisma.screenLayout.count()) === 0) {
    await ensureSystemLayouts();
  }
  const defaultLayout = await resolveLayoutByIdOrCode({ layoutMode: 'FULLSCREEN' });

  const { deviceKey } = parsed.data;
  const pairingCode = await allocateUniquePairingCode();
  const pairingExpiresAt = new Date(Date.now() + PAIRING_TTL_MS);

  const device = await prisma.device.upsert({
    where: { deviceKey },
    update: {
      pairingCode,
      pairingExpiresAt,
      status: 'UNPAIRED',
      tokenHash: null,
      pendingCommand: null,
    },
    create: {
      deviceKey,
      name: 'Unpaired Kiosk',
      pairingCode,
      pairingExpiresAt,
      status: 'UNPAIRED',
      layoutId: defaultLayout?.id ?? null,
    },
  });

  await recordActivityLog({
    deviceId: device.id,
    source: 'TV',
    level: 'INFO',
    eventType: 'DEVICE_PAIR_REQUEST',
    message: `Layar TV Kiosk baru meminta kode pairing 6 digit (${pairingCode}) ke server.`,
  });

  return apiOk({
    deviceId: device.id,
    pairingCode,
    expiresAtIso: pairingExpiresAt.toISOString(),
    pollIntervalMs: POLL_INTERVAL_MS,
  });
}
