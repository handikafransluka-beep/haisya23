import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import 'dotenv/config';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import type {
  AssessmentScaleType,
  DatabasePayload,
  ReportWorkflowStatus,
  UserRole,
} from '../src/types.ts';
import {
  MIN_PASSWORD_LENGTH,
  checkLoginRateLimit,
  clearLoginFailures,
  mapProfileRow,
  recordLoginFailure,
  requireAuth,
  requireRoles,
  verifySetupToken,
  type AuthedRequest,
} from './auth.ts';
import { GeminiApiError, generateStudentNarrative } from './gemini.ts';
import { generatePostgresMigrationSql } from './postgresSchemaSql.ts';
import {
  DEFAULT_PRINCIPAL_NAME,
  DEFAULT_SCHOOL_LOGO,
  loadIndicatorsCatalog,
  normalizeBtqValue,
  normalizeGeneralValue,
} from './seedFromCsv.ts';
import { makeId } from './store.ts';
import {
  STORAGE_BUCKETS,
  checkSupabaseStatus,
  createSignedUrlForRef,
  createSignedUrlsBatch,
  getSupabaseAdminClient,
  getSupabaseAdminConfig,
  getSupabasePublicClient,
  getSupabasePublicConfig,
  isSupabaseAdminConfigured,
  requireSupabaseAdmin,
  uploadPrivateImage,
  uploadPublicSchoolLogo,
} from './supabase.ts';
import {
  appendAuditLogDb,
  assertDbOk,
  canAccessClass,
  canAccessStudent,
  deleteStudentAndAssets,
  ensureMasterCatalogSeeded,
  getAccessibleClassIds,
  getAccessibleStudentIds,
  isMissingTableError,
  loadFullDatabase,
  mapAttendanceRecord,
  mapAttendanceSession,
  mapHafalanRecord,
  mapLeaveRequest,
  mapLessonPlan,
  mapMutabaahLog,
  mapParentMessage,
  mapSemesterReport,
} from './supabaseRepo.ts';

import {
  SPMB_BUCKET,
  checkSpmbStatusLimit,
  checkSpmbSubmitLimit,
  createSpmbSignedUrl,
  generateRegistrationCode,
  getDocRefByType,
  hashIpAddress,
  mapSpmbRow,
  maskChildLabel,
  normalizePhoneNumber,
  parseAndValidateSpmbDocument,
  recordSpmbSubmitHit,
  removeSpmbDocuments,
  safeTimingEqualText,
  uploadSpmbDocument,
} from './spmb.ts';

import {
  appendSppStatusLog,
  createSppProofSignedUrl,
  loadSppDataForWorkspace,
  makeSppInvoiceNumber,
  mapSppFeeType,
  mapSppInvoice,
  uploadSppProofFile,
} from './spp.ts';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
// Route-specific body limit only for SPMB registration (up to 3 private docs x 3 MB base64)
app.use('/api/spmb/register', express.json({ limit: '16mb' }));
app.use(express.json({ limit: '8mb' }));

// Security headers (no X-Frame-Options because embedded preview runs in an iframe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Helper: attach fresh signed URLs to private student photos and portfolio files
async function attachSignedUrls(db: DatabasePayload): Promise<void> {
  const photoRefs = db.students
    .map((s) => s.photoUrl)
    .filter((u): u is string => Boolean(u && u.startsWith('storage://')));
  const portfolioRefs = db.portfolios
    .map((p) => p.fileUrl)
    .filter((u): u is string => Boolean(u && u.startsWith('storage://')));

  let photoMap = new Map<string, string>();
  let portMap = new Map<string, string>();

  try {
    [photoMap, portMap] = await Promise.all([
      photoRefs.length > 0
        ? createSignedUrlsBatch(STORAGE_BUCKETS.STUDENT_PHOTOS, photoRefs, 3600).catch((err) => {
            console.warn('[storage] Gagal membuat signed URL foto siswa:', err);
            return new Map<string, string>();
          })
        : Promise.resolve(new Map<string, string>()),
      portfolioRefs.length > 0
        ? createSignedUrlsBatch(STORAGE_BUCKETS.PORTFOLIOS, portfolioRefs, 3600).catch((err) => {
            console.warn('[storage] Gagal membuat signed URL portofolio:', err);
            return new Map<string, string>();
          })
        : Promise.resolve(new Map<string, string>()),
    ]);
  } catch (err) {
    console.warn('[storage] Gagal menyertakan signed URL:', err);
  }

  for (const s of db.students) {
    if (s.photoUrl && s.photoUrl.startsWith('storage://')) {
      s.photoUrl = photoMap.get(s.photoUrl) ?? undefined;
    }
  }
  for (const p of db.portfolios) {
    if (p.fileUrl && p.fileUrl.startsWith('storage://')) {
      p.fileUrl = portMap.get(p.fileUrl) ?? '';
    }
  }
}

async function resolveStudentOrError(
  db: DatabasePayload,
  auth: NonNullable<AuthedRequest['auth']>,
  studentId: string,
  res: express.Response
) {
  const student = db.students.find((s) => s.id === studentId);
  if (!student) {
    res.status(404).json({ error: 'Peserta didik tidak ditemukan.' });
    return null;
  }
  if (!canAccessStudent(db, auth, student.id)) {
    res.status(403).json({ error: 'Anda tidak memiliki akses ke data peserta didik ini.' });
    return null;
  }
  return student;
}

// =========================================================================
// PUBLIC AUTH & BOOTSTRAP ENDPOINTS (NO PII EXPOSED!)
// =========================================================================
const BOOTSTRAP_CACHE_TTL_MS = 120_000;
let bootstrapCache: { payload: Record<string, unknown>; expiresAt: number } | null = null;
let masterCatalogSeedChecked = false;
let bootstrapInflight: Promise<Record<string, unknown>> | null = null;

function invalidateBootstrapCache() {
  bootstrapCache = null;
}

app.get('/api/auth/bootstrap-status', async (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  if (bootstrapCache && Date.now() < bootstrapCache.expiresAt) {
    res.json(bootstrapCache.payload);
    return;
  }

  const catalog = loadIndicatorsCatalog();
  const fallback = {
    hasAdmin: false,
    schoolName: 'Haisya Pre School',
    schoolTagline: 'Aku Siap Masuk Sekolah',
    principalName: DEFAULT_PRINCIPAL_NAME,
    logoUrl: DEFAULT_SCHOOL_LOGO,
    studentCount: 0,
    indicatorCount: catalog.indicators.length,
    supabaseReady: false,
    setupConfigured: Boolean((process.env.SETUP_TOKEN ?? '').trim()),
  };

  const adminCfg = getSupabaseAdminConfig();
  if (!isSupabaseAdminConfigured()) {
    const configWarning = adminCfg.serviceRoleKey.startsWith('sb_publishable_')
      ? 'Kunci server masih berisi Publishable Key (sb_publishable_...). Atur SUPABASE_SECRET_KEY (sb_secret_...) atau SUPABASE_SERVICE_ROLE_KEY yang valid.'
      : 'SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY belum diatur di server. Silakan lengkapi environment variable dan jalankan migrasi SQL Supabase.';
    res.json({
      ...fallback,
      configWarning,
    });
    return;
  }

  try {
    if (!bootstrapInflight) {
      bootstrapInflight = (async () => {
        const admin = requireSupabaseAdmin();
        if (!masterCatalogSeedChecked) {
          await ensureMasterCatalogSeeded(admin);
          masterCatalogSeedChecked = true;
        }

        const [adminRes, schoolRes, indCountRes] = await Promise.all([
      admin
        .from('profiles')
        .select('id', { count: 'exact' })
        .eq('role', 'SUPER_ADMIN')
        .eq('is_active', true)
        .limit(1),
      admin
        .from('schools')
        .select('name, tagline, logo_url, principal_name')
        .limit(1)
        .maybeSingle(),
      admin.from('indicators').select('id', { count: 'exact' }).limit(1),
    ]);

        if (adminRes.error || schoolRes.error) {
          masterCatalogSeedChecked = false;
          const dbErr = adminRes.error ?? schoolRes.error;
          const code = String(dbErr?.code ?? '');
          const msg = String(dbErr?.message ?? '');
          const isMissingTable =
            code === '42P01' ||
            code === 'PGRST205' ||
            /relation .* does not exist|could not find the table/i.test(msg);
          const isMissingGrant =
            code === '42501' || /permission denied for table/i.test(msg);
          const isInvalidKey = /invalid api key|jwt|unauthorized/i.test(msg);
          let configWarning =
            'Skema Supabase belum dimigrasi. Jalankan supabase/migrations/001_initial_schema_rls.sql di SQL Editor Supabase.';
          if (isMissingGrant) {
            configWarning =
              'Hak akses tabel (GRANT) untuk service_role belum diberikan di Supabase. Jalankan perintah GRANT pada SQL Editor Supabase.';
          } else if (isInvalidKey) {
            configWarning =
              'Kunci SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY ditolak oleh Supabase. Pastikan menggunakan Secret Key (sb_secret_...) atau legacy service_role key yang valid.';
          } else if (!isMissingTable && msg) {
            configWarning = `Koneksi Supabase bermasalah (${code || 'error'}): ${msg}`;
          }
          return {
            ...fallback,
            configWarning,
          };
        }

        const payload = {
          hasAdmin: (adminRes.count ?? 0) > 0,
          schoolName: schoolRes.data?.name ?? fallback.schoolName,
          schoolTagline: schoolRes.data?.tagline ?? fallback.schoolTagline,
          principalName:
            String(schoolRes.data?.principal_name ?? '').trim() ||
            fallback.principalName,
          logoUrl: schoolRes.data?.logo_url ?? fallback.logoUrl,
          studentCount: 0,
          indicatorCount: indCountRes.count ?? catalog.indicators.length,
          supabaseReady: true,
          setupConfigured: Boolean((process.env.SETUP_TOKEN ?? '').trim()),
        };
        bootstrapCache = {
          payload,
          expiresAt: Date.now() + BOOTSTRAP_CACHE_TTL_MS,
        };
        return payload;
      })();
    }

    const payload = await bootstrapInflight;
    bootstrapInflight = null;
    res.json(payload);
  } catch (err) {
    bootstrapInflight = null;
    masterCatalogSeedChecked = false;
    res.json({
      ...fallback,
      configWarning:
        err instanceof Error ? err.message : 'Gagal menghubungi proyek Supabase.',
    });
  }
});

const setupAdminSchema = z.object({
  setupToken: z.string().trim().min(1).optional(),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  username: z.string().trim().min(3).max(60).optional(),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(128),
});

app.post('/api/auth/setup-admin', async (req, res) => {
  // 1. Verify SETUP_TOKEN strictly (timing-safe)
  const headerToken =
    typeof req.headers['x-setup-token'] === 'string'
      ? req.headers['x-setup-token']
      : undefined;
  const bodyToken =
    typeof req.body?.setupToken === 'string' ? req.body.setupToken : undefined;
  const tokenCheck = verifySetupToken(bodyToken ?? headerToken);
  if (!tokenCheck.configured) {
    res.status(503).json({
      error:
        'Endpoint setup-admin dinonaktifkan karena SETUP_TOKEN belum dikonfigurasi pada environment server.',
    });
    return;
  }
  if (!tokenCheck.valid) {
    res.status(403).json({
      error: 'SETUP_TOKEN tidak valid.',
    });
    return;
  }

  const parsed = setupAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: `Data pendaftaran admin tidak valid (kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter).`,
    });
    return;
  }

  if (!isSupabaseAdminConfigured()) {
    res.status(503).json({
      error:
        'SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.',
    });
    return;
  }

  try {
    const admin = requireSupabaseAdmin();
    await ensureMasterCatalogSeeded(admin);

    const existingAdmin = await admin
      .from('profiles')
      .select('id', { count: 'exact' })
      .eq('role', 'SUPER_ADMIN')
      .eq('is_active', true)
      .limit(1);
    assertDbOk('profiles', existingAdmin);
    if ((existingAdmin.count ?? 0) > 0) {
      res.status(409).json({
        error:
          'Akun Super Admin sudah terdaftar. Silakan masuk menggunakan email/username dan kata sandi Anda.',
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const createAuthRes = await admin.auth.admin.createUser({
      email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { full_name: parsed.data.fullName },
    });
    if (createAuthRes.error || !createAuthRes.data.user) {
      res.status(400).json({
        error:
          createAuthRes.error?.message ?? 'Gagal membuat akun di Supabase Auth.',
      });
      return;
    }

    const profileId = makeId('usr');
    const insRes = await admin
      .from('profiles')
      .insert({
        id: profileId,
        auth_user_id: createAuthRes.data.user.id,
        username: parsed.data.username ? parsed.data.username.toLowerCase() : 'admin',
        email,
        full_name: parsed.data.fullName,
        role: 'SUPER_ADMIN',
        teacher_id: null,
        parent_id: null,
        is_active: true,
      })
      .select('*')
      .single();

    if (insRes.error) {
      // Roll back auth user on profile insert failure
      await admin.auth.admin.deleteUser(createAuthRes.data.user.id);
      throw new Error(`Gagal menyimpan profil Super Admin: ${insRes.error.message}`);
    }

    await appendAuditLogDb(admin, {
      actorId: profileId,
      actorName: parsed.data.fullName,
      actorRole: 'SUPER_ADMIN',
      action: 'SETUP_SUPER_ADMIN',
      entityType: 'USER',
      entityId: profileId,
      summary: `Akun Super Admin pertama dibuat di Supabase Auth (${email}).`,
    });

    // Sign in so client gets persistent Supabase Auth tokens
    const pub = getSupabasePublicClient();
    let session = null;
    if (pub) {
      const signInRes = await pub.auth.signInWithPassword({
        email,
        password: parsed.data.password,
      });
      if (!signInRes.error) session = signInRes.data.session;
    }

    const safe = mapProfileRow(insRes.data as Parameters<typeof mapProfileRow>[0]);
    res.status(201).json({
      token: session?.access_token ?? null,
      refreshToken: session?.refresh_token ?? null,
      user: safe,
      activeRole: 'SUPER_ADMIN',
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal membuat akun Super Admin.',
    });
  }
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1).optional(),
  email: z.string().trim().min(1).optional(),
  username: z.string().trim().min(1).optional(),
  password: z.string().min(1),
});

app.post('/api/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  const rawIdentifier = (
    parsed.success
      ? parsed.data.identifier || parsed.data.username || parsed.data.email || ''
      : ''
  )
    .trim()
    .toLowerCase();

  if (!parsed.success || !rawIdentifier) {
    res.status(400).json({ error: 'Username/email dan kata sandi wajib diisi.' });
    return;
  }

  // Rate limit failed login attempts
  const rl = checkLoginRateLimit(req, rawIdentifier);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.status(429).json({
      error: `Terlalu banyak percobaan login gagal. Coba kembali dalam ${Math.ceil(rl.retryAfterSec / 60)} menit.`,
    });
    return;
  }

  const admin = getSupabaseAdminClient();
  const pub = getSupabasePublicClient();
  if (!admin || !pub) {
    const pubCfg = getSupabasePublicConfig();
    const admCfg = getSupabaseAdminConfig();
    const missing: string[] = [];
    if (!pubCfg.url) missing.push('SUPABASE_URL');
    if (!pubCfg.publishableKey) missing.push('SUPABASE_PUBLISHABLE_KEY');
    if (!admCfg.serviceRoleKey || admCfg.serviceRoleKey.startsWith('sb_publishable_')) {
      missing.push('SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY');
    }
    res.status(503).json({
      error: `Koneksi server Supabase belum lengkap. Variabel yang belum terbaca: ${missing.join(', ')}.`,
    });
    return;
  }

  try {
    let loginEmail = rawIdentifier;
    if (!rawIdentifier.includes('@')) {
      const lookup = await admin
        .from('profiles')
        .select('email, is_active')
        .eq('username', rawIdentifier)
        .maybeSingle();
      if (lookup.error || !lookup.data || !lookup.data.is_active) {
        recordLoginFailure(req, rawIdentifier);
        res.status(401).json({ error: 'Username/email atau kata sandi tidak sesuai.' });
        return;
      }
      loginEmail = String(lookup.data.email).toLowerCase();
    }

    const signInRes = await pub.auth.signInWithPassword({
      email: loginEmail,
      password: parsed.data.password,
    });
    if (signInRes.error || !signInRes.data.session || !signInRes.data.user) {
      recordLoginFailure(req, rawIdentifier);
      res.status(401).json({ error: 'Username/email atau kata sandi tidak sesuai.' });
      return;
    }

    const profRes = await admin
      .from('profiles')
      .select(
        'id, auth_user_id, username, email, full_name, role, teacher_id, parent_id, is_active, created_at, updated_at'
      )
      .eq('auth_user_id', signInRes.data.user.id)
      .maybeSingle();

    if (profRes.error || !profRes.data || !profRes.data.is_active) {
      recordLoginFailure(req, rawIdentifier);
      res.status(403).json({ error: 'Akun Anda tidak aktif atau profil belum terdaftar.' });
      return;
    }

    clearLoginFailures(req, rawIdentifier);
    const safe = mapProfileRow(profRes.data as Parameters<typeof mapProfileRow>[0]);
    res.json({
      token: signInRes.data.session.access_token,
      refreshToken: signInRes.data.session.refresh_token,
      user: safe,
      activeRole: safe.role,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal memproses login.',
    });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const admin = requireSupabaseAdmin();
    const profRes = await admin
      .from('profiles')
      .select(
        'id, auth_user_id, username, email, full_name, role, teacher_id, parent_id, is_active, created_at, updated_at'
      )
      .eq('id', req.auth!.userId)
      .maybeSingle();
    if (profRes.error || !profRes.data || !profRes.data.is_active) {
      res.status(401).json({ error: 'Akun tidak ditemukan atau sudah dinonaktifkan.' });
      return;
    }
    res.json({
      user: mapProfileRow(profRes.data as Parameters<typeof mapProfileRow>[0]),
      activeRole: req.auth!.activeRole,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal memuat profil pengguna.',
    });
  }
});

