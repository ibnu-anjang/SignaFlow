import { z } from 'zod';
import { requireAdminSession } from '@/server/auth-guard';
import { apiError, apiOk } from '@/server/http';
import { ensureSystemLayouts, resolveZoneByIdOrCode } from '@/server/layout-presets';
import { prisma } from '@/server/prisma';
import { inspectMediaUpload, MediaValidationError } from '@/server/storage';
import { imageCropSchema } from '@/server/validators';

const uuidSchema = z.string().uuid();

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

  const rawZoneId = formData.get('targetZoneId');
  const rawZoneCode = formData.get('targetZone');

  let zoneId: string | null = null;
  if (typeof rawZoneId === 'string' && rawZoneId.trim() !== '') {
    if (!uuidSchema.safeParse(rawZoneId.trim()).success) {
      return apiError('VALIDATION_ERROR', 'targetZoneId harus berupa UUID.', 400);
    }
    zoneId = rawZoneId.trim();
  }

  const resolvedZone = await resolveZoneByIdOrCode({
    zoneId,
    zoneCode: typeof rawZoneCode === 'string' && rawZoneCode.trim() ? rawZoneCode.trim() : 'FULL',
  });

  if (zoneId && !resolvedZone) {
    return apiError('ZONE_NOT_FOUND', 'Zona target tidak ditemukan.', 404);
  }

  let cropRect: z.infer<typeof imageCropSchema> | null = null;
  const rawCrop = formData.get('crop');
  if (typeof rawCrop === 'string' && rawCrop.trim() !== '') {
    try {
      const parsedCrop = imageCropSchema.safeParse(JSON.parse(rawCrop));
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

  const parseOptionalInt = (val: FormDataEntryValue | null): number | null => {
    if (typeof val !== 'string' || val.trim() === '') return null;
    const n = Number(val);
    return Number.isInteger(n) && n > 0 ? n : null;
  };

  try {
    const inspection = await inspectMediaUpload(file, {
      zoneSpec: resolvedZone
        ? {
            id: resolvedZone.id,
            code: resolvedZone.code,
            label: resolvedZone.label,
            width: resolvedZone.width,
            height: resolvedZone.height,
          }
        : undefined,
      crop: cropRect,
      reportedWidth: parseOptionalInt(formData.get('reportedWidth')),
      reportedHeight: parseOptionalInt(formData.get('reportedHeight')),
    });

    return apiOk(inspection);
  } catch (err) {
    if (err instanceof MediaValidationError) {
      return apiError(err.code, err.message, err.status);
    }
    console.error('Inspect media error:', err);
    return apiError('INSPECT_FAILED', 'Gagal memeriksa file media.', 500);
  }
}
