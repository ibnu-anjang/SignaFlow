import { recordActivityLog } from '@/server/activity-log';
import { requireDeviceAuth } from '@/server/auth-guard';
import { createKioskSSEStream, SSE_RESPONSE_HEADERS } from '@/server/sse';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const auth = await requireDeviceAuth(request);
  if (!auth.ok) return auth.response;

  await recordActivityLog({
    deviceId: auth.device.id,
    source: 'TV',
    level: 'INFO',
    eventType: 'TV_SSE_CONNECTED',
    message: `TV "${auth.device.name}" tersambung ke jalur update real-time (SSE) server.`,
  });

  const stream = createKioskSSEStream(auth.device.id, request.signal);
  return new Response(stream, {
    status: 200,
    headers: SSE_RESPONSE_HEADERS,
  });
}