// Authenticated user changes own password (min 10 chars)
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(MIN_PASSWORD_LENGTH).max(128),
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.`,
    });
    return;
  }
  try {
    const pub = getSupabasePublicClient();
    const admin = requireSupabaseAdmin();
    if (!pub) {
      res.status(503).json({ error: 'Layanan autentikasi belum siap.' });
      return;
    }
    // Re-authenticate with current password
    const verifyRes = await pub.auth.signInWithPassword({
      email: req.auth!.email,
      password: parsed.data.currentPassword,
    });
    if (verifyRes.error) {
      res.status(401).json({ error: 'Kata sandi saat ini tidak sesuai.' });
      return;
    }
    const updRes = await admin.auth.admin.updateUserById(req.auth!.authUserId, {
      password: parsed.data.newPassword,
    });
    if (updRes.error) {
      res.status(400).json({ error: updRes.error.message });
      return;
    }
    await appendAuditLogDb(admin, {
      actorId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorRole: req.auth!.role,
      action: 'CHANGE_PASSWORD',
      entityType: 'USER',
      entityId: req.auth!.userId,
      summary: `Pengguna ${req.auth!.email} memperbarui kata sandi.`,
    });
    res.json({ ok: true, message: 'Kata sandi berhasil diperbarui.' });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.',
    });
  }
});

// Super Admin can preview any role view (server validates real profile.role === 'SUPER_ADMIN')
const switchRoleSchema = z.object({
  role: z.enum([
    'SUPER_ADMIN',
    'KEPALA_SEKOLAH',
    'ADMIN_SPMB',
    'BENDAHARA',
    'GURU_KELAS',
    'GURU_PENDAMPING',
    'ORANG_TUA',
  ]),
});

app.post('/api/auth/switch-role', requireAuth, async (req: AuthedRequest, res) => {
  if (req.auth?.role !== 'SUPER_ADMIN') {
    res.status(403).json({
      error: 'Hanya Super Admin yang dapat melakukan simulasi peran.',
    });
    return;
  }
  const parsed = switchRoleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Peran tidak valid.' });
    return;
  }
  const admin = requireSupabaseAdmin();
  const profRes = await admin
    .from('profiles')
    .select(
      'id, auth_user_id, username, email, full_name, role, teacher_id, parent_id, is_active, created_at, updated_at'
    )
    .eq('id', req.auth.userId)
    .maybeSingle();
  if (profRes.error || !profRes.data) {
    res.status(404).json({ error: 'Akun tidak ditemukan.' });
    return;
  }
  res.json({
    user: mapProfileRow(profRes.data as Parameters<typeof mapProfileRow>[0]),
    activeRole: parsed.data.role,
  });
});

// =========================================================================
// PROTECTED PRIVATE STORAGE ACCESS (SIGNED URL + OWNERSHIP CHECK)
// =========================================================================
app.get('/api/uploads/:fileName', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const fileName = String(req.params.fileName);
    if (!/^[a-zA-Z0-9._-]+$/.test(fileName)) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }
    const admin = requireSupabaseAdmin();
    const { db } = await loadFullDatabase(admin);

    // Find owning student either from portfolio item or student photo
    const port = db.portfolios.find(
      (p) => p.fileName === fileName || p.fileUrl.endsWith(`/${fileName}`)
    );
    const stuByPhoto = db.students.find(
      (s) => s.photoUrl && s.photoUrl.endsWith(`/${fileName}`)
    );
    const ownerStudentId = port?.studentId ?? stuByPhoto?.id;
    const rawRef = port?.fileUrl ?? stuByPhoto?.photoUrl;

    if (!ownerStudentId || !rawRef) {
      res.status(404).json({ error: 'File tidak ditemukan.' });
      return;
    }
    if (!canAccessStudent(db, req.auth!, ownerStudentId)) {
      res.status(403).json({ error: 'Anda tidak memiliki akses ke file ini.' });
      return;
    }
    const signedUrl = await createSignedUrlForRef(rawRef, 300);
    if (!signedUrl) {
      res.status(404).json({ error: 'Signed URL tidak dapat dibuat.' });
      return;
    }
    res.redirect(302, signedUrl);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal mengakses file.',
    });
  }
});

// =========================================================================
// WORKSPACE DATA (SOLELY FROM SUPABASE, STRICTLY ROLE-SCOPED)
// =========================================================================
app.get('/api/workspace', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const admin = requireSupabaseAdmin();
    const { db, users } = await loadFullDatabase(admin);
    const role = req.auth!.activeRole;
    const allowedIds = getAccessibleStudentIds(db, req.auth!);

    const filterByStudent = <T extends { studentId: string }>(items: T[]): T[] => {
      if (allowedIds === null) return items;
      return items.filter((item) => allowedIds.has(item.studentId));
    };

    // STRICT: Parents ONLY see PUBLISHED semester reports (never APPROVED/DRAFT/REVIEW)
    const semesterReports = filterByStudent(db.semesterReports).filter((r) => {
      if (role === 'ORANG_TUA') {
        return r.status === 'PUBLISHED';
      }
      return true;
    });

    // Sign private photos and portfolio evidence before sending to client
    await attachSignedUrls(db);

    const canManageSpmb =
      role === 'SUPER_ADMIN' || role === 'KEPALA_SEKOLAH' || role === 'ADMIN_SPMB';
    const isAdminSpmb = role === 'ADMIN_SPMB';
    const isBendahara = role === 'BENDAHARA';
    const isRestrictedNonAcademic = isAdminSpmb || isBendahara;
    const allowedClasses = getAccessibleClassIds(db, req.auth!);

    let spmbSummary: {
      tableReady: boolean;
      newCount: number;
      totalCount: number;
      observationCount: number;
      acceptedCount: number;
      byCampus: {
        PUSAT: { newCount: number; totalCount: number };
        CABANG_DUTA_BINTARO: { newCount: number; totalCount: number };
      };
    } | null = null;

    if (canManageSpmb) {
      const spmbRes = await admin.from('spmb_registrations').select('status, campus');
      if (spmbRes.error) {
        spmbSummary = {
          tableReady: false,
          newCount: 0,
          totalCount: 0,
          observationCount: 0,
          acceptedCount: 0,
          byCampus: {
            PUSAT: { newCount: 0, totalCount: 0 },
            CABANG_DUTA_BINTARO: { newCount: 0, totalCount: 0 },
          },
        };
      } else {
        const rows = (spmbRes.data ?? []) as Array<{ status?: string; campus?: string }>;
        const pusat = { newCount: 0, totalCount: 0 };
        const cabang = { newCount: 0, totalCount: 0 };
        let newCount = 0;
        let observationCount = 0;
        let acceptedCount = 0;
        for (const r of rows) {
          const st = String(r.status ?? '');
          const isNew = st === 'MENUNGGU';
          if (isNew) newCount++;
          if (st === 'OBSERVASI') observationCount++;
          if (st === 'DITERIMA' || st === 'SUDAH_JADI_MURID') acceptedCount++;
          const target = r.campus === 'CABANG_DUTA_BINTARO' ? cabang : pusat;
          target.totalCount++;
          if (isNew) target.newCount++;
        }
        spmbSummary = {
          tableReady: true,
          newCount,
          totalCount: rows.length,
          observationCount,
          acceptedCount,
          byCampus: { PUSAT: pusat, CABANG_DUTA_BINTARO: cabang },
        };
      }
    }

    // SPP finance data — STRICT:
    // - SUPER_ADMIN, KEPALA_SEKOLAH, BENDAHARA: full SPP data
    // - ORANG_TUA: own children only
    // - GURU_KELAS, GURU_PENDAMPING, ADMIN_SPMB: ZERO financial data
    const sppData = await loadSppDataForWorkspace(admin, {
      role,
      allowedStudentIds: allowedIds,
    });

    const visibleLessonPlans =
      isRestrictedNonAcademic || role === 'ORANG_TUA'
        ? []
        : (db.lessonPlans ?? []).filter((lp) => {
            if (allowedClasses === null) return true;
            return !lp.classId || allowedClasses.has(lp.classId);
          });

    const visibleNotifications = db.notifications.filter((n) => {
      if (role === 'SUPER_ADMIN' || role === 'KEPALA_SEKOLAH') return true;
      if (n.targetUserId && n.targetUserId === req.auth?.userId) return true;
      if (isAdminSpmb) {
        return n.targetRole === 'ADMIN_SPMB';
      }
      if (isBendahara) {
        return n.targetRole === 'BENDAHARA';
      }
      if (role === 'ORANG_TUA') {
        // STRICT: Only own child's notifications OR announcements without studentId
        if (n.studentId) {
          return Boolean(allowedIds?.has(n.studentId));
        }
        return !n.targetRole || n.targetRole === 'ORANG_TUA';
      }
      // Teachers
      if (n.studentId) {
        return Boolean(allowedIds?.has(n.studentId));
      }
      return !n.targetRole || n.targetRole === role;
    });

    // BENDAHARA receives ONLY minimal billing roster for students (no special notes / photos / DOB)
    const visibleStudents = isAdminSpmb
      ? []
      : isBendahara
        ? db.students.map((s) => ({
            id: s.id,
            studentNumber: s.studentNumber,
            classOrderNo: s.classOrderNo,
            fullName: s.fullName,
            nickname: s.nickname,
            birthPlace: '',
            birthDate: '',
            gender: '' as const,
            parentName: s.parentName,
            parentPhone: s.parentPhone,
            parentId: s.parentId ?? null,
            address: '',
            classId: s.classId,
            campus: s.campus,
            status: s.status,
            specialNote: '',
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          }))
        : allowedIds === null
          ? db.students
          : db.students.filter((s) => allowedIds.has(s.id));

    res.json({
      meta: db.meta,
      school: db.school,
      academicYears: db.academicYears,
      semesters: db.semesters,
      classes: db.classes,
      teachers: isRestrictedNonAcademic ? [] : db.teachers,
      parents: isRestrictedNonAcademic
        ? []
        : role === 'ORANG_TUA'
          ? db.parents.filter((p) => p.id === req.auth?.parentId)
          : db.parents,
      students: visibleStudents,
      domains: isRestrictedNonAcademic ? [] : db.domains,
      subdomains: isRestrictedNonAcademic ? [] : db.subdomains,
      indicators: isRestrictedNonAcademic ? [] : db.indicators,
      assessmentScales: isRestrictedNonAcademic ? [] : db.assessmentScales,
      baselineAssessments: isRestrictedNonAcademic ? [] : filterByStudent(db.baselineAssessments),
      summarySnapshots: isRestrictedNonAcademic ? [] : filterByStudent(db.summarySnapshots),
      dailyReports: isRestrictedNonAcademic ? [] : filterByStudent(db.dailyReports),
      attendanceSessions: isRestrictedNonAcademic
        ? []
        : allowedClasses === null
          ? db.attendanceSessions
          : db.attendanceSessions.filter((s) => allowedClasses.has(s.classId)),
      attendanceRecords: isRestrictedNonAcademic ? [] : filterByStudent(db.attendanceRecords),
      attendanceTablesReady: db.attendanceTablesReady ?? false,
      observations: isRestrictedNonAcademic ? [] : filterByStudent(db.observations),
      weeklyReports: isRestrictedNonAcademic ? [] : filterByStudent(db.weeklyReports),
      monthlyReports: isRestrictedNonAcademic ? [] : filterByStudent(db.monthlyReports),
      semesterReports: isRestrictedNonAcademic ? [] : semesterReports,
      portfolios: isRestrictedNonAcademic ? [] : filterByStudent(db.portfolios),
      developmentPlans: isRestrictedNonAcademic ? [] : filterByStudent(db.developmentPlans),
      parentFeedback: isRestrictedNonAcademic ? [] : filterByStudent(db.parentFeedback),
      hafalanRecords: isRestrictedNonAcademic ? [] : filterByStudent(db.hafalanRecords),
      mutabaahLogs: isRestrictedNonAcademic ? [] : filterByStudent(db.mutabaahLogs),
      leaveRequests: isRestrictedNonAcademic ? [] : filterByStudent(db.leaveRequests),
      parentMessages: isRestrictedNonAcademic ? [] : filterByStudent(db.parentMessages),
      parentHubTablesReady: db.parentHubTablesReady ?? false,
      lessonPlans: visibleLessonPlans,
      lessonPlansReady: db.lessonPlansReady ?? false,
      spmbSummary,
      sppTablesReady: sppData.ready,
      sppFeeTypes: sppData.feeTypes,
      sppInvoices: sppData.invoices,
      sppStatusLogs: sppData.statusLogs,
      sppSummary: sppData.summary,
      notifications: visibleNotifications,
      auditLogs:
        role === 'SUPER_ADMIN' || role === 'KEPALA_SEKOLAH'
          ? db.auditLogs.slice(0, 120)
          : role === 'BENDAHARA'
            ? db.auditLogs.filter((l) => l.entityType.startsWith('SPP')).slice(0, 120)
            : [],
      users:
        role === 'SUPER_ADMIN' || role === 'KEPALA_SEKOLAH' ? users : [],
      activeRole: role,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal memuat data dari Supabase.',
    });
  }
});

// =========================================================================
// SCHOOL, ACADEMIC YEAR & SEMESTER SETTINGS
// =========================================================================
const schoolUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  tagline: z.string().trim().max(200).optional().default(''),
  address: z.string().trim().max(400).optional().default(''),
  phone: z.string().trim().max(60).optional().default(''),
  email: z.string().trim().max(160).optional().default(''),
  principalName: z.string().trim().max(160).optional().default(''),
  npsn: z.string().trim().max(40).optional().default(''),
  institutionIdentity: z.string().trim().max(200).optional().default(''),
  logoDataUrl: z.string().optional(),
});

app.put(
  '/api/school',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthedRequest, res) => {
    const parsed = schoolUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data identitas lembaga tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const cur = await admin.from('schools').select('*').limit(1).maybeSingle();
      const schoolId = cur.data?.id ? String(cur.data.id) : 'school-haisya';
      let logoUrl = cur.data?.logo_url ? String(cur.data.logo_url) : DEFAULT_SCHOOL_LOGO;
      if (parsed.data.logoDataUrl) {
        logoUrl = await uploadPublicSchoolLogo(parsed.data.logoDataUrl, 'logo-sekolah');
      }
      const upd = await admin
        .from('schools')
        .upsert({
          id: schoolId,
          name: parsed.data.name,
          tagline: parsed.data.tagline,
          address: parsed.data.address,
          phone: parsed.data.phone,
          email: parsed.data.email,
          principal_name:
            parsed.data.principalName.trim() || DEFAULT_PRINCIPAL_NAME,
          npsn: parsed.data.npsn,
          institution_identity: parsed.data.institutionIdentity,
          logo_url: logoUrl,
        })
        .select('*')
        .single();
      assertDbOk('schools', upd);
      invalidateBootstrapCache();

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'UPDATE_SCHOOL',
        entityType: 'SCHOOL',
        entityId: schoolId,
        summary: `Identitas lembaga diperbarui (${parsed.data.name}).`,
      });
      res.json({
        id: upd.data.id,
        name: upd.data.name,
        tagline: upd.data.tagline,
        logoUrl: upd.data.logo_url,
        address: upd.data.address,
        phone: upd.data.phone,
        email: upd.data.email,
        principalName: upd.data.principal_name,
        npsn: upd.data.npsn,
        institutionIdentity: upd.data.institution_identity,
        updatedAt: upd.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui identitas lembaga.',
      });
    }
  }
);

app.post(
  '/api/semesters',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      academicYearName: z.string().trim().min(4).max(30),
      semesterName: z.string().trim().min(2).max(60),
      code: z.enum(['GANJIL', 'GENAP']),
      periodLabel: z.string().trim().max(100),
      reportDate: z.string().trim().max(30),
      setActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data tahun ajaran / semester tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const schoolRes = await admin.from('schools').select('id').limit(1).maybeSingle();
      const schoolId = schoolRes.data?.id ? String(schoolRes.data.id) : 'school-haisya';

      let ayRes = await admin
        .from('academic_years')
        .select('*')
        .eq('name', parsed.data.academicYearName)
        .maybeSingle();
      let ayId: string;
      if (!ayRes.data) {
        if (parsed.data.setActive) {
          await admin.from('academic_years').update({ is_active: false }).neq('id', '');
        }
        ayId = makeId('ay');
        ayRes = await admin
          .from('academic_years')
          .insert({
            id: ayId,
            school_id: schoolId,
            name: parsed.data.academicYearName,
            is_active: Boolean(parsed.data.setActive),
          })
          .select('*')
          .single();
        assertDbOk('academic_years', ayRes);
      } else {
        ayId = String(ayRes.data.id);
        if (parsed.data.setActive) {
          await admin.from('academic_years').update({ is_active: false }).neq('id', ayId);
          await admin.from('academic_years').update({ is_active: true }).eq('id', ayId);
        }
      }

      if (parsed.data.setActive) {
        await admin
          .from('semesters')
          .update({ is_active: false, status: 'ARSIP' })
          .neq('id', '');
      }
      const semId = makeId('sem');
      const semRes = await admin
        .from('semesters')
        .insert({
          id: semId,
          academic_year_id: ayId,
          name: parsed.data.semesterName,
          code: parsed.data.code,
          period_label: parsed.data.periodLabel,
          is_active: Boolean(parsed.data.setActive),
          status: parsed.data.setActive ? 'AKTIF' : 'ARSIP',
          report_date: parsed.data.reportDate || null,
        })
        .select('*')
        .single();
      assertDbOk('semesters', semRes);

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'CREATE_SEMESTER',
        entityType: 'SEMESTER',
        entityId: semId,
        summary: `Semester ditambahkan: ${parsed.data.academicYearName} - ${parsed.data.semesterName}.`,
      });
      res.status(201).json({ academicYear: ayRes.data, semester: semRes.data });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal membuat semester.',
      });
    }
  }
);

// =========================================================================
// USERS & RBAC MANAGEMENT (SUPER ADMIN, SUPABASE AUTH + PROFILES)
// =========================================================================
const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  username: z.string().trim().min(3).max(60).optional(),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(128),
  role: z.enum([
    'SUPER_ADMIN',
    'KEPALA_SEKOLAH',
    'ADMIN_SPMB',
    'BENDAHARA',
    'GURU_KELAS',
    'GURU_PENDAMPING',
    'ORANG_TUA',
  ]),
  teacherId: z.string().nullable().optional(),
  studentIds: z.array(z.string()).optional(),
  phone: z.string().trim().max(40).optional(),
});

app.post(
  '/api/users',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthedRequest, res) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: `Data pengguna tidak valid (kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter).`,
      });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const email = parsed.data.email.toLowerCase();

      const authRes = await admin.auth.admin.createUser({
        email,
        password: parsed.data.password,
        email_confirm: true,
        user_metadata: { full_name: parsed.data.fullName },
      });
      if (authRes.error || !authRes.data.user) {
        res.status(409).json({
          error: authRes.error?.message ?? 'Email sudah terdaftar atau tidak valid.',
        });
        return;
      }

      let parentId: string | null = null;
      if (parsed.data.role === 'ORANG_TUA') {
        parentId = makeId('par');
        const parRes = await admin.from('parents').insert({
          id: parentId,
          full_name: parsed.data.fullName,
          phone: parsed.data.phone ?? '',
          email,
          address: '',
        });
        assertDbOk('parents', parRes);

        const stuIds = parsed.data.studentIds ?? [];
        if (stuIds.length > 0) {
          await admin
            .from('students')
            .update({ parent_id: parentId, parent_name: parsed.data.fullName })
            .in('id', stuIds);
        }
      }

      const profileId = makeId('usr');
      const insRes = await admin
        .from('profiles')
        .insert({
          id: profileId,
          auth_user_id: authRes.data.user.id,
          username: parsed.data.username ? parsed.data.username.toLowerCase() : null,
          email,
          full_name: parsed.data.fullName,
          role: parsed.data.role as UserRole,
          teacher_id: parsed.data.teacherId ?? null,
          parent_id: parentId,
          is_active: true,
        })
        .select('*')
        .single();

      if (insRes.error) {
        await admin.auth.admin.deleteUser(authRes.data.user.id);
        throw new Error(`Gagal menyimpan profil: ${insRes.error.message}`);
      }

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'CREATE_USER',
        entityType: 'USER',
        entityId: profileId,
        summary: `Pengguna baru ditambahkan: ${parsed.data.fullName} (${parsed.data.role}).`,
      });
      res
        .status(201)
        .json(mapProfileRow(insRes.data as Parameters<typeof mapProfileRow>[0]));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal membuat akun pengguna.',
      });
    }
  }
);

app.put(
  '/api/users/:id/toggle',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const targetId = String(req.params.id);
      if (targetId === req.auth!.userId) {
        res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
        return;
      }
      const cur = await admin
        .from('profiles')
        .select('*')
        .eq('id', targetId)
        .maybeSingle();
      if (cur.error || !cur.data) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      const nextActive = !cur.data.is_active;
      const upd = await admin
        .from('profiles')
        .update({ is_active: nextActive })
        .eq('id', targetId)
        .select('*')
        .single();
      assertDbOk('profiles', upd);

      // Ban/unban in Supabase Auth
      await admin.auth.admin.updateUserById(String(cur.data.auth_user_id), {
        ban_duration: nextActive ? 'none' : '876000h',
      });

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: nextActive ? 'ENABLE_USER' : 'DISABLE_USER',
        entityType: 'USER',
        entityId: targetId,
        summary: `Akun ${cur.data.email} ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
      });
      res.json(mapProfileRow(upd.data as Parameters<typeof mapProfileRow>[0]));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengubah status akun.',
      });
    }
  }
);

