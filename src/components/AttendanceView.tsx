import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  FileDown,
  Lock,
  Printer,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';
import { apiRequest, type WorkspaceData } from '../lib/api';
import {
  ATTENDANCE_STATUS_META,
  ATTENDANCE_STATUS_ORDER,
  downloadAttendanceCsv,
  formatShortTime,
  getClassDailyStatus,
  getLocalToday,
  getMergedAttendanceRecords,
  getStudentAttendanceSummary,
} from '../lib/attendance';
import { CAMPUS_OPTIONS, DEFAULT_PRINCIPAL_NAME, formatDateId, getCampusShortLabel } from '../lib/constants';
import type { AttendanceStatus, CampusCode } from '../types';
import { Banner, Button, EmptyState, Modal, PageHeader, inputCls, selectCls } from './ui';

interface AttendanceViewProps {
  data: WorkspaceData;
  activeSemesterId: string;
  onRefresh: () => Promise<void>;
}

/**
 * Reusable pre-teaching soft-gate banner displayed on Dashboard & Observasi Harian
 * so teachers remember to record & confirm daily class attendance before teaching.
 */
export function PreTeachingAttendanceBanner({
  data,
  onOpenAttendance,
  compact = false,
}: {
  data: WorkspaceData;
  onOpenAttendance: () => void;
  compact?: boolean;
}) {
  const today = getLocalToday();
  const merged = useMemo(() => getMergedAttendanceRecords(data), [data]);
  const statuses = useMemo(
    () =>
      data.classes
        .filter((c) => c.isActive && data.students.some((s) => s.classId === c.id && s.status === 'AKTIF'))
        .map((c) => getClassDailyStatus(data, c.id, today, merged)),
    [data, today, merged]
  );

  if (statuses.length === 0) return null;

  const pendingClasses = statuses.filter((s) => !s.isConfirmed);
  const allConfirmed = pendingClasses.length === 0;
  const totalPresent = statuses.reduce((acc, s) => acc + s.presentCount, 0);
  const totalStudents = statuses.reduce((acc, s) => acc + s.totalStudents, 0);

  if (allConfirmed) {
    return (
      <div
        className={`rounded-xl border border-[#B8D5C5] bg-[#EBF5EF] flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          compact ? 'px-4 py-3' : 'px-5 py-3.5'
        }`}
      >
        <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-[#123D30]">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1D5C40] mt-0.5 sm:mt-0" />
          <div>
            <strong>Absensi hari ini ({formatDateId(today)}) sudah dikonfirmasi</strong>{' '}
            <span className="text-[#4B5850]">
              · Hadir {totalPresent}/{totalStudents} peserta didik ({statuses.length} kelas lengkap).
            </span>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={onOpenAttendance}>
          <span>Lihat Rekap</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border border-[#D9B978] bg-[#FDF7E8] flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        compact ? 'px-4 py-3' : 'px-5 py-4'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 shrink-0 text-[#9A6A1E] mt-0.5" />
        <div className="text-xs sm:text-sm text-[#4A3818]">
          <div className="font-semibold text-[#123D30]">
            Absensi sebelum mengajar belum dikonfirmasi ({pendingClasses.length} kelas)
          </div>
          <p className="text-xs text-[#6B5427] mt-0.5">
            Belum konfirmasi hari ini ({formatDateId(today)}):{' '}
            <strong>{pendingClasses.map((c) => c.className).join(', ')}</strong>. Selesaikan absensi
            terlebih dahulu sebelum observasi dan kegiatan belajar.
          </p>
        </div>
      </div>
      <Button size="sm" variant="gold" onClick={onOpenAttendance} className="shrink-0">
        <CalendarCheck2 className="w-4 h-4" />
        <span>Mulai Absensi</span>
      </Button>
    </div>
  );
}

interface DraftEntry {
  status: AttendanceStatus;
  note: string;
  checkInTime: string;
}

export function AttendanceView({ data, activeSemesterId, onRefresh }: AttendanceViewProps) {
  const today = getLocalToday();
  const [tab, setTab] = useState<'daily' | 'recap'>('daily');
  const [campusFilter, setCampusFilter] = useState<'ALL' | CampusCode>('ALL');
  const [selectedDate, setSelectedDate] = useState(today);
  const activeClasses = useMemo(
    () =>
      data.classes.filter(
        (c) =>
          c.isActive &&
          (campusFilter === 'ALL' || (c.campus ?? 'PUSAT') === campusFilter) &&
          data.students.some((s) => s.classId === c.id && s.status === 'AKTIF')
      ),
    [data.classes, data.students, campusFilter]
  );
  const [selectedClassId, setSelectedClassId] = useState(activeClasses[0]?.id ?? data.classes[0]?.id ?? '');
  useEffect(() => {
    if (activeClasses.length > 0 && !activeClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(activeClasses[0].id);
    }
  }, [activeClasses, selectedClassId]);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [sessionNote, setSessionNote] = useState('');
  const [reopening, setReopening] = useState(false);

  // Recap filters
  const [recapClassId, setRecapClassId] = useState<string>('ALL');
  const [recapPreset, setRecapPreset] = useState<'week' | 'month' | 'semester' | 'custom'>('month');
  const [recapStart, setRecapStart] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [recapEnd, setRecapEnd] = useState(today);
  const [recapSearch, setRecapSearch] = useState('');

  useEffect(() => {
    if (!selectedClassId && activeClasses[0]) {
      setSelectedClassId(activeClasses[0].id);
    }
  }, [activeClasses, selectedClassId]);

  const mergedRecords = useMemo(() => getMergedAttendanceRecords(data), [data]);

  const classStudents = useMemo(
    () =>
      data.students
        .filter((s) => s.classId === selectedClassId && s.status === 'AKTIF')
        .sort((a, b) => a.classOrderNo - b.classOrderNo || a.fullName.localeCompare(b.fullName)),
    [data.students, selectedClassId]
  );

  const currentSession = useMemo(
    () =>
      (data.attendanceSessions ?? []).find(
        (s) => s.classId === selectedClassId && s.date === selectedDate
      ),
    [data.attendanceSessions, selectedClassId, selectedDate]
  );

  const currentClassStatus = useMemo(
    () => getClassDailyStatus(data, selectedClassId, selectedDate, mergedRecords),
    [data, selectedClassId, selectedDate, mergedRecords]
  );

  const isLocked = currentSession?.status === 'CONFIRMED';

  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>({});

  // Hydrate drafts whenever date / class / server data changes
  useEffect(() => {
    const map: Record<string, DraftEntry> = {};
    for (const s of classStudents) {
      const existing = mergedRecords.find((r) => r.studentId === s.id && r.date === selectedDate);
      map[s.id] = {
        status: existing?.status ?? 'HADIR',
        note: existing?.note ?? '',
        checkInTime: existing?.checkInTime ?? '',
      };
    }
    setDrafts(map);
    setSessionNote(currentSession?.note ?? '');
  }, [classStudents, mergedRecords, selectedDate, currentSession?.note]);

  const counts = useMemo(() => {
    const c = { total: classStudents.length, HADIR: 0, IZIN: 0, SAKIT: 0, ALPA: 0 };
    for (const s of classStudents) {
      const st = drafts[s.id]?.status ?? 'HADIR';
      c[st]++;
    }
    return c;
  }, [classStudents, drafts]);

  const handleMarkAllPresent = () => {
    const nowTime = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const next: Record<string, DraftEntry> = {};
    for (const s of classStudents) {
      const prev = drafts[s.id];
      next[s.id] = {
        status: 'HADIR',
        note: prev?.status === 'HADIR' ? prev.note : '',
        checkInTime: prev?.checkInTime || nowTime,
      };
    }
    setDrafts(next);
  };

  const handleSubmitBatch = async (confirmSession: boolean) => {
    if (!selectedClassId || classStudents.length === 0) return;
    setSaving(true);
    setBanner(null);
    try {
      const entries = classStudents.map((s) => ({
        studentId: s.id,
        status: drafts[s.id]?.status ?? 'HADIR',
        note: (drafts[s.id]?.note ?? '').trim(),
        checkInTime: (drafts[s.id]?.checkInTime ?? '').trim(),
      }));
      const res = await apiRequest<{
        mode: string;
        warning?: string;
      }>('/api/attendance/batch', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          semesterId: activeSemesterId,
          date: selectedDate,
          confirmSession,
          sessionNote: sessionNote.trim(),
          entries,
        }),
      });
      setConfirmModalOpen(false);
      setBanner({
        type: 'success',
        msg:
          res.warning ??
          (confirmSession
            ? `Kehadiran kelas berhasil dikonfirmasi (H:${counts.HADIR}, I:${counts.IZIN}, S:${counts.SAKIT}, A:${counts.ALPA}).`
            : 'Draf absensi harian berhasil disimpan.'),
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menyimpan absensi kelas.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReopenSession = async () => {
    if (!currentSession) return;
    setReopening(true);
    setBanner(null);
    try {
      await apiRequest(`/api/attendance/session/${currentSession.id}/reopen`, {
        method: 'PUT',
      });
      setBanner({
        type: 'success',
        msg: 'Sesi absensi dibuka ulang. Silakan perbarui status kehadiran lalu konfirmasi kembali.',
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal membuka ulang sesi absensi.',
      });
    } finally {
      setReopening(false);
    }
  };

  // Compute effective recap date range
  const effectiveRange = useMemo(() => {
    if (recapPreset === 'semester') return { start: '', end: '' };
    if (recapPreset === 'week') {
      const d = new Date();
      const day = d.getDay() || 7;
      const mon = new Date(d);
      mon.setDate(d.getDate() - day + 1);
      const start = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(
        mon.getDate()
      ).padStart(2, '0')}`;
      return { start, end: today };
    }
    if (recapPreset === 'month') {
      const d = new Date();
      const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
      return { start, end: today };
    }
    return { start: recapStart, end: recapEnd };
  }, [recapPreset, recapStart, recapEnd, today]);

  const recapRecords = useMemo(() => {
    const classCampusMap = new Map(data.classes.map((c) => [c.id, c.campus ?? 'PUSAT']));
    return mergedRecords.filter((r) => {
      if (recapPreset === 'semester' && r.semesterId !== activeSemesterId) return false;
      if (effectiveRange.start && r.date < effectiveRange.start) return false;
      if (effectiveRange.end && r.date > effectiveRange.end) return false;
      if (campusFilter !== 'ALL' && classCampusMap.get(r.classId) !== campusFilter) return false;
      if (recapClassId !== 'ALL' && r.classId !== recapClassId) return false;
      return true;
    });
  }, [mergedRecords, data.classes, recapPreset, activeSemesterId, effectiveRange, campusFilter, recapClassId]);

  const recapDates = useMemo(() => {
    const set = new Set(recapRecords.map((r) => r.date));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [recapRecords]);

  const recapStudents = useMemo(() => {
    const q = recapSearch.trim().toLowerCase();
    return data.students
      .filter((s) => {
        if (s.status !== 'AKTIF') return false;
        if (campusFilter !== 'ALL' && (s.campus ?? 'PUSAT') !== campusFilter) return false;
        if (recapClassId !== 'ALL' && s.classId !== recapClassId) return false;
        if (q && !s.fullName.toLowerCase().includes(q) && !s.nickname.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.classId !== b.classId) return a.classId.localeCompare(b.classId);
        return a.classOrderNo - b.classOrderNo || a.fullName.localeCompare(b.fullName);
      })
      .map((s) => {
        const stuRecords = recapRecords.filter((r) => r.studentId === s.id);
        const byDate: Record<string, AttendanceStatus | undefined> = {};
        for (const r of stuRecords) byDate[r.date] = r.status;
        return {
          student: s,
          orderNo: s.classOrderNo,
          fullName: s.fullName,
          className: data.classes.find((c) => c.id === s.classId)?.name ?? '',
          byDate,
          summary: getStudentAttendanceSummary(recapRecords, s.id),
        };
      });
  }, [data.students, data.classes, recapClassId, recapSearch, recapRecords]);

  const recapTotals = useMemo(() => {
    const hadir = recapRecords.filter((r) => r.status === 'HADIR').length;
    const izin = recapRecords.filter((r) => r.status === 'IZIN').length;
    const sakit = recapRecords.filter((r) => r.status === 'SAKIT').length;
    const alpa = recapRecords.filter((r) => r.status === 'ALPA').length;
    const total = recapRecords.length;
    const pct = total > 0 ? Math.round((hadir / total) * 100) : 0;
    return { hadir, izin, sakit, alpa, total, pct, totalDays: recapDates.length };
  }, [recapRecords, recapDates]);

  const recapChartData = useMemo(() => {
    return recapDates.slice(-14).map((d) => {
      const dayRows = recapRecords.filter((r) => r.date === d);
      return {
        date: d.slice(5),
        Hadir: dayRows.filter((r) => r.status === 'HADIR').length,
        Izin: dayRows.filter((r) => r.status === 'IZIN').length,
        Sakit: dayRows.filter((r) => r.status === 'SAKIT').length,
        Alpa: dayRows.filter((r) => r.status === 'ALPA').length,
      };
    });
  }, [recapDates, recapRecords]);

  const activeCls = data.classes.find((c) => c.id === (tab === 'daily' ? selectedClassId : recapClassId));
  const homeroomTeacher = data.teachers.find((t) => t.id === activeCls?.homeroomTeacherId);

  return (
    <div className="space-y-6 fade-in">
      <div className="no-print space-y-5">
        <PageHeader
          title="Absensi Harian Peserta Didik"
          subtitle="Lakukan absensi serentak per kelas sebelum observasi dan aktivitas belajar dimulai, lengkap dengan konfirmasi kehadiran dan rekap cetak A4."
          actions={
            tab === 'recap' && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    downloadAttendanceCsv({
                      filename: `Rekap_Absensi_${activeCls?.name?.replaceAll(' ', '_') ?? 'Semua_Kelas'}.csv`,
                      dates: recapDates,
                      rows: recapStudents,
                    })
                  }
                >
                  <FileDown className="w-4 h-4" />
                  <span>Export CSV</span>
                </Button>
                <Button size="sm" onClick={() => window.print()}>
                  <Printer className="w-4 h-4" />
                  <span>Cetak Rekap A4</span>
                </Button>
              </>
            )
          }
        />

        {data.attendanceTablesReady === false && (
          <div className="rounded-xl border border-[#DFC080] bg-[#FDF7E8] px-4 py-3 text-xs text-[#5E4A24] flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#9A6A1E] mt-0.5" />
            <span>
              Tabel khusus absensi belum dijalankan di Supabase. Data absensi saat ini tetap
              tersimpan rapi ke tabel <strong>daily_reports</strong>; jalankan{' '}
              <code className="font-mono bg-white/70 px-1 rounded">
                supabase/migrations/003_attendance.sql
              </code>{' '}
              di Supabase SQL Editor untuk mengaktifkan kunci sesi kelas &amp; konfirmasi orang tua.
            </span>
          </div>
        )}

        {banner && (
          <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2EBDC] rounded-lg w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setTab('daily')}
              className={`flex-1 sm:flex-none px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'daily' ? 'bg-white text-[#123D30] shadow-xs' : 'text-[#5B6860] hover:text-[#123D30]'
              }`}
            >
              Absensi Kelas Hari Ini
            </button>
            <button
              type="button"
              onClick={() => setTab('recap')}
              className={`flex-1 sm:flex-none px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'recap' ? 'bg-white text-[#123D30] shadow-xs' : 'text-[#5B6860] hover:text-[#123D30]'
              }`}
            >
              Rekap Absensi &amp; Cetak
            </button>
          </div>

          <select
            value={campusFilter}
            onChange={(e) => {
              setCampusFilter(e.target.value as 'ALL' | CampusCode);
              setRecapClassId('ALL');
            }}
            className={`${selectCls} w-full sm:w-auto sm:min-w-[175px]`}
            aria-label="Filter kampus"
          >
            <option value="ALL">Semua Kampus</option>
            {CAMPUS_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.shortLabel}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ============================ TAB 1: ABSENSI HARIAN ============================ */}
      {tab === 'daily' && (
        <div className="space-y-5 pb-24 lg:pb-6">
          {/* Controls bar */}
          <div className="bg-white rounded-xl border border-[#DFD6C3] p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-xl">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#5B6860]">Tanggal Absensi</span>
                  <input
                    type="date"
                    className={inputCls}
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#5B6860]">Kelas</span>
                  <select
                    className={selectCls}
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                  >
                    {activeClasses.map((c) => {
                      const st = getClassDailyStatus(data, c.id, selectedDate, mergedRecords);
                      return (
                        <option key={c.id} value={c.id}>
                          {c.name} ({st.totalStudents} siswa){st.isConfirmed ? ' ✓' : ''}
                        </option>
                      );
                    })}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {currentClassStatus.isConfirmed ? (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#B8D5C5] bg-[#E4F1EA] px-3 py-1.5 text-xs font-medium text-[#1D5C40]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      Terkonfirmasi
                      {currentClassStatus.confirmedAt
                        ? ` · ${formatShortTime(currentClassStatus.confirmedAt)}`
                        : ''}
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFC080] bg-[#FDF7E8] px-3 py-1.5 text-xs font-medium text-[#8C6226]">
                    <Clock className="w-4 h-4" />
                    <span>Belum Dikonfirmasi</span>
                  </div>
                )}

                {isLocked ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleReopenSession}
                    disabled={reopening}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{reopening ? 'Membuka...' : 'Ubah Absensi'}</span>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleMarkAllPresent}
                    disabled={classStudents.length === 0}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Tandai Semua Hadir</span>
                  </Button>
                )}
              </div>
            </div>

            {currentClassStatus.isConfirmed && currentClassStatus.confirmedByName && (
              <div className="text-xs text-[#4B5850] bg-[#F6F1E5] rounded-lg px-3.5 py-2 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#1D5C40] shrink-0" />
                <span>
                  Sesi dikonfirmasi oleh <strong>{currentClassStatus.confirmedByName}</strong> pada{' '}
                  {formatDateId(selectedDate)}{' '}
                  {currentClassStatus.confirmedAt ? `pukul ${formatShortTime(currentClassStatus.confirmedAt)}` : ''}.
                </span>
              </div>
            )}

            {/* Quick live count strip */}
            <div className="grid grid-cols-5 gap-2 pt-2 border-t border-[#F2EBDC]">
              <div className="rounded-lg bg-[#F6F1E5] px-2.5 py-2 text-center">
                <div className="text-[10px] sm:text-[11px] text-[#5B6860]">Total</div>
                <div className="font-mono text-base sm:text-lg font-bold text-[#123D30]">
                  {counts.total}
                </div>
              </div>
              {ATTENDANCE_STATUS_ORDER.map((code) => {
                const meta = ATTENDANCE_STATUS_META[code];
                return (
                  <div
                    key={code}
                    className="rounded-lg px-2.5 py-2 text-center border"
                    style={{ backgroundColor: meta.bg, borderColor: `${meta.border}33` }}
                  >
                    <div className="text-[10px] sm:text-[11px] font-medium" style={{ color: meta.text }}>
                      {meta.label}
                    </div>
                    <div
                      className="font-mono text-base sm:text-lg font-bold"
                      style={{ color: meta.text }}
                    >
                      {counts[code]}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Student roll-call cards */}
          {classStudents.length === 0 ? (
            <EmptyState
              title="Belum Ada Peserta Didik"
              description="Pilih kelas yang memiliki peserta didik aktif untuk memulai absensi harian."
            />
          ) : (
            <div className="space-y-2.5">
              {classStudents.map((stu, idx) => {
                const entry = drafts[stu.id] ?? { status: 'HADIR', note: '', checkInTime: '' };
                const serverRec = mergedRecords.find(
                  (r) => r.studentId === stu.id && r.date === selectedDate
                );
                const showNote = entry.status !== 'HADIR' || Boolean(entry.note);
                return (
                  <div
                    key={stu.id}
                    className="bg-white rounded-xl border border-[#DFD6C3] p-3.5 sm:p-4 transition-colors"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-[#F2EBDC] text-[#123D30] font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                          {String(stu.classOrderNo || idx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-[#123D30] truncate">
                            {stu.fullName}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#6B766F] mt-0.5">
                            <span>Panggilan: {stu.nickname || '-'}</span>
                            {serverRec?.parentConfirmedAt && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF4FB] px-1.5 py-0.5 text-[10px] font-medium text-[#1E467A] border border-[#C6DAF0]">
                                <CheckCircle2 className="w-3 h-3" />
                                Ortu: {serverRec.parentNote || 'Terkonfirmasi'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Single-select option cards */}
                      <div
                        className="grid grid-cols-4 gap-1.5 sm:gap-2 w-full md:w-auto md:min-w-[340px]"
                        role="radiogroup"
                        aria-label={`Kehadiran ${stu.fullName}`}
                      >
                        {ATTENDANCE_STATUS_ORDER.map((code) => {
                          const meta = ATTENDANCE_STATUS_META[code];
                          const active = entry.status === code;
                          return (
                            <button
                              key={code}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              disabled={isLocked}
                              onClick={() =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [stu.id]: {
                                    ...entry,
                                    status: code,
                                    checkInTime:
                                      code === 'HADIR'
                                        ? entry.checkInTime ||
                                          new Date().toLocaleTimeString('id-ID', {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                          })
                                        : entry.checkInTime,
                                  },
                                }))
                              }
                              className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2.5 text-xs font-semibold border transition-all cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed ${
                                active
                                  ? 'text-white shadow-xs'
                                  : 'bg-[#FAF8F3] text-[#4B5850] border-[#DFD6C3] hover:border-[#123D30]/40'
                              }`}
                              style={
                                active
                                  ? {
                                      backgroundColor: meta.solidBg,
                                      borderColor: meta.solidBg,
                                    }
                                  : undefined
                              }
                            >
                              {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                              <span>{meta.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {showNote && (
                      <div className="mt-3 pt-2.5 border-t border-[#F2EBDC] flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          disabled={isLocked}
                          className={`${inputCls} text-xs py-2 flex-1`}
                          placeholder={`Alasan / keterangan ${ATTENDANCE_STATUS_META[entry.status].label.toLowerCase()} (mis. demam ringan, izin acara keluarga)...`}
                          value={entry.note}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [stu.id]: { ...entry, note: e.target.value },
                            }))
                          }
                        />
                        {entry.status === 'HADIR' && (
                          <input
                            type="text"
                            disabled={isLocked}
                            className={`${inputCls} text-xs py-2 sm:w-28 font-mono`}
                            placeholder="07:30"
                            value={entry.checkInTime}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [stu.id]: { ...entry, checkInTime: e.target.value },
                              }))
                            }
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Sticky bottom action bar */}
          {classStudents.length > 0 && !isLocked && (
            <div className="fixed lg:sticky bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur-xs border-t lg:border lg:rounded-xl border-[#DFD6C3] p-3.5 sm:px-5 sm:py-3.5 shadow-[0_-8px_24px_-16px_rgba(11,41,32,0.2)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-xs text-[#4B5850] flex flex-wrap items-center gap-x-2">
                <strong className="text-[#123D30]">{activeCls?.name}</strong>
                <span>·</span>
                <span className="font-mono text-[#1D5C40] font-semibold">H:{counts.HADIR}</span>
                <span className="font-mono text-[#8C6226] font-semibold">I:{counts.IZIN}</span>
                <span className="font-mono text-[#B45309] font-semibold">S:{counts.SAKIT}</span>
                <span className="font-mono text-[#8F3E28] font-semibold">A:{counts.ALPA}</span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  className="flex-1 sm:flex-none"
                  disabled={saving}
                  onClick={() => handleSubmitBatch(false)}
                >
                  Simpan Draf
                </Button>
                <Button
                  size="sm"
                  className="flex-1 sm:flex-none"
                  disabled={saving}
                  onClick={() => setConfirmModalOpen(true)}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Konfirmasi Kehadiran</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================ TAB 2: REKAP ABSENSI ============================ */}
      {tab === 'recap' && (
        <div className="space-y-5">
          {/* Print Header */}
          <div className="hidden print:block border-b-2 border-[#123D30] pb-3 mb-4">
            <h2 className="font-display text-lg font-bold text-[#123D30]">
              REKAPITULASI ABSENSI PESERTA DIDIK — {data.school.name.toUpperCase()}
            </h2>
            <p className="text-xs text-[#4B5850] mt-0.5">
              Kelas: {recapClassId === 'ALL' ? 'Semua Kelas' : activeCls?.name} · Periode:{' '}
              {recapPreset === 'semester'
                ? data.semesters.find((s) => s.id === activeSemesterId)?.name
                : `${formatDateId(effectiveRange.start)} s/d ${formatDateId(effectiveRange.end)}`}
            </p>
          </div>

          {/* Filter bar */}
          <div className="no-print bg-white rounded-xl border border-[#DFD6C3] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5B6860]">Kelas</span>
              <select
                className={selectCls}
                value={recapClassId}
                onChange={(e) => setRecapClassId(e.target.value)}
              >
                <option value="ALL">Semua Kelas</option>
                {activeClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({getCampusShortLabel(c.campus)})
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5B6860]">Periode</span>
              <select
                className={selectCls}
                value={recapPreset}
                onChange={(e) => setRecapPreset(e.target.value as typeof recapPreset)}
              >
                <option value="week">Minggu Ini</option>
                <option value="month">Bulan Ini</option>
                <option value="semester">Semester Aktif</option>
                <option value="custom">Rentang Tanggal</option>
              </select>
            </label>
            {recapPreset === 'custom' ? (
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#5B6860]">Dari</span>
                  <input
                    type="date"
                    className={inputCls}
                    value={recapStart}
                    onChange={(e) => setRecapStart(e.target.value)}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#5B6860]">Sampai</span>
                  <input
                    type="date"
                    className={inputCls}
                    value={recapEnd}
                    onChange={(e) => setRecapEnd(e.target.value)}
                  />
                </label>
              </div>
            ) : (
              <div className="flex items-end text-xs text-[#6B766F] pb-2">
                Total tercatat: <strong className="ml-1 text-[#123D30]">{recapTotals.totalDays} hari</strong>
              </div>
            )}
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5B6860]">Cari Peserta Didik</span>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#8A948E]" />
                <input
                  type="text"
                  className={`${inputCls} pl-8`}
                  placeholder="Nama anak..."
                  value={recapSearch}
                  onChange={(e) => setRecapSearch(e.target.value)}
                />
              </div>
            </label>
          </div>

          {/* Summary KPI */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-[#DFD6C3] p-4">
              <div className="text-[11px] text-[#5B6860]">Tingkat Kehadiran</div>
              <div className="font-mono text-2xl font-bold text-[#1D5C40] mt-1">
                {recapTotals.pct}%
              </div>
              <div className="text-[11px] text-[#7A8780] mt-0.5">
                {recapTotals.hadir} dari {recapTotals.total} catatan
              </div>
            </div>
            <div className="bg-white rounded-xl border border-[#DFD6C3] p-4">
              <div className="text-[11px] text-[#5B6860]">Total Izin</div>
              <div className="font-mono text-2xl font-bold text-[#8C6226] mt-1">
                {recapTotals.izin}
              </div>
              <div className="text-[11px] text-[#7A8780] mt-0.5">Keterangan wali</div>
            </div>
            <div className="bg-white rounded-xl border border-[#DFD6C3] p-4">
              <div className="text-[11px] text-[#5B6860]">Total Sakit</div>
              <div className="font-mono text-2xl font-bold text-[#B45309] mt-1">
                {recapTotals.sakit}
              </div>
              <div className="text-[11px] text-[#7A8780] mt-0.5">Istirahat kesehatan</div>
            </div>
            <div className="bg-white rounded-xl border border-[#DFD6C3] p-4">
              <div className="text-[11px] text-[#5B6860]">Tanpa Keterangan (Alpa)</div>
              <div className="font-mono text-2xl font-bold text-[#8F3E28] mt-1">
                {recapTotals.alpa}
              </div>
              <div className="text-[11px] text-[#7A8780] mt-0.5">Perlu konfirmasi orang tua</div>
            </div>
          </div>

          {/* Chart */}
          {recapChartData.length > 0 && (
            <div className="no-print bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-5">
              <h3 className="font-display text-sm font-semibold text-[#123D30] mb-3">
                Tren Kehadiran Harian (14 Hari Terakhir)
              </h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={recapChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DA" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#5B6860' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5B6860' }} />
                    <Tooltip />
                    <Bar dataKey="Hadir" stackId="a" fill="#1D5C40" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Izin" stackId="a" fill="#B8893D" />
                    <Bar dataKey="Sakit" stackId="a" fill="#D97706" />
                    <Bar dataKey="Alpa" stackId="a" fill="#B94A2F" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {recapRecords.length === 0 ? (
            <EmptyState
              title="Belum Ada Data Absensi pada Periode Ini"
              description="Catat dan konfirmasi kehadiran harian peserta didik melalui tab Absensi Kelas Hari Ini."
              action={
                <Button size="sm" onClick={() => setTab('daily')}>
                  <Users className="w-4 h-4" />
                  <span>Mulai Absensi Sekarang</span>
                </Button>
              }
            />
          ) : (
            <>
              {/* Mobile card recap */}
              <div className="md:hidden print:hidden space-y-2.5">
                {recapStudents.map((row) => (
                  <div
                    key={row.student.id}
                    className="bg-white rounded-xl border border-[#DFD6C3] p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm text-[#123D30]">{row.fullName}</div>
                        <div className="text-[11px] text-[#6B766F]">{row.className}</div>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#1D5C40]">
                        {row.summary.percentage}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EFE8DA] overflow-hidden">
                      <div
                        className="h-full bg-[#1D5C40] rounded-full"
                        style={{ width: `${row.summary.percentage}%` }}
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
                      <div className="rounded bg-[#E4F1EA] py-1 text-[#1D5C40] font-semibold">
                        H: {row.summary.hadir}
                      </div>
                      <div className="rounded bg-[#F8EFE0] py-1 text-[#8C6226] font-semibold">
                        I: {row.summary.izin}
                      </div>
                      <div className="rounded bg-[#FEF3C7] py-1 text-[#B45309] font-semibold">
                        S: {row.summary.sakit}
                      </div>
                      <div className="rounded bg-[#F8EAE4] py-1 text-[#8F3E28] font-semibold">
                        A: {row.summary.alpa}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop / Print Matrix Table */}
              <div className="hidden md:block print:block bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#F3F0E8] text-[#1E2B25]">
                        <th className="sticky left-0 z-10 bg-[#F3F0E8] border-b border-r border-[#DFD6C3] px-3 py-2 text-left min-w-[210px]">
                          Peserta Didik
                        </th>
                        {recapDates.map((d) => (
                          <th
                            key={d}
                            className="border-b border-r border-[#DFD6C3] px-2 py-2 text-center font-mono text-[10px] whitespace-nowrap"
                          >
                            {d.slice(8)}/{d.slice(5, 7)}
                          </th>
                        ))}
                        <th className="border-b border-r border-[#DFD6C3] px-2 py-2 text-center bg-[#E4F1EA] text-[#1D5C40]">
                          H
                        </th>
                        <th className="border-b border-r border-[#DFD6C3] px-2 py-2 text-center bg-[#F8EFE0] text-[#8C6226]">
                          I
                        </th>
                        <th className="border-b border-r border-[#DFD6C3] px-2 py-2 text-center bg-[#FEF3C7] text-[#B45309]">
                          S
                        </th>
                        <th className="border-b border-r border-[#DFD6C3] px-2 py-2 text-center bg-[#F8EAE4] text-[#8F3E28]">
                          A
                        </th>
                        <th className="border-b border-[#DFD6C3] px-3 py-2 text-center font-semibold">
                          %
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {recapStudents.map((row) => (
                        <tr key={row.student.id} className="hover:bg-[#FAF7F0]">
                          <td className="sticky left-0 z-10 bg-white border-b border-r border-[#ECE5D4] px-3 py-2">
                            <div className="font-medium text-[#123D30]">{row.fullName}</div>
                            <div className="text-[10px] text-[#7A8780]">{row.className}</div>
                          </td>
                          {recapDates.map((d) => {
                            const st = row.byDate[d];
                            const meta = st ? ATTENDANCE_STATUS_META[st] : null;
                            return (
                              <td
                                key={d}
                                className="border-b border-r border-[#ECE5D4] px-1.5 py-2 text-center font-mono text-[10px] font-bold"
                                style={
                                  meta
                                    ? { backgroundColor: meta.cellBg, color: meta.text }
                                    : undefined
                                }
                              >
                                {meta ? meta.short : '–'}
                              </td>
                            );
                          })}
                          <td className="border-b border-r border-[#ECE5D4] px-2 py-2 text-center font-mono font-semibold text-[#1D5C40]">
                            {row.summary.hadir}
                          </td>
                          <td className="border-b border-r border-[#ECE5D4] px-2 py-2 text-center font-mono font-semibold text-[#8C6226]">
                            {row.summary.izin}
                          </td>
                          <td className="border-b border-r border-[#ECE5D4] px-2 py-2 text-center font-mono font-semibold text-[#B45309]">
                            {row.summary.sakit}
                          </td>
                          <td className="border-b border-r border-[#ECE5D4] px-2 py-2 text-center font-mono font-semibold text-[#8F3E28]">
                            {row.summary.alpa}
                          </td>
                          <td className="border-b border-[#ECE5D4] px-3 py-2 text-center font-mono font-bold text-[#123D30]">
                            {row.summary.percentage}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* Print signature footer */}
          <div className="hidden print:block pt-8">
            <div className="grid grid-cols-2 gap-12 text-center text-xs">
              <div>
                <div className="text-[#5B6860]">Guru Kelas</div>
                <div className="h-16" />
                <div className="border-t border-[#1E2B25] pt-1 font-semibold max-w-[220px] mx-auto">
                  {homeroomTeacher?.fullName || '( ........................ )'}
                </div>
              </div>
              <div>
                <div className="text-[#5B6860]">Kepala Sekolah</div>
                <div className="h-16" />
                <div className="border-t border-[#1E2B25] pt-1 font-semibold max-w-[220px] mx-auto">
                  {data.school.principalName || DEFAULT_PRINCIPAL_NAME}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      <Modal
        open={confirmModalOpen}
        title="Konfirmasi Kehadiran Kelas"
        subtitle={`${activeCls?.name ?? ''} · ${formatDateId(selectedDate)}`}
        onClose={() => setConfirmModalOpen(false)}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-4 gap-2 text-center">
            {ATTENDANCE_STATUS_ORDER.map((code) => {
              const meta = ATTENDANCE_STATUS_META[code];
              return (
                <div
                  key={code}
                  className="rounded-lg py-2.5 border"
                  style={{ backgroundColor: meta.bg, borderColor: `${meta.border}33` }}
                >
                  <div className="text-[11px] font-medium" style={{ color: meta.text }}>
                    {meta.label}
                  </div>
                  <div className="font-mono text-xl font-bold" style={{ color: meta.text }}>
                    {counts[code]}
                  </div>
                </div>
              );
            })}
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#3B4942]">
              Catatan Sesi Kelas (opsional)
            </span>
            <textarea
              rows={2}
              className={inputCls}
              placeholder="Contoh: Seluruh siswa mengikuti doa pagi dan sentra dengan tertib."
              value={sessionNote}
              onChange={(e) => setSessionNote(e.target.value)}
            />
          </label>
          <p className="text-xs text-[#6B766F]">
            Setelah dikonfirmasi, status kelas berubah menjadi <strong>Terkonfirmasi</strong> dan
            dicatat bersama nama Anda &amp; waktu konfirmasi. Anda tetap dapat membuka ulang bila
            ada peserta didik yang datang menyusul.
          </p>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setConfirmModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => handleSubmitBatch(true)}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? 'Mengonfirmasi...' : 'Ya, Konfirmasi Kelas'}</span>
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
