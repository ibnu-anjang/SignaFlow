import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';
import { parseJsonBody } from '@/server/validators';

const uuidSchema = z.string().uuid();

const updateUserSchema = z.object({
  role: z.enum(['ADMIN', 'OPERATOR']).optional(),
  isActive: z.boolean().optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID user tidak valid.', 400);
  }

  const parsed = await parseJsonBody(request, updateUserSchema);
  if (!parsed.ok) return parsed.response;

  if (id === auth.user.id && parsed.data.isActive === false) {
    return apiError('CANNOT_DISABLE_SELF', 'Kamu tidak bisa menonaktifkan akunmu sendiri.', 400);
  }

  const target = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!target) {
    return apiError('USER_NOT_FOUND', 'Pengguna tidak ditemukan.', 404);
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
      ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
      ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
    },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      updatedAt: true,
    },
  });

  return apiOk({
    user: {
      ...updated,
      updatedAt: updated.updatedAt.toISOString(),
    },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID user tidak valid.', 400);
  }

  if (id === auth.user.id) {
    return apiError('CANNOT_DELETE_SELF', 'Kamu tidak bisa menghapus akunmu sendiri.', 400);
  }

  const target = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!target) {
    return apiError('USER_NOT_FOUND', 'Pengguna tidak ditemukan.', 404);
  }

  await prisma.user.delete({ where: { id } });
  return apiOk({ deleted: true, id });
}
