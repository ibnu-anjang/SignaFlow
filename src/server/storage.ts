import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

// Hemat RAM libvips di server: jangan tahan cache bitmap antar request
sharp.cache(false);
sharp.concurrency(1);
import {
  SCREEN_CANVAS_HEIGHT,
  SCREEN_CANVAS_WIDTH,
  type ImageCropRect,
  type MediaFitMode,
  type MediaInspectResponse,
  type MediaType,
} from '@/types/contracts';
import { getMediaUploadDir, getPublicMediaBaseUrl } from '@/server/env';
import { formatAspectRatio } from '@/server/layout-geometry';

export const MAX_IMAGE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_VIDEO_SIZE_BYTES = 250 * 1024 * 1024; // 250 MB
export const MIN_IMAGE_DIMENSION = 16;
export const MIN_CROP_DIMENSION = 32;
export const MAX_IMAGE_DIMENSION = 10_000;
export const MAX_IMAGE_PIXELS = 50_000_000;

export interface ZoneTargetSpec {
  id: string | null;
  code: string;
  label: string;
  width: number;
  height: number;
}

const DEFAULT_ZONE_SPEC: ZoneTargetSpec = {
  id: null,
  code: 'FULL',
  label: 'Layar Penuh (9:16)',
  width: SCREEN_CANVAS_WIDTH,
  height: SCREEN_CANVAS_HEIGHT,
};

export class MediaValidationError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

interface DetectedFormat {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'video/mp4' | 'video/webm';
  ext: '.jpg' | '.png' | '.webp' | '.mp4' | '.webm';
  type: MediaType;
}

export interface StoredMediaResult {
  fileName: string;
  publicUrl: string;
  mimeType: string;
  type: MediaType;
  sizeBytes: number;
  checksumSha256: string;
  width: number;
  height: number;
  targetZoneId: string | null;
  targetZone: string;
  fitMode: MediaFitMode;
  warnings: string[];
}

export interface SaveMediaOptions {
  zoneSpec?: ZoneTargetSpec;
  fitMode?: MediaFitMode;
  crop?: ImageCropRect | null;
  resizeToTarget?: boolean;
  resizeWidth?: number | null;
  resizeHeight?: number | null;
  reportedWidth?: number | null;
  reportedHeight?: number | null;
}

function detectMagicFormat(header: Buffer): DetectedFormat | null {
  if (header.length < 12) return null;

  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: '.jpg', type: 'IMAGE' };
  }

  if (
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: '.png', type: 'IMAGE' };
  }

  if (
    header.subarray(0, 4).toString('ascii') === 'RIFF' &&
    header.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: '.webp', type: 'IMAGE' };
  }

  if (header.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { mimeType: 'video/mp4', ext: '.mp4', type: 'VIDEO' };
  }

  if (
    header[0] === 0x1a &&
    header[1] === 0x45 &&
    header[2] === 0xdf &&
    header[3] === 0xa3
  ) {
    return { mimeType: 'video/webm', ext: '.webm', type: 'VIDEO' };
  }

  return null;
}

function assertDeclaredMimeMatches(declaredMime: string, detected: DetectedFormat): void {
  if (!declaredMime) return;
  const normalized = declaredMime.toLowerCase().split(';')[0].trim();
  if (!normalized || normalized === 'application/octet-stream') return;

  const expectedPrefix = detected.type === 'IMAGE' ? 'image/' : 'video/';
  if (!normalized.startsWith(expectedPrefix)) {
    throw new MediaValidationError(
      'MIME_SIGNATURE_MISMATCH',
      `Tipe file (${normalized}) tidak sesuai dengan isi biner asli (${detected.mimeType}).`,
      415,
    );
  }
}

function getOrientedDimensions(meta: sharp.Metadata): { width: number; height: number } {
  const rawW = meta.width ?? 0;
  const rawH = meta.height ?? 0;
  if (meta.orientation && meta.orientation >= 5 && meta.orientation <= 8) {
    return { width: rawH, height: rawW };
  }
  return { width: rawW, height: rawH };
}

