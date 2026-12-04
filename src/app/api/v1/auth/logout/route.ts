import { clearSessionCookie } from '@/server/auth';
import { apiOk } from '@/server/http';

export async function POST() {
  const response = apiOk({ loggedOut: true });
  clearSessionCookie(response);
  return response;
}
