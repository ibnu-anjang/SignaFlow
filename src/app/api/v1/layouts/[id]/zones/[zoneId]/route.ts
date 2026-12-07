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

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; zoneId: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id, zoneId } = await context.params;
  if (!uuidSchema.safeParse(id).success || !uuidSchema.safeParse(zoneId).success) {
    return apiError('INVALID_ID', 'Format ID layout atau zona tidak valid.', 400);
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

  const target = layout.zones.find((z) => z.id === zoneId);
  if (!target) {
    return apiError('ZONE_NOT_FOUND', 'Zona tidak ditemukan di dalam layout ini.', 404);
  }

  const incoming = parsed.data;
  const combinedZones = layout.zones.map((z) =>
    z.id === zoneId
      ? {
          code: incoming.code,
          label: incoming.label,
          x: incoming.x,
          y: incoming.y,
          width: incoming.width,
          height: incoming.height,
          sortOrder: incoming.sortOrder ?? z.sortOrder,
        }
      : {
          code: z.code,
          label: z.label,
          x: z.x,
          y: z.y,
          width: z.width,
          height: z.height,
          sortOrder: z.sortOrder,
        },
  );

  try {
    validateLayoutZonesGeometry(layout.canvasWidth, layout.canvasHeight, combinedZones);
  } catch (err) {
    if (err instanceof LayoutGeometryError) {
      return apiError(err.code, err.message, err.status, err.details);
    }
    throw err;
  }

  const updatedZone = await prisma.layoutZone.update({
    where: { id: zoneId },
    data: {
      code: incoming.code,
      label: incoming.label,
      x: incoming.x,
      y: incoming.y,
      width: incoming.width,
      height: incoming.height,
      sortOrder: incoming.sortOrder ?? target.sortOrder,
    },
  });

  const refreshed = await prisma.screenLayout.findUniqueOrThrow({
    where: { id: layout.id },
    include: { zones: { orderBy: { sortOrder: 'asc' } } },
  });

  await Promise.all(layout.devices.map((d) => notifyManifestUpdated(d.id)));

  return apiOk({
    zone: mapLayoutZone(updatedZone),
    layout: mapScreenLayout(refreshed),
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; zoneId: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id, zoneId } = await context.params;
  if (!uuidSchema.safeParse(id).success || !uuidSchema.safeParse(zoneId).success) {
    return apiError('INVALID_ID', 'Format ID layout atau zona tidak valid.', 400);
  }

  const layout = await prisma.screenLayout.findUnique({
    where: { id },
    include: {
      zones: { include: { _count: { select: { schedules: true } } } },
      devices: { select: { id: true } },
    },
  });

  if (!layout) {
    return apiError('LAYOUT_NOT_FOUND', 'Layout tidak ditemukan.', 404);
  }

  const target = layout.zones.find((z) => z.id === zoneId);
  if (!target) {
    return apiError('ZONE_NOT_FOUND', 'Zona tidak ditemukan di dalam layout ini.', 404);
  }

  if (layout.zones.length <= 1) {
    return apiError(
      'LAST_ZONE_REQUIRED',
      'Layout wajib menyisakan minimal 1 zona.',
      400,
    );
  }

  if (target._count.schedules > 0) {
    return apiError(
      'ZONE_IN_USE',
      `Zona "${target.label}" (${target.code}) masih dipakai di ${target._count.schedules} jadwal tayang.`,
      409,
    );
  }

  await prisma.layoutZone.delete({ where: { id: zoneId } });
  await Promise.all(layout.devices.map((d) => notifyManifestUpdated(d.id)));

  return apiOk({ deletedZoneId: zoneId });
}
