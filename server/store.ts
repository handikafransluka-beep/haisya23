import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AuditLog, DatabasePayload, UserRole } from '../src/types.ts';
import type { StoredAuthUser } from './auth.ts';
import { createSeededDatabase } from './seedFromCsv.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  ensureDirs();
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

let cachedDb: DatabasePayload | null = null;
let cachedUsers: StoredAuthUser[] | null = null;

export function getDb(): DatabasePayload {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) as DatabasePayload;
      if (parsed && parsed.meta && Array.isArray(parsed.students) && Array.isArray(parsed.indicators)) {
        cachedDb = parsed;
        return cachedDb;
      }
    } catch {
      // Fall through to re-seed if file is unreadable
    }
  }
  cachedDb = createSeededDatabase();
  writeJsonAtomic(DB_FILE, cachedDb);
  return cachedDb;
}

export function saveDb(db: DatabasePayload): void {
  db.meta.lastUpdated = new Date().toISOString();
  cachedDb = db;
  writeJsonAtomic(DB_FILE, db);
}

export function getAuthUsers(): StoredAuthUser[] {
  if (cachedUsers) return cachedUsers;
  ensureDirs();
  if (fs.existsSync(USERS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')) as StoredAuthUser[];
      if (Array.isArray(parsed)) {
        cachedUsers = parsed;
        return cachedUsers;
      }
    } catch {
      // Fall through
    }
  }
  cachedUsers = [];
  writeJsonAtomic(USERS_FILE, cachedUsers);
  return cachedUsers;
}

export function saveAuthUsers(users: StoredAuthUser[]): void {
  cachedUsers = users;
  writeJsonAtomic(USERS_FILE, users);
}

export function appendAuditLog(
  db: DatabasePayload,
  params: {
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
  }
): void {
  const entry: AuditLog = {
    id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    actorId: params.actorId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    summary: params.summary,
    timestamp: new Date().toISOString(),
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
}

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

export function saveBase64Image(
  dataUrl: string,
  originalName = 'dokumen'
): { fileName: string; fileUrl: string; mimeType: string } {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Format file tidak valid. Hanya gambar PNG, JPG, atau WebP yang diperbolehkan.');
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
  ensureDirs();
  const safeBase = originalName
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 24) || 'media';
  const storedName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeBase}.${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, storedName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Nama file tidak valid.');
  }
  fs.writeFileSync(resolved, buffer);
  return {
    fileName: storedName,
    fileUrl: `/api/uploads/${encodeURIComponent(storedName)}`,
    mimeType,
  };
}

export function resolveUploadPath(fileName: string): string | null {
  const cleaned = path.basename(fileName);
  if (!/^[a-zA-Z0-9._-]+$/.test(cleaned)) return null;
  const resolved = path.resolve(UPLOADS_DIR, cleaned);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}
