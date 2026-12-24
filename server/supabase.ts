import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { parseBase64Image, safeStorageSegment } from './store.ts';

export const STORAGE_BUCKETS = {
  SCHOOL_ASSETS: 'school-assets',
  STUDENT_PHOTOS: 'student-photos',
  PORTFOLIOS: 'portfolios',
} as const;

export type PrivateBucketName =
  | typeof STORAGE_BUCKETS.STUDENT_PHOTOS
  | typeof STORAGE_BUCKETS.PORTFOLIOS;

export function getSupabasePublicConfig() {
  const url = (
    process.env.SUPABASE_URL ??
    process.env.VITE_SUPABASE_URL ??
    ''
  ).trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    ''
  ).trim();
  return { url, publishableKey };
}

export function getSupabaseAdminConfig() {
  const url = (
    process.env.SUPABASE_URL ??
    process.env.VITE_SUPABASE_URL ??
    ''
  ).trim();
  // SERVER-ONLY secret key (never exposed with VITE_ prefix).
  // Supports both new SUPABASE_SECRET_KEY (sb_secret_...) and legacy SUPABASE_SERVICE_ROLE_KEY.
  const secretKey = (process.env.SUPABASE_SECRET_KEY ?? '').trim();
  const legacyServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  const isValidServerKey = (k: string) => Boolean(k && !k.startsWith('sb_publishable_'));
  const serviceRoleKey = isValidServerKey(secretKey)
    ? secretKey
    : isValidServerKey(legacyServiceRoleKey)
    ? legacyServiceRoleKey
    : secretKey || legacyServiceRoleKey;
  return { url, serviceRoleKey };
}

export function getSupabaseJwksUrl(): string {
  const explicit = (process.env.SUPABASE_JWKS_URL ?? '').trim();
  if (explicit) return explicit;
  const { url } = getSupabasePublicConfig();
  return url ? `${url.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json` : '';
}

export function isSupabaseAdminConfigured(): boolean {
  const { url, serviceRoleKey } = getSupabaseAdminConfig();
  return Boolean(url && serviceRoleKey && !serviceRoleKey.startsWith('sb_publishable_'));
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedAdminKeyFingerprint = '';

export function getSupabaseAdminClient(): SupabaseClient | null {
  const { url, serviceRoleKey } = getSupabaseAdminConfig();
  if (!url || !serviceRoleKey || serviceRoleKey.startsWith('sb_publishable_')) {
    return null;
  }
  const fingerprint = `${url}:${serviceRoleKey.slice(-8)}`;
  if (cachedAdminClient && cachedAdminKeyFingerprint === fingerprint) {
    return cachedAdminClient;
  }
  cachedAdminClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  cachedAdminKeyFingerprint = fingerprint;
  return cachedAdminClient;
}

export function getSupabasePublicClient(): SupabaseClient | null {
  const { url, publishableKey } = getSupabasePublicConfig();
  if (!url || !publishableKey) return null;
  return createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function requireSupabaseAdmin(): SupabaseClient {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server. Tambahkan variabel SUPABASE_SERVICE_ROLE_KEY (tanpa prefix VITE_) pada environment server.'
    );
  }
  return client;
}

// Stored reference format for private objects: "storage://<bucket>/<path>"
export function makePrivateStorageRef(bucket: PrivateBucketName, objectPath: string): string {
  return `storage://${bucket}/${objectPath}`;
}

export function parsePrivateStorageRef(
  ref: string | null | undefined
): { bucket: PrivateBucketName; path: string } | null {
  if (!ref || !ref.startsWith('storage://')) return null;
  const rest = ref.slice('storage://'.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx <= 0) return null;
  const bucket = rest.slice(0, slashIdx);
  const objectPath = rest.slice(slashIdx + 1);
  if (
    bucket !== STORAGE_BUCKETS.STUDENT_PHOTOS &&
    bucket !== STORAGE_BUCKETS.PORTFOLIOS
  ) {
    return null;
  }
  if (!objectPath || objectPath.includes('..')) return null;
  return { bucket, path: objectPath };
}

