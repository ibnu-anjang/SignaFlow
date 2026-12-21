import { z } from 'zod';
import { apiError } from '@/server/http';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const END_TIME_REGEX = /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/;
const CODE_REGEX = /^[A-Z0-9_]{2,64}$/;

export const screenZoneSchema = z.string().trim().min(1).max(64);
export const screenLayoutModeSchema = z.string().trim().min(1).max(64);
export const mediaFitModeSchema = z.enum(['COVER', 'CONTAIN', 'FILL']);

export const layoutZoneInputSchema = z.object({
  id: z.string().uuid().optional(),
  code: z
    .string()
    .trim()
    .min(2, 'Kode zona minimal 2 karakter')
    .max(64)
    .transform((s) => s.toUpperCase().replace(/[^A-Z0-9_]+/g, '_'))
    .refine((s) => CODE_REGEX.test(s), 'Kode zona hanya huruf kapital, angka, dan underscore'),
  label: z.string().trim().min(1, 'Label zona wajib diisi').max(120),
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  width: z.number().int().min(64).max(7680),
  height: z.number().int().min(64).max(7680),
  sortOrder: z.number().int().min(0).optional(),
});

export const upsertScreenLayoutSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .transform((s) => s.toUpperCase().replace(/[^A-Z0-9_]+/g, '_'))
    .optional(),
  name: z.string().trim().min(1, 'Nama layout wajib diisi').max(140),
  description: z.string().trim().max(300).nullable().optional(),
  canvasWidth: z.number().int().min(240).max(7680),
  canvasHeight: z.number().int().min(240).max(7680),
  zones: z.array(layoutZoneInputSchema).min(1, 'Minimal 1 zona dalam layout'),
});

export const imageCropSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  width: z.number().int().min(1).max(10_000),
  height: z.number().int().min(1).max(10_000),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(6, 'Password minimal 6 karakter'),
});

export const updateMediaSchema = z.object({
  title: z.string().trim().min(1, 'Judul media wajib diisi').max(160).optional(),
  fitMode: mediaFitModeSchema.optional(),
  targetZoneId: z.string().uuid('targetZoneId harus berupa UUID').nullable().optional(),
  durationSeconds: z.number().int().min(1).max(86_400).nullable().optional(),
});

export const playlistPublishSchema = z
  .object({
    scheduleName: z.string().trim().min(1).max(160).optional(),
    deviceId: z.string().uuid('deviceId harus berupa UUID').nullable(),
    zoneId: z.string().uuid('zoneId harus berupa UUID'),
    startDate: z.string().regex(DATE_REGEX, 'Format tanggal mulai harus YYYY-MM-DD').optional(),
    endDate: z
      .string()
      .regex(DATE_REGEX, 'Format tanggal selesai harus YYYY-MM-DD')
      .nullable()
      .optional(),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).optional(),
    startTime: z.string().regex(TIME_REGEX, 'Format jam mulai harus HH:mm').optional(),
    endTime: z.string().regex(END_TIME_REGEX, 'Format jam selesai harus HH:mm atau 24:00').optional(),
    queueOrder: z.number().int().min(1).max(9999).optional(),
  })
  .refine((d) => !d.startTime || !d.endTime || d.startTime < d.endTime, {
    message: 'Jam selesai harus lebih besar dari jam mulai',
    path: ['endTime'],
  });

export const upsertPlaylistSchema = z.object({
  name: z.string().trim().min(1, 'Nama playlist wajib diisi').max(140),
  description: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional().default(true),
  items: z.array(
    z.object({
      mediaAssetId: z.string().uuid('mediaAssetId harus berupa UUID'),
      sortOrder: z.number().int().min(0),
      durationSeconds: z.number().int().min(1).max(86_400),
      transition: z.enum(['CUT', 'CROSSFADE']).default('CROSSFADE'),
    }),
  ),
  publish: playlistPublishSchema.optional(),
});

const scheduleTimingFields = {
  deviceId: z.string().uuid('deviceId harus berupa UUID').nullable(),
  startDate: z.string().regex(DATE_REGEX, 'Format tanggal mulai harus YYYY-MM-DD'),
  endDate: z
    .string()
    .regex(DATE_REGEX, 'Format tanggal selesai harus YYYY-MM-DD')
    .nullable(),
  daysOfWeek: z
    .array(z.number().int().min(0).max(6))
    .min(1, 'Minimal pilih 1 hari'),
  startTime: z.string().regex(TIME_REGEX, 'Format jam mulai harus HH:mm'),
  endTime: z.string().regex(END_TIME_REGEX, 'Format jam selesai harus HH:mm atau 24:00'),
  priority: z.number().int().min(1).max(100).default(50),
  isActive: z.boolean().default(true),
};

