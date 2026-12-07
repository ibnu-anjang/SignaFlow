import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';
import { parseJsonBody } from '@/server/validators';

// ADMIN only: hapus log terpilih ({ ids }) atau semua log yang lebih lama dari N hari ({ olderThanDays }).
const schema = z
  .object({
    ids: z.array(z.string().uuid()).optional(),
    olderThanDays: z.number().int().min(0).max(3650).optional(),
  })
  .refine((d) => (d.ids && d.ids.length > 0) || d.olderThanDays !== undefined, {
    message: 'Pilih log yang akan dihapus atau tentukan umur log.',
  });

export async function POST(request: Request) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return parsed.response;

  const { ids, olderThanDays } = parsed.data;
  const result = await prisma.deviceLog.deleteMany({
    where:
      ids && ids.length > 0
        ? { id: { in: ids } }
        : { createdAt: { lt: new Date(Date.now() - (olderThanDays ?? 0) * 86_400_000) } },
  });

  return apiOk({ deletedCount: result.count });
}
