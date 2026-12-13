import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const VEHICLE_UPLOAD_DIR = path.resolve(__dirname, '..', 'uploads', 'vehicles');
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
const SAFE_FILENAME_RE = /^veh_[a-zA-Z0-9_]+\.(jpg|png|webp|gif)$/;

type SupportedExt = 'jpg' | 'png' | 'webp' | 'gif';

const MIME_BY_EXT: Record<SupportedExt, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

function detectImageExtension(buf: Buffer): SupportedExt | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }

  // GIF87a / GIF89a
  const header4 = buf.subarray(0, 4).toString('ascii');
  if (header4 === 'GIF8') {
    return 'gif';
  }

  // WEBP: RIFF....WEBP
  if (header4 === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'webp';
  }

  return null;
}

export async function saveUploadedVehicleImage(dataUrlOrBase64: unknown): Promise<{
  imageUrl: string;
  filename: string;
  sizeBytes: number;
}> {
  if (typeof dataUrlOrBase64 !== 'string' || !dataUrlOrBase64.trim()) {
    throw new Error('No image file data provided.');
  }

  const trimmed = dataUrlOrBase64.trim();
  const dataUrlMatch = /^data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/.exec(trimmed);
  const base64Payload = dataUrlMatch ? dataUrlMatch[1] : trimmed;

  // Quick pre-check before full decode
  const estimatedBytes = Math.ceil((base64Payload.length * 3) / 4);
  if (estimatedBytes > MAX_IMAGE_BYTES + 1024) {
    throw new Error('Image file is too large. Maximum allowed size is 8 MB.');
  }

  const buffer = Buffer.from(base64Payload.replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded image file is empty or invalid.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image file is too large. Maximum allowed size is 8 MB.');
  }

  const ext = detectImageExtension(buffer);
  if (!ext) {
    throw new Error('Unsupported image format. Please upload a JPG, PNG, WebP, or GIF image.');
  }

  await fs.mkdir(VEHICLE_UPLOAD_DIR, { recursive: true });
  const filename = `veh_${Date.now()}_${crypto.randomBytes(8).toString('hex')}.${ext}`;
  const targetPath = path.resolve(VEHICLE_UPLOAD_DIR, filename);

  if (!targetPath.startsWith(VEHICLE_UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid image storage path.');
  }

  await fs.writeFile(targetPath, buffer, { mode: 0o644 });

  return {
    imageUrl: `/uploads/vehicles/${filename}`,
    filename,
    sizeBytes: buffer.length,
  };
}

export function resolveVehicleUploadFile(filename: string): {
  filePath: string;
  mimeType: string;
} | null {
  if (!SAFE_FILENAME_RE.test(filename)) {
    return null;
  }
  const resolved = path.resolve(VEHICLE_UPLOAD_DIR, filename);
  if (!resolved.startsWith(VEHICLE_UPLOAD_DIR + path.sep)) {
    return null;
  }
  const ext = path.extname(filename).slice(1) as SupportedExt;
  const mimeType = MIME_BY_EXT[ext];
  if (!mimeType) {
    return null;
  }
  return { filePath: resolved, mimeType };
}
