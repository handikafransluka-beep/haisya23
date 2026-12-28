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
import { ParentHomeView } from './ParentHomeView';
import { TeacherParentHubView } from './TeacherParentHubView';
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
  initialStudentId,
  onRefresh,
  onOpenReport,
}: GrowthProps) {
  if (data.activeRole === 'ORANG_TUA') {
    return (
      <ParentHomeView
        data={data}
        activeSemesterId={activeSemesterId}
        initialStudentId={initialStudentId}
        onRefresh={onRefresh}
        onOpenReport={(id) => onOpenReport?.(id)}
      />
    );
  }

  return (
    <TeacherParentHubView
      data={data}
      activeSemesterId={activeSemesterId}
      initialStudentId={initialStudentId}
      onRefresh={onRefresh}
      onOpenReport={onOpenReport}
    />
  );
}
