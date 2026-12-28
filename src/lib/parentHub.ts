import type {
  HafalanCategory,
  HafalanStatus,
  LeaveRequestStatus,
} from '../types';

export const HAFALAN_CATEGORY_LABELS: Record<HafalanCategory, string> = {
  SURAH: 'Surah Pendek',
  DOA: 'Doa Harian',
  HADITS: 'Hadits Pilihan',
  IQRA: 'Iqra / BTQ',
};

export const HAFALAN_STATUS_META: Record<
  HafalanStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  MULAI: {
    label: 'Baru Mulai',
    bg: '#F6F1E5',
    text: '#5B6860',
    border: '#DFD6C3',
  },
  PROSES: {
    label: 'Sedang Berlatih',
    bg: '#FFF8DF',
    text: '#7A5400',
    border: '#FFC915',
  },
  LANCAR: {
    label: 'Lancar',
    bg: '#EFF9EB',
    text: '#2B6E14',
    border: '#55B82E',
  },
  MURAJAAH: {
    label: 'Muraja\'ah',
    bg: '#E7F8FC',
    text: '#0A6275',
    border: '#12C4E0',
  },
};

export const LEAVE_STATUS_META: Record<
  LeaveRequestStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  MENUNGGU: {
    label: 'Menunggu Guru',
    bg: '#FFF8DF',
    text: '#7A5400',
    border: '#FFC915',
  },
  DITERIMA: {
    label: 'Diterima',
    bg: '#EFF9EB',
    text: '#2B6E14',
    border: '#55B82E',
  },
  DITOLAK: {
    label: 'Perlu Konfirmasi',
    bg: '#F8EAE4',
    text: '#8F3E28',
    border: '#E4C2B3',
  },
};

export const MUTABAAH_ITEMS = [
  {
    key: 'prayerDone' as const,
    label: 'Shalat & doa harian bersama',
    hint: 'Membaca doa pagi/makan/tidur atau berlatih shalat di rumah',
  },
  {
    key: 'murajaahDone' as const,
    label: 'Muraja\'ah / membaca Iqra',
    hint: 'Mengulang surat pendek, doa, atau Iqra sekitar 10 menit',
  },
  {
    key: 'adabDone' as const,
    label: 'Beradab kepada orang tua',
    hint: 'Salam, berkata lembut, meminta tolong & terima kasih',
  },
  {
    key: 'independenceDone' as const,
    label: 'Kemandirian merapikan barang',
    hint: 'Meletakkan sepatu, tas, gelas, atau mainan pada tempatnya',
  },
  {
    key: 'sleepOnTime' as const,
    label: 'Istirahat / tidur tepat waktu',
    hint: 'Tidur cukup agar ananda segar saat pagi hari',
  },
];
