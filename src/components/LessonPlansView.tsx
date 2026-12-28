import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiRequest, type WorkspaceData } from '../lib/api';
import { CAMPUS_OPTIONS, formatDateId, getCampusShortLabel } from '../lib/constants';
import { getLocalToday } from '../lib/attendance';
import type {
  LessonPlan,
  LessonPlanCampus,
  LessonPlanStatus,
  LessonPlanType,
} from '../types';
import {
  Banner,
  Button,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  inputCls,
  selectCls,
} from './ui';

interface LessonPlansViewProps {
  data: WorkspaceData;
  activeSemesterId: string;
  onRefresh: () => Promise<void>;
}

const STATUS_META: Record<
  LessonPlanStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  DRAFT: { label: 'Draft', bg: '#F6F1E5', text: '#5B6860', border: '#DFD6C3' },
  SIAP: { label: 'Siap Dipakai', bg: '#E7F8FC', text: '#0A6275', border: '#12C4E0' },
  SELESAI: { label: 'Terlaksana', bg: '#EFF9EB', text: '#2B6E14', border: '#55B82E' },
};

const EMPTY_FORM = {
  id: '',
  planType: 'RPPH' as LessonPlanType,
  title: '',
  theme: '',
  subTheme: '',
  weekNumber: '' as string,
  planDate: getLocalToday(),
  campus: 'SEMUA' as LessonPlanCampus,
  classId: '',
  ageGroup: '',
  adabFocus: '',
  hafalanFocus: '',
  objectives: '',
  materials: '',
  openingActivity: '',
  coreActivity: '',
  closingActivity: '',
  assessmentPlan: '',
  status: 'DRAFT' as LessonPlanStatus,
};

