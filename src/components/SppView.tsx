import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  FilePlus2,
  History,
  Layers,
  Plus,
  Receipt,
  Search,
  Trash2,
  Upload,
  Wallet,
  XCircle,
} from 'lucide-react';
import { apiRequest, fileToBase64, type WorkspaceData } from '../lib/api';
import {
  CAMPUS_OPTIONS,
  ROLE_LABELS,
  formatDateId,
  getCampusShortLabel,
} from '../lib/constants';
import {
  MONTH_OPTIONS,
  SPP_CATEGORY_LABELS,
  SPP_CYCLE_LABELS,
  SPP_LOG_ACTION_LABELS,
  SPP_STATUS_META,
  formatPeriodLabel,
  formatRupiah,
  isInvoiceOverdue,
} from '../lib/spp';
import type {
  CampusCode,
  LessonPlanCampus,
  SppBillingCycle,
  SppFeeCategory,
  SppFeeType,
  SppInvoice,
  SppInvoiceStatus,
  UserRole,
} from '../types';
import {
  Banner,
  Button,
  EmptyState,
  Field,
  MetricBlock,
  Modal,
  PageHeader,
  inputCls,
  selectCls,
} from './ui';

interface SppViewProps {
  data: WorkspaceData;
  activeSemesterId: string;
  initialStudentId?: string;
  onRefresh: () => Promise<void>;
}

type AdminTab = 'invoices' | 'arrears' | 'fee-types' | 'logs';

function isSafeHttpUrl(url: string): boolean {
  return url.startsWith('https://') || url.startsWith('http://');
}

