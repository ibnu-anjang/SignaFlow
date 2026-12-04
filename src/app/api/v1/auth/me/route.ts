import { requireAdminSession } from '@/server/auth-guard';
import { apiOk } from '@/server/http';

export async function GET() {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;
  return apiOk({ user: auth.user });
}
