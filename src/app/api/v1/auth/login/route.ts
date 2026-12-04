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
    return apiError('INVALID_CREDENTIALS', 'Email atau password salah.', 401);
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return apiError('INVALID_CREDENTIALS', 'Email atau password salah.', 401);
  }

  const authUser = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
  };

  const token = await signAdminSession(authUser);
  const response = apiOk({ user: authUser });
  setSessionCookie(response, token);
  return response;
}