function computeRecommendedCrop(
  imgWidth: number,
  imgHeight: number,
  zoneSpec: ZoneTargetSpec,
): ImageCropRect {
  const targetRatio = zoneSpec.width / zoneSpec.height;
  const imgRatio = imgWidth / imgHeight;

  let cropW: number;
  let cropH: number;
  if (imgRatio > targetRatio) {
    cropH = imgHeight;
    cropW = Math.round(cropH * targetRatio);
  } else {
    cropW = imgWidth;
    cropH = Math.round(cropW / targetRatio);
  }

  cropW = Math.max(1, Math.min(cropW, imgWidth));
  cropH = Math.max(1, Math.min(cropH, imgHeight));

  return {
    x: Math.floor((imgWidth - cropW) / 2),
    y: Math.floor((imgHeight - cropH) / 2),
    width: cropW,
    height: cropH,
  };
}

function validateCropBounds(
  crop: ImageCropRect,
  origWidth: number,
  origHeight: number,
): void {
  const minDim = Math.min(MIN_CROP_DIMENSION, origWidth, origHeight);
  if (
    !Number.isInteger(crop.x) ||
    !Number.isInteger(crop.y) ||
    !Number.isInteger(crop.width) ||
    !Number.isInteger(crop.height) ||
    crop.x < 0 ||
    crop.y < 0 ||
    crop.width < minDim ||
    crop.height < minDim ||
    crop.x + crop.width > origWidth ||
    crop.y + crop.height > origHeight
  ) {
    throw new MediaValidationError(
      'INVALID_CROP_RECT',
      `Area crop (${crop.x},${crop.y},${crop.width}x${crop.height}) tidak valid atau di luar dimensi gambar (${origWidth}x${origHeight}, min ${minDim}px).`,
      400,
    );
  }
}

function parseMp4Dimensions(buf: Buffer): { width: number; height: number } | null {
  let offset = 0;
  while (offset + 8 <= buf.length) {
    const marker = buf.indexOf('tkhd', offset, 'ascii');
    if (marker === -1 || marker < 4) break;

    const boxStart = marker - 4;
    const boxSize = buf.readUInt32BE(boxStart);
    if (boxSize >= 92 && boxStart + boxSize <= buf.length) {
      const version = buf[boxStart + 8];
      const dimOffset = version === 1 ? boxStart + 88 : boxStart + 76;
      if (dimOffset + 8 <= boxStart + boxSize) {
        const width = buf.readUInt32BE(dimOffset) >>> 16;
        const height = buf.readUInt32BE(dimOffset + 4) >>> 16;
        if (width > 0 && height > 0 && width <= MAX_IMAGE_DIMENSION && height <= MAX_IMAGE_DIMENSION) {
          return { width, height };
        }
      }
    }
    offset = marker + 4;
  }
  return null;
}

function readEbmlVintLength(buf: Buffer, offset: number): { length: number; value: number } | null {
  if (offset >= buf.length) return null;
  const first = buf[offset];
  if (first === 0) return null;
  let mask = 0x80;
  let len = 1;
  while (len <= 8 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 8 || offset + len > buf.length) return null;
  let value = first & (mask - 1);
  for (let i = 1; i < len; i++) {
    value = value * 256 + buf[offset + i];
  }
  return { length: len, value };
}

function parseWebmDimensions(buf: Buffer): { width: number; height: number } | null {
  const searchLimit = Math.min(buf.length, 256 * 1024);
  let width = 0;
  let height = 0;

  for (let i = 0; i + 4 < searchLimit; i++) {
    if (buf[i] === 0xb0 || buf[i] === 0xba) {
      const sizeInfo = readEbmlVintLength(buf, i + 1);
      if (!sizeInfo || sizeInfo.value < 1 || sizeInfo.value > 4) continue;
      const valOffset = i + 1 + sizeInfo.length;
      if (valOffset + sizeInfo.value > searchLimit) continue;

      let val = 0;
      for (let j = 0; j < sizeInfo.value; j++) {
        val = (val << 8) | buf[valOffset + j];
      }
      if (val > 0 && val <= MAX_IMAGE_DIMENSION) {
        if (buf[i] === 0xb0 && width === 0) width = val;
        if (buf[i] === 0xba && height === 0) height = val;
      }
      if (width > 0 && height > 0) {
        return { width, height };
      }
    }
  }
  return null;
}

