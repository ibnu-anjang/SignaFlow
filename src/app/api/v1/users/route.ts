import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';
import { parseJsonBody } from '@/server/validators';

export const dynamic = 'force-dynamic';

const createUserSchema = z.object({
  email: z.string().trim().email('Format email tidak valid.').max(255),
  fullName: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(120),
  password: z.string().min(8, 'Password minimal 8 karakter.').max(128),
  role: z.enum(['ADMIN', 'OPERATOR']).default('OPERATOR'),
});

export async function GET() {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const users = await prisma.user.findMany({
    orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return apiOk({
    items: users.map((u) => ({
      ...u,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, createUserSchema);
  if (!parsed.ok) return parsed.response;

  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    return apiError('EMAIL_EXISTS', `Email "${email}" sudah terdaftar.`, 409);
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const created = await prisma.user.create({
    data: {
      email,
      fullName: parsed.data.fullName,
      passwordHash,
      role: parsed.data.role,
      isActive: true,
    },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });

  return apiOk(
    {
      user: {
        ...created,
        createdAt: created.createdAt.toISOString(),
      },
    },
    201,
  );
}
