import type { LayoutZone, PrismaClient, ScreenLayout } from '@prisma/client';
import { prisma } from '@/server/prisma';
import type { ZoneRectInput } from '@/server/layout-geometry';

export interface SystemLayoutPreset {
  code: string;
  name: string;
  description: string;
  canvasWidth: number;
  canvasHeight: number;
  zones: ZoneRectInput[];
}

export const SYSTEM_LAYOUT_PRESETS: SystemLayoutPreset[] = [
  {
    code: 'FULLSCREEN',
    name: 'Fullscreen Vertikal (9:16)',
    description: '1 zona layar penuh 1080x1920.',
    canvasWidth: 1080,
    canvasHeight: 1920,
    zones: [
      { code: 'FULL', label: 'Layar Penuh (9:16)', x: 0, y: 0, width: 1080, height: 1920, sortOrder: 0 },
    ],
  },
  {
    code: 'SPLIT_2_VERTICAL',
    name: 'Split 2 Vertikal (1/3 Atas + 2/3 Bawah)',
    description: 'Model 2 zona bertumpuk seperti kiosk mall (1080x640 + 1080x1280).',
    canvasWidth: 1080,
    canvasHeight: 1920,
    zones: [
      { code: 'TOP', label: 'Zona Atas 1/3', x: 0, y: 0, width: 1080, height: 640, sortOrder: 0 },
      { code: 'BOTTOM', label: 'Zona Bawah 2/3', x: 0, y: 640, width: 1080, height: 1280, sortOrder: 1 },
    ],
  },
  {
    code: 'SPLIT_2_EQUAL',
    name: 'Split 2 Sama Besar (50:50)',
    description: '2 zona atas-bawah sama tinggi (1080x960 + 1080x960).',
    canvasWidth: 1080,
    canvasHeight: 1920,
    zones: [
      { code: 'TOP_HALF', label: 'Zona Atas 50%', x: 0, y: 0, width: 1080, height: 960, sortOrder: 0 },
      { code: 'BOTTOM_HALF', label: 'Zona Bawah 50%', x: 0, y: 960, width: 1080, height: 960, sortOrder: 1 },
    ],
  },
  {
    code: 'SPLIT_3_VERTICAL',
    name: 'Split 3 Baris (1/3 + 1/3 + 1/3)',
    description: '3 zona bertumpuk sejajar (masing-masing 1080x640).',
    canvasWidth: 1080,
    canvasHeight: 1920,
    zones: [
      { code: 'TOP', label: 'Zona Atas 1/3', x: 0, y: 0, width: 1080, height: 640, sortOrder: 0 },
      { code: 'MIDDLE', label: 'Zona Tengah 1/3', x: 0, y: 640, width: 1080, height: 640, sortOrder: 1 },
      { code: 'BOTTOM_THIRD', label: 'Zona Bawah 1/3', x: 0, y: 1280, width: 1080, height: 640, sortOrder: 2 },
    ],
  },
  {
    code: 'TOP_HERO_BOTTOM_2',
    name: 'Hero Atas + 2 Kotak Bawah',
    description: 'Zona utama 1080x1280 di atas + 2 kotak kiri-kanan 540x640 di bawah.',
    canvasWidth: 1080,
    canvasHeight: 1920,
    zones: [
      { code: 'MAIN_TOP', label: 'Hero Atas 2/3', x: 0, y: 0, width: 1080, height: 1280, sortOrder: 0 },
      { code: 'BOTTOM_LEFT', label: 'Kotak Bawah Kiri', x: 0, y: 1280, width: 540, height: 640, sortOrder: 1 },
      { code: 'BOTTOM_RIGHT', label: 'Kotak Bawah Kanan', x: 540, y: 1280, width: 540, height: 640, sortOrder: 2 },
    ],
  },
  {
    code: 'HEADER_VIDEO_FOOTER',
    name: 'Header + Video Tengah + Footer (9:16)',
    description: 'Template siap pakai: Header atas (1080x260), Video utama di tengah (1080x1400), & Footer bawah (1080x260).',
    canvasWidth: 1080,
    canvasHeight: 1920,
    zones: [
      { code: 'HEADER', label: 'Header Atas', x: 0, y: 0, width: 1080, height: 260, sortOrder: 0 },
      { code: 'VIDEO_MAIN', label: 'Video Utama Tengah', x: 0, y: 260, width: 1080, height: 1400, sortOrder: 1 },
      { code: 'FOOTER', label: 'Footer Bawah', x: 0, y: 1660, width: 1080, height: 260, sortOrder: 2 },
    ],
  },
];

export async function ensureSystemLayouts(db: PrismaClient = prisma): Promise<void> {
  for (const preset of SYSTEM_LAYOUT_PRESETS) {
    const layout = await db.screenLayout.upsert({
      where: { code: preset.code },
      update: {},
      create: {
        code: preset.code,
        name: preset.name,
        description: preset.description,
        canvasWidth: preset.canvasWidth,
        canvasHeight: preset.canvasHeight,
        isSystem: true,
      },
    });

    for (const z of preset.zones) {
      await db.layoutZone.upsert({
        where: { layoutId_code: { layoutId: layout.id, code: z.code } },
        update: {},
        create: {
          layoutId: layout.id,
          code: z.code,
          label: z.label,
          x: z.x,
          y: z.y,
          width: z.width,
          height: z.height,
          sortOrder: z.sortOrder ?? 0,
        },
      });
    }
  }
}

export async function resolveLayoutByIdOrCode(params: {
  layoutId?: string | null;
  layoutMode?: string | null;
}): Promise<(ScreenLayout & { zones: LayoutZone[] }) | null> {
  const include = { zones: { orderBy: { sortOrder: 'asc' as const } } };

  if (params.layoutId) {
    const byId = await prisma.screenLayout.findUnique({
      where: { id: params.layoutId },
      include,
    });
    if (byId) return byId;
  }

  const code = params.layoutMode?.trim().toUpperCase() || 'FULLSCREEN';
  const byCode = await prisma.screenLayout.findUnique({
    where: { code },
    include,
  });
  if (byCode) return byCode;

  return prisma.screenLayout.findFirst({
    orderBy: { createdAt: 'asc' },
    include,
  });
}

export async function resolveZoneByIdOrCode(params: {
  zoneId?: string | null;
  zoneCode?: string | null;
}): Promise<LayoutZone | null> {
  if (params.zoneId) {
    const byId = await prisma.layoutZone.findUnique({
      where: { id: params.zoneId },
    });
    if (byId) return byId;
  }

  if (params.zoneCode) {
    const code = params.zoneCode.trim().toUpperCase();
    const byCode = await prisma.layoutZone.findFirst({
      where: { code },
      orderBy: { createdAt: 'asc' },
    });
    if (byCode) return byCode;
  }

  return null;
}
