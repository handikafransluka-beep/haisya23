import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { AppUser, UserRole } from '../src/types.ts';

export interface StoredAuthUser extends AppUser {
  passwordHash: string;
}

export interface SessionPayload {
  userId: string;
  email: string;
  role: UserRole;
  activeRole: UserRole;
  teacherId?: string | null;
  parentId?: string | null;
  fullName: string;
  exp: number;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): string {
  let str = input.replaceAll('-', '+').replaceAll('_', '/');
  while (str.length % 4 !== 0) str += '=';
  return Buffer.from(str, 'base64').toString('utf8');
}

export function signSessionToken(user: AppUser, activeRole?: UserRole): string {
  const payload: SessionPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    activeRole:
      user.role === 'SUPER_ADMIN' && activeRole ? activeRole : user.role,
    teacherId: user.teacherId ?? null,
    parentId: user.parentId ?? null,
    fullName: user.fullName,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest();
  return `${encodedPayload}.${base64UrlEncode(sig)}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encodedPayload, encodedSig] = parts;
    if (!encodedPayload || !encodedSig) return null;
    const expectedSig = base64UrlEncode(
      crypto
        .createHmac('sha256', SESSION_SECRET)
        .update(encodedPayload)
        .digest()
    );
    const a = Buffer.from(encodedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as SessionPayload;
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function sanitizeUser(user: StoredAuthUser): AppUser {
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}

export interface AuthedRequest extends Request {
  auth?: SessionPayload;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

export function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sesi autentikasi diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah berakhir atau tidak valid. Silakan masuk kembali.' });
    return;
  }
  req.auth = payload;
  next();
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
