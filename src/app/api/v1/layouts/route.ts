import type { Prisma } from '@prisma/client';
import { NextRequest } from 'next/server';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import {
  LayoutGeometryError,
  validateLayoutZonesGeometry,
} from '@/server/layout-geometry';
import { ensureSystemLayouts, SYSTEM_LAYOUT_PRESETS } from '@/server/layout-presets';
import { mapScreenLayout } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { buildPaginationMeta, parseTableQuery } from '@/server/query-params';
import { parseJsonBody, upsertScreenLayoutSchema } from '@/server/validators';

const layoutInclude = {
  zones: { orderBy: { sortOrder: 'asc' as const } },
  _count: { select: { devices: true } },
};

function generateLayoutCode(name: string): string {
  const base = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${base || 'CUSTOM_LAYOUT'}_${suffix}`;
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const existingSystemCount = await prisma.screenLayout.count({ where: { isSystem: true } });
  if (existingSystemCount < SYSTEM_LAYOUT_PRESETS.length) {
    await ensureSystemLayouts();
  }

  const sp = request.nextUrl.searchParams;
  const tq = parseTableQuery(sp, 'createdAt', [
    'createdAt',
    'updatedAt',
    'name',
    'canvasWidth',
  ]);

  const where: Prisma.ScreenLayoutWhereInput = {};
  if (tq.q) {
    where.OR = [
      { name: { contains: tq.q, mode: 'insensitive' } },
      { code: { contains: tq.q, mode: 'insensitive' } },
      { description: { contains: tq.q, mode: 'insensitive' } },
    ];
  }

  const [total, layouts] = await Promise.all([
    prisma.screenLayout.count({ where }),
    prisma.screenLayout.findMany({
      where,
      orderBy: [{ isSystem: 'desc' }, { [tq.sortBy]: tq.sortDir }],
      include: layoutInclude,
      ...(tq.isPaginated ? { skip: tq.skip, take: tq.limit } : {}),
    }),
  ]);

  return apiOk({
    items: layouts.map(mapScreenLayout),
    meta: buildPaginationMeta(total, tq.page, tq.isPaginated ? tq.limit : Math.max(total, 1)),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, upsertScreenLayoutSchema);
  if (!parsed.ok) return parsed.response;

  const data = parsed.data;
  try {
    validateLayoutZonesGeometry(data.canvasWidth, data.canvasHeight, data.zones);
  } catch (err) {
    if (err instanceof LayoutGeometryError) {
      return apiError(err.code, err.message, err.status, err.details);
    }
    throw err;
  }

  const code = data.code || generateLayoutCode(data.name);
  const existingCode = await prisma.screenLayout.findUnique({
    where: { code },
    select: { id: true },
  });
  if (existingCode) {
    return apiError('LAYOUT_CODE_EXISTS', `Kode layout "${code}" sudah digunakan.`, 409);
  }

  const created = await prisma.screenLayout.create({
    data: {
      code,
      name: data.name,
      description: data.description ?? null,
      canvasWidth: data.canvasWidth,
      canvasHeight: data.canvasHeight,
      isSystem: false,
      createdById: auth.user.id,
      zones: {
        create: data.zones.map((z, idx) => ({
          code: z.code,
          label: z.label,
          x: z.x,
          y: z.y,
          width: z.width,
          height: z.height,
          sortOrder: z.sortOrder ?? idx,
        })),
      },
    },
    include: layoutInclude,
  });

  await recordActivityLog({
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'LAYOUT_CREATE',
    message: `${auth.user.role} (${auth.user.email}) membuat layout TV baru "${created.name}" (${created.canvasWidth}×${created.canvasHeight}, ${created.zones.length} zona).`,
  });

  return apiOk({ layout: mapScreenLayout(created) }, 201);
}
