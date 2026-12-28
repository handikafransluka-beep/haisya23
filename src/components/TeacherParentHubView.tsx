import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookHeart,
  Check,
  CheckCircle2,
  ClipboardCheck,
  HeartPulse,
  MessageCircle,
  Pencil,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { apiRequest, type WorkspaceData } from '../lib/api';
import { formatShortTime, getLocalToday } from '../lib/attendance';
import { CAMPUS_OPTIONS, formatDateId, getCampusShortLabel } from '../lib/constants';
import {
  HAFALAN_CATEGORY_LABELS,
  HAFALAN_STATUS_META,
  LEAVE_STATUS_META,
  MUTABAAH_ITEMS,
} from '../lib/parentHub';
import type {
  HafalanCategory,
  HafalanRecord,
  HafalanStatus,
  LeaveRequestStatus,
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

interface TeacherParentHubViewProps {
  data: WorkspaceData;
  activeSemesterId: string;
  initialStudentId?: string;
  mode?: 'all' | 'hafalan-adab' | 'komunikasi';
  onRefresh: () => Promise<void>;
  onOpenReport?: (studentId: string) => void;
}

type HubTab = 'mutabaah' | 'hafalan' | 'izin' | 'pesan';

const EMPTY_HAFALAN_FORM = {
  id: '',
  category: 'SURAH' as HafalanCategory,
  title: '',
  targetRange: '',
  status: 'PROSES' as HafalanStatus,
  recordedDate: getLocalToday(),
  teacherNote: '',
};

export function TeacherParentHubView({
  data,
  activeSemesterId,
  initialStudentId,
  mode = 'all',
  onRefresh,
  onOpenReport,
}: TeacherParentHubViewProps) {
  const allowedTabs: HubTab[] =
    mode === 'hafalan-adab'
      ? ['hafalan', 'mutabaah']
      : mode === 'komunikasi'
        ? ['pesan', 'izin']
        : ['mutabaah', 'hafalan', 'izin', 'pesan'];
  const [tab, setTab] = useState<HubTab>(allowedTabs[0]);
  const [campusFilter, setCampusFilter] = useState<'ALL' | 'PUSAT' | 'CABANG_DUTA_BINTARO'>('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [logDate, setLogDate] = useState(getLocalToday());
  const [selectedStudentId, setSelectedStudentId] = useState(
    initialStudentId && data.students.some((s) => s.id === initialStudentId)
      ? initialStudentId
      : (data.students[0]?.id ?? '')
  );
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);

  useEffect(() => {
    if (!allowedTabs.includes(tab)) {
      setTab(allowedTabs[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Mutaba'ah inline teacher comment state
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);

  // Hafalan modal state
  const [hafalanModalOpen, setHafalanModalOpen] = useState(false);
  const [hafalanForm, setHafalanForm] = useState(EMPTY_HAFALAN_FORM);
  const [savingHafalan, setSavingHafalan] = useState(false);
  const [deletingHafalanId, setDeletingHafalanId] = useState<string | null>(null);

  // Leave request state
  const [leaveFilter, setLeaveFilter] = useState<'ALL' | LeaveRequestStatus>('ALL');
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  // Messages state
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const campusClasses = useMemo(
    () =>
      campusFilter === 'ALL'
        ? data.classes
        : data.classes.filter((c) => c.campus === campusFilter),
    [data.classes, campusFilter]
  );

  const visibleStudents = useMemo(() => {
    const list = data.students.filter((s) => {
      const stuCampus = s.campus ?? 'PUSAT';
      if (campusFilter !== 'ALL' && stuCampus !== campusFilter) return false;
      if (classFilter !== 'ALL' && s.classId !== classFilter) return false;
      return true;
    });
    return [...list].sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
  }, [data.students, campusFilter, classFilter]);

  useEffect(() => {
    if (
      visibleStudents.length > 0 &&
      !visibleStudents.some((s) => s.id === selectedStudentId)
    ) {
      setSelectedStudentId(visibleStudents[0].id);
    }
  }, [visibleStudents, selectedStudentId]);

  const classMap = useMemo(
    () => new Map(data.classes.map((c) => [c.id, c.name])),
    [data.classes]
  );

  const studentMap = useMemo(
    () => new Map(data.students.map((s) => [s.id, s])),
    [data.students]
  );

  const mutabaahByStudentForDate = useMemo(() => {
    const map = new Map<string, (typeof data.mutabaahLogs)[number]>();
    data.mutabaahLogs
      .filter((m) => m.logDate === logDate)
      .forEach((m) => map.set(m.studentId, m));
    return map;
  }, [data.mutabaahLogs, logDate]);

  const pendingLeaveCount = useMemo(
    () => data.leaveRequests.filter((l) => l.status === 'MENUNGGU').length,
    [data.leaveRequests]
  );

  const unreadByStudent = useMemo(() => {
    const map = new Map<string, number>();
    data.parentMessages.forEach((m) => {
      if (m.senderRole === 'ORANG_TUA' && !m.isReadByTeacher) {
        map.set(m.studentId, (map.get(m.studentId) ?? 0) + 1);
      }
    });
    return map;
  }, [data.parentMessages]);

  const totalUnreadMessages = useMemo(() => {
    let sum = 0;
    unreadByStudent.forEach((v) => {
      sum += v;
    });
    return sum;
  }, [unreadByStudent]);

  const activeStudent = studentMap.get(selectedStudentId);

  const studentHafalan = useMemo(
    () =>
      data.hafalanRecords
        .filter((h) => h.studentId === selectedStudentId)
        .sort((a, b) => b.recordedDate.localeCompare(a.recordedDate)),
    [data.hafalanRecords, selectedStudentId]
  );

  const filteredLeaveRequests = useMemo(() => {
    return data.leaveRequests
      .filter((l) => {
        const stu = studentMap.get(l.studentId);
        if (campusFilter !== 'ALL' && (stu?.campus ?? 'PUSAT') !== campusFilter) return false;
        if (classFilter !== 'ALL' && stu?.classId !== classFilter) return false;
        if (leaveFilter !== 'ALL' && l.status !== leaveFilter) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.leaveRequests, studentMap, campusFilter, classFilter, leaveFilter]);

  const threadMessages = useMemo(
    () =>
      data.parentMessages
        .filter((m) => m.studentId === selectedStudentId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [data.parentMessages, selectedStudentId]
  );

  // Auto mark unread messages from parent when teacher opens a student thread
  useEffect(() => {
    if (tab !== 'pesan' || !selectedStudentId) return;
    if ((unreadByStudent.get(selectedStudentId) ?? 0) === 0) return;
    apiRequest('/api/parent-messages/mark-read', {
      method: 'PUT',
      body: JSON.stringify({ studentId: selectedStudentId }),
    })
      .then(() => onRefresh())
      .catch(() => {});
  }, [tab, selectedStudentId, unreadByStudent, onRefresh]);

  const handleSaveTeacherComment = async (mutabaahId: string, fallback: string) => {
    const teacherComment = (noteDrafts[mutabaahId] ?? fallback).trim();
    setSavingNoteId(mutabaahId);
    setBanner(null);
    try {
      await apiRequest(`/api/mutabaah/${mutabaahId}/teacher-note`, {
        method: 'PUT',
        body: JSON.stringify({ teacherComment }),
      });
      setBanner({ type: 'success', msg: 'Catatan apresiasi guru berhasil disimpan.' });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menyimpan catatan guru.',
      });
    } finally {
      setSavingNoteId(null);
    }
  };

  const openAddHafalan = () => {
    setHafalanForm({
      ...EMPTY_HAFALAN_FORM,
      recordedDate: getLocalToday(),
    });
    setHafalanModalOpen(true);
  };

  const openEditHafalan = (item: HafalanRecord) => {
    setHafalanForm({
      id: item.id,
      category: item.category,
      title: item.title,
      targetRange: item.targetRange,
      status: item.status,
      recordedDate: item.recordedDate,
      teacherNote: item.teacherNote,
    });
    setHafalanModalOpen(true);
  };

  const handleSaveHafalan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId) return;
    setSavingHafalan(true);
    setBanner(null);
    try {
      await apiRequest('/api/hafalan', {
        method: 'POST',
        body: JSON.stringify({
          id: hafalanForm.id || undefined,
          studentId: selectedStudentId,
          semesterId: activeSemesterId || null,
          category: hafalanForm.category,
          title: hafalanForm.title.trim(),
          targetRange: hafalanForm.targetRange.trim(),
          status: hafalanForm.status,
          recordedDate: hafalanForm.recordedDate,
          teacherNote: hafalanForm.teacherNote.trim(),
        }),
      });
      setHafalanModalOpen(false);
      setBanner({
        type: 'success',
        msg: hafalanForm.id ? 'Catatan hafalan diperbarui.' : 'Catatan hafalan ditambahkan.',
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menyimpan hafalan.',
      });
    } finally {
      setSavingHafalan(false);
    }
  };

  const handleDeleteHafalan = async (id: string) => {
    setDeletingHafalanId(id);
    setBanner(null);
    try {
      await apiRequest(`/api/hafalan/${id}`, { method: 'DELETE' });
      setBanner({ type: 'success', msg: 'Catatan hafalan dihapus.' });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menghapus catatan hafalan.',
      });
    } finally {
      setDeletingHafalanId(null);
    }
  };

  const handleReviewLeave = async (id: string, status: 'DITERIMA' | 'DITOLAK') => {
    setReviewingId(id);
    setBanner(null);
    try {
      await apiRequest(`/api/leave-requests/${id}/review`, {
        method: 'PUT',
        body: JSON.stringify({
          status,
          reviewNote: (reviewDrafts[id] ?? '').trim(),
        }),
      });
      setReviewDrafts((prev) => ({ ...prev, [id]: '' }));
      setBanner({
        type: 'success',
        msg:
          status === 'DITERIMA'
            ? 'Pengajuan izin/sakit ditandai diterima.'
            : 'Status diubah menjadi perlu konfirmasi dengan orang tua.',
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memperbarui status izin.',
      });
    } finally {
      setReviewingId(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId || !msgText.trim()) return;
    setSendingMsg(true);
    setBanner(null);
    try {
      await apiRequest('/api/parent-messages', {
        method: 'POST',
        body: JSON.stringify({
          studentId: selectedStudentId,
          body: msgText.trim(),
        }),
      });
      setMsgText('');
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mengirim pesan.',
      });
    } finally {
      setSendingMsg(false);
    }
  };

  const allTabs: { id: HubTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    {
      id: 'mutabaah',
      label: "Mutaba'ah Rumah",
      icon: <ClipboardCheck className="w-4 h-4" />,
    },
    {
      id: 'hafalan',
      label: 'Hafalan Murid',
      icon: <BookHeart className="w-4 h-4" />,
    },
    {
      id: 'izin',
      label: 'Izin & Sakit',
      icon: <HeartPulse className="w-4 h-4" />,
      badge: pendingLeaveCount > 0 ? pendingLeaveCount : undefined,
    },
    {
      id: 'pesan',
      label: 'Pesan Orang Tua',
      icon: <MessageCircle className="w-4 h-4" />,
      badge: totalUnreadMessages > 0 ? totalUnreadMessages : undefined,
    },
  ];
  const tabs = allTabs.filter((t) => allowedTabs.includes(t.id));

  const headerTitle =
    mode === 'hafalan-adab'
      ? 'Hafalan dan Adab'
      : mode === 'komunikasi'
        ? 'Komunikasi Orang Tua'
        : "Parent Portal & Mutaba'ah";
  const headerSubtitle =
    mode === 'hafalan-adab'
      ? "Catat perkembangan hafalan pribadi dan pantau mutaba'ah adab harian di rumah — tanpa peringkat antar anak."
      : mode === 'komunikasi'
        ? 'Kelola pesan dua arah orang tua & guru serta tinjauan pengajuan izin atau sakit.'
        : "Pantau mutaba'ah rumah murid di kelas Anda, catat hafalan pribadi, tinjau izin/sakit, dan balas pesan orang tua.";

  return (
    <div className="space-y-6 fade-in">
      <PageHeader
        title={headerTitle}
        subtitle={headerSubtitle}
        actions={
          onOpenReport &&
          activeStudent && (
            <Button variant="secondary" onClick={() => onOpenReport(activeStudent.id)}>
              Raport {activeStudent.nickname || activeStudent.fullName}
            </Button>
          )
        }
      />

      {data.parentHubTablesReady === false && (
        <div className="rounded-xl border border-[#E5C158] bg-[#FFFBEB] px-4 py-3 text-xs sm:text-sm text-[#7A5400] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <div>
            <strong>Migrasi 005 belum dijalankan.</strong> Untuk mengaktifkan penyimpanan
            mutaba&apos;ah rumah, hafalan, izin/sakit, dan pesan orang tua, jalankan file{' '}
            <code className="font-mono bg-[#FEF3C7] px-1.5 py-0.5 rounded">
              supabase/migrations/005_parent_hub.sql
            </code>{' '}
            di SQL Editor Supabase.
          </div>
        </div>
      )}

      {banner && (
        <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
      )}

      {/* Navigation Tabs + Class Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#123D30] text-white border-[#123D30]'
                    : 'bg-white text-[#3B4942] border-[#DFD6C3] hover:bg-[#FAF8F3]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold inline-flex items-center justify-center ${
                      active ? 'bg-[#FFC915] text-[#0F2A33]' : 'bg-[#B45309] text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={campusFilter}
            onChange={(e) => {
              setCampusFilter(e.target.value as 'ALL' | 'PUSAT' | 'CABANG_DUTA_BINTARO');
              setClassFilter('ALL');
            }}
            className={`${selectCls} w-full sm:w-auto sm:min-w-[160px]`}
          >
            <option value="ALL">Semua Kampus</option>
            {CAMPUS_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.shortLabel}
              </option>
            ))}
          </select>
          {campusClasses.length > 1 && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className={`${selectCls} w-full sm:w-auto sm:min-w-[180px]`}
            >
              <option value="ALL">Semua Kelas Akses</option>
              {campusClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({getCampusShortLabel(c.campus)})
                </option>
              ))}
            </select>
          )}
          {tab === 'mutabaah' && (
            <input
              type="date"
              value={logDate}
              onChange={(e) => setLogDate(e.target.value)}
              className={`${inputCls} w-full sm:w-auto`}
              aria-label="Tanggal mutaba'ah"
            />
          )}
        </div>
      </div>

      {/* =================================================================
          TAB 1: MUTABA'AH RUMAH PER KELAS (TANPA PERINGKAT)
         ================================================================= */}
      {tab === 'mutabaah' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#F6F1E5] border border-[#E5DEC9] px-4 py-3 text-xs text-[#4B5850]">
            Catatan mutaba&apos;ah menampilkan kebiasaan harian masing-masing ananda untuk
            mendukung komunikasi hangat dengan orang tua — tanpa peringkat atau perbandingan antar
            anak.
          </div>

          {visibleStudents.length === 0 ? (
            <EmptyState
              title="Belum Ada Peserta Didik"
              description="Belum ada murid pada kelas yang dipilih atau kelas yang ditugaskan kepada Anda."
            />
          ) : (
            <div className="space-y-3">
              {visibleStudents.map((stu) => {
                const log = mutabaahByStudentForDate.get(stu.id);
                const draftVal = log ? (noteDrafts[log.id] ?? log.teacherComment) : '';
                return (
                  <div
                    key={stu.id}
                    className="bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="font-display text-base font-semibold text-[#123D30]">
                          {stu.fullName}
                        </div>
                        <div className="text-xs text-[#6B766F]">
                          {classMap.get(stu.classId) || 'Kelas'} · {formatDateId(logDate)}
                        </div>
                      </div>
                      {log ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EFF9EB] border border-[#BFE3B0] text-[#2B6E14] px-2.5 py-1 text-xs font-medium w-fit">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Diisi {log.parentName || 'Orang Tua'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-lg bg-[#FAF8F3] border border-[#E5DEC9] text-[#7A8780] px-2.5 py-1 text-xs w-fit">
                          Belum diisi orang tua
                        </span>
                      )}
                    </div>

                    {log && (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                          {MUTABAAH_ITEMS.map((item) => {
                            const done = log[item.key];
                            return (
                              <div
                                key={item.key}
                                className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
                                  done
                                    ? 'bg-[#EFF9EB] border-[#BFE3B0] text-[#2B6E14]'
                                    : 'bg-[#FAF8F3] border-[#E8E2D4] text-[#7A8780]'
                                }`}
                              >
                                <span
                                  className={`mt-0.5 w-4 h-4 rounded shrink-0 flex items-center justify-center ${
                                    done
                                      ? 'bg-[#55B82E] text-white'
                                      : 'border border-[#C7C1B2] bg-white'
                                  }`}
                                >
                                  {done && <Check className="w-3 h-3" />}
                                </span>
                                <span className="leading-snug">{item.label}</span>
                              </div>
                            );
                          })}
                        </div>

                        {log.note && (
                          <div className="text-xs text-[#3B4942] bg-[#FAF8F3] border border-[#ECE6D8] rounded-lg px-3.5 py-2">
                            <span className="font-semibold text-[#123D30]">Catatan rumah:</span>{' '}
                            {log.note}
                          </div>
                        )}

                        <div className="pt-2 border-t border-[#F2EBDC] flex flex-col sm:flex-row gap-2 sm:items-center">
                          <input
                            type="text"
                            className={`${inputCls} text-xs flex-1`}
                            placeholder="Tulis apresiasi atau catatan guru untuk orang tua..."
                            value={draftVal}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({ ...prev, [log.id]: e.target.value }))
                            }
                          />
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={savingNoteId === log.id}
                            onClick={() => handleSaveTeacherComment(log.id, log.teacherComment)}
                          >
                            {savingNoteId === log.id ? 'Menyimpan...' : 'Simpan Apresiasi'}
                          </Button>
                        </div>

                        {log.teacherSeenBy && log.teacherSeenAt && (
                          <div className="text-[11px] text-[#6B766F]">
                            Terakhir ditanggapi oleh {log.teacherSeenBy} ·{' '}
                            {formatDateId(log.teacherSeenAt)} {formatShortTime(log.teacherSeenAt)}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          TAB 2: HAFALAN PRIBADI MURID
         ================================================================= */}
      {tab === 'hafalan' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-xl border border-[#DFD6C3] p-4">
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className={`${selectCls} w-full sm:w-auto sm:min-w-[260px]`}
            >
              {visibleStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} — {classMap.get(s.classId) || 'Kelas'}
                </option>
              ))}
            </select>
            <Button onClick={openAddHafalan} disabled={!selectedStudentId}>
              <Plus className="w-4 h-4" />
              <span>Catat Hafalan</span>
            </Button>
          </div>

          {!activeStudent ? (
            <EmptyState
              title="Pilih Peserta Didik"
              description="Belum ada data murid yang tersedia untuk dikelola."
            />
          ) : studentHafalan.length === 0 ? (
            <EmptyState
              title={`Belum Ada Catatan Hafalan ${activeStudent.nickname || activeStudent.fullName}`}
              description="Tambahkan surah pendek, doa harian, hadits pilihan, atau capaian Iqra agar tampil di halaman orang tua."
              action={
                <Button onClick={openAddHafalan}>
                  <Plus className="w-4 h-4" />
                  <span>Tambah Hafalan Pertama</span>
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {studentHafalan.map((item) => {
                const statusMeta = HAFALAN_STATUS_META[item.status];
                return (
                  <div
                    key={item.id}
                    className="bg-white rounded-xl border border-[#DFD6C3] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-medium text-[#6B766F]">
                            {HAFALAN_CATEGORY_LABELS[item.category]} ·{' '}
                            {formatDateId(item.recordedDate)}
                          </div>
                          <h3 className="font-display text-base font-semibold text-[#123D30] mt-0.5">
                            {item.title}
                          </h3>
                          {item.targetRange && (
                            <div className="text-xs text-[#4B5850]">{item.targetRange}</div>
                          )}
                        </div>
                        <span
                          className="inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-semibold border shrink-0"
                          style={{
                            backgroundColor: statusMeta.bg,
                            color: statusMeta.text,
                            borderColor: statusMeta.border,
                          }}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                      {item.teacherNote && (
                        <p className="text-xs text-[#3B4942] bg-[#FAF8F3] rounded-lg px-3 py-2 border border-[#ECE6D8]">
                          {item.teacherNote}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#F2EBDC] text-[11px] text-[#7A8780]">
                      <span>Dicatat oleh {item.recordedByName || 'Guru'}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditHafalan(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DFD6C3] text-[#123D30] hover:bg-[#FAF8F3] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Ubah</span>
                        </button>
                        <button
                          type="button"
                          disabled={deletingHafalanId === item.id}
                          onClick={() => handleDeleteHafalan(item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E4C2B3] text-[#8F3E28] hover:bg-[#F8EAE4] cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          TAB 3: TINJAUAN IZIN & SAKIT
         ================================================================= */}
      {tab === 'izin' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['ALL', 'Semua'],
                ['MENUNGGU', 'Menunggu Guru'],
                ['DITERIMA', 'Diterima'],
                ['DITOLAK', 'Perlu Konfirmasi'],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => setLeaveFilter(code)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                  leaveFilter === code
                    ? 'bg-[#123D30] text-white border-[#123D30]'
                    : 'bg-white text-[#4B5850] border-[#DFD6C3]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredLeaveRequests.length === 0 ? (
            <EmptyState
              title="Belum Ada Pengajuan Izin atau Sakit"
              description="Pengajuan izin/sakit yang dikirim orang tua akan tampil di sini untuk ditinjau guru."
            />
          ) : (
            <div className="space-y-3">
              {filteredLeaveRequests.map((req) => {
                const stu = studentMap.get(req.studentId);
                const meta = LEAVE_STATUS_META[req.status];
                return (
                  <div
                    key={req.id}
                    className="bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-base font-semibold text-[#123D30]">
                            {stu?.fullName || 'Peserta Didik'}
                          </span>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#F6F1E5] text-[#4B5850]">
                            {req.leaveType === 'SAKIT' ? 'Sakit' : 'Izin'}
                          </span>
                        </div>
                        <div className="text-xs text-[#6B766F] mt-0.5">
                          {stu ? classMap.get(stu.classId) || 'Kelas' : ''} ·{' '}
                          {formatDateId(req.startDate)}
                          {req.endDate !== req.startDate ? ` s.d. ${formatDateId(req.endDate)}` : ''}
                          {' · '}Oleh {req.submittedByName || 'Orang Tua'}
                        </div>
                      </div>
                      <span
                        className="inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-semibold border w-fit shrink-0"
                        style={{
                          backgroundColor: meta.bg,
                          color: meta.text,
                          borderColor: meta.border,
                        }}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <p className="text-sm text-[#1E2B25] bg-[#FAF8F3] border border-[#ECE6D8] rounded-lg px-3.5 py-2.5">
                      {req.reason}
                    </p>

                    {req.reviewNote && (
                      <div className="text-xs text-[#123D30] bg-[#EFF9EB] border border-[#BFE3B0] rounded-lg px-3.5 py-2">
                        <strong>Catatan guru ({req.reviewedByName || 'Guru'}):</strong>{' '}
                        {req.reviewNote}
                      </div>
                    )}

                    <div className="pt-2 border-t border-[#F2EBDC] flex flex-col sm:flex-row gap-2 sm:items-center">
                      <input
                        type="text"
                        className={`${inputCls} text-xs flex-1`}
                        placeholder="Tambahkan balasan singkat (opsional)..."
                        value={reviewDrafts[req.id] ?? ''}
                        onChange={(e) =>
                          setReviewDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                      />
                      <div className="flex gap-2 shrink-0">
                        <Button
                          size="sm"
                          disabled={reviewingId === req.id}
                          onClick={() => handleReviewLeave(req.id, 'DITERIMA')}
                        >
                          Terima
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={reviewingId === req.id}
                          onClick={() => handleReviewLeave(req.id, 'DITOLAK')}
                        >
                          Perlu Konfirmasi
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          TAB 4: PESAN DUA ARAH ORANG TUA ↔ GURU
         ================================================================= */}
      {tab === 'pesan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#F2EBDC] text-xs font-semibold text-[#123D30]">
              Daftar Murid
            </div>
            <div className="max-h-[420px] overflow-y-auto divide-y divide-[#F2EBDC]">
              {visibleStudents.length === 0 ? (
                <div className="p-4 text-xs text-[#7A8780]">Belum ada murid.</div>
              ) : (
                visibleStudents.map((stu) => {
                  const active = stu.id === selectedStudentId;
                  const unread = unreadByStudent.get(stu.id) ?? 0;
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() => setSelectedStudentId(stu.id)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active ? 'bg-[#E7F8FC] text-[#0A6275]' : 'hover:bg-[#FAF8F3] text-[#1E2B25]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{stu.fullName}</div>
                        <div className="text-[11px] text-[#6B766F] truncate">
                          {classMap.get(stu.classId) || 'Kelas'}
                        </div>
                      </div>
                      {unread > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#B45309] text-white text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                          {unread}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white rounded-xl border border-[#DFD6C3] flex flex-col min-h-[420px]">
            <div className="px-4 py-3 border-b border-[#F2EBDC] flex items-center justify-between gap-2">
              <div>
                <div className="font-display text-base font-semibold text-[#123D30]">
                  {activeStudent ? activeStudent.fullName : 'Pilih murid'}
                </div>
                <div className="text-[11px] text-[#6B766F]">
                  Percakapan pribadi dengan wali murid
                </div>
              </div>
            </div>

            <div className="flex-1 p-4 space-y-3 max-h-[360px] overflow-y-auto bg-[#FCFBF7]">
              {threadMessages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[#7A8780] py-12">
                  Belum ada pesan. Awali sapaan hangat kepada orang tua.
                </div>
              ) : (
                threadMessages.map((m) => {
                  const isTeacherMsg = m.senderRole !== 'ORANG_TUA';
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isTeacherMsg ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm border ${
                          isTeacherMsg
                            ? 'bg-[#123D30] text-white border-[#123D30] rounded-br-sm'
                            : 'bg-white text-[#0F2A33] border-[#DFD6C3] rounded-bl-sm'
                        }`}
                      >
                        <div
                          className={`text-[11px] mb-1 ${
                            isTeacherMsg ? 'text-[#C8DCD2]' : 'text-[#6B766F]'
                          }`}
                        >
                          {m.senderName} · {formatDateId(m.createdAt)}{' '}
                          {formatShortTime(m.createdAt)}
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSendMessage}
              className="p-3 border-t border-[#F2EBDC] flex gap-2 items-end bg-white rounded-b-xl"
            >
              <textarea
                rows={2}
                className={`${inputCls} text-sm flex-1 resize-none`}
                placeholder="Tulis balasan untuk orang tua..."
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                disabled={!selectedStudentId}
              />
              <Button type="submit" disabled={sendingMsg || !msgText.trim() || !selectedStudentId}>
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">{sendingMsg ? 'Mengirim...' : 'Kirim'}</span>
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah / Ubah Hafalan */}
      <Modal
        open={hafalanModalOpen}
        title={hafalanForm.id ? 'Ubah Catatan Hafalan' : 'Tambah Catatan Hafalan'}
        subtitle={
          activeStudent
            ? `Untuk ananda ${activeStudent.fullName}`
            : 'Catat perkembangan hafalan pribadi'
        }
        onClose={() => setHafalanModalOpen(false)}
      >
        <form onSubmit={handleSaveHafalan} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Kategori" required>
              <select
                className={selectCls}
                value={hafalanForm.category}
                onChange={(e) =>
                  setHafalanForm((p) => ({
                    ...p,
                    category: e.target.value as HafalanCategory,
                  }))
                }
              >
                {(Object.keys(HAFALAN_CATEGORY_LABELS) as HafalanCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {HAFALAN_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tanggal" required>
              <input
                type="date"
                required
                className={inputCls}
                value={hafalanForm.recordedDate}
                onChange={(e) =>
                  setHafalanForm((p) => ({ ...p, recordedDate: e.target.value }))
                }
              />
            </Field>
          </div>

          <Field label="Judul Hafalan / Materi" required>
            <input
              required
              className={inputCls}
              placeholder="Contoh: Surah Al-Fatihah / Doa Sebelum Makan / Iqra 2"
              value={hafalanForm.title}
              onChange={(e) => setHafalanForm((p) => ({ ...p, title: e.target.value }))}
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Target Ayat / Halaman (opsional)">
              <input
                className={inputCls}
                placeholder="Contoh: Ayat 1–7 / Hal. 12"
                value={hafalanForm.targetRange}
                onChange={(e) =>
                  setHafalanForm((p) => ({ ...p, targetRange: e.target.value }))
                }
              />
            </Field>
            <Field label="Perkembangan" required>
              <select
                className={selectCls}
                value={hafalanForm.status}
                onChange={(e) =>
                  setHafalanForm((p) => ({
                    ...p,
                    status: e.target.value as HafalanStatus,
                  }))
                }
              >
                {(Object.keys(HAFALAN_STATUS_META) as HafalanStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {HAFALAN_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Catatan Guru (opsional)">
            <textarea
              rows={2}
              className={inputCls}
              placeholder="Catatan hangat untuk membantu orang tua mendampingi muraja'ah di rumah..."
              value={hafalanForm.teacherNote}
              onChange={(e) =>
                setHafalanForm((p) => ({ ...p, teacherNote: e.target.value }))
              }
            />
          </Field>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setHafalanModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={savingHafalan}>
              {savingHafalan ? 'Menyimpan...' : 'Simpan Hafalan'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
