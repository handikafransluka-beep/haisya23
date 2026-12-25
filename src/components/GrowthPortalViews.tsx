import React, { useMemo, useState } from 'react';
import { Upload, Plus, MessageSquare, CheckCircle2, CalendarCheck2 } from 'lucide-react';
import { apiRequest, fileToBase64, type WorkspaceData } from '../lib/api';
import {
  ATTENDANCE_STATUS_META,
  formatShortTime,
  getLocalToday,
  getMergedAttendanceRecords,
  getStudentAttendanceSummary,
} from '../lib/attendance';
import {
  DEFAULT_PRINCIPAL_NAME,
  PORTFOLIO_CATEGORIES,
  WORKFLOW_LABELS,
  formatDateId,
} from '../lib/constants';
import {
  Banner,
  Button,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  ScaleValue,
  inputCls,
  selectCls,
} from './ui';

interface GrowthProps {
  data: WorkspaceData;
  activeSemesterId: string;
  initialStudentId?: string;
  onRefresh: () => Promise<void>;
  onOpenReport?: (studentId: string) => void;
}

/* ========================================================================
   1. LEARNING PORTFOLIO
   ======================================================================== */
export function PortfolioView({ data, activeSemesterId, onRefresh }: GrowthProps) {
  const [filterStudent, setFilterStudent] = useState('ALL');
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    studentId: data.students[0]?.id ?? '',
    date: new Date().toISOString().slice(0, 10),
    category: PORTFOLIO_CATEGORIES[0] as (typeof PORTFOLIO_CATEGORIES)[number],
    title: '',
    description: '',
    indicatorId: '',
    photoDataUrl: '',
    fileName: '',
  });

  const canUpload = data.activeRole !== 'ORANG_TUA';

  const items = useMemo(
    () =>
      data.portfolios.filter((p) => {
        if (filterStudent !== 'ALL' && p.studentId !== filterStudent) return false;
        if (filterCategory !== 'ALL' && p.category !== filterCategory) return false;
        return true;
      }),
    [data.portfolios, filterStudent, filterCategory]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.photoDataUrl) {
      setBanner({ type: 'error', msg: 'Pilih file foto terlebih dahulu.' });
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      await apiRequest('/api/portfolios', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          semesterId: activeSemesterId,
          indicatorId: form.indicatorId || null,
        }),
      });
      setModalOpen(false);
      setBanner({ type: 'success', msg: 'Dokumentasi portofolio berhasil diunggah.' });
      setForm((p) => ({ ...p, title: '', description: '', photoDataUrl: '', fileName: '' }));
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal mengunggah.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Learning Portfolio"
        subtitle="Arsip dokumentasi aktivitas, ibadah, motorik, seni, dan hasil karya yang terhubung langsung ke indikator dan raport."
        actions={
          canUpload && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="w-4 h-4" />
              <span>Unggah Dokumentasi</span>
            </Button>
          )
        }
      />
      {banner && <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />}

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3">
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
        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className={`${selectCls} w-full sm:w-auto`}
        >
          <option value="ALL">Semua Kategori</option>
          {PORTFOLIO_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="Portofolio Masih Kosong"
          description="Unggah foto aktivitas pembelajaran, hasil karya, atau kegiatan ibadah siswa agar otomatis tampil pada Halaman 8 Raport Semester."
          action={canUpload ? <Button onClick={() => setModalOpen(true)}>Unggah Foto Pertama</Button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((p) => {
            const stu = data.students.find((s) => s.id === p.studentId);
            const ind = data.indicators.find((i) => i.id === p.indicatorId);
            return (
              <article key={p.id} className="bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
                <img
                  src={p.fileUrl}
                  alt={p.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-48 object-cover bg-[#F2EBDC]"
                />
                <div className="p-4 space-y-1.5">
                  <div className="text-[11px] text-[#267451] font-medium">
                    {p.category} · {formatDateId(p.date)}
                  </div>
                  <h3 className="text-sm font-semibold text-[#123D30]">{p.title}</h3>
                  <div className="text-xs text-[#5B6860]">{stu?.fullName}</div>
                  {p.description && (
                    <p className="text-xs text-[#6B766F] leading-relaxed line-clamp-3">
                      {p.description}
                    </p>
                  )}
                  {ind && (
                    <div className="text-[11px] font-mono text-[#7A8780] pt-1">
                      Indikator: {ind.code}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title="Unggah Dokumentasi Portofolio"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Peserta Didik" required>
              <select
                className={selectCls}
                value={form.studentId}
                onChange={(e) => setForm({ ...form, studentId: e.target.value })}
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
                required
                className={inputCls}
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Kategori" required>
            <select
              className={selectCls}
              value={form.category}
              onChange={(e) =>
                setForm({
                  ...form,
                  category: e.target.value as (typeof PORTFOLIO_CATEGORIES)[number],
                })
              }
            >
              {PORTFOLIO_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Judul Dokumentasi" required>
            <input
              required
              className={inputCls}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </Field>
          <Field label="Deskripsi Singkat">
            <textarea
              rows={2}
              className={inputCls}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <Field label="Kaitkan dengan Indikator (opsional)">
            <select
              className={selectCls}
              value={form.indicatorId}
              onChange={(e) => setForm({ ...form, indicatorId: e.target.value })}
            >
              <option value="">Tidak dikaitkan</option>
              {data.indicators.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.code} — {i.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="File Foto (PNG/JPG/WebP, maks 4MB)" required>
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-dashed border-[#C7C1B2] bg-[#FAF9F5] cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{form.fileName || 'Pilih file gambar'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const b64 = await fileToBase64(file);
                    setForm((p) => ({ ...p, photoDataUrl: b64, fileName: file.name }));
                  }
                }}
              />
            </label>
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Mengunggah...' : 'Simpan Portofolio'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ========================================================================
   2. DEVELOPMENT TIMELINE
   ======================================================================== */
export function TimelineView({ data, activeSemesterId }: GrowthProps) {
  const [studentId, setStudentId] = useState(data.students[0]?.id ?? '');
  const [domainFilter, setDomainFilter] = useState('ALL');

  const events = useMemo(() => {
    const list: { id: string; date: string; type: string; title: string; detail: string; badge?: string }[] = [];

    data.observations
      .filter(
        (o) =>
          o.studentId === studentId &&
          (!o.semesterId || o.semesterId === activeSemesterId)
      )
      .forEach((o) => {
        const ind = data.indicators.find((i) => i.id === o.indicatorId);
        if (domainFilter !== 'ALL' && ind?.domainId !== domainFilter) return;
        list.push({
          id: o.id,
          date: o.observedAt,
          type: 'Observasi Harian',
          title: `${ind?.code ?? ''} · ${o.activity}`,
          detail: o.observedBehavior,
          badge: o.assessmentValue,
        });
      });

    if (domainFilter === 'ALL') {
      data.portfolios
        .filter(
          (p) =>
            p.studentId === studentId &&
            (!p.semesterId || p.semesterId === activeSemesterId)
        )
        .forEach((p) => {
          list.push({
            id: p.id,
            date: p.date,
            type: 'Portofolio',
            title: p.title,
            detail: p.description || p.category,
          });
        });
      data.semesterReports
        .filter(
          (r) =>
            r.studentId === studentId &&
            r.semesterId === activeSemesterId &&
            r.narrative
        )
        .forEach((r) => {
          list.push({
            id: r.id,
            date: r.publishedAt || r.updatedAt,
            type: 'Raport Semester',
            title: `Status: ${WORKFLOW_LABELS[r.status]}`,
            detail: r.narrative.slice(0, 220) + (r.narrative.length > 220 ? '…' : ''),
          });
        });
    }

    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [data, studentId, domainFilter, activeSemesterId]);

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Child Development Timeline"
        subtitle="Jejak longitudinal perkembangan peserta didik dari observasi harian, portofolio, hingga raport semester."
      />
      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3">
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
        <select
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
          className={`${selectCls} w-full sm:w-auto`}
        >
          <option value="ALL">Semua Domain &amp; Arsip</option>
          {data.domains.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code}. {d.name}
            </option>
          ))}
        </select>
      </div>

      {events.length === 0 ? (
        <EmptyState
          title="Belum Ada Peristiwa Perkembangan"
          description="Mulai catat observasi harian atau unggah portofolio untuk membangun rekam jejak longitudinal peserta didik."
        />
      ) : (
        <div className="bg-white rounded-xl border border-[#DFD6C3] divide-y divide-[#F0ECE2]">
          {events.map((ev) => (
            <div key={ev.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs text-[#6B766F]">
                  <span className="font-medium text-[#267451]">{ev.type}</span>
                  <span className="mx-1.5">·</span>
                  <span className="tabular-nums">{formatDateId(ev.date)}</span>
                </div>
                <div className="text-sm font-semibold text-[#123D30]">{ev.title}</div>
                <p className="text-xs text-[#4B5850] leading-relaxed max-w-3xl">{ev.detail}</p>
              </div>
              {ev.badge && <ScaleValue value={ev.badge} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ========================================================================
   3. INDIVIDUAL DEVELOPMENT PLAN (IDP)
   ======================================================================== */
export function IdpView({ data, activeSemesterId, onRefresh }: GrowthProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [form, setForm] = useState({
    studentId: data.students[0]?.id ?? '',
    strengths: '',
    priorityIndicatorIds: [] as string[],
    stimulationGoal: '',
    recommendedActivities: '',
    periodStart: new Date().toISOString().slice(0, 10),
    periodEnd: new Date().toISOString().slice(0, 10),
    evaluationResult: '',
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/development-plans', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          semesterId: activeSemesterId,
          responsibleTeacherId: '',
          status: 'AKTIF',
        }),
      });
      setModalOpen(false);
      setBanner({ type: 'success', msg: 'Rencana stimulasi individual berhasil disimpan.' });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan.' });
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Individual Development Plan"
        subtitle="Rencana stimulasi terarah untuk kekuatan, potensi, dan indikator prioritas setiap peserta didik."
        actions={
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" />
            <span>Buat Rencana Stimulasi</span>
          </Button>
        }
      />
      {banner && <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />}

      {data.developmentPlans.length === 0 ? (
        <EmptyState
          title="Belum Ada Rencana Stimulasi"
          description="Susun rencana pendampingan individual yang terhubung langsung ke indikator perkembangan prioritas anak."
          action={<Button onClick={() => setModalOpen(true)}>Buat Rencana Pertama</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.developmentPlans.map((p) => {
            const stu = data.students.find((s) => s.id === p.studentId);
            return (
              <div key={p.id} className="bg-white rounded-xl border border-[#DFD6C3] p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-[#123D30]">
                    {stu?.fullName ?? p.studentId}
                  </h3>
                  <span className="text-[11px] font-mono text-[#267451]">{p.status}</span>
                </div>
                <div className="text-xs text-[#6B766F]">
                  Periode: {formatDateId(p.periodStart)} – {formatDateId(p.periodEnd)}
                </div>
                <p className="text-xs text-[#1E2B25] pt-1">
                  <strong>Tujuan:</strong> {p.stimulationGoal}
                </p>
                {p.recommendedActivities && (
                  <p className="text-xs text-[#4B5850]">
                    <strong>Aktivitas:</strong> {p.recommendedActivities}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} title="Rencana Stimulasi Individual" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Peserta Didik" required>
            <select
              className={selectCls}
              value={form.studentId}
              onChange={(e) => setForm({ ...form, studentId: e.target.value })}
            >
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Kekuatan & Potensi">
            <textarea
              rows={2}
              className={inputCls}
              value={form.strengths}
              onChange={(e) => setForm({ ...form, strengths: e.target.value })}
            />
          </Field>
          <Field label="Tujuan Stimulasi" required>
            <textarea
              rows={2}
              required
              className={inputCls}
              value={form.stimulationGoal}
              onChange={(e) => setForm({ ...form, stimulationGoal: e.target.value })}
            />
          </Field>
          <Field label="Aktivitas yang Direkomendasikan">
            <textarea
              rows={3}
              className={inputCls}
              value={form.recommendedActivities}
              onChange={(e) => setForm({ ...form, recommendedActivities: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Mulai">
              <input
                type="date"
                className={inputCls}
                value={form.periodStart}
                onChange={(e) => setForm({ ...form, periodStart: e.target.value })}
              />
            </Field>
            <Field label="Selesai">
              <input
                type="date"
                className={inputCls}
                value={form.periodEnd}
                onChange={(e) => setForm({ ...form, periodEnd: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Rencana</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ========================================================================
   4. PARENT PORTAL (STRICT CHILD ISOLATION + COMMUNICATION)
   ======================================================================== */
export function ParentPortalView({
  data,
  activeSemesterId,
  onRefresh,
  onOpenReport,
}: GrowthProps) {
  const [studentId, setStudentId] = useState(data.students[0]?.id ?? '');
  const [message, setMessage] = useState('');
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [attStatus, setAttStatus] = useState<'HADIR' | 'IZIN' | 'SAKIT'>('HADIR');
  const [attNote, setAttNote] = useState('');
  const [attSaving, setAttSaving] = useState(false);

  const today = getLocalToday();
  const student = data.students.find((s) => s.id === studentId);
  const report = data.semesterReports.find(
    (r) => r.studentId === studentId && r.semesterId === activeSemesterId
  );
  const feedbacks = data.parentFeedback.filter((f) => f.studentId === studentId);
  const isStaff = data.activeRole !== 'ORANG_TUA';
  const mergedAtt = useMemo(() => getMergedAttendanceRecords(data), [data]);
  const todayAtt = mergedAtt.find((r) => r.studentId === studentId && r.date === today);
  const attSummary = useMemo(
    () => getStudentAttendanceSummary(mergedAtt, studentId, activeSemesterId),
    [mergedAtt, studentId, activeSemesterId]
  );

  const handleParentConfirmAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    setAttSaving(true);
    setBanner(null);
    try {
      await apiRequest('/api/attendance/parent-confirm', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id,
          semesterId: activeSemesterId,
          date: today,
          status: attStatus,
          note: attNote.trim(),
        }),
      });
      setAttNote('');
      setBanner({
        type: 'success',
        msg: 'Konfirmasi kehadiran berhasil dikirim dan diteruskan ke guru kelas.',
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mengirim konfirmasi kehadiran.',
      });
    } finally {
      setAttSaving(false);
    }
  };

  const handleSendFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !message.trim()) return;
    try {
      await apiRequest('/api/parent-feedback', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id,
          semesterReportId: report?.id ?? null,
          message,
        }),
      });
      setMessage('');
      setBanner({ type: 'success', msg: 'Tanggapan berhasil dikirim ke guru.' });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal mengirim.' });
    }
  };

  const handleReply = async (fbId: string) => {
    const reply = (replyMap[fbId] ?? '').trim();
    if (!reply) return;
    try {
      await apiRequest(`/api/parent-feedback/${fbId}/reply`, {
        method: 'PUT',
        body: JSON.stringify({ reply }),
      });
      setReplyMap((p) => ({ ...p, [fbId]: '' }));
      setBanner({ type: 'success', msg: 'Balasan guru berhasil dikirim.' });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal membalas.' });
    }
  };

  if (!student) {
    return (
      <EmptyState
        title="Belum Ada Anak Tertaut"
        description="Akun orang tua ini belum ditautkan ke data peserta didik oleh administrator sekolah."
      />
    );
  }

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Parent Portal"
        subtitle="Akses khusus orang tua untuk memantau laporan, portofolio, rekomendasi guru, dan komunikasi dua arah."
        actions={
          onOpenReport && (
            <Button onClick={() => onOpenReport(student.id)}>
              Lihat / Cetak Raport
            </Button>
          )
        }
      />
      {banner && <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />}

      {isStaff && data.students.length > 1 && (
        <select
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          className={`${selectCls} w-full sm:w-auto sm:min-w-[240px]`}
        >
          {data.students.map((s) => (
            <option key={s.id} value={s.id}>
              Pratinjau Orang Tua: {s.fullName}
            </option>
          ))}
        </select>
      )}

      <div className="bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#123D30] flex items-center gap-2">
            <CalendarCheck2 className="w-4 h-4 text-[#1D5C40]" />
            <span>Kehadiran &amp; Konfirmasi Hari Ini ({formatDateId(today)})</span>
          </h3>
          {todayAtt ? (
            <span
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold w-fit border"
              style={{
                backgroundColor: ATTENDANCE_STATUS_META[todayAtt.status].bg,
                color: ATTENDANCE_STATUS_META[todayAtt.status].text,
                borderColor: `${ATTENDANCE_STATUS_META[todayAtt.status].border}44`,
              }}
            >
              {ATTENDANCE_STATUS_META[todayAtt.status].label}
              {todayAtt.confirmedAt ? ` · Guru ${formatShortTime(todayAtt.confirmedAt)}` : ''}
            </span>
          ) : (
            <span className="text-xs text-[#8C6226] font-medium">
              Menunggu pencatatan guru kelas
            </span>
          )}
        </div>

        <div className="grid grid-cols-4 gap-2 text-center text-xs">
          <div className="rounded-lg bg-[#E4F1EA] py-2 text-[#1D5C40]">
            <div className="text-[10px]">Hadir</div>
            <div className="font-mono font-bold">{attSummary.hadir}</div>
          </div>
          <div className="rounded-lg bg-[#F8EFE0] py-2 text-[#8C6226]">
            <div className="text-[10px]">Izin</div>
            <div className="font-mono font-bold">{attSummary.izin}</div>
          </div>
          <div className="rounded-lg bg-[#FEF3C7] py-2 text-[#B45309]">
            <div className="text-[10px]">Sakit</div>
            <div className="font-mono font-bold">{attSummary.sakit}</div>
          </div>
          <div className="rounded-lg bg-[#F8EAE4] py-2 text-[#8F3E28]">
            <div className="text-[10px]">Alpa</div>
            <div className="font-mono font-bold">{attSummary.alpa}</div>
          </div>
        </div>

        {todayAtt?.parentConfirmedAt && (
          <div className="text-xs text-[#1E467A] bg-[#EEF4FB] border border-[#C6DAF0] rounded-lg px-3.5 py-2 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Terkonfirmasi oleh <strong>{todayAtt.parentConfirmedByName || 'Orang Tua'}</strong>{' '}
              ({formatShortTime(todayAtt.parentConfirmedAt)})
              {todayAtt.parentNote ? ` — ${todayAtt.parentNote}` : ''}
            </span>
          </div>
        )}

        <form onSubmit={handleParentConfirmAttendance} className="pt-3 border-t border-[#F2EBDC] space-y-3">
          <div className="text-xs font-medium text-[#4B5850]">
            Kirim konfirmasi kehadiran atau informasi Izin / Sakit hari ini:
          </div>
          <div className="grid grid-cols-3 gap-2 sm:max-w-sm">
            {(['HADIR', 'IZIN', 'SAKIT'] as const).map((code) => {
              const meta = ATTENDANCE_STATUS_META[code];
              const active = attStatus === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setAttStatus(code)}
                  className={`rounded-lg py-2 text-xs font-semibold border transition-all cursor-pointer ${
                    active ? 'text-white' : 'bg-[#FAF8F3] text-[#4B5850] border-[#DFD6C3]'
                  }`}
                  style={
                    active
                      ? { backgroundColor: meta.solidBg, borderColor: meta.solidBg }
                      : undefined
                  }
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              className={`${inputCls} text-xs flex-1`}
              placeholder={
                attStatus === 'HADIR'
                  ? 'Catatan singkat (opsional, mis. diantar pukul 07:30)'
                  : `Tuliskan alasan ${attStatus.toLowerCase()} (mis. demam ringan / acara keluarga)...`
              }
              value={attNote}
              onChange={(e) => setAttNote(e.target.value)}
            />
            <Button type="submit" size="sm" disabled={attSaving}>
              <CheckCircle2 className="w-4 h-4" />
              <span>{attSaving ? 'Mengirim...' : 'Konfirmasi Kehadiran'}</span>
            </Button>
          </div>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#123D30]">
                {student.fullName}
              </h2>
              <p className="text-xs text-[#6B766F]">
                {data.classes.find((c) => c.id === student.classId)?.name} · Kepala Sekolah:{' '}
                <strong className="font-medium text-[#123D30]">
                  {data.school.principalName || DEFAULT_PRINCIPAL_NAME}
                </strong>
              </p>
            </div>
            <span className="text-xs font-medium text-[#267451]">
              {report ? WORKFLOW_LABELS[report.status] : 'Belum Diterbitkan'}
            </span>
          </div>

          <div className="pt-3 border-t border-[#F2EBDC]">
            <h3 className="text-xs font-semibold text-[#3B4942] mb-1.5">
              Rekomendasi Guru &amp; Ringkasan Raport
            </h3>
            <p className="text-sm text-[#1E2B25] leading-relaxed">
              {report?.narrative || 'Laporan perkembangan semester sedang disiapkan oleh guru kelas.'}
            </p>
            {report?.homeRecommendation && (
              <div className="mt-3 p-3.5 rounded-lg bg-[#F6F1E5] border border-[#F2EBDC] text-xs text-[#3B4942]">
                <strong>Stimulasi di Rumah:</strong> {report.homeRecommendation}
              </div>
            )}
          </div>

          {report && (
            <div className="flex items-center gap-2 text-xs text-[#123D30] pt-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {report.parentAcknowledgedAt
                  ? `Dikonfirmasi diterima pada ${formatDateId(report.parentAcknowledgedAt)}`
                  : 'Menunggu konfirmasi penerimaan dari orang tua.'}
              </span>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-xl border border-[#DFD6C3] p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#123D30] flex items-center gap-2">
            <MessageSquare className="w-4 h-4" />
            <span>Komunikasi Orang Tua &amp; Guru</span>
          </h3>

          <form onSubmit={handleSendFeedback} className="space-y-2.5">
            <textarea
              rows={2}
              className={inputCls}
              placeholder="Tuliskan tanggapan atau pertanyaan untuk guru..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <Button type="submit" size="sm">
              Kirim Tanggapan
            </Button>
          </form>

          <div className="divide-y divide-[#F0ECE2] pt-2">
            {feedbacks.length === 0 ? (
              <p className="text-xs text-[#8E9A93] py-3">Belum ada pesan komunikasi.</p>
            ) : (
              feedbacks.map((fb) => (
                <div key={fb.id} className="py-3 space-y-2 text-xs">
                  <div>
                    <div className="font-semibold text-[#1E2B25]">
                      {fb.parentName} <span className="font-normal text-[#7A8780]">· {formatDateId(fb.createdAt)}</span>
                    </div>
                    <p className="text-[#4B5850] mt-0.5">{fb.message}</p>
                  </div>
                  {fb.teacherReply ? (
                    <div className="pl-3 bg-[#F6F1E5] rounded-lg p-2.5 text-[#123D30]">
                      <strong>{fb.repliedByName}:</strong> {fb.teacherReply}
                    </div>
                  ) : (
                    isStaff && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          className={`${inputCls} py-1.5 text-xs`}
                          placeholder="Tulis balasan guru..."
                          value={replyMap[fb.id] ?? ''}
                          onChange={(e) =>
                            setReplyMap((p) => ({ ...p, [fb.id]: e.target.value }))
                          }
                        />
                        <Button size="sm" variant="secondary" onClick={() => handleReply(fb.id)}>
                          Balas
                        </Button>
                      </div>
                    )
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
