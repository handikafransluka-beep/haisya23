import crypto from 'node:crypto';

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB

export interface ParsedImageUpload {
  buffer: Buffer;
  mimeType: string;
  ext: string;
  safeFileName: string;
}

export function parseBase64Image(
  dataUrl: string,
  originalName = 'dokumen'
): ParsedImageUpload {
  const match = dataUrl.match(
    /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) {
    throw new Error(
      'Format file tidak valid. Hanya gambar PNG, JPG, atau WebP yang diperbolehkan.'
    );
  }
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = ALLOWED_IMAGE_MIMES[mimeType];
  if (!ext) {
    throw new Error('Ekstensi file tidak didukung.');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran gambar harus antara 1 byte dan 4 MB.');
  }
  const safeBase =
    originalName
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 24) || 'media';
  const safeFileName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeBase}.${ext}`;
  return { buffer, mimeType, ext, safeFileName };
}

export function safeStorageSegment(input: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error('Segmen path penyimpanan tidak valid.');
  }
  return cleaned;
}
