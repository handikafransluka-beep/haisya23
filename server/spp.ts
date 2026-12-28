import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  CampusCode,
  LessonPlanCampus,
  SppBillingCycle,
  SppFeeCategory,
  SppFeeType,
  SppInvoice,
  SppInvoiceStatus,
  SppStatusLog,
  SppSummaryStats,
  UserRole,
} from '../src/types.ts';
import type { ParsedSpmbDocument } from './spmb.ts';
import { safeStorageSegment } from './store.ts';
import { isMissingTableError } from './supabaseRepo.ts';

export const SPP_PROOFS_BUCKET = 'spp-proofs';

export function makeSppInvoiceNumber(year: number, month: number): string {
  const mm = String(month).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SPP-${year}${mm}-${rand}`;
}

export function mapSppFeeType(r: Record<string, unknown>): SppFeeType {
  const rawCat = String(r.category ?? 'SPP_BULANAN').toUpperCase();
  const validCats: SppFeeCategory[] = [
    'SPP_BULANAN',
    'UANG_GEDUNG',
    'KEGIATAN',
    'SERAGAM',
    'BUKU',
    'LAINNYA',
  ];
  const category: SppFeeCategory = validCats.includes(rawCat as SppFeeCategory)
    ? (rawCat as SppFeeCategory)
    : 'SPP_BULANAN';

  const rawCycle = String(r.billing_cycle ?? 'BULANAN').toUpperCase();
  const billingCycle: SppBillingCycle =
    rawCycle === 'SEKALI' || rawCycle === 'SEMESTER' ? rawCycle : 'BULANAN';

  const rawCampus = String(r.campus ?? 'SEMUA').toUpperCase();
  const campus: LessonPlanCampus =
    rawCampus === 'PUSAT' || rawCampus === 'CABANG_DUTA_BINTARO' ? rawCampus : 'SEMUA';

  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    category,
    campus,
    amount: Math.max(0, Math.round(Number(r.amount ?? 0))),
    billingCycle,
    description: String(r.description ?? ''),
    isActive: r.is_active !== false,
    createdBy: r.created_by ? String(r.created_by) : null,
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapSppInvoice(r: Record<string, unknown>): SppInvoice {
  const rawCampus = String(r.campus ?? 'PUSAT').toUpperCase();
  const campus: CampusCode =
    rawCampus === 'CABANG_DUTA_BINTARO' ? 'CABANG_DUTA_BINTARO' : 'PUSAT';

  const rawStatus = String(r.status ?? 'BELUM_BAYAR').toUpperCase();
  const validStatuses: SppInvoiceStatus[] = [
    'BELUM_BAYAR',
    'MENUNGGU_VERIFIKASI',
    'LUNAS',
    'DITOLAK',
    'DIBATALKAN',
  ];
  const status: SppInvoiceStatus = validStatuses.includes(rawStatus as SppInvoiceStatus)
    ? (rawStatus as SppInvoiceStatus)
    : 'BELUM_BAYAR';

  const proofRef = String(r.proof_file_ref ?? '');

  return {
    id: String(r.id),
    invoiceNumber: String(r.invoice_number ?? ''),
    studentId: String(r.student_id ?? ''),
    classId: String(r.class_id ?? ''),
    campus,
    semesterId: r.semester_id ? String(r.semester_id) : null,
    feeTypeId: r.fee_type_id ? String(r.fee_type_id) : null,
    feeTypeName: String(r.fee_type_name ?? ''),
    billingMonth: Number(r.billing_month ?? 1),
    billingYear: Number(r.billing_year ?? new Date().getFullYear()),
    amount: Math.max(0, Math.round(Number(r.amount ?? 0))),
    dueDate: String(r.due_date ?? ''),
    status,
    paymentMethod: String(r.payment_method ?? ''),
    paymentDate: r.payment_date ? String(r.payment_date) : null,
    // Never expose raw storage ref to clients; proof is served strictly via authorized signed URL endpoint.
    hasProof: Boolean(proofRef),
    proofFileName: String(r.proof_file_name ?? ''),
    proofMimeType: String(r.proof_mime_type ?? ''),
    proofUploadedAt: r.proof_uploaded_at ? String(r.proof_uploaded_at) : null,
    proofNote: String(r.proof_note ?? ''),
    verifiedBy: r.verified_by ? String(r.verified_by) : null,
    verifiedByName: String(r.verified_by_name ?? ''),
    verifiedAt: r.verified_at ? String(r.verified_at) : null,
    verificationNote: String(r.verification_note ?? ''),
    createdBy: r.created_by ? String(r.created_by) : null,
    createdByName: String(r.created_by_name ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapSppStatusLog(r: Record<string, unknown>): SppStatusLog {
  return {
    id: String(r.id),
    invoiceId: String(r.invoice_id ?? ''),
    studentId: String(r.student_id ?? ''),
    action: String(r.action ?? ''),
    previousStatus: String(r.previous_status ?? ''),
    newStatus: String(r.new_status ?? ''),
    note: String(r.note ?? ''),
    actorId: r.actor_id ? String(r.actor_id) : null,
    actorName: String(r.actor_name ?? ''),
    actorRole: String(r.actor_role ?? ''),
    createdAt: String(r.created_at ?? ''),
  };
}

export function computeSppSummary(invoices: SppInvoice[], tableReady: boolean): SppSummaryStats {
  const today = new Date().toISOString().slice(0, 10);
  let pendingVerificationCount = 0;
  let unpaidCount = 0;
  let overdueCount = 0;
  let paidCount = 0;
  let totalBilledAmount = 0;
  let totalPaidAmount = 0;
  let totalArrearsAmount = 0;

  for (const inv of invoices) {
    if (inv.status === 'DIBATALKAN') continue;
    totalBilledAmount += inv.amount;
    if (inv.status === 'LUNAS') {
      paidCount++;
      totalPaidAmount += inv.amount;
    } else {
      totalArrearsAmount += inv.amount;
      if (inv.status === 'MENUNGGU_VERIFIKASI') {
        pendingVerificationCount++;
      } else {
        unpaidCount++;
      }
      if (inv.dueDate && inv.dueDate < today) {
        overdueCount++;
      }
    }
  }

  return {
    tableReady,
    pendingVerificationCount,
    unpaidCount,
    overdueCount,
    paidCount,
    totalBilledAmount,
    totalPaidAmount,
    totalArrearsAmount,
  };
}

export function parseSppProofRef(ref: string | null | undefined): string | null {
  const prefix = `storage://${SPP_PROOFS_BUCKET}/`;
  if (!ref || !ref.startsWith(prefix)) return null;
  const objectPath = ref.slice(prefix.length);
  if (!objectPath || objectPath.includes('..') || objectPath.startsWith('/')) return null;
  return objectPath;
}