export const upsertScheduleSchema = z
  .object({
    name: z.string().trim().min(1, 'Nama jadwal wajib diisi').max(160),
    playlistId: z.string().uuid('playlistId harus berupa UUID'),
    zoneId: z.string().uuid('zoneId harus berupa UUID').optional(),
    zone: screenZoneSchema.optional(),
    queueOrder: z.number().int().min(1, 'Urutan antri minimal 1').max(9999).optional(),
    ...scheduleTimingFields,
  })
  .refine((data) => Boolean(data.zoneId || data.zone), {
    message: 'zoneId atau kode zone wajib dipilih',
    path: ['zoneId'],
  })
  .refine((data) => data.startTime < data.endTime, {
    message: 'Jam selesai harus lebih besar dari jam mulai',
    path: ['endTime'],
  })
  .refine((data) => !data.endDate || data.startDate <= data.endDate, {
    message: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai',
    path: ['endDate'],
  });

export const reorderSchedulesSchema = z.object({
  orderedIds: z
    .array(z.string().uuid('Format ID jadwal tidak valid'))
    .min(1, 'Minimal 1 jadwal untuk diurutkan'),
});

export const upsertGreenSpeedSchema = z
  .object({
    title: z.string().trim().min(1, 'Judul wajib diisi').max(120).default('Green Speed'),
    speedText: z.string().trim().min(1, 'Teks green speed wajib diisi').max(120),
    notes: z.string().trim().max(300).nullable().optional(),
    measuredAt: z.string().datetime({ message: 'measuredAt harus format ISO datetime yang valid' }),
    replaceActive: z.boolean().optional(),
    queueOrder: z.number().int().min(1, 'Urutan antri minimal 1').max(9999).optional(),
    ...scheduleTimingFields,
  })
  .refine((data) => data.startTime < data.endTime, {
    message: 'Jam selesai harus lebih besar dari jam mulai',
    path: ['endTime'],
  })
  .refine((data) => !data.endDate || data.startDate <= data.endDate, {
    message: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai',
    path: ['endDate'],
  });

export const pairingRequestSchema = z.object({
  deviceKey: z.string().trim().min(8).max(128),
});

export const claimPairingCodeSchema = z.object({
  pairingCode: z.string().trim().regex(/^\d{6}$/, 'Kode pairing harus 6 digit angka'),
  name: z.string().trim().min(1, 'Nama TV wajib diisi').max(120),
  location: z.string().trim().max(160).optional(),
  layoutId: z.string().uuid().optional(),
  layoutMode: screenLayoutModeSchema.optional(),
  fallbackPlaylistId: z.string().uuid().nullable().optional(),
});

export const updateDeviceSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  location: z.string().trim().max(160).nullable().optional(),
  layoutId: z.string().uuid().optional(),
  layoutMode: screenLayoutModeSchema.optional(),
  fallbackPlaylistId: z.string().uuid().nullable().optional(),
  tickerText: z.string().trim().max(500).nullable().optional(),
  tickerEnabled: z.boolean().optional(),
  showClock: z.boolean().optional(),
});

export const updateTickerSchema = z.object({
  deviceId: z.string().uuid('deviceId harus berupa UUID').nullable().optional(),
  tickerText: z.string().trim().max(500).nullable().optional(),
  tickerEnabled: z.boolean(),
  showClock: z.boolean(),
});

export const dispatchCommandSchema = z.object({
  command: z.enum([
    'SYNC_MANIFEST',
    'RELOAD_PLAYER',
    'CLEAR_CACHE',
    'UNPAIR_DEVICE',
  ]),
});

export const heartbeatSchema = z.object({
  currentManifestHash: z.string().nullable(),
  currentPlaylistId: z.string().uuid().nullable(),
  currentMediaId: z.string().uuid().nullable(),
  syncProgress: z.number().int().min(0).max(100),
  freeStorageMb: z.number().min(0).nullable(),
  uptimeSeconds: z.number().int().min(0),
});

export const deviceLogItemSchema = z.object({
  level: z.enum(['INFO', 'WARN', 'ERROR']),
  eventType: z.string().trim().min(1).max(64),
  message: z.string().trim().min(1).max(1000),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const deviceLogsBatchSchema = z.object({
  logs: z.array(deviceLogItemSchema).min(1).max(100),
});

export const bulkIdsSchema = z.object({
  ids: z.array(z.string().uuid('Format ID tidak valid')).min(1, 'Pilih minimal 1 item.'),
});

export async function parseJsonBody<T extends z.ZodTypeAny>(
  request: Request,
  schema: T,
): Promise<
  | { ok: true; data: z.infer<T> }
  | { ok: false; response: ReturnType<typeof apiError> }
> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      ok: false,
      response: apiError('INVALID_JSON', 'Body request bukan JSON yang valid.', 400),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      response: apiError(
        'VALIDATION_ERROR',
        firstIssue?.message || 'Data request tidak valid.',
        400,
        parsed.error.flatten().fieldErrors,
      ),
    };
  }

  return { ok: true, data: parsed.data };
}
