import { requireAdminSession } from '@/server/auth-guard';
import { apiOk } from '@/server/http';
import { notifyManifestUpdated } from '@/server/manifest';
import { prisma } from '@/server/prisma';
import { bulkIdsSchema, parseJsonBody } from '@/server/validators';

export async function POST(request: Request) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, bulkIdsSchema);
  if (!parsed.ok) return parsed.response;

  const result = await prisma.playlist.deleteMany({
    where: { id: { in: parsed.data.ids } },
  });

  await notifyManifestUpdated();
  return apiOk({ deletedCount: result.count });
}