export function evaluateMediaForZone(
  width: number,
  height: number,
  type: MediaType,
  zoneSpec: ZoneTargetSpec = DEFAULT_ZONE_SPEC,
): string[] {
  const warnings: string[] = [];

  if (width <= 0 || height <= 0) {
    warnings.push(
      `Dimensi ${type.toLowerCase()} tidak terbaca otomatis. Pastikan visual sesuai target ${zoneSpec.label} (${zoneSpec.width}x${zoneSpec.height}).`,
    );
    return warnings;
  }

  if (width < zoneSpec.width || height < zoneSpec.height) {
    warnings.push(
      `Resolusi (${width}x${height}) lebih kecil dari target ${zoneSpec.label} (${zoneSpec.width}x${zoneSpec.height}); tampilan berisiko terlihat pecah.`,
    );
  }

  const mediaRatio = width / height;
  const targetRatio = zoneSpec.width / zoneSpec.height;
  const ratioDiff = Math.abs(mediaRatio - targetRatio) / targetRatio;

  if (ratioDiff > 0.12) {
    const aspectLabel = formatAspectRatio(zoneSpec.width, zoneSpec.height);
    warnings.push(
      `Rasio aspek (${width}x${height}) berbeda dari target ${zoneSpec.label} (${aspectLabel}). Gunakan Crop atau mode CONTAIN agar tidak terpotong aneh.`,
    );
  }

  if (type === 'VIDEO' && (width > 3840 || height > 3840)) {
    warnings.push(
      `Resolusi video sangat besar (${width}x${height}). Pastikan perangkat Kiosk mampu memutarnya tanpa lag.`,
    );
  }

  return warnings;
}

async function inspectImageBuffer(rawBuffer: Buffer): Promise<{
  meta: sharp.Metadata;
  width: number;
  height: number;
}> {
  let meta: sharp.Metadata;
  try {
    meta = await sharp(rawBuffer, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: 'error',
    }).metadata();
  } catch {
    throw new MediaValidationError(
      'CORRUPT_IMAGE',
      'File gambar rusak, tidak valid, atau melebihi batas pixel aman (50 MP).',
      400,
    );
  }

  const { width, height } = getOrientedDimensions(meta);
  if (
    width < MIN_IMAGE_DIMENSION ||
    height < MIN_IMAGE_DIMENSION ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION
  ) {
    throw new MediaValidationError(
      'INVALID_IMAGE_DIMENSIONS',
      `Dimensi gambar tidak valid (${width}x${height}). Rentang aman: ${MIN_IMAGE_DIMENSION}..${MAX_IMAGE_DIMENSION} pixel.`,
      400,
    );
  }

  return { meta, width, height };
}

export async function inspectMediaUpload(
  file: File,
  options: Pick<SaveMediaOptions, 'zoneSpec' | 'crop' | 'reportedWidth' | 'reportedHeight'> = {},
): Promise<MediaInspectResponse> {
  const zoneSpec = options.zoneSpec ?? DEFAULT_ZONE_SPEC;

  if (file.size <= 0) {
    throw new MediaValidationError('EMPTY_FILE', 'File kosong tidak dapat diproses.', 400);
  }
  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    throw new MediaValidationError(
      'FILE_TOO_LARGE',
      `Ukuran file (${Math.round(file.size / (1024 * 1024))} MB) melebihi batas maksimal 250 MB.`,
      413,
    );
  }

  const headerSlice = Buffer.from(await file.slice(0, 64).arrayBuffer());
  const format = detectMagicFormat(headerSlice);
  if (!format) {
    throw new MediaValidationError(
      'UNSUPPORTED_MEDIA_SIGNATURE',
      'Signature file tidak valid. Hanya JPEG, PNG, WebP, MP4, dan WebM asli yang diizinkan.',
      415,
    );
  }
  assertDeclaredMimeMatches(file.type, format);

  if (format.type === 'IMAGE') {
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      throw new MediaValidationError(
        'IMAGE_TOO_LARGE',
        'Ukuran file gambar maksimal 25 MB.',
        413,
      );
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());
    const { width, height } = await inspectImageBuffer(rawBuffer);

    if (options.crop) {
      validateCropBounds(options.crop, width, height);
    }

    const evalWidth = options.crop?.width ?? width;
    const evalHeight = options.crop?.height ?? height;

    return {
      valid: true,
      type: 'IMAGE',
      mimeType: format.mimeType,
      width,
      height,
      sizeBytes: rawBuffer.byteLength,
      targetZoneId: zoneSpec.id,
      targetZone: zoneSpec.code,
      targetWidth: zoneSpec.width,
      targetHeight: zoneSpec.height,
      recommendedCrop: computeRecommendedCrop(width, height, zoneSpec),
      warnings: evaluateMediaForZone(evalWidth, evalHeight, 'IMAGE', zoneSpec),
    };
  }

  const headSlice = Buffer.from(await file.slice(0, 512 * 1024).arrayBuffer());
  const tailStart = Math.max(0, file.size - 512 * 1024);
  const tailSlice =
    tailStart > 0 ? Buffer.from(await file.slice(tailStart, file.size).arrayBuffer()) : headSlice;

  const detectedDims =
    format.mimeType === 'video/mp4'
      ? parseMp4Dimensions(headSlice) ?? parseMp4Dimensions(tailSlice)
      : parseWebmDimensions(headSlice);

  const width = detectedDims?.width ?? options.reportedWidth ?? 0;
  const height = detectedDims?.height ?? options.reportedHeight ?? 0;

  return {
    valid: true,
    type: 'VIDEO',
    mimeType: format.mimeType,
    width,
    height,
    sizeBytes: file.size,
    targetZoneId: zoneSpec.id,
    targetZone: zoneSpec.code,
    targetWidth: zoneSpec.width,
    targetHeight: zoneSpec.height,
    recommendedCrop: null,
    warnings: evaluateMediaForZone(width, height, 'VIDEO', zoneSpec),
  };
}

