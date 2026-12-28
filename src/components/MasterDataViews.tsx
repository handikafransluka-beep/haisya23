import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Edit2,
  Eye,
  AlertTriangle,
  Upload,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { apiRequest, fileToBase64, type WorkspaceData } from '../lib/api';
import { CAMPUS_OPTIONS, WORKFLOW_LABELS, getCampusShortLabel } from '../lib/constants';
import type { CampusCode, ClassRoom, Indicator, Student, Teacher } from '../types';
import { AssessmentOptionCards } from './AssessmentOptionCards';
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

interface CommonProps {
  data: WorkspaceData;
  activeSemesterId: string;
  onRefresh: () => Promise<void>;
  onOpenStudentReport?: (studentId: string) => void;
}

/* ========================================================================
   1. STUDENTS VIEW (SEARCH, FILTER, SORT, PAGINATION, CRUD, PROFILE)
   ======================================================================== */
export function StudentsView({
  data,
  activeSemesterId,
  onRefresh,
  onOpenStudentReport,
}: CommonProps) {
  const [search, setSearch] = useState('');
  const [campusFilter, setCampusFilter] = useState<'ALL' | CampusCode>('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'name' | 'order'>('order');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [detailStudent, setDetailStudent] = useState<Student | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [form, setForm] = useState({
    studentNumber: '',
    fullName: '',
    nickname: '',
    birthPlace: '',
    birthDate: '',
    gender: '' as '' | 'L' | 'P',
    parentName: '',
    parentPhone: '',
    address: '',
    classId: data.classes[0]?.id ?? '',
    campus: (data.classes[0]?.campus ?? 'PUSAT') as CampusCode,
    status: 'AKTIF' as Student['status'],
    specialNote: '',
    photoDataUrl: '',
  });

  const canEdit =
    data.activeRole === 'SUPER_ADMIN' ||
    data.activeRole === 'KEPALA_SEKOLAH' ||
    data.activeRole === 'GURU_KELAS';
  const canDelete = data.activeRole === 'SUPER_ADMIN';

  const classIdSet = useMemo(() => new Set(data.classes.map((c) => c.id)), [data.classes]);
  const unassignedCount = useMemo(
    () => data.students.filter((s) => !s.classId || !classIdSet.has(s.classId)).length,
    [data.students, classIdSet]
  );

  const campusClasses = useMemo(
    () =>
      campusFilter === 'ALL'
        ? data.classes
        : data.classes.filter((c) => c.campus === campusFilter),
    [data.classes, campusFilter]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.students.filter((s) => {
      if (campusFilter !== 'ALL' && (s.campus ?? 'PUSAT') !== campusFilter) {
        return false;
      }
      if (classFilter === 'UNASSIGNED') {
        if (s.classId && classIdSet.has(s.classId)) return false;
      } else if (classFilter !== 'ALL' && s.classId !== classFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.studentNumber.toLowerCase().includes(q) ||
        s.nickname.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) =>
      sortBy === 'name'
        ? a.fullName.localeCompare(b.fullName)
        : a.classId.localeCompare(b.classId) || a.classOrderNo - b.classOrderNo
    );
  }, [data.students, classIdSet, search, campusFilter, classFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleSyncFromServer = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      await onRefresh();
      setBanner({
        type: 'success',
        msg: 'Data peserta didik telah disinkronkan ulang dari Supabase.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menyinkronkan data dari Supabase.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm({
      studentNumber: '',
      fullName: '',
      nickname: '',
      birthPlace: '',
      birthDate: '',
      gender: '',
      parentName: '',
      parentPhone: '',
      address: '',
      classId: data.classes[0]?.id ?? '',
      campus: (data.classes[0]?.campus ?? 'PUSAT') as CampusCode,
      status: 'AKTIF',
      specialNote: '',
      photoDataUrl: '',
    });
    setModalOpen(true);
  };

  const openEdit = (stu: Student) => {
    setEditing(stu);
    setForm({
      studentNumber: stu.studentNumber,
      fullName: stu.fullName,
      nickname: stu.nickname,
      birthPlace: stu.birthPlace,
      birthDate: stu.birthDate,
      gender: stu.gender,
      parentName: stu.parentName,
      parentPhone: stu.parentPhone,
      address: stu.address,
      classId: stu.classId,
      campus: (stu.campus ?? 'PUSAT') as CampusCode,
      status: stu.status,
      specialNote: stu.specialNote,
      photoDataUrl: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const payload = {
        ...form,
        photoDataUrl: form.photoDataUrl || undefined,
      };
      if (editing) {
        await apiRequest(`/api/students/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', msg: `Data ${form.fullName} berhasil diperbarui.` });
      } else {
        await apiRequest('/api/students', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', msg: `Peserta didik ${form.fullName} berhasil ditambahkan.` });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan data.' });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setBanner(null);
    try {
      await apiRequest(`/api/students/${deleteTarget.id}`, { method: 'DELETE' });
      setBanner({
        type: 'success',
        msg: `Data peserta didik ${deleteTarget.fullName} beserta berkas terkait berhasil dihapus permanen.`,
      });
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menghapus data siswa.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Data Peserta Didik"
        subtitle={`Menampilkan ${filtered.length} dari ${data.students.length} peserta didik terdaftar.`}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={syncing}
              onClick={handleSyncFromServer}
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Menyinkronkan...' : 'Sinkron Data'}</span>
            </Button>
            {canEdit && (
              <Button size="sm" onClick={openCreate}>
                <Plus className="w-4 h-4" />
                <span>Tambah Siswa</span>
              </Button>
            )}
          </>
        }
      />

      {banner && (
        <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
      )}

      {unassignedCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]">
          <span>
            <strong>{unassignedCount} peserta didik</strong> belum memiliki kelas yang cocok di tabel{' '}
            <code className="font-mono">classes</code>. Peran guru hanya menampilkan siswa di kelas yang diampu.
          </span>
          <button
            type="button"
            onClick={() => {
              setClassFilter('UNASSIGNED');
              setPage(1);
            }}
            className="font-semibold underline whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            Tampilkan ({unassignedCount})
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="w-4 h-4 text-[#7D8A82] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama atau nomor induk..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <select
            value={campusFilter}
            onChange={(e) => {
              setCampusFilter(e.target.value as 'ALL' | CampusCode);
              setClassFilter('ALL');
              setPage(1);
            }}
            className={`${selectCls} min-w-0 sm:w-auto sm:min-w-[150px]`}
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
            onChange={(e) => {
              setClassFilter(e.target.value);
              setPage(1);
            }}
            className={`${selectCls} min-w-0 sm:w-auto sm:min-w-[170px]`}
          >
            <option value="ALL">Semua Kelas</option>
            {campusClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({getCampusShortLabel(c.campus)})
              </option>
            ))}
            {unassignedCount > 0 && (
              <option value="UNASSIGNED">Tanpa Kelas ({unassignedCount})</option>
            )}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'name' | 'order')}
            className={`${selectCls} col-span-2 sm:col-span-1 min-w-0 sm:w-auto`}
          >
            <option value="order">Urut Nomor Kelas</option>
            <option value="name">Urut Nama (A–Z)</option>
          </select>
        </div>
      </div>

      {/* Mobile Card List (< md) */}
      <div className="md:hidden space-y-3">
        {pageRows.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#DFD6C3] px-5 py-10 text-center text-sm text-[#6B766F]">
            Tidak ada peserta didik yang sesuai pencarian.
          </div>
        ) : (
          pageRows.map((stu) => {
            const cls = data.classes.find((c) => c.id === stu.classId);
            const rep = data.semesterReports.find(
              (r) => r.studentId === stu.id && r.semesterId === activeSemesterId
            );
            return (
              <div
                key={stu.id}
                className="bg-white rounded-xl border border-[#DFD6C3] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {stu.photoUrl ? (
                      <img
                        src={stu.photoUrl}
                        alt={stu.fullName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-[#DFD6C3] shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#F2EBDC] text-[#123D30] font-semibold text-sm flex items-center justify-center shrink-0">
                        {stu.fullName.charAt(0) || '?'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#1E2B25] truncate">
                        {stu.fullName}
                      </div>
                      <div className="font-mono text-[11px] text-[#6B766F] tabular-nums">
                        #{stu.classOrderNo} · {stu.studentNumber || 'Tanpa NIS'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDetailStudent(stu)}
                      className="p-2 rounded-lg text-[#5B6860] hover:bg-[#F2EBDC] hover:text-[#123D30] cursor-pointer"
                      aria-label={`Lihat profil ${stu.fullName}`}
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEdit(stu)}
                        className="p-2 rounded-lg text-[#5B6860] hover:bg-[#F2EBDC] hover:text-[#123D30] cursor-pointer"
                        aria-label={`Edit ${stu.fullName}`}
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(stu)}
                        className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                        aria-label={`Hapus ${stu.fullName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-[#F2EBDC] text-xs">
                  <div>
                    <div className="text-[10px] text-[#7A8780]">Kelas &amp; Kampus</div>
                    <div className="font-medium text-[#35443C] truncate">
                      {cls?.name ?? 'Belum ditetapkan'} · {getCampusShortLabel(stu.campus)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#7A8780]">Status Raport</div>
                    <div className="font-medium text-[#35443C]">
                      {rep ? WORKFLOW_LABELS[rep.status] : 'Draft'}
                    </div>
                  </div>
                  {stu.parentName && (
                    <div className="col-span-2">
                      <span className="text-[10px] text-[#7A8780]">Wali: </span>
                      <span className="text-[#4B5850]">{stu.parentName}</span>
                    </div>
                  )}
                  {stu.specialNote && (
                    <div className="col-span-2 text-[#B45309]">{stu.specialNote}</div>
                  )}
                </div>
              </div>
            );
          })
        )}
        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-[#DFD6C3] px-4 py-3 text-xs text-[#6B766F]">
            <span>
              Halaman {safePage} dari {totalPages}
            </span>
            <div className="flex gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Desktop Table (md+) */}
      <div className="hidden md:block bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="bg-[#F6F1E5] text-left text-[11px] font-medium text-[#6B766F] border-b border-[#F2EBDC]">
                <th className="px-4 py-3 w-12">No</th>
                <th className="px-4 py-3">Nomor Induk</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Kelas</th>
                <th className="px-4 py-3">Catatan Khusus</th>
                <th className="px-4 py-3">Status Raport</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0ECE2]">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-[#6B766F]">
                    Tidak ada peserta didik yang sesuai pencarian.
                  </td>
                </tr>
              ) : (
                pageRows.map((stu) => {
                  const cls = data.classes.find((c) => c.id === stu.classId);
                  const rep = data.semesterReports.find(
                    (r) => r.studentId === stu.id && r.semesterId === activeSemesterId
                  );
                  return (
                    <tr key={stu.id} className="hover:bg-[#FAF9F5] transition-colors">
                      <td className="px-4 py-3 font-mono text-xs text-[#6B766F] tabular-nums">
                        {stu.classOrderNo}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#5B6860] tabular-nums whitespace-nowrap">
                        {stu.studentNumber || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {stu.photoUrl ? (
                            <img
                              src={stu.photoUrl}
                              alt={stu.fullName}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-[#DFD6C3] shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#F2EBDC] text-[#123D30] font-semibold text-xs flex items-center justify-center shrink-0">
                              {stu.fullName.charAt(0) || '?'}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-[#1E2B25] truncate">
                              {stu.fullName}
                            </div>
                            <div className="text-[11px] text-[#7A8780]">
                              {stu.parentName || 'Wali belum diisi'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#5B6860] whitespace-nowrap">
                        <div>{cls?.name ?? '—'}</div>
                        <div className="text-[10px] text-[#0A6275] font-medium">
                          {getCampusShortLabel(stu.campus)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#B45309]">
                        {stu.specialNote || <span className="text-[#9BA59F]">—</span>}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#4B5850] whitespace-nowrap">
                        {rep ? WORKFLOW_LABELS[rep.status] : 'Draft'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailStudent(stu)}
                            className="p-2 rounded-md text-[#5B6860] hover:bg-[#F2EBDC] hover:text-[#123D30] cursor-pointer"
                            title="Lihat Profil"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(stu)}
                              className="p-2 rounded-md text-[#5B6860] hover:bg-[#F2EBDC] hover:text-[#123D30] cursor-pointer"
                              title="Edit Data"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(stu)}
                              className="p-2 rounded-md text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                              title="Hapus Data Siswa (Super Admin)"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[#F2EBDC] text-xs text-[#6B766F]">
            <span>
              Halaman {safePage} dari {totalPages}
            </span>
            <div className="flex gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Student Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Data Peserta Didik' : 'Tambah Peserta Didik Baru'}
        subtitle="Lengkapi identitas resmi yang akan tampil pada raport semester."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Nama Lengkap" required>
              <input
                required
                className={inputCls}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </Field>
            <Field label="Nama Panggilan">
              <input
                className={inputCls}
                value={form.nickname}
                onChange={(e) => setForm({ ...form, nickname: e.target.value })}
              />
            </Field>
            <Field label="Nomor Induk">
              <input
                className={inputCls}
                placeholder="Otomatis jika kosong"
                value={form.studentNumber}
                onChange={(e) => setForm({ ...form, studentNumber: e.target.value })}
              />
            </Field>
            <Field label="Kelas" required>
              <select
                required
                className={selectCls}
                value={form.classId}
                onChange={(e) => {
                  const chosen = data.classes.find((c) => c.id === e.target.value);
                  setForm({
                    ...form,
                    classId: e.target.value,
                    campus: chosen?.campus ?? form.campus,
                  });
                }}
              >
                {data.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({getCampusShortLabel(c.campus)})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Kampus" required>
              <select
                required
                className={selectCls}
                value={form.campus}
                onChange={(e) =>
                  setForm({ ...form, campus: e.target.value as CampusCode })
                }
              >
                {CAMPUS_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.shortLabel}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tempat Lahir">
              <input
                className={inputCls}
                value={form.birthPlace}
                onChange={(e) => setForm({ ...form, birthPlace: e.target.value })}
              />
            </Field>
            <Field label="Tanggal Lahir">
              <input
                type="date"
                className={inputCls}
                value={form.birthDate}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
              />
            </Field>
            <Field label="Jenis Kelamin">
              <select
                className={selectCls}
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as '' | 'L' | 'P' })}
              >
                <option value="">Belum dipilih</option>
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </Field>
            <Field label="Status Peserta Didik">
              <select
                className={selectCls}
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as Student['status'] })
                }
              >
                <option value="AKTIF">Aktif</option>
                <option value="LULUS">Lulus</option>
                <option value="PINDAH">Pindah</option>
                <option value="CUTI">Cuti</option>
              </select>
            </Field>
            <Field label="Nama Orang Tua / Wali">
              <input
                className={inputCls}
                value={form.parentName}
                onChange={(e) => setForm({ ...form, parentName: e.target.value })}
              />
            </Field>
            <Field label="Kontak Orang Tua">
              <input
                className={inputCls}
                value={form.parentPhone}
                onChange={(e) => setForm({ ...form, parentPhone: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Alamat">
            <textarea
              rows={2}
              className={inputCls}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </Field>
          <Field label="Catatan Khusus (mis. dari lembar evaluasi)">
            <input
              className={inputCls}
              value={form.specialNote}
              onChange={(e) => setForm({ ...form, specialNote: e.target.value })}
            />
          </Field>
          <Field label="Foto Peserta Didik (PNG/JPG/WebP, maks 4MB)">
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-dashed border-[#C7C1B2] bg-[#FAF9F5] text-[#4B5850] hover:border-[#123D30] cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{form.photoDataUrl ? 'Foto siap diunggah' : 'Pilih foto'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const b64 = await fileToBase64(file);
                    setForm((prev) => ({ ...prev, photoDataUrl: b64 }));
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
              {saving ? 'Menyimpan...' : 'Simpan Data'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Student Confirmation Modal (Super Admin Only) */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Hapus Data Peserta Didik"
        subtitle="Tindakan permanen khusus Super Admin."
        onClose={() => setDeleteTarget(null)}
      >
        <div className="space-y-4">
          <p className="text-sm text-[#3B4942] leading-relaxed">
            Yakin ingin menghapus permanen data{' '}
            <strong>{deleteTarget?.fullName}</strong> beserta seluruh nilai penilaian,
            laporan, raport, observasi, dan foto portofolio di Storage privat?
          </p>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setDeleteTarget(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="bg-[#B91C1C] hover:bg-[#991B1B] text-white border-[#B91C1C]"
            >
              {deleting ? 'Menghapus...' : 'Hapus Permanen'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Detail Student Profile Modal */}
      <Modal
        open={Boolean(detailStudent)}
        title={detailStudent?.fullName ?? ''}
        subtitle={detailStudent ? `NIS: ${detailStudent.studentNumber}` : ''}
        onClose={() => setDetailStudent(null)}
        maxWidth="max-w-3xl"
      >
        {detailStudent && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs bg-[#F6F1E5] rounded-lg p-4 border border-[#F2EBDC]">
              <div>
                <div className="text-[#7A8780]">Kelas</div>
                <div className="font-medium text-[#1E2B25] mt-0.5">
                  {data.classes.find((c) => c.id === detailStudent.classId)?.name ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[#7A8780]">Orang Tua</div>
                <div className="font-medium text-[#1E2B25] mt-0.5">
                  {detailStudent.parentName || '—'}
                </div>
              </div>
              <div>
                <div className="text-[#7A8780]">Kontak</div>
                <div className="font-medium text-[#1E2B25] mt-0.5">
                  {detailStudent.parentPhone || '—'}
                </div>
              </div>
              <div>
                <div className="text-[#7A8780]">Catatan Khusus</div>
                <div className="font-medium text-[#B45309] mt-0.5">
                  {detailStudent.specialNote || '—'}
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#123D30] mb-2">
                Ringkasan Capaian 7 Domain
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.domains.map((dom) => {
                  const indIds = new Set(
                    data.indicators.filter((i) => i.domainId === dom.id).map((i) => i.id)
                  );
                  const rows = data.baselineAssessments.filter(
                    (b) =>
                      b.studentId === detailStudent.id &&
                      b.semesterId === activeSemesterId &&
                      indIds.has(b.indicatorId)
                  );
                  const counts: Record<string, number> = {};
                  rows.forEach((r) => {
                    if (r.normalizedValue) {
                      counts[r.normalizedValue] = (counts[r.normalizedValue] ?? 0) + 1;
                    }
                  });
                  return (
                    <div
                      key={dom.id}
                      className="p-3.5 rounded-lg border border-[#F2EBDC] bg-white"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#1E2B25]">
                          {dom.code}. {dom.name}
                        </span>
                        <span className="text-[10px] font-mono text-[#7A8780]">
                          {dom.scaleType}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-[#5B6860]">
                        {Object.entries(counts).map(([k, v]) => (
                          <span key={k} className="inline-flex items-center gap-1">
                            <ScaleValue value={k} />
                            <span className="font-mono text-[11px] tabular-nums">{v}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
              <Button variant="secondary" onClick={() => setDetailStudent(null)}>
                Tutup
              </Button>
              {onOpenStudentReport && (
                <Button
                  onClick={() => {
                    const id = detailStudent.id;
                    setDetailStudent(null);
                    onOpenStudentReport(id);
                  }}
                >
                  Buka Raport Semester
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ========================================================================
   2. CLASSES VIEW
   ======================================================================== */
export function ClassesView({ data, onRefresh }: CommonProps) {
  const [campusFilter, setCampusFilter] = useState<'ALL' | CampusCode>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClassRoom | null>(null);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [form, setForm] = useState({
    name: '',
    phase: 'Fondasi',
    campus: 'PUSAT' as CampusCode,
    academicYearId: data.academicYears[0]?.id ?? '',
    homeroomTeacherId: '',
    ageGroup: '',
    description: '',
  });

  const canEdit = data.activeRole === 'SUPER_ADMIN' || data.activeRole === 'KEPALA_SEKOLAH';
  const filteredClasses = useMemo(
    () =>
      campusFilter === 'ALL'
        ? data.classes
        : data.classes.filter((c) => (c.campus ?? 'PUSAT') === campusFilter),
    [data.classes, campusFilter]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        homeroomTeacherId: form.homeroomTeacherId || null,
      };
      if (editing) {
        await apiRequest(`/api/classes/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', msg: 'Data kelas berhasil diperbarui.' });
      } else {
        await apiRequest('/api/classes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', msg: 'Kelas baru berhasil dibuat.' });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan.' });
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Data Kelas"
        subtitle="Kelola rombongan belajar, fase kurikulum, dan penugasan wali kelas."
        actions={
          canEdit && (
            <Button
              onClick={() => {
                setEditing(null);
                setForm({
                  name: '',
                  phase: 'Fondasi',
                  campus: campusFilter === 'ALL' ? 'PUSAT' : campusFilter,
                  academicYearId: data.academicYears[0]?.id ?? '',
                  homeroomTeacherId: '',
                  ageGroup: '4–5 Tahun',
                  description: '',
                });
                setModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Kelas</span>
            </Button>
          )
        }
      />

      {banner && (
        <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['ALL', 'Semua Kampus'],
            ['PUSAT', 'Kampus Pusat'],
            ['CABANG_DUTA_BINTARO', 'Duta Bintaro'],
          ] as const
        ).map(([code, label]) => (
          <button
            key={code}
            type="button"
            onClick={() => setCampusFilter(code)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
              campusFilter === code
                ? 'bg-[#123D30] text-white border-[#123D30]'
                : 'bg-white text-[#4B5850] border-[#DFD6C3]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredClasses.map((cls) => {
          const count = data.students.filter((s) => s.classId === cls.id).length;
          const teacher = data.teachers.find((t) => t.id === cls.homeroomTeacherId);
          const ay = data.academicYears.find((y) => y.id === cls.academicYearId);
          return (
            <div
              key={cls.id}
              className="bg-white rounded-xl border border-[#DFD6C3] p-6 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-medium text-[#0A6275] mb-0.5">
                      {getCampusShortLabel(cls.campus)}
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#123D30]">
                      {cls.name}
                    </h3>
                    <p className="text-xs text-[#6B766F] mt-0.5">
                      Fase {cls.phase} · {cls.ageGroup || 'PAUD'} · TA {ay?.name ?? '—'}
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(cls);
                        setForm({
                          name: cls.name,
                          phase: cls.phase,
                          campus: (cls.campus ?? 'PUSAT') as CampusCode,
                          academicYearId: cls.academicYearId,
                          homeroomTeacherId: cls.homeroomTeacherId ?? '',
                          ageGroup: cls.ageGroup,
                          description: cls.description,
                        });
                        setModalOpen(true);
                      }}
                      className="p-1.5 rounded-md text-[#5B6860] hover:bg-[#F2EBDC] cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {cls.description && (
                  <p className="mt-3 text-xs text-[#5B6860] leading-relaxed">
                    {cls.description}
                  </p>
                )}
              </div>

              <div className="pt-4 border-t border-[#F2EBDC] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#5B6860]">
                  Wali Kelas: <strong className="text-[#1E2B25]">{teacher?.fullName ?? 'Belum ditetapkan'}</strong>
                </span>
                <span className="font-mono font-semibold text-[#123D30] tabular-nums">
                  {count} siswa
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Data Kelas' : 'Tambah Kelas Baru'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Nama Kelas" required>
            <input
              required
              className={inputCls}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Kampus" required>
              <select
                required
                className={selectCls}
                value={form.campus}
                onChange={(e) => setForm({ ...form, campus: e.target.value as CampusCode })}
              >
                {CAMPUS_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.shortLabel}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Fase">
              <input
                className={inputCls}
                value={form.phase}
                onChange={(e) => setForm({ ...form, phase: e.target.value })}
              />
            </Field>
            <Field label="Kelompok Usia">
              <input
                className={inputCls}
                value={form.ageGroup}
                onChange={(e) => setForm({ ...form, ageGroup: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Wali Kelas">
            <select
              className={selectCls}
              value={form.homeroomTeacherId}
              onChange={(e) => setForm({ ...form, homeroomTeacherId: e.target.value })}
            >
              <option value="">Belum ditetapkan</option>
              {data.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Keterangan">
            <textarea
              rows={2}
              className={inputCls}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Kelas</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ========================================================================
   3. TEACHERS VIEW
   ======================================================================== */
export function TeachersView({ data, onRefresh }: CommonProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    employeeCode: '',
    identityNumber: '',
    position: 'Guru Kelas',
    phone: '',
    email: '',
    assignedClassIds: [] as string[],
    isActive: true,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiRequest(`/api/teachers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        setBanner({ type: 'success', msg: 'Data guru berhasil diperbarui.' });
      } else {
        await apiRequest('/api/teachers', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setBanner({ type: 'success', msg: 'Guru baru berhasil ditambahkan.' });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan.' });
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Data Guru & Tenaga Pendidik"
        subtitle="Kelola profil pendidik, jabatan, dan penugasan kelas."
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setForm({
                fullName: '',
                employeeCode: '',
                identityNumber: '',
                position: 'Guru Kelas',
                phone: '',
                email: '',
                assignedClassIds: [],
                isActive: true,
              });
              setModalOpen(true);
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Guru</span>
          </Button>
        }
      />

      {banner && (
        <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
      )}

      {data.teachers.length === 0 ? (
        <EmptyState
          title="Belum Ada Data Guru"
          description="Tambahkan data guru kelas dan guru pendamping agar nama pendidik muncul otomatis di raport semester."
          action={
            <Button onClick={() => setModalOpen(true)}>Tambah Guru Pertama</Button>
          }
        />
      ) : (
        <div className="bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
            <thead>
              <tr className="bg-[#F6F1E5] text-left text-[11px] font-medium text-[#6B766F] border-b border-[#F2EBDC]">
                <th className="px-5 py-3">Nama Guru</th>
                <th className="px-4 py-3">Jabatan</th>
                <th className="px-4 py-3">Kontak</th>
                <th className="px-4 py-3">Kelas Diampu</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0ECE2]">
              {data.teachers.map((t) => (
                <tr key={t.id} className="hover:bg-[#FAF9F5]">
                  <td className="px-5 py-3 font-medium text-[#1E2B25]">{t.fullName}</td>
                  <td className="px-4 py-3 text-xs text-[#5B6860]">{t.position}</td>
                  <td className="px-4 py-3 text-xs text-[#5B6860]">
                    {t.phone || t.email || '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#5B6860]">
                    {t.assignedClassIds
                      .map((id) => data.classes.find((c) => c.id === id)?.name)
                      .filter(Boolean)
                      .join(', ') || 'Belum diatur'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(t);
                        setForm({
                          fullName: t.fullName,
                          employeeCode: t.employeeCode,
                          identityNumber: t.identityNumber,
                          position: t.position,
                          phone: t.phone,
                          email: t.email,
                          assignedClassIds: t.assignedClassIds,
                          isActive: t.isActive,
                        });
                        setModalOpen(true);
                      }}
                      className="text-xs font-medium text-[#123D30] hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Data Guru' : 'Tambah Guru'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Nama Lengkap & Gelar" required>
              <input
                required
                className={inputCls}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </Field>
            <Field label="Jabatan">
              <select
                className={selectCls}
                value={form.position}
                onChange={(e) => setForm({ ...form, position: e.target.value })}
              >
                <option>Guru Kelas</option>
                <option>Guru Pendamping</option>
                <option>Guru BTQ</option>
                <option>Kepala Sekolah</option>
              </select>
            </Field>
            <Field label="Nomor Identitas / NUPTK">
              <input
                className={inputCls}
                value={form.identityNumber}
                onChange={(e) => setForm({ ...form, identityNumber: e.target.value })}
              />
            </Field>
            <Field label="Nomor Telepon">
              <input
                className={inputCls}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Email">
            <input
              type="email"
              className={inputCls}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
          <div>
            <span className="block text-xs font-medium text-[#3B4942] mb-2">
              Kelas yang Diampu
            </span>
            <div className="flex flex-wrap gap-3">
              {data.classes.map((cls) => {
                const checked = form.assignedClassIds.includes(cls.id);
                return (
                  <label
                    key={cls.id}
                    className="inline-flex items-center gap-2 text-xs text-[#1E2B25] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setForm((prev) => ({
                          ...prev,
                          assignedClassIds: checked
                            ? prev.assignedClassIds.filter((id) => id !== cls.id)
                            : [...prev.assignedClassIds, cls.id],
                        }))
                      }
                      className="rounded border-[#D4CBB7] accent-[#123D30]"
                    />
                    <span>{cls.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Guru</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ========================================================================
   4. MASTER CURRICULUM VIEW (7 DOMAINS + SEPARATE SCALES)
   ======================================================================== */
export function CurriculumView({ data }: CommonProps) {
  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Master Kurikulum & Skala Penilaian"
        subtitle="Struktur asli 7 domain perkembangan (A, B, C, D, E, G, H) beserta pemisahan tegas antara skala Umum dan Muatan Lokal BTQ."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {(['UMUM', 'BTQ'] as const).map((scaleType) => (
          <div
            key={scaleType}
            className="bg-white rounded-xl border border-[#DFD6C3] p-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F2EBDC]">
              <h2 className="font-display text-base font-semibold text-[#123D30]">
                {scaleType === 'UMUM'
                  ? 'Skala Perkembangan Umum (Domain A–G)'
                  : 'Skala Muatan Lokal BTQ (Domain H)'}
              </h2>
              <span className="font-mono text-[11px] text-[#6B766F]">
                {scaleType}
              </span>
            </div>
            <div className="divide-y divide-[#F0ECE2] mt-2">
              {data.assessmentScales
                .filter((s) => s.scaleType === scaleType)
                .sort((a, b) => a.rank - b.rank)
                .map((s) => (
                  <div key={s.id} className="py-3 flex items-start gap-3">
                    <ScaleValue value={s.code} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1E2B25]">
                        {s.label}
                      </div>
                      <p className="text-xs text-[#6B766F] mt-0.5 leading-relaxed">
                        {s.description}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#F2EBDC]">
          <h2 className="text-base font-semibold text-[#123D30]">
            Struktur Domain & Subdomain Asli
          </h2>
        </div>
        <div className="divide-y divide-[#F2EBDC]">
          {data.domains.map((dom) => {
            const subs = data.subdomains.filter((s) => s.domainId === dom.id);
            const indCount = data.indicators.filter((i) => i.domainId === dom.id).length;
            return (
              <div key={dom.id} className="p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#123D30]">
                      {dom.code}. {dom.name}
                    </h3>
                    <p className="text-xs text-[#6B766F] mt-0.5">{dom.description}</p>
                  </div>
                  <div className="text-xs text-[#5B6860] whitespace-nowrap">
                    <span className="font-mono">{dom.scaleType}</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono tabular-nums">{indCount} indikator</span>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {subs.map((s) => {
                    const sc = data.indicators.filter((i) => i.subdomainId === s.id).length;
                    return (
                      <div
                        key={s.id}
                        className="px-3 py-1.5 rounded-lg bg-[#F6F1E5] border border-[#F2EBDC] text-xs text-[#3B4942]"
                      >
                        <span className="font-mono font-medium mr-1">{s.code}</span>
                        {s.name}
                        <span className="text-[#7A8780] ml-1.5 font-mono tabular-nums">
                          ({sc})
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ========================================================================
   5. MASTER INDICATORS + INLINE MATRIX EDITOR + ANOMALY AUDIT
   ======================================================================== */
export function IndicatorsView({ data, activeSemesterId, onRefresh }: CommonProps) {
  const [tab, setTab] = useState<'list' | 'matrix' | 'anomalies'>('list');
  const [domainFilter, setDomainFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState(data.students[0]?.id ?? '');
  const [editingInd, setEditingInd] = useState<Indicator | null>(null);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [expandedIndId, setExpandedIndId] = useState<string | null>(null);
  const [draftChoice, setDraftChoice] = useState<string>('');
  const [savingIndId, setSavingIndId] = useState<string | null>(null);
  const [pendingValues, setPendingValues] = useState<Record<string, string>>({});

  const canEditInd = data.activeRole === 'SUPER_ADMIN';

  const filteredIndicators = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.indicators.filter((ind) => {
      if (domainFilter !== 'ALL' && ind.domainId !== domainFilter) return false;
      if (!q) return true;
      return (
        ind.title.toLowerCase().includes(q) ||
        ind.code.toLowerCase().includes(q) ||
        ind.originalHeader.toLowerCase().includes(q)
      );
    });
  }, [data.indicators, domainFilter, search]);

  const anomalies = useMemo(
    () =>
      data.baselineAssessments.filter(
        (b) => b.semesterId === activeSemesterId && Boolean(b.warningFlag)
      ),
    [data.baselineAssessments, activeSemesterId]
  );

  const cellKey = (indId: string) => `${selectedStudentId}:${activeSemesterId}:${indId}`;

  const handleCellUpdate = async (indicatorId: string, value: string) => {
    const key = cellKey(indicatorId);
    const prevOverride = pendingValues[key];
    setSavingIndId(indicatorId);
    setPendingValues((prev) => ({ ...prev, [key]: value }));
    setBanner(null);
    try {
      await apiRequest('/api/baseline-assessments', {
        method: 'PUT',
        body: JSON.stringify({
          studentId: selectedStudentId,
          semesterId: activeSemesterId,
          indicatorId,
          value,
        }),
      });
      setExpandedIndId(null);
      setBanner({ type: 'success', msg: 'Nilai indikator tersimpan dan disinkronkan.' });
      await onRefresh();
    } catch (err) {
      setPendingValues((prev) => {
        const next = { ...prev };
        if (prevOverride === undefined) delete next[key];
        else next[key] = prevOverride;
        return next;
      });
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memperbarui nilai.',
      });
    } finally {
      setSavingIndId(null);
      setPendingValues((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleSaveIndicator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInd) return;
    try {
      await apiRequest(`/api/indicators/${editingInd.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          domainId: editingInd.domainId,
          subdomainId: editingInd.subdomainId,
          code: editingInd.code,
          title: editingInd.title,
          learningObjective: editingInd.learningObjective,
          successCriteria: editingInd.successCriteria,
          scaleType: editingInd.scaleType,
          isActive: editingInd.isActive,
        }),
      });
      setEditingInd(null);
      setBanner({ type: 'success', msg: 'Indikator berhasil diperbarui.' });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan indikator.' });
    }
  };

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title="Master Indikator & Matriks Penilaian"
        subtitle={`Seluruh ${data.indicators.length} indikator asli dipertahankan utuh beserta pemetaan kolom ringkasan BTQ dan audit anomali impor.`}
      />

      {banner && (
        <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
      )}

      {/* Interactive Segmented Control */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2EBDC] rounded-lg w-full sm:w-fit">
          {[
            { id: 'list', label: `Daftar (${data.indicators.length})` },
            { id: 'matrix', label: 'Input Nilai' },
            { id: 'anomalies', label: `Validasi (${anomalies.length})` },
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

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
          {tab === 'matrix' && (
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className={`${selectCls} w-full sm:w-auto sm:min-w-[230px]`}
            >
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
          )}
          {tab !== 'anomalies' && (
            <>
              <select
                value={domainFilter}
                onChange={(e) => setDomainFilter(e.target.value)}
                className={`${selectCls} w-full sm:w-auto`}
              >
                <option value="ALL">Semua Domain</option>
                {data.domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code}. {d.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari indikator..."
                className={`${inputCls} w-full sm:w-48`}
              />
            </>
          )}
        </div>
      </div>

      {tab === 'list' && (
        <div className="bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F6F1E5] text-left text-[11px] font-medium text-[#6B766F] border-b border-[#F2EBDC]">
                  <th className="px-4 py-3 w-20">Kode</th>
                  <th className="px-4 py-3">Indikator (Terminologi Asli)</th>
                  <th className="px-4 py-3">Domain</th>
                  <th className="px-4 py-3">Skala</th>
                  <th className="px-4 py-3">Kolom Sumber</th>
                  {canEditInd && <th className="px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE2]">
                {filteredIndicators.map((ind) => {
                  const dom = data.domains.find((d) => d.id === ind.domainId);
                  return (
                    <tr key={ind.id} className="hover:bg-[#FAF9F5]">
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-[#123D30] tabular-nums">
                        {ind.code}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="text-[#1E2B25] font-medium">{ind.title}</div>
                        <div className="text-[11px] text-[#7A8780] truncate max-w-xl">
                          {ind.originalHeader}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[#5B6860] whitespace-nowrap">
                        {dom?.code}. {dom?.name}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[#4B5850]">
                        {ind.scaleType}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[#7A8780] tabular-nums whitespace-nowrap">
                        Kol. {ind.sourceColumnIndex}
                        {ind.summaryColumnHeader ? ` · ${ind.summaryColumnHeader}` : ''}
                      </td>
                      {canEditInd && (
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setEditingInd({ ...ind })}
                            className="text-xs font-medium text-[#123D30] hover:underline cursor-pointer"
                          >
                            Edit
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'matrix' && (
        <div className="space-y-3">
          {filteredIndicators.map((ind) => {
            const base = data.baselineAssessments.find(
              (b) =>
                b.studentId === selectedStudentId &&
                b.semesterId === activeSemesterId &&
                b.indicatorId === ind.id
            );
            const currentValue =
              pendingValues[cellKey(ind.id)] ?? base?.normalizedValue ?? '';
            const isOpen = expandedIndId === ind.id;
            const isSavingThis = savingIndId === ind.id;

            return (
              <div
                key={ind.id}
                className={`bg-white rounded-xl border transition-colors ${
                  isOpen ? 'border-[#123D30]' : 'border-[#DFD6C3]'
                } overflow-hidden`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (isOpen) {
                      setExpandedIndId(null);
                    } else {
                      setExpandedIndId(ind.id);
                      setDraftChoice(currentValue);
                    }
                  }}
                  className="w-full px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-left hover:bg-[#FAF9F5] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B766F]">
                      <span className="font-mono font-semibold text-[#123D30]">
                        {ind.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        {ind.scaleType === 'BTQ' ? 'Skala BTQ' : 'Skala Umum'}
                      </span>
                      {base?.warningFlag && (
                        <span className="text-[#B45309] font-medium">
                          · {base.warningFlag}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-medium text-[#1E2B25] leading-snug">
                      {ind.title}
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <ScaleValue value={currentValue} />
                    <span className="text-xs font-medium text-[#123D30] whitespace-nowrap">
                      {isSavingThis ? 'Menyimpan...' : isOpen ? 'Tutup' : 'Pilih Nilai'}
                    </span>
                  </div>
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 pt-3 border-t border-[#F2EBDC] bg-[#FAF9F5]/60 space-y-3">
                    <AssessmentOptionCards
                      compact
                      scaleType={ind.scaleType}
                      value={draftChoice}
                      resetKey={`${selectedStudentId}:${ind.id}`}
                      disabled={isSavingThis}
                      onChange={setDraftChoice}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECE5D4]">
                      <button
                        type="button"
                        disabled={isSavingThis || !currentValue}
                        onClick={() => handleCellUpdate(ind.id, '')}
                        className="text-xs font-medium text-[#6B766F] hover:text-[#DC2626] disabled:opacity-40 cursor-pointer"
                      >
                        Kosongkan Nilai
                      </button>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setExpandedIndId(null)}
                        >
                          Batal
                        </Button>
                        <Button
                          size="sm"
                          disabled={isSavingThis || !draftChoice}
                          onClick={() => handleCellUpdate(ind.id, draftChoice)}
                        >
                          {isSavingThis ? 'Menyimpan...' : 'Simpan Nilai'}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'anomalies' && (
        <div className="bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#F2EBDC] flex items-center gap-2 text-sm text-[#B45309]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Catatan asli yang memerlukan perhatian (mis. prefiks &quot;V BSB&quot; / &quot;X BSB&quot; dan pemetaan skala BTQ vs Umum).
            </span>
          </div>
          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F6F1E5] text-left text-[11px] font-medium text-[#6B766F] border-b border-[#F2EBDC]">
                  <th className="px-4 py-2.5">Siswa</th>
                  <th className="px-4 py-2.5">Indikator</th>
                  <th className="px-4 py-2.5">Nilai Disimpan</th>
                  <th className="px-4 py-2.5">Keterangan Validasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE2]">
                {anomalies.slice(0, 80).map((a) => {
                  const stu = data.students.find((s) => s.id === a.studentId);
                  const ind = data.indicators.find((i) => i.id === a.indicatorId);
                  return (
                    <tr key={a.id} className="hover:bg-[#FAF9F5]">
                      <td className="px-4 py-2.5 text-xs font-medium text-[#1E2B25] whitespace-nowrap">
                        {stu?.fullName ?? a.studentId}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[#5B6860]">
                        {ind?.code} · {ind?.title}
                      </td>
                      <td className="px-4 py-2.5">
                        <ScaleValue value={a.normalizedValue} />
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[#B45309]">
                        {a.warningFlag}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(editingInd)}
        title={`Edit Indikator ${editingInd?.code ?? ''}`}
        onClose={() => setEditingInd(null)}
      >
        {editingInd && (
          <form onSubmit={handleSaveIndicator} className="space-y-4">
            <Field label="Judul Indikator" required>
              <input
                required
                className={inputCls}
                value={editingInd.title}
                onChange={(e) => setEditingInd({ ...editingInd, title: e.target.value })}
              />
            </Field>
            <Field label="Tujuan Pembelajaran">
              <textarea
                rows={2}
                className={inputCls}
                value={editingInd.learningObjective}
                onChange={(e) =>
                  setEditingInd({ ...editingInd, learningObjective: e.target.value })
                }
              />
            </Field>
            <Field label="Kriteria Keberhasilan">
              <textarea
                rows={2}
                className={inputCls}
                value={editingInd.successCriteria}
                onChange={(e) =>
                  setEditingInd({ ...editingInd, successCriteria: e.target.value })
                }
              />
            </Field>
            <Field label="Jenis Skala">
              <select
                className={selectCls}
                value={editingInd.scaleType}
                onChange={(e) =>
                  setEditingInd({
                    ...editingInd,
                    scaleType: e.target.value as Indicator['scaleType'],
                  })
                }
              >
                <option value="UMUM">Umum (BB / MB / BSH / BSB)</option>
                <option value="BTQ">BTQ (Maqbul / Jayyid / Jayyid Jiddan / Mumtaz)</option>
              </select>
            </Field>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
              <Button variant="secondary" type="button" onClick={() => setEditingInd(null)}>
                Batal
              </Button>
              <Button type="submit">Simpan Perubahan</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