export function SppView({
  data,
  activeSemesterId,
  initialStudentId,
  onRefresh,
}: SppViewProps) {
  const role = data.activeRole;
  const isParent = role === 'ORANG_TUA';
  const canManage =
    role === 'SUPER_ADMIN' || role === 'KEPALA_SEKOLAH' || role === 'BENDAHARA';

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const todayIso = now.toISOString().slice(0, 10);

  const [activeTab, setActiveTab] = useState<AdminTab>('invoices');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);

  // Filters
  const [campusFilter, setCampusFilter] = useState<'ALL' | CampusCode>('ALL');
  const [classFilter, setClassFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState<number>(0); // 0 = all months
  const [yearFilter, setYearFilter] = useState<number>(currentYear);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OVERDUE' | SppInvoiceStatus>('ALL');
  const [search, setSearch] = useState('');
  const [parentStudentId, setParentStudentId] = useState(
    initialStudentId && data.students.some((s) => s.id === initialStudentId)
      ? initialStudentId
      : (data.students[0]?.id ?? '')
  );

  // Fee type modal
  const [feeModalOpen, setFeeModalOpen] = useState(false);
  const [savingFee, setSavingFee] = useState(false);
  const [feeForm, setFeeForm] = useState<{
    id?: string;
    name: string;
    category: SppFeeCategory;
    campus: LessonPlanCampus;
    amount: string;
    billingCycle: SppBillingCycle;
    description: string;
    isActive: boolean;
  }>({
    name: '',
    category: 'SPP_BULANAN',
    campus: 'SEMUA',
    amount: '350000',
    billingCycle: 'BULANAN',
    description: '',
    isActive: true,
  });

  // Single invoice modal
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [savingInv, setSavingInv] = useState(false);
  const [invForm, setInvForm] = useState({
    studentId: '',
    feeTypeId: '',
    feeTypeName: '',
    billingMonth: currentMonth,
    billingYear: currentYear,
    amount: '',
    dueDate: `${currentYear}-${String(currentMonth).padStart(2, '0')}-10`,
    note: '',
  });

  // Bulk generate modal
  const [genModalOpen, setGenModalOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genForm, setGenForm] = useState({
    feeTypeId: '',
    billingMonth: currentMonth,
    billingYear: currentYear,
    dueDate: `${currentYear}-${String(currentMonth).padStart(2, '0')}-10`,
    campus: 'SEMUA' as LessonPlanCampus,
    classId: '',
    overrideAmount: '',
  });

  // Proof upload modal (for parent or bendahara)
  const [proofTarget, setProofTarget] = useState<SppInvoice | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofDate, setProofDate] = useState(todayIso);
  const [proofMethod, setProofMethod] = useState('Transfer Bank');
  const [proofNote, setProofNote] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);

  // Proof preview modal (signed URL)
  const [previewProof, setPreviewProof] = useState<{
    invoiceNumber: string;
    fileName: string;
    mimeType: string;
    signedUrl: string;
  } | null>(null);
  const [loadingProofId, setLoadingProofId] = useState('');

  // Verify / status update modal
  const [verifyTarget, setVerifyTarget] = useState<SppInvoice | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<'LUNAS' | 'DITOLAK' | 'BELUM_BAYAR' | 'DIBATALKAN'>('LUNAS');
  const [verifyNote, setVerifyNote] = useState('');
  const [verifyDate, setVerifyDate] = useState(todayIso);
  const [verifying, setVerifying] = useState(false);

  // Log detail modal for a single invoice
  const [logInvoiceTarget, setLogInvoiceTarget] = useState<SppInvoice | null>(null);

  const feeTypes = data.sppFeeTypes ?? [];
  const invoices = data.sppInvoices ?? [];
  const statusLogs = data.sppStatusLogs ?? [];
  const tablesReady = data.sppTablesReady ?? false;

  const studentMap = useMemo(
    () => new Map(data.students.map((s) => [s.id, s])),
    [data.students]
  );
  const classMap = useMemo(
    () => new Map(data.classes.map((c) => [c.id, c])),
    [data.classes]
  );

  const yearOptions = useMemo(() => {
    const years = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    invoices.forEach((i) => years.add(i.billingYear));
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, invoices]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (isParent && parentStudentId && inv.studentId !== parentStudentId) return false;
      if (!isParent && campusFilter !== 'ALL' && inv.campus !== campusFilter) return false;
      if (!isParent && classFilter && inv.classId !== classFilter) return false;
      if (monthFilter > 0 && inv.billingMonth !== monthFilter) return false;
      if (!isParent && yearFilter > 0 && inv.billingYear !== yearFilter) return false;
      if (statusFilter === 'OVERDUE') {
        if (!isInvoiceOverdue(inv, todayIso)) return false;
      } else if (statusFilter !== 'ALL' && inv.status !== statusFilter) {
        return false;
      }
      if (q) {
        const stu = studentMap.get(inv.studentId);
        const hay = [
          inv.invoiceNumber,
          inv.feeTypeName,
          stu?.fullName ?? '',
          stu?.parentName ?? '',
          inv.proofNote,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    invoices,
    isParent,
    parentStudentId,
    campusFilter,
    classFilter,
    monthFilter,
    yearFilter,
    statusFilter,
    search,
    studentMap,
    todayIso,
  ]);

  const scopedSummary = useMemo(() => {
    let billed = 0;
    let paid = 0;
    let arrears = 0;
    let pendingCount = 0;
    let overdueCount = 0;
    let paidCount = 0;
    for (const inv of filteredInvoices) {
      if (inv.status === 'DIBATALKAN') continue;
      billed += inv.amount;
      if (inv.status === 'LUNAS') {
        paid += inv.amount;
        paidCount++;
      } else {
        arrears += inv.amount;
        if (inv.status === 'MENUNGGU_VERIFIKASI') pendingCount++;
        if (isInvoiceOverdue(inv, todayIso)) overdueCount++;
      }
    }
    return { billed, paid, arrears, pendingCount, overdueCount, paidCount };
  }, [filteredInvoices, todayIso]);

  // Arrears recap grouped by student (excluding LUNAS & DIBATALKAN)
  const arrearsByStudent = useMemo(() => {
    const map = new Map<
      string,
      {
        studentId: string;
        studentName: string;
        className: string;
        campus: CampusCode;
        parentName: string;
        parentPhone: string;
        unpaidCount: number;
        overdueCount: number;
        pendingCount: number;
        totalArrears: number;
        periods: string[];
      }
    >();
    for (const inv of invoices) {
      if (inv.status === 'LUNAS' || inv.status === 'DIBATALKAN') continue;
      if (campusFilter !== 'ALL' && inv.campus !== campusFilter) continue;
      if (classFilter && inv.classId !== classFilter) continue;
      const stu = studentMap.get(inv.studentId);
      const cls = classMap.get(inv.classId);
      const existing = map.get(inv.studentId) ?? {
        studentId: inv.studentId,
        studentName: stu?.fullName ?? 'Murid',
        className: cls?.name ?? '—',
        campus: inv.campus,
        parentName: stu?.parentName ?? '—',
        parentPhone: stu?.parentPhone ?? '',
        unpaidCount: 0,
        overdueCount: 0,
        pendingCount: 0,
        totalArrears: 0,
        periods: [],
      };
      existing.unpaidCount += 1;
      existing.totalArrears += inv.amount;
      if (inv.status === 'MENUNGGU_VERIFIKASI') existing.pendingCount += 1;
      if (isInvoiceOverdue(inv, todayIso)) existing.overdueCount += 1;
      existing.periods.push(`${inv.feeTypeName} (${formatPeriodLabel(inv.billingMonth, inv.billingYear)})`);
      map.set(inv.studentId, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.totalArrears - a.totalArrears);
  }, [invoices, campusFilter, classFilter, studentMap, classMap, todayIso]);

  const campusArrearsBreakdown = useMemo(() => {
    return CAMPUS_OPTIONS.map((c) => {
      const rows = invoices.filter(
        (i) => i.campus === c.value && i.status !== 'DIBATALKAN'
      );
      const totalArrears = rows
        .filter((i) => i.status !== 'LUNAS')
        .reduce((acc, i) => acc + i.amount, 0);
      const totalPaid = rows
        .filter((i) => i.status === 'LUNAS')
        .reduce((acc, i) => acc + i.amount, 0);
      const overdueCount = rows.filter((i) => isInvoiceOverdue(i, todayIso)).length;
      return { ...c, totalArrears, totalPaid, overdueCount };
    });
  }, [invoices, todayIso]);

  if (!canManage && !isParent) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Keuangan & SPP"
          subtitle="Akses modul keuangan dibatasi hanya untuk Bendahara, Kepala Sekolah, Super Admin, dan Orang Tua (tagihan anak sendiri)."
        />
        <div className="rounded-xl border border-[#12C4E0]/40 bg-[#E7F8FC] px-4 py-3 text-sm text-[#0A6275]">
          Peran Anda tidak memiliki akses ke data keuangan sekolah.
        </div>
      </div>
    );
  }

  const openFeeModal = (fee?: SppFeeType) => {
    if (fee) {
      setFeeForm({
        id: fee.id,
        name: fee.name,
        category: fee.category,
        campus: fee.campus,
        amount: String(fee.amount),
        billingCycle: fee.billingCycle,
        description: fee.description,
        isActive: fee.isActive,
      });
    } else {
      setFeeForm({
        name: '',
        category: 'SPP_BULANAN',
        campus: 'SEMUA',
        amount: '350000',
        billingCycle: 'BULANAN',
        description: '',
        isActive: true,
      });
    }
    setFeeModalOpen(true);
  };

  const handleSaveFee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFee(true);
    setBanner(null);
    try {
      await apiRequest('/api/spp/fee-types', {
        method: 'POST',
        body: JSON.stringify({
          id: feeForm.id,
          name: feeForm.name.trim(),
          category: feeForm.category,
          campus: feeForm.campus,
          amount: Number(feeForm.amount || 0),
          billingCycle: feeForm.billingCycle,
          description: feeForm.description.trim(),
          isActive: feeForm.isActive,
        }),
      });
      setFeeModalOpen(false);
      setBanner({ type: 'success', msg: 'Jenis biaya SPP berhasil disimpan.' });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menyimpan jenis biaya.',
      });
    } finally {
      setSavingFee(false);
    }
  };

  const handleDeleteFee = async (fee: SppFeeType) => {
    setBanner(null);
    try {
      await apiRequest(`/api/spp/fee-types/${fee.id}`, { method: 'DELETE' });
      setBanner({ type: 'success', msg: `Jenis biaya "${fee.name}" dihapus.` });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menghapus jenis biaya.',
      });
    }
  };

  const openSingleInvoiceModal = () => {
    const defaultFee = feeTypes.find((f) => f.isActive);
    const defaultStudent = data.students.find((s) => s.status === 'AKTIF') ?? data.students[0];
    setInvForm({
      studentId: defaultStudent?.id ?? '',
      feeTypeId: defaultFee?.id ?? '',
      feeTypeName: defaultFee?.name ?? 'SPP Bulanan',
      billingMonth: currentMonth,
      billingYear: currentYear,
      amount: defaultFee ? String(defaultFee.amount) : '350000',
      dueDate: `${currentYear}-${String(currentMonth).padStart(2, '0')}-10`,
      note: '',
    });
    setInvModalOpen(true);
  };

  const handleCreateSingleInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInv(true);
    setBanner(null);
    try {
      await apiRequest('/api/spp/invoices', {
        method: 'POST',
        body: JSON.stringify({
          studentId: invForm.studentId,
          semesterId: activeSemesterId || null,
          feeTypeId: invForm.feeTypeId || null,
          feeTypeName: invForm.feeTypeName.trim() || undefined,
          billingMonth: Number(invForm.billingMonth),
          billingYear: Number(invForm.billingYear),
          amount: invForm.amount !== '' ? Number(invForm.amount) : undefined,
          dueDate: invForm.dueDate,
          note: invForm.note.trim(),
        }),
      });
      setInvModalOpen(false);
      setBanner({ type: 'success', msg: 'Tagihan baru berhasil dibuat dan dicatat ke log.' });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal membuat tagihan.',
      });
    } finally {
      setSavingInv(false);
    }
  };

  const openGenerateModal = () => {
    const defaultFee = feeTypes.find((f) => f.isActive);
    setGenForm({
      feeTypeId: defaultFee?.id ?? '',
      billingMonth: currentMonth,
      billingYear: currentYear,
      dueDate: `${currentYear}-${String(currentMonth).padStart(2, '0')}-10`,
      campus: 'SEMUA',
      classId: '',
      overrideAmount: '',
    });
    setGenModalOpen(true);
  };

  const handleGenerateBulk = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        createdCount: number;
        skippedCount: number;
        totalTargets: number;
      }>('/api/spp/invoices/generate', {
        method: 'POST',
        body: JSON.stringify({
          feeTypeId: genForm.feeTypeId,
          semesterId: activeSemesterId || null,
          billingMonth: Number(genForm.billingMonth),
          billingYear: Number(genForm.billingYear),
          dueDate: genForm.dueDate,
          campus: genForm.campus,
          classId: genForm.classId,
          overrideAmount:
            genForm.overrideAmount.trim() !== ''
              ? Number(genForm.overrideAmount)
              : undefined,
        }),
      });
      setGenModalOpen(false);
      setBanner({
        type: 'success',
        msg: `Tagihan selesai dibuat: ${res.createdCount} tagihan baru, ${res.skippedCount} dilewati karena sudah ada.`,
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal generate tagihan massal.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleUploadProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofTarget || !proofFile) {
      setBanner({ type: 'error', msg: 'Pilih file bukti transfer (JPG, PNG, WebP, atau PDF).' });
      return;
    }
    if (proofFile.size > 3 * 1024 * 1024) {
      setBanner({ type: 'error', msg: 'Ukuran file maksimal 3 MB.' });
      return;
    }
    setUploadingProof(true);
    setBanner(null);
    try {
      const proofDataUrl = await fileToBase64(proofFile);
      await apiRequest(`/api/spp/invoices/${proofTarget.id}/proof`, {
        method: 'POST',
        body: JSON.stringify({
          proofDataUrl,
          paymentDate: proofDate,
          paymentMethod: proofMethod,
          proofNote: proofNote.trim(),
        }),
      });
      setProofTarget(null);
      setProofFile(null);
      setProofNote('');
      setBanner({
        type: 'success',
        msg: 'Bukti pembayaran berhasil diunggah dan menunggu verifikasi Bendahara.',
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mengunggah bukti bayar.',
      });
    } finally {
      setUploadingProof(false);
    }
  };

  const handleViewProof = async (inv: SppInvoice) => {
    setLoadingProofId(inv.id);
    setBanner(null);
    try {
      const res = await apiRequest<{
        signedUrl: string;
        fileName: string;
        mimeType: string;
      }>(`/api/spp/invoices/${inv.id}/proof-url`);
      if (!isSafeHttpUrl(res.signedUrl)) {
        throw new Error('Tautan bukti bayar tidak valid.');
      }
      setPreviewProof({
        invoiceNumber: inv.invoiceNumber,
        fileName: res.fileName,
        mimeType: res.mimeType,
        signedUrl: res.signedUrl,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal membuka bukti bayar.',
      });
    } finally {
      setLoadingProofId('');
    }
  };

  const openVerifyModal = (
    inv: SppInvoice,
    preset: 'LUNAS' | 'DITOLAK' | 'BELUM_BAYAR' | 'DIBATALKAN' = 'LUNAS'
  ) => {
    setVerifyTarget(inv);
    setVerifyStatus(preset);
    setVerifyDate(inv.paymentDate || todayIso);
    setVerifyNote('');
  };

  const handleSubmitVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyTarget) return;
    setVerifying(true);
    setBanner(null);
    try {
      await apiRequest(`/api/spp/invoices/${verifyTarget.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          status: verifyStatus,
          note: verifyNote.trim(),
          paymentDate: verifyDate || undefined,
        }),
      });
      setVerifyTarget(null);
      setBanner({
        type: 'success',
        msg: `Status tagihan ${verifyTarget.invoiceNumber} diperbarui menjadi ${SPP_STATUS_META[verifyStatus].label} dan tercatat di log.`,
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memperbarui status tagihan.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const logsForSelectedInvoice = useMemo(() => {
    if (!logInvoiceTarget) return [];
    return statusLogs.filter((l) => l.invoiceId === logInvoiceTarget.id);
  }, [logInvoiceTarget, statusLogs]);

  // =========================================================================
  // PARENT VIEW (MOBILE-FIRST, STRICTLY OWN CHILDREN'S BILLS)
  // =========================================================================
  if (isParent) {
    const activeStudent = data.students.find((s) => s.id === parentStudentId) ?? data.students[0];
    return (
      <div className="space-y-5 fade-in max-w-2xl mx-auto">
        <PageHeader
          title="Tagihan & SPP Ananda"
          subtitle="Lihat tagihan bulanan, unggah bukti transfer, dan pantau status verifikasi pembayaran."
        />

        {!tablesReady && (
          <div className="rounded-xl border border-[#FFC915]/70 bg-[#FFF8DF] px-4 py-3 text-sm text-[#7A5400]">
            Modul SPP sedang disiapkan oleh administrator sekolah (migrasi 007_spp_billing.sql belum diaktifkan).
          </div>
        )}

        {banner && (
          <Banner
            type={banner.type}
            message={banner.msg}
            onDismiss={() => setBanner(null)}
          />
        )}

        {data.students.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {data.students.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setParentStudentId(s.id)}
                className={`px-4 py-2 rounded-full text-sm font-medium border cursor-pointer transition-colors ${
                  activeStudent?.id === s.id
                    ? 'bg-[#123D30] text-white border-[#123D30]'
                    : 'bg-white text-[#4B5850] border-[#DFD6C3]'
                }`}
              >
                {s.nickname || s.fullName}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="card-surface p-3.5 sm:p-4">
            <div className="text-[11px] font-medium text-[#647068]">Belum Lunas</div>
            <div className="mt-1 font-display text-sm sm:text-lg font-bold text-[#92400E]">
              {formatRupiah(scopedSummary.arrears)}
            </div>
          </div>
          <div className="card-surface p-3.5 sm:p-4">
            <div className="text-[11px] font-medium text-[#647068]">Diverifikasi</div>
            <div className="mt-1 font-display text-sm sm:text-lg font-bold text-[#075985]">
              {scopedSummary.pendingCount} tagihan
            </div>
          </div>
          <div className="card-surface p-3.5 sm:p-4">
            <div className="text-[11px] font-medium text-[#647068]">Sudah Lunas</div>
            <div className="mt-1 font-display text-sm sm:text-lg font-bold text-[#166534]">
              {scopedSummary.paidCount} tagihan
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {filteredInvoices.length === 0 ? (
            <EmptyState
              title="Belum ada tagihan SPP"
              description="Tagihan bulanan yang diterbitkan Bendahara akan muncul di sini."
            />
          ) : (
            filteredInvoices.map((inv) => {
              const meta = SPP_STATUS_META[inv.status];
              const overdue = isInvoiceOverdue(inv, todayIso);
              const canUpload = inv.status === 'BELUM_BAYAR' || inv.status === 'DITOLAK';
              return (
                <div
                  key={inv.id}
                  className="card-surface p-4 sm:p-5 space-y-3 border border-[#DFD6C3]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono text-[#647068]">
                        {inv.invoiceNumber}
                      </div>
                      <h3 className="font-display text-base font-semibold text-[#123D30] mt-0.5">
                        {inv.feeTypeName}
                      </h3>
                      <div className="text-xs text-[#55635B] mt-0.5">
                        Periode: {formatPeriodLabel(inv.billingMonth, inv.billingYear)} · Jatuh tempo{' '}
                        <span className={overdue ? 'text-[#991B1B] font-semibold' : ''}>
                          {formatDateId(inv.dueDate)}
                        </span>
                      </div>
                    </div>
                    <span
                      className="shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border"
                      style={{
                        backgroundColor: meta.bg,
                        color: meta.text,
                        borderColor: meta.border,
                      }}
                    >
                      {overdue && inv.status === 'BELUM_BAYAR' ? 'Terlambat' : meta.label}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#F0EAE0]">
                    <div className="font-display text-lg font-bold text-[#123D30]">
                      {formatRupiah(inv.amount)}
                    </div>
                    <div className="text-[11px] text-[#647068]">
                      {inv.paymentDate ? `Bayar: ${formatDateId(inv.paymentDate)}` : 'Transfer manual'}
                    </div>
                  </div>

                  {inv.verificationNote && (
                    <div
                      className={`text-xs rounded-xl px-3 py-2 border ${
                        inv.status === 'DITOLAK'
                          ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                          : 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
                      }`}
                    >
                      <strong>Catatan Bendahara:</strong> {inv.verificationNote}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {canUpload && (
                      <Button
                        onClick={() => {
                          setProofTarget(inv);
                          setProofFile(null);
                          setProofDate(todayIso);
                          setProofMethod('Transfer Bank');
                          setProofNote('');
                        }}
                      >
                        <Upload className="w-4 h-4" />
                        <span>{inv.status === 'DITOLAK' ? 'Unggah Ulang Bukti' : 'Unggah Bukti Bayar'}</span>
                      </Button>
                    )}
                    {inv.hasProof && (
                      <Button
                        variant="secondary"
                        onClick={() => handleViewProof(inv)}
                        disabled={loadingProofId === inv.id}
                      >
                        <Eye className="w-4 h-4" />
                        <span>{loadingProofId === inv.id ? 'Membuka...' : 'Lihat Bukti'}</span>
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      onClick={() => setLogInvoiceTarget(inv)}
                    >
                      <History className="w-4 h-4" />
                      <span>Riwayat</span>
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Upload Proof Modal */}
        <Modal
          open={Boolean(proofTarget)}
          title="Unggah Bukti Pembayaran"
          subtitle={
            proofTarget
              ? `${proofTarget.invoiceNumber} · ${proofTarget.feeTypeName} (${formatRupiah(proofTarget.amount)})`
              : ''
          }
          onClose={() => setProofTarget(null)}
        >
          <form onSubmit={handleUploadProof} className="space-y-4">
            <Field label="Tanggal Transfer" required>
              <input
                type="date"
                required
                className={inputCls}
                value={proofDate}
                onChange={(e) => setProofDate(e.target.value)}
              />
            </Field>
            <Field label="Metode Pembayaran" required>
              <select
                className={selectCls}
                value={proofMethod}
                onChange={(e) => setProofMethod(e.target.value)}
              >
                <option value="Transfer Bank">Transfer Bank</option>
                <option value="QRIS Manual">QRIS Manual</option>
                <option value="Tunai ke Tata Usaha">Tunai ke Tata Usaha</option>
              </select>
            </Field>
            <Field
              label="File Bukti Pembayaran"
              required
              hint="Format JPG, PNG, WebP, atau PDF (maks. 3 MB). Disimpan secara privat."
            >
              <input
                type="file"
                required
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="w-full text-xs text-[#4B5850] file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#123D30] file:text-white cursor-pointer"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
              />
            </Field>
            <Field label="Catatan Tambahan (Opsional)">
              <input
                type="text"
                className={inputCls}
                placeholder="Misal: Transfer a.n. Ayah/Ibu..."
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
              <Button variant="secondary" type="button" onClick={() => setProofTarget(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={uploadingProof}>
                {uploadingProof ? 'Mengunggah...' : 'Kirim Bukti Bayar'}
              </Button>
            </div>
          </form>
        </Modal>

        {/* Proof Preview Modal */}
        <ProofPreviewModal preview={previewProof} onClose={() => setPreviewProof(null)} />

        {/* Invoice Status Log Modal */}
        <InvoiceLogModal
          invoice={logInvoiceTarget}
          logs={logsForSelectedInvoice}
          onClose={() => setLogInvoiceTarget(null)}
        />
      </div>
    );
  }

  // =========================================================================
  // STAFF FINANCE VIEW (BENDAHARA / KEPALA_SEKOLAH / SUPER_ADMIN)
  // =========================================================================
  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Keuangan & SPP"
        subtitle="Kelola jenis biaya, tagihan bulanan, verifikasi bukti transfer manual, rekap tunggakan, dan log perubahan status."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={openSingleInvoiceModal} disabled={!tablesReady}>
              <Plus className="w-4 h-4" />
              <span>Tagihan Satuan</span>
            </Button>
            <Button onClick={openGenerateModal} disabled={!tablesReady || feeTypes.length === 0}>
              <FilePlus2 className="w-4 h-4" />
              <span>Generate Bulanan</span>
            </Button>
          </div>
        }
      />

      {!tablesReady && (
        <div className="rounded-xl border border-[#FFC915]/70 bg-[#FFF8DF] px-4 py-3 text-sm text-[#7A5400]">
          Tabel keuangan belum tersedia. Jalankan file migrasi <strong>supabase/migrations/007_spp_billing.sql</strong> di SQL Editor Supabase untuk mengaktifkan modul SPP &amp; peran BENDAHARA.
        </div>
      )}

      {banner && (
        <Banner
          type={banner.type}
          message={banner.msg}
          onDismiss={() => setBanner(null)}
        />
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        <div className="card-elevate rounded-xl">
          <MetricBlock
            label="Menunggu Verifikasi"
            value={tablesReady ? scopedSummary.pendingCount : '—'}
            meta="Bukti transfer masuk"
          />
        </div>
        <div className="card-elevate rounded-xl">
          <MetricBlock
            label="Total Tunggakan"
            value={tablesReady ? formatRupiah(scopedSummary.arrears) : '—'}
            meta={`${scopedSummary.overdueCount} lewat jatuh tempo`}
          />
        </div>
        <div className="card-elevate rounded-xl">
          <MetricBlock
            label="Sudah Lunas"
            value={tablesReady ? formatRupiah(scopedSummary.paid) : '—'}
            meta={`${scopedSummary.paidCount} tagihan terverifikasi`}
          />
        </div>
        <div className="card-elevate rounded-xl">
          <MetricBlock
            label="Total Tagihan"
            value={tablesReady ? formatRupiah(scopedSummary.billed) : '—'}
            meta="Tidak termasuk dibatalkan"
          />
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 pb-3 border-b border-[#DFD6C3]">
        {(
          [
            { id: 'invoices', label: 'Tagihan & Verifikasi', icon: Receipt },
            { id: 'arrears', label: 'Rekap Tunggakan', icon: AlertTriangle },
            { id: 'fee-types', label: 'Jenis Biaya', icon: Layers },
            { id: 'logs', label: 'Log Status', icon: ClipboardList },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#123D30] text-white border-[#123D30]'
                  : 'bg-white text-[#4B5850] border-[#DFD6C3] hover:bg-[#FAF8F3]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: TAGIHAN & VERIFIKASI */}
      {activeTab === 'invoices' && (
        <div className="space-y-4">
          <div className="card-surface p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-[#647068] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari murid, no. tagihan, biaya..."
                className={`${inputCls} pl-9`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className={selectCls}
              value={campusFilter}
              onChange={(e) => {
                setCampusFilter(e.target.value as 'ALL' | CampusCode);
                setClassFilter('');
              }}
            >
              <option value="ALL">Semua Kampus</option>
              {CAMPUS_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.shortLabel}
                </option>
              ))}
            </select>
            <select
              className={selectCls}
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
            >
              <option value="">Semua Kelas</option>
              {data.classes
                .filter((c) => campusFilter === 'ALL' || (c.campus ?? 'PUSAT') === campusFilter)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <select
              className={selectCls}
              value={monthFilter}
              onChange={(e) => setMonthFilter(Number(e.target.value))}
            >
              <option value={0}>Semua Bulan</option>
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <select
              className={selectCls}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            >
              <option value="ALL">Semua Status</option>
              <option value="MENUNGGU_VERIFIKASI">Menunggu Verifikasi</option>
              <option value="BELUM_BAYAR">Belum Bayar</option>
              <option value="OVERDUE">Lewat Jatuh Tempo</option>
              <option value="DITOLAK">Bukti Ditolak</option>
              <option value="LUNAS">Lunas</option>
              <option value="DIBATALKAN">Dibatalkan</option>
            </select>
          </div>

          <div className="flex items-center justify-between text-xs text-[#647068]">
            <span>
              Menampilkan <strong className="text-[#123D30]">{filteredInvoices.length}</strong> tagihan
              {yearFilter > 0 ? ` · Tahun ${yearFilter}` : ''}
            </span>
            <select
              className="rounded-lg border border-[#D4CBB7] bg-white px-2.5 py-1 text-xs text-[#1E2B25]"
              value={yearFilter}
              onChange={(e) => setYearFilter(Number(e.target.value))}
            >
              <option value={0}>Semua Tahun</option>
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {filteredInvoices.length === 0 ? (
            <EmptyState
              title="Belum ada tagihan pada filter ini"
              description="Tambahkan jenis biaya lalu gunakan tombol Generate Bulanan atau Tagihan Satuan."
            />
          ) : (
            <div className="card-surface overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[820px]">
                <thead className="bg-[#FAF8F3] border-b border-[#E5DEC9] text-xs text-[#55635B]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">No. Tagihan &amp; Murid</th>
                    <th className="px-4 py-3 font-semibold">Biaya &amp; Periode</th>
                    <th className="px-4 py-3 font-semibold">Nominal</th>
                    <th className="px-4 py-3 font-semibold">Jatuh Tempo</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAE0]">
                  {filteredInvoices.map((inv) => {
                    const stu = studentMap.get(inv.studentId);
                    const cls = classMap.get(inv.classId);
                    const meta = SPP_STATUS_META[inv.status];
                    const overdue = isInvoiceOverdue(inv, todayIso);
                    return (
                      <tr key={inv.id} className="hover:bg-[#FDFBF7]">
                        <td className="px-4 py-3">
                          <div className="font-mono text-[11px] text-[#647068]">
                            {inv.invoiceNumber}
                          </div>
                          <div className="font-medium text-[#123D30]">
                            {stu?.fullName ?? 'Murid'}
                          </div>
                          <div className="text-[11px] text-[#647068]">
                            {cls?.name ?? '—'} · {getCampusShortLabel(inv.campus)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#1E2B25]">{inv.feeTypeName}</div>
                          <div className="text-xs text-[#647068]">
                            {formatPeriodLabel(inv.billingMonth, inv.billingYear)}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#123D30] whitespace-nowrap">
                          {formatRupiah(inv.amount)}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <div className={overdue ? 'text-[#991B1B] font-semibold' : 'text-[#4B5850]'}>
                            {formatDateId(inv.dueDate)}
                          </div>
                          {overdue && (
                            <div className="text-[10px] text-[#991B1B]">Lewat jatuh tempo</div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap"
                            style={{
                              backgroundColor: meta.bg,
                              color: meta.text,
                              borderColor: meta.border,
                            }}
                          >
                            {meta.label}
                          </span>
                          {inv.verifiedByName && inv.status === 'LUNAS' && (
                            <div className="text-[10px] text-[#647068] mt-1">
                              Oleh {inv.verifiedByName}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {inv.hasProof && (
                              <button
                                type="button"
                                onClick={() => handleViewProof(inv)}
                                disabled={loadingProofId === inv.id}
                                className="px-2.5 py-1.5 rounded-lg border border-[#D4CBB7] bg-white text-xs text-[#123D30] hover:bg-[#FAF8F3] inline-flex items-center gap-1 cursor-pointer"
                                title="Lihat bukti transfer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Bukti</span>
                              </button>
                            )}
                            {inv.status !== 'LUNAS' && inv.status !== 'DIBATALKAN' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openVerifyModal(inv, 'LUNAS')}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#166534] text-white text-xs font-medium hover:bg-[#14532D] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Verifikasi</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setProofTarget(inv);
                                    setProofFile(null);
                                    setProofDate(inv.paymentDate || todayIso);
                                    setProofMethod(inv.paymentMethod || 'Transfer Bank');
                                    setProofNote('');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#D4CBB7] bg-white text-xs text-[#4B5850] hover:bg-[#FAF8F3] inline-flex items-center gap-1 cursor-pointer"
                                  title="Unggah bukti bayar"
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {inv.status === 'LUNAS' && (
                              <button
                                type="button"
                                onClick={() => openVerifyModal(inv, 'BELUM_BAYAR')}
                                className="px-2.5 py-1.5 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] text-xs text-[#92400E] hover:bg-[#FEF3C7] cursor-pointer"
                              >
                                Koreksi
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setLogInvoiceTarget(inv)}
                              className="p-1.5 rounded-lg border border-[#DFD6C3] bg-white text-[#55635B] hover:bg-[#FAF8F3] cursor-pointer"
                              title="Riwayat status"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: REKAP TUNGGAKAN */}
      {activeTab === 'arrears' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {campusArrearsBreakdown.map((c) => (
              <div key={c.value} className="card-surface p-5 space-y-2">
                <div className="text-xs font-medium text-[#0A6275]">{c.shortLabel}</div>
                <div className="font-display text-base font-semibold text-[#123D30]">
                  {c.label}
                </div>
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#ECE5D4] text-sm">
                  <div>
                    <div className="text-[11px] text-[#647068]">Total Tunggakan</div>
                    <div className="font-bold text-[#991B1B]">
                      {formatRupiah(c.totalArrears)}
                    </div>
                    <div className="text-[11px] text-[#647068]">
                      {c.overdueCount} lewat jatuh tempo
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#647068]">Total Terbayar</div>
                    <div className="font-bold text-[#166534]">
                      {formatRupiah(c.totalPaid)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="card-surface p-4 flex flex-wrap gap-3">
            <select
              className={`${selectCls} max-w-[200px]`}
              value={campusFilter}
              onChange={(e) => {
                setCampusFilter(e.target.value as 'ALL' | CampusCode);
                setClassFilter('');
              }}
            >
              <option value="ALL">Semua Kampus</option>
              {CAMPUS_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.shortLabel}
                </option>
              ))}
            </select>
            <select
              className={`${selectCls} max-w-[220px]`}
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
            >
              <option value="">Semua Kelas</option>
              {data.classes
                .filter((c) => campusFilter === 'ALL' || (c.campus ?? 'PUSAT') === campusFilter)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>

          {arrearsByStudent.length === 0 ? (
            <EmptyState
              title="Tidak ada tunggakan"
              description="Seluruh tagihan aktif pada filter ini sudah lunas."
            />
          ) : (
            <div className="card-surface overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[720px]">
                <thead className="bg-[#FAF8F3] border-b border-[#E5DEC9] text-xs text-[#55635B]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Murid &amp; Wali</th>
                    <th className="px-4 py-3 font-semibold">Kelas &amp; Kampus</th>
                    <th className="px-4 py-3 font-semibold">Rincian Belum Lunas</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Total Tunggakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAE0]">
                  {arrearsByStudent.map((row) => (
                    <tr key={row.studentId} className="hover:bg-[#FDFBF7]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#123D30]">{row.studentName}</div>
                        <div className="text-xs text-[#647068]">
                          {row.parentName}
                          {row.parentPhone ? ` · ${row.parentPhone}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#4B5850]">
                        <div>{row.className}</div>
                        <div className="text-[#647068]">{getCampusShortLabel(row.campus)}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#4B5850]">
                        {row.periods.slice(0, 3).join(', ')}
                        {row.periods.length > 3 ? ` +${row.periods.length - 3} lainnya` : ''}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <div>{row.unpaidCount} tagihan</div>
                        {row.overdueCount > 0 && (
                          <div className="text-[#991B1B] font-semibold">
                            {row.overdueCount} terlambat
                          </div>
                        )}
                        {row.pendingCount > 0 && (
                          <div className="text-[#075985]">
                            {row.pendingCount} menunggu cek
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#991B1B] whitespace-nowrap">
                        {formatRupiah(row.totalArrears)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: JENIS BIAYA */}
      {activeTab === 'fee-types' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => openFeeModal()} disabled={!tablesReady}>
              <Plus className="w-4 h-4" />
              <span>Tambah Jenis Biaya</span>
            </Button>
          </div>
          {feeTypes.length === 0 ? (
            <EmptyState
              title="Belum ada jenis biaya"
              description="Buat jenis biaya seperti SPP Bulanan, Uang Kegiatan, atau Seragam terlebih dahulu."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {feeTypes.map((fee) => (
                <div key={fee.id} className="card-surface p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#0A6275]">
                        {SPP_CATEGORY_LABELS[fee.category]} · {SPP_CYCLE_LABELS[fee.billingCycle]}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          fee.isActive
                            ? 'bg-[#DCFCE7] text-[#166534]'
                            : 'bg-[#F3F4F6] text-[#4B5563]'
                        }`}
                      >
                        {fee.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-[#123D30]">
                      {fee.name}
                    </h3>
                    <div className="font-display text-xl font-bold text-[#123D30]">
                      {formatRupiah(fee.amount)}
                    </div>
                    <div className="text-xs text-[#647068]">
                      Berlaku:{' '}
                      {fee.campus === 'SEMUA'
                        ? 'Semua Kampus'
                        : getCampusShortLabel(fee.campus)}
                    </div>
                    {fee.description && (
                      <p className="text-xs text-[#4B5850] pt-1">{fee.description}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#F0EAE0]">
                    <Button variant="secondary" onClick={() => openFeeModal(fee)}>
                      Edit
                    </Button>
                    <button
                      type="button"
                      onClick={() => handleDeleteFee(fee)}
                      className="p-2 rounded-lg border border-[#FECACA] text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                      title="Hapus jenis biaya"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: LOG PERUBAHAN STATUS */}
      {activeTab === 'logs' && (
        <div className="space-y-4">
          {statusLogs.length === 0 ? (
            <EmptyState
              title="Belum ada log perubahan status"
              description="Setiap pembuatan tagihan, unggah bukti, verifikasi, penolakan, atau pembatalan akan tercatat otomatis."
            />
          ) : (
            <div className="card-surface overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[760px]">
                <thead className="bg-[#FAF8F3] border-b border-[#E5DEC9] text-xs text-[#55635B]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Waktu</th>
                    <th className="px-4 py-3 font-semibold">Murid &amp; Aksi</th>
                    <th className="px-4 py-3 font-semibold">Perubahan Status</th>
                    <th className="px-4 py-3 font-semibold">Pelaku</th>
                    <th className="px-4 py-3 font-semibold">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAE0]">
                  {statusLogs.map((log) => {
                    const stu = studentMap.get(log.studentId);
                    const inv = invoices.find((i) => i.id === log.invoiceId);
                    return (
                      <tr key={log.id} className="hover:bg-[#FDFBF7]">
                        <td className="px-4 py-3 text-xs text-[#647068] whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#123D30]">
                            {SPP_LOG_ACTION_LABELS[log.action] ?? log.action}
                          </div>
                          <div className="text-[11px] text-[#647068]">
                            {stu?.fullName ?? 'Murid'}
                            {inv ? ` · ${inv.invoiceNumber}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          {log.previousStatus ? `${log.previousStatus} → ` : ''}
                          <strong className="text-[#123D30]">{log.newStatus}</strong>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium text-[#1E2B25]">{log.actorName || '—'}</div>
                          <div className="text-[10px] text-[#647068]">
                            {ROLE_LABELS[log.actorRole as UserRole] ?? log.actorRole}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#4B5850] max-w-xs">
                          {log.note || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: JENIS BIAYA */}
      <Modal
        open={feeModalOpen}
        title={feeForm.id ? 'Edit Jenis Biaya' : 'Tambah Jenis Biaya'}
        subtitle="Atur nominal standar dan siklus penagihan."
        onClose={() => setFeeModalOpen(false)}
      >
        <form onSubmit={handleSaveFee} className="space-y-4">
          <Field label="Nama Biaya" required>
            <input
              type="text"
              required
              className={inputCls}
              placeholder="Contoh: SPP Bulanan"
              value={feeForm.name}
              onChange={(e) => setFeeForm({ ...feeForm, name: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Kategori" required>
              <select
                className={selectCls}
                value={feeForm.category}
                onChange={(e) =>
                  setFeeForm({ ...feeForm, category: e.target.value as SppFeeCategory })
                }
              >
                {Object.entries(SPP_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Siklus" required>
              <select
                className={selectCls}
                value={feeForm.billingCycle}
                onChange={(e) =>
                  setFeeForm({ ...feeForm, billingCycle: e.target.value as SppBillingCycle })
                }
              >
                {Object.entries(SPP_CYCLE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nominal (Rp)" required>
              <input
                type="number"
                required
                min={0}
                className={inputCls}
                value={feeForm.amount}
                onChange={(e) => setFeeForm({ ...feeForm, amount: e.target.value })}
              />
            </Field>
            <Field label="Berlaku untuk Kampus" required>
              <select
                className={selectCls}
                value={feeForm.campus}
                onChange={(e) =>
                  setFeeForm({ ...feeForm, campus: e.target.value as LessonPlanCampus })
                }
              >
                <option value="SEMUA">Semua Kampus</option>
                {CAMPUS_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.shortLabel}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Keterangan (Opsional)">
            <textarea
              rows={2}
              className={inputCls}
              value={feeForm.description}
              onChange={(e) => setFeeForm({ ...feeForm, description: e.target.value })}
            />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[#1E2B25] cursor-pointer">
            <input
              type="checkbox"
              checked={feeForm.isActive}
              onChange={(e) => setFeeForm({ ...feeForm, isActive: e.target.checked })}
            />
            <span>Aktif digunakan untuk penagihan baru</span>
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setFeeModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={savingFee}>
              {savingFee ? 'Menyimpan...' : 'Simpan Jenis Biaya'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: TAGIHAN SATUAN */}
      <Modal
        open={invModalOpen}
        title="Buat Tagihan Satuan"
        subtitle="Terbitkan tagihan untuk satu murid (misal: SPP susulan atau keringanan nominal)."
        onClose={() => setInvModalOpen(false)}
      >
        <form onSubmit={handleCreateSingleInvoice} className="space-y-4">
          <Field label="Pilih Murid" required>
            <select
              required
              className={selectCls}
              value={invForm.studentId}
              onChange={(e) => setInvForm({ ...invForm, studentId: e.target.value })}
            >
              <option value="">Pilih murid...</option>
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} — {getCampusShortLabel(s.campus)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Jenis Biaya">
            <select
              className={selectCls}
              value={invForm.feeTypeId}
              onChange={(e) => {
                const f = feeTypes.find((x) => x.id === e.target.value);
                setInvForm({
                  ...invForm,
                  feeTypeId: e.target.value,
                  feeTypeName: f?.name ?? invForm.feeTypeName,
                  amount: f ? String(f.amount) : invForm.amount,
                });
              }}
            >
              <option value="">Kustom / Lainnya</option>
              {feeTypes
                .filter((f) => f.isActive)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({formatRupiah(f.amount)})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Nama Tagihan" required>
            <input
              type="text"
              required
              className={inputCls}
              value={invForm.feeTypeName}
              onChange={(e) => setInvForm({ ...invForm, feeTypeName: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Bulan" required>
              <select
                className={selectCls}
                value={invForm.billingMonth}
                onChange={(e) => setInvForm({ ...invForm, billingMonth: Number(e.target.value) })}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tahun" required>
              <input
                type="number"
                required
                min={2020}
                max={2100}
                className={inputCls}
                value={invForm.billingYear}
                onChange={(e) => setInvForm({ ...invForm, billingYear: Number(e.target.value) })}
              />
            </Field>
            <Field label="Nominal (Rp)" required>
              <input
                type="number"
                required
                min={0}
                className={inputCls}
                value={invForm.amount}
                onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Tanggal Jatuh Tempo" required>
            <input
              type="date"
              required
              className={inputCls}
              value={invForm.dueDate}
              onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })}
            />
          </Field>
          <Field label="Catatan (Opsional)">
            <input
              type="text"
              className={inputCls}
              placeholder="Misal: Keringanan 10% atau cicilan..."
              value={invForm.note}
              onChange={(e) => setInvForm({ ...invForm, note: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setInvModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={savingInv}>
              {savingInv ? 'Menyimpan...' : 'Terbitkan Tagihan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: GENERATE BULANAN MASSAL */}
      <Modal
        open={genModalOpen}
        title="Generate Tagihan Bulanan"
        subtitle="Buat tagihan otomatis untuk seluruh murid aktif. Tagihan yang sudah ada akan dilewati agar tidak ganda."
        onClose={() => setGenModalOpen(false)}
      >
        <form onSubmit={handleGenerateBulk} className="space-y-4">
          <Field label="Jenis Biaya" required>
            <select
              required
              className={selectCls}
              value={genForm.feeTypeId}
              onChange={(e) => setGenForm({ ...genForm, feeTypeId: e.target.value })}
            >
              <option value="">Pilih jenis biaya...</option>
              {feeTypes
                .filter((f) => f.isActive)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} — {formatRupiah(f.amount)}
                  </option>
                ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Bulan" required>
              <select
                className={selectCls}
                value={genForm.billingMonth}
                onChange={(e) => setGenForm({ ...genForm, billingMonth: Number(e.target.value) })}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tahun" required>
              <input
                type="number"
                required
                min={2020}
                max={2100}
                className={inputCls}
                value={genForm.billingYear}
                onChange={(e) => setGenForm({ ...genForm, billingYear: Number(e.target.value) })}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Target Kampus">
              <select
                className={selectCls}
                value={genForm.campus}
                onChange={(e) =>
                  setGenForm({ ...genForm, campus: e.target.value as LessonPlanCampus, classId: '' })
                }
              >
                <option value="SEMUA">Semua Kampus</option>
                {CAMPUS_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.shortLabel}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Target Kelas (Opsional)">
              <select
                className={selectCls}
                value={genForm.classId}
                onChange={(e) => setGenForm({ ...genForm, classId: e.target.value })}
              >
                <option value="">Semua Kelas</option>
                {data.classes
                  .filter((c) => genForm.campus === 'SEMUA' || (c.campus ?? 'PUSAT') === genForm.campus)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Jatuh Tempo" required>
              <input
                type="date"
                required
                className={inputCls}
                value={genForm.dueDate}
                onChange={(e) => setGenForm({ ...genForm, dueDate: e.target.value })}
              />
            </Field>
            <Field label="Override Nominal (Opsional)" hint="Kosongkan untuk pakai nominal bawaan.">
              <input
                type="number"
                min={0}
                className={inputCls}
                placeholder="Default jenis biaya"
                value={genForm.overrideAmount}
                onChange={(e) => setGenForm({ ...genForm, overrideAmount: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setGenModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={generating}>
              {generating ? 'Memproses...' : 'Buat Tagihan Massal'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: UNGGAH BUKTI OLEH BENDAHARA */}
      <Modal
        open={Boolean(proofTarget)}
        title="Unggah Bukti Pembayaran"
        subtitle={
          proofTarget
            ? `${proofTarget.invoiceNumber} · ${proofTarget.feeTypeName} (${formatRupiah(proofTarget.amount)})`
            : ''
        }
        onClose={() => setProofTarget(null)}
      >
        <form onSubmit={handleUploadProof} className="space-y-4">
          <Field label="Tanggal Pembayaran" required>
            <input
              type="date"
              required
              className={inputCls}
              value={proofDate}
              onChange={(e) => setProofDate(e.target.value)}
            />
          </Field>
          <Field label="Metode Pembayaran" required>
            <select
              className={selectCls}
              value={proofMethod}
              onChange={(e) => setProofMethod(e.target.value)}
            >
              <option value="Transfer Bank">Transfer Bank</option>
              <option value="QRIS Manual">QRIS Manual</option>
              <option value="Tunai ke Tata Usaha">Tunai ke Tata Usaha</option>
            </select>
          </Field>
          <Field
            label="File Bukti Pembayaran"
            required
            hint="JPG, PNG, WebP, atau PDF (maks. 3 MB)."
          >
            <input
              type="file"
              required
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="w-full text-xs text-[#4B5850] file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#123D30] file:text-white cursor-pointer"
              onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
            />
          </Field>
          <Field label="Catatan (Opsional)">
            <input
              type="text"
              className={inputCls}
              value={proofNote}
              onChange={(e) => setProofNote(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setProofTarget(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={uploadingProof}>
              {uploadingProof ? 'Mengunggah...' : 'Simpan Bukti'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: VERIFIKASI / UBAH STATUS */}
      <Modal
        open={Boolean(verifyTarget)}
        title="Verifikasi & Ubah Status Tagihan"
        subtitle={
          verifyTarget
            ? `${verifyTarget.invoiceNumber} · ${studentMap.get(verifyTarget.studentId)?.fullName ?? ''} (${formatRupiah(verifyTarget.amount)})`
            : ''
        }
        onClose={() => setVerifyTarget(null)}
      >
        <form onSubmit={handleSubmitVerify} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: 'LUNAS', label: 'Verifikasi Lunas', icon: CheckCircle2 },
                { value: 'DITOLAK', label: 'Tolak Bukti', icon: XCircle },
                { value: 'BELUM_BAYAR', label: 'Belum Bayar', icon: History },
                { value: 'DIBATALKAN', label: 'Batalkan', icon: Trash2 },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = verifyStatus === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setVerifyStatus(opt.value)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#123D30] text-white border-[#123D30]'
                      : 'bg-white text-[#4B5850] border-[#DFD6C3] hover:bg-[#FAF8F3]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
          {verifyStatus === 'LUNAS' && (
            <Field label="Tanggal Pembayaran Diterima" required>
              <input
                type="date"
                required
                className={inputCls}
                value={verifyDate}
                onChange={(e) => setVerifyDate(e.target.value)}
              />
            </Field>
          )}
          <Field
            label={verifyStatus === 'DITOLAK' ? 'Alasan Penolakan (Wajib)' : 'Catatan Verifikasi (Opsional)'}
            required={verifyStatus === 'DITOLAK'}
          >
            <textarea
              rows={3}
              required={verifyStatus === 'DITOLAK'}
              className={inputCls}
              placeholder={
                verifyStatus === 'DITOLAK'
                  ? 'Contoh: Nominal tidak sesuai atau foto bukti buram...'
                  : 'Catatan mutasi bank / keterangan tambahan...'
              }
              value={verifyNote}
              onChange={(e) => setVerifyNote(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setVerifyTarget(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={verifying}>
              {verifying ? 'Menyimpan...' : 'Simpan Status & Catat Log'}
            </Button>
          </div>
        </form>
      </Modal>

      <ProofPreviewModal preview={previewProof} onClose={() => setPreviewProof(null)} />
      <InvoiceLogModal
        invoice={logInvoiceTarget}
        logs={logsForSelectedInvoice}
        onClose={() => setLogInvoiceTarget(null)}
      />
    </div>
  );
}

function ProofPreviewModal({
  preview,
  onClose,
}: {
  preview: {
    invoiceNumber: string;
    fileName: string;
    mimeType: string;
    signedUrl: string;
  } | null;
  onClose: () => void;
}) {
  const isPdf = preview?.mimeType === 'application/pdf';
  return (
    <Modal
      open={Boolean(preview)}
      title={`Bukti Pembayaran — ${preview?.invoiceNumber ?? ''}`}
      subtitle={preview ? `${preview.fileName} (tautan sementara privat)` : ''}
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      {preview && (
        <div className="space-y-4">
          {isPdf ? (
            <iframe
              src={preview.signedUrl}
              title="Pratinjau bukti pembayaran PDF"
              className="w-full h-[65vh] rounded-xl border border-[#DFD6C3] bg-white"
            />
          ) : (
            <div className="rounded-xl border border-[#DFD6C3] bg-[#FAF8F3] p-2 flex items-center justify-center max-h-[65vh] overflow-auto">
              <img
                src={preview.signedUrl}
                alt={`Bukti pembayaran ${preview.invoiceNumber}`}
                className="max-w-full max-h-[60vh] object-contain rounded-lg"
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-[#F2EBDC]">
            <a
              href={preview.signedUrl}
              download={preview.fileName}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#D4CBB7] bg-white text-xs font-medium text-[#123D30] hover:bg-[#FAF8F3]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh File</span>
            </a>
            <Button variant="secondary" onClick={onClose}>
              Tutup
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function InvoiceLogModal({
  invoice,
  logs,
  onClose,
}: {
  invoice: SppInvoice | null;
  logs: WorkspaceData['sppStatusLogs'];
  onClose: () => void;
}) {
  const list = logs ?? [];
  return (
    <Modal
      open={Boolean(invoice)}
      title={`Riwayat Status — ${invoice?.invoiceNumber ?? ''}`}
      subtitle={invoice ? `${invoice.feeTypeName} (${formatRupiah(invoice.amount)})` : ''}
      onClose={onClose}
    >
      {list.length === 0 ? (
        <div className="text-sm text-[#647068] py-4 text-center">
          Belum ada catatan perubahan status untuk tagihan ini.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
          {list.map((log) => (
            <div key={log.id} className="rounded-xl border border-[#E5DEC9] bg-[#FAF8F3] p-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[#123D30]">
                  {SPP_LOG_ACTION_LABELS[log.action] ?? log.action}
                </strong>
                <span className="text-[11px] text-[#647068]">
                  {new Date(log.createdAt).toLocaleString('id-ID', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <div className="text-[#4B5850]">
                {log.previousStatus ? `${log.previousStatus} → ` : ''}
                <span className="font-semibold text-[#123D30]">{log.newStatus}</span>
                {' · '}oleh {log.actorName || 'Sistem'} ({ROLE_LABELS[log.actorRole as UserRole] ?? log.actorRole})
              </div>
              {log.note && <div className="text-[#55635B]">{log.note}</div>}
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-end pt-3 mt-3 border-t border-[#F2EBDC]">
        <Button variant="secondary" onClick={onClose}>
          Tutup
        </Button>
      </div>
    </Modal>
  );
}
