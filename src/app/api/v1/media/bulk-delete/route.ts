import { requireAdminSession } from '@/server/auth-guard';
import { apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';
import { deleteStoredMedia } from '@/server/storage';
import { bulkIdsSchema, parseJsonBody } from '@/server/validators';

export async function POST(request: Request) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, bulkIdsSchema);
  if (!parsed.ok) return parsed.response;

  const assets = await prisma.mediaAsset.findMany({
    where: { id: { in: parsed.data.ids } },
    include: { playlistItems: { select: { id: true } } },
  });

  let deletedCount = 0;
  const skipped: string[] = [];

  for (const a of assets) {
    if (a.playlistItems.length > 0) {
      skipped.push(a.title);
      continue;
    }
    await prisma.mediaAsset.delete({ where: { id: a.id } });
    await deleteStoredMedia(a.fileName).catch(() => {});
    deletedCount++;
  }

  return apiOk({ deletedCount, skipped });
}
