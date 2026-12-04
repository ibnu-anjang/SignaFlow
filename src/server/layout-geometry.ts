export const MIN_CANVAS_DIMENSION = 240;
export const MAX_CANVAS_DIMENSION = 7680;
export const MIN_ZONE_DIMENSION = 64;
export const MAX_ZONES_PER_LAYOUT = 16;

export interface ZoneRectInput {
  code: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  sortOrder?: number;
}

export class LayoutGeometryError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(code: string, message: string, status = 400, details?: unknown) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function formatAspectRatio(width: number, height: number): string {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(Math.max(1, width), Math.max(1, height));
  return `${Math.round(width / d)}:${Math.round(height / d)}`;
}

export function rectsOverlap(
  a: Pick<ZoneRectInput, 'x' | 'y' | 'width' | 'height'>,
  b: Pick<ZoneRectInput, 'x' | 'y' | 'width' | 'height'>,
): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function validateLayoutZonesGeometry(
  canvasWidth: number,
  canvasHeight: number,
  zones: ZoneRectInput[],
): void {
  if (
    !Number.isInteger(canvasWidth) ||
    !Number.isInteger(canvasHeight) ||
    canvasWidth < MIN_CANVAS_DIMENSION ||
    canvasHeight < MIN_CANVAS_DIMENSION ||
    canvasWidth > MAX_CANVAS_DIMENSION ||
    canvasHeight > MAX_CANVAS_DIMENSION
  ) {
    throw new LayoutGeometryError(
      'INVALID_CANVAS_SIZE',
      `Ukuran layar TV harus bilangan bulat antara ${MIN_CANVAS_DIMENSION}px sampai ${MAX_CANVAS_DIMENSION}px.`,
    );
  }

  if (zones.length === 0) {
    throw new LayoutGeometryError(
      'EMPTY_ZONES',
      'Layout wajib memiliki minimal 1 zona.',
    );
  }

  if (zones.length > MAX_ZONES_PER_LAYOUT) {
    throw new LayoutGeometryError(
      'TOO_MANY_ZONES',
      `Maksimal ${MAX_ZONES_PER_LAYOUT} zona dalam satu layout.`,
    );
  }

  const seenCodes = new Set<string>();
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    const normalizedCode = z.code.trim().toUpperCase();
    if (!normalizedCode) {
      throw new LayoutGeometryError('INVALID_ZONE_CODE', 'Kode zona wajib diisi.');
    }
    if (seenCodes.has(normalizedCode)) {
      throw new LayoutGeometryError(
        'DUPLICATE_ZONE_CODE',
        `Kode zona "${normalizedCode}" duplikat di dalam layout ini.`,
      );
    }
    seenCodes.add(normalizedCode);

    if (
      !Number.isInteger(z.x) ||
      !Number.isInteger(z.y) ||
      !Number.isInteger(z.width) ||
      !Number.isInteger(z.height) ||
      z.x < 0 ||
      z.y < 0 ||
      z.width < MIN_ZONE_DIMENSION ||
      z.height < MIN_ZONE_DIMENSION
    ) {
      throw new LayoutGeometryError(
        'INVALID_ZONE_DIMENSIONS',
        `Zona "${z.label}" (${normalizedCode}) harus punya posisi >= 0 dan ukuran minimal ${MIN_ZONE_DIMENSION}x${MIN_ZONE_DIMENSION} px.`,
      );
    }

    if (z.x + z.width > canvasWidth || z.y + z.height > canvasHeight) {
      throw new LayoutGeometryError(
        'ZONE_OUT_OF_BOUNDS',
        `Zona "${z.label}" (${z.x},${z.y} ukuran ${z.width}x${z.height}) melebihi ukuran layar TV (${canvasWidth}x${canvasHeight}).`,
        400,
        { zone: normalizedCode, canvasWidth, canvasHeight },
      );
    }

    for (let j = i + 1; j < zones.length; j++) {
      const other = zones[j];
      if (rectsOverlap(z, other)) {
        throw new LayoutGeometryError(
          'ZONE_OVERLAP',
          `Zona "${z.label}" (${z.code}) saling menimpa dengan zona "${other.label}" (${other.code}). Zona tidak boleh tumpang-tindih.`,
          400,
          {
            zoneA: { code: z.code, x: z.x, y: z.y, width: z.width, height: z.height },
            zoneB: { code: other.code, x: other.x, y: other.y, width: other.width, height: other.height },
          },
        );
      }
    }
  }
}
