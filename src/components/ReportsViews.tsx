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
import { Plus, Upload, Printer, Trash2, Check, X, AlertTriangle } from 'lucide-react';
import { apiRequest, fileToBase64, type WorkspaceData } from '../lib/api';
import {
  ATTENDANCE_STATUS_META,
  getLocalToday,
  getMergedAttendanceRecords,
} from '../lib/attendance';
import {
  DEFAULT_PRINCIPAL_NAME,
  formatDateId,
} from '../lib/constants';
import { AssessmentOptionCards } from './AssessmentOptionCards';
import { PreTeachingAttendanceBanner } from './AttendanceView';
import {
  Banner,
  Button,
  EmptyState,
  Field,
  PageHeader,
  ScaleValue,
  inputCls,
  selectCls,
} from './ui';

interface ReportsProps {
  data: WorkspaceData;
  activeSemesterId: string;
  onRefresh: () => Promise<void>;
  onOpenAttendance?: () => void;
}

/* ========================================================================
   1. DAILY REPORTS & INDICATOR OBSERVATIONS
   ======================================================================== */
export function DailyReportsView({
  data,
  activeSemesterId,
  onRefresh,
  onOpenAttendance,
}: ReportsProps) {
  const [tab, setTab] = useState<'observation' | 'daily' | 'history'>('observation');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const today = getLocalToday();
  const [obsForm, setObsForm] = useState({
    studentId: data.students[0]?.id ?? '',
    indicatorId: data.indicators[0]?.id ?? '',
    observedAt: today,
    activity: '',
    observedBehavior: '',
    assessmentValue: 'BSH',
    followUp: '',
    photoDataUrl: '',
  });

  const [dailyForm, setDailyForm] = useState({
    date: today,
    studentId: data.students[0]?.id ?? '',
    attendance: 'HADIR' as 'HADIR' | 'IZIN' | 'SAKIT' | 'ALPA',
    condition: 'Sehat dan ceria',
    learningActivity: '',
    worshipActivity: '',
    socialInteraction: '',
    independence: '',
    mealStatus: '',
    restStatus: '',
    behavior: '',
    teacherNotes: '',
  });

  const [filterStudent, setFilterStudent] = useState('ALL');
  const [filterDate, setFilterDate] = useState('');
  const [confirmDeleteObsId, setConfirmDeleteObsId] = useState<string | null>(null);
  const [deletingObsId, setDeletingObsId] = useState<string | null>(null);

  const selectedInd = data.indicators.find((i) => i.id === obsForm.indicatorId);
  const mergedAttendance = useMemo(() => getMergedAttendanceRecords(data), [data]);
  const obsStudentAttendance = mergedAttendance.find(
    (r) => r.studentId === obsForm.studentId && r.date === obsForm.observedAt
  );
  const dailyStudentAttendance = mergedAttendance.find(
    (r) => r.studentId === dailyForm.studentId && r.date === dailyForm.date
  );

  // Auto-prefill kehadiran on Catatan Harian from morning attendance record
  useEffect(() => {
    if (dailyStudentAttendance) {
      setDailyForm((prev) =>
        prev.attendance === dailyStudentAttendance.status
          ? prev
          : { ...prev, attendance: dailyStudentAttendance.status }
      );
    }
  }, [dailyStudentAttendance]);

  const canDeleteObs =
    data.activeRole === 'SUPER_ADMIN' ||
    data.activeRole === 'KEPALA_SEKOLAH' ||
    data.activeRole === 'GURU_KELAS';

  const handleDeleteObservation = async (obsId: string) => {
    setDeletingObsId(obsId);
    setBanner(null);
    try {
      await apiRequest(`/api/observations/${obsId}`, { method: 'DELETE' });
      setConfirmDeleteObsId(null);
      setBanner({
        type: 'success',
        msg: 'Observasi dihapus dan nilai indikator telah disinkronkan ulang.',
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menghapus observasi.',
      });
    } finally {
      setDeletingObsId(null);
    }
  };

  const handleSaveObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const stu = data.students.find((s) => s.id === obsForm.studentId);
      if (!stu) throw new Error('Peserta didik tidak valid.');
      await apiRequest('/api/observations', {
        method: 'POST',
        body: JSON.stringify({
          ...obsForm,
          classId: stu.classId,
          semesterId: activeSemesterId,
          photoDataUrl: obsForm.photoDataUrl || undefined,
        }),
      });
      setBanner({
        type: 'success',
        msg: 'Observasi indikator berhasil disimpan dan otomatis terhubung ke rekap mingguan, bulanan, dan semester.',
      });
      setObsForm((p) => ({
        ...p,
        activity: '',
        observedBehavior: '',
        followUp: '',
        photoDataUrl: '',
      }));
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan observasi.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDaily = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const stu = data.students.find((s) => s.id === dailyForm.studentId);
      if (!stu) throw new Error('Peserta didik tidak valid.');
      await apiRequest('/api/daily-reports', {
        method: 'POST',
        body: JSON.stringify({
          ...dailyForm,
          classId: stu.classId,
          semesterId: activeSemesterId,
          status: 'SAVED',
        }),
      });
      setBanner({ type: 'success', msg: 'Catatan laporan harian berhasil disimpan.' });
      setDailyForm((p) => ({
        ...p,
        learningActivity: '',
        worshipActivity: '',
        socialInteraction: '',
        independence: '',
        teacherNotes: '',
      }));
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan laporan harian.' });
    } finally {
      setSaving(false);
    }
  };

  const filteredObs = data.observations.filter((o) => {
    if (o.semesterId && o.semesterId !== activeSemesterId) return false;
    if (filterStudent !== 'ALL' && o.studentId !== filterStudent) return false;
    if (filterDate && !o.observedAt.startsWith(filterDate)) return false;
    return true;
  });

  const filteredDaily = data.dailyReports.filter((r) => {
    if (r.semesterId && r.semesterId !== activeSemesterId) return false;
    if (filterStudent !== 'ALL' && r.studentId !== filterStudent) return false;
    if (filterDate && r.date !== filterDate) return false;
    return true;
  });

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Observasi & Laporan Harian"
        subtitle="Satu catatan observasi indikator otomatis mengalir ke Laporan Mingguan, Evaluasi Bulanan, dan Raport Semester tanpa duplikasi."
      />

      {onOpenAttendance && (
        <PreTeachingAttendanceBanner
          data={data}
          compact
          onOpenAttendance={onOpenAttendance}
        />
      )}

      {banner && (
        <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2EBDC] rounded-lg w-full sm:w-fit">
        {[
          { id: 'observation', label: 'Observasi Indikator' },
          { id: 'daily', label: 'Catatan Harian' },
          { id: 'history', label: `Riwayat (${filteredObs.length + filteredDaily.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === t.id
                ? 'bg-white text-[#123D30] shadow-xs'
                : 'text-[#5B6860] hover:text-[#123D30]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'observation' && (
        <form
          onSubmit={handleSaveObservation}
          className="bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-6 space-y-5 max-w-3xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Peserta Didik" required>
              <select
                required
                className={selectCls}
                value={obsForm.studentId}
                onChange={(e) => setObsForm({ ...obsForm, studentId: e.target.value })}
              >
                {data.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tanggal Observasi" required>
              <input
                type="date"
                required
                className={inputCls}
                value={obsForm.observedAt}
                onChange={(e) => setObsForm({ ...obsForm, observedAt: e.target.value })}
              />
            </Field>
          </div>

          {obsStudentAttendance && obsStudentAttendance.status !== 'HADIR' && (
            <div className="rounded-lg border border-[#DFC080] bg-[#FDF7E8] px-3.5 py-2.5 text-xs text-[#6B5427] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#9A6A1E]" />
              <span>
                Perhatian: Peserta didik ini tercatat{' '}
                <strong className="text-[#123D30]">
                  {ATTENDANCE_STATUS_META[obsStudentAttendance.status].label}
                </strong>{' '}
                pada {formatDateId(obsForm.observedAt)}
                {obsStudentAttendance.note ? ` (${obsStudentAttendance.note})` : ''}. Pastikan
                observasi ini memang sesuai jadwal kegiatan susulan.
              </span>
            </div>
          )}

          <Field
            label="Indikator Perkembangan"
            required
            hint={selectedInd ? `Skala yang berlaku: ${selectedInd.scaleType === 'BTQ' ? 'BTQ (Maqbul – Mumtaz)' : 'Umum (BB – BSB)'}` : undefined}
          >
            <select
              required
              className={selectCls}
              value={obsForm.indicatorId}
              onChange={(e) => {
                const newInd = data.indicators.find((i) => i.id === e.target.value);
                setObsForm({
                  ...obsForm,
                  indicatorId: e.target.value,
                  assessmentValue: newInd?.scaleType === 'BTQ' ? 'JAYYID' : 'BSH',
                });
              }}
            >
              {data.domains.map((dom) => (
                <optgroup key={dom.id} label={`${dom.code}. ${dom.name} (${dom.scaleType})`}>
                  {data.indicators
                    .filter((i) => i.domainId === dom.id)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.code} — {i.title}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </Field>

          <Field label="Aktivitas / Situasi Pembelajaran" required>
            <input
              required
              className={inputCls}
              placeholder="Contoh: Sentra bahan alam, meronce manik..."
              value={obsForm.activity}
              onChange={(e) => setObsForm({ ...obsForm, activity: e.target.value })}
            />
          </Field>

          <Field
            label="Hasil Penilaian (Pilih Satu Kartu)"
            required
            hint="Pilih salah satu skala lalu klik 'Periksa Jawaban' untuk validasi cepat internal sebelum menyimpan."
          >
            <AssessmentOptionCards
              scaleType={selectedInd?.scaleType === 'BTQ' ? 'BTQ' : 'UMUM'}
              value={obsForm.assessmentValue}
              resetKey={obsForm.indicatorId}
              onChange={(val) => setObsForm({ ...obsForm, assessmentValue: val })}
            />
          </Field>

          <Field label="Perilaku Faktual yang Terlihat" required>
            <textarea
              rows={3}
              required
              className={inputCls}
              placeholder="Tuliskan perilaku nyata yang teramati tanpa opini atau label..."
              value={obsForm.observedBehavior}
              onChange={(e) => setObsForm({ ...obsForm, observedBehavior: e.target.value })}
            />
          </Field>

          <Field label="Rencana Tindak Lanjut">
            <input
              className={inputCls}
              placeholder="Contoh: Dampingi pengulangan kosakata pada pertemuan berikutnya"
              value={obsForm.followUp}
              onChange={(e) => setObsForm({ ...obsForm, followUp: e.target.value })}
            />
          </Field>

          <Field label="Bukti Dokumentasi Foto (opsional, otomatis masuk Portfolio)">
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-dashed border-[#C7C1B2] bg-[#FAF9F5] text-[#4B5850] hover:border-[#123D30] cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{obsForm.photoDataUrl ? 'Foto siap diunggah' : 'Unggah foto dokumentasi'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const b64 = await fileToBase64(file);
                    setObsForm((p) => ({ ...p, photoDataUrl: b64 }));
                  }
                }}
              />
            </label>
          </Field>

          <div className="pt-3 border-t border-[#F2EBDC] flex justify-end">
            <Button type="submit" disabled={saving}>
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Observasi'}</span>
            </Button>
          </div>
        </form>
      )}

      {tab === 'daily' && (
        <form
          onSubmit={handleSaveDaily}
          className="bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-6 space-y-4 max-w-4xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Peserta Didik" required>
              <select
                className={selectCls}
                value={dailyForm.studentId}
                onChange={(e) => setDailyForm({ ...dailyForm, studentId: e.target.value })}
              >
                {data.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tanggal" required>
              <input
                type="date"
                className={inputCls}
                value={dailyForm.date}
                onChange={(e) => setDailyForm({ ...dailyForm, date: e.target.value })}
              />
            </Field>
            <Field label="Kehadiran" required>
              <select
                className={selectCls}
                value={dailyForm.attendance}
                onChange={(e) =>
                  setDailyForm({
                    ...dailyForm,
                    attendance: e.target.value as typeof dailyForm.attendance,
                  })
                }
              >
                <option value="HADIR">Hadir</option>
                <option value="IZIN">Izin</option>
                <option value="SAKIT">Sakit</option>
                <option value="ALPA">Tanpa Keterangan</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Kondisi Anak">
              <input
                className={inputCls}
                value={dailyForm.condition}
                onChange={(e) => setDailyForm({ ...dailyForm, condition: e.target.value })}
              />
            </Field>
            <Field label="Makan & Minum">
              <input
                className={inputCls}
                placeholder="Contoh: Bekal habis dengan mandiri"
                value={dailyForm.mealStatus}
                onChange={(e) => setDailyForm({ ...dailyForm, mealStatus: e.target.value })}
              />
            </Field>
            <Field label="Aktivitas Pembelajaran">
              <textarea
                rows={2}
                className={inputCls}
                value={dailyForm.learningActivity}
                onChange={(e) => setDailyForm({ ...dailyForm, learningActivity: e.target.value })}
              />
            </Field>
            <Field label="Aktivitas Ibadah">
              <textarea
                rows={2}
                className={inputCls}
                value={dailyForm.worshipActivity}
                onChange={(e) => setDailyForm({ ...dailyForm, worshipActivity: e.target.value })}
              />
            </Field>
            <Field label="Interaksi Sosial">
              <textarea
                rows={2}
                className={inputCls}
                value={dailyForm.socialInteraction}
                onChange={(e) => setDailyForm({ ...dailyForm, socialInteraction: e.target.value })}
              />
            </Field>
            <Field label="Kemandirian & Perilaku">
              <textarea
                rows={2}
                className={inputCls}
                value={dailyForm.independence}
                onChange={(e) => setDailyForm({ ...dailyForm, independence: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Catatan Guru">
            <textarea
              rows={2}
              className={inputCls}
              value={dailyForm.teacherNotes}
              onChange={(e) => setDailyForm({ ...dailyForm, teacherNotes: e.target.value })}
            />
          </Field>
          <div className="pt-3 border-t border-[#F2EBDC] flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Laporan Harian'}
            </Button>
          </div>
        </form>
      )}

      {tab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3 items-stretch sm:items-center">
            <select
              value={filterStudent}
              onChange={(e) => setFilterStudent(e.target.value)}
              className={`${selectCls} w-full sm:w-auto sm:min-w-[220px]`}
            >
              <option value="ALL">Semua Peserta Didik</option>
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className={`${inputCls} w-full sm:w-auto`}
            />
            <Button variant="secondary" size="sm" onClick={() => window.print()} className="self-start sm:self-auto">
              <Printer className="w-4 h-4" />
              <span>Cetak</span>
            </Button>
          </div>

          {filteredObs.length === 0 && filteredDaily.length === 0 ? (
            <EmptyState
              title="Belum Ada Catatan Harian"
              description="Observasi indikator dan catatan harian yang Anda simpan akan tampil di sini sebagai sumber data otomatis untuk laporan mingguan, bulanan, dan semester."
              action={<Button onClick={() => setTab('observation')}>Catat Observasi Pertama</Button>}
            />
          ) : (
            <div className="bg-white rounded-xl border border-[#DFD6C3] divide-y divide-[#F0ECE2]">
              {filteredObs.map((o) => {
                const stu = data.students.find((s) => s.id === o.studentId);
                const ind = data.indicators.find((i) => i.id === o.indicatorId);
                return (
                  <div key={o.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs text-[#6B766F]">
                        <strong className="text-[#123D30]">{stu?.fullName}</strong>
                        <span className="mx-1.5">·</span>
                        <span>{formatDateId(o.observedAt)}</span>
                        <span className="mx-1.5">·</span>
                        <span className="font-mono">{ind?.code}</span>
                      </div>
                      <div className="text-sm font-medium text-[#1E2B25]">{o.activity}</div>
                      <p className="text-xs text-[#4B5850] leading-relaxed">{o.observedBehavior}</p>
                      {o.followUp && (
                        <p className="text-[11px] text-[#267451]">Tindak lanjut: {o.followUp}</p>
                      )}
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                      <ScaleValue value={o.assessmentValue} />
                      {canDeleteObs && (
                        confirmDeleteObsId === o.id ? (
                          <div className="flex items-center gap-1 no-print">
                            <button
                              type="button"
                              disabled={deletingObsId === o.id}
                              onClick={() => handleDeleteObservation(o.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#DC2626] text-white text-[11px] font-medium hover:bg-[#B91C1C] cursor-pointer disabled:opacity-50"
                              title="Konfirmasi hapus"
                            >
                              <Check className="w-3 h-3" />
                              <span>Hapus</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteObsId(null)}
                              className="p-1 rounded-md border border-[#D4CBB7] text-[#5B6860] hover:bg-[#F2EBDC] cursor-pointer"
                              title="Batal"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteObsId(o.id)}
                            className="no-print p-1.5 rounded-md text-[#8E9A93] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                            title="Hapus observasi"
                            aria-label="Hapus observasi"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredDaily.map((r) => {
                const stu = data.students.find((s) => s.id === r.studentId);
                return (
                  <div key={r.id} className="p-4 space-y-1 bg-[#FAF9F5]">
                    <div className="text-xs text-[#6B766F]">
                      <strong className="text-[#123D30]">{stu?.fullName}</strong>
                      <span className="mx-1.5">·</span>
                      <span>{formatDateId(r.date)}</span>
                      <span className="mx-1.5">·</span>
                      <span>Kehadiran: {r.attendance}</span>
                    </div>
                    <p className="text-xs text-[#4B5850] leading-relaxed">
                      {r.learningActivity || r.teacherNotes || r.condition}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
          <div className="hidden print:block pt-8 mt-6 border-t border-[#DFD6C3] text-right text-xs text-[#3B4942]">
            <div>Mengetahui, Kepala Sekolah {data.school.name}</div>
            <div className="h-14" />
            <div className="font-semibold text-[#123D30]">
              {data.school.principalName || DEFAULT_PRINCIPAL_NAME}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ========================================================================
   2. WEEKLY REPORT (AUTO-AGGREGATED FROM STORED DATA)
   ======================================================================== */
export function WeeklyReportsView({ data, activeSemesterId, onRefresh }: ReportsProps) {
  const [studentId, setStudentId] = useState(data.students[0]?.id ?? '');
  const [weekStart, setWeekStart] = useState(new Date().toISOString().slice(0, 10));
  const [weekEnd, setWeekEnd] = useState(new Date().toISOString().slice(0, 10));
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);

  const [form, setForm] = useState({
    weekLabel: 'Minggu Berjalan',
    activitySummary: '',
    positiveBehavior: '',
    challenges: '',
    teacherNotes: '',
    nextWeekRecommendation: '',
    principalReviewNotes: '',
  });

  const student = data.students.find((s) => s.id === studentId);
  const studentObs = useMemo(
    () =>
      data.observations.filter((o) => {
        if (o.studentId !== studentId) return false;
        if (o.semesterId && o.semesterId !== activeSemesterId) return false;
        const obsDate = o.observedAt.slice(0, 10);
        if (weekStart && obsDate < weekStart) return false;
        if (weekEnd && obsDate > weekEnd) return false;
        return true;
      }),
    [data.observations, studentId, activeSemesterId, weekStart, weekEnd]
  );

  const savedWeeklyReports = useMemo(
    () =>
      data.weeklyReports
        .filter((r) => r.studentId === studentId && r.semesterId === activeSemesterId)
        .sort((a, b) => b.weekStart.localeCompare(a.weekStart)),
    [data.weeklyReports, studentId, activeSemesterId]
  );

  const summary = useMemo(() => {
    const base = data.baselineAssessments.filter(
      (b) => b.studentId === studentId && b.semesterId === activeSemesterId
    );
    const achieved: string[] = [];
    const developing: string[] = [];
    const support: string[] = [];
    for (const ind of data.indicators) {
      const rec = base.find((b) => b.indicatorId === ind.id);
      if (!rec?.normalizedValue) continue;
      if (ind.scaleType === 'BTQ') {
        if (rec.normalizedValue === 'MUMTAZ' || rec.normalizedValue === 'J. JIDDAN')
          achieved.push(`${ind.code} ${ind.title} (${rec.normalizedValue})`);
        else if (rec.normalizedValue === 'JAYYID')
          developing.push(`${ind.code} ${ind.title} (Jayyid)`);
        else support.push(`${ind.code} ${ind.title} (Maqbul)`);
      } else {
        if (rec.normalizedValue === 'BSB' || rec.normalizedValue === 'BSH')
          achieved.push(`${ind.code} ${ind.title} (${rec.normalizedValue})`);
        else if (rec.normalizedValue === 'MB')
          developing.push(`${ind.code} ${ind.title} (MB)`);
        else support.push(`${ind.code} ${ind.title} (BB)`);
      }
    }
    return { achieved, developing, support };
  }, [data, studentId, activeSemesterId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    setBanner(null);
    try {
      await apiRequest('/api/weekly-reports', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id,
          classId: student.classId,
          semesterId: activeSemesterId,
          weekStart,
          weekEnd,
          ...form,
          status: 'SUBMITTED',
        }),
      });
      setBanner({ type: 'success', msg: 'Evaluasi mingguan berhasil disimpan.' });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan.' });
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Laporan Mingguan"
        subtitle="Rekap otomatis indikator tercapai, mulai berkembang, dan yang memerlukan pendampingan berdasarkan data aktual tersimpan."
        actions={
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="w-4 h-4" />
            <span>Cetak Rekap</span>
          </Button>
        }
      />

      {banner && (
        <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
      )}

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3 items-stretch sm:items-center">
        <select
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          className={`${selectCls} w-full sm:w-auto sm:min-w-[240px]`}
        >
          {data.students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.fullName}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <input
            type="date"
            value={weekStart}
            onChange={(e) => setWeekStart(e.target.value)}
            className={`${inputCls} min-w-0`}
          />
          <span className="text-xs text-[#6B766F]">s/d</span>
          <input
            type="date"
            value={weekEnd}
            onChange={(e) => setWeekEnd(e.target.value)}
            className={`${inputCls} min-w-0`}
          />
        </div>
      </div>

      {/* Automatic Actual Indicator Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-[#DFD6C3] p-5">
          <div className="text-xs font-semibold text-[#123D30]">
            Indikator Tercapai ({summary.achieved.length})
          </div>
          <p className="text-[11px] text-[#7A8780] mt-0.5 mb-3">
            BSH / BSB (Umum) · Jayyid Jiddan / Mumtaz (BTQ)
          </p>
          <ul className="space-y-1.5 text-xs text-[#3B4942] max-h-48 overflow-y-auto">
            {summary.achieved.slice(0, 12).map((item) => (
              <li key={item} className="truncate">· {item}</li>
            ))}
          </ul>
        </div>
        <div className="bg-white rounded-xl border border-[#DFD6C3] p-5">
          <div className="text-xs font-semibold text-[#B45309]">
            Mulai Berkembang ({summary.developing.length})
          </div>
          <p className="text-[11px] text-[#7A8780] mt-0.5 mb-3">
            MB (Umum) · Jayyid (BTQ)
          </p>
          <ul className="space-y-1.5 text-xs text-[#3B4942] max-h-48 overflow-y-auto">
            {summary.developing.length === 0 ? (
              <li className="text-[#8E9A93]">Tidak ada catatan.</li>
            ) : (
              summary.developing.map((item) => <li key={item}>· {item}</li>)
            )}
          </ul>
        </div>
        <div className="bg-white rounded-xl border border-[#DFD6C3] p-5">
          <div className="text-xs font-semibold text-[#B91C1C]">
            Perlu Pendampingan ({summary.support.length})
          </div>
          <p className="text-[11px] text-[#7A8780] mt-0.5 mb-3">
            BB (Umum) · Maqbul (BTQ)
          </p>
          <ul className="space-y-1.5 text-xs text-[#3B4942] max-h-48 overflow-y-auto">
            {summary.support.length === 0 ? (
              <li className="text-[#8E9A93]">Tidak ada catatan.</li>
            ) : (
              summary.support.map((item) => <li key={item}>· {item}</li>)
            )}
          </ul>
        </div>
      </div>

      {/* Form */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-xl border border-[#DFD6C3] p-6 space-y-4"
      >
        <div className="text-sm font-semibold text-[#123D30]">
          Narasi Evaluasi Mingguan ({studentObs.length} observasi harian tercatat)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Label Periode Minggu" required>
            <input
              required
              className={inputCls}
              value={form.weekLabel}
              onChange={(e) => setForm({ ...form, weekLabel: e.target.value })}
            />
          </Field>
          <Field label="Perilaku Positif yang Menonjol">
            <input
              className={inputCls}
              value={form.positiveBehavior}
              onChange={(e) => setForm({ ...form, positiveBehavior: e.target.value })}
            />
          </Field>
          <Field label="Ringkasan Aktivitas Minggu Ini">
            <textarea
              rows={2}
              className={inputCls}
              value={form.activitySummary}
              onChange={(e) => setForm({ ...form, activitySummary: e.target.value })}
            />
          </Field>
          <Field label="Tantangan Pembelajaran">
            <textarea
              rows={2}
              className={inputCls}
              value={form.challenges}
              onChange={(e) => setForm({ ...form, challenges: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Rekomendasi Minggu Berikutnya">
          <textarea
            rows={2}
            className={inputCls}
            value={form.nextWeekRecommendation}
            onChange={(e) => setForm({ ...form, nextWeekRecommendation: e.target.value })}
          />
        </Field>
        <div className="flex justify-end pt-2 border-t border-[#F2EBDC] no-print">
          <Button type="submit">Simpan Laporan Mingguan</Button>
        </div>
      </form>
      {savedWeeklyReports.length > 0 && (
        <div className="bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#F2EBDC] bg-[#FAF9F5]">
            <h3 className="text-sm font-semibold text-[#123D30]">
              Riwayat Laporan Mingguan Tersimpan ({savedWeeklyReports.length})
            </h3>
          </div>
          <div className="divide-y divide-[#F0ECE2]">
            {savedWeeklyReports.map((rep) => (
              <div key={rep.id} className="p-4 sm:p-5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <strong className="text-[#123D30]">{rep.weekLabel}</strong>
                  <span className="font-mono text-[#6B766F]">
                    {formatDateId(rep.weekStart)} s/d {formatDateId(rep.weekEnd)}
                  </span>
                </div>
                {rep.activitySummary && (
                  <p className="text-xs text-[#3B4942] leading-relaxed">{rep.activitySummary}</p>
                )}
                {rep.positiveBehavior && (
                  <p className="text-[11px] text-[#267451]">
                    Positif: {rep.positiveBehavior}
                  </p>
                )}
                {rep.nextWeekRecommendation && (
                  <p className="text-[11px] text-[#5B6860]">
                    Tindak lanjut: {rep.nextWeekRecommendation}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="hidden print:block pt-8 mt-6 border-t border-[#DFD6C3] text-right text-xs text-[#3B4942]">
        <div>Mengetahui, Kepala Sekolah {data.school.name}</div>
        <div className="h-14" />
        <div className="font-semibold text-[#123D30]">
          {data.school.principalName || DEFAULT_PRINCIPAL_NAME}
        </div>
      </div>
    </div>
  );
}

/* ========================================================================
   3. MONTHLY REPORT (DOMAIN CHARTS + UNOBSERVED INDICATORS)
   ======================================================================== */
export function MonthlyReportsView({ data, activeSemesterId, onRefresh }: ReportsProps) {
  const [studentId, setStudentId] = useState(data.students[0]?.id ?? '');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const nowDate = new Date();
  const [form, setForm] = useState({
    month: nowDate.getMonth() + 1,
    year: nowDate.getFullYear(),
    periodLabel: nowDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }),
    keyAchievements: '',
    focusAreas: '',
    teacherEvaluation: '',
    homeStimulationRecommendation: '',
    nextLearningPlan: '',
  });

  const domainSummary = useMemo(() => {
    const base = data.baselineAssessments.filter(
      (b) => b.studentId === studentId && b.semesterId === activeSemesterId
    );
    return data.domains
      .filter((d) => d.scaleType === 'UMUM')
      .map((dom) => {
        const indIds = data.indicators.filter((i) => i.domainId === dom.id).map((i) => i.id);
        const rows = base.filter((b) => indIds.includes(b.indicatorId));
        return {
          code: dom.code,
          BSB: rows.filter((r) => r.normalizedValue === 'BSB').length,
          BSH: rows.filter((r) => r.normalizedValue === 'BSH').length,
          MB: rows.filter((r) => r.normalizedValue === 'MB').length,
          BB: rows.filter((r) => r.normalizedValue === 'BB').length,
        };
      });
  }, [data, studentId, activeSemesterId]);

  const btqDomainSummary = useMemo(() => {
    const base = data.baselineAssessments.filter(
      (b) => b.studentId === studentId && b.semesterId === activeSemesterId && b.scaleType === 'BTQ'
    );
    return [
      { label: 'MUMTAZ', count: base.filter((r) => r.normalizedValue === 'MUMTAZ').length },
      { label: 'J. JIDDAN', count: base.filter((r) => r.normalizedValue === 'J. JIDDAN').length },
      { label: 'JAYYID', count: base.filter((r) => r.normalizedValue === 'JAYYID').length },
      { label: 'MAQBUL', count: base.filter((r) => r.normalizedValue === 'MAQBUL').length },
    ];
  }, [data, studentId, activeSemesterId]);

  const savedMonthlyReports = useMemo(
    () =>
      data.monthlyReports
        .filter((r) => r.studentId === studentId && r.semesterId === activeSemesterId)
        .sort((a, b) => (b.year * 100 + b.month) - (a.year * 100 + a.month)),
    [data.monthlyReports, studentId, activeSemesterId]
  );

  const unobservedCount = useMemo(() => {
    const base = data.baselineAssessments.filter(
      (b) => b.studentId === studentId && b.semesterId === activeSemesterId && b.normalizedValue
    );
    const observedSet = new Set(base.map((b) => b.indicatorId));
    return data.indicators.filter((i) => !observedSet.has(i.id));
  }, [data, studentId, activeSemesterId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = data.students.find((s) => s.id === studentId);
    if (!stu) return;
    try {
      await apiRequest('/api/monthly-reports', {
        method: 'POST',
        body: JSON.stringify({
          studentId: stu.id,
          classId: stu.classId,
          semesterId: activeSemesterId,
          ...form,
          status: 'SUBMITTED',
        }),
      });
      setBanner({ type: 'success', msg: 'Evaluasi bulanan berhasil disimpan.' });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan.' });
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Evaluasi Bulanan"
        subtitle="Analisis capaian kategori per domain tanpa mengonversi skala kualitatif PAUD menjadi angka akademik."
        actions={
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="w-4 h-4" />
            <span>Cetak</span>
          </Button>
        }
      />
      {banner && (
        <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
      )}

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3 items-stretch sm:items-center">
        <select
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          className={`${selectCls} w-full sm:w-auto sm:min-w-[240px]`}
        >
          {data.students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.fullName}
            </option>
          ))}
        </select>
        <span className="text-xs text-[#6B766F]">
          Indikator belum teramati: <strong className="font-mono">{unobservedCount.length}</strong>
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-5">
          <h2 className="text-sm sm:text-base font-semibold text-[#123D30] mb-3">
            Grafik Kategori per Domain Umum (A–G)
          </h2>
          <div className="h-[230px] sm:h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={domainSummary}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F2EBDC" vertical={false} />
                <XAxis dataKey="code" tick={{ fontSize: 12, fill: '#5B6860' }} />
                <YAxis tick={{ fontSize: 11, fill: '#7A8780' }} />
                <Tooltip />
                <Bar dataKey="BSB" stackId="a" fill="#123D30" />
                <Bar dataKey="BSH" stackId="a" fill="#267451" />
                <Bar dataKey="MB" stackId="a" fill="#C5A568" />
                <Bar dataKey="BB" stackId="a" fill="#A9684A" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-5">
          <h2 className="text-sm sm:text-base font-semibold text-[#A9684A] mb-3">
            Muatan Lokal BTQ (Domain H)
          </h2>
          <div className="h-[230px] sm:h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={btqDomainSummary}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F2EBDC" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#5B6860' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#7A8780' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#A9684A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white rounded-xl border border-[#DFD6C3] p-6 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Periode Laporan">
            <input
              className={inputCls}
              value={form.periodLabel}
              onChange={(e) => setForm({ ...form, periodLabel: e.target.value })}
            />
          </Field>
          <Field label="Pencapaian Utama">
            <input
              className={inputCls}
              value={form.keyAchievements}
              onChange={(e) => setForm({ ...form, keyAchievements: e.target.value })}
            />
          </Field>
          <Field label="Aspek yang Memerlukan Perhatian">
            <textarea
              rows={2}
              className={inputCls}
              value={form.focusAreas}
              onChange={(e) => setForm({ ...form, focusAreas: e.target.value })}
            />
          </Field>
          <Field label="Rekomendasi Stimulasi di Rumah">
            <textarea
              rows={2}
              className={inputCls}
              value={form.homeStimulationRecommendation}
              onChange={(e) => setForm({ ...form, homeStimulationRecommendation: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Evaluasi Guru & Rencana Pembelajaran Berikutnya">
          <textarea
            rows={2}
            className={inputCls}
            value={form.teacherEvaluation}
            onChange={(e) => setForm({ ...form, teacherEvaluation: e.target.value })}
          />
        </Field>
        <div className="flex justify-end pt-2 border-t border-[#F2EBDC] no-print">
          <Button type="submit">Simpan Evaluasi Bulanan</Button>
        </div>
      </form>
      {savedMonthlyReports.length > 0 && (
        <div className="bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#F2EBDC] bg-[#FAF9F5]">
            <h3 className="text-sm font-semibold text-[#123D30]">
              Riwayat Evaluasi Bulanan Tersimpan ({savedMonthlyReports.length})
            </h3>
          </div>
          <div className="divide-y divide-[#F0ECE2]">
            {savedMonthlyReports.map((rep) => (
              <div key={rep.id} className="p-4 sm:p-5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <strong className="text-[#123D30]">{rep.periodLabel}</strong>
                  <span className="font-mono text-[#6B766F]">
                    {String(rep.month).padStart(2, '0')}/{rep.year}
                  </span>
                </div>
                {rep.keyAchievements && (
                  <p className="text-xs text-[#267451]">Capaian: {rep.keyAchievements}</p>
                )}
                {rep.teacherEvaluation && (
                  <p className="text-xs text-[#3B4942] leading-relaxed">{rep.teacherEvaluation}</p>
                )}
                {rep.homeStimulationRecommendation && (
                  <p className="text-[11px] text-[#5B6860]">
                    Stimulasi rumah: {rep.homeStimulationRecommendation}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="hidden print:block pt-8 mt-6 border-t border-[#DFD6C3] text-right text-xs text-[#3B4942]">
        <div>Mengetahui, Kepala Sekolah {data.school.name}</div>
        <div className="h-14" />
        <div className="font-semibold text-[#123D30]">
          {data.school.principalName || DEFAULT_PRINCIPAL_NAME}
        </div>
      </div>
    </div>
  );
}
