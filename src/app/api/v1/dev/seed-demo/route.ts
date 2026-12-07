import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { requireAdminSession } from '@/server/auth-guard';
import { getMediaUploadDir, getPublicMediaBaseUrl } from '@/server/env';
import { apiOk } from '@/server/http';
import { ensureSystemLayouts, resolveZoneByIdOrCode } from '@/server/layout-presets';
import { notifyManifestUpdated } from '@/server/manifest';
import { prisma } from '@/server/prisma';

interface DemoPosterSpec {
  zoneCode: string;
  bgTop: string;
  bgBottom: string;
  headline: string;
  subline: string;
}

const DEMO_POSTERS: DemoPosterSpec[] = [
  { zoneCode: 'FULL', bgTop: '#064e3b', bgBottom: '#022c22', headline: 'MORNING GOLF PROMO', subline: '100 Balls + Coffee • 06:00 - 11:00 WIB' },
  { zoneCode: 'TOP', bgTop: '#1d4ed8', bgBottom: '#1e3a8a', headline: 'PRO GOLF ACADEMY', subline: 'Private Coaching • Bay 1-12' },
  { zoneCode: 'BOTTOM', bgTop: '#047857', bgBottom: '#064e3b', headline: 'WEEKEND CLUB CUP', subline: 'Tee Off 06:30 WIB • Daftar di Resepsionis' },
  { zoneCode: 'TOP_HALF', bgTop: '#0f766e', bgBottom: '#134e4a', headline: 'DRIVING RANGE 50%', subline: 'Promo Happy Hour Siang Hari' },
  { zoneCode: 'BOTTOM_HALF', bgTop: '#4338ca', bgBottom: '#312e81', headline: 'PRO SHOP CLEARANCE', subline: 'Diskon Stick & Glove hingga 30%' },
  { zoneCode: 'MIDDLE', bgTop: '#b45309', bgBottom: '#78350f', headline: 'CLUBHOUSE CAFE', subline: 'Menu Sarapan Golfer mulai 35K' },
  { zoneCode: 'BOTTOM_THIRD', bgTop: '#0369a1', bgBottom: '#0c4a6e', headline: 'VIP LOUNGE ACCESS', subline: 'Gratis Locker untuk Member Gold' },
  { zoneCode: 'MAIN_TOP', bgTop: '#065f46', bgBottom: '#022c22', headline: 'CHAMPIONSHIP COURSE', subline: '18 Hole Par 72 • Booking Tee Time' },
  { zoneCode: 'BOTTOM_LEFT', bgTop: '#6d28d9', bgBottom: '#4c1d95', headline: 'NIGHT GOLF', subline: 'Buka s/d 22:00' },
  { zoneCode: 'BOTTOM_RIGHT', bgTop: '#be123c', bgBottom: '#881337', headline: 'CADDIE PRO', subline: 'Reservasi App' },
];

function escapeXml(str: string): string {
  return str.replace(/[<>&'"]/g, (ch) => {
    switch (ch) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case "'": return '&apos;';
      case '"': return '&quot;';
      default: return ch;
    }
  });
}

