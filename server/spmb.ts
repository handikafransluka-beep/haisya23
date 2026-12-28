import crypto from 'node:crypto';
import type { Request } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  SpmbCampus,
  SpmbDocType,
  SpmbPaymentStatus,
  SpmbRegistration,
  SpmbStatus,
} from '../src/types.ts';
import { getClientIp } from './auth.ts';
import { safeStorageSegment } from './store.ts';

export const SPMB_BUCKET = 'spmb-documents';
export const SPMB_MAX_FILE_BYTES = 3 * 1024 * 1024; // 3 MB

const SPMB_IP_SALT =
  process.env.SPMB_IP_SALT?.trim() || crypto.randomBytes(24).toString('hex');

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRegistrationCode(): string {
  const year = new Date().getFullYear();
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return `SPMB-${year}-${suffix}`;
}

export function normalizePhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0062')) return digits.slice(2);
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function hashIpAddress(req: Request): string {
  const ip = getClientIp(req);
  return crypto
    .createHash('sha256')
    .update(`${SPMB_IP_SALT}:${ip}`)
    .digest('hex')
    .slice(0, 32);
}

export function maskChildLabel(fullName: string, nickname?: string): string {
  const cleanFull = fullName.trim();
  const cleanNick = (nickname ?? '').trim();
  const parts = cleanFull.split(/\s+/).filter(Boolean);
  if (cleanNick) {
    const initial = parts.length > 1 ? ` ${parts[parts.length - 1][0].toUpperCase()}.` : '';
    return `${cleanNick}${initial}`;
  }
  if (parts.length === 0) return 'Ananda';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export function safeTimingEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// =========================================================================
// RATE LIMITING FOR PUBLIC SPMB ROUTES
// =========================================================================
const SUBMIT_WINDOW_MS = 30 * 60 * 1000; // 30 minutes
const MAX_SUBMITS_PER_WINDOW = 3;

const STATUS_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_STATUS_PER_WINDOW = 10;

const submitHits = new Map<string, number[]>();
const statusHits = new Map<string, number[]>();

function pruneHits(map: Map<string, number[]>, key: string, windowMs: number, now: number): number[] {
  const arr = (map.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (arr.length === 0) {
    map.delete(key);
  } else {
    map.set(key, arr);
  }
  if (map.size > 500) {
    for (const [k, v] of map.entries()) {
      const fresh = v.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) map.delete(k);
      else map.set(k, fresh);
    }
  }
  return arr;
}

export function checkSpmbSubmitLimit(req: Request): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = hashIpAddress(req);
  const hits = pruneHits(submitHits, key, SUBMIT_WINDOW_MS, now);
  if (hits.length >= MAX_SUBMITS_PER_WINDOW) {
    const oldest = hits[0];
    return {
      allowed: false,
      retryAfterSec: Math.max(60, Math.ceil((oldest + SUBMIT_WINDOW_MS - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordSpmbSubmitHit(req: Request): void {
  const now = Date.now();
  const key = hashIpAddress(req);
  const hits = pruneHits(submitHits, key, SUBMIT_WINDOW_MS, now);
  hits.push(now);
  submitHits.set(key, hits);
}

export function checkSpmbStatusLimit(req: Request): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = hashIpAddress(req);
  const hits = pruneHits(statusHits, key, STATUS_WINDOW_MS, now);
  if (hits.length >= MAX_STATUS_PER_WINDOW) {
    const oldest = hits[0];
    return {
      allowed: false,
      retryAfterSec: Math.max(60, Math.ceil((oldest + STATUS_WINDOW_MS - now) / 1000)),
    };
  }
  hits.push(now);
  statusHits.set(key, hits);
  return { allowed: true, retryAfterSec: 0 };
}

// =========================================================================
// STRICT DOCUMENT VALIDATION (MIME + SIZE + MAGIC BYTES)
// =========================================================================
const ALLOWED_DOC_MIMES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

export interface ParsedSpmbDocument {
  buffer: Buffer;
  mimeType: string;
  ext: string;
  safeFileName: string;
}

function matchesMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'application/pdf') {
    return (
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46 &&
      buffer[4] === 0x2d
    ); // %PDF-
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export function parseAndValidateSpmbDocument(
  dataUrl: string,
  docLabel: string
): ParsedSpmbDocument {
  const match = dataUrl.match(
    /^data:(application\/pdf|image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) {
    throw new Error(
      `Format dokumen ${docLabel} tidak didukung. Gunakan file PDF, JPG, PNG, atau WebP.`
    );
  }
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = ALLOWED_DOC_MIMES[mimeType];
  if (!ext) {
    throw new Error(`Jenis file ${docLabel} tidak diperbolehkan.`);
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > SPMB_MAX_FILE_BYTES) {
    throw new Error(
      `Ukuran file ${docLabel} melebihi batas maksimal 3 MB. Silakan kompres atau pilih file lain.`
    );
  }
  if (!matchesMagicBytes(buffer, mimeType)) {
    throw new Error(
      `Isi file ${docLabel} tidak sesuai dengan jenis file yang dilaporkan. Pastikan file PDF atau gambar valid.`
    );
  }
  const safeLabel = safeStorageSegment(docLabel.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
  const safeFileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeLabel}.${ext}`;
  return { buffer, mimeType, ext, safeFileName };
}

export function parseSpmbStorageRef(ref: string | null | undefined): string | null {
  const prefix = `storage://${SPMB_BUCKET}/`;
  if (!ref || !ref.startsWith(prefix)) return null;
  const objectPath = ref.slice(prefix.length);
  if (!objectPath || objectPath.includes('..') || objectPath.startsWith('/')) return null;
  return objectPath;
}

export async function uploadSpmbDocument(
  admin: SupabaseClient,
  regId: string,
  doc: ParsedSpmbDocument
): Promise<{ storageRef: string; fileName: string; mimeType: string }> {
  const safeReg = safeStorageSegment(regId);
  const objectPath = `${safeReg}/${doc.safeFileName}`;
  const up = await admin.storage.from(SPMB_BUCKET).upload(objectPath, doc.buffer, {
    contentType: doc.mimeType,
    upsert: false,
  });
  if (up.error) {
    throw new Error(`Gagal menyimpan dokumen ke penyimpanan privat: ${up.error.message}`);
  }
  return {
    storageRef: `storage://${SPMB_BUCKET}/${objectPath}`,
    fileName: doc.safeFileName,
    mimeType: doc.mimeType,
  };
}

export async function removeSpmbDocuments(
  admin: SupabaseClient,
  refs: string[]
): Promise<void> {
  const paths = refs
    .map((r) => parseSpmbStorageRef(r))
    .filter((p): p is string => Boolean(p));
  if (paths.length === 0) return;
  await admin.storage.from(SPMB_BUCKET).remove(paths).catch(() => {});
}

export async function createSpmbSignedUrl(
  admin: SupabaseClient,
  storageRef: string | null | undefined,
  expiresInSeconds = 300
): Promise<string | null> {
  const objectPath = parseSpmbStorageRef(storageRef);
  if (!objectPath) return null;
  const res = await admin.storage
    .from(SPMB_BUCKET)
    .createSignedUrl(objectPath, expiresInSeconds);
  if (res.error || !res.data?.signedUrl) return null;
  return res.data.signedUrl;
}

export function getDocRefByType(
  row: Record<string, unknown>,
  docType: SpmbDocType
): string {
  if (docType === 'kk') return String(row.doc_kk_ref ?? '');
  if (docType === 'akta') return String(row.doc_akta_ref ?? '');
  return String(row.doc_payment_ref ?? '');
}

const VALID_STATUSES: readonly SpmbStatus[] = [
  'MENUNGGU',
  'TERVERIFIKASI',
  'OBSERVASI',
  'DITERIMA',
  'CADANGAN',
  'DITOLAK',
  'SUDAH_JADI_MURID',
];

const VALID_PAYMENT_STATUSES: readonly SpmbPaymentStatus[] = [
  'BELUM_BAYAR',
  'MENUNGGU_CEK',
  'LUNAS',
];

export function mapSpmbRow(r: Record<string, unknown>): SpmbRegistration {
  const rawStatus = String(r.status ?? 'MENUNGGU');
  const status: SpmbStatus = (VALID_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as SpmbStatus)
    : 'MENUNGGU';
  const rawPay = String(r.payment_status ?? 'BELUM_BAYAR');
  const paymentStatus: SpmbPaymentStatus = (
    VALID_PAYMENT_STATUSES as readonly string[]
  ).includes(rawPay)
    ? (rawPay as SpmbPaymentStatus)
    : 'BELUM_BAYAR';
  const campus: SpmbCampus =
    String(r.campus) === 'CABANG_DUTA_BINTARO' ? 'CABANG_DUTA_BINTARO' : 'PUSAT';
  const rawRel = String(r.guardian_relation ?? 'Wali');
  const guardianRelation: 'Ayah' | 'Ibu' | 'Wali' =
    rawRel === 'Ayah' || rawRel === 'Ibu' ? rawRel : 'Wali';

  const kkRef = String(r.doc_kk_ref ?? '');
  const aktaRef = String(r.doc_akta_ref ?? '');
  const payRef = String(r.doc_payment_ref ?? '');

  return {
    id: String(r.id),
    registrationCode: String(r.registration_code ?? ''),
    status,
    childFullName: String(r.child_full_name ?? ''),
    childNickname: String(r.child_nickname ?? ''),
    childGender: String(r.child_gender) === 'P' ? 'P' : 'L',
    childBirthPlace: String(r.child_birth_place ?? ''),
    childBirthDate: String(r.child_birth_date ?? ''),
    campus,
    programLevel: String(r.program_level ?? ''),
    specialNote: String(r.special_note ?? ''),
    guardianName: String(r.guardian_name ?? ''),
    guardianRelation,
    guardianPhone: String(r.guardian_phone ?? ''),
    guardianEmail: String(r.guardian_email ?? ''),
    address: String(r.address ?? ''),
    documents: {
      kk: {
        fileName: String(r.doc_kk_name ?? ''),
        mimeType: String(r.doc_kk_mime ?? ''),
        uploaded: Boolean(kkRef),
      },
      akta: {
        fileName: String(r.doc_akta_name ?? ''),
        mimeType: String(r.doc_akta_mime ?? ''),
        uploaded: Boolean(aktaRef),
      },
      payment: {
        fileName: String(r.doc_payment_name ?? ''),
        mimeType: String(r.doc_payment_mime ?? ''),
        uploaded: Boolean(payRef),
      },
    },
    paymentStatus,
    observationDate: String(r.observation_date ?? ''),
    observationSlot: String(r.observation_slot ?? ''),
    observationNote: String(r.observation_note ?? ''),
    consentAccepted: Boolean(r.consent_accepted),
    consentAcceptedAt: String(r.consent_accepted_at ?? ''),
    adminNote: String(r.admin_note ?? ''),
    publicStatusNote: String(r.public_status_note ?? ''),
    convertedStudentId: r.converted_student_id ? String(r.converted_student_id) : null,
    convertedAt: r.converted_at ? String(r.converted_at) : null,
    convertedBy: r.converted_by ? String(r.converted_by) : null,
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}
