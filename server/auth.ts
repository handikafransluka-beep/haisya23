import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { AppUser, UserRole } from '../src/types.ts';
import { getSupabaseAdminClient } from './supabase.ts';

export const MIN_PASSWORD_LENGTH = 10;

export const VALID_ROLES: readonly UserRole[] = [
  'SUPER_ADMIN',
  'KEPALA_SEKOLAH',
  'ADMIN_SPMB',
  'BENDAHARA',
  'GURU_KELAS',
  'GURU_PENDAMPING',
  'ORANG_TUA',
] as const;

export interface SessionContext {
  userId: string; // profiles.id
  authUserId: string; // auth.users.id
  email: string;
  role: UserRole; // real role stored in public.profiles
  activeRole: UserRole; // may differ only for SUPER_ADMIN role preview header
  teacherId: string | null;
  parentId: string | null;
  fullName: string;
}

export interface AuthedRequest extends Request {
  auth?: SessionContext;
}

// =========================================================================
// RATE LIMITING FOR FAILED LOGIN ATTEMPTS (5 fails / 15 min per IP + ID)
// =========================================================================
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

interface FailureBucket {
  count: number;
  firstAttemptAt: number;
  lockedUntil: number;
}

const loginFailures = new Map<string, FailureBucket>();

function pruneExpiredBuckets(now: number): void {
  if (loginFailures.size < 200) return;
  for (const [k, v] of loginFailures.entries()) {
    if (v.lockedUntil < now && now - v.firstAttemptAt > LOCKOUT_WINDOW_MS) {
      loginFailures.delete(k);
    }
  }
}

export function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

function makeRateLimitKey(req: Request, identifier: string): string {
  return `${getClientIp(req)}::${identifier.trim().toLowerCase()}`;
}

export function checkLoginRateLimit(
  req: Request,
  identifier: string
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  pruneExpiredBuckets(now);
  const key = makeRateLimitKey(req, identifier);
  const bucket = loginFailures.get(key);
  if (!bucket) return { allowed: true, retryAfterSec: 0 };
  if (bucket.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1000),
    };
  }
  if (now - bucket.firstAttemptAt > LOCKOUT_WINDOW_MS) {
    loginFailures.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(req: Request, identifier: string): void {
  const now = Date.now();
  const key = makeRateLimitKey(req, identifier);
  const existing = loginFailures.get(key);
  if (!existing || now - existing.firstAttemptAt > LOCKOUT_WINDOW_MS) {
    loginFailures.set(key, {
      count: 1,
      firstAttemptAt: now,
      lockedUntil: 0,
    });
    return;
  }
  existing.count += 1;
  if (existing.count >= MAX_FAILED_ATTEMPTS) {
    existing.lockedUntil = now + LOCKOUT_WINDOW_MS;
  }
}

export function clearLoginFailures(req: Request, identifier: string): void {
  loginFailures.delete(makeRateLimitKey(req, identifier));
}

// =========================================================================
// SETUP TOKEN VERIFICATION (TIMING-SAFE)
// =========================================================================
export function verifySetupToken(candidate: string | undefined): {
  configured: boolean;
  valid: boolean;
} {
  const expected = (process.env.SETUP_TOKEN ?? '').trim();
  if (!expected) {
    return { configured: false, valid: false };
  }
  if (!candidate || typeof candidate !== 'string') {
    return { configured: true, valid: false };
  }
  const a = Buffer.from(candidate.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    return { configured: true, valid: false };
  }
  return { configured: true, valid: crypto.timingSafeEqual(a, b) };
}

// =========================================================================
// SUPABASE AUTH JWT VERIFICATION + PROFILES ROLE LOOKUP
// =========================================================================
export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

interface ProfileRow {
  id: string;
  auth_user_id: string;
  username: string | null;
  email: string;
  full_name: string;
  role: UserRole;
  teacher_id: string | null;
  parent_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export function mapProfileRow(row: ProfileRow): AppUser {
  return {
    id: row.id,
    username: row.username ?? undefined,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    teacherId: row.teacher_id ?? null,
    parentId: row.parent_id ?? null,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      res
        .status(401)
        .json({ error: 'Sesi autentikasi diperlukan. Silakan masuk terlebih dahulu.' });
      return;
    }

    const admin = getSupabaseAdminClient();
    if (!admin) {
      res.status(503).json({
        error:
          'Server belum dikonfigurasi dengan SUPABASE_SERVICE_ROLE_KEY. Hubungi administrator.',
      });
      return;
    }

    const { data: userData, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userData?.user) {
      res
        .status(401)
        .json({ error: 'Sesi Supabase tidak valid atau telah berakhir. Silakan masuk kembali.' });
      return;
    }

    const { data: profile, error: profErr } = await admin
      .from('profiles')
      .select(
        'id, auth_user_id, username, email, full_name, role, teacher_id, parent_id, is_active, created_at, updated_at'
      )
      .eq('auth_user_id', userData.user.id)
      .maybeSingle<ProfileRow>();

    if (profErr || !profile || !profile.is_active) {
      res.status(403).json({
        error: 'Profil pengguna tidak ditemukan atau akun sedang dinonaktifkan.',
      });
      return;
    }

    // Super Admin can optionally simulate another role view via X-Active-Role header
    let activeRole: UserRole = profile.role;
    const requestedPreview = req.headers['x-active-role'];
    if (
      profile.role === 'SUPER_ADMIN' &&
      typeof requestedPreview === 'string' &&
      (VALID_ROLES as readonly string[]).includes(requestedPreview)
    ) {
      activeRole = requestedPreview as UserRole;
    }

    req.auth = {
      userId: profile.id,
      authUserId: profile.auth_user_id,
      email: profile.email,
      role: profile.role,
      activeRole,
      teacherId: profile.teacher_id ?? null,
      parentId: profile.parent_id ?? null,
      fullName: profile.full_name,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Gagal memverifikasi sesi autentikasi.' });
  }
}

export function requireRoles(...allowed: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!allowed.includes(req.auth.activeRole)) {
      res.status(403).json({
        error: 'Anda tidak memiliki hak akses untuk tindakan ini.',
      });
      return;
    }
    next();
  };
}
