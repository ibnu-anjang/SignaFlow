import { NextRequest } from 'next/server';
import { apiError, apiOk } from '@/server/http';
import { pendingDeviceTokens } from '@/server/pairing-store';
import { prisma } from '@/server/prisma';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const deviceKey = request.nextUrl.searchParams.get('deviceKey')?.trim();
  if (!deviceKey) {
    return apiError('MISSING_DEVICE_KEY', 'Query parameter deviceKey wajib diisi.', 400);
  }

  const device = await prisma.device.findUnique({
    where: { deviceKey },
  });

  if (!device) {
    return apiError('DEVICE_NOT_FOUND', 'Perangkat belum terdaftar untuk pairing.', 404);
  }

  if (device.status !== 'UNPAIRED' && device.tokenHash) {
    const pending = pendingDeviceTokens.get(device.id);
    let deviceToken: string | undefined;

    if (pending && pending.expiresAtMs >= Date.now()) {
      deviceToken = pending.rawToken;
      pendingDeviceTokens.delete(device.id);
    }

    return apiOk({
      paired: true,
      pairingCode: null,
      ...(deviceToken ? { deviceToken } : {}),
      device: {
        id: device.id,
        name: device.name,
        location: device.location,
      },
    });
  }

  return apiOk({
    paired: false,
    pairingCode: device.pairingCode,
  });
}
