import { mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { ApiError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
/**
 * Expo's fetch omits the part Content-Type when the file has no known mime type, and busboy
 * then reports text/plain. Such parts (and octet-stream) are accepted
 * here and then verified by their magic bytes in assertImageSignature().
 */
const GENERIC_TYPES = ['application/octet-stream', 'text/plain', ''];
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif',
};

export const UPLOAD_DIR = path.join(tmpdir(), 'mcq-ai-solver-uploads');

export function createImageUpload(maxMb: number) {
  mkdirSync(UPLOAD_DIR, { recursive: true });
  return multer({
    storage: multer.diskStorage({
      destination: UPLOAD_DIR,
      // Random names: user-supplied file names are never used on disk.
      filename: (_req, file, cb) => cb(null, `${randomUUID()}${EXTENSIONS[file.mimetype] ?? ''}`),
    }),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1, fields: 5 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_IMAGE_TYPES.includes(file.mimetype) && !GENERIC_TYPES.includes(file.mimetype)) {
        logger.warn('upload rejected: unsupported type', { mimetype: file.mimetype, field: file.fieldname });
        return cb(
          new ApiError(415, 'UNSUPPORTED_FILE_TYPE', `Received "${file.mimetype}". Only ${ALLOWED_IMAGE_TYPES.join(', ')} images are accepted.`),
        );
      }
      cb(null, true);
    },
  }).single('image');
}

/** Checks magic bytes so a renamed non-image file is rejected. Returns the detected mime type. */
export async function assertImageSignature(filePath: string): Promise<string> {
  const { open } = await import('node:fs/promises');
  const fh = await open(filePath, 'r');
  try {
    const buf = Buffer.alloc(12);
    await fh.read(buf, 0, 12, 0);
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isWebp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    const isHeic = buf.subarray(4, 8).toString('ascii') === 'ftyp';
    if (isJpeg) return 'image/jpeg';
    if (isPng) return 'image/png';
    if (isWebp) return 'image/webp';
    if (isHeic) return 'image/heic';
    throw new ApiError(415, 'INVALID_IMAGE', 'Uploaded file is not a valid JPEG, PNG, WebP or HEIC image.');
  } finally {
    await fh.close();
  }
}

export async function deleteTempFile(filePath: string | undefined): Promise<void> {
  if (!filePath) return;
  try {
    await unlink(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') logger.warn('failed to delete temp upload');
  }
}
