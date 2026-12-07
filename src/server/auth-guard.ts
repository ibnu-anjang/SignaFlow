import { cookies } from 'next/headers';
import type { Device } from '@prisma/client';
import type { AuthUserDTO, UserRole } from '@/types/contracts';
import {
  getBearerToken,
  SESSION_COOKIE_NAME,
  verifyAdminSession,
} from '@/server/auth';
import { sha256Hex } from '@/server/crypto';
import { apiError } from '@/server/http';
import { prisma } from '@/server/prisma';

export async function requireAdminSession(allowedRoles?: UserRole[]): Promise<
  | { ok: true; user: AuthUserDTO }
  | { ok: false; response: ReturnType<typeof apiError> }
> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    return {
      ok: false,
      response: apiError('UNAUTHORIZED', 'Sesi admin/operator belum login atau sudah habis.', 401),
    };
  }

  const tokenUser = await verifyAdminSession(token);
  if (!tokenUser) {
    return {
      ok: false,
      response: apiError('UNAUTHORIZED', 'Token sesi tidak valid.', 401),
    };
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: tokenUser.id },
    select: { id: true, email: true, fullName: true, role: true, isActive: true },
  });

  if (!dbUser || !dbUser.isActive) {
    return {
      ok: false,
      response: apiError('ACCOUNT_DISABLED', 'Akun tidak aktif atau sudah dihapus. Silakan login ulang.', 401),
    };
  }

  const user: AuthUserDTO = {
    id: dbUser.id,
    email: dbUser.email,
    fullName: dbUser.fullName,
    role: dbUser.role,
  };

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      ok: false,
      response: apiError(
        'FORBIDDEN',
        `Akses ditolak. Aksi ini hanya untuk role ${allowedRoles.join(' / ')} (role kamu: ${user.role}).`,
        403,
      ),
    };
  }

  return { ok: true, user };
}

export async function requireDeviceAuth(request: Request): Promise<
  | { ok: true; device: Device }
  | { ok: false; response: ReturnType<typeof apiError> }
> {
  const rawToken = getBearerToken(request);
  if (!rawToken) {
    return {
      ok: false,
      response: apiError('DEVICE_UNAUTHORIZED', 'Bearer deviceToken wajib disertakan.', 401),
    };
  }

  const tokenHash = sha256Hex(rawToken);
  const device = await prisma.device.findUnique({
    where: { tokenHash },
  });

  if (!device || device.status === 'UNPAIRED') {
    return {
      ok: false,
      response: apiError('DEVICE_UNAUTHORIZED', 'Device token tidak dikenal atau sudah di-unpair.', 401),
    };
  }

  return { ok: true, device };
}