export async function uploadSppProofFile(
  admin: SupabaseClient,
  studentId: string,
  invoiceId: string,
  doc: ParsedSpmbDocument
): Promise<{ storageRef: string; fileName: string; mimeType: string }> {
  const safeStudent = safeStorageSegment(studentId);
  const safeInvoice = safeStorageSegment(invoiceId);
  const objectPath = `${safeStudent}/${safeInvoice}/${doc.safeFileName}`;

  const uploadRes = await admin.storage
    .from(SPP_PROOFS_BUCKET)
    .upload(objectPath, doc.buffer, {
      contentType: doc.mimeType,
      upsert: false,
    });
  if (uploadRes.error) {
    throw new Error(`Gagal mengunggah bukti bayar ke penyimpanan privat: ${uploadRes.error.message}`);
  }
  return {
    storageRef: `storage://${SPP_PROOFS_BUCKET}/${objectPath}`,
    fileName: doc.safeFileName,
    mimeType: doc.mimeType,
  };
}

export async function createSppProofSignedUrl(
  admin: SupabaseClient,
  storageRef: string,
  expiresInSeconds = 300
): Promise<string | null> {
  const objectPath = parseSppProofRef(storageRef);
  if (!objectPath) return null;
  const res = await admin.storage
    .from(SPP_PROOFS_BUCKET)
    .createSignedUrl(objectPath, expiresInSeconds);
  if (res.error || !res.data?.signedUrl) return null;
  return res.data.signedUrl;
}

