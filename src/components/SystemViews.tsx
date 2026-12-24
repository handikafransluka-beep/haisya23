import React, { useMemo, useState } from 'react';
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
  Upload,
  FileDown,
  Database,
  Plus,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
} from 'lucide-react';
import {
  apiRequest,
  downloadAuthenticatedFile,
  fileToBase64,
  type WorkspaceData,
} from '../lib/api';
import { DEFAULT_PRINCIPAL_NAME, ROLE_LABELS, formatDateId } from '../lib/constants';
import type { UserRole } from '../types';
import {
  Banner,
  Button,
  Field,
  MetricBlock,
  Modal,
  PageHeader,
  SafeLogo,
  inputCls,
  selectCls,
} from './ui';

interface SystemProps {
  data: WorkspaceData;
  activeSemesterId: string;
  onRefresh: () => Promise<void>;
}

/* ========================================================================
   1. SCHOOL ANALYTICS DASHBOARD (KEPALA SEKOLAH & ADMIN)
   ======================================================================== */
export function AnalyticsView({ data, activeSemesterId }: SystemProps) {
  const [classFilter, setClassFilter] = useState('ALL');

  const filteredStudents = useMemo(
    () =>
      classFilter === 'ALL'
        ? data.students
        : data.students.filter((s) => s.classId === classFilter),
    [data.students, classFilter]
  );

  const studentIdSet = useMemo(
    () => new Set(filteredStudents.map((s) => s.id)),
    [filteredStudents]
  );

  const metrics = useMemo(() => {
    const reports = data.semesterReports.filter(
      (r) => r.semesterId === activeSemesterId && studentIdSet.has(r.studentId)
    );
    const narrated = reports.filter((r) => r.narrative.trim().length > 0).length;
    const published = reports.filter((r) => r.status === 'PUBLISHED').length;
    const pending = reports.filter(
      (r) => r.status === 'REVIEW_GURU' || r.status === 'REVIEW_KEPSEK'
    ).length;

    const perClass = data.classes.map((c) => {
      const stuIds = new Set(data.students.filter((s) => s.classId === c.id).map((s) => s.id));
      const base = data.baselineAssessments.filter(
        (b) => b.semesterId === activeSemesterId && stuIds.has(b.studentId) && b.scaleType === 'UMUM'
      );
      return {
        name: c.name,
        BSB: base.filter((b) => b.normalizedValue === 'BSB').length,
        BSH: base.filter((b) => b.normalizedValue === 'BSH').length,
        MB: base.filter((b) => b.normalizedValue === 'MB').length,
        BB: base.filter((b) => b.normalizedValue === 'BB').length,
      };
    });

    return {
      narrated,
      published,
      pending,
      completionPct: filteredStudents.length
        ? Math.round((narrated / filteredStudents.length) * 100)
        : 0,
      perClass,
    };
  }, [data, activeSemesterId, studentIdSet, filteredStudents.length]);

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="School Analytics Dashboard"
        subtitle="Pemantauan capaian lembaga, kelengkapan narasi raport, dan progres perkembangan per kelas."
        actions={
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className={`${selectCls} w-full sm:w-auto`}
          >
            <option value="ALL">Semua Kelas</option>
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock label="Total Siswa" value={filteredStudents.length} />
        <MetricBlock label="Kelengkapan Narasi" value={`${metrics.completionPct}%`} meta={`${metrics.narrated} dari ${filteredStudents.length} siswa`} />
        <MetricBlock label="Menunggu Review" value={metrics.pending} />
        <MetricBlock label="Raport Diterbitkan" value={metrics.published} />
      </div>

      <div className="bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-6">
        <h2 className="text-sm sm:text-base font-semibold text-[#123D30] mb-4">
          Perbandingan Capaian Skala Umum Antar Kelas
        </h2>
        <div className="h-[240px] sm:h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={metrics.perClass}>
              <CartesianGrid strokeDasharray="3 3" stroke="#F2EBDC" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#5B6860' }} />
              <YAxis tick={{ fontSize: 11, fill: '#7A8780' }} />
              <Tooltip />
              <Bar dataKey="BSB" fill="#123D30" name="BSB" />
              <Bar dataKey="BSH" fill="#267451" name="BSH" />
              <Bar dataKey="MB" fill="#C5A568" name="MB" />
              <Bar dataKey="BB" fill="#A9684A" name="BB" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

/* ========================================================================
   2. EXCEL IMPORT & EXPORT (SHEET ALL & AUTO + VALIDATION)
   ======================================================================== */
interface ValidationResult {
  sheetNames: string[];
  selectedSheet: string;
  totalRows: number;
  errors: string[];
  warnings: string[];
  previewRows: {
    name: string;
    status: 'BARU' | 'PERBARUI';
    validCount: number;
    warningCount: number;
  }[];
}

export function ExcelView({ data, activeSemesterId, onRefresh }: SystemProps) {
  const [base64File, setBase64File] = useState('');
  const [fileName, setFileName] = useState('');
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleFilePick = async (file: File) => {
    setBanner(null);
    setValidation(null);
    setFileName(file.name);
    const b64 = await fileToBase64(file);
    setBase64File(b64);
    setLoading(true);
    try {
      const res = await apiRequest<ValidationResult>('/api/excel/validate', {
        method: 'POST',
        body: JSON.stringify({ base64File: b64 }),
      });
      setValidation(res);
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Validasi gagal.' });
    } finally {
      setLoading(false);
    }
  };

  const handleCommitImport = async () => {
    if (!base64File) return;
    setLoading(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        createdStudents: number;
        updatedCells: number;
        sheetName: string;
      }>('/api/excel/import', {
        method: 'POST',
        body: JSON.stringify({
          base64File,
          semesterId: activeSemesterId,
          defaultClassId: data.classes[0]?.id,
        }),
      });
      setBanner({
        type: 'success',
        msg: `Impor berhasil dari sheet "${res.sheetName}": ${res.createdStudents} siswa baru ditambahkan, ${res.updatedCells} sel nilai diperbarui.`,
      });
      setValidation(null);
      setBase64File('');
      setFileName('');
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Impor gagal.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Import & Export Excel (ALL / AUTO)"
        subtitle="Sinkronisasi workbook Master WebApp Raport.xlsx atau CSV dengan tahap validasi skala sebelum data disimpan."
        actions={
          <Button
            onClick={() =>
              downloadAuthenticatedFile(
                `/api/excel/export?semesterId=${encodeURIComponent(activeSemesterId)}`,
                'Master_WebApp_Raport_Haisya.xlsx'
              )
            }
          >
            <FileDown className="w-4 h-4" />
            <span>Download Workbook .xlsx</span>
          </Button>
        }
      />
      {banner && <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />}

      <div className="bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#123D30]">
          Unggah File Excel (.xlsx / .csv) untuk Validasi
        </h2>
        <label className="flex flex-col items-center justify-center gap-2 py-8 sm:py-10 px-4 sm:px-6 border-2 border-dashed border-[#D4CBB7] rounded-xl bg-[#FAF9F5] hover:border-[#123D30] cursor-pointer transition-colors text-center">
          <Upload className="w-6 h-6 text-[#123D30]" />
          <span className="text-sm font-medium text-[#1E2B25]">
            {fileName || 'Pilih file Master WebApp Raport.xlsx atau CSV'}
          </span>
          <span className="text-xs text-[#6B766F]">
            Sistem otomatis memindai sheet ALL dan memisahkan validasi skala Umum vs BTQ.
          </span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFilePick(f);
            }}
          />
        </label>

        {loading && <p className="text-xs text-[#5B6860]">Memproses file...</p>}

        {validation && (
          <div className="space-y-4 pt-3 border-t border-[#F2EBDC]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#3B4942]">
                Sheet terbaca: <strong>{validation.selectedSheet}</strong> · Total baris:{' '}
                <strong className="font-mono">{validation.totalRows}</strong> · Peringatan:{' '}
                <strong className="font-mono text-[#B45309]">{validation.warnings.length}</strong>
              </div>
              <Button disabled={loading} onClick={handleCommitImport}>
                <CheckCircle2 className="w-4 h-4" />
                <span>Konfirmasi &amp; Impor Data</span>
              </Button>
            </div>

            {validation.warnings.length > 0 && (
              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-4 text-xs text-[#92400E] space-y-1 max-h-40 overflow-y-auto">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Catatan Validasi Data</span>
                </div>
                {validation.warnings.map((w, idx) => (
                  <div key={idx}>· {w}</div>
                ))}
              </div>
            )}

            <div className="overflow-x-auto max-h-64 border border-[#F2EBDC] rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F6F1E5] text-left border-b border-[#F2EBDC]">
                    <th className="px-3 py-2">Nama Peserta Didik</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Sel Valid</th>
                    <th className="px-3 py-2">Peringatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0ECE2]">
                  {validation.previewRows.map((row, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-1.5 font-medium">{row.name}</td>
                      <td className="px-3 py-1.5">{row.status}</td>
                      <td className="px-3 py-1.5 font-mono">{row.validCount}</td>
                      <td className="px-3 py-1.5 font-mono text-[#B45309]">{row.warningCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ========================================================================
   3. USER MANAGEMENT (RBAC)
   ======================================================================== */
export function UsersView({ data, onRefresh }: SystemProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<{ id: string; email: string; fullName: string } | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'GURU_KELAS' as UserRole,
    teacherId: '',
    studentIds: [] as string[],
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password.length < 10) {
      setBanner({ type: 'error', msg: 'Kata sandi awal minimal 10 karakter.' });
      return;
    }
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          teacherId: form.teacherId || null,
        }),
      });
      setModalOpen(false);
      setBanner({ type: 'success', msg: `Akun ${form.fullName} berhasil dibuat.` });
      setForm({
        fullName: '',
        email: '',
        password: '',
        role: 'GURU_KELAS',
        teacherId: '',
        studentIds: [],
      });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal membuat akun.' });
    }
  };

  const handleToggle = async (id: string) => {
    try {
      await apiRequest(`/api/users/${id}/toggle`, { method: 'PUT' });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal mengubah status.' });
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetPassword.length < 10) {
      setBanner({ type: 'error', msg: 'Kata sandi baru minimal 10 karakter.' });
      return;
    }
    try {
      await apiRequest(`/api/users/${resetTarget.id}/reset-password`, {
        method: 'PUT',
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      setBanner({
        type: 'success',
        msg: `Kata sandi untuk ${resetTarget.email} berhasil direset.`,
      });
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mereset kata sandi.',
      });
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="User Management & Hak Akses"
        subtitle="Kelola akun Kepala Sekolah, Guru Kelas, Guru Pendamping, dan Orang Tua dengan isolasi data anak."
        actions={
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" />
            <span>Tambah Pengguna</span>
          </Button>
        }
      />
      {banner && <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />}

      <div className="bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-sm">
          <thead>
            <tr className="bg-[#F6F1E5] text-left text-[11px] font-medium text-[#6B766F] border-b border-[#F2EBDC]">
              <th className="px-5 py-3">Nama</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Peran</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0ECE2]">
            {data.users.map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-3 font-medium text-[#1E2B25]">{u.fullName}</td>
                <td className="px-4 py-3 text-xs text-[#5B6860]">{u.email}</td>
                <td className="px-4 py-3 text-xs font-medium text-[#123D30]">
                  {ROLE_LABELS[u.role]}
                </td>
                <td className="px-4 py-3 text-xs">
                  {u.isActive ? 'Aktif' : 'Nonaktif'}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setResetPassword('');
                        setResetTarget({ id: u.id, email: u.email, fullName: u.fullName });
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#5B6860] hover:text-[#123D30] hover:underline cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Reset Sandi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggle(u.id)}
                      className="text-xs font-medium text-[#123D30] hover:underline cursor-pointer"
                    >
                      {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      <Modal open={modalOpen} title="Buat Akun Pengguna Baru" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Nama Lengkap" required>
            <input
              required
              className={inputCls}
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Email" required>
              <input
                type="email"
                required
                className={inputCls}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Field>
            <Field label="Kata Sandi Awal" required hint="Minimal 10 karakter.">
              <input
                type="password"
                minLength={10}
                required
                className={inputCls}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Peran Akses" required>
            <select
              className={selectCls}
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
            >
              <option value="KEPALA_SEKOLAH">Kepala Sekolah</option>
              <option value="GURU_KELAS">Guru Kelas</option>
              <option value="GURU_PENDAMPING">Guru Pendamping</option>
              <option value="ORANG_TUA">Orang Tua (Akses Anak Sendiri)</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>
          </Field>
          {form.role === 'ORANG_TUA' && (
            <Field label="Pilih Anak yang Ditautkan (isolasi data ketat)">
              <select
                className={selectCls}
                value={form.studentIds[0] ?? ''}
                onChange={(e) =>
                  setForm({ ...form, studentIds: e.target.value ? [e.target.value] : [] })
                }
              >
                <option value="">Pilih peserta didik...</option>
                {data.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Buat Akun</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        title="Reset Kata Sandi Pengguna"
        subtitle={resetTarget ? `${resetTarget.fullName} (${resetTarget.email})` : ''}
        onClose={() => setResetTarget(null)}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <Field label="Kata Sandi Baru" required hint="Minimal 10 karakter.">
            <input
              type="password"
              required
              minLength={10}
              className={inputCls}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setResetTarget(null)}>
              Batal
            </Button>
            <Button type="submit">Simpan Sandi Baru</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ========================================================================
   4. SYSTEM SETTINGS (SCHOOL IDENTITY, LOGO, SQL MIGRATION, AUDIT LOGS)
   ======================================================================== */
export function SettingsView({ data, onRefresh }: SystemProps) {
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [sbLoading, setSbLoading] = useState(false);
  const [sbStatus, setSbStatus] = useState<{
    configured: boolean;
    serviceRoleConfigured: boolean;
    reachable: boolean;
    ready: boolean;
    projectUrl: string;
    message: string;
    tables: { table: string; exists: boolean; rowCount: number | null; error?: string }[];
  } | null>(null);

  const [form, setForm] = useState({
    name: data.school.name,
    tagline: data.school.tagline,
    address: data.school.address,
    phone: data.school.phone,
    email: data.school.email,
    principalName: data.school.principalName || DEFAULT_PRINCIPAL_NAME,
    npsn: data.school.npsn,
    institutionIdentity: data.school.institutionIdentity,
    logoDataUrl: '',
  });
  const canEdit = data.activeRole === 'SUPER_ADMIN';

  const handleCheckSupabase = async () => {
    setSbLoading(true);
    setBanner(null);
    try {
      const res = await apiRequest<NonNullable<typeof sbStatus>>('/api/supabase/status');
      setSbStatus(res);
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memeriksa koneksi Supabase.',
      });
    } finally {
      setSbLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/school', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          logoDataUrl: form.logoDataUrl || undefined,
        }),
      });
      setBanner({ type: 'success', msg: 'Identitas lembaga berhasil diperbarui.' });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan.' });
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Pengaturan Sistem & Koneksi Supabase"
        subtitle="Atur profil resmi sekolah, periksa & sinkronkan data ke Supabase PostgreSQL, dan tinjau jejak audit."
        actions={
          canEdit && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() =>
                  downloadAuthenticatedFile(
                    '/api/export/sql-schema',
                    '001_initial_schema_rls.sql'
                  )
                }
              >
                <Database className="w-4 h-4" />
                <span>Unduh SQL (001)</span>
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  downloadAuthenticatedFile(
                    '/api/export/seed-dataset-sql',
                    '002_seed_dataset_raport.sql'
                  )
                }
              >
                <FileDown className="w-4 h-4" />
                <span>Unduh Seed Dataset (002)</span>
              </Button>
            </div>
          )
        }
      />
      {banner && <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />}

      {/* Live Supabase Integration Panel */}
      <div className="card-surface p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#ECE8DD]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#123D30]">
              Integrasi Cloud Supabase (PostgreSQL)
            </h2>
            <p className="text-xs text-[#6B766F] mt-0.5">
              Supabase PostgreSQL, Auth, dan Storage privat kini menjadi satu-satunya sumber data aplikasi (tanpa file lokal).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              disabled={sbLoading}
              onClick={handleCheckSupabase}
            >
              {sbLoading ? 'Memeriksa...' : 'Periksa Koneksi'}
            </Button>
          </div>
        </div>

        {!sbStatus ? (
          <div className="text-xs text-[#5E6B64]">
            Klik <strong>Periksa Koneksi</strong> untuk mengecek status koneksi proyek Supabase dan tabel database.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-xs text-[#1E2B25] bg-[#F6F1E5] border border-[#DFD6C3] rounded-lg px-4 py-3 leading-relaxed">
              <div className="font-semibold text-[#123D30] flex flex-wrap items-center gap-x-2">
                <span>{sbStatus.reachable ? 'Terhubung ke Supabase' : 'Belum Terhubung'}</span>
                {sbStatus.projectUrl && (
                  <span className="font-mono font-normal text-[#5B6860] break-all">
                    {sbStatus.projectUrl}
                  </span>
                )}
              </div>
              <div className="mt-1 text-[#4B5850]">{sbStatus.message}</div>
            </div>

            {sbStatus.tables.length > 0 && (
              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                {sbStatus.tables.map((t) => (
                  <div
                    key={t.table}
                    className={`rounded-lg border px-3 py-2 ${
                      t.exists
                        ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#123D30]'
                        : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                    }`}
                  >
                    <div className="font-mono font-semibold text-[11px] truncate">{t.table}</div>
                    <div className="mt-0.5 text-[10px]">
                      {t.exists ? `${t.rowCount ?? 0} baris` : 'Belum dibuat'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <form
        onSubmit={handleSave}
        className="card-surface p-4 sm:p-6 space-y-5 max-w-3xl"
      >
        <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-[#F2EBDC]">
          <SafeLogo
            src={form.logoDataUrl || data.school.logoUrl}
            alt={data.school.name}
            className="w-16 h-16 object-contain rounded-lg border border-[#DFD6C3] p-1 bg-white"
          />
          <div>
            <div className="text-sm font-semibold text-[#123D30]">{data.school.name}</div>
            {canEdit && (
              <label className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[#267451] hover:underline cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Ganti Logo Lembaga</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const b64 = await fileToBase64(f);
                      setForm((p) => ({ ...p, logoDataUrl: b64 }));
                    }
                  }}
                />
              </label>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Nama Sekolah" required>
            <input
              required
              disabled={!canEdit}
              className={inputCls}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </Field>
          <Field label="Tagline">
            <input
              disabled={!canEdit}
              className={inputCls}
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
            />
          </Field>
          <Field label="Nama Kepala Sekolah">
            <input
              disabled={!canEdit}
              className={inputCls}
              value={form.principalName}
              onChange={(e) => setForm({ ...form, principalName: e.target.value })}
            />
          </Field>
          <Field label="NPSN">
            <input
              disabled={!canEdit}
              className={inputCls}
              value={form.npsn}
              onChange={(e) => setForm({ ...form, npsn: e.target.value })}
            />
          </Field>
          <Field label="Nomor Telepon">
            <input
              disabled={!canEdit}
              className={inputCls}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </Field>
          <Field label="Email Sekolah">
            <input
              disabled={!canEdit}
              className={inputCls}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Alamat Lengkap">
          <textarea
            rows={2}
            disabled={!canEdit}
            className={inputCls}
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </Field>
        {canEdit && (
          <div className="flex justify-end pt-3 border-t border-[#F2EBDC]">
            <Button type="submit">Simpan Identitas Lembaga</Button>
          </div>
        )}
      </form>

      {/* Audit Log */}
      <div className="bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#F2EBDC]">
          <h2 className="text-base font-semibold text-[#123D30]">Audit Log Aktivitas</h2>
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F6F1E5] text-left text-[#6B766F] border-b border-[#F2EBDC]">
                <th className="px-4 py-2.5">Waktu</th>
                <th className="px-4 py-2.5">Pengguna</th>
                <th className="px-4 py-2.5">Aksi</th>
                <th className="px-4 py-2.5">Ringkasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0ECE2]">
              {data.auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2 whitespace-nowrap tabular-nums text-[#6B766F]">
                    {formatDateId(log.timestamp)}
                  </td>
                  <td className="px-4 py-2 font-medium text-[#1E2B25] whitespace-nowrap">
                    {log.actorName}
                  </td>
                  <td className="px-4 py-2 font-mono text-[11px] text-[#123D30]">
                    {log.action}
                  </td>
                  <td className="px-4 py-2 text-[#4B5850]">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
