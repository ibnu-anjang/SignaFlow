import { requireDeviceAuth } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { buildDeviceManifest } from '@/server/manifest';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireDeviceAuth(request);
  if (!auth.ok) return auth.response;

  const manifest = await buildDeviceManifest(auth.device.id);
  if (!manifest) {
    return apiError('DEVICE_NOT_FOUND', 'Perangkat tidak ditemukan.', 404);
  }

  return apiOk(manifest);
}
