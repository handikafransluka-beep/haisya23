import type { WorkspaceData } from './api';
import type { AttendanceRecord, AttendanceStatus } from '../types';

export function getLocalToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface AttendanceStatusMeta {
  code: AttendanceStatus;
  label: string;
  short: string;
  bg: string;
  text: string;
  border: string;
  solidBg: string;
  cellBg: string;
}

export const ATTENDANCE_STATUS_ORDER: AttendanceStatus[] = ['HADIR', 'IZIN', 'SAKIT', 'ALPA'];

export const ATTENDANCE_STATUS_META: Record<AttendanceStatus, AttendanceStatusMeta> = {
  HADIR: {
    code: 'HADIR',
    label: 'Hadir',
    short: 'H',
    bg: '#E4F1EA',
    text: '#1D5C40',
    border: '#1D5C40',
    solidBg: '#1D5C40',
    cellBg: '#E4F1EA',
  },
  IZIN: {
    code: 'IZIN',
    label: 'Izin',
    short: 'I',
    bg: '#F8EFE0',
    text: '#8C6226',
    border: '#B8893D',
    solidBg: '#8C6226',
    cellBg: '#F8EFE0',
  },
  SAKIT: {
    code: 'SAKIT',
    label: 'Sakit',
    short: 'S',
    bg: '#FEF3C7',
    text: '#B45309',
    border: '#D97706',
    solidBg: '#B45309',
    cellBg: '#FEF3C7',
  },
  ALPA: {
    code: 'ALPA',
    label: 'Alpa',
    short: 'A',
    bg: '#F8EAE4',
    text: '#8F3E28',
    border: '#B94A2F',
    solidBg: '#8F3E28',
    cellBg: '#F8EAE4',
  },
};

/**
 * Merges normalized daily_attendance rows with fallback daily_reports rows.
 * Priority is always given to daily_attendance when both exist for the same student + date.
 */
export function getMergedAttendanceRecords(data: WorkspaceData): AttendanceRecord[] {
  const byKey = new Map<string, AttendanceRecord>();

  for (const d of data.dailyReports) {
    const key = `${d.studentId}|${d.date}`;
    byKey.set(key, {
      id: d.id,
      studentId: d.studentId,
      classId: d.classId,
      semesterId: d.semesterId,
      date: d.date,
      status: d.attendance,
      checkInTime: '',
      note: d.teacherNotes || '',
      source: 'TEACHER',
      confirmedBy: d.teacherId || null,
      confirmedByName: '',
      confirmedAt: d.status === 'SAVED' ? d.updatedAt || d.createdAt : null,
      parentConfirmedBy: null,
      parentConfirmedByName: '',
      parentConfirmedAt: null,
      parentNote: '',
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    });
  }

  for (const r of data.attendanceRecords ?? []) {
    const key = `${r.studentId}|${r.date}`;
    byKey.set(key, r);
  }

  return Array.from(byKey.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export interface ClassDailyStatus {
  classId: string;
  className: string;
  totalStudents: number;
  recordedCount: number;
  presentCount: number;
  izinCount: number;
  sakitCount: number;
  alpaCount: number;
  isConfirmed: boolean;
  confirmedByName: string;
  confirmedAt: string | null;
}

export function getClassDailyStatus(
  data: WorkspaceData,
  classId: string,
  date: string,
  mergedRecords?: AttendanceRecord[]
): ClassDailyStatus {
  const cls = data.classes.find((c) => c.id === classId);
  const students = data.students.filter((s) => s.classId === classId && s.status === 'AKTIF');
  const studentSet = new Set(students.map((s) => s.id));
  const records = (mergedRecords ?? getMergedAttendanceRecords(data)).filter(
    (r) => r.date === date && studentSet.has(r.studentId)
  );
  const sess = (data.attendanceSessions ?? []).find(
    (s) => s.classId === classId && s.date === date
  );

  const presentCount = records.filter((r) => r.status === 'HADIR').length;
  const izinCount = records.filter((r) => r.status === 'IZIN').length;
  const sakitCount = records.filter((r) => r.status === 'SAKIT').length;
  const alpaCount = records.filter((r) => r.status === 'ALPA').length;

  // Consider confirmed either by normalized session OR (when tables aren't migrated) all students saved in daily_reports
  const fallbackConfirmed =
    !data.attendanceTablesReady &&
    students.length > 0 &&
    records.length >= students.length &&
    records.every((r) => Boolean(r.confirmedAt));

  return {
    classId,
    className: cls?.name ?? classId,
    totalStudents: students.length,
    recordedCount: records.length,
    presentCount,
    izinCount,
    sakitCount,
    alpaCount,
    isConfirmed: sess?.status === 'CONFIRMED' || fallbackConfirmed,
    confirmedByName: sess?.confirmedByName || '',
    confirmedAt: sess?.confirmedAt || null,
  };
}

export interface StudentAttendanceSummary {
  totalDays: number;
  hadir: number;
  izin: number;
  sakit: number;
  alpa: number;
  percentage: number;
}

export function getStudentAttendanceSummary(
  records: AttendanceRecord[],
  studentId: string,
  semesterId?: string
): StudentAttendanceSummary {
  const rows = records.filter(
    (r) => r.studentId === studentId && (!semesterId || r.semesterId === semesterId)
  );
  const hadir = rows.filter((r) => r.status === 'HADIR').length;
  const izin = rows.filter((r) => r.status === 'IZIN').length;
  const sakit = rows.filter((r) => r.status === 'SAKIT').length;
  const alpa = rows.filter((r) => r.status === 'ALPA').length;
  const totalDays = rows.length;
  const percentage = totalDays > 0 ? Math.round((hadir / totalDays) * 100) : 0;
  return { totalDays, hadir, izin, sakit, alpa, percentage };
}

export function formatShortTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function downloadAttendanceCsv(params: {
  filename: string;
  dates: string[];
  rows: {
    orderNo: number;
    fullName: string;
    className: string;
    byDate: Record<string, AttendanceStatus | undefined>;
    summary: StudentAttendanceSummary;
  }[];
}): void {
  const escape = (v: string | number) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const headers = [
    'No',
    'Nama Peserta Didik',
    'Kelas',
    ...params.dates,
    'Hadir',
    'Izin',
    'Sakit',
    'Alpa',
    'Total Hari',
    'Persentase Hadir (%)',
  ];
  const lines = [headers.map(escape).join(',')];
  for (const r of params.rows) {
    lines.push(
      [
        r.orderNo,
        r.fullName,
        r.className,
        ...params.dates.map((d) => (r.byDate[d] ? ATTENDANCE_STATUS_META[r.byDate[d]!].short : '')),
        r.summary.hadir,
        r.summary.izin,
        r.summary.sakit,
        r.summary.alpa,
        r.summary.totalDays,
        r.summary.percentage,
      ]
        .map(escape)
        .join(',')
    );
  }
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