export async function uploadPrivateImage(
  bucket: PrivateBucketName,
  studentId: string,
  dataUrl: string,
  originalName = 'dokumen'
): Promise<{ storageRef: string; fileName: string; mimeType: string; signedUrl: string }> {
  const admin = requireSupabaseAdmin();
  const parsed = parseBase64Image(dataUrl, originalName);
  const safeStudent = safeStorageSegment(studentId);
  const objectPath = `${safeStudent}/${parsed.safeFileName}`;

  const uploadRes = await admin.storage.from(bucket).upload(objectPath, parsed.buffer, {
    contentType: parsed.mimeType,
    upsert: false,
  });
  if (uploadRes.error) {
    throw new Error(`Gagal mengunggah file ke Storage privat: ${uploadRes.error.message}`);
  }

  const signedRes = await admin.storage
    .from(bucket)
    .createSignedUrl(objectPath, 60 * 60); // 1 hour
  if (signedRes.error || !signedRes.data?.signedUrl) {
    throw new Error('File tersimpan tetapi gagal membuat signed URL.');
  }

  return {
    storageRef: makePrivateStorageRef(bucket, objectPath),
    fileName: parsed.safeFileName,
    mimeType: parsed.mimeType,
    signedUrl: signedRes.data.signedUrl,
  };
}

export async function uploadPublicSchoolLogo(
  dataUrl: string,
  originalName = 'logo-sekolah'
): Promise<string> {
  const admin = requireSupabaseAdmin();
  const parsed = parseBase64Image(dataUrl, originalName);
  const objectPath = `logos/${parsed.safeFileName}`;
  const uploadRes = await admin.storage
    .from(STORAGE_BUCKETS.SCHOOL_ASSETS)
    .upload(objectPath, parsed.buffer, {
      contentType: parsed.mimeType,
      upsert: false,
    });
  if (uploadRes.error) {
    throw new Error(`Gagal mengunggah logo sekolah: ${uploadRes.error.message}`);
  }
  const pub = admin.storage
    .from(STORAGE_BUCKETS.SCHOOL_ASSETS)
    .getPublicUrl(objectPath);
  return pub.data.publicUrl;
}

export async function createSignedUrlForRef(
  ref: string | null | undefined,
  expiresInSeconds = 3600
): Promise<string | null> {
  const parsed = parsePrivateStorageRef(ref);
  if (!parsed) return null;
  const admin = getSupabaseAdminClient();
  if (!admin) return null;
  const res = await admin.storage
    .from(parsed.bucket)
    .createSignedUrl(parsed.path, expiresInSeconds);
  if (res.error || !res.data?.signedUrl) return null;
  return res.data.signedUrl;
}

export async function createSignedUrlsBatch(
  bucket: PrivateBucketName,
  refs: string[],
  expiresInSeconds = 3600
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const admin = getSupabaseAdminClient();
  if (!admin || refs.length === 0) return result;

  const paths: string[] = [];
  const pathToRefs = new Map<string, string[]>();
  for (const ref of refs) {
    const parsed = parsePrivateStorageRef(ref);
    if (!parsed || parsed.bucket !== bucket) continue;
    if (!pathToRefs.has(parsed.path)) {
      paths.push(parsed.path);
      pathToRefs.set(parsed.path, []);
    }
    pathToRefs.get(parsed.path)!.push(ref);
  }
  if (paths.length === 0) return result;

  const signedRes = await admin.storage
    .from(bucket)
    .createSignedUrls(paths, expiresInSeconds);
  if (signedRes.error || !signedRes.data) return result;

  for (const row of signedRes.data) {
    if (row.path && row.signedUrl) {
      const originalRefs = pathToRefs.get(row.path) ?? [];
      for (const orig of originalRefs) {
        result.set(orig, row.signedUrl);
      }
    }
  }
  return result;
}

