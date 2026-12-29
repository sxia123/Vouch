export interface CompressProofImageOptions {
  /** Maximum width or height in pixels. Defaults to 900. */
  maxDimension?: number;
  /** JPEG output quality in (0, 1]. Defaults to 0.72. */
  quality?: number;
}

export interface CompressedProofImage {
  dataUrl: string;
  blob: Blob;
  originalKB: number;
  compressedKB: number;
}

const DEFAULT_MAX_DIMENSION = 900;
const DEFAULT_QUALITY = 0.72;

export const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_IMAGE_PIXELS = 50_000_000; // 50 MP
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;

const ALLOWED_IMAGE_MIME_SET = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Validates that a photo URL uses only safe schemes: `https://`, local dev
 * (`http://localhost` / `http://127.0.0.1`), or raster base64 data URLs
 * (`jpeg`, `png`, `webp`). Blocks SVG data URLs, embedded credentials,
 * `javascript:`, and unknown schemes.
 */
export function isSafePhotoUrl(url?: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return true;

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return false;
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function roundKB(bytes: number): number {
  return Math.round((Math.max(0, bytes) / 1024) * 10) / 10;
}

/**
 * Estimates the decoded payload size in kilobytes of a base64 data URL.
 */
export function estimateBase64KB(dataUrl: string): number {
  if (!dataUrl) return 0;
  const commaIdx = dataUrl.indexOf(',');
  const base64 = (commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl).replace(/\s+/g, '');
  if (!base64) return 0;

  let padding = 0;
  if (base64.endsWith('==')) padding = 2;
  else if (base64.endsWith('=')) padding = 1;

  const bytes = Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
  return roundKB(bytes);
}

function loadImageElement(file: File): Promise<{ image: HTMLImageElement; cleanup: () => void }> {
  const objectUrl = URL.createObjectURL(file);
  const cleanup = () => URL.revokeObjectURL(objectUrl);

  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve({ image, cleanup });
    image.onerror = () => {
      cleanup();
      reject(new Error('Could not decode the selected image file.'));
    };
    image.src = objectUrl;
  });
}

function computeTargetSize(
  width: number,
  height: number,
  maxDimension: number
): { width: number; height: number } {
  const safeMax = Math.max(1, Math.round(maxDimension));
  if (width <= 0 || height <= 0) {
    throw new Error('Image has invalid dimensions.');
  }
  const longestSide = Math.max(width, height);
  if (longestSide <= safeMax) {
    return { width, height };
  }
  const scale = safeMax / longestSide;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode compressed proof image.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read compressed proof image.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Failed to read compressed proof image.'));
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Compresses a proof-of-work image client-side using an offscreen `<canvas>`.
 * Resizes proportionally within `maxDimension` (default 900px) and re-encodes
 * once as JPEG at `quality` (default 0.72). Rejects non-image and oversized files cleanly.
 */
export async function compressProofImage(
  file: File,
  options: CompressProofImageOptions = {}
): Promise<CompressedProofImage> {
  const mimeType = typeof file?.type === 'string' ? file.type.trim().toLowerCase() : '';
  if (!file || !ALLOWED_IMAGE_MIME_SET.has(mimeType)) {
    throw new Error('Please choose a JPEG, PNG, WebP, or HEIC image file (SVG is not supported).');
  }

  if (typeof file.size !== 'number' || !Number.isFinite(file.size) || file.size <= 0) {
    throw new Error('Selected image file is empty or invalid.');
  }

  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('Image is too large (max 15 MB). Please choose a smaller photo.');
  }

  const maxDimension =
    typeof options.maxDimension === 'number' && Number.isFinite(options.maxDimension) && options.maxDimension > 0
      ? options.maxDimension
      : DEFAULT_MAX_DIMENSION;

  const rawQuality =
    typeof options.quality === 'number' && Number.isFinite(options.quality)
      ? options.quality
      : DEFAULT_QUALITY;
  const quality = Math.min(1, Math.max(0.1, rawQuality));

  const { image, cleanup } = await loadImageElement(file);
  try {
    const srcWidth = image.naturalWidth || image.width;
    const srcHeight = image.naturalHeight || image.height;
    if (!Number.isFinite(srcWidth) || !Number.isFinite(srcHeight) || srcWidth <= 0 || srcHeight <= 0) {
      throw new Error('Image has invalid dimensions.');
    }
    if (srcWidth * srcHeight > MAX_IMAGE_PIXELS) {
      throw new Error('Image dimensions are too large (max 50 megapixels).');
    }
    const { width, height } = computeTargetSize(srcWidth, srcHeight, maxDimension);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable in this browser.');
    }

    // Fill white first so transparent PNG/WebP proofs do not turn black in JPEG.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);

    const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    if (blob.type !== 'image/jpeg') {
      throw new Error('Browser did not encode proof image as JPEG.');
    }

    const dataUrl = await blobToDataUrl(blob);
    if (!isSafePhotoUrl(dataUrl)) {
      throw new Error('Encoded proof image produced an unsupported data URL.');
    }

    return {
      dataUrl,
      blob,
      originalKB: roundKB(file.size),
      compressedKB: blob.size > 0 ? roundKB(blob.size) : estimateBase64KB(dataUrl),
    };
  } finally {
    cleanup();
  }
}
