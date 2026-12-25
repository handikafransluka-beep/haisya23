import type { NavItem, ReportWorkflowStatus, UserRole } from '../types';

export const DEFAULT_PRINCIPAL_NAME = 'Cynthia Dwi P. Amd.';

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  KEPALA_SEKOLAH: 'Kepala Sekolah',
  GURU_KELAS: 'Guru Kelas',
  GURU_PENDAMPING: 'Guru Pendamping',
  ORANG_TUA: 'Orang Tua',
};

export const WORKFLOW_LABELS: Record<ReportWorkflowStatus, string> = {
  DRAFT: 'Draft',
  REVIEW_GURU: 'Review Guru',
  REVIEW_KEPSEK: 'Review Kepala Sekolah',
  APPROVED: 'Disahkan',
  PUBLISHED: 'Diterbitkan',
};

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    group: 'Utama',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA'],
  },
  {
    id: 'students',
    label: 'Data Peserta Didik',
    group: 'Master Data',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'],
  },
  {
    id: 'classes',
    label: 'Data Kelas',
    group: 'Master Data',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'],
  },
  {
    id: 'teachers',
    label: 'Data Guru',
    group: 'Master Data',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH'],
  },
  {
    id: 'curriculum',
    label: 'Master Kurikulum',
    group: 'Master Data',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'],
  },
  {
    id: 'indicators',
    label: 'Master Indikator',
    group: 'Master Data',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'],
  },
  {
    id: 'attendance',
    label: 'Absensi Harian',
    group: 'Penilaian & Laporan',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'],
  },
  {
    id: 'daily',
    label: 'Observasi Harian',
    group: 'Penilaian & Laporan',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'],
  },
  {
    id: 'weekly',
    label: 'Laporan Mingguan',
    group: 'Penilaian & Laporan',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'],
  },
  {
    id: 'monthly',
    label: 'Evaluasi Bulanan',
    group: 'Penilaian & Laporan',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'],
  },
  {
    id: 'semester',
    label: 'Raport Semester',
    group: 'Penilaian & Laporan',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'ORANG_TUA'],
  },
  {
    id: 'portfolio',
    label: 'Learning Portfolio',
    group: 'Tumbuh Kembang',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA'],
  },
  {
    id: 'timeline',
    label: 'Development Timeline',
    group: 'Tumbuh Kembang',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'ORANG_TUA'],
  },
  {
    id: 'idp',
    label: 'Individual Development Plan',
    group: 'Tumbuh Kembang',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'],
  },
  {
    id: 'parent-portal',
    label: 'Parent Portal',
    group: 'Tumbuh Kembang',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'ORANG_TUA'],
  },
  {
    id: 'analytics',
    label: 'School Analytics',
    group: 'Sistem',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH'],
  },
  {
    id: 'excel',
    label: 'Import & Export Excel',
    group: 'Sistem',
    roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'],
  },
  {
    id: 'users',
    label: 'User Management',
    group: 'Sistem',
    roles: ['SUPER_ADMIN'],
  },
  {
    id: 'settings',
    label: 'Pengaturan Sistem',
    group: 'Sistem',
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