export async function appendSppStatusLog(
  admin: SupabaseClient,
  params: {
    invoiceId: string;
    studentId: string;
    action: string;
    previousStatus: string;
    newStatus: string;
    note?: string;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
  }
): Promise<void> {
  await admin.from('spp_status_logs').insert({
    id: `spplog-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    invoice_id: params.invoiceId,
    student_id: params.studentId,
    action: params.action,
    previous_status: params.previousStatus,
    new_status: params.newStatus,
    note: (params.note ?? '').trim().slice(0, 500),
    actor_id: params.actorId,
    actor_name: params.actorName,
    actor_role: params.actorRole,
  });
}

export async function loadSppDataForWorkspace(
  admin: SupabaseClient,
  options: {
    role: UserRole;
    allowedStudentIds: Set<string> | null;
  }
): Promise<{
  ready: boolean;
  feeTypes: SppFeeType[];
  invoices: SppInvoice[];
  statusLogs: SppStatusLog[];
  summary: SppSummaryStats | null;
}> {
  const { role, allowedStudentIds } = options;
  const canManage =
    role === 'SUPER_ADMIN' || role === 'KEPALA_SEKOLAH' || role === 'BENDAHARA';
  const isParent = role === 'ORANG_TUA';

  // STRICT: Teachers (GURU_KELAS, GURU_PENDAMPING) and ADMIN_SPMB receive ZERO financial data.
  if (!canManage && !isParent) {
    return { ready: false, feeTypes: [], invoices: [], statusLogs: [], summary: null };
  }

  const [feeRes, invRes, logRes] = await Promise.all([
    admin.from('spp_fee_types').select('*').order('created_at', { ascending: true }),
    admin
      .from('spp_invoices')
      .select('*')
      .order('billing_year', { ascending: false })
      .order('billing_month', { ascending: false })
      .order('created_at', { ascending: false }),
    admin
      .from('spp_status_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(400),
  ]);

  if (
    isMissingTableError(feeRes.error) ||
    isMissingTableError(invRes.error) ||
    isMissingTableError(logRes.error)
  ) {
    return {
      ready: false,
      feeTypes: [],
      invoices: [],
      statusLogs: [],
      summary: {
        tableReady: false,
        pendingVerificationCount: 0,
        unpaidCount: 0,
        overdueCount: 0,
        paidCount: 0,
        totalBilledAmount: 0,
        totalPaidAmount: 0,
        totalArrearsAmount: 0,
      },
    };
  }

  if (feeRes.error) throw new Error(`Gagal memuat jenis biaya SPP: ${feeRes.error.message}`);
  if (invRes.error) throw new Error(`Gagal memuat tagihan SPP: ${invRes.error.message}`);
  if (logRes.error) throw new Error(`Gagal memuat log SPP: ${logRes.error.message}`);

  const allFeeTypes = (feeRes.data ?? []).map((r) => mapSppFeeType(r as Record<string, unknown>));
  const allInvoices = (invRes.data ?? []).map((r) => mapSppInvoice(r as Record<string, unknown>));
  const allLogs = (logRes.data ?? []).map((r) => mapSppStatusLog(r as Record<string, unknown>));

  if (isParent) {
    const allowed = allowedStudentIds ?? new Set<string>();
    const ownInvoices = allInvoices.filter((i) => allowed.has(i.studentId));
    const ownLogs = allLogs.filter((l) => allowed.has(l.studentId));
    return {
      ready: true,
      feeTypes: allFeeTypes.filter((f) => f.isActive),
      invoices: ownInvoices,
      statusLogs: ownLogs.slice(0, 100),
      summary: computeSppSummary(ownInvoices, true),
    };
  }

  return {
    ready: true,
    feeTypes: allFeeTypes,
    invoices: allInvoices,
    statusLogs: allLogs,
    summary: computeSppSummary(allInvoices, true),
  };
}