// Super Admin resets another user's password (min 10 chars)
app.put(
  '/api/users/:id/reset-password',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      newPassword: z.string().min(MIN_PASSWORD_LENGTH).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.`,
      });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const targetId = String(req.params.id);
      const cur = await admin
        .from('profiles')
        .select('id, auth_user_id, email')
        .eq('id', targetId)
        .maybeSingle();
      if (cur.error || !cur.data) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      const updRes = await admin.auth.admin.updateUserById(
        String(cur.data.auth_user_id),
        { password: parsed.data.newPassword }
      );
      if (updRes.error) {
        res.status(400).json({ error: updRes.error.message });
        return;
      }
      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'RESET_PASSWORD',
        entityType: 'USER',
        entityId: targetId,
        summary: `Kata sandi direset oleh Super Admin untuk ${cur.data.email}.`,
      });
      res.json({ ok: true, message: `Kata sandi untuk ${cur.data.email} berhasil direset.` });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mereset kata sandi.',
      });
    }
  }
);

// =========================================================================
// CLASSES CRUD
// =========================================================================
const classSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phase: z.string().trim().max(60).default('Fondasi'),
  campus: z.enum(['PUSAT', 'CABANG_DUTA_BINTARO']).optional().default('PUSAT'),
  academicYearId: z.string().min(1),
  homeroomTeacherId: z.string().nullable().optional(),
  assistantTeacherIds: z.array(z.string()).optional().default([]),
  ageGroup: z.string().trim().max(40).optional().default(''),
  description: z.string().trim().max(400).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

async function syncClassTeachers(
  admin: NonNullable<ReturnType<typeof getSupabaseAdminClient>>,
  classId: string,
  homeroomTeacherId: string | null,
  assistantTeacherIds: string[]
) {
  await admin.from('class_teachers').delete().eq('class_id', classId);
  const rows: { class_id: string; teacher_id: string; assignment_role: string }[] = [];
  const seen = new Set<string>();
  if (homeroomTeacherId) {
    rows.push({
      class_id: classId,
      teacher_id: homeroomTeacherId,
      assignment_role: 'WALI_KELAS',
    });
    seen.add(homeroomTeacherId);
  }
  for (const tid of assistantTeacherIds) {
    if (!tid || seen.has(tid)) continue;
    rows.push({ class_id: classId, teacher_id: tid, assignment_role: 'PENDAMPING' });
    seen.add(tid);
  }
  if (rows.length > 0) {
    await admin.from('class_teachers').insert(rows);
  }
}

app.post(
  '/api/classes',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  async (req: AuthedRequest, res) => {
    const parsed = classSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data kelas tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const id = makeId('cls');
      const baseClassRow = {
        id,
        academic_year_id: parsed.data.academicYearId,
        homeroom_teacher_id: parsed.data.homeroomTeacherId ?? null,
        name: parsed.data.name,
        phase: parsed.data.phase,
        age_group: parsed.data.ageGroup,
        description: parsed.data.description,
        is_active: parsed.data.isActive,
      };
      let ins = await admin
        .from('classes')
        .insert({ ...baseClassRow, campus: parsed.data.campus })
        .select('*')
        .single();
      if (ins.error && /column .*campus/i.test(ins.error.message)) {
        ins = await admin.from('classes').insert(baseClassRow).select('*').single();
      }
      assertDbOk('classes', ins);
      await syncClassTeachers(
        admin,
        id,
        parsed.data.homeroomTeacherId ?? null,
        parsed.data.assistantTeacherIds
      );
      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'CREATE_CLASS',
        entityType: 'CLASS',
        entityId: id,
        summary: `Kelas baru dibuat: ${parsed.data.name}.`,
      });
      res.status(201).json({
        id,
        ...parsed.data,
        homeroomTeacherId: parsed.data.homeroomTeacherId ?? null,
        createdAt: ins.data.created_at,
        updatedAt: ins.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal membuat kelas.',
      });
    }
  }
);

app.put(
  '/api/classes/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  async (req: AuthedRequest, res) => {
    const parsed = classSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data kelas tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const id = String(req.params.id);
      const baseClassUpd = {
        academic_year_id: parsed.data.academicYearId,
        homeroom_teacher_id: parsed.data.homeroomTeacherId ?? null,
        name: parsed.data.name,
        phase: parsed.data.phase,
        age_group: parsed.data.ageGroup,
        description: parsed.data.description,
        is_active: parsed.data.isActive,
      };
      let upd = await admin
        .from('classes')
        .update({ ...baseClassUpd, campus: parsed.data.campus })
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (upd.error && /column .*campus/i.test(upd.error.message)) {
        upd = await admin
          .from('classes')
          .update(baseClassUpd)
          .eq('id', id)
          .select('*')
          .maybeSingle();
      }
      assertDbOk('classes', upd);
      if (!upd.data) {
        res.status(404).json({ error: 'Kelas tidak ditemukan.' });
        return;
      }
      await syncClassTeachers(
        admin,
        id,
        parsed.data.homeroomTeacherId ?? null,
        parsed.data.assistantTeacherIds
      );
      res.json({
        id,
        ...parsed.data,
        homeroomTeacherId: parsed.data.homeroomTeacherId ?? null,
        createdAt: upd.data.created_at,
        updatedAt: upd.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui kelas.',
      });
    }
  }
);

// =========================================================================
// TEACHERS CRUD
// =========================================================================
const teacherSchema = z.object({
  employeeCode: z.string().trim().max(40).optional().default(''),
  fullName: z.string().trim().min(2).max(140),
  identityNumber: z.string().trim().max(60).optional().default(''),
  position: z.string().trim().max(100).optional().default('Guru Kelas'),
  phone: z.string().trim().max(40).optional().default(''),
  email: z.string().trim().max(140).optional().default(''),
  assignedClassIds: z.array(z.string()).optional().default([]),
  isActive: z.boolean().optional().default(true),
  photoDataUrl: z.string().optional(),
});

app.post(
  '/api/teachers',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  async (req: AuthedRequest, res) => {
    const parsed = teacherSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data guru tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const id = makeId('tch');
      let photoUrl = '';
      if (parsed.data.photoDataUrl) {
        const up = await uploadPrivateImage(
          STORAGE_BUCKETS.STUDENT_PHOTOS,
          `teacher-${id}`,
          parsed.data.photoDataUrl,
          'guru'
        );
        photoUrl = up.storageRef;
      }
      const ins = await admin
        .from('teachers')
        .insert({
          id,
          employee_code: parsed.data.employeeCode || id,
          full_name: parsed.data.fullName,
          photo_url: photoUrl,
          identity_number: parsed.data.identityNumber,
          position: parsed.data.position,
          phone: parsed.data.phone,
          email: parsed.data.email,
          is_active: parsed.data.isActive,
        })
        .select('*')
        .single();
      assertDbOk('teachers', ins);

      if (parsed.data.assignedClassIds.length > 0) {
        await admin.from('class_teachers').upsert(
          parsed.data.assignedClassIds.map((cid) => ({
            class_id: cid,
            teacher_id: id,
            assignment_role: 'PENDAMPING',
          }))
        );
      }

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'CREATE_TEACHER',
        entityType: 'TEACHER',
        entityId: id,
        summary: `Data guru ditambahkan: ${parsed.data.fullName}.`,
      });
      res.status(201).json({
        id,
        employeeCode: ins.data.employee_code,
        fullName: ins.data.full_name,
        identityNumber: ins.data.identity_number,
        position: ins.data.position,
        phone: ins.data.phone,
        email: ins.data.email,
        assignedClassIds: parsed.data.assignedClassIds,
        isActive: ins.data.is_active,
        createdAt: ins.data.created_at,
        updatedAt: ins.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menambah guru.',
      });
    }
  }
);

app.put(
  '/api/teachers/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  async (req: AuthedRequest, res) => {
    const parsed = teacherSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data guru tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const id = String(req.params.id);
      const existing = await admin
        .from('teachers')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (existing.error || !existing.data) {
        res.status(404).json({ error: 'Data guru tidak ditemukan.' });
        return;
      }
      let photoUrl = String(existing.data.photo_url ?? '');
      if (parsed.data.photoDataUrl) {
        const up = await uploadPrivateImage(
          STORAGE_BUCKETS.STUDENT_PHOTOS,
          `teacher-${id}`,
          parsed.data.photoDataUrl,
          'guru'
        );
        photoUrl = up.storageRef;
      }
      const upd = await admin
        .from('teachers')
        .update({
          employee_code: parsed.data.employeeCode || existing.data.employee_code,
          full_name: parsed.data.fullName,
          photo_url: photoUrl,
          identity_number: parsed.data.identityNumber,
          position: parsed.data.position,
          phone: parsed.data.phone,
          email: parsed.data.email,
          is_active: parsed.data.isActive,
        })
        .eq('id', id)
        .select('*')
        .single();
      assertDbOk('teachers', upd);

      // Sync class_teachers rows
      await admin.from('class_teachers').delete().eq('teacher_id', id);
      if (parsed.data.assignedClassIds.length > 0) {
        await admin.from('class_teachers').insert(
          parsed.data.assignedClassIds.map((cid) => ({
            class_id: cid,
            teacher_id: id,
            assignment_role: 'PENDAMPING',
          }))
        );
      }

      res.json({
        id,
        employeeCode: upd.data.employee_code,
        fullName: upd.data.full_name,
        identityNumber: upd.data.identity_number,
        position: upd.data.position,
        phone: upd.data.phone,
        email: upd.data.email,
        assignedClassIds: parsed.data.assignedClassIds,
        isActive: upd.data.is_active,
        createdAt: upd.data.created_at,
        updatedAt: upd.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui guru.',
      });
    }
  }
);

// =========================================================================
// STUDENTS CRUD (STRICT canAccessStudent & canAccessClass + SUPER ADMIN DELETE)
// =========================================================================
const studentSchema = z.object({
  studentNumber: z.string().trim().max(50).optional().default(''),
  fullName: z.string().trim().min(2).max(160),
  nickname: z.string().trim().max(60).optional().default(''),
  birthPlace: z.string().trim().max(100).optional().default(''),
  birthDate: z.string().trim().max(30).optional().default(''),
  gender: z.enum(['L', 'P', '']).optional().default(''),
  parentName: z.string().trim().max(140).optional().default(''),
  parentPhone: z.string().trim().max(50).optional().default(''),
  address: z.string().trim().max(400).optional().default(''),
  classId: z.string().min(1),
  campus: z.enum(['PUSAT', 'CABANG_DUTA_BINTARO']).optional(),
  status: z.enum(['AKTIF', 'LULUS', 'PINDAH', 'CUTI']).optional().default('AKTIF'),
  specialNote: z.string().trim().max(400).optional().default(''),
  photoDataUrl: z.string().optional(),
});

app.post(
  '/api/students',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data peserta didik tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);

      // Verify target class access
      if (!canAccessClass(db, req.auth!, parsed.data.classId)) {
        res.status(403).json({
          error: 'Anda tidak memiliki akses untuk menambah siswa pada kelas ini.',
        });
        return;
      }

      const id = makeId('stu');
      let photoStorageRef = '';
      let signedPhotoUrl: string | undefined;
      if (parsed.data.photoDataUrl) {
        const up = await uploadPrivateImage(
          STORAGE_BUCKETS.STUDENT_PHOTOS,
          id,
          parsed.data.photoDataUrl,
          'siswa'
        );
        photoStorageRef = up.storageRef;
        signedPhotoUrl = up.signedUrl;
      }

      const classOrderNo =
        db.students.filter((s) => s.classId === parsed.data.classId).length + 1;
      const studentNumber =
        parsed.data.studentNumber ||
        `HYS-${new Date().getFullYear()}-${String(db.students.length + 1).padStart(3, '0')}`;
      const nickname =
        parsed.data.nickname || parsed.data.fullName.split(' ')[0] || parsed.data.fullName;

      const targetClassObj = db.classes.find((c) => c.id === parsed.data.classId);
      const resolvedCampus = parsed.data.campus ?? targetClassObj?.campus ?? 'PUSAT';
      const baseStuRow = {
        id,
        student_number: studentNumber,
        class_id: parsed.data.classId,
        parent_id: null,
        class_order_no: classOrderNo,
        full_name: parsed.data.fullName,
        nickname,
        photo_url: photoStorageRef,
        birth_place: parsed.data.birthPlace,
        birth_date: parsed.data.birthDate || null,
        gender: parsed.data.gender,
        parent_name: parsed.data.parentName,
        parent_phone: parsed.data.parentPhone,
        address: parsed.data.address,
        status: parsed.data.status,
        special_note: parsed.data.specialNote,
      };
      let ins = await admin
        .from('students')
        .insert({ ...baseStuRow, campus: resolvedCampus })
        .select('*')
        .single();
      if (ins.error && /column .*campus/i.test(ins.error.message)) {
        ins = await admin.from('students').insert(baseStuRow).select('*').single();
      }
      assertDbOk('students', ins);
      invalidateBootstrapCache();

      const activeSem = db.semesters.find((s) => s.isActive) ?? db.semesters[0];
      if (activeSem) {
        const initRep = await admin.from('semester_reports').upsert(
          {
            id: makeId('rep'),
            student_id: id,
            class_id: parsed.data.classId,
            semester_id: activeSem.id,
            version: 1,
            status: 'DRAFT',
          },
          { onConflict: 'student_id,semester_id', ignoreDuplicates: true }
        );
        if (initRep.error) {
          console.warn('[students] Gagal membuat draf raport awal:', initRep.error.message);
        }
      }

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'CREATE_STUDENT',
        entityType: 'STUDENT',
        entityId: id,
        summary: `Peserta didik ditambahkan: ${parsed.data.fullName}.`,
      });

      res.status(201).json({
        id,
        studentNumber,
        classOrderNo,
        fullName: parsed.data.fullName,
        nickname,
        photoUrl: signedPhotoUrl,
        birthPlace: parsed.data.birthPlace,
        birthDate: parsed.data.birthDate,
        gender: parsed.data.gender,
        parentName: parsed.data.parentName,
        parentPhone: parsed.data.parentPhone,
        parentId: null,
        address: parsed.data.address,
        classId: parsed.data.classId,
        status: parsed.data.status,
        specialNote: parsed.data.specialNote,
        createdAt: ins.data.created_at,
        updatedAt: ins.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menambah peserta didik.',
      });
    }
  }
);

app.put(
  '/api/students/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data peserta didik tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const student = await resolveStudentOrError(
        db,
        req.auth!,
        String(req.params.id),
        res
      );
      if (!student) return;

      // Verify BOTH current class AND target class access
      if (
        !canAccessClass(db, req.auth!, student.classId) ||
        !canAccessClass(db, req.auth!, parsed.data.classId)
      ) {
        res.status(403).json({
          error: 'Anda tidak memiliki izin memindahkan atau mengubah siswa di kelas tujuan ini.',
        });
        return;
      }

      const rawStu = await admin
        .from('students')
        .select('photo_url')
        .eq('id', student.id)
        .single();
      let photoStorageRef = String(rawStu.data?.photo_url ?? '');
      let signedPhotoUrl: string | undefined;
      if (parsed.data.photoDataUrl) {
        const up = await uploadPrivateImage(
          STORAGE_BUCKETS.STUDENT_PHOTOS,
          student.id,
          parsed.data.photoDataUrl,
          'siswa'
        );
        photoStorageRef = up.storageRef;
        signedPhotoUrl = up.signedUrl;
      }

      const targetClassObj = db.classes.find((c) => c.id === parsed.data.classId);
      const resolvedCampus = parsed.data.campus ?? targetClassObj?.campus ?? student.campus ?? 'PUSAT';
      const baseStuUpd = {
        student_number: parsed.data.studentNumber || student.studentNumber,
        full_name: parsed.data.fullName,
        nickname: parsed.data.nickname || student.nickname,
        photo_url: photoStorageRef,
        birth_place: parsed.data.birthPlace,
        birth_date: parsed.data.birthDate || null,
        gender: parsed.data.gender,
        parent_name: parsed.data.parentName,
        parent_phone: parsed.data.parentPhone,
        address: parsed.data.address,
        class_id: parsed.data.classId,
        status: parsed.data.status,
        special_note: parsed.data.specialNote,
      };
      let upd = await admin
        .from('students')
        .update({ ...baseStuUpd, campus: resolvedCampus })
        .eq('id', student.id)
        .select('*')
        .single();
      if (upd.error && /column .*campus/i.test(upd.error.message)) {
        upd = await admin
          .from('students')
          .update(baseStuUpd)
          .eq('id', student.id)
          .select('*')
          .single();
      }
      assertDbOk('students', upd);

      if (!signedPhotoUrl && photoStorageRef.startsWith('storage://')) {
        signedPhotoUrl = (await createSignedUrlForRef(photoStorageRef, 3600)) ?? undefined;
      }

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'UPDATE_STUDENT',
        entityType: 'STUDENT',
        entityId: student.id,
        summary: `Data peserta didik diperbarui: ${parsed.data.fullName}.`,
      });

      res.json({
        ...student,
        ...parsed.data,
        photoUrl: signedPhotoUrl,
        updatedAt: upd.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui peserta didik.',
      });
    }
  }
);

// Delete student + cascade + private Storage cleanup (SUPER_ADMIN ONLY)
app.delete(
  '/api/students/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const studentId = String(req.params.id);
      const result = await deleteStudentAndAssets(admin, studentId);
      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'DELETE_STUDENT',
        entityType: 'STUDENT',
        entityId: studentId,
        summary: `Peserta didik dihapus permanen oleh Super Admin: ${result.studentName} (${result.deletedFiles} file Storage dibersihkan).`,
      });
      invalidateBootstrapCache();
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus peserta didik.',
      });
    }
  }
);

// =========================================================================
// INDICATORS & CURRICULUM CRUD (SUPER ADMIN)
// =========================================================================
const indicatorSchema = z.object({
  domainId: z.string().min(1),
  subdomainId: z.string().min(1),
  code: z.string().trim().min(2).max(20),
  title: z.string().trim().min(3).max(240),
  learningObjective: z.string().trim().max(400).optional().default(''),
  successCriteria: z.string().trim().max(400).optional().default(''),
  scaleType: z.enum(['UMUM', 'BTQ']),
  isActive: z.boolean().optional().default(true),
});

app.put(
  '/api/indicators/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthedRequest, res) => {
    const parsed = indicatorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data indikator tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const id = String(req.params.id);
      const upd = await admin
        .from('indicators')
        .update({
          domain_id: parsed.data.domainId,
          subdomain_id: parsed.data.subdomainId,
          code: parsed.data.code,
          title: parsed.data.title,
          learning_objective: parsed.data.learningObjective,
          success_criteria: parsed.data.successCriteria,
          scale_type: parsed.data.scaleType,
          is_active: parsed.data.isActive,
        })
        .eq('id', id)
        .select('*')
        .maybeSingle();
      assertDbOk('indicators', upd);
      invalidateBootstrapCache();
      if (!upd.data) {
        res.status(404).json({ error: 'Indikator tidak ditemukan.' });
        return;
      }
      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'UPDATE_INDICATOR',
        entityType: 'INDICATOR',
        entityId: id,
        summary: `Indikator diperbarui: ${parsed.data.code} — ${parsed.data.title}.`,
      });
      res.json(upd.data);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui indikator.',
      });
    }
  }
);

app.post(
  '/api/indicators',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthedRequest, res) => {
    const parsed = indicatorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data indikator baru tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const countRes = await admin.from('indicators').select('id', { count: 'exact' }).limit(1);
      const id = makeId('ind');
      const ins = await admin
        .from('indicators')
        .insert({
          id,
          domain_id: parsed.data.domainId,
          subdomain_id: parsed.data.subdomainId,
          code: parsed.data.code,
          original_header: parsed.data.title.toUpperCase(),
          source_column_index: 999,
          title: parsed.data.title,
          learning_objective: parsed.data.learningObjective,
          success_criteria: parsed.data.successCriteria,
          scale_type: parsed.data.scaleType,
          sort_order: (countRes.count ?? 92) + 1,
          is_active: parsed.data.isActive,
        })
        .select('*')
        .single();
      assertDbOk('indicators', ins);
      invalidateBootstrapCache();
      res.status(201).json(ins.data);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menambah indikator.',
      });
    }
  }
);

// Update baseline assessment cell (STRICT canAccessStudent)
app.put(
  '/api/baseline-assessments',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      studentId: z.string().min(1),
      semesterId: z.string().min(1),
      indicatorId: z.string().min(1),
      value: z.string().trim().max(40),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input penilaian tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const student = await resolveStudentOrError(
        db,
        req.auth!,
        parsed.data.studentId,
        res
      );
      if (!student) return;

      const indicator = db.indicators.find((i) => i.id === parsed.data.indicatorId);
      if (!indicator) {
        res.status(404).json({ error: 'Indikator tidak ditemukan.' });
        return;
      }
      const scaleType: AssessmentScaleType = indicator.scaleType;
      const norm =
        scaleType === 'BTQ'
          ? normalizeBtqValue(parsed.data.value)
          : normalizeGeneralValue(parsed.data.value);
      if (norm.warningFlag && parsed.data.value !== '') {
        res.status(400).json({
          error: `Nilai harus sesuai skala ${scaleType === 'BTQ' ? 'BTQ (MAQBUL, JAYYID, J. JIDDAN, MUMTAZ)' : 'Umum (BB, MB, BSH, BSB)'}.`,
        });
        return;
      }

      const existing = db.baselineAssessments.find(
        (b) =>
          b.studentId === student.id &&
          b.semesterId === parsed.data.semesterId &&
          b.indicatorId === parsed.data.indicatorId
      );
      const rowId = existing?.id ?? makeId('base');
      const up = await admin
        .from('baseline_assessments')
        .upsert(
          {
            id: rowId,
            student_id: student.id,
            semester_id: parsed.data.semesterId,
            indicator_id: parsed.data.indicatorId,
            raw_value: norm.normalized,
            normalized_value: norm.normalized,
            scale_type: scaleType,
            raw_btq_value: scaleType === 'BTQ' ? norm.normalized : null,
            warning_flag: null,
          },
          { onConflict: 'student_id,semester_id,indicator_id' }
        )
        .select('*')
        .single();
      assertDbOk('baseline_assessments', up);
      res.status(existing ? 200 : 201).json({
        id: up.data.id,
        studentId: up.data.student_id,
        semesterId: up.data.semester_id,
        indicatorId: up.data.indicator_id,
        rawValue: up.data.raw_value,
        normalizedValue: up.data.normalized_value,
        scaleType: up.data.scale_type,
        rawBtqValue: up.data.raw_btq_value ?? undefined,
        updatedAt: up.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan nilai.',
      });
    }
  }
);

// =========================================================================
// DAILY REPORTS & INDICATOR OBSERVATIONS (STRICT canAccessStudent & classId)
// =========================================================================
const dailyReportSchema = z.object({
  id: z.string().optional(),
  date: z.string().min(8),
  studentId: z.string().min(1),
  classId: z.string().min(1),
  semesterId: z.string().min(1),
  attendance: z.enum(['HADIR', 'IZIN', 'SAKIT', 'ALPA']),
  condition: z.string().max(300).optional().default(''),
  learningActivity: z.string().max(1200).optional().default(''),
  worshipActivity: z.string().max(800).optional().default(''),
  socialInteraction: z.string().max(800).optional().default(''),
  independence: z.string().max(800).optional().default(''),
  mealStatus: z.string().max(400).optional().default(''),
  restStatus: z.string().max(400).optional().default(''),
  behavior: z.string().max(800).optional().default(''),
  teacherNotes: z.string().max(1200).optional().default(''),
  status: z.enum(['DRAFT', 'SAVED']).optional().default('SAVED'),
});

app.post(
  '/api/daily-reports',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    const parsed = dailyReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data laporan harian belum lengkap.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);

      if (parsed.data.id) {
        const old = db.dailyReports.find((r) => r.id === parsed.data.id);
        if (!old) {
          res.status(404).json({ error: 'Laporan harian tidak ditemukan.' });
          return;
        }
        if (
          !canAccessStudent(db, req.auth!, old.studentId) ||
          !canAccessClass(db, req.auth!, old.classId)
        ) {
          res.status(403).json({ error: 'Tidak memiliki akses mengubah laporan ini.' });
          return;
        }
      }

      if (
        !canAccessStudent(db, req.auth!, parsed.data.studentId) ||
        !canAccessClass(db, req.auth!, parsed.data.classId)
      ) {
        res.status(403).json({
          error: 'Anda tidak memiliki akses pada siswa atau kelas tujuan ini.',
        });
        return;
      }

      const id = parsed.data.id ?? makeId('dly');
      const row = {
        id,
        report_date: parsed.data.date,
        student_id: parsed.data.studentId,
        class_id: parsed.data.classId,
        teacher_id: req.auth!.teacherId ?? null,
        semester_id: parsed.data.semesterId,
        attendance: parsed.data.attendance,
        condition: parsed.data.condition,
        learning_activity: parsed.data.learningActivity,
        worship_activity: parsed.data.worshipActivity,
        social_interaction: parsed.data.socialInteraction,
        independence: parsed.data.independence,
        meal_status: parsed.data.mealStatus,
        rest_status: parsed.data.restStatus,
        behavior: parsed.data.behavior,
        teacher_notes: parsed.data.teacherNotes,
        status: parsed.data.status,
      };
      const up = await admin.from('daily_reports').upsert(row).select('*').single();
      assertDbOk('daily_reports', up);

      // Keep daily_attendance synced when normalized table exists
      if (db.attendanceTablesReady) {
        const attId = `att_${parsed.data.studentId}_${parsed.data.date}`;
        const existingAtt = db.attendanceRecords.find(
          (a) => a.studentId === parsed.data.studentId && a.date === parsed.data.date
        );
        await admin.from('daily_attendance').upsert({
          id: existingAtt?.id ?? attId,
          student_id: parsed.data.studentId,
          class_id: parsed.data.classId,
          semester_id: parsed.data.semesterId,
          attendance_date: parsed.data.date,
          status: parsed.data.attendance,
          check_in_time: existingAtt?.checkInTime ?? '',
          note: existingAtt?.note ?? '',
          source: 'TEACHER',
          confirmed_by: existingAtt?.confirmedBy ?? req.auth!.userId,
          confirmed_by_name: existingAtt?.confirmedByName || req.auth!.fullName,
          confirmed_at: existingAtt?.confirmedAt ?? new Date().toISOString(),
        });
      }

      if (!parsed.data.id) {
        await appendAuditLogDb(admin, {
          actorId: req.auth!.userId,
          actorName: req.auth!.fullName,
          actorRole: req.auth!.activeRole,
          action: 'CREATE_DAILY_REPORT',
          entityType: 'DAILY_REPORT',
          entityId: id,
          summary: `Laporan harian dicatat untuk siswa ${parsed.data.studentId} tanggal ${parsed.data.date}.`,
        });
      }
      res.status(parsed.data.id ? 200 : 201).json({
        ...parsed.data,
        id,
        teacherId: req.auth!.teacherId ?? '',
        createdAt: up.data.created_at,
        updatedAt: up.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan laporan harian.',
      });
    }
  }
);

// =========================================================================
// DAILY ATTENDANCE (BATCH PER CLASS, CONFIRMATION & PARENT PRE-INFO)
// =========================================================================
const attendanceBatchSchema = z.object({
  classId: z.string().min(1),
  semesterId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  confirmSession: z.boolean().optional().default(false),
  sessionNote: z.string().max(500).optional().default(''),
  entries: z
    .array(
      z.object({
        studentId: z.string().min(1),
        status: z.enum(['HADIR', 'IZIN', 'SAKIT', 'ALPA']),
        note: z.string().max(400).optional().default(''),
        checkInTime: z.string().max(20).optional().default(''),
      })
    )
    .min(1),
});

app.post(
  '/api/attendance/batch',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    const parsed = attendanceBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data absensi kelas belum lengkap atau tanggal tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);

      if (!canAccessClass(db, req.auth!, parsed.data.classId)) {
        res.status(403).json({ error: 'Anda tidak memiliki akses ke kelas ini.' });
        return;
      }

      const validStudentIds = new Set(
        db.students
          .filter((s) => s.classId === parsed.data.classId)
          .map((s) => s.id)
      );
      const safeEntries = parsed.data.entries.filter((e) => validStudentIds.has(e.studentId));
      if (safeEntries.length === 0) {
        res.status(400).json({ error: 'Tidak ada peserta didik valid pada kelas ini.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const presentCount = safeEntries.filter((e) => e.status === 'HADIR').length;
      const izinCount = safeEntries.filter((e) => e.status === 'IZIN').length;
      const sakitCount = safeEntries.filter((e) => e.status === 'SAKIT').length;
      const alpaCount = safeEntries.filter((e) => e.status === 'ALPA').length;
      const sessionId = `atts_${parsed.data.classId}_${parsed.data.date}`;

      // Check if normalized tables exist
      const attCheck = await admin.from('daily_attendance').select('id').limit(1);
      const normalizedReady = !attCheck.error || !isMissingTableError(attCheck.error);

      if (normalizedReady) {
        const existingMap = new Map(
          db.attendanceRecords
            .filter((r) => r.date === parsed.data.date)
            .map((r) => [r.studentId, r])
        );

        const upsertRows = safeEntries.map((entry) => {
          const prev = existingMap.get(entry.studentId);
          return {
            id: prev?.id ?? `att_${entry.studentId}_${parsed.data.date}`,
            student_id: entry.studentId,
            class_id: parsed.data.classId,
            semester_id: parsed.data.semesterId,
            attendance_date: parsed.data.date,
            status: entry.status,
            check_in_time: entry.checkInTime || prev?.checkInTime || '',
            note: entry.note,
            source: 'TEACHER' as const,
            confirmed_by: parsed.data.confirmSession ? req.auth!.userId : prev?.confirmedBy ?? null,
            confirmed_by_name: parsed.data.confirmSession
              ? req.auth!.fullName
              : prev?.confirmedByName ?? '',
            confirmed_at: parsed.data.confirmSession ? nowIso : prev?.confirmedAt ?? null,
            parent_confirmed_by: prev?.parentConfirmedBy ?? null,
            parent_confirmed_by_name: prev?.parentConfirmedByName ?? '',
            parent_confirmed_at: prev?.parentConfirmedAt ?? null,
            parent_note: prev?.parentNote ?? '',
          };
        });

        const attUp = await admin
          .from('daily_attendance')
          .upsert(upsertRows, { onConflict: 'student_id,attendance_date' })
          .select('*');
        assertDbOk('daily_attendance', attUp);

        const sessRow = {
          id: sessionId,
          class_id: parsed.data.classId,
          semester_id: parsed.data.semesterId,
          attendance_date: parsed.data.date,
          status: parsed.data.confirmSession ? 'CONFIRMED' : 'OPEN',
          confirmed_by: parsed.data.confirmSession ? req.auth!.userId : null,
          confirmed_by_name: parsed.data.confirmSession ? req.auth!.fullName : '',
          confirmed_at: parsed.data.confirmSession ? nowIso : null,
          total_students: safeEntries.length,
          present_count: presentCount,
          izin_count: izinCount,
          sakit_count: sakitCount,
          alpa_count: alpaCount,
          note: parsed.data.sessionNote,
        };
        const sessUp = await admin
          .from('daily_attendance_sessions')
          .upsert(sessRow, { onConflict: 'class_id,attendance_date' })
          .select('*')
          .single();
        assertDbOk('daily_attendance_sessions', sessUp);

        // Sync existing same-day daily_reports.attendance (keep notes/activities intact)
        for (const entry of safeEntries) {
          const existingDaily = db.dailyReports.find(
            (r) => r.studentId === entry.studentId && r.date === parsed.data.date
          );
          if (existingDaily && existingDaily.attendance !== entry.status) {
            await admin
              .from('daily_reports')
              .update({ attendance: entry.status })
              .eq('id', existingDaily.id);
          }
        }

        const clsName =
          db.classes.find((c) => c.id === parsed.data.classId)?.name ?? parsed.data.classId;
        await appendAuditLogDb(admin, {
          actorId: req.auth!.userId,
          actorName: req.auth!.fullName,
          actorRole: req.auth!.activeRole,
          action: parsed.data.confirmSession ? 'CONFIRM_ATTENDANCE' : 'SAVE_ATTENDANCE_DRAFT',
          entityType: 'ATTENDANCE_SESSION',
          entityId: sessionId,
          summary: `${parsed.data.confirmSession ? 'Konfirmasi' : 'Draf'} absensi kelas ${clsName} tanggal ${parsed.data.date} (H:${presentCount}, I:${izinCount}, S:${sakitCount}, A:${alpaCount}).`,
        });

        res.json({
          mode: 'normalized',
          session: mapAttendanceSession(sessUp.data as Record<string, unknown>),
          records: ((attUp.data ?? []) as Record<string, unknown>[]).map(mapAttendanceRecord),
        });
        return;
      }

      // Fallback when 003_attendance.sql has not been executed yet:
      // Persist real attendance directly into daily_reports using deterministic IDs.
      const fallbackRows = safeEntries.map((entry) => {
        const existingDaily = db.dailyReports.find(
          (r) => r.studentId === entry.studentId && r.date === parsed.data.date
        );
        return {
          id: existingDaily?.id ?? `dly_att_${entry.studentId}_${parsed.data.date}`,
          report_date: parsed.data.date,
          student_id: entry.studentId,
          class_id: parsed.data.classId,
          teacher_id: req.auth!.teacherId ?? null,
          semester_id: parsed.data.semesterId,
          attendance: entry.status,
          condition: existingDaily?.condition ?? '',
          learning_activity: existingDaily?.learningActivity ?? '',
          worship_activity: existingDaily?.worshipActivity ?? '',
          social_interaction: existingDaily?.socialInteraction ?? '',
          independence: existingDaily?.independence ?? '',
          meal_status: existingDaily?.mealStatus ?? '',
          rest_status: existingDaily?.restStatus ?? '',
          behavior: existingDaily?.behavior ?? '',
          teacher_notes: entry.note || existingDaily?.teacherNotes || '',
          status: parsed.data.confirmSession ? 'SAVED' : 'DRAFT',
        };
      });
      const fbUp = await admin.from('daily_reports').upsert(fallbackRows).select('*');
      assertDbOk('daily_reports', fbUp);

      res.json({
        mode: 'fallback_daily_reports',
        warning:
          'Absensi tersimpan ke tabel daily_reports. Jalankan supabase/migrations/003_attendance.sql di Supabase SQL Editor untuk mengaktifkan kunci sesi & konfirmasi orang tua.',
        summary: {
          classId: parsed.data.classId,
          date: parsed.data.date,
          totalStudents: safeEntries.length,
          presentCount,
          izinCount,
          sakitCount,
          alpaCount,
          status: parsed.data.confirmSession ? 'CONFIRMED' : 'OPEN',
        },
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan absensi kelas.',
      });
    }
  }
);

app.put(
  '/api/attendance/session/:sessionId/reopen',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const sess = db.attendanceSessions.find((s) => s.id === req.params.sessionId);
      if (!sess) {
        res.status(404).json({ error: 'Sesi absensi tidak ditemukan.' });
        return;
      }
      if (!canAccessClass(db, req.auth!, sess.classId)) {
        res.status(403).json({ error: 'Anda tidak memiliki akses membuka ulang sesi kelas ini.' });
        return;
      }
      const up = await admin
        .from('daily_attendance_sessions')
        .update({ status: 'OPEN' })
        .eq('id', sess.id)
        .select('*')
        .single();
      assertDbOk('daily_attendance_sessions', up);

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'REOPEN_ATTENDANCE',
        entityType: 'ATTENDANCE_SESSION',
        entityId: sess.id,
        summary: `Sesi absensi ${sess.id} dibuka ulang untuk pembaruan data.`,
      });
      res.json(mapAttendanceSession(up.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal membuka ulang sesi absensi.',
      });
    }
  }
);

const parentAttendanceSchema = z.object({
  studentId: z.string().min(1),
  semesterId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['HADIR', 'IZIN', 'SAKIT']),
  note: z.string().max(400).optional().default(''),
});

app.post(
  '/api/attendance/parent-confirm',
  requireAuth,
  async (req: AuthedRequest, res) => {
    const parsed = parentAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data konfirmasi kehadiran orang tua belum lengkap.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      if (!canAccessStudent(db, req.auth!, parsed.data.studentId)) {
        res.status(403).json({ error: 'Anda tidak memiliki akses untuk peserta didik ini.' });
        return;
      }
      const stu = db.students.find((s) => s.id === parsed.data.studentId);
      if (!stu) {
        res.status(404).json({ error: 'Peserta didik tidak ditemukan.' });
        return;
      }
      if (!db.attendanceTablesReady) {
        res.status(400).json({
          error:
            'Fitur konfirmasi kehadiran orang tua membutuhkan tabel baru. Admin sekolah perlu menjalankan supabase/migrations/003_attendance.sql di Supabase SQL Editor.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const prev = db.attendanceRecords.find(
        (r) => r.studentId === stu.id && r.date === parsed.data.date
      );
      const row = {
        id: prev?.id ?? `att_${stu.id}_${parsed.data.date}`,
        student_id: stu.id,
        class_id: stu.classId,
        semester_id: parsed.data.semesterId,
        attendance_date: parsed.data.date,
        // Preserve teacher-confirmed status if already confirmed by teacher; otherwise apply parent pre-info
        status: prev?.confirmedAt ? prev.status : parsed.data.status,
        check_in_time: prev?.checkInTime ?? '',
        note: prev?.note ?? '',
        source: prev?.confirmedAt ? prev.source : 'PARENT_PREINFO',
        confirmed_by: prev?.confirmedBy ?? null,
        confirmed_by_name: prev?.confirmedByName ?? '',
        confirmed_at: prev?.confirmedAt ?? null,
        parent_confirmed_by: req.auth!.userId,
        parent_confirmed_by_name: req.auth!.fullName,
        parent_confirmed_at: nowIso,
        parent_note:
          parsed.data.note.trim() ||
          (parsed.data.status === 'HADIR'
            ? 'Orang tua mengonfirmasi kehadiran.'
            : `Orang tua menginformasikan status ${parsed.data.status}.`),
      };
      const up = await admin
        .from('daily_attendance')
        .upsert(row, { onConflict: 'student_id,attendance_date' })
        .select('*')
        .single();
      assertDbOk('daily_attendance', up);

      // Notify homeroom teacher / school staff
      await admin.from('notifications').insert({
        id: makeId('ntf'),
        target_role: 'GURU_KELAS',
        target_user_id: null,
        student_id: stu.id,
        title: `Konfirmasi Kehadiran: ${stu.nickname || stu.fullName}`,
        message: `${req.auth!.fullName} mengonfirmasi ${parsed.data.status} untuk tanggal ${parsed.data.date}${parsed.data.note ? ` — ${parsed.data.note}` : ''}.`,
        is_read: false,
      });

      res.json(mapAttendanceRecord(up.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengirim konfirmasi kehadiran.',
      });
    }
  }
);

const observationSchema = z.object({
  dailyReportId: z.string().nullable().optional(),
  studentId: z.string().min(1),
  classId: z.string().min(1),
  semesterId: z.string().min(1),
  indicatorId: z.string().min(1),
  observedAt: z.string().min(8),
  activity: z.string().trim().min(2).max(400),
  observedBehavior: z.string().trim().min(3).max(1200),
  assessmentValue: z.string().trim().min(2).max(30),
  followUp: z.string().trim().max(600).optional().default(''),
  photoDataUrl: z.string().optional(),
});

app.post(
  '/api/observations',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    const parsed = observationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data observasi indikator belum lengkap.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);

      if (
        !canAccessStudent(db, req.auth!, parsed.data.studentId) ||
        !canAccessClass(db, req.auth!, parsed.data.classId)
      ) {
        res.status(403).json({
          error: 'Anda tidak memiliki akses pada siswa atau kelas tujuan ini.',
        });
        return;
      }

      const indicator = db.indicators.find((i) => i.id === parsed.data.indicatorId);
      if (!indicator) {
        res.status(404).json({ error: 'Indikator tidak ditemukan.' });
        return;
      }
      const scaleCheck =
        indicator.scaleType === 'BTQ'
          ? normalizeBtqValue(parsed.data.assessmentValue)
          : normalizeGeneralValue(parsed.data.assessmentValue);
      if (scaleCheck.warningFlag) {
        res.status(400).json({
          error: `Nilai harus sesuai skala ${indicator.scaleType === 'BTQ' ? 'BTQ' : 'Umum'}.`,
        });
        return;
      }

      const evidenceIds: string[] = [];
      if (parsed.data.photoDataUrl) {
        const up = await uploadPrivateImage(
          STORAGE_BUCKETS.PORTFOLIOS,
          parsed.data.studentId,
          parsed.data.photoDataUrl,
          'obs'
        );
        const portId = makeId('prt');
        const portRes = await admin.from('portfolios').insert({
          id: portId,
          student_id: parsed.data.studentId,
          class_id: parsed.data.classId,
          semester_id: parsed.data.semesterId,
          activity_date: parsed.data.observedAt.slice(0, 10),
          category: 'Kegiatan pembelajaran',
          title: parsed.data.activity,
          description: parsed.data.observedBehavior,
          file_url: up.storageRef,
          file_mime_type: up.mimeType,
          file_name: up.fileName,
          indicator_id: indicator.id,
          uploaded_by: req.auth!.userId,
          uploaded_by_name: req.auth!.fullName,
        });
        assertDbOk('portfolios', portRes);
        evidenceIds.push(portId);
      }

      const obsId = makeId('obs');
      const obsRes = await admin
        .from('observations')
        .insert({
          id: obsId,
          daily_report_id: parsed.data.dailyReportId ?? null,
          student_id: parsed.data.studentId,
          class_id: parsed.data.classId,
          semester_id: parsed.data.semesterId,
          indicator_id: parsed.data.indicatorId,
          observed_at: parsed.data.observedAt,
          activity: parsed.data.activity,
          observed_behavior: parsed.data.observedBehavior,
          assessment_value: scaleCheck.normalized,
          scale_type: indicator.scaleType,
          teacher_id: req.auth!.teacherId ?? null,
          teacher_name: req.auth!.fullName,
          follow_up: parsed.data.followUp,
          evidence_ids: evidenceIds,
        })
        .select('*')
        .single();
      assertDbOk('observations', obsRes);

      // Only update baseline_assessments if no newer observation exists for this student/semester/indicator
      const newerObs = db.observations.some(
        (o) =>
          o.studentId === parsed.data.studentId &&
          o.semesterId === parsed.data.semesterId &&
          o.indicatorId === indicator.id &&
          o.observedAt.slice(0, 10) > parsed.data.observedAt.slice(0, 10)
      );
      if (!newerObs) {
        await admin.from('baseline_assessments').upsert(
          {
            id: makeId('base'),
            student_id: parsed.data.studentId,
            semester_id: parsed.data.semesterId,
            indicator_id: indicator.id,
            raw_value: scaleCheck.normalized,
            normalized_value: scaleCheck.normalized,
            scale_type: indicator.scaleType,
            raw_btq_value: indicator.scaleType === 'BTQ' ? scaleCheck.normalized : null,
            warning_flag: null,
          },
          { onConflict: 'student_id,semester_id,indicator_id' }
        );
      }

      res.status(201).json({
        id: obsId,
        dailyReportId: parsed.data.dailyReportId ?? null,
        studentId: parsed.data.studentId,
        classId: parsed.data.classId,
        semesterId: parsed.data.semesterId,
        indicatorId: indicator.id,
        observedAt: parsed.data.observedAt,
        activity: parsed.data.activity,
        observedBehavior: parsed.data.observedBehavior,
        assessmentValue: scaleCheck.normalized,
        scaleType: indicator.scaleType,
        teacherId: req.auth!.teacherId ?? '',
        teacherName: req.auth!.fullName,
        followUp: parsed.data.followUp,
        evidenceIds,
        createdAt: obsRes.data.created_at,
        updatedAt: obsRes.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan observasi.',
      });
    }
  }
);

app.delete(
  '/api/observations/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const obsId = req.params.id;
      const obs = db.observations.find((o) => o.id === obsId);
      if (!obs) {
        res.status(404).json({ error: 'Observasi tidak ditemukan.' });
        return;
      }
      if (!canAccessStudent(db, req.auth!, obs.studentId)) {
        res.status(403).json({ error: 'Anda tidak memiliki akses pada siswa ini.' });
        return;
      }

      const del = await admin.from('observations').delete().eq('id', obsId);
      assertDbOk('observations', del);

      // Resync baseline_assessments to the latest remaining observation for this indicator, if any
      const remaining = db.observations
        .filter(
          (o) =>
            o.id !== obsId &&
            o.studentId === obs.studentId &&
            o.semesterId === obs.semesterId &&
            o.indicatorId === obs.indicatorId
        )
        .sort((a, b) => {
          const d = b.observedAt.localeCompare(a.observedAt);
          return d !== 0 ? d : b.createdAt.localeCompare(a.createdAt);
        });

      if (remaining.length > 0) {
        const latest = remaining[0];
        await admin.from('baseline_assessments').upsert(
          {
            id: makeId('base'),
            student_id: obs.studentId,
            semester_id: obs.semesterId,
            indicator_id: obs.indicatorId,
            raw_value: latest.assessmentValue,
            normalized_value: latest.assessmentValue,
            scale_type: latest.scaleType,
            raw_btq_value: latest.scaleType === 'BTQ' ? latest.assessmentValue : null,
            warning_flag: null,
          },
          { onConflict: 'student_id,semester_id,indicator_id' }
        );
      }

      res.json({ ok: true, id: obsId });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus observasi.',
      });
    }
  }
);

// =========================================================================
// WEEKLY & MONTHLY REPORTS (STRICT canAccessStudent & classId)
// =========================================================================
app.post(
  '/api/weekly-reports',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      id: z.string().optional(),
      studentId: z.string().min(1),
      classId: z.string().min(1),
      semesterId: z.string().min(1),
      weekStart: z.string().min(8),
      weekEnd: z.string().min(8),
      weekLabel: z.string().trim().min(2).max(100),
      activitySummary: z.string().max(1500).default(''),
      positiveBehavior: z.string().max(1000).default(''),
      challenges: z.string().max(1000).default(''),
      teacherNotes: z.string().max(1200).default(''),
      nextWeekRecommendation: z.string().max(1200).default(''),
      principalReviewNotes: z.string().max(1000).optional().default(''),
      status: z.enum(['DRAFT', 'SUBMITTED', 'REVIEWED']).optional().default('DRAFT'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data laporan mingguan tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);

      if (parsed.data.id) {
        const old = db.weeklyReports.find((r) => r.id === parsed.data.id);
        if (!old) {
          res.status(404).json({ error: 'Laporan mingguan tidak ditemukan.' });
          return;
        }
        if (
          !canAccessStudent(db, req.auth!, old.studentId) ||
          !canAccessClass(db, req.auth!, old.classId)
        ) {
          res.status(403).json({ error: 'Tidak memiliki akses mengubah laporan ini.' });
          return;
        }
      }
      if (
        !canAccessStudent(db, req.auth!, parsed.data.studentId) ||
        !canAccessClass(db, req.auth!, parsed.data.classId)
      ) {
        res.status(403).json({
          error: 'Anda tidak memiliki akses pada siswa atau kelas tujuan ini.',
        });
        return;
      }

      const id = parsed.data.id ?? makeId('wkl');
      const up = await admin
        .from('weekly_reports')
        .upsert({
          id,
          student_id: parsed.data.studentId,
          class_id: parsed.data.classId,
          semester_id: parsed.data.semesterId,
          week_start: parsed.data.weekStart,
          week_end: parsed.data.weekEnd,
          week_label: parsed.data.weekLabel,
          activity_summary: parsed.data.activitySummary,
          positive_behavior: parsed.data.positiveBehavior,
          challenges: parsed.data.challenges,
          teacher_notes: parsed.data.teacherNotes,
          next_week_recommendation: parsed.data.nextWeekRecommendation,
          principal_review_notes: parsed.data.principalReviewNotes,
          status: parsed.data.status,
          created_by: req.auth!.fullName,
        })
        .select('*')
        .single();
      assertDbOk('weekly_reports', up);
      res.status(parsed.data.id ? 200 : 201).json({
        ...parsed.data,
        id,
        createdBy: req.auth!.fullName,
        createdAt: up.data.created_at,
        updatedAt: up.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan laporan mingguan.',
      });
    }
  }
);

app.post(
  '/api/monthly-reports',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      id: z.string().optional(),
      studentId: z.string().min(1),
      classId: z.string().min(1),
      semesterId: z.string().min(1),
      month: z.number().int().min(1).max(12),
      year: z.number().int().min(2020).max(2100),
      periodLabel: z.string().trim().min(2).max(100),
      keyAchievements: z.string().max(1500).default(''),
      focusAreas: z.string().max(1200).default(''),
      teacherEvaluation: z.string().max(1500).default(''),
      homeStimulationRecommendation: z.string().max(1200).default(''),
      nextLearningPlan: z.string().max(1200).default(''),
      status: z.enum(['DRAFT', 'SUBMITTED', 'REVIEWED']).optional().default('DRAFT'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data laporan bulanan tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);

      if (parsed.data.id) {
        const old = db.monthlyReports.find((r) => r.id === parsed.data.id);
        if (!old) {
          res.status(404).json({ error: 'Laporan bulanan tidak ditemukan.' });
          return;
        }
        if (
          !canAccessStudent(db, req.auth!, old.studentId) ||
          !canAccessClass(db, req.auth!, old.classId)
        ) {
          res.status(403).json({ error: 'Tidak memiliki akses mengubah laporan ini.' });
          return;
        }
      }
      if (
        !canAccessStudent(db, req.auth!, parsed.data.studentId) ||
        !canAccessClass(db, req.auth!, parsed.data.classId)
      ) {
        res.status(403).json({
          error: 'Anda tidak memiliki akses pada siswa atau kelas tujuan ini.',
        });
        return;
      }

      const id = parsed.data.id ?? makeId('mth');
      const up = await admin
        .from('monthly_reports')
        .upsert(
          {
            id,
            student_id: parsed.data.studentId,
            class_id: parsed.data.classId,
            semester_id: parsed.data.semesterId,
            month: parsed.data.month,
            year: parsed.data.year,
            period_label: parsed.data.periodLabel,
            key_achievements: parsed.data.keyAchievements,
            focus_areas: parsed.data.focusAreas,
            teacher_evaluation: parsed.data.teacherEvaluation,
            home_stimulation_recommendation: parsed.data.homeStimulationRecommendation,
            next_learning_plan: parsed.data.nextLearningPlan,
            status: parsed.data.status,
            created_by: req.auth!.fullName,
          },
          { onConflict: 'student_id,semester_id,year,month' }
        )
        .select('*')
        .single();
      assertDbOk('monthly_reports', up);
      res.status(parsed.data.id ? 200 : 201).json({
        ...parsed.data,
        id: up.data.id,
        createdBy: req.auth!.fullName,
        createdAt: up.data.created_at,
        updatedAt: up.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan laporan bulanan.',
      });
    }
  }
);

// =========================================================================
// SEMESTER REPORT WORKFLOW (STRICT ACCESS + PUBLISHED-ONLY FOR PARENTS)
// =========================================================================
app.put(
  '/api/semester-reports/:studentId',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      semesterId: z.string().min(1),
      narrative: z.string().max(4000).optional(),
      homeRecommendation: z.string().max(2000).optional(),
      domainNotes: z.record(z.string(), z.string()).optional(),
      domainRecommendations: z.record(z.string(), z.string()).optional(),
      transitionTo: z
        .enum(['DRAFT', 'REVIEW_GURU', 'REVIEW_KEPSEK', 'APPROVED', 'PUBLISHED'])
        .optional(),
      note: z.string().max(400).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data pembaruan raport tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const student = await resolveStudentOrError(
        db,
        req.auth!,
        String(req.params.studentId),
        res
      );
      if (!student) return;
      if (!canAccessClass(db, req.auth!, student.classId)) {
        res.status(403).json({ error: 'Tidak memiliki akses ke kelas siswa ini.' });
        return;
      }

      const now = new Date().toISOString();
      // Fetch authoritative existing row from Supabase so we never overwrite PK id
      const existingRes = await admin
        .from('semester_reports')
        .select('*')
        .eq('student_id', student.id)
        .eq('semester_id', parsed.data.semesterId)
        .maybeSingle();
      assertDbOk('semester_reports', existingRes);

      const existing = existingRes.data
        ? mapSemesterReport(existingRes.data as Record<string, unknown>)
        : null;
      const report = existing
        ? {
            ...existing,
            approvalHistory: [...existing.approvalHistory],
            archivedVersions: [...existing.archivedVersions],
          }
        : {
            id: makeId('rep'),
            studentId: student.id,
            classId: student.classId,
            semesterId: parsed.data.semesterId,
            version: 1,
            status: 'DRAFT' as ReportWorkflowStatus,
            narrative: '',
            sourceNarrativeOriginal: '',
            homeRecommendation: '',
            teacherId: req.auth!.teacherId ?? null,
            principalApprovedBy: null as string | null,
            principalApprovedAt: null as string | null,
            publishedAt: null as string | null,
            parentAcknowledgedAt: null as string | null,
            parentAcknowledgedBy: null as string | null,
            domainNotes: {} as Record<string, string>,
            domainRecommendations: {} as Record<string, string>,
            approvalHistory: [] as DatabasePayload['semesterReports'][number]['approvalHistory'],
            archivedVersions: [] as DatabasePayload['semesterReports'][number]['archivedVersions'],
            createdAt: now,
            updatedAt: now,
          };

      if (parsed.data.narrative !== undefined) report.narrative = parsed.data.narrative;
      if (parsed.data.homeRecommendation !== undefined)
        report.homeRecommendation = parsed.data.homeRecommendation;
      if (parsed.data.domainNotes) {
        report.domainNotes = { ...report.domainNotes, ...parsed.data.domainNotes };
      }
      if (parsed.data.domainRecommendations) {
        report.domainRecommendations = {
          ...report.domainRecommendations,
          ...parsed.data.domainRecommendations,
        };
      }

      if (parsed.data.transitionTo && parsed.data.transitionTo !== report.status) {
        const target: ReportWorkflowStatus = parsed.data.transitionTo;
        if (
          (target === 'APPROVED' || target === 'PUBLISHED') &&
          req.auth!.activeRole !== 'SUPER_ADMIN' &&
          req.auth!.activeRole !== 'KEPALA_SEKOLAH'
        ) {
          res.status(403).json({
            error:
              'Hanya Kepala Sekolah atau Super Admin yang dapat mengesahkan dan menerbitkan raport.',
          });
          return;
        }
        const prevStatus = report.status;
        report.status = target;
        if (target === 'APPROVED') {
          report.principalApprovedBy = req.auth!.fullName;
          report.principalApprovedAt = now;
        }
        if (target === 'PUBLISHED') {
          if (!report.principalApprovedAt) {
            report.principalApprovedBy = req.auth!.fullName;
            report.principalApprovedAt = now;
          }
          report.publishedAt = now;
          report.archivedVersions.push({
            version: report.version,
            publishedAt: now,
            narrative: report.narrative,
            homeRecommendation: report.homeRecommendation,
            status: 'PUBLISHED',
          });
          report.version += 1;

          await admin.from('notifications').insert({
            id: makeId('ntf'),
            target_role: 'ORANG_TUA',
            student_id: student.id,
            title: 'Raport Semester Diterbitkan',
            message: `Raport semester untuk ${student.fullName} telah diterbitkan dan siap diunduh.`,
            is_read: false,
          });
        }
        report.approvalHistory.unshift({
          id: makeId('hist'),
          fromStatus: prevStatus,
          toStatus: target,
          actorId: req.auth!.userId,
          actorName: req.auth!.fullName,
          actorRole: req.auth!.activeRole,
          note: parsed.data.note || `Status diubah dari ${prevStatus} ke ${target}.`,
          timestamp: now,
        });
        await appendAuditLogDb(admin, {
          actorId: req.auth!.userId,
          actorName: req.auth!.fullName,
          actorRole: req.auth!.activeRole,
          action: `REPORT_STATUS_${target}`,
          entityType: 'SEMESTER_REPORT',
          entityId: report.id,
          summary: `Raport ${student.fullName}: ${prevStatus} → ${target}.`,
        });
      }

      const updateFields = {
        class_id: student.classId,
        teacher_id: report.teacherId,
        version: report.version,
        status: report.status,
        narrative: report.narrative,
        source_narrative_original: report.sourceNarrativeOriginal,
        home_recommendation: report.homeRecommendation,
        principal_approved_by: report.principalApprovedBy,
        principal_approved_at: report.principalApprovedAt,
        published_at: report.publishedAt,
        parent_acknowledged_at: report.parentAcknowledgedAt,
        parent_acknowledged_by: report.parentAcknowledgedBy,
        domain_notes: report.domainNotes,
        domain_recommendations: report.domainRecommendations,
        approval_history: report.approvalHistory,
        archived_versions: report.archivedVersions,
      };

      let savedRes;
      if (existing) {
        savedRes = await admin
          .from('semester_reports')
          .update(updateFields)
          .eq('id', existing.id)
          .select('*')
          .single();
      } else {
        savedRes = await admin
          .from('semester_reports')
          .insert({
            id: report.id,
            student_id: report.studentId,
            semester_id: report.semesterId,
            ...updateFields,
          })
          .select('*')
          .single();
        if (savedRes.error && savedRes.error.code === '23505') {
          savedRes = await admin
            .from('semester_reports')
            .update(updateFields)
            .eq('student_id', report.studentId)
            .eq('semester_id', report.semesterId)
            .select('*')
            .single();
        }
      }
      assertDbOk('semester_reports', savedRes);
      res.json(mapSemesterReport(savedRes.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui raport semester.',
      });
    }
  }
);

app.post(
  '/api/semester-reports/:id/acknowledge',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const report = db.semesterReports.find((r) => r.id === req.params.id);
      if (!report) {
        res.status(404).json({ error: 'Raport tidak ditemukan.' });
        return;
      }
      if (!canAccessStudent(db, req.auth!, report.studentId)) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (req.auth!.activeRole === 'ORANG_TUA' && report.status !== 'PUBLISHED') {
        res.status(403).json({
          error: 'Raport belum diterbitkan sehingga belum dapat dikonfirmasi.',
        });
        return;
      }
      const now = new Date().toISOString();
      const upd = await admin
        .from('semester_reports')
        .update({
          parent_acknowledged_at: now,
          parent_acknowledged_by: req.auth!.fullName,
        })
        .eq('id', report.id)
        .select('*')
        .single();
      assertDbOk('semester_reports', upd);
      res.json({
        ...report,
        parentAcknowledgedAt: now,
        parentAcknowledgedBy: req.auth!.fullName,
        updatedAt: upd.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengonfirmasi raport.',
      });
    }
  }
);

// =========================================================================
// AI-ASSISTED NARRATIVE GENERATOR (NAME PLACEHOLDERS SENT TO GEMINI)
// =========================================================================
// Per-user sliding window rate limit for AI narrative generation (10 req / 5 min)
const AI_RATE_WINDOW_MS = 5 * 60 * 1000;
const AI_RATE_MAX = 10;
const aiRateBuckets = new Map<string, number[]>();

function checkAiRateLimit(userId: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const hits = (aiRateBuckets.get(userId) ?? []).filter((t) => now - t < AI_RATE_WINDOW_MS);
  if (hits.length >= AI_RATE_MAX) {
    const oldest = hits[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((AI_RATE_WINDOW_MS - (now - oldest)) / 1000));
    aiRateBuckets.set(userId, hits);
    return { allowed: false, retryAfterSec };
  }
  hits.push(now);
  aiRateBuckets.set(userId, hits);
  return { allowed: true, retryAfterSec: 0 };
}

app.post(
  '/api/ai/generate-narrative',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    const rl = checkAiRateLimit(req.auth!.userId);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        error: `Permintaan penyusunan narasi AI terlalu sering. Silakan tunggu sekitar ${Math.ceil(rl.retryAfterSec / 60)} menit lalu coba lagi.`,
      });
      return;
    }

    const schema = z.object({
      studentId: z.string().min(1),
      semesterId: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Pilih peserta didik dan semester terlebih dahulu.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const student = await resolveStudentOrError(
        db,
        req.auth!,
        parsed.data.studentId,
        res
      );
      if (!student) return;
      if (!canAccessClass(db, req.auth!, student.classId)) {
        res.status(403).json({ error: 'Tidak memiliki akses ke kelas peserta didik ini.' });
        return;
      }

      // Check existing report in Supabase before calling Gemini
      const existingRes = await admin
        .from('semester_reports')
        .select('*')
        .eq('student_id', student.id)
        .eq('semester_id', parsed.data.semesterId)
        .maybeSingle();
      assertDbOk('semester_reports', existingRes);

      const existing = existingRes.data
        ? mapSemesterReport(existingRes.data as Record<string, unknown>)
        : null;

      if (
        existing &&
        (existing.status === 'APPROVED' || existing.status === 'PUBLISHED') &&
        req.auth!.activeRole !== 'SUPER_ADMIN' &&
        req.auth!.activeRole !== 'KEPALA_SEKOLAH'
      ) {
        res.status(409).json({
          error:
            'Raport sudah disahkan atau diterbitkan sehingga tidak dapat ditimpa langsung oleh AI. Minta Kepala Sekolah untuk meninjau kembali bila perlu perubahan.',
        });
        return;
      }

      const cls = db.classes.find((c) => c.id === student.classId);
      const sem = db.semesters.find((s) => s.id === parsed.data.semesterId);

      const strengths: string[] = [];
      const developing: string[] = [];
      const needsSupport: string[] = [];
      const btqSummary: string[] = [];

      for (const ind of db.indicators) {
        const base = db.baselineAssessments.find(
          (b) =>
            b.studentId === student.id &&
            b.semesterId === parsed.data.semesterId &&
            b.indicatorId === ind.id
        );
        if (!base || !base.normalizedValue) continue;
        if (ind.scaleType === 'BTQ') {
          btqSummary.push(`${ind.title}: ${base.normalizedValue}`);
          if (base.normalizedValue === 'MAQBUL') {
            needsSupport.push(`BTQ — ${ind.title}`);
          }
        } else {
          if (base.normalizedValue === 'BSB') strengths.push(ind.title);
          else if (base.normalizedValue === 'BSH') developing.push(ind.title);
          else if (base.normalizedValue === 'MB' || base.normalizedValue === 'BB') {
            needsSupport.push(`${ind.title} (${base.normalizedValue})`);
          }
        }
      }

      const allStudentObs = db.observations
        .filter((o) => o.studentId === student.id)
        .sort((a, b) => (b.observedAt || '').localeCompare(a.observedAt || ''));
      const semObs = allStudentObs.filter((o) => o.semesterId === parsed.data.semesterId);
      const recentObservations = (semObs.length > 0 ? semObs : allStudentObs)
        .slice(0, 10)
        .map(
          (o) =>
            `${String(o.observedAt ?? '').slice(0, 10)}: ${o.activity} — ${o.observedBehavior} (${o.assessmentValue})`
        );

      const hafalanFiltered = (db.hafalanRecords ?? [])
        .filter(
          (h) =>
            h.studentId === student.id &&
            (!h.semesterId || h.semesterId === parsed.data.semesterId)
        )
        .sort((a, b) => (b.recordedDate || '').localeCompare(a.recordedDate || ''))
        .slice(0, 10);
      const hafalanSummary = hafalanFiltered.map(
        (h) =>
          `${h.category} ${h.title}${h.targetRange ? ` (${h.targetRange})` : ''} — ${h.status}`
      );

      const dailyHighlights = (db.dailyReports ?? [])
        .filter((d) => d.studentId === student.id)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 6)
        .map((d) =>
          [
            d.date,
            d.learningActivity && `Belajar: ${d.learningActivity}`,
            d.worshipActivity && `Ibadah: ${d.worshipActivity}`,
            d.behavior && `Adab: ${d.behavior}`,
          ]
            .filter(Boolean)
            .join(' | ')
        )
        .filter((line) => line.length > 10);

      const totalEvidenceCount =
        strengths.length +
        developing.length +
        needsSupport.length +
        btqSummary.length +
        recentObservations.length +
        hafalanSummary.length +
        dailyHighlights.length;

      if (totalEvidenceCount === 0) {
        res.status(400).json({
          error:
            'Data asesmen, observasi, hafalan, maupun cerita harian untuk peserta didik ini belum tersedia. Silakan lengkapi minimal satu penilaian terlebih dahulu agar narasi tetap faktual.',
        });
        return;
      }

      const result = await generateStudentNarrative({
        studentName: student.fullName,
        nickname: student.nickname,
        className: cls?.name ?? '',
        semesterName: sem?.name ?? '',
        strengths: strengths.slice(0, 20),
        developing: developing.slice(0, 15),
        needsSupport: needsSupport.slice(0, 15),
        btqSummary,
        recentObservations,
        hafalanSummary,
        dailyHighlights,
        specialNote: student.specialNote,
      });

      // Persist AI draft straight to Supabase public.semester_reports
      const nextHomeRec =
        result.homeRecommendation || existing?.homeRecommendation || '';
      const persistFields = {
        class_id: student.classId,
        teacher_id: existing?.teacherId ?? req.auth!.teacherId ?? null,
        narrative: result.narrative,
        source_narrative_original: result.narrative,
        home_recommendation: nextHomeRec,
      };

      let saveRes;
      if (existing) {
        saveRes = await admin
          .from('semester_reports')
          .update(persistFields)
          .eq('id', existing.id)
          .select('*')
          .single();
      } else {
        const newId = makeId('rep');
        saveRes = await admin
          .from('semester_reports')
          .insert({
            id: newId,
            student_id: student.id,
            semester_id: parsed.data.semesterId,
            version: 1,
            status: 'DRAFT',
            domain_notes: {},
            domain_recommendations: {},
            approval_history: [],
            archived_versions: [],
            ...persistFields,
          })
          .select('*')
          .single();
        if (saveRes.error && saveRes.error.code === '23505') {
          saveRes = await admin
            .from('semester_reports')
            .update(persistFields)
            .eq('student_id', student.id)
            .eq('semester_id', parsed.data.semesterId)
            .select('*')
            .single();
        }
      }
      assertDbOk('semester_reports', saveRes);
      const savedReport = mapSemesterReport(saveRes.data as Record<string, unknown>);

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'AI_GENERATE_NARRATIVE',
        entityType: 'SEMESTER_REPORT',
        entityId: savedReport.id,
        summary: `Draf narasi AI disusun dan disimpan ke Supabase (${totalEvidenceCount} sumber data aktual).`,
      });

      res.json({
        narrative: savedReport.narrative,
        homeRecommendation: savedReport.homeRecommendation,
        saved: true,
        savedAt: savedReport.updatedAt,
        report: savedReport,
        contextStats: {
          indicators: strengths.length + developing.length + needsSupport.length,
          btq: btqSummary.length,
          observations: recentObservations.length,
          hafalan: hafalanSummary.length,
          daily: dailyHighlights.length,
        },
      });
    } catch (err) {
      if (err instanceof GeminiApiError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Gagal menyusun dan menyimpan narasi AI.';
      res.status(502).json({ error: message });
    }
  }
);

// =========================================================================
// PORTFOLIO, IDP & PARENT FEEDBACK (STRICT canAccessStudent & classId)
// =========================================================================
app.post(
  '/api/portfolios',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      studentId: z.string().min(1),
      semesterId: z.string().min(1),
      date: z.string().min(8),
      category: z.enum([
        'Kegiatan pembelajaran',
        'Kegiatan ibadah',
        'Aktivitas motorik',
        'Aktivitas seni',
        'Hasil karya',
        'Aktivitas sosial',
        'Kemandirian',
        'Kegiatan luar kelas',
      ]),
      title: z.string().trim().min(2).max(160),
      description: z.string().trim().max(1000).default(''),
      indicatorId: z.string().nullable().optional(),
      photoDataUrl: z.string().min(20),
      fileName: z.string().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data portofolio atau file gambar belum lengkap.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const student = await resolveStudentOrError(
        db,
        req.auth!,
        parsed.data.studentId,
        res
      );
      if (!student) return;
      if (!canAccessClass(db, req.auth!, student.classId)) {
        res.status(403).json({ error: 'Tidak memiliki akses ke kelas siswa ini.' });
        return;
      }

      const up = await uploadPrivateImage(
        STORAGE_BUCKETS.PORTFOLIOS,
        student.id,
        parsed.data.photoDataUrl,
        parsed.data.fileName ?? 'karya'
      );
      const id = makeId('prt');
      const ins = await admin
        .from('portfolios')
        .insert({
          id,
          student_id: student.id,
          class_id: student.classId,
          semester_id: parsed.data.semesterId,
          activity_date: parsed.data.date,
          category: parsed.data.category,
          title: parsed.data.title,
          description: parsed.data.description,
          file_url: up.storageRef,
          file_mime_type: up.mimeType,
          file_name: up.fileName,
          indicator_id: parsed.data.indicatorId ?? null,
          uploaded_by: req.auth!.userId,
          uploaded_by_name: req.auth!.fullName,
        })
        .select('*')
        .single();
      assertDbOk('portfolios', ins);
      res.status(201).json({
        id,
        studentId: student.id,
        classId: student.classId,
        semesterId: parsed.data.semesterId,
        date: parsed.data.date,
        category: parsed.data.category,
        title: parsed.data.title,
        description: parsed.data.description,
        fileUrl: up.signedUrl,
        fileMimeType: up.mimeType,
        fileName: up.fileName,
        indicatorId: parsed.data.indicatorId ?? null,
        uploadedBy: req.auth!.userId,
        uploadedByName: req.auth!.fullName,
        createdAt: ins.data.created_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengunggah portofolio.',
      });
    }
  }
);

app.post(
  '/api/development-plans',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      id: z.string().optional(),
      studentId: z.string().min(1),
      semesterId: z.string().min(1),
      strengths: z.string().max(1000).default(''),
      priorityIndicatorIds: z.array(z.string()).default([]),
      stimulationGoal: z.string().trim().min(3).max(1000),
      recommendedActivities: z.string().max(1500).default(''),
      periodStart: z.string().max(30).default(''),
      periodEnd: z.string().max(30).default(''),
      responsibleTeacherId: z.string().max(80).default(''),
      evaluationResult: z.string().max(1200).default(''),
      status: z.enum(['AKTIF', 'TERCAPAI', 'PERLU_LANJUTAN']).default('AKTIF'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data rencana stimulasi individual belum valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);

      if (parsed.data.id) {
        const old = db.developmentPlans.find((p) => p.id === parsed.data.id);
        if (!old) {
          res.status(404).json({ error: 'Rencana stimulasi tidak ditemukan.' });
          return;
        }
        if (!canAccessStudent(db, req.auth!, old.studentId)) {
          res.status(403).json({ error: 'Tidak memiliki akses mengubah data ini.' });
          return;
        }
      }
      if (!canAccessStudent(db, req.auth!, parsed.data.studentId)) {
        res.status(403).json({ error: 'Tidak memiliki akses ke siswa ini.' });
        return;
      }

      const id = parsed.data.id ?? makeId('idp');
      const up = await admin
        .from('individual_development_plans')
        .upsert({
          id,
          student_id: parsed.data.studentId,
          semester_id: parsed.data.semesterId,
          strengths: parsed.data.strengths,
          priority_indicator_ids: parsed.data.priorityIndicatorIds,
          stimulation_goal: parsed.data.stimulationGoal,
          recommended_activities: parsed.data.recommendedActivities,
          period_start: parsed.data.periodStart || null,
          period_end: parsed.data.periodEnd || null,
          responsible_teacher_id: parsed.data.responsibleTeacherId || null,
          evaluation_result: parsed.data.evaluationResult,
          status: parsed.data.status,
        })
        .select('*')
        .single();
      assertDbOk('individual_development_plans', up);
      res.status(parsed.data.id ? 200 : 201).json({
        ...parsed.data,
        id,
        createdAt: up.data.created_at,
        updatedAt: up.data.updated_at,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan rencana stimulasi.',
      });
    }
  }
);

app.post('/api/parent-feedback', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    studentId: z.string().min(1),
    semesterReportId: z.string().nullable().optional(),
    message: z.string().trim().min(2).max(1500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Tanggapan tidak boleh kosong.' });
    return;
  }
  try {
    const admin = requireSupabaseAdmin();
    const { db } = await loadFullDatabase(admin);
    if (!canAccessStudent(db, req.auth!, parsed.data.studentId)) {
      res.status(403).json({
        error: 'Anda hanya dapat mengirim tanggapan untuk anak Anda sendiri.',
      });
      return;
    }
    const id = makeId('fb');
    const ins = await admin
      .from('parent_feedback')
      .insert({
        id,
        student_id: parsed.data.studentId,
        semester_report_id: parsed.data.semesterReportId ?? null,
        parent_user_id: req.auth!.userId,
        parent_name: req.auth!.fullName,
        message: parsed.data.message,
      })
      .select('*')
      .single();
    assertDbOk('parent_feedback', ins);
    res.status(201).json({
      id,
      studentId: parsed.data.studentId,
      semesterReportId: parsed.data.semesterReportId ?? null,
      parentUserId: req.auth!.userId,
      parentName: req.auth!.fullName,
      message: parsed.data.message,
      teacherReply: null,
      repliedByName: null,
      repliedAt: null,
      createdAt: ins.data.created_at,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal mengirim tanggapan.',
    });
  }
});

app.put(
  '/api/parent-feedback/:id/reply',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({ reply: z.string().trim().min(2).max(1500) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Balasan guru tidak boleh kosong.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const fb = db.parentFeedback.find((f) => f.id === req.params.id);
      if (!fb) {
        res.status(404).json({ error: 'Pesan tidak ditemukan.' });
        return;
      }
      if (!canAccessStudent(db, req.auth!, fb.studentId)) {
        res.status(403).json({ error: 'Tidak memiliki akses membalas pesan ini.' });
        return;
      }
      const now = new Date().toISOString();
      const upd = await admin
        .from('parent_feedback')
        .update({
          teacher_reply: parsed.data.reply,
          replied_by_name: req.auth!.fullName,
          replied_at: now,
        })
        .eq('id', fb.id)
        .select('*')
        .single();
      assertDbOk('parent_feedback', upd);
      res.json({
        ...fb,
        teacherReply: parsed.data.reply,
        repliedByName: req.auth!.fullName,
        repliedAt: now,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal membalas pesan.',
      });
    }
  }
);

// =========================================================================
// EXCEL IMPORT VALIDATION + COMMIT & EXPORT (IN-MEMORY BUFFER, ZERO DISK)
// =========================================================================
app.post(
  '/api/excel/validate',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    const { base64File } = req.body as { base64File?: string };
    if (!base64File) {
      res.status(400).json({ error: 'File Excel atau CSV tidak ditemukan.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const cleanBase64 = base64File.includes(',') ? base64File.split(',')[1] : base64File;
      const buf = Buffer.from(cleanBase64, 'base64');
      const wb = XLSX.read(buf, { type: 'buffer' });
      const sheetName =
        wb.SheetNames.find((n) => n.toUpperCase() === 'ALL') ?? wb.SheetNames[0];
      if (!sheetName) {
        res.status(400).json({ error: 'Workbook tidak memiliki worksheet.' });
        return;
      }
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
        defval: '',
      });
      const warnings: string[] = [];
      const errors: string[] = [];
      const previewRows: {
        name: string;
        status: 'BARU' | 'PERBARUI';
        validCount: number;
        warningCount: number;
      }[] = [];

      rows.forEach((row, idx) => {
        const name = String(row['Nama'] ?? row['nama'] ?? '').trim();
        if (!name) {
          errors.push(`Baris ${idx + 2}: kolom "Nama" kosong.`);
          return;
        }
        const exists = db.students.some(
          (s) => s.fullName.toLowerCase() === name.toLowerCase()
        );
        let validCount = 0;
        let warningCount = 0;
        for (const ind of db.indicators) {
          const val = row[ind.originalHeader];
          if (val === undefined || String(val).trim() === '') continue;
          const strVal = String(val).trim();
          const check =
            ind.scaleType === 'BTQ'
              ? normalizeBtqValue(strVal)
              : normalizeGeneralValue(strVal);
          if (check.warningFlag) {
            warningCount++;
            if (warnings.length < 30) {
              warnings.push(`${name} · ${ind.code}: ${check.warningFlag}`);
            }
          } else {
            validCount++;
          }
        }
        previewRows.push({
          name,
          status: exists ? 'PERBARUI' : 'BARU',
          validCount,
          warningCount,
        });
      });

      res.json({
        sheetNames: wb.SheetNames,
        selectedSheet: sheetName,
        totalRows: rows.length,
        errors,
        warnings,
        previewRows: previewRows.slice(0, 50),
      });
    } catch {
      res.status(400).json({ error: 'Gagal membaca file Excel/CSV. Pastikan format valid.' });
    }
  }
);

app.post(
  '/api/excel/import',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  async (req: AuthedRequest, res) => {
    const { base64File, semesterId, defaultClassId } = req.body as {
      base64File?: string;
      semesterId?: string;
      defaultClassId?: string;
    };
    if (!base64File) {
      res.status(400).json({ error: 'File Excel atau CSV wajib dipilih.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const targetSem =
        semesterId || db.semesters.find((s) => s.isActive)?.id || db.semesters[0]?.id;
      const targetClass = defaultClassId || db.classes[0]?.id;
      if (!targetSem || !targetClass) {
        res.status(400).json({ error: 'Semester dan kelas tujuan belum tersedia.' });
        return;
      }
      if (!canAccessClass(db, req.auth!, targetClass)) {
        res.status(403).json({ error: 'Tidak memiliki akses ke kelas tujuan.' });
        return;
      }

      const cleanBase64 = base64File.includes(',') ? base64File.split(',')[1] : base64File;
      const buf = Buffer.from(cleanBase64, 'base64');
      const wb = XLSX.read(buf, { type: 'buffer' });
      const sheetName =
        wb.SheetNames.find((n) => n.toUpperCase() === 'ALL') ?? wb.SheetNames[0];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
        defval: '',
      });

      let createdStudents = 0;
      const baselineUpserts: Record<string, unknown>[] = [];

      for (const row of rows) {
        const name = String(row['Nama'] ?? row['nama'] ?? '').trim();
        if (!name) continue;
        let stu = db.students.find((s) => s.fullName.toLowerCase() === name.toLowerCase());
        if (!stu) {
          createdStudents++;
          const stuId = makeId('stu');
          const studentNumber = `HYS-${new Date().getFullYear()}-${String(db.students.length + createdStudents).padStart(3, '0')}`;
          const orderNo =
            db.students.filter((s) => s.classId === targetClass).length + createdStudents;
          const targetCampus = db.classes.find((c) => c.id === targetClass)?.campus ?? 'PUSAT';
          const basePayload = {
            id: stuId,
            student_number: studentNumber,
            class_order_no: orderNo,
            full_name: name,
            nickname: name.split(' ')[0] ?? name,
            class_id: targetClass,
            status: 'AKTIF',
            special_note: String(row['Catatan'] ?? '').trim(),
          };
          let insStu = await admin
            .from('students')
            .insert({ ...basePayload, campus: targetCampus })
            .select('*')
            .single();
          if (insStu.error && /column .*campus/i.test(insStu.error.message)) {
            insStu = await admin.from('students').insert(basePayload).select('*').single();
          }
          assertDbOk('students', insStu);
          stu = {
            id: stuId,
            studentNumber,
            classOrderNo: orderNo,
            fullName: name,
            nickname: name.split(' ')[0] ?? name,
            birthPlace: '',
            birthDate: '',
            gender: '',
            parentName: '',
            parentPhone: '',
            parentId: null,
            address: '',
            classId: targetClass,
            campus: targetCampus,
            status: 'AKTIF',
            specialNote: String(row['Catatan'] ?? '').trim(),
            createdAt: String(insStu.data.created_at),
            updatedAt: String(insStu.data.updated_at),
          };
          db.students.push(stu);
        }

        for (const ind of db.indicators) {
          const rawCell = String(row[ind.originalHeader] ?? '').trim();
          const sumCell = ind.summaryColumnHeader
            ? String(row[ind.summaryColumnHeader] ?? '').trim()
            : '';
          if (!rawCell && !sumCell) continue;
          const candidate =
            ind.scaleType === 'BTQ'
              ? ind.sourceColumnIndex === 113
                ? rawCell
                : sumCell || rawCell
              : rawCell;
          const check =
            ind.scaleType === 'BTQ'
              ? normalizeBtqValue(candidate)
              : normalizeGeneralValue(candidate);
          baselineUpserts.push({
            id: `base-${stu.id}-${ind.id}-${targetSem}`,
            student_id: stu.id,
            semester_id: targetSem,
            indicator_id: ind.id,
            raw_value: rawCell,
            normalized_value: check.normalized,
            scale_type: ind.scaleType,
            raw_btq_value: ind.scaleType === 'BTQ' ? check.normalized : null,
            warning_flag: check.warningFlag ?? null,
          });
        }

        const narr = String(row['REKOMENDASI GURU 01'] ?? '').trim();
        if (narr) {
          await admin.from('semester_reports').upsert(
            {
              id: `rep-${stu.id}-${targetSem}`,
              student_id: stu.id,
              class_id: stu.classId,
              semester_id: targetSem,
              version: 1,
              status: 'REVIEW_GURU',
              narrative: narr,
              source_narrative_original: narr,
            },
            { onConflict: 'student_id,semester_id' }
          );
        }
      }

      for (let i = 0; i < baselineUpserts.length; i += 400) {
        const chunk = baselineUpserts.slice(i, i + 400);
        const upRes = await admin
          .from('baseline_assessments')
          .upsert(chunk, { onConflict: 'student_id,semester_id,indicator_id' });
        assertDbOk('baseline_assessments', upRes);
      }

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'IMPORT_EXCEL',
        entityType: 'EXCEL',
        entityId: sheetName,
        summary: `Impor Excel (${sheetName}): ${createdStudents} siswa baru, ${baselineUpserts.length} sel penilaian diperbarui.`,
      });
      res.json({
        createdStudents,
        updatedCells: baselineUpserts.length,
        sheetName,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memproses impor Excel.',
      });
    }
  }
);

app.get(
  '/api/excel/export',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const allowedIds = getAccessibleStudentIds(db, req.auth!);
      const students =
        allowedIds === null
          ? db.students
          : db.students.filter((s) => allowedIds.has(s.id));

      const semesterId =
        String(req.query.semesterId ?? '') ||
        db.semesters.find((s) => s.isActive)?.id ||
        db.semesters[0]?.id;

      const allRows = students.map((stu) => {
        const cls = db.classes.find((c) => c.id === stu.classId);
        const record: Record<string, string | number> = {
          No: stu.classOrderNo,
          Nama: stu.fullName,
          Kelas: cls?.name ?? '',
          Catatan: stu.specialNote,
        };
        for (const ind of db.indicators) {
          const base = db.baselineAssessments.find(
            (b) =>
              b.studentId === stu.id &&
              b.semesterId === semesterId &&
              b.indicatorId === ind.id
          );
          record[ind.originalHeader] = base?.normalizedValue ?? '';
        }
        const rep = db.semesterReports.find(
          (r) => r.studentId === stu.id && r.semesterId === semesterId
        );
        record['REKOMENDASI GURU 01'] = rep?.narrative ?? '';
        return record;
      });

      const autoRows: Record<string, string>[] = [];
      for (const stu of students) {
        const cls = db.classes.find((c) => c.id === stu.classId);
        for (const ind of db.indicators) {
          const dom = db.domains.find((d) => d.id === ind.domainId);
          const sub = db.subdomains.find((s) => s.id === ind.subdomainId);
          const base = db.baselineAssessments.find(
            (b) =>
              b.studentId === stu.id &&
              b.semesterId === semesterId &&
              b.indicatorId === ind.id
          );
          autoRows.push({
            NIS: stu.studentNumber,
            Nama: stu.fullName,
            Kelas: cls?.name ?? '',
            Domain: `${dom?.code ?? ''}. ${dom?.name ?? ''}`,
            Subdomain: sub?.name ?? '',
            Kode_Indikator: ind.code,
            Indikator: ind.title,
            Jenis_Skala: ind.scaleType,
            Nilai: base?.normalizedValue ?? '',
          });
        }
      }

      const principalName = db.school.principalName || DEFAULT_PRINCIPAL_NAME;
      const schoolInfoRows = [
        { Keterangan: 'Nama Lembaga', Nilai: db.school.name },
        { Keterangan: 'Tagline', Nilai: db.school.tagline },
        { Keterangan: 'Kepala Sekolah', Nilai: principalName },
        { Keterangan: 'NPSN', Nilai: db.school.npsn || '-' },
        { Keterangan: 'Alamat', Nilai: db.school.address || '-' },
        { Keterangan: 'Telepon', Nilai: db.school.phone || '-' },
        { Keterangan: 'Email', Nilai: db.school.email || '-' },
      ];
      const allRowsWithPrincipal = allRows.map((row) => ({
        ...row,
        Kepala_Sekolah: principalName,
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(allRowsWithPrincipal), 'ALL');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(autoRows), 'AUTO');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(schoolInfoRows), 'INFO_SEKOLAH');
      const outBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="Master_WebApp_Raport_Haisya.xlsx"'
      );
      res.send(outBuf);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal mengekspor Excel.',
      });
    }
  }
);

// Export strict Supabase SQL Migration
app.get(
  '/api/export/sql-schema',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (_req, res) => {
    const sql = generatePostgresMigrationSql();
    res.setHeader('Content-Type', 'text/sql; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="001_initial_schema_rls.sql"'
    );
    res.send(sql);
  }
);

// Live Supabase connection & schema readiness check
app.get(
  '/api/supabase/status',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  async (_req, res) => {
    try {
      const status = await checkSupabaseStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memeriksa koneksi Supabase.',
      });
    }
  }
);

// Obsolete local->Supabase sync endpoint (Supabase is now the sole source of truth)
app.post(
  '/api/supabase/sync',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (_req, res) => {
    res.status(410).json({
      error:
        'Sinkronisasi dari file lokal sudah dinonaktifkan karena Supabase kini menjadi satu-satunya sumber data.',
    });
  }
);

// =========================================================================
// SPMB (PENERIMAAN MURID BARU) — SERVER-ONLY WRITES & PRIVATE STORAGE
// =========================================================================
const spmbRegisterSchema = z.object({
  // Honeypot field for bots (must stay empty)
  website: z.string().max(0).optional().default(''),
  // Step 1: Data Ananda
  childFullName: z.string().trim().min(2, 'Nama lengkap ananda minimal 2 karakter.').max(160),
  childNickname: z.string().trim().max(60).optional().default(''),
  childGender: z.enum(['L', 'P']),
  childBirthPlace: z.string().trim().min(2, 'Tempat lahir wajib diisi.').max(100),
  childBirthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal lahir tidak valid.'),
  campus: z.enum(['PUSAT', 'CABANG_DUTA_BINTARO']),
  programLevel: z.string().trim().min(2).max(120),
  specialNote: z.string().trim().max(500).optional().default(''),
  // Step 2: Data Wali
  guardianName: z.string().trim().min(2, 'Nama wali wajib diisi.').max(140),
  guardianRelation: z.enum(['Ayah', 'Ibu', 'Wali']).default('Wali'),
  guardianPhone: z.string().trim().min(8, 'Nomor HP/WhatsApp wali tidak valid.').max(30),
  guardianEmail: z.string().trim().max(160).optional().default(''),
  address: z.string().trim().min(8, 'Alamat lengkap wajib diisi.').max(500),
  // Step 3: Dokumen privat (base64 data URL, divalidasi ukuran + MIME + magic bytes)
  docKkDataUrl: z.string().min(20, 'Dokumen Kartu Keluarga (KK) wajib diunggah.'),
  docAktaDataUrl: z.string().min(20, 'Dokumen Akta Kelahiran wajib diunggah.'),
  docPaymentDataUrl: z.string().optional().default(''),
  // Step 4: Jadwal Observasi & Persetujuan Orang Tua (WAJIB)
  observationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal observasi wajib dipilih.'),
  observationSlot: z.string().trim().min(3).max(60),
  observationNote: z.string().trim().max(400).optional().default(''),
  consentAccepted: z.literal(true, {
    message: 'Orang tua wajib menyetujui pernyataan dan Kebijakan Privasi.',
  }),
});

app.post('/api/spmb/register', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  // 1. Rate limiting per IP (in-memory sliding window)
  const rl = checkSpmbSubmitLimit(req);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.status(429).json({
      error: `Terlalu banyak pengiriman pendaftaran dari perangkat ini. Silakan coba lagi dalam ${Math.ceil(rl.retryAfterSec / 60)} menit.`,
    });
    return;
  }

  // 2. Reject bot honeypot quietly
  if (typeof req.body?.website === 'string' && req.body.website.trim().length > 0) {
    res.status(400).json({ error: 'Pengiriman tidak valid.' });
    return;
  }

  // 3. Validate fields strictly
  const parsed = spmbRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || 'Data pendaftaran belum lengkap atau tidak valid.';
    res.status(400).json({ error: firstMsg });
    return;
  }

  const data = parsed.data;
  const normalizedPhone = normalizePhoneNumber(data.guardianPhone);
  if (normalizedPhone.length < 9 || normalizedPhone.length > 16) {
    res.status(400).json({ error: 'Nomor HP/WhatsApp wali harus berisi 9–15 digit angka.' });
    return;
  }
  if (data.guardianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.guardianEmail)) {
    res.status(400).json({ error: 'Format email wali tidak valid.' });
    return;
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  if (data.observationDate < todayIso) {
    res.status(400).json({ error: 'Tanggal observasi tidak boleh di masa lalu.' });
    return;
  }
  if (data.childBirthDate >= todayIso) {
    res.status(400).json({ error: 'Tanggal lahir ananda tidak valid.' });
    return;
  }

  // 4. Validate uploaded documents (type, decoded size <= 3 MB, magic bytes)
  let kkDoc;
  let aktaDoc;
  let paymentDoc = null;
  try {
    kkDoc = parseAndValidateSpmbDocument(data.docKkDataUrl, 'Kartu Keluarga');
    aktaDoc = parseAndValidateSpmbDocument(data.docAktaDataUrl, 'Akta Kelahiran');
    if (data.docPaymentDataUrl && data.docPaymentDataUrl.trim()) {
      paymentDoc = parseAndValidateSpmbDocument(data.docPaymentDataUrl, 'Bukti Transfer');
    }
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Dokumen tidak valid.',
    });
    return;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    res.status(503).json({
      error: 'Layanan penyimpanan pendaftaran belum siap. Silakan hubungi admin WhatsApp.',
    });
    return;
  }

  const ipHash = hashIpAddress(req);
  const uploadedRefs: string[] = [];

  try {
    // 5. Database-backed rate limit (3 per 30 min per hashed IP) & duplicate check (24 hours)
    const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const ipCountRes = await admin
      .from('spmb_registrations')
      .select('id', { count: 'exact', head: true })
      .eq('submission_ip_hash', ipHash)
      .gte('created_at', thirtyMinAgo);

    if (ipCountRes.error && isMissingTableError(ipCountRes.error)) {
      res.status(503).json({
        error:
          'Tabel pendaftaran SPMB belum diaktifkan (migrasi 004_spmb.sql belum dijalankan). Silakan hubungi admin sekolah.',
      });
      return;
    }
    if (!ipCountRes.error && (ipCountRes.count ?? 0) >= 3) {
      res.status(429).json({
        error: 'Batas pengiriman tercapai dari jaringan ini. Silakan coba kembali 30 menit lagi.',
      });
      return;
    }

    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const dupRes = await admin
      .from('spmb_registrations')
      .select('id')
      .eq('guardian_phone_normalized', normalizedPhone)
      .eq('child_birth_date', data.childBirthDate)
      .ilike('child_full_name', data.childFullName)
      .gte('created_at', dayAgo)
      .limit(1);

    if (!dupRes.error && dupRes.data && dupRes.data.length > 0) {
      res.status(409).json({
        error:
          'Pendaftaran untuk ananda dengan nomor HP wali ini sudah terkirim dalam 24 jam terakhir. Silakan gunakan menu Cek Status.',
      });
      return;
    }

    // 6. Generate unique random registration code & upload docs to private bucket
    const regId = makeId('spmb');
    let registrationCode = generateRegistrationCode();
    for (let attempt = 0; attempt < 3; attempt++) {
      const exists = await admin
        .from('spmb_registrations')
        .select('id')
        .eq('registration_code', registrationCode)
        .maybeSingle();
      if (!exists.data) break;
      registrationCode = generateRegistrationCode();
    }

    const kkUp = await uploadSpmbDocument(admin, regId, kkDoc);
    uploadedRefs.push(kkUp.storageRef);
    const aktaUp = await uploadSpmbDocument(admin, regId, aktaDoc);
    uploadedRefs.push(aktaUp.storageRef);

    let payUp: { storageRef: string; fileName: string; mimeType: string } | null = null;
    if (paymentDoc) {
      payUp = await uploadSpmbDocument(admin, regId, paymentDoc);
      uploadedRefs.push(payUp.storageRef);
    }

    const nowIso = new Date().toISOString();
    const ins = await admin
      .from('spmb_registrations')
      .insert({
        id: regId,
        registration_code: registrationCode,
        status: 'MENUNGGU',
        child_full_name: data.childFullName,
        child_nickname: data.childNickname || data.childFullName.split(/\s+/)[0] || '',
        child_gender: data.childGender,
        child_birth_place: data.childBirthPlace,
        child_birth_date: data.childBirthDate,
        campus: data.campus,
        program_level: data.programLevel,
        special_note: data.specialNote,
        guardian_name: data.guardianName,
        guardian_relation: data.guardianRelation,
        guardian_phone: data.guardianPhone,
        guardian_phone_normalized: normalizedPhone,
        guardian_email: data.guardianEmail.toLowerCase(),
        address: data.address,
        doc_kk_ref: kkUp.storageRef,
        doc_kk_name: kkUp.fileName,
        doc_kk_mime: kkUp.mimeType,
        doc_akta_ref: aktaUp.storageRef,
        doc_akta_name: aktaUp.fileName,
        doc_akta_mime: aktaUp.mimeType,
        doc_payment_ref: payUp?.storageRef ?? '',
        doc_payment_name: payUp?.fileName ?? '',
        doc_payment_mime: payUp?.mimeType ?? '',
        payment_status: payUp ? 'MENUNGGU_CEK' : 'BELUM_BAYAR',
        observation_date: data.observationDate,
        observation_slot: data.observationSlot,
        observation_note: data.observationNote,
        consent_accepted: true,
        consent_accepted_at: nowIso,
        submission_ip_hash: ipHash,
      })
      .select('id, registration_code, status, observation_date, observation_slot, campus, program_level, created_at')
      .single();

    if (ins.error) {
      await removeSpmbDocuments(admin, uploadedRefs);
      if (isMissingTableError(ins.error)) {
        res.status(503).json({
          error: 'Tabel SPMB belum tersedia (migrasi 004_spmb.sql belum dijalankan).',
        });
        return;
      }
      throw new Error(ins.error.message);
    }

    recordSpmbSubmitHit(req);

    // Notify admins inside portal
    await admin
      .from('notifications')
      .insert({
        id: makeId('ntf'),
        target_role: 'SUPER_ADMIN',
        title: 'Pendaftar SPMB Baru',
        message: `Pendaftaran baru (${registrationCode}) telah masuk untuk ${data.campus === 'PUSAT' ? 'Kampus Pusat' : 'Cabang Duta Bintaro'} — jadwal observasi ${data.observationDate}.`,
        is_read: false,
      })
      .then(() => {}, () => {});

    res.status(201).json({
      registrationCode,
      status: 'MENUNGGU',
      campus: data.campus,
      programLevel: data.programLevel,
      observationDate: data.observationDate,
      observationSlot: data.observationSlot,
      paymentStatus: payUp ? 'MENUNGGU_CEK' : 'BELUM_BAYAR',
      createdAt: String(ins.data.created_at),
    });
  } catch (err) {
    if (uploadedRefs.length > 0) {
      await removeSpmbDocuments(admin, uploadedRefs);
    }
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : `Gagal menyimpan pendaftaran. Pastikan migrasi 004_spmb.sql dan bucket privat "${SPMB_BUCKET}" sudah aktif.`,
    });
  }
});

const spmbStatusQuerySchema = z.object({
  registrationCode: z.string().trim().min(6).max(40),
  guardianPhone: z.string().trim().min(8).max(30),
});

app.post('/api/spmb/status', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const rl = checkSpmbStatusLimit(req);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.status(429).json({
      error: `Terlalu banyak percobaan cek status. Coba lagi dalam ${Math.ceil(rl.retryAfterSec / 60)} menit.`,
    });
    return;
  }

  const parsed = spmbStatusQuerySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Masukkan nomor pendaftaran dan nomor HP wali yang valid.',
    });
    return;
  }

  const code = parsed.data.registrationCode.trim().toUpperCase();
  const normalizedPhone = normalizePhoneNumber(parsed.data.guardianPhone);
  if (normalizedPhone.length < 9) {
    res.status(400).json({ error: 'Nomor HP wali tidak valid.' });
    return;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    res.status(503).json({ error: 'Layanan cek status belum siap.' });
    return;
  }

  try {
    const q = await admin
      .from('spmb_registrations')
      .select(
        'registration_code, status, child_full_name, child_nickname, campus, program_level, payment_status, observation_date, observation_slot, public_status_note, guardian_phone_normalized, created_at, updated_at'
      )
      .eq('registration_code', code)
      .maybeSingle();

    if (q.error) {
      if (isMissingTableError(q.error)) {
        res.status(503).json({
          error: 'Fitur SPMB belum aktif (migrasi 004_spmb.sql belum dijalankan).',
        });
        return;
      }
      throw new Error(q.error.message);
    }

    // Generic mismatch message to prevent registration code enumeration
    if (
      !q.data ||
      !safeTimingEqualText(
        String(q.data.guardian_phone_normalized ?? ''),
        normalizedPhone
      )
    ) {
      res.status(404).json({
        error: 'Nomor pendaftaran atau nomor HP wali tidak cocok. Periksa kembali data Anda.',
      });
      return;
    }

    res.json({
      registrationCode: String(q.data.registration_code),
      status: String(q.data.status),
      childLabel: maskChildLabel(
        String(q.data.child_full_name ?? ''),
        String(q.data.child_nickname ?? '')
      ),
      campus: String(q.data.campus),
      programLevel: String(q.data.program_level ?? ''),
      paymentStatus: String(q.data.payment_status ?? 'BELUM_BAYAR'),
      observationDate: String(q.data.observation_date ?? ''),
      observationSlot: String(q.data.observation_slot ?? ''),
      publicStatusNote: String(q.data.public_status_note ?? ''),
      createdAt: String(q.data.created_at ?? ''),
      updatedAt: String(q.data.updated_at ?? ''),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal memeriksa status pendaftaran.',
    });
  }
});

// Admin & Kepala Sekolah: List all SPMB registrations
app.get(
  '/api/spmb/registrations',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'ADMIN_SPMB'),
  async (_req: AuthedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const q = await admin
        .from('spmb_registrations')
        .select('*')
        .order('created_at', { ascending: false });

      if (q.error) {
        if (isMissingTableError(q.error)) {
          res.json({ tableReady: false, registrations: [] });
          return;
        }
        throw new Error(q.error.message);
      }

      const registrations = (q.data ?? []).map((row) =>
        mapSpmbRow(row as Record<string, unknown>)
      );
      res.json({ tableReady: true, registrations });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memuat daftar pendaftar SPMB.',
      });
    }
  }
);

// Admin & Kepala Sekolah: Open private SPMB document via short-lived signed URL (5 min)
app.get(
  '/api/spmb/registrations/:id/document/:docType',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'ADMIN_SPMB'),
  async (req: AuthedRequest, res) => {
    const docType = String(req.params.docType);
    if (docType !== 'kk' && docType !== 'akta' && docType !== 'payment') {
      res.status(400).json({ error: 'Jenis dokumen tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const q = await admin
        .from('spmb_registrations')
        .select('id, doc_kk_ref, doc_akta_ref, doc_payment_ref')
        .eq('id', String(req.params.id))
        .maybeSingle();
      if (q.error || !q.data) {
        res.status(404).json({ error: 'Data pendaftar tidak ditemukan.' });
        return;
      }
      const ref = getDocRefByType(q.data as Record<string, unknown>, docType);
      if (!ref) {
        res.status(404).json({ error: 'Dokumen belum diunggah.' });
        return;
      }
      const signedUrl = await createSpmbSignedUrl(admin, ref, 300);
      if (!signedUrl) {
        res.status(404).json({ error: 'Gagal membuat tautan sementara untuk dokumen.' });
        return;
      }
      res.json({ signedUrl });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal membuka dokumen privat.',
      });
    }
  }
);

// Admin & Kepala Sekolah: Update registration status, payment status, observation & notes
const spmbUpdateStatusSchema = z.object({
  status: z.enum([
    'MENUNGGU',
    'TERVERIFIKASI',
    'OBSERVASI',
    'DITERIMA',
    'CADANGAN',
    'DITOLAK',
    'SUDAH_JADI_MURID',
  ]),
  paymentStatus: z.enum(['BELUM_BAYAR', 'MENUNGGU_CEK', 'LUNAS']).optional(),
  observationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  observationSlot: z.string().trim().min(3).max(60).optional(),
  adminNote: z.string().trim().max(1000).optional().default(''),
  publicStatusNote: z.string().trim().max(500).optional().default(''),
});

app.put(
  '/api/spmb/registrations/:id/status',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'ADMIN_SPMB'),
  async (req: AuthedRequest, res) => {
    const parsed = spmbUpdateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Perubahan status tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const regId = String(req.params.id);
      const cur = await admin
        .from('spmb_registrations')
        .select('*')
        .eq('id', regId)
        .maybeSingle();
      if (cur.error || !cur.data) {
        res.status(404).json({ error: 'Data pendaftar tidak ditemukan.' });
        return;
      }

      const patch: Record<string, unknown> = {
        status: parsed.data.status,
        admin_note: parsed.data.adminNote,
        public_status_note: parsed.data.publicStatusNote,
      };
      if (parsed.data.paymentStatus) {
        patch.payment_status = parsed.data.paymentStatus;
      }
      if (parsed.data.observationDate) {
        patch.observation_date = parsed.data.observationDate;
      }
      if (parsed.data.observationSlot) {
        patch.observation_slot = parsed.data.observationSlot;
      }

      const upd = await admin
        .from('spmb_registrations')
        .update(patch)
        .eq('id', regId)
        .select('*')
        .single();
      assertDbOk('spmb_registrations', upd);

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'UPDATE_SPMB_STATUS',
        entityType: 'SPMB',
        entityId: regId,
        summary: `Status SPMB ${String(cur.data.registration_code)} diubah ke ${parsed.data.status}.`,
      });

      res.json(mapSpmbRow(upd.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui status SPMB.',
      });
    }
  }
);

// Admin & Kepala Sekolah: Convert SPMB applicant to active Student without retyping
const spmbConvertSchema = z.object({
  classId: z.string().min(1, 'Kelas tujuan wajib dipilih.'),
  studentNumber: z.string().trim().max(50).optional().default(''),
});

app.post(
  '/api/spmb/registrations/:id/convert-to-student',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'ADMIN_SPMB'),
  async (req: AuthedRequest, res) => {
    const parsed = spmbConvertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Pilih kelas tujuan terlebih dahulu.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const regId = String(req.params.id);
      const curRes = await admin
        .from('spmb_registrations')
        .select('*')
        .eq('id', regId)
        .maybeSingle();
      if (curRes.error || !curRes.data) {
        res.status(404).json({ error: 'Data pendaftar tidak ditemukan.' });
        return;
      }
      const reg = curRes.data as Record<string, unknown>;

      if (reg.converted_student_id) {
        res.status(409).json({
          error: 'Pendaftar ini sudah dikonversi menjadi peserta didik sebelumnya.',
          studentId: String(reg.converted_student_id),
        });
        return;
      }

      const { db } = await loadFullDatabase(admin);
      const targetClass = db.classes.find((c) => c.id === parsed.data.classId);
      if (!targetClass) {
        res.status(404).json({ error: 'Kelas tujuan tidak ditemukan.' });
        return;
      }

      const studentId = makeId('stu');
      const classOrderNo =
        db.students.filter((s) => s.classId === parsed.data.classId).length + 1;
      const studentNumber =
        parsed.data.studentNumber ||
        `HYS-${new Date().getFullYear()}-${String(db.students.length + 1).padStart(3, '0')}`;
      const fullName = String(reg.child_full_name ?? '').trim();
      const nickname =
        String(reg.child_nickname ?? '').trim() ||
        fullName.split(/\s+/)[0] ||
        fullName;

      const stuCampus =
        String(reg.campus ?? '') === 'CABANG_DUTA_BINTARO'
          ? 'CABANG_DUTA_BINTARO'
          : targetClass.campus ?? 'PUSAT';
      const baseConvertStu = {
        id: studentId,
        student_number: studentNumber,
        class_id: parsed.data.classId,
        parent_id: null,
        class_order_no: classOrderNo,
        full_name: fullName,
        nickname,
        photo_url: '',
        birth_place: String(reg.child_birth_place ?? ''),
        birth_date: reg.child_birth_date ? String(reg.child_birth_date) : null,
        gender: String(reg.child_gender ?? ''),
        parent_name: String(reg.guardian_name ?? ''),
        parent_phone: String(reg.guardian_phone ?? ''),
        address: String(reg.address ?? ''),
        status: 'AKTIF',
        special_note: String(reg.special_note ?? ''),
      };
      let insStu = await admin
        .from('students')
        .insert({ ...baseConvertStu, campus: stuCampus })
        .select('*')
        .single();
      if (insStu.error && /column .*campus/i.test(insStu.error.message)) {
        insStu = await admin.from('students').insert(baseConvertStu).select('*').single();
      }
      assertDbOk('students', insStu);
      invalidateBootstrapCache();

      const activeSem = db.semesters.find((s) => s.isActive) ?? db.semesters[0];
      if (activeSem) {
        const initRep = await admin.from('semester_reports').upsert(
          {
            id: makeId('rep'),
            student_id: studentId,
            class_id: parsed.data.classId,
            semester_id: activeSem.id,
            version: 1,
            status: 'DRAFT',
          },
          { onConflict: 'student_id,semester_id', ignoreDuplicates: true }
        );
        if (initRep.error) {
          console.warn('[spmb] Gagal membuat draf raport awal:', initRep.error.message);
        }
      }

      const nowIso = new Date().toISOString();
      const updReg = await admin
        .from('spmb_registrations')
        .update({
          status: 'SUDAH_JADI_MURID',
          converted_student_id: studentId,
          converted_at: nowIso,
          converted_by: req.auth!.fullName,
        })
        .eq('id', regId)
        .select('*')
        .single();
      assertDbOk('spmb_registrations', updReg);

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'CONVERT_SPMB_TO_STUDENT',
        entityType: 'SPMB',
        entityId: regId,
        summary: `Pendaftar ${String(reg.registration_code)} (${fullName}) dijadikan murid di kelas ${targetClass.name}.`,
      });

      res.status(201).json({
        studentId,
        studentNumber,
        registration: mapSpmbRow(updReg.data as Record<string, unknown>),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal mengonversi pendaftar menjadi murid.',
      });
    }
  }
);

// =========================================================================
// PARENT HUB (005): HAFALAN, MUTABA'AH RUMAH, IZIN/SAKIT & PESAN GURU
// Strict per-child access control (canAccessStudent) on every route.
// =========================================================================
const hafalanSchema = z.object({
  id: z.string().optional(),
  studentId: z.string().min(1),
  semesterId: z.string().nullable().optional(),
  category: z.enum(['SURAH', 'DOA', 'HADITS', 'IQRA']),
  title: z.string().trim().min(2).max(160),
  targetRange: z.string().trim().max(120).optional().default(''),
  status: z.enum(['MULAI', 'PROSES', 'LANCAR', 'MURAJAAH']),
  recordedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  teacherNote: z.string().trim().max(600).optional().default(''),
});

app.post(
  '/api/hafalan',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    const parsed = hafalanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data hafalan belum lengkap atau tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const student = await resolveStudentOrError(db, req.auth!, parsed.data.studentId, res);
      if (!student) return;

      const id = parsed.data.id || makeId('hfl');
      const row = {
        id,
        student_id: student.id,
        class_id: student.classId,
        semester_id: parsed.data.semesterId ?? null,
        category: parsed.data.category,
        title: parsed.data.title,
        target_range: parsed.data.targetRange,
        status: parsed.data.status,
        recorded_date: parsed.data.recordedDate,
        teacher_note: parsed.data.teacherNote,
        recorded_by: req.auth!.userId,
        recorded_by_name: req.auth!.fullName,
      };
      const up = await admin.from('student_hafalan').upsert(row).select('*').single();
      if (up.error) {
        if (isMissingTableError(up.error)) {
          res.status(503).json({
            error: 'Tabel hafalan belum tersedia. Jalankan migrasi supabase/migrations/005_parent_hub.sql di SQL Editor Supabase.',
          });
          return;
        }
        throw new Error(up.error.message);
      }
      res.status(parsed.data.id ? 200 : 201).json(mapHafalanRecord(up.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan catatan hafalan.',
      });
    }
  }
);

app.delete(
  '/api/hafalan/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const cur = db.hafalanRecords.find((h) => h.id === String(req.params.id));
      if (!cur) {
        res.status(404).json({ error: 'Catatan hafalan tidak ditemukan.' });
        return;
      }
      if (!canAccessStudent(db, req.auth!, cur.studentId)) {
        res.status(403).json({ error: 'Tidak memiliki akses menghapus catatan ini.' });
        return;
      }
      const del = await admin.from('student_hafalan').delete().eq('id', cur.id);
      assertDbOk('student_hafalan', del);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus catatan hafalan.',
      });
    }
  }
);

const mutabaahSchema = z.object({
  studentId: z.string().min(1),
  semesterId: z.string().nullable().optional(),
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  prayerDone: z.boolean(),
  murajaahDone: z.boolean(),
  adabDone: z.boolean(),
  independenceDone: z.boolean(),
  sleepOnTime: z.boolean(),
  note: z.string().trim().max(600).optional().default(''),
});

app.post('/api/mutabaah', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = mutabaahSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Data mutaba\'ah rumah tidak valid.' });
    return;
  }
  try {
    const admin = requireSupabaseAdmin();
    const { db } = await loadFullDatabase(admin);
    const student = await resolveStudentOrError(db, req.auth!, parsed.data.studentId, res);
    if (!student) return;

    const existing = db.mutabaahLogs.find(
      (m) => m.studentId === student.id && m.logDate === parsed.data.logDate
    );
    const id = existing?.id ?? makeId('mtb');
    const isParent = req.auth!.activeRole === 'ORANG_TUA';
    const payload = {
      id,
      student_id: student.id,
      class_id: student.classId,
      semester_id: parsed.data.semesterId ?? existing?.semesterId ?? null,
      log_date: parsed.data.logDate,
      prayer_done: parsed.data.prayerDone,
      murajaah_done: parsed.data.murajaahDone,
      adab_done: parsed.data.adabDone,
      independence_done: parsed.data.independenceDone,
      sleep_on_time: parsed.data.sleepOnTime,
      note: parsed.data.note,
      parent_user_id: isParent ? req.auth!.userId : (existing?.parentUserId ?? null),
      parent_name: isParent ? req.auth!.fullName : (existing?.parentName ?? ''),
    };

    const up = await admin
      .from('student_mutabaah')
      .upsert(payload, { onConflict: 'student_id,log_date' })
      .select('*')
      .single();
    if (up.error) {
      if (isMissingTableError(up.error)) {
        res.status(503).json({
          error: 'Tabel mutaba\'ah belum tersedia. Jalankan migrasi supabase/migrations/005_parent_hub.sql di SQL Editor Supabase.',
        });
        return;
      }
      throw new Error(up.error.message);
    }

    res.status(existing ? 200 : 201).json(mapMutabaahLog(up.data as Record<string, unknown>));
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal menyimpan mutaba\'ah rumah.',
    });
  }
});

app.put(
  '/api/mutabaah/:id/teacher-note',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      teacherComment: z.string().trim().max(500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Catatan guru tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const cur = db.mutabaahLogs.find((m) => m.id === String(req.params.id));
      if (!cur) {
        res.status(404).json({ error: 'Data mutaba\'ah tidak ditemukan.' });
        return;
      }
      if (!canAccessStudent(db, req.auth!, cur.studentId)) {
        res.status(403).json({ error: 'Anda hanya dapat menanggapi mutaba\'ah murid di kelas Anda.' });
        return;
      }
      const upd = await admin
        .from('student_mutabaah')
        .update({
          teacher_seen_by: req.auth!.fullName,
          teacher_seen_at: new Date().toISOString(),
          teacher_comment: parsed.data.teacherComment,
        })
        .eq('id', cur.id)
        .select('*')
        .single();
      assertDbOk('student_mutabaah', upd);
      res.json(mapMutabaahLog(upd.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan tanggapan guru.',
      });
    }
  }
);

const leaveRequestSchema = z.object({
  studentId: z.string().min(1),
  semesterId: z.string().nullable().optional(),
  leaveType: z.enum(['SAKIT', 'IZIN']),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(3, 'Tuliskan alasan singkat izin atau sakit.').max(600),
});

app.post('/api/leave-requests', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = leaveRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Data pengajuan izin tidak valid.',
    });
    return;
  }
  if (parsed.data.endDate < parsed.data.startDate) {
    res.status(400).json({ error: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.' });
    return;
  }
  try {
    const admin = requireSupabaseAdmin();
    const { db } = await loadFullDatabase(admin);
    const student = await resolveStudentOrError(db, req.auth!, parsed.data.studentId, res);
    if (!student) return;

    const id = makeId('lvr');
    const ins = await admin
      .from('student_leave_requests')
      .insert({
        id,
        student_id: student.id,
        class_id: student.classId,
        semester_id: parsed.data.semesterId ?? null,
        leave_type: parsed.data.leaveType,
        start_date: parsed.data.startDate,
        end_date: parsed.data.endDate,
        reason: parsed.data.reason,
        status: 'MENUNGGU',
        submitted_by: req.auth!.userId,
        submitted_by_name: req.auth!.fullName,
      })
      .select('*')
      .single();

    if (ins.error) {
      if (isMissingTableError(ins.error)) {
        res.status(503).json({
          error: 'Tabel pengajuan izin belum tersedia. Jalankan migrasi supabase/migrations/005_parent_hub.sql di SQL Editor Supabase.',
        });
        return;
      }
      throw new Error(ins.error.message);
    }

    // Also pre-fill attendance info if today is inside requested range and attendance table exists
    const todayIso = new Date().toISOString().slice(0, 10);
    if (
      db.attendanceTablesReady &&
      parsed.data.startDate <= todayIso &&
      parsed.data.endDate >= todayIso &&
      parsed.data.semesterId
    ) {
      const existingAtt = db.attendanceRecords.find(
        (a) => a.studentId === student.id && a.date === todayIso
      );
      await admin
        .from('daily_attendance')
        .upsert({
          id: existingAtt?.id ?? `att_${student.id}_${todayIso}`,
          student_id: student.id,
          class_id: student.classId,
          semester_id: parsed.data.semesterId,
          attendance_date: todayIso,
          status: parsed.data.leaveType,
          check_in_time: existingAtt?.checkInTime ?? '',
          note: existingAtt?.note ?? '',
          source: 'PARENT_PREINFO',
          parent_confirmed_by: req.auth!.userId,
          parent_confirmed_by_name: req.auth!.fullName,
          parent_confirmed_at: new Date().toISOString(),
          parent_note: parsed.data.reason,
        })
        .then(() => {}, () => {});
    }

    await admin
      .from('notifications')
      .insert({
        id: makeId('ntf'),
        target_role: 'GURU_KELAS',
        student_id: student.id,
        title: parsed.data.leaveType === 'SAKIT' ? 'Info Sakit dari Orang Tua' : 'Pengajuan Izin dari Orang Tua',
        message: `${student.nickname || student.fullName}: ${parsed.data.leaveType} (${parsed.data.startDate}${parsed.data.endDate !== parsed.data.startDate ? ` s.d. ${parsed.data.endDate}` : ''}) — ${parsed.data.reason}`,
        is_read: false,
      })
      .then(() => {}, () => {});

    res.status(201).json(mapLeaveRequest(ins.data as Record<string, unknown>));
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal mengirim pengajuan izin/sakit.',
    });
  }
});

app.put(
  '/api/leave-requests/:id/review',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['DITERIMA', 'DITOLAK']),
      reviewNote: z.string().trim().max(400).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Status tinjauan tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const cur = db.leaveRequests.find((l) => l.id === String(req.params.id));
      if (!cur) {
        res.status(404).json({ error: 'Pengajuan izin tidak ditemukan.' });
        return;
      }
      if (!canAccessStudent(db, req.auth!, cur.studentId)) {
        res.status(403).json({ error: 'Tidak memiliki akses meninjau pengajuan ini.' });
        return;
      }
      const upd = await admin
        .from('student_leave_requests')
        .update({
          status: parsed.data.status,
          review_note: parsed.data.reviewNote,
          reviewed_by: req.auth!.userId,
          reviewed_by_name: req.auth!.fullName,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', cur.id)
        .select('*')
        .single();
      assertDbOk('student_leave_requests', upd);
      res.json(mapLeaveRequest(upd.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui status pengajuan izin.',
      });
    }
  }
);

const parentMessageSchema = z.object({
  studentId: z.string().min(1),
  body: z.string().trim().min(2, 'Tuliskan pesan terlebih dahulu.').max(1200),
});

app.post('/api/parent-messages', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = parentMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Pesan tidak boleh kosong.',
    });
    return;
  }
  try {
    const admin = requireSupabaseAdmin();
    const { db } = await loadFullDatabase(admin);
    const student = await resolveStudentOrError(db, req.auth!, parsed.data.studentId, res);
    if (!student) return;

    const isParent = req.auth!.activeRole === 'ORANG_TUA';
    const ins = await admin
      .from('parent_messages')
      .insert({
        id: makeId('msg'),
        student_id: student.id,
        class_id: student.classId,
        sender_user_id: req.auth!.userId,
        sender_name: req.auth!.fullName,
        sender_role: req.auth!.activeRole,
        body: parsed.data.body,
        is_read_by_parent: isParent,
        is_read_by_teacher: !isParent,
      })
      .select('*')
      .single();

    if (ins.error) {
      if (isMissingTableError(ins.error)) {
        res.status(503).json({
          error: 'Tabel pesan belum tersedia. Jalankan migrasi supabase/migrations/005_parent_hub.sql di SQL Editor Supabase.',
        });
        return;
      }
      throw new Error(ins.error.message);
    }

    res.status(201).json(mapParentMessage(ins.data as Record<string, unknown>));
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal mengirim pesan.',
    });
  }
});

app.put('/api/parent-messages/mark-read', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({ studentId: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'studentId wajib diisi.' });
    return;
  }
  try {
    const admin = requireSupabaseAdmin();
    const { db } = await loadFullDatabase(admin);
    const student = await resolveStudentOrError(db, req.auth!, parsed.data.studentId, res);
    if (!student) return;

    const isParent = req.auth!.activeRole === 'ORANG_TUA';
    await admin
      .from('parent_messages')
      .update(isParent ? { is_read_by_parent: true } : { is_read_by_teacher: true })
      .eq('student_id', student.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal menandai pesan sudah dibaca.',
    });
  }
});

// =========================================================================
// PERENCANAAN TEMA & RPPH (006): lesson_plans CRUD
// =========================================================================
const lessonPlanSchema = z.object({
  id: z.string().optional(),
  semesterId: z.string().min(1),
  classId: z.string().nullable().optional(),
  campus: z.enum(['SEMUA', 'PUSAT', 'CABANG_DUTA_BINTARO']).optional().default('SEMUA'),
  planType: z.enum(['TEMA', 'RPPH']),
  title: z.string().trim().min(2).max(160),
  theme: z.string().trim().min(2).max(140),
  subTheme: z.string().trim().max(140).optional().default(''),
  weekNumber: z.number().int().min(1).max(52).nullable().optional(),
  planDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  ageGroup: z.string().trim().max(60).optional().default(''),
  adabFocus: z.string().trim().max(300).optional().default(''),
  hafalanFocus: z.string().trim().max(300).optional().default(''),
  objectives: z.string().trim().max(1200).optional().default(''),
  materials: z.string().trim().max(800).optional().default(''),
  openingActivity: z.string().trim().max(1500).optional().default(''),
  coreActivity: z.string().trim().max(2500).optional().default(''),
  closingActivity: z.string().trim().max(1500).optional().default(''),
  assessmentPlan: z.string().trim().max(1000).optional().default(''),
  status: z.enum(['DRAFT', 'SIAP', 'SELESAI']).optional().default('DRAFT'),
});

app.post(
  '/api/lesson-plans',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  async (req: AuthedRequest, res) => {
    const parsed = lessonPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data perencanaan Tema/RPPH belum lengkap atau tidak valid.' });
      return;
    }
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      if (parsed.data.classId && !canAccessClass(db, req.auth!, parsed.data.classId)) {
        res.status(403).json({ error: 'Anda tidak memiliki akses pada kelas ini.' });
        return;
      }
      const id = parsed.data.id || makeId('lp');
      const row = {
        id,
        semester_id: parsed.data.semesterId,
        class_id: parsed.data.classId || null,
        campus: parsed.data.campus,
        plan_type: parsed.data.planType,
        title: parsed.data.title,
        theme: parsed.data.theme,
        sub_theme: parsed.data.subTheme,
        week_number: parsed.data.weekNumber ?? null,
        plan_date: parsed.data.planDate || null,
        age_group: parsed.data.ageGroup,
        adab_focus: parsed.data.adabFocus,
        hafalan_focus: parsed.data.hafalanFocus,
        objectives: parsed.data.objectives,
        materials: parsed.data.materials,
        opening_activity: parsed.data.openingActivity,
        core_activity: parsed.data.coreActivity,
        closing_activity: parsed.data.closingActivity,
        assessment_plan: parsed.data.assessmentPlan,
        status: parsed.data.status,
        created_by: req.auth!.userId,
        created_by_name: req.auth!.fullName,
      };
      const up = await admin.from('lesson_plans').upsert(row).select('*').single();
      if (up.error) {
        if (isMissingTableError(up.error)) {
          res.status(503).json({
            error: 'Tabel perencanaan Tema & RPPH belum tersedia. Jalankan migrasi supabase/migrations/006_navigation_campus_rpph_admin_spmb.sql di SQL Editor Supabase.',
          });
          return;
        }
        throw new Error(up.error.message);
      }
      res.status(parsed.data.id ? 200 : 201).json(mapLessonPlan(up.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan perencanaan Tema/RPPH.',
      });
    }
  }
);

app.delete(
  '/api/lesson-plans/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { db } = await loadFullDatabase(admin);
      const cur = (db.lessonPlans ?? []).find((lp) => lp.id === String(req.params.id));
      if (!cur) {
        res.status(404).json({ error: 'Rencana pembelajaran tidak ditemukan.' });
        return;
      }
      if (cur.classId && !canAccessClass(db, req.auth!, cur.classId)) {
        res.status(403).json({ error: 'Anda tidak memiliki akses menghapus rencana ini.' });
        return;
      }
      const del = await admin.from('lesson_plans').delete().eq('id', cur.id);
      assertDbOk('lesson_plans', del);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus rencana pembelajaran.',
      });
    }
  }
);

// =========================================================================
// MODUL SPP & KEUANGAN (BENDAHARA / KEPSEK / SUPER_ADMIN; ORANG_TUA ANAK SENDIRI)
// GURU & ADMIN_SPMB DIBLOKIR TOTAL DI SERVER & RLS (007_spp_billing.sql)
// =========================================================================
const sppFeeTypeSchema = z.object({
  id: z.string().trim().max(120).optional(),
  name: z.string().trim().min(2, 'Nama jenis biaya minimal 2 karakter.').max(120),
  category: z
    .enum(['SPP_BULANAN', 'UANG_GEDUNG', 'KEGIATAN', 'SERAGAM', 'BUKU', 'LAINNYA'])
    .default('SPP_BULANAN'),
  campus: z.enum(['SEMUA', 'PUSAT', 'CABANG_DUTA_BINTARO']).default('SEMUA'),
  amount: z.coerce.number().int().min(0, 'Nominal tidak boleh negatif.').max(100_000_000),
  billingCycle: z.enum(['BULANAN', 'SEKALI', 'SEMESTER']).default('BULANAN'),
  description: z.string().trim().max(400).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

app.post(
  '/api/spp/fee-types',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'BENDAHARA'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = sppFeeTypeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data jenis biaya tidak valid.' });
        return;
      }
      const admin = requireSupabaseAdmin();
      const id = parsed.data.id?.trim() || makeId('fee');
      const row = {
        id,
        name: parsed.data.name,
        category: parsed.data.category,
        campus: parsed.data.campus,
        amount: parsed.data.amount,
        billing_cycle: parsed.data.billingCycle,
        description: parsed.data.description,
        is_active: parsed.data.isActive,
        created_by: req.auth!.userId,
      };
      const up = await admin.from('spp_fee_types').upsert(row).select('*').single();
      if (up.error) {
        if (isMissingTableError(up.error)) {
          res.status(503).json({
            error: 'Tabel SPP belum tersedia. Jalankan migrasi supabase/migrations/007_spp_billing.sql di SQL Editor Supabase.',
          });
          return;
        }
        throw new Error(up.error.message);
      }
      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: parsed.data.id ? 'SPP_UPDATE_FEE_TYPE' : 'SPP_CREATE_FEE_TYPE',
        entityType: 'SPP_FEE_TYPE',
        entityId: id,
        summary: `${parsed.data.id ? 'Memperbarui' : 'Menambah'} jenis biaya "${parsed.data.name}" (Rp ${parsed.data.amount.toLocaleString('id-ID')}).`,
      });
      res.status(parsed.data.id ? 200 : 201).json(mapSppFeeType(up.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan jenis biaya.',
      });
    }
  }
);

app.delete(
  '/api/spp/fee-types/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'BENDAHARA'),
  async (req: AuthedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const targetId = String(req.params.id);
      const del = await admin.from('spp_fee_types').delete().eq('id', targetId).select('id, name').maybeSingle();
      if (del.error) {
        if (isMissingTableError(del.error)) {
          res.status(503).json({
            error: 'Tabel SPP belum tersedia. Jalankan migrasi supabase/migrations/007_spp_billing.sql di SQL Editor Supabase.',
          });
          return;
        }
        throw new Error(del.error.message);
      }
      if (!del.data) {
        res.status(404).json({ error: 'Jenis biaya tidak ditemukan.' });
        return;
      }
      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'SPP_DELETE_FEE_TYPE',
        entityType: 'SPP_FEE_TYPE',
        entityId: targetId,
        summary: `Menghapus jenis biaya "${String(del.data.name ?? targetId)}".`,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus jenis biaya.',
      });
    }
  }
);

const createSppInvoiceSchema = z.object({
  studentId: z.string().trim().min(1, 'Murid wajib dipilih.'),
  semesterId: z.string().trim().nullable().optional(),
  feeTypeId: z.string().trim().nullable().optional(),
  feeTypeName: z.string().trim().min(2).max(120).optional(),
  billingMonth: z.coerce.number().int().min(1).max(12),
  billingYear: z.coerce.number().int().min(2020).max(2100),
  amount: z.coerce.number().int().min(0).max(100_000_000).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal jatuh tempo tidak valid.'),
  note: z.string().trim().max(400).optional().default(''),
});

app.post(
  '/api/spp/invoices',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'BENDAHARA'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = createSppInvoiceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data tagihan tidak valid.' });
        return;
      }
      const admin = requireSupabaseAdmin();
      const stuRes = await admin
        .from('students')
        .select('id, full_name, class_id, campus, parent_id')
        .eq('id', parsed.data.studentId)
        .maybeSingle();
      if (stuRes.error || !stuRes.data) {
        res.status(404).json({ error: 'Murid tidak ditemukan.' });
        return;
      }

      let feeTypeName = parsed.data.feeTypeName?.trim() || 'SPP Bulanan';
      let amount = parsed.data.amount ?? 0;
      let resolvedFeeTypeId: string | null = null;
      if (parsed.data.feeTypeId) {
        const feeRes = await admin
          .from('spp_fee_types')
          .select('id, name, amount')
          .eq('id', parsed.data.feeTypeId)
          .maybeSingle();
        if (feeRes.error && isMissingTableError(feeRes.error)) {
          res.status(503).json({
            error: 'Tabel SPP belum tersedia. Jalankan migrasi supabase/migrations/007_spp_billing.sql di SQL Editor Supabase.',
          });
          return;
        }
        if (feeRes.data) {
          resolvedFeeTypeId = String(feeRes.data.id);
          feeTypeName = parsed.data.feeTypeName?.trim() || String(feeRes.data.name);
          if (parsed.data.amount === undefined) {
            amount = Math.max(0, Math.round(Number(feeRes.data.amount ?? 0)));
          }
        }
      }

      const stuCampus =
        String(stuRes.data.campus ?? '').toUpperCase() === 'CABANG_DUTA_BINTARO'
          ? 'CABANG_DUTA_BINTARO'
          : 'PUSAT';
      const invId = makeId('inv');
      const invoiceNumber = makeSppInvoiceNumber(parsed.data.billingYear, parsed.data.billingMonth);

      const ins = await admin
        .from('spp_invoices')
        .insert({
          id: invId,
          invoice_number: invoiceNumber,
          student_id: stuRes.data.id,
          class_id: stuRes.data.class_id,
          campus: stuCampus,
          semester_id: parsed.data.semesterId || null,
          fee_type_id: resolvedFeeTypeId,
          fee_type_name: feeTypeName,
          billing_month: parsed.data.billingMonth,
          billing_year: parsed.data.billingYear,
          amount,
          due_date: parsed.data.dueDate,
          status: 'BELUM_BAYAR',
          created_by: req.auth!.userId,
          created_by_name: req.auth!.fullName,
        })
        .select('*')
        .single();

      if (ins.error) {
        if (isMissingTableError(ins.error)) {
          res.status(503).json({
            error: 'Tabel SPP belum tersedia. Jalankan migrasi supabase/migrations/007_spp_billing.sql di SQL Editor Supabase.',
          });
          return;
        }
        if (ins.error.code === '23505') {
          res.status(409).json({
            error: 'Tagihan aktif untuk murid, jenis biaya, dan bulan tersebut sudah ada.',
          });
          return;
        }
        throw new Error(ins.error.message);
      }

      await appendSppStatusLog(admin, {
        invoiceId: invId,
        studentId: String(stuRes.data.id),
        action: 'CREATE_INVOICE',
        previousStatus: '',
        newStatus: 'BELUM_BAYAR',
        note:
          parsed.data.note ||
          `Tagihan ${feeTypeName} periode ${parsed.data.billingMonth}/${parsed.data.billingYear} sebesar Rp ${amount.toLocaleString('id-ID')}.`,
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
      });

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'SPP_CREATE_INVOICE',
        entityType: 'SPP_INVOICE',
        entityId: invId,
        summary: `Membuat tagihan ${invoiceNumber} (${feeTypeName}) untuk ${String(stuRes.data.full_name)} Rp ${amount.toLocaleString('id-ID')}.`,
      });

      if (stuRes.data.parent_id) {
        await admin.from('notifications').insert({
          id: makeId('notif'),
          title: `Tagihan SPP Baru — ${feeTypeName}`,
          message: `Tagihan ${invoiceNumber} sebesar Rp ${amount.toLocaleString('id-ID')} jatuh tempo ${parsed.data.dueDate}.`,
          type: 'INFO',
          target_role: 'ORANG_TUA',
          student_id: stuRes.data.id,
        });
      }

      res.status(201).json(mapSppInvoice(ins.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal membuat tagihan SPP.',
      });
    }
  }
);

const generateSppSchema = z.object({
  feeTypeId: z.string().trim().min(1, 'Pilih jenis biaya terlebih dahulu.'),
  semesterId: z.string().trim().nullable().optional(),
  billingMonth: z.coerce.number().int().min(1).max(12),
  billingYear: z.coerce.number().int().min(2020).max(2100),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal jatuh tempo tidak valid.'),
  campus: z.enum(['SEMUA', 'PUSAT', 'CABANG_DUTA_BINTARO']).optional().default('SEMUA'),
  classId: z.string().trim().optional().default(''),
  overrideAmount: z.coerce.number().int().min(0).max(100_000_000).optional(),
});

app.post(
  '/api/spp/invoices/generate',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'BENDAHARA'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = generateSppSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Parameter generate tagihan tidak valid.' });
        return;
      }
      const admin = requireSupabaseAdmin();
      const feeRes = await admin
        .from('spp_fee_types')
        .select('*')
        .eq('id', parsed.data.feeTypeId)
        .maybeSingle();
      if (feeRes.error) {
        if (isMissingTableError(feeRes.error)) {
          res.status(503).json({
            error: 'Tabel SPP belum tersedia. Jalankan migrasi supabase/migrations/007_spp_billing.sql di SQL Editor Supabase.',
          });
          return;
        }
        throw new Error(feeRes.error.message);
      }
      if (!feeRes.data) {
        res.status(404).json({ error: 'Jenis biaya tidak ditemukan.' });
        return;
      }

      const feeName = String(feeRes.data.name);
      const feeAmount =
        parsed.data.overrideAmount !== undefined
          ? parsed.data.overrideAmount
          : Math.max(0, Math.round(Number(feeRes.data.amount ?? 0)));

      let stuQuery = admin
        .from('students')
        .select('id, full_name, class_id, campus, status, parent_id')
        .eq('status', 'AKTIF');
      if (parsed.data.classId) {
        stuQuery = stuQuery.eq('class_id', parsed.data.classId);
      }
      const stuRes = await stuQuery;
      if (stuRes.error) throw new Error(stuRes.error.message);

      const targetStudents = (stuRes.data ?? []).filter((s) => {
        const campus =
          String(s.campus ?? '').toUpperCase() === 'CABANG_DUTA_BINTARO'
            ? 'CABANG_DUTA_BINTARO'
            : 'PUSAT';
        if (parsed.data.campus !== 'SEMUA' && campus !== parsed.data.campus) return false;
        const feeCampus = String(feeRes.data.campus ?? 'SEMUA').toUpperCase();
        if (feeCampus !== 'SEMUA' && campus !== feeCampus) return false;
        return true;
      });

      const existingRes = await admin
        .from('spp_invoices')
        .select('student_id')
        .eq('fee_type_id', parsed.data.feeTypeId)
        .eq('billing_year', parsed.data.billingYear)
        .eq('billing_month', parsed.data.billingMonth)
        .neq('status', 'DIBATALKAN');
      if (existingRes.error && !isMissingTableError(existingRes.error)) {
        throw new Error(existingRes.error.message);
      }
      const existingIds = new Set((existingRes.data ?? []).map((r) => String(r.student_id)));

      let createdCount = 0;
      let skippedCount = 0;

      for (const stu of targetStudents) {
        const sid = String(stu.id);
        if (existingIds.has(sid)) {
          skippedCount++;
          continue;
        }
        const stuCampus =
          String(stu.campus ?? '').toUpperCase() === 'CABANG_DUTA_BINTARO'
            ? 'CABANG_DUTA_BINTARO'
            : 'PUSAT';
        const invId = makeId('inv');
        const invoiceNumber = makeSppInvoiceNumber(parsed.data.billingYear, parsed.data.billingMonth);
        const ins = await admin.from('spp_invoices').insert({
          id: invId,
          invoice_number: invoiceNumber,
          student_id: sid,
          class_id: String(stu.class_id),
          campus: stuCampus,
          semester_id: parsed.data.semesterId || null,
          fee_type_id: parsed.data.feeTypeId,
          fee_type_name: feeName,
          billing_month: parsed.data.billingMonth,
          billing_year: parsed.data.billingYear,
          amount: feeAmount,
          due_date: parsed.data.dueDate,
          status: 'BELUM_BAYAR',
          created_by: req.auth!.userId,
          created_by_name: req.auth!.fullName,
        });
        if (!ins.error) {
          createdCount++;
          await appendSppStatusLog(admin, {
            invoiceId: invId,
            studentId: sid,
            action: 'GENERATE_MONTHLY',
            previousStatus: '',
            newStatus: 'BELUM_BAYAR',
            note: `Generate massal ${feeName} periode ${parsed.data.billingMonth}/${parsed.data.billingYear}.`,
            actorId: req.auth!.userId,
            actorName: req.auth!.fullName,
            actorRole: req.auth!.activeRole,
          });
        } else if (ins.error.code === '23505') {
          skippedCount++;
        } else {
          throw new Error(ins.error.message);
        }
      }

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'SPP_GENERATE_MONTHLY',
        entityType: 'SPP_INVOICE',
        entityId: `${parsed.data.feeTypeId}-${parsed.data.billingYear}-${parsed.data.billingMonth}`,
        summary: `Generate tagihan ${feeName} (${parsed.data.billingMonth}/${parsed.data.billingYear}): ${createdCount} dibuat, ${skippedCount} dilewati (sudah ada).`,
      });

      res.json({ createdCount, skippedCount, totalTargets: targetStudents.length });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal membuat tagihan bulanan massal.',
      });
    }
  }
);

const uploadSppProofSchema = z.object({
  proofDataUrl: z.string().min(20, 'File bukti pembayaran wajib dipilih.'),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal bayar tidak valid.'),
  paymentMethod: z.string().trim().min(2).max(60).optional().default('Transfer Bank'),
  proofNote: z.string().trim().max(400).optional().default(''),
});

app.post(
  '/api/spp/invoices/:id/proof',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'BENDAHARA', 'ORANG_TUA'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = uploadSppProofSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data bukti bayar tidak valid.' });
        return;
      }

      const admin = requireSupabaseAdmin();
      const invId = String(req.params.id);
      const invRes = await admin.from('spp_invoices').select('*').eq('id', invId).maybeSingle();
      if (invRes.error) {
        if (isMissingTableError(invRes.error)) {
          res.status(503).json({
            error: 'Tabel SPP belum tersedia. Jalankan migrasi supabase/migrations/007_spp_billing.sql di SQL Editor Supabase.',
          });
          return;
        }
        throw new Error(invRes.error.message);
      }
      if (!invRes.data) {
        res.status(404).json({ error: 'Tagihan tidak ditemukan.' });
        return;
      }

      const studentId = String(invRes.data.student_id);
      // STRICT ownership check for ORANG_TUA
      if (req.auth!.activeRole === 'ORANG_TUA') {
        const stuRes = await admin
          .from('students')
          .select('id, parent_id')
          .eq('id', studentId)
          .maybeSingle();
        if (!stuRes.data || !req.auth!.parentId || stuRes.data.parent_id !== req.auth!.parentId) {
          res.status(403).json({ error: 'Anda hanya dapat mengunggah bukti bayar untuk tagihan ananda sendiri.' });
          return;
        }
      }

      const prevStatus = String(invRes.data.status);
      if (prevStatus === 'LUNAS' || prevStatus === 'DIBATALKAN') {
        res.status(400).json({ error: 'Tagihan yang sudah lunas atau dibatalkan tidak dapat diubah buktinya.' });
        return;
      }

      // Reuse strict MIME + <= 3MB + magic-bytes validator
      const doc = parseAndValidateSpmbDocument(parsed.data.proofDataUrl, 'Bukti Pembayaran');
      const uploaded = await uploadSppProofFile(admin, studentId, invId, doc);

      const upd = await admin
        .from('spp_invoices')
        .update({
          status: 'MENUNGGU_VERIFIKASI',
          payment_method: parsed.data.paymentMethod,
          payment_date: parsed.data.paymentDate,
          proof_file_ref: uploaded.storageRef,
          proof_file_name: uploaded.fileName,
          proof_mime_type: uploaded.mimeType,
          proof_uploaded_at: new Date().toISOString(),
          proof_uploaded_by: req.auth!.userId,
          proof_note: parsed.data.proofNote,
        })
        .eq('id', invId)
        .select('*')
        .single();
      if (upd.error) throw new Error(upd.error.message);

      await appendSppStatusLog(admin, {
        invoiceId: invId,
        studentId,
        action: 'UPLOAD_PROOF',
        previousStatus: prevStatus,
        newStatus: 'MENUNGGU_VERIFIKASI',
        note: parsed.data.proofNote || `Bukti transfer (${parsed.data.paymentMethod}) diunggah.`,
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
      });

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'SPP_UPLOAD_PROOF',
        entityType: 'SPP_INVOICE',
        entityId: invId,
        summary: `Bukti bayar tagihan ${String(invRes.data.invoice_number)} diunggah oleh ${req.auth!.fullName}.`,
      });

      await admin.from('notifications').insert({
        id: makeId('notif'),
        title: `Bukti Bayar Menunggu Verifikasi`,
        message: `Tagihan ${String(invRes.data.invoice_number)} telah memiliki bukti bayar baru untuk diverifikasi.`,
        type: 'INFO',
        target_role: 'BENDAHARA',
        student_id: studentId,
      });

      res.json(mapSppInvoice(upd.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengunggah bukti pembayaran.',
      });
    }
  }
);

app.get(
  '/api/spp/invoices/:id/proof-url',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'BENDAHARA', 'ORANG_TUA'),
  async (req: AuthedRequest, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const admin = requireSupabaseAdmin();
      const invId = String(req.params.id);
      const invRes = await admin
        .from('spp_invoices')
        .select('id, student_id, proof_file_ref, proof_file_name, proof_mime_type')
        .eq('id', invId)
        .maybeSingle();
      if (invRes.error || !invRes.data) {
        res.status(404).json({ error: 'Tagihan tidak ditemukan.' });
        return;
      }

      if (req.auth!.activeRole === 'ORANG_TUA') {
        const stuRes = await admin
          .from('students')
          .select('id, parent_id')
          .eq('id', String(invRes.data.student_id))
          .maybeSingle();
        if (!stuRes.data || !req.auth!.parentId || stuRes.data.parent_id !== req.auth!.parentId) {
          res.status(403).json({ error: 'Akses ditolak.' });
          return;
        }
      }

      const proofRef = String(invRes.data.proof_file_ref ?? '');
      if (!proofRef) {
        res.status(404).json({ error: 'Belum ada bukti bayar pada tagihan ini.' });
        return;
      }
      const signedUrl = await createSppProofSignedUrl(admin, proofRef, 300);
      if (!signedUrl) {
        res.status(404).json({ error: 'Tidak dapat membuat tautan sementara bukti bayar.' });
        return;
      }
      res.json({
        signedUrl,
        fileName: String(invRes.data.proof_file_name ?? 'bukti-bayar'),
        mimeType: String(invRes.data.proof_mime_type ?? ''),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengakses bukti pembayaran.',
      });
    }
  }
);

const verifySppSchema = z.object({
  status: z.enum(['LUNAS', 'DITOLAK', 'BELUM_BAYAR', 'DIBATALKAN']),
  note: z.string().trim().max(400).optional().default(''),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  paymentMethod: z.string().trim().max(60).optional(),
});

app.post(
  '/api/spp/invoices/:id/verify',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'BENDAHARA'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = verifySppSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data verifikasi tidak valid.' });
        return;
      }

      const admin = requireSupabaseAdmin();
      const invId = String(req.params.id);
      const invRes = await admin.from('spp_invoices').select('*').eq('id', invId).maybeSingle();
      if (invRes.error) {
        if (isMissingTableError(invRes.error)) {
          res.status(503).json({
            error: 'Tabel SPP belum tersedia. Jalankan migrasi supabase/migrations/007_spp_billing.sql di SQL Editor Supabase.',
          });
          return;
        }
        throw new Error(invRes.error.message);
      }
      if (!invRes.data) {
        res.status(404).json({ error: 'Tagihan tidak ditemukan.' });
        return;
      }

      const prevStatus = String(invRes.data.status);
      const nextStatus = parsed.data.status;
      if (nextStatus === 'DITOLAK' && parsed.data.note.trim().length < 3) {
        res.status(400).json({ error: 'Tuliskan alasan singkat penolakan bukti bayar.' });
        return;
      }

      const actionMap: Record<typeof nextStatus, string> = {
        LUNAS: 'VERIFY_PAID',
        DITOLAK: 'REJECT_PROOF',
        BELUM_BAYAR: 'MARK_UNPAID',
        DIBATALKAN: 'CANCEL_INVOICE',
      };

      const updPayload: Record<string, unknown> = {
        status: nextStatus,
        verified_by: req.auth!.userId,
        verified_by_name: req.auth!.fullName,
        verified_at: new Date().toISOString(),
        verification_note: parsed.data.note,
      };
      if (nextStatus === 'LUNAS' && !invRes.data.payment_date) {
        updPayload.payment_date = parsed.data.paymentDate ?? new Date().toISOString().slice(0, 10);
      } else if (parsed.data.paymentDate) {
        updPayload.payment_date = parsed.data.paymentDate;
      }
      if (parsed.data.paymentMethod) {
        updPayload.payment_method = parsed.data.paymentMethod;
      }

      const upd = await admin
        .from('spp_invoices')
        .update(updPayload)
        .eq('id', invId)
        .select('*')
        .single();
      if (upd.error) throw new Error(upd.error.message);

      const studentId = String(invRes.data.student_id);
      await appendSppStatusLog(admin, {
        invoiceId: invId,
        studentId,
        action: actionMap[nextStatus],
        previousStatus: prevStatus,
        newStatus: nextStatus,
        note: parsed.data.note || `Status diubah dari ${prevStatus} ke ${nextStatus}.`,
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
      });

      await appendAuditLogDb(admin, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: `SPP_${actionMap[nextStatus]}`,
        entityType: 'SPP_INVOICE',
        entityId: invId,
        summary: `Tagihan ${String(invRes.data.invoice_number)}: ${prevStatus} → ${nextStatus}${parsed.data.note ? ` (${parsed.data.note})` : ''}.`,
      });

      if (nextStatus === 'LUNAS' || nextStatus === 'DITOLAK') {
        await admin.from('notifications').insert({
          id: makeId('notif'),
          title:
            nextStatus === 'LUNAS'
              ? `Pembayaran SPP Lunas — ${String(invRes.data.fee_type_name)}`
              : `Bukti Pembayaran Perlu Diperbaiki`,
          message:
            nextStatus === 'LUNAS'
              ? `Tagihan ${String(invRes.data.invoice_number)} telah diverifikasi lunas oleh ${req.auth!.fullName}.`
              : `Bukti bayar ${String(invRes.data.invoice_number)} ditolak: ${parsed.data.note}. Mohon unggah ulang.`,
          type: nextStatus === 'LUNAS' ? 'SUCCESS' : 'WARNING',
          target_role: 'ORANG_TUA',
          student_id: studentId,
        });
      }

      res.json(mapSppInvoice(upd.data as Record<string, unknown>));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui status tagihan.',
      });
    }
  }
);

export default app;


