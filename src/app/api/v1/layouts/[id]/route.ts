import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import {
  LayoutGeometryError,
  validateLayoutZonesGeometry,
} from '@/server/layout-geometry';
import { notifyManifestUpdated } from '@/server/manifest';
import { mapScreenLayout } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { parseJsonBody, upsertScreenLayoutSchema } from '@/server/validators';

const uuidSchema = z.string().uuid();

const layoutInclude = {
  zones: { orderBy: { sortOrder: 'asc' as const } },
  _count: { select: { devices: true } },
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID layout tidak valid.', 400);
  }

  const layout = await prisma.screenLayout.findUnique({
    where: { id },
    include: {
      ...layoutInclude,
      devices: { select: { id: true, name: true, status: true } },
    },
  });

  if (!layout) {
    return apiError('LAYOUT_NOT_FOUND', 'Layout tidak ditemukan.', 404);
  }

  return apiOk({
    layout: mapScreenLayout(layout),
    usedByDevices: layout.devices,
  });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID layout tidak valid.', 400);
  }

  const parsed = await parseJsonBody(request, upsertScreenLayoutSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await prisma.screenLayout.findUnique({
    where: { id },
    include: {
      zones: {
        include: { _count: { select: { schedules: true } } },
      },
      devices: { select: { id: true } },
    },
  });

  if (!existing) {
    return apiError('LAYOUT_NOT_FOUND', 'Layout tidak ditemukan.', 404);
  }

  const data = parsed.data;
  try {
    validateLayoutZonesGeometry(data.canvasWidth, data.canvasHeight, data.zones);
  } catch (err) {
    if (err instanceof LayoutGeometryError) {
      return apiError(err.code, err.message, err.status, err.details);
    }
    throw err;
  }

  // Match existing zones by id or code so schedules stay intact; reject removing any zone that has schedules
  const incomingIds = new Set(data.zones.map((z) => z.id).filter(Boolean));
  const incomingCodes = new Set(data.zones.map((z) => z.code));
  const zonesToRemove = existing.zones.filter(
    (ez) => !incomingIds.has(ez.id) && !incomingCodes.has(ez.code),
  );

  const busyRemoved = zonesToRemove.filter((z) => z._count.schedules > 0);
  if (busyRemoved.length > 0) {
    return apiError(
      'ZONE_IN_USE',
      `Zona ${busyRemoved.map((z) => z.code).join(', ')} tidak bisa dihapus karena masih dipakai jadwal tayang.`,
      409,
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (zonesToRemove.length > 0) {
      await tx.layoutZone.deleteMany({
        where: { id: { in: zonesToRemove.map((z) => z.id) } },
      });
    }

    for (let idx = 0; idx < data.zones.length; idx++) {
      const z = data.zones[idx];
      const match = existing.zones.find(
        (ez) => (z.id && ez.id === z.id) || ez.code === z.code,
      );
      if (match) {
        await tx.layoutZone.update({
          where: { id: match.id },
          data: {
            code: z.code,
            label: z.label,
            x: z.x,
            y: z.y,
            width: z.width,
            height: z.height,
            sortOrder: z.sortOrder ?? idx,
          },
        });
      } else {
        await tx.layoutZone.create({
          data: {
            layoutId: id,
            code: z.code,
            label: z.label,
            x: z.x,
            y: z.y,
            width: z.width,
            height: z.height,
            sortOrder: z.sortOrder ?? idx,
          },
        });
      }
    }

    return tx.screenLayout.update({
      where: { id },
      data: {
        name: data.name,
        description: data.description ?? null,
        canvasWidth: data.canvasWidth,
        canvasHeight: data.canvasHeight,
      },
      include: layoutInclude,
    });
  });

  await Promise.all(existing.devices.map((d) => notifyManifestUpdated(d.id)));
  await recordActivityLog({
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'LAYOUT_UPDATE',
    message: `${auth.user.role} (${auth.user.email}) memperbarui struktur layout "${updated.name}" (${updated.zones.length} zona).`,
  });

  return apiOk({ layout: mapScreenLayout(updated) });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession(['ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('INVALID_ID', 'Format ID layout tidak valid.', 400);
  }

  const existing = await prisma.screenLayout.findUnique({
    where: { id },
    include: {
      devices: { select: { id: true, name: true } },
      zones: { include: { _count: { select: { schedules: true } } } },
    },
  });

  if (!existing) {
    return apiError('LAYOUT_NOT_FOUND', 'Layout tidak ditemukan.', 404);
  }

  if (existing.isSystem) {
    return apiError(
      'SYSTEM_LAYOUT_PROTECTED',
      'Preset layout bawaan sistem tidak dapat dihapus.',
      400,
    );
  }

  if (existing.devices.length > 0) {
    return apiError(
      'LAYOUT_IN_USE',
      `Layout masih dipakai oleh TV: ${existing.devices.map((d) => d.name).join(', ')}.`,
      409,
    );
  }

  const busyZones = existing.zones.filter((z) => z._count.schedules > 0);
  if (busyZones.length > 0) {
    return apiError(
      'ZONE_IN_USE',
      `Zona pada layout ini masih dipakai di jadwal: ${busyZones.map((z) => z.code).join(', ')}.`,
      409,
    );
  }

  await prisma.screenLayout.delete({ where: { id } });
  await recordActivityLog({
    source: 'CMS',
    actorEmail: auth.user.email,
    level: 'INFO',
    eventType: 'LAYOUT_DELETE',
    message: `${auth.user.role} (${auth.user.email}) menghapus layout custom "${existing.name}".`,
  });

  return apiOk({ deletedId: id });
}
