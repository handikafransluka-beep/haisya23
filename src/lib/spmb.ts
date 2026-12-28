import type { SpmbCampus, SpmbPaymentStatus, SpmbStatus } from '../types';

export const SPMB_MAX_FILE_BYTES = 3 * 1024 * 1024; // 3 MB per dokumen
export const SPMB_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const SPMB_ACCEPT_ATTR = '.pdf,.jpg,.jpeg,.png,.webp';

export const SPMB_CAMPUS_OPTIONS: {
  value: SpmbCampus;
  label: string;
  address: string;
}[] = [
  {
    value: 'PUSAT',
    label: 'Kampus Pusat — Sudimara Pinang',
    address: 'Jl. Patriot No.104, Sudimara Pinang, Kec. Pinang, Kota Tangerang 15145',
  },
  {
    value: 'CABANG_DUTA_BINTARO',
    label: 'Cabang Duta Bintaro — Kunciran',
    address: 'Komplek Duta Bintaro, Cluster Ubud 1, Jl. Utama Blok G9 No.18, Kunciran 15144',
  },
];

export const SPMB_PROGRAM_OPTIONS = [
  'Kelompok Bermain / KB (2–4 tahun)',
  'TK A (4–5 tahun)',
  'TK B (5–6 tahun)',
] as const;

export const SPMB_GUARDIAN_RELATIONS: ('Ayah' | 'Ibu' | 'Wali')[] = [
  'Ayah',
  'Ibu',
  'Wali',
];

export const SPMB_OBSERVATION_SLOTS = [
  '08.30 – 09.30 WIB',
  '10.00 – 11.00 WIB',
  '13.00 – 14.00 WIB',
] as const;

export const SPMB_FEE_ITEMS = [
  {
    label: 'Biaya Pendaftaran & Observasi',
    detail: 'Dikonfirmasi melalui admin WhatsApp saat jadwal diverifikasi.',
  },
  {
    label: 'Uang Pangkal & Seragam',
    detail: 'Disampaikan resmi setelah ananda dinyatakan diterima.',
  },
  {
    label: 'SPP Bulanan',
    detail: 'Dapat berbeda sesuai pilihan kelompok dan kampus (Pusat / Duta Bintaro).',
  },
];

export const SPMB_STATUS_META: Record<
  SpmbStatus,
  { label: string; publicDesc: string; bg: string; text: string; border: string }
> = {
  MENUNGGU: {
    label: 'Menunggu Verifikasi',
    publicDesc: 'Formulir dan dokumen telah kami terima dan sedang diperiksa admin.',
    bg: '#FFF8DF',
    text: '#7A5400',
    border: '#FFC915',
  },
  TERVERIFIKASI: {
    label: 'Berkas Terverifikasi',
    publicDesc: 'Berkas pendaftaran lengkap. Tim kami menyiapkan sesi observasi.',
    bg: '#E7F8FC',
    text: '#0A6275',
    border: '#12C4E0',
  },
  OBSERVASI: {
    label: 'Tahap Observasi',
    publicDesc: 'Ananda dijadwalkan mengikuti sesi observasi bersama guru di kampus pilihan.',
    bg: '#E7F8FC',
    text: '#0A6275',
    border: '#12C4E0',
  },
  DITERIMA: {
    label: 'Diterima',
    publicDesc: 'Alhamdulillah, ananda dinyatakan diterima. Admin akan menghubungi untuk daftar ulang.',
    bg: '#EFF9EB',
    text: '#2B6E14',
    border: '#55B82E',
  },
  CADANGAN: {
    label: 'Daftar Tunggu',
    publicDesc: 'Ananda berada pada daftar tunggu. Kami akan mengabari jika kuota tersedia.',
    bg: '#FFF8DF',
    text: '#7A5400',
    border: '#FFC915',
  },
  DITOLAK: {
    label: 'Belum Dapat Diterima',
    publicDesc: 'Mohon maaf, pendaftaran pada periode ini belum dapat dilanjutkan.',
    bg: '#F8EAE4',
    text: '#8F3E28',
    border: '#E4C2B3',
  },
  SUDAH_JADI_MURID: {
    label: 'Terdaftar sebagai Murid',
    publicDesc: 'Alhamdulillah, data ananda sudah aktif di Portal Internal Haisya Pre School.',
    bg: '#EFF9EB',
    text: '#2B6E14',
    border: '#55B82E',
  },
};

export const SPMB_PAYMENT_LABELS: Record<SpmbPaymentStatus, string> = {
  BELUM_BAYAR: 'Belum ada bukti bayar',
  MENUNGGU_CEK: 'Menunggu konfirmasi admin',
  LUNAS: 'Terkonfirmasi / Lunas',
};

export function getCampusLabel(campus: SpmbCampus): string {
  return campus === 'CABANG_DUTA_BINTARO'
    ? 'Cabang Duta Bintaro (Kunciran)'
    : 'Kampus Pusat (Sudimara Pinang)';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getTomorrowIsoDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}