export function LessonPlansView({
  data,
  activeSemesterId,
  onRefresh,
}: LessonPlansViewProps) {
  const [typeFilter, setTypeFilter] = useState<'ALL' | LessonPlanType>('ALL');
  const [campusFilter, setCampusFilter] = useState<'ALL' | LessonPlanCampus>('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);

  const canDelete =
    data.activeRole === 'SUPER_ADMIN' ||
    data.activeRole === 'KEPALA_SEKOLAH' ||
    data.activeRole === 'GURU_KELAS';

  const plans = data.lessonPlans ?? [];
  const classMap = useMemo(
    () => new Map(data.classes.map((c) => [c.id, c])),
    [data.classes]
  );

  const filtered = useMemo(() => {
    return plans
      .filter((p) => p.semesterId === activeSemesterId || !activeSemesterId)
      .filter((p) => (typeFilter === 'ALL' ? true : p.planType === typeFilter))
      .filter((p) => {
        if (campusFilter === 'ALL') return true;
        return p.campus === campusFilter || p.campus === 'SEMUA';
      })
      .filter((p) => {
        if (classFilter === 'ALL') return true;
        return p.classId === classFilter || !p.classId;
      })
      .sort((a, b) => {
        const da = a.planDate || a.createdAt;
        const db = b.planDate || b.createdAt;
        return db.localeCompare(da);
      });
  }, [plans, activeSemesterId, typeFilter, campusFilter, classFilter]);

  const openCreate = (planType: LessonPlanType) => {
    setForm({
      ...EMPTY_FORM,
      planType,
      planDate: planType === 'RPPH' ? getLocalToday() : '',
    });
    setModalOpen(true);
  };

  const openEdit = (item: LessonPlan) => {
    setForm({
      id: item.id,
      planType: item.planType,
      title: item.title,
      theme: item.theme,
      subTheme: item.subTheme,
      weekNumber: item.weekNumber ? String(item.weekNumber) : '',
      planDate: item.planDate || '',
      campus: item.campus,
      classId: item.classId || '',
      ageGroup: item.ageGroup,
      adabFocus: item.adabFocus,
      hafalanFocus: item.hafalanFocus,
      objectives: item.objectives,
      materials: item.materials,
      openingActivity: item.openingActivity,
      coreActivity: item.coreActivity,
      closingActivity: item.closingActivity,
      assessmentPlan: item.assessmentPlan,
      status: item.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const parsedWeek = form.weekNumber.trim() ? Number(form.weekNumber) : null;
      await apiRequest('/api/lesson-plans', {
        method: 'POST',
        body: JSON.stringify({
          id: form.id || undefined,
          semesterId: activeSemesterId,
          classId: form.classId || null,
          campus: form.campus,
          planType: form.planType,
          title: form.title.trim(),
          theme: form.theme.trim(),
          subTheme: form.subTheme.trim(),
          weekNumber:
            parsedWeek && Number.isInteger(parsedWeek) && parsedWeek >= 1 && parsedWeek <= 52
              ? parsedWeek
              : null,
          planDate: form.planDate || null,
          ageGroup: form.ageGroup.trim(),
          adabFocus: form.adabFocus.trim(),
          hafalanFocus: form.hafalanFocus.trim(),
          objectives: form.objectives.trim(),
          materials: form.materials.trim(),
          openingActivity: form.openingActivity.trim(),
          coreActivity: form.coreActivity.trim(),
          closingActivity: form.closingActivity.trim(),
          assessmentPlan: form.assessmentPlan.trim(),
          status: form.status,
        }),
      });
      setModalOpen(false);
      setBanner({
        type: 'success',
        msg:
          form.planType === 'TEMA'
            ? 'Rencana tema berhasil disimpan.'
            : 'RPPH berhasil disimpan.',
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menyimpan rencana pembelajaran.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setBanner(null);
    try {
      await apiRequest(`/api/lesson-plans/${id}`, { method: 'DELETE' });
      setBanner({ type: 'success', msg: 'Rencana pembelajaran dihapus.' });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menghapus rencana pembelajaran.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5 fade-in">
      <PageHeader
        title="Perencanaan Tema & RPPH"
        subtitle="Susun peta tema mingguan/bulanan serta Rencana Pelaksanaan Pembelajaran Harian (RPPH) termasuk fokus adab dan hafalan."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => openCreate('TEMA')}>
              <Plus className="w-4 h-4" />
              <span>Tambah Tema</span>
            </Button>
            <Button size="sm" onClick={() => openCreate('RPPH')}>
              <Plus className="w-4 h-4" />
              <span>Buat RPPH</span>
            </Button>
          </div>
        }
      />

      {data.lessonPlansReady === false && (
        <div className="rounded-xl border border-[#E5C158] bg-[#FFFBEB] px-4 py-3 text-xs sm:text-sm text-[#7A5400] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <div>
            <strong>Migrasi 006 belum dijalankan.</strong> Jalankan{' '}
            <code className="font-mono bg-[#FEF3C7] px-1.5 py-0.5 rounded">
              supabase/migrations/006_navigation_campus_rpph_admin_spmb.sql
            </code>{' '}
            di SQL Editor Supabase agar penyimpanan Tema &amp; RPPH aktif.
          </div>
        </div>
      )}

      {banner && (
        <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
      )}

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ALL', 'Semua'],
              ['TEMA', 'Tema'],
              ['RPPH', 'RPPH Harian'],
            ] as const
          ).map(([code, label]) => (
            <button
              key={code}
              type="button"
              onClick={() => setTypeFilter(code)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                typeFilter === code
                  ? 'bg-[#123D30] text-white border-[#123D30]'
                  : 'bg-white text-[#4B5850] border-[#DFD6C3]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={campusFilter}
          onChange={(e) => setCampusFilter(e.target.value as 'ALL' | LessonPlanCampus)}
          className={`${selectCls} w-full sm:w-auto sm:min-w-[180px]`}
        >
          <option value="ALL">Semua Kampus</option>
          {CAMPUS_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.shortLabel}
            </option>
          ))}
        </select>

        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className={`${selectCls} w-full sm:w-auto sm:min-w-[180px]`}
        >
          <option value="ALL">Semua Kelas</option>
          {data.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({getCampusShortLabel(c.campus)})
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Belum Ada Perencanaan Tema atau RPPH"
          description="Mulai dengan menambahkan tema semester/mingguan atau RPPH harian agar kegiatan mengajar lebih terarah."
          action={
            <div className="flex flex-wrap gap-2 justify-center">
              <Button variant="secondary" onClick={() => openCreate('TEMA')}>
                Tambah Tema
              </Button>
              <Button onClick={() => openCreate('RPPH')}>Buat RPPH Pertama</Button>
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const st = STATUS_META[item.status];
            const cls = item.classId ? classMap.get(item.classId) : null;
            return (
              <article
                key={item.id}
                className="bg-white rounded-xl border border-[#DFD6C3] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${
                            item.planType === 'TEMA'
                              ? 'bg-[#F8EFE0] text-[#8C6226]'
                              : 'bg-[#E4F1EA] text-[#1D5C40]'
                          }`}
                        >
                          {item.planType === 'TEMA' ? (
                            <BookOpen className="w-3 h-3" />
                          ) : (
                            <Calendar className="w-3 h-3" />
                          )}
                          <span>{item.planType}</span>
                        </span>
                        <span className="text-[#6B766F]">
                          {item.campus === 'SEMUA'
                            ? 'Semua Kampus'
                            : getCampusShortLabel(item.campus)}
                          {cls ? ` · ${cls.name}` : ' · Semua Kelas'}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-[#123D30] mt-1.5">
                        {item.title}
                      </h3>
                      <div className="text-xs text-[#4B5850] mt-0.5">
                        Tema: <strong>{item.theme}</strong>
                        {item.subTheme ? ` · Subtema: ${item.subTheme}` : ''}
                      </div>
                      <div className="text-[11px] text-[#7A8780] mt-0.5">
                        {item.weekNumber ? `Minggu ke-${item.weekNumber}` : ''}
                        {item.weekNumber && item.planDate ? ' · ' : ''}
                        {item.planDate ? formatDateId(item.planDate) : ''}
                        {item.ageGroup ? ` · ${item.ageGroup}` : ''}
                      </div>
                    </div>

                    <span
                      className="inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-semibold border shrink-0"
                      style={{
                        backgroundColor: st.bg,
                        color: st.text,
                        borderColor: st.border,
                      }}
                    >
                      {st.label}
                    </span>
                  </div>

                  {(item.adabFocus || item.hafalanFocus) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {item.adabFocus && (
                        <div className="rounded-lg bg-[#FAF8F3] border border-[#ECE6D8] px-3 py-2">
                          <div className="text-[10px] font-semibold text-[#7A8780]">Fokus Adab</div>
                          <div className="text-[#1E2B25] mt-0.5">{item.adabFocus}</div>
                        </div>
                      )}
                      {item.hafalanFocus && (
                        <div className="rounded-lg bg-[#FAF8F3] border border-[#ECE6D8] px-3 py-2">
                          <div className="text-[10px] font-semibold text-[#7A8780]">
                            Fokus Hafalan
                          </div>
                          <div className="text-[#1E2B25] mt-0.5">{item.hafalanFocus}</div>
                        </div>
                      )}
                    </div>
                  )}

                  {item.objectives && (
                    <div className="text-xs text-[#3B4942]">
                      <span className="font-semibold text-[#123D30]">Tujuan:</span>{' '}
                      <span className="line-clamp-2">{item.objectives}</span>
                    </div>
                  )}

                  {item.planType === 'RPPH' &&
                    (item.openingActivity || item.coreActivity || item.closingActivity) && (
                      <div className="space-y-1.5 text-xs text-[#4B5850] bg-[#FCFBF7] border border-[#ECE6D8] rounded-lg p-3">
                        {item.openingActivity && (
                          <div>
                            <strong className="text-[#123D30]">Pembukaan:</strong>{' '}
                            {item.openingActivity}
                          </div>
                        )}
                        {item.coreActivity && (
                          <div>
                            <strong className="text-[#123D30]">Kegiatan Inti:</strong>{' '}
                            {item.coreActivity}
                          </div>
                        )}
                        {item.closingActivity && (
                          <div>
                            <strong className="text-[#123D30]">Penutup:</strong>{' '}
                            {item.closingActivity}
                          </div>
                        )}
                      </div>
                    )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#F2EBDC] text-[11px] text-[#7A8780]">
                  <span>Disusun oleh {item.createdByName || 'Guru'}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DFD6C3] text-[#123D30] hover:bg-[#FAF8F3] cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Ubah</span>
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E4C2B3] text-[#8F3E28] hover:bg-[#F8EAE4] cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={
          form.id
            ? `Ubah ${form.planType === 'TEMA' ? 'Perencanaan Tema' : 'RPPH'}`
            : form.planType === 'TEMA'
              ? 'Tambah Perencanaan Tema'
              : 'Buat RPPH Baru'
        }
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Jenis" required>
              <select
                className={selectCls}
                value={form.planType}
                onChange={(e) =>
                  setForm((p) => ({ ...p, planType: e.target.value as LessonPlanType }))
                }
              >
                <option value="TEMA">Perencanaan Tema</option>
                <option value="RPPH">RPPH Harian</option>
              </select>
            </Field>
            <Field label="Status" required>
              <select
                className={selectCls}
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({ ...p, status: e.target.value as LessonPlanStatus }))
                }
              >
                <option value="DRAFT">Draft</option>
                <option value="SIAP">Siap Dipakai</option>
                <option value="SELESAI">Terlaksana</option>
              </select>
            </Field>
            <Field label="Kampus">
              <select
                className={selectCls}
                value={form.campus}
                onChange={(e) =>
                  setForm((p) => ({ ...p, campus: e.target.value as LessonPlanCampus }))
                }
              >
                <option value="SEMUA">Semua Kampus</option>
                {CAMPUS_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.shortLabel}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Judul Rencana" required>
            <input
              required
              className={inputCls}
              placeholder={
                form.planType === 'TEMA'
                  ? 'Contoh: Peta Tema Pekan 1 — Mengenal Ciptaan Allah'
                  : 'Contoh: RPPH Senin — Mengenal Hewan Ternak & Adab Menyayangi Makhluk'
              }
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Tema" required>
              <input
                required
                className={inputCls}
                placeholder="Contoh: Alam Semesta Ciptaan Allah"
                value={form.theme}
                onChange={(e) => setForm((p) => ({ ...p, theme: e.target.value }))}
              />
            </Field>
            <Field label="Subtema">
              <input
                className={inputCls}
                placeholder="Contoh: Langit, Matahari & Hujan"
                value={form.subTheme}
                onChange={(e) => setForm((p) => ({ ...p, subTheme: e.target.value }))}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field label="Kelas (opsional)">
              <select
                className={selectCls}
                value={form.classId}
                onChange={(e) => setForm((p) => ({ ...p, classId: e.target.value }))}
              >
                <option value="">Semua Kelas</option>
                {data.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Minggu ke-">
              <input
                type="number"
                min={1}
                max={52}
                className={inputCls}
                placeholder="Mis. 1"
                value={form.weekNumber}
                onChange={(e) => setForm((p) => ({ ...p, weekNumber: e.target.value }))}
              />
            </Field>
            <Field label="Tanggal RPPH">
              <input
                type="date"
                className={inputCls}
                value={form.planDate}
                onChange={(e) => setForm((p) => ({ ...p, planDate: e.target.value }))}
              />
            </Field>
            <Field label="Kelompok Usia">
              <input
                className={inputCls}
                placeholder="Mis. 4–5 tahun"
                value={form.ageGroup}
                onChange={(e) => setForm((p) => ({ ...p, ageGroup: e.target.value }))}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Fokus Adab & Pembiasaan">
              <input
                className={inputCls}
                placeholder="Mis. Mengucap salam, berbagi mainan"
                value={form.adabFocus}
                onChange={(e) => setForm((p) => ({ ...p, adabFocus: e.target.value }))}
              />
            </Field>
            <Field label="Fokus Hafalan / Doa / Iqra">
              <input
                className={inputCls}
                placeholder="Mis. Surah Al-Ikhlas & Doa Sebelum Makan"
                value={form.hafalanFocus}
                onChange={(e) => setForm((p) => ({ ...p, hafalanFocus: e.target.value }))}
              />
            </Field>
          </div>

          <Field label="Tujuan Pembelajaran">
            <textarea
              rows={2}
              className={inputCls}
              placeholder="Tuliskan tujuan pembelajaran singkat dan terukur..."
              value={form.objectives}
              onChange={(e) => setForm((p) => ({ ...p, objectives: e.target.value }))}
            />
          </Field>

          <Field label="Alat & Bahan">
            <textarea
              rows={2}
              className={inputCls}
              placeholder="Kartu gambar, balok kayu, lembar kolase, buku Iqra..."
              value={form.materials}
              onChange={(e) => setForm((p) => ({ ...p, materials: e.target.value }))}
            />
          </Field>

          {form.planType === 'RPPH' && (
            <div className="space-y-3 pt-2 border-t border-[#F2EBDC]">
              <Field label="Kegiatan Pembukaan">
                <textarea
                  rows={2}
                  className={inputCls}
                  placeholder="Salam, doa pagi, muraja'ah singkat, apersepsi tema..."
                  value={form.openingActivity}
                  onChange={(e) => setForm((p) => ({ ...p, openingActivity: e.target.value }))}
                />
              </Field>
              <Field label="Kegiatan Inti">
                <textarea
                  rows={3}
                  className={inputCls}
                  placeholder="Eksplorasi, bermain sentra/proyek, tanya jawab, praktik kemandirian..."
                  value={form.coreActivity}
                  onChange={(e) => setForm((p) => ({ ...p, coreActivity: e.target.value }))}
                />
              </Field>
              <Field label="Kegiatan Penutup & Recalling">
                <textarea
                  rows={2}
                  className={inputCls}
                  placeholder="Recalling kegiatan hari ini, pesan adab di rumah, doa pulang..."
                  value={form.closingActivity}
                  onChange={(e) => setForm((p) => ({ ...p, closingActivity: e.target.value }))}
                />
              </Field>
              <Field label="Rencana Observasi / Penilaian">
                <textarea
                  rows={2}
                  className={inputCls}
                  placeholder="Catatan anekdot, ceklis indikator, atau hasil karya yang diamati..."
                  value={form.assessmentPlan}
                  onChange={(e) => setForm((p) => ({ ...p, assessmentPlan: e.target.value }))}
                />
              </Field>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Rencana'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