export async function deletePrivateStorageRefs(
  refs: Array<string | null | undefined>
): Promise<void> {
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  const byBucket = new Map<PrivateBucketName, string[]>();
  for (const ref of refs) {
    const parsed = parsePrivateStorageRef(ref);
    if (!parsed) continue;
    const list = byBucket.get(parsed.bucket) ?? [];
    list.push(parsed.path);
    byBucket.set(parsed.bucket, list);
  }
  for (const [bucket, paths] of byBucket.entries()) {
    if (paths.length > 0) {
      await admin.storage.from(bucket).remove(paths);
    }
  }
}

export interface SupabaseTableCheck {
  table: string;
  exists: boolean;
  rowCount: number | null;
  error?: string;
}

const CHECK_TABLES = [
  'schools',
  'profiles',
  'classes',
  'domains',
  'subdomains',
  'indicators',
  'students',
  'baseline_assessments',
  'semester_reports',
] as const;

export async function checkSupabaseStatus(): Promise<{
  configured: boolean;
  serviceRoleConfigured: boolean;
  reachable: boolean;
  ready: boolean;
  projectUrl: string;
  message: string;
  tables: SupabaseTableCheck[];
}> {
  const { url, publishableKey } = getSupabasePublicConfig();
  const { serviceRoleKey } = getSupabaseAdminConfig();
  if (!url || (!publishableKey && !serviceRoleKey)) {
    return {
      configured: false,
      serviceRoleConfigured: Boolean(serviceRoleKey),
      reachable: false,
      ready: false,
      projectUrl: '',
      message: 'Variabel SUPABASE_URL atau kunci Supabase belum diatur.',
      tables: [],
    };
  }

  const supabase = getSupabaseAdminClient() ?? getSupabasePublicClient()!;
  const tables: SupabaseTableCheck[] = [];
  let reachable = false;
  let allExist = true;

  for (const table of CHECK_TABLES) {
    try {
      const res = await supabase
        .from(table)
        .select('id', { count: 'exact' })
        .limit(1);
      if (!res.error) {
        reachable = true;
        tables.push({ table, exists: true, rowCount: res.count ?? 0 });
      } else {
        const isMissing =
          res.error.code === 'PGRST205' ||
          res.error.code === '42P01' ||
          res.status === 404;
        if (isMissing) {
          reachable = true;
          allExist = false;
          tables.push({
            table,
            exists: false,
            rowCount: null,
            error: 'Tabel belum dibuat',
          });
        } else {
          reachable = true;
          allExist = false;
          tables.push({
            table,
            exists: false,
            rowCount: null,
            error: res.error.message,
          });
        }
      }
    } catch (err) {
      allExist = false;
      tables.push({
        table,
        exists: false,
        rowCount: null,
        error: err instanceof Error ? err.message : 'Gagal terhubung',
      });
    }
  }

  const message = !serviceRoleKey
    ? 'Kunci server SUPABASE_SERVICE_ROLE_KEY belum diatur. Tambahkan pada environment server (tanpa prefix VITE_) agar Supabase Auth, Storage privat, dan repositori server aktif penuh.'
    : !reachable
    ? 'Tidak dapat menjangkau server Supabase. Periksa SUPABASE_URL dan kunci akses.'
    : allExist
    ? 'Supabase menjadi satu-satunya sumber data & autentikasi. Seluruh tabel inti siap.'
    : 'Terhubung ke Supabase, tetapi migrasi 001_initial_schema_rls.sql belum dijalankan di SQL Editor.';

  return {
    configured: true,
    serviceRoleConfigured: Boolean(serviceRoleKey),
    reachable,
    ready: Boolean(serviceRoleKey) && reachable && allExist,
    projectUrl: url,
    message,
    tables,
  };
}
