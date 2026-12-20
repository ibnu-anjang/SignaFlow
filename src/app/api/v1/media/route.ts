import path from 'node:path';
import type { Prisma } from '@prisma/client';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { recordActivityLog } from '@/server/activity-log';
import { requireAdminSession } from '@/server/auth-guard';
import { getMediaUploadDir } from '@/server/env';
import { apiError, apiOk } from '@/server/http';
import { ensureSystemLayouts, resolveZoneByIdOrCode } from '@/server/layout-presets';
import { mapMediaAsset } from '@/server/mappers';
import { prisma } from '@/server/prisma';
import { buildPaginationMeta, parseTableQuery } from '@/server/query-params';
import {
  deleteStoredMedia,
  MediaValidationError,
  saveUploadedMedia,
} from '@/server/storage';
import {
  imageCropSchema,
  mediaFitModeSchema,
} from '@/server/validators';

const uuidSchema = z.string().uuid();

const mediaInclude = {
  targetZone: {
    select: { id: true, code: true, label: true, width: true, height: true },
  },
};

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const tq = parseTableQuery(sp, 'createdAt', [
    'createdAt',
    'title',
    'sizeBytes',
    'width',
    'type',
  ]);

  const where: Prisma.MediaAssetWhereInput = {};
  if (tq.q) {
    where.OR = [
      { title: { contains: tq.q, mode: 'insensitive' } },
      { fileName: { contains: tq.q, mode: 'insensitive' } },
    ];
  }

  const rawType = sp.get('type')?.toUpperCase();
  if (rawType === 'IMAGE' || rawType === 'VIDEO') {
    where.type = rawType;
  }

  const rawZoneId = sp.get('targetZoneId');
  if (rawZoneId && uuidSchema.safeParse(rawZoneId).success) {
    where.targetZoneId = rawZoneId;
  } else {
    const rawZone = sp.get('targetZone')?.trim().toUpperCase();
    if (rawZone) {
      where.targetZone = { code: rawZone };
    }
  }

  const orderBy: Prisma.MediaAssetOrderByWithRelationInput = {
    [tq.sortBy]: tq.sortDir,
  };

  const [total, assets] = await Promise.all([
    prisma.mediaAsset.count({ where }),
    prisma.mediaAsset.findMany({
      where,
      orderBy,
      include: mediaInclude,
      ...(tq.isPaginated ? { skip: tq.skip, take: tq.limit } : {}),
    }),
  ]);

  return apiOk({
    items: assets.map((asset) => mapMediaAsset(asset)),
    meta: buildPaginationMeta(total, tq.page, tq.isPaginated ? tq.limit : Math.max(total, 1)),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  if ((await prisma.screenLayout.count()) === 0) {
    await ensureSystemLayouts();
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError('INVALID_FORM_DATA', 'Request harus berupa multipart/form-data.', 400);
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return apiError('MISSING_FILE', 'Field file wajib diisi.', 400);
  }

  const rawTitle = formData.get('title');
  const title =
    typeof rawTitle === 'string' && rawTitle.trim().length > 0
      ? rawTitle.trim().slice(0, 160)
      : file.name.replace(/\.[^/.]+$/, '').slice(0, 160) || 'Untitled Media';

  const rawDuration = formData.get('durationSeconds');
  let durationSeconds: number | null = null;
  if (typeof rawDuration === 'string' && rawDuration.trim() !== '') {
    const parsedDur = Number(rawDuration);
    if (!Number.isInteger(parsedDur) || parsedDur < 1 || parsedDur > 86_400) {
      return apiError('VALIDATION_ERROR', 'durationSeconds harus bilangan bulat 1..86400.', 400);
    }
    durationSeconds = parsedDur;
  }

  const rawZoneId = formData.get('targetZoneId');
  const rawZoneCode = formData.get('targetZone');

  let zoneId: string | null = null;
  if (typeof rawZoneId === 'string' && rawZoneId.trim() !== '') {
    if (!uuidSchema.safeParse(rawZoneId.trim()).success) {
      return apiError('VALIDATION_ERROR', 'targetZoneId harus berupa UUID.', 400);
    }
    zoneId = rawZoneId.trim();
  }

  const hasZoneInput = Boolean(zoneId || (typeof rawZoneCode === 'string' && rawZoneCode.trim()));
  const resolvedZone = hasZoneInput
    ? await resolveZoneByIdOrCode({
        zoneId,
        zoneCode: typeof rawZoneCode === 'string' && rawZoneCode.trim() ? rawZoneCode.trim() : undefined,
      })
    : null;

  if (zoneId && !resolvedZone) {
    return apiError('ZONE_NOT_FOUND', 'Zona target tidak ditemukan.', 404);
  }

  const rawFitMode = formData.get('fitMode');
  const parsedFitMode = mediaFitModeSchema.safeParse(
    typeof rawFitMode === 'string' && rawFitMode ? rawFitMode : 'COVER',
  );
  if (!parsedFitMode.success) {
    return apiError('VALIDATION_ERROR', 'fitMode harus COVER, CONTAIN, atau FILL.', 400);
  }

  let cropRect: z.infer<typeof imageCropSchema> | null = null;
  const rawCrop = formData.get('crop');
  if (typeof rawCrop === 'string' && rawCrop.trim() !== '') {
    try {
      const json = JSON.parse(rawCrop);
      const parsedCrop = imageCropSchema.safeParse(json);
      if (!parsedCrop.success) {
        return apiError(
          'INVALID_CROP_PAYLOAD',
          'Format parameter crop tidak valid.',
          400,
          parsedCrop.error.flatten().fieldErrors,
        );
      }
      cropRect = parsedCrop.data;
    } catch {
      return apiError('INVALID_CROP_PAYLOAD', 'Parameter crop harus berupa JSON valid.', 400);
    }
  }

  const rawResize = formData.get('resizeToTarget');
  const resizeToTarget = rawResize === 'true' || rawResize === '1' || cropRect !== null;

  const parseOptionalInt = (val: FormDataEntryValue | null): number | null => {
    if (typeof val !== 'string' || val.trim() === '') return null;
    const n = Number(val);
    return Number.isInteger(n) && n > 0 ? n : null;
  };

  let stored;
  try {
    stored = await saveUploadedMedia(file, {
      zoneSpec: resolvedZone
        ? {
            id: resolvedZone.id,
            code: resolvedZone.code,
            label: resolvedZone.label,
            width: resolvedZone.width,
            height: resolvedZone.height,
          }
        : undefined,
      fitMode: parsedFitMode.data,
      crop: cropRect,
      resizeToTarget,
      resizeWidth: parseOptionalInt(formData.get('resizeWidth')),
      resizeHeight: parseOptionalInt(formData.get('resizeHeight')),
      reportedWidth: parseOptionalInt(formData.get('reportedWidth')),
      reportedHeight: parseOptionalInt(formData.get('reportedHeight')),
    });
  } catch (err) {
    if (err instanceof MediaValidationError) {
      await recordActivityLog({
        source: 'CMS',
        actorEmail: auth.user.email,
        level: 'WARN',
        eventType: 'MEDIA_UPLOAD_REJECTED',
        message: `${auth.user.role} (${auth.user.email}) gagal upload media "${title}": ${err.message}`,
      });
      return apiError(err.code, err.message, err.status);
    }
    console.error('Upload storage error:', err);
    await recordActivityLog({
      source: 'SERVER',
      actorEmail: auth.user.email,
      level: 'ERROR',
      eventType: 'MEDIA_UPLOAD_REJECTED',
      message: `Server gagal memproses file media "${title}" saat upload oleh ${auth.user.email}.`,
    });
    return apiError('UPLOAD_FAILED', 'Gagal memproses atau menyimpan file media.', 500);
  }

  try {
    const created = await prisma.mediaAsset.create({
      data: {
        title,
        fileName: stored.fileName,
        storagePath: path.join(getMediaUploadDir(), stored.fileName),
        publicUrl: stored.publicUrl,
        mimeType: stored.mimeType,
        type: stored.type,
        sizeBytes: BigInt(stored.sizeBytes),
        checksumSha256: stored.checksumSha256,
        width: stored.width,
        height: stored.height,
        durationSeconds,
        targetZoneId: stored.targetZoneId,
        fitMode: stored.fitMode,
        uploadedById: auth.user.id,
      },
      include: mediaInclude,
    });

    const hasWarnings = stored.warnings.length > 0;
    await recordActivityLog({
      source: 'CMS',
      actorEmail: auth.user.email,
      level: hasWarnings ? 'WARN' : 'INFO',
      eventType: hasWarnings ? 'MEDIA_UPLOAD_WARNING' : 'MEDIA_UPLOAD',
      message: `${auth.user.role} (${auth.user.email}) mengunggah ${stored.type === 'IMAGE' ? 'gambar' : 'video'} "${title}" (${stored.width}×${stored.height}, mode ${stored.fitMode})${hasWarnings ? `. Catatan: ${stored.warnings[0]}` : '.'}`,
    });

    return apiOk(
      {
        asset: mapMediaAsset(created, stored.warnings),
      },
      201,
    );
  } catch (err) {
    await deleteStoredMedia(stored.fileName).catch(() => {});
    console.error('Failed creating MediaAsset record:', err);
    return apiError('DB_ERROR', 'Gagal menyimpan metadata media ke database.', 500);
  }
}