async function renderSvgPoster(
  spec: DemoPosterSpec,
  width: number,
  height: number,
): Promise<Buffer> {
  const isNarrow = width < 800;
  const cy = Math.round(height * 0.45);
  const pad = isNarrow ? 32 : 64;
  const titleSize = isNarrow ? 38 : 64;
  const subSize = isNarrow ? 22 : 32;
  const badgeSize = isNarrow ? 18 : 24;
  const badgeText = escapeXml(`${spec.zoneCode} • ${width}x${height}`);
  const headline = escapeXml(spec.headline);
  const subline = escapeXml(spec.subline);

  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${spec.bgTop}" />
          <stop offset="100%" stop-color="${spec.bgBottom}" />
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#g)" />
      <circle cx="${Math.round(width * 0.85)}" cy="${Math.round(height * 0.22)}" r="${isNarrow ? 100 : 190}" fill="rgba(255,255,255,0.07)" />
      <rect x="${pad}" y="${pad}" width="${width - pad * 2}" height="${height - pad * 2}" rx="28" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="4" />
      <text x="${pad + 30}" y="${cy - 90}" font-family="sans-serif" font-size="${badgeSize}" font-weight="bold" fill="#a7f3d0">${badgeText}</text>
      <text x="${pad + 30}" y="${cy - 15}" font-family="sans-serif" font-size="${titleSize}" font-weight="bold" fill="#ffffff">${headline}</text>
      <text x="${pad + 30}" y="${cy + 42}" font-family="sans-serif" font-size="${subSize}" fill="#d1fae5">${subline}</text>
    </svg>
  `;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function POST() {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  await ensureSystemLayouts();

  await prisma.schedule.deleteMany({ where: { name: { startsWith: '[DEMO]' } } });
  await prisma.greenSpeedNotice.deleteMany({ where: { title: { startsWith: '[DEMO]' } } });
  await prisma.playlist.deleteMany({ where: { name: { startsWith: '[DEMO]' } } });

  const oldAssets = await prisma.mediaAsset.findMany({
    where: { title: { startsWith: '[DEMO]' } },
  });
  for (const old of oldAssets) {
    await prisma.mediaAsset.delete({ where: { id: old.id } }).catch(() => {});
    await fs.unlink(old.storagePath).catch(() => {});
  }

  const uploadDir = getMediaUploadDir();
  await fs.mkdir(uploadDir, { recursive: true });

  const startDate = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z');
  const endDate = new Date(Date.now() + 30 * 86_400_000);
  const endDateOnly = new Date(endDate.toISOString().slice(0, 10) + 'T00:00:00.000Z');

  let fallbackPlaylistId: string | null = null;
  let createdCount = 0;

  for (const spec of DEMO_POSTERS) {
    const zones = await prisma.layoutZone.findMany({
      where: { code: spec.zoneCode },
    });
    const primaryZone = zones[0] ?? (await resolveZoneByIdOrCode({ zoneCode: spec.zoneCode }));
    if (!primaryZone) continue;

    const buf = await renderSvgPoster(spec, primaryZone.width, primaryZone.height);
    const fileName = `${crypto.randomUUID()}.png`;
    const storagePath = path.join(uploadDir, fileName);
    await fs.writeFile(storagePath, buf);
    const checksumSha256 = crypto.createHash('sha256').update(buf).digest('hex');

    const asset = await prisma.mediaAsset.create({
      data: {
        title: `[DEMO] ${spec.headline}`,
        fileName,
        storagePath,
        publicUrl: `${getPublicMediaBaseUrl()}/${fileName}`,
        mimeType: 'image/png',
        type: 'IMAGE',
        sizeBytes: BigInt(buf.byteLength),
        checksumSha256,
        width: primaryZone.width,
        height: primaryZone.height,
        durationSeconds: 8,
        targetZoneId: primaryZone.id,
        fitMode: 'COVER',
        uploadedById: auth.user.id,
      },
    });

    const playlist = await prisma.playlist.create({
      data: {
        name: `[DEMO] Playlist ${spec.zoneCode}`,
        description: `Playlist demo otomatis untuk zona ${spec.zoneCode} (${primaryZone.width}x${primaryZone.height})`,
        isActive: true,
        createdById: auth.user.id,
        items: {
          create: [
            {
              mediaAssetId: asset.id,
              sortOrder: 0,
              durationSeconds: 8,
              transition: 'CROSSFADE',
            },
          ],
        },
      },
    });

    if (spec.zoneCode === 'FULL') {
      fallbackPlaylistId = playlist.id;
    }

    // Bind schedule to every matching LayoutZone (e.g. TOP exists in both SPLIT_2_VERTICAL & SPLIT_3_VERTICAL)
    for (const z of zones) {
      await prisma.schedule.create({
        data: {
          name: `[DEMO] Jadwal ${spec.zoneCode}`,
          playlistId: playlist.id,
          deviceId: null,
          zoneId: z.id,
          startDate,
          endDate: endDateOnly,
          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
          startTime: '00:00',
          endTime: '24:00',
          priority: 50,
          isActive: true,
          createdById: auth.user.id,
        },
      });
    }
    createdCount++;
  }

  await prisma.greenSpeedNotice.create({
    data: {
      title: '[DEMO] Green Speed Morning',
      speedText: '10.5 ft (Fast)',
      notes: 'Hole 1-18 • Kondisi rumput kering & cepat',
      measuredAt: new Date(),
      deviceId: null,
      startDate,
      endDate: endDateOnly,
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      startTime: '00:00',
      endTime: '24:00',
      priority: 80,
      isActive: true,
      createdById: auth.user.id,
    },
  });

  await notifyManifestUpdated();

  return apiOk({
    seeded: true,
    assetsCount: createdCount,
    playlistsCount: createdCount,
    schedulesCount: createdCount,
    greenSpeedsCount: 1,
    fallbackPlaylistId,
  });
}
