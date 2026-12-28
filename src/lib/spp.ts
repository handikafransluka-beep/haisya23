import type {
  SppBillingCycle,
  SppFeeCategory,
  SppInvoice,
  SppInvoiceStatus,
} from '../types';

export const SPP_CATEGORY_LABELS: Record<SppFeeCategory, string> = {
  SPP_BULANAN: 'SPP Bulanan',
  UANG_GEDUNG: 'Uang Gedung / Pangkal',
  KEGIATAN: 'Dana Kegiatan',
  SERAGAM: 'Seragam',
  BUKU: 'Buku & Modul',
  LAINNYA: 'Lainnya',
};

export const SPP_CYCLE_LABELS: Record<SppBillingCycle, string> = {
  BULANAN: 'Bulanan',
  SEMESTER: 'Per Semester',
  SEKALI: 'Sekali Bayar',
};

export const SPP_STATUS_META: Record<
  SppInvoiceStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  BELUM_BAYAR: {
    label: 'Belum Bayar',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FCD34D',
  },
  MENUNGGU_VERIFIKASI: {
    label: 'Menunggu Verifikasi',
    bg: '#E0F2FE',
    text: '#075985',
    border: '#7DD3FC',
  },
  LUNAS: {
    label: 'Lunas',
    bg: '#DCFCE7',
    text: '#166534',
    border: '#86EFAC',
  },
  DITOLAK: {
    label: 'Bukti Ditolak',
    bg: '#FEE2E2',
    text: '#991B1B',
    border: '#FCA5A5',
  },
  DIBATALKAN: {
    label: 'Dibatalkan',
    bg: '#F3F4F6',
    text: '#4B5563',
    border: '#D1D5DB',
  },
};

export const SPP_LOG_ACTION_LABELS: Record<string, string> = {
  CREATE_INVOICE: 'Tagihan dibuat',
  GENERATE_MONTHLY: 'Tagihan bulanan dibuat',
  UPLOAD_PROOF: 'Bukti bayar diunggah',
  VERIFY_PAID: 'Diverifikasi lunas',
  REJECT_PROOF: 'Bukti ditolak',
  MARK_UNPAID: 'Dikembalikan ke belum bayar',
  CANCEL_INVOICE: 'Tagihan dibatalkan',
};

export const MONTH_OPTIONS = [
  { value: 1, label: 'Januari' },
  { value: 2, label: 'Februari' },
  { value: 3, label: 'Maret' },
  { value: 4, label: 'April' },
  { value: 5, label: 'Mei' },
  { value: 6, label: 'Juni' },
  { value: 7, label: 'Juli' },
  { value: 8, label: 'Agustus' },
  { value: 9, label: 'September' },
  { value: 10, label: 'Oktober' },
  { value: 11, label: 'November' },
  { value: 12, label: 'Desember' },
] as const;

export function getMonthLabel(month: number): string {
  return MONTH_OPTIONS.find((m) => m.value === month)?.label ?? `Bulan ${month}`;
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatPeriodLabel(month: number, year: number): string {
  return `${getMonthLabel(month)} ${year}`;
}

export function isInvoiceOverdue(inv: Pick<SppInvoice, 'status' | 'dueDate'>, todayIso?: string): boolean {
  if (inv.status === 'LUNAS' || inv.status === 'DIBATALKAN') return false;
  const today = todayIso ?? new Date().toISOString().slice(0, 10);
  return Boolean(inv.dueDate && inv.dueDate < today);
}
