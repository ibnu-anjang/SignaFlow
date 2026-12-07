import { requireAdminSession } from '@/server/auth-guard';
import { apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';
import { sendKioskEvent } from '@/server/sse';
import { bulkIdsSchema, parseJsonBody } from '@/server/validators';

export async function POST(request: Request) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, bulkIdsSchema);
  if (!parsed.ok) return parsed.response;

  for (const id of parsed.data.ids) {
    sendKioskEvent(id, {
      type: 'REMOTE_COMMAND',
      command: 'UNPAIR_DEVICE',
      issuedAtMs: Date.now(),
    });
  }

  const result = await prisma.device.deleteMany({
    where: { id: { in: parsed.data.ids } },
  });

  return apiOk({ deletedCount: result.count });
}
