import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { notifyManifestUpdated } from '@/server/manifest';
import { prisma } from '@/server/prisma';
import { parseJsonBody, updateTickerSchema } from '@/server/validators';

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, updateTickerSchema);
  if (!parsed.ok) return parsed.response;

  const { deviceId, tickerText, tickerEnabled, showClock } = parsed.data;
  const cleanText = tickerText && tickerText.trim() ? tickerText.trim() : null;

  if (deviceId) {
    const existing = await prisma.device.findUnique({ where: { id: deviceId }, select: { id: true } });
    if (!existing) {
      return apiError('DEVICE_NOT_FOUND', 'Perangkat TV tidak ditemukan.', 404);
    }
    await prisma.device.update({
      where: { id: deviceId },
      data: { tickerText: cleanText, tickerEnabled, showClock },
    });
    await notifyManifestUpdated(deviceId);
    await recordActivityLog({
      deviceId,
      source: 'CMS',
      actorEmail: auth.user.email,
      level: 'INFO',
      eventType: 'TICKER_UPDATE',
      message: `${auth.user.role} (${auth.user.email}) mengatur Info Bar TV (${tickerEnabled ? 'Running Text ON' : 'Running Text OFF'}, ${showClock ? 'Jam ON' : 'Jam OFF'}${cleanText ? `: "${cleanText}"` : ''}).`,
    });
    return apiOk({ updatedCount: 1, deviceId });
  }

  const res = await prisma.device.updateMany({
    data: { tickerText: cleanText, tickerEnabled, showClock },
  });
  await notifyManifestUpdated(null);
  await recordActivityLog({
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'TICKER_UPDATE',
    message: `${auth.user.role} (${auth.user.email}) mengirim pembaruan Running Text & Jam Live ke ${res.count} TV (${tickerEnabled ? 'Aktif' : 'Nonaktif'}${cleanText ? `: "${cleanText}"` : ''}).`,
  });
  return apiOk({ updatedCount: res.count, deviceId: null });
}
