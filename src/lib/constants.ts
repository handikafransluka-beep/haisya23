import type { NavItem, ReportWorkflowStatus, UserRole } from '../types';

export const DEFAULT_PRINCIPAL_NAME = 'Cynthia Dwi P. Amd.';

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  KEPALA_SEKOLAH: 'Kepala Sekolah',
  ADMIN_SPMB: 'Admin SPMB',
  BENDAHARA: 'Bendahara',
  GURU_KELAS: 'Guru Kelas',
  GURU_PENDAMPING: 'Guru Pendamping',
  ORANG_TUA: 'Orang Tua',
};

export const CAMPUS_OPTIONS = [
  {
    value: 'PUSAT' as const,
    label: 'Kampus Pusat — Sudimara Pinang',
    shortLabel: 'Kampus Pusat',
  },
  {
    value: 'CABANG_DUTA_BINTARO' as const,
    label: 'Cabang Duta Bintaro — Kunciran',
    shortLabel: 'Duta Bintaro',
  },
];

export function getCampusShortLabel(campus?: string | null): string {
  return campus === 'CABANG_DUTA_BINTARO' ? 'Duta Bintaro' : 'Kampus Pusat';
}

export const WORKFLOW_LABELS: Record<ReportWorkflowStatus, string> = {
  DRAFT: 'Draft',
  REVIEW_GURU: 'Review Guru',
  REVIEW_KEPSEK: 'Review Kepala Sekolah',
  APPROVED: 'Disahkan',
  PUBLISHED: 'Diterbitkan',
};

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'beranda',
    label: 'Beranda',
    roles: [
      'SUPER_ADMIN',
      'KEPALA_SEKOLAH',
      'ADMIN_SPMB',
      'BENDAHARA',
      'GURU_KELAS',
      'GURU_PENDAMPING',
      'ORANG_TUA',
    ],
  },
  {
    id: 'spmb',
    label: 'SPMB',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'ADMIN_SPMB'],
  },
  {
    id: 'murid-kelas',
    label: 'Murid dan Kelas',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'],
  },
  {
    id: 'presensi',
    label: 'Presensi',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'],
  },
  {
    id: 'pembelajaran',
    label: 'Pembelajaran',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'],
  },
  {
    id: 'hafalan-adab',
    label: 'Hafalan dan Adab',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA'],
  },
  {
    id: 'raport',
    label: 'Raport',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'ORANG_TUA'],
  },
  {
    id: 'spp',
    label: 'Keuangan & SPP',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'BENDAHARA', 'ORANG_TUA'],
  },
  {
    id: 'komunikasi',
    label: 'Komunikasi',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA'],
  },
  {
    id: 'pengaturan',
    label: 'Pengaturan',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH'],
  },
];

export const GENERAL_SCALE_ORDER = ['BB', 'MB', 'BSH', 'BSB'] as const;
export const BTQ_SCALE_ORDER = ['MAQBUL', 'JAYYID', 'J. JIDDAN', 'MUMTAZ'] as const;

export const SCALE_STYLE_MAP: Record<
  string,
  { text: string; bg: string; label: string; short: string }
> = {
  BB: {
    text: '#8F3E28',
    bg: '#F8EAE4',
    label: 'Belum Berkembang',
    short: 'BB',
  },
  MB: {
    text: '#8C6226',
    bg: '#F8EFE0',
    label: 'Mulai Berkembang',
    short: 'MB',
  },
  BSH: {
    text: '#1D5C40',
    bg: '#E4F1EA',
    label: 'Berkembang Sesuai Harapan',
    short: 'BSH',
  },
  BSB: {
    text: '#123D30',
    bg: '#D5E8DE',
    label: 'Berkembang Sangat Baik',
    short: 'BSB',
  },
  MAQBUL: {
    text: '#8F4F32',
    bg: '#F6EBE5',
    label: 'Maqbul (Cukup)',
    short: 'Maqbul',
  },
  JAYYID: {
    text: '#1B5E6B',
    bg: '#E3F0F2',
    label: 'Jayyid (Baik)',
    short: 'Jayyid',
  },
  'J. JIDDAN': {
    text: '#1E467A',
    bg: '#E4ECF5',
    label: 'Jayyid Jiddan (Sangat Baik)',
    short: 'J. Jiddan',
  },
  MUMTAZ: {
    text: '#123D30',
    bg: '#D5E8DE',
    label: 'Mumtaz (Istimewa)',
    short: 'Mumtaz',
  },
};

export function formatDateId(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export const PORTFOLIO_CATEGORIES = [
  'Kegiatan pembelajaran',
  'Kegiatan ibadah',
  'Aktivitas motorik',
  'Aktivitas seni',
  'Hasil karya',
  'Aktivitas sosial',
  'Kemandirian',
  'Kegiatan luar kelas',
] as const;
