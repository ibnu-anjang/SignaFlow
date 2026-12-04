import { requireDeviceAuth } from '@/server/auth-guard';
import { createKioskSSEStream, SSE_RESPONSE_HEADERS } from '@/server/sse';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const auth = await requireDeviceAuth(request);
  if (!auth.ok) return auth.response;

  const stream = createKioskSSEStream(auth.device.id, request.signal);
  return new Response(stream, {
    status: 200,
    headers: SSE_RESPONSE_HEADERS,
  });
}