export async function saveUploadedMedia(
  file: File,
  options: SaveMediaOptions = {},
): Promise<StoredMediaResult> {
  const zoneSpec = options.zoneSpec ?? DEFAULT_ZONE_SPEC;
  const fitMode: MediaFitMode = options.fitMode ?? 'COVER';

  if (file.size <= 0) {
    throw new MediaValidationError('EMPTY_FILE', 'File kosong tidak dapat diunggah.', 400);
  }

  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    throw new MediaValidationError(
      'FILE_TOO_LARGE',
      `Ukuran file (${Math.round(file.size / (1024 * 1024))} MB) melebihi batas maksimal 250 MB.`,
      413,
    );
  }

  const uploadDir = getMediaUploadDir();
  await fs.mkdir(uploadDir, { recursive: true });

  const headerSlice = Buffer.from(await file.slice(0, 64).arrayBuffer());
  const format = detectMagicFormat(headerSlice);
  if (!format) {
    throw new MediaValidationError(
      'UNSUPPORTED_MEDIA_SIGNATURE',
      'Signature file tidak valid. Hanya JPEG, PNG, WebP, MP4, dan WebM asli yang diizinkan.',
      415,
    );
  }
  assertDeclaredMimeMatches(file.type, format);

  if (format.type === 'IMAGE') {
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      throw new MediaValidationError(
        'IMAGE_TOO_LARGE',
        'Ukuran file gambar maksimal 25 MB.',
        413,
      );
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());
    const { meta, width: origWidth, height: origHeight } = await inspectImageBuffer(rawBuffer);

    if (options.crop) {
      validateCropBounds(options.crop, origWidth, origHeight);
    }

    const orientedBuffer =
      meta.orientation && meta.orientation !== 1
        ? await sharp(rawBuffer, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' })
            .rotate()
            .toBuffer()
        : rawBuffer;

    let pipeline = sharp(orientedBuffer, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: 'error',
    });

    if (options.crop) {
      const { x, y, width, height } = options.crop;
      pipeline = pipeline.extract({ left: x, top: y, width, height });
    }

    const targetResizeW = options.resizeWidth && options.resizeWidth >= 16 ? Math.min(options.resizeWidth, 7680) : null;
    const targetResizeH = options.resizeHeight && options.resizeHeight >= 16 ? Math.min(options.resizeHeight, 7680) : null;

    if (targetResizeW && targetResizeH) {
      pipeline = pipeline.resize(targetResizeW, targetResizeH, {
        fit: options.crop || fitMode === 'FILL' ? 'fill' : fitMode === 'CONTAIN' ? 'contain' : 'cover',
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      });
    } else if (options.resizeToTarget) {
      pipeline = pipeline.resize(zoneSpec.width, zoneSpec.height, {
        fit: options.crop || fitMode === 'FILL' ? 'fill' : fitMode === 'CONTAIN' ? 'contain' : 'cover',
        withoutEnlargement: true,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      });
    }

    if (format.mimeType === 'image/jpeg') {
      pipeline = pipeline.jpeg({ quality: 90, mozjpeg: true });
    } else if (format.mimeType === 'image/png') {
      pipeline = pipeline.png({ compressionLevel: 8 });
    } else {
      pipeline = pipeline.webp({ quality: 88 });
    }

    const { data: finalBuffer, info } = await pipeline.toBuffer({ resolveWithObject: true });
    const fileName = `${crypto.randomUUID()}${format.ext}`;
    const targetPath = path.join(uploadDir, fileName);
    await fs.writeFile(targetPath, finalBuffer);

    const checksumSha256 = crypto.createHash('sha256').update(finalBuffer).digest('hex');
    const warnings = evaluateMediaForZone(info.width, info.height, 'IMAGE', zoneSpec);

    return {
      fileName,
      publicUrl: `${getPublicMediaBaseUrl()}/${fileName}`,
      mimeType: format.mimeType,
      type: 'IMAGE',
      sizeBytes: finalBuffer.byteLength,
      checksumSha256,
      width: info.width,
      height: info.height,
      targetZoneId: zoneSpec.id,
      targetZone: zoneSpec.code,
      fitMode,
      warnings,
    };
  }

  const fileName = `${crypto.randomUUID()}${format.ext}`;
  const targetPath = path.join(uploadDir, fileName);
  const hash = crypto.createHash('sha256');
  const fileHandle = await fs.open(targetPath, 'w');
  let sizeBytes = 0;

  const sampleLimit = 512 * 1024;
  const headChunks: Buffer[] = [];
  let headBytes = 0;
  const tailChunks: Buffer[] = [];
  let tailBytes = 0;
  const needsTail = format.mimeType === 'video/mp4';

  try {
    const reader = file.stream().getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        sizeBytes += value.byteLength;
        if (sizeBytes > MAX_VIDEO_SIZE_BYTES) {
          throw new MediaValidationError(
            'FILE_TOO_LARGE',
            'Stream video melebihi batas maksimal 250 MB.',
            413,
          );
        }
        const chunk = Buffer.from(value);
        hash.update(chunk);
        await fileHandle.write(chunk);

        if (headBytes < sampleLimit) {
          const take = chunk.subarray(0, sampleLimit - headBytes);
          headChunks.push(take);
          headBytes += take.byteLength;
        }
        if (needsTail) {
          tailChunks.push(chunk);
          tailBytes += chunk.byteLength;
          while (tailBytes - tailChunks[0].byteLength >= sampleLimit) {
            tailBytes -= tailChunks.shift()!.byteLength;
          }
        }
      }
    }
  } catch (err) {
    await fileHandle.close();
    await fs.unlink(targetPath).catch(() => {});
    throw err;
  }

  await fileHandle.close();

  const headBuffer = Buffer.concat(headChunks);
  let detectedDims =
    format.mimeType === 'video/mp4'
      ? parseMp4Dimensions(headBuffer)
      : parseWebmDimensions(headBuffer);

  if (!detectedDims && needsTail && tailChunks.length > 0) {
    const combinedTail = Buffer.concat(tailChunks);
    const tailSlice =
      combinedTail.length > sampleLimit
        ? combinedTail.subarray(combinedTail.length - sampleLimit)
        : combinedTail;
    detectedDims = parseMp4Dimensions(tailSlice);
  }

  const width =
    detectedDims?.width ??
    (options.reportedWidth && options.reportedWidth > 0 ? Math.min(options.reportedWidth, MAX_IMAGE_DIMENSION) : zoneSpec.width);
  const height =
    detectedDims?.height ??
    (options.reportedHeight && options.reportedHeight > 0 ? Math.min(options.reportedHeight, MAX_IMAGE_DIMENSION) : zoneSpec.height);

  const warnings = evaluateMediaForZone(
    detectedDims?.width ?? options.reportedWidth ?? 0,
    detectedDims?.height ?? options.reportedHeight ?? 0,
    'VIDEO',
    zoneSpec,
  );

  return {
    fileName,
    publicUrl: `${getPublicMediaBaseUrl()}/${fileName}`,
    mimeType: format.mimeType,
    type: 'VIDEO',
    sizeBytes,
    checksumSha256: hash.digest('hex'),
    width,
    height,
    targetZoneId: zoneSpec.id,
    targetZone: zoneSpec.code,
    fitMode,
    warnings,
  };
}

export async function deleteStoredMedia(fileName: string): Promise<void> {
  const safeName = path.basename(fileName);
  if (!safeName || safeName !== fileName) {
    throw new Error('Invalid file name.');
  }

  const targetPath = path.join(getMediaUploadDir(), safeName);
  try {
    await fs.unlink(targetPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }
}
