import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { apiOk } from '@/server/http';
import { notifyManifestUpdated } from '@/server/manifest';
import { prisma } from '@/server/prisma';
import { parseJsonBody, reorderSchedulesSchema } from '@/server/validators';

export async function PATCH(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, reorderSchedulesSchema);
  if (!parsed.ok) return parsed.response;

  const uniqueIds = Array.from(new Set(parsed.data.orderedIds));
  await prisma.$transaction(
    uniqueIds.map((id, idx) =>
      prisma.greenSpeedNotice.updateMany({
        where: { id },
        data: { queueOrder: idx + 1 },
      }),
    ),
  );

  await notifyManifestUpdated(null);
  await recordActivityLog({
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'GREEN_SPEED_REORDER',
    message: `${auth.user.role} (${auth.user.email}) mengubah urutan antrian ${uniqueIds.length} info Green Speed.`,
  });
  return apiOk({ updatedCount: uniqueIds.length });
}
