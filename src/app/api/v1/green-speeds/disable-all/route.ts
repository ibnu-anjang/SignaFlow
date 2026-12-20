import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { apiOk } from '@/server/http';
import { notifyManifestUpdated } from '@/server/manifest';
import { prisma } from '@/server/prisma';

const disableAllSchema = z
  .object({
    deviceId: z.string().uuid().nullable().optional(),
  })
  .optional();

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  let deviceId: string | null = null;
  try {
    const raw = await request.json();
    const parsed = disableAllSchema.safeParse(raw);
    if (parsed.success && parsed.data?.deviceId) {
      deviceId = parsed.data.deviceId;
    }
  } catch {
    // Empty body is valid -> disable across all TVs
  }

  const result = await prisma.greenSpeedNotice.updateMany({
    where: {
      isActive: true,
      ...(deviceId ? { OR: [{ deviceId }, { deviceId: null }] } : {}),
    },
    data: { isActive: false },
  });

  await notifyManifestUpdated(deviceId);
  await recordActivityLog({
    deviceId,
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'WARN',
    eventType: 'GREEN_SPEED_DISABLE_ALL',
    message: `${auth.user.role} (${auth.user.email}) menonaktifkan ${result.count} banner Green Speed di layar TV.`,
  });

  return apiOk({
    disabledCount: result.count,
    deviceId,
  });
}
