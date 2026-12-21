import { recordActivityLog } from '@/server/activity-log';
import { verifyPassword } from '@/server/crypto';
import { setSessionCookie, signAdminSession } from '@/server/auth';
import { apiError, apiOk } from '@/server/http';
import { prisma } from '@/server/prisma';
import { loginSchema, parseJsonBody } from '@/server/validators';

export async function POST(request: Request) {
  const parsed = await parseJsonBody(request, loginSchema);
  if (!parsed.ok) return parsed.response;

  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
  });

  if (!user || !user.isActive) {
    await recordActivityLog({
      source: 'CMS',
      actorEmail: email.toLowerCase(),
      level: 'WARN',
      eventType: 'CMS_LOGIN_FAILED',
      message: `Percobaan login ditolak untuk email "${email.toLowerCase()}" (akun tidak ditemukan atau nonaktif).`,
    });
    return apiError('INVALID_CREDENTIALS', 'Email atau password salah.', 401);
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    await recordActivityLog({
      source: 'CMS',
      actorEmail: user.email,
      level: 'WARN',
      eventType: 'CMS_LOGIN_FAILED',
      message: `Percobaan login gagal untuk ${user.role} "${user.email}" karena password salah.`,
    });
    return apiError('INVALID_CREDENTIALS', 'Email atau password salah.', 401);
  }

  const authUser = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
  };

  await recordActivityLog({
    source: 'CMS',
    actorEmail: user.email,
    level: 'INFO',
    eventType: 'CMS_LOGIN',
    message: `${user.role} "${user.fullName}" (${user.email}) masuk ke dashboard CMS.`,
  });

  const token = await signAdminSession(authUser);
  const response = apiOk({ user: authUser });
  setSessionCookie(response, token);
  return response;
}
