import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import {
  LayoutGeometryError,
  validateLayoutZonesGeometry,
} from '@/server/layout-geometry';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapLayoutZone, mapScreenLayout } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { layoutZoneInputSchema, parseJsonBody } from '@/server/validators';

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID layout tidak valid.', 400);
  }

  const parsed = await parseJsonBody(request, layoutZoneInputSchema);
  if (!parsed.ok) return parsed.response;

  const layout = await prisma.screenLayout.findUnique({
    where: { id },
    include: {
      zones: { orderBy: { sortOrder: 'asc' } },
      devices: { select: { id: true } },
    },
  });

  if (!layout) {
    return apiError('LAYOUT_NOT_FOUND', 'Layout tidak ditemukan.', 404);
  }

  const newZone = parsed.data;
  const combinedZones = [
    ...layout.zones.map((z) => ({
      code: z.code,
      label: z.label,
      x: z.x,
      y: z.y,
      width: z.width,
      height: z.height,
      sortOrder: z.sortOrder,
    })),
    {
      ...newZone,
      sortOrder: newZone.sortOrder ?? layout.zones.length,
    },
  ];

  try {
    validateLayoutZonesGeometry(layout.canvasWidth, layout.canvasHeight, combinedZones);
  } catch (err) {
    if (err instanceof LayoutGeometryError) {
      return apiError(err.code, err.message, err.status, err.details);
    }
    throw err;
  }

  const createdZone = await prisma.layoutZone.create({
    data: {
      layoutId: layout.id,
      code: newZone.code,
      label: newZone.label,
      x: newZone.x,
      y: newZone.y,
      width: newZone.width,
      height: newZone.height,
      sortOrder: newZone.sortOrder ?? layout.zones.length,
    },
  });

  const refreshed = await prisma.screenLayout.findUniqueOrThrow({
    where: { id: layout.id },
    include: { zones: { orderBy: { sortOrder: 'asc' } } },
  });

  await Promise.all(layout.devices.map((d) => notifyManifestUpdated(d.id)));

  return apiOk(
    {
      zone: mapLayoutZone(createdZone),
      layout: mapScreenLayout(refreshed),
    },
    201,
  );
}
