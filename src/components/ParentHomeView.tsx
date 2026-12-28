import React, { useEffect, useMemo, useState } from 'react';
import {
  BookHeart,
  CalendarCheck2,
  Check,
  CheckCircle2,
  FileText,
  HeartPulse,
  Megaphone,
  MessageCircle,
  Send,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { apiRequest, type WorkspaceData } from '../lib/api';
import {
  ATTENDANCE_STATUS_META,
  formatShortTime,
  getLocalToday,
  getMergedAttendanceRecords,
} from '../lib/attendance';
import { formatDateId } from '../lib/constants';
import {
  HAFALAN_CATEGORY_LABELS,
  HAFALAN_STATUS_META,
  LEAVE_STATUS_META,
  MUTABAAH_ITEMS,
} from '../lib/parentHub';
import type { LeaveRequestType, MutabaahLog } from '../types';
import { Banner, Button, EmptyState, Field, Modal, inputCls } from './ui';

interface ParentHomeViewProps {
  data: WorkspaceData;
  activeSemesterId: string;
  initialStudentId?: string;
  onRefresh: () => Promise<void>;
  onOpenReport: (studentId: string) => void;
  onOpenSpp?: (studentId: string) => void;
}

type MutabaahKey = (typeof MUTABAAH_ITEMS)[number]['key'];

export function ParentHomeView({
  data,
  activeSemesterId,
  initialStudentId,
  onRefresh,
  onOpenReport,
  onOpenSpp,
}: ParentHomeViewProps) {
  const [studentId, setStudentId] = useState(
    initialStudentId && data.students.some((s) => s.id === initialStudentId)
      ? initialStudentId
      : (data.students[0]?.id ?? '')
  );
  const today = getLocalToday();
  const [mutabaahDate, setMutabaahDate] = useState(today);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);

  // Mutaba'ah form state
  const [checks, setChecks] = useState<Record<MutabaahKey, boolean>>({
    prayerDone: false,
    murajaahDone: false,
    adabDone: false,
    independenceDone: false,
    sleepOnTime: false,
  });
  const [mutabaahNote, setMutabaahNote] = useState('');
  const [savingMutabaah, setSavingMutabaah] = useState(false);

  // Modals: Izin Sakit & Pesan ke Guru
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveType, setLeaveType] = useState<LeaveRequestType>('SAKIT');
  const [leaveStart, setLeaveStart] = useState(today);
  const [leaveEnd, setLeaveEnd] = useState(today);
  const [leaveReason, setLeaveReason] = useState('');
  const [savingLeave, setSavingLeave] = useState(false);

  const [msgOpen, setMsgOpen] = useState(false);
  const [msgBody, setMsgBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const student = data.students.find((s) => s.id === studentId) ?? data.students[0];
  const studentClass = data.classes.find((c) => c.id === student?.classId);

  const mergedAtt = useMemo(() => getMergedAttendanceRecords(data), [data]);
  const todayAtt = useMemo(
    () =>
      student
        ? mergedAtt.find((r) => r.studentId === student.id && r.date === today)
        : undefined,
    [mergedAtt, student, today]
  );

  // Latest Cerita Guru (from daily_reports or observations for this child only)
  const teacherStory = useMemo(() => {
    if (!student) return null;
    const latestDaily = data.dailyReports
      .filter(
        (r) =>
          r.studentId === student.id &&
          (r.learningActivity.trim() || r.worshipActivity.trim() || r.teacherNotes.trim())
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latestDaily) {
      return {
        source: 'Cerita Harian Guru',
        date: latestDaily.date,
        learning: latestDaily.learningActivity.trim(),
        worship: latestDaily.worshipActivity.trim(),
        note: latestDaily.teacherNotes.trim(),
        behavior: latestDaily.behavior.trim(),
      };
    }
    const latestObs = data.observations
      .filter((o) => o.studentId === student.id && o.observedBehavior.trim())
      .sort((a, b) => b.observedAt.localeCompare(a.observedAt))[0];
    if (latestObs) {
      return {
        source: latestObs.teacherName ? `Cerita ${latestObs.teacherName}` : 'Catatan Guru',
        date: latestObs.observedAt.slice(0, 10),
        learning: latestObs.activity.trim(),
        worship: '',
        note: latestObs.observedBehavior.trim(),
        behavior: latestObs.followUp.trim(),
      };
    }
    return null;
  }, [data.dailyReports, data.observations, student]);

  // Current Mutaba'ah log for selected child + date
  const currentMutabaah: MutabaahLog | undefined = useMemo(() => {
    if (!student) return undefined;
    return (data.mutabaahLogs ?? []).find(
      (m) => m.studentId === student.id && m.logDate === mutabaahDate
    );
  }, [data.mutabaahLogs, student, mutabaahDate]);

  useEffect(() => {
    setChecks({
      prayerDone: Boolean(currentMutabaah?.prayerDone),
      murajaahDone: Boolean(currentMutabaah?.murajaahDone),
      adabDone: Boolean(currentMutabaah?.adabDone),
      independenceDone: Boolean(currentMutabaah?.independenceDone),
      sleepOnTime: Boolean(currentMutabaah?.sleepOnTime),
    });
    setMutabaahNote(currentMutabaah?.note ?? '');
  }, [currentMutabaah, student?.id, mutabaahDate]);

  // Hafalan list strictly for this child (no peer comparison)
  const myHafalan = useMemo(() => {
    if (!student) return [];
    return (data.hafalanRecords ?? [])
      .filter((h) => h.studentId === student.id)
      .sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));
  }, [data.hafalanRecords, student]);

  // Leave requests for this child
  const myLeaves = useMemo(() => {
    if (!student) return [];
    return (data.leaveRequests ?? [])
      .filter((l) => l.studentId === student.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.leaveRequests, student]);

  const activeTodayLeave = useMemo(
    () => myLeaves.find((l) => l.startDate <= today && l.endDate >= today),
    [myLeaves, today]
  );

  // Messages strictly for this child
  const myMessages = useMemo(() => {
    if (!student) return [];
    return (data.parentMessages ?? [])
      .filter((m) => m.studentId === student.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [data.parentMessages, student]);

  const unreadTeacherMsgCount = useMemo(
    () => myMessages.filter((m) => m.senderRole !== 'ORANG_TUA' && !m.isReadByParent).length,
    [myMessages]
  );

  // Announcements for parents (general school + parent targeted + this child)
  const announcements = useMemo(() => {
    if (!student) return [];
    return data.notifications
      .filter((n) => {
        if (n.studentId && n.studentId !== student.id) return false;
        if (!n.targetRole || n.targetRole === 'ORANG_TUA') return true;
        return n.studentId === student.id;
      })
      .slice(0, 5);
  }, [data.notifications, student]);

  const handleToggleCheck = (key: MutabaahKey) => {
    setChecks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSaveMutabaah = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    setSavingMutabaah(true);
    setBanner(null);
    try {
      await apiRequest('/api/mutabaah', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id,
          semesterId: activeSemesterId || null,
          logDate: mutabaahDate,
          ...checks,
          note: mutabaahNote.trim(),
        }),
      });
      setBanner({
        type: 'success',
        msg: 'Mutaba\'ah rumah berhasil disimpan. Guru kelas dapat melihatnya.',
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menyimpan mutaba\'ah rumah.',
      });
    } finally {
      setSavingMutabaah(false);
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || leaveReason.trim().length < 3) {
      setBanner({ type: 'error', msg: 'Tuliskan alasan singkat izin atau sakit.' });
      return;
    }
    setSavingLeave(true);
    setBanner(null);
    try {
      await apiRequest('/api/leave-requests', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id,
          semesterId: activeSemesterId || null,
          leaveType,
          startDate: leaveStart,
          endDate: leaveEnd,
          reason: leaveReason.trim(),
        }),
      });
      setLeaveReason('');
      setLeaveOpen(false);
      setBanner({
        type: 'success',
        msg: `Info ${leaveType === 'SAKIT' ? 'sakit' : 'izin'} berhasil dikirim ke guru kelas.`,
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mengirim pengajuan izin/sakit.',
      });
    } finally {
      setSavingLeave(false);
    }
  };

  const handleOpenMessages = async () => {
    setMsgOpen(true);
    if (student && unreadTeacherMsgCount > 0) {
      await apiRequest('/api/parent-messages/mark-read', {
        method: 'PUT',
        body: JSON.stringify({ studentId: student.id }),
      }).catch(() => {});
      await onRefresh().catch(() => {});
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !msgBody.trim()) return;
    setSendingMsg(true);
    try {
      await apiRequest('/api/parent-messages', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id,
          body: msgBody.trim(),
        }),
      });
      setMsgBody('');
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mengirim pesan ke guru.',
      });
    } finally {
      setSendingMsg(false);
    }
  };

  if (!student) {
    return (
      <EmptyState
        title="Belum Ada Anak Tertaut"
        description="Akun orang tua ini belum terhubung ke profil peserta didik. Silakan hubungi admin sekolah."
      />
    );
  }

  return (
    <div className="max-w-[560px] mx-auto space-y-4 pb-8 fade-in">
      {/* Compact Greeting Header (Personal, zero peer comparison) */}
      <header className="rounded-2xl bg-[#123D30] text-white px-5 py-4 shadow-sm">
        <div className="text-[11px] text-[#DFCFA8] font-medium">
          Assalamu&apos;alaikum · {studentClass?.name ?? data.school.name}
        </div>
        <h1 className="mt-0.5 font-display text-xl sm:text-2xl font-semibold text-white">
          Ananda {student.nickname || student.fullName}
        </h1>
        <p className="mt-0.5 text-xs text-[#D6E3DB]">
          {formatDateId(today)}
        </p>

        {data.students.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {data.students.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStudentId(s.id)}
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  s.id === student.id
                    ? 'bg-[#C5A568] text-[#0B2920]'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {s.nickname || s.fullName}
              </button>
            ))}
          </div>
        )}
      </header>

      {banner && (
        <Banner
          type={banner.type}
          message={banner.msg}
          onDismiss={() => setBanner(null)}
        />
      )}

      {data.parentHubTablesReady === false && (
        <div className="rounded-2xl border border-[#E6C77A] bg-[#FFF8E6] px-4 py-3 text-xs text-[#6E5009] leading-relaxed">
          <strong>Info admin:</strong> Jalankan migrasi{' '}
          <code className="font-mono bg-white/80 px-1 py-0.5 rounded">
            supabase/migrations/005_parent_hub.sql
          </code>{' '}
          agar fitur mutaba&apos;ah rumah, hafalan, izin sakit, dan pesan guru tersimpan penuh.
        </div>
      )}

      {/* 1. STATUS HADIR HARI INI */}
      <section className="rounded-2xl bg-white border border-[#DFD6C3] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#123D30]">
            <CalendarCheck2 className="w-5 h-5 text-[#1D5C40] shrink-0" />
            <h2 className="font-display text-base font-semibold">
              Status Hadir Hari Ini
            </h2>
          </div>
          <span className="text-[11px] text-[#647068]">
            {formatDateId(today)}
          </span>
        </div>

        {todayAtt ? (
          <div
            className="rounded-xl p-4 border flex items-center justify-between gap-3"
            style={{
              backgroundColor: ATTENDANCE_STATUS_META[todayAtt.status].bg,
              borderColor: `${ATTENDANCE_STATUS_META[todayAtt.status].border}55`,
              color: ATTENDANCE_STATUS_META[todayAtt.status].text,
            }}
          >
            <div>
              <div className="text-lg font-bold">
                {ATTENDANCE_STATUS_META[todayAtt.status].label}
              </div>
              <div className="text-xs opacity-90 mt-0.5">
                {todayAtt.confirmedAt
                  ? `Dikonfirmasi guru pukul ${formatShortTime(todayAtt.confirmedAt)}`
                  : todayAtt.parentConfirmedAt
                  ? `Info dari orang tua pukul ${formatShortTime(todayAtt.parentConfirmedAt)}`
                  : 'Tercatat hari ini'}
              </div>
              {(todayAtt.note || todayAtt.parentNote) && (
                <div className="text-xs mt-1.5 font-medium">
                  {todayAtt.note || todayAtt.parentNote}
                </div>
              )}
            </div>
            <CheckCircle2 className="w-8 h-8 shrink-0 opacity-85" />
          </div>
        ) : (
          <div className="rounded-xl bg-[#F6F1E5] border border-[#DFD6C3] p-4">
            <div className="text-base font-semibold text-[#1E2B25]">
              Menunggu pencatatan guru
            </div>
            <p className="text-xs text-[#647068] mt-0.5">
              Jika ananda berhalangan hadir hari ini, gunakan tombol Izin sakit di bawah.
            </p>
          </div>
        )}

        {activeTodayLeave && (
          <div className="rounded-xl bg-[#FFF8DF] border border-[#FFC915]/60 px-3.5 py-2.5 text-xs text-[#7A5400] flex items-center justify-between gap-2">
            <span>
              Pengajuan <strong>{activeTodayLeave.leaveType}</strong> hari ini:{' '}
              {activeTodayLeave.reason}
            </span>
            <span className="font-semibold shrink-0">
              {LEAVE_STATUS_META[activeTodayLeave.status].label}
            </span>
          </div>
        )}
      </section>

      {/* 2. CERITA GURU */}
      <section className="rounded-2xl bg-white border border-[#DFD6C3] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#123D30]">
            <Sparkles className="w-5 h-5 text-[#C5A568] shrink-0" />
            <h2 className="font-display text-base font-semibold">
              Cerita Guru
            </h2>
          </div>
          {teacherStory && (
            <span className="text-[11px] text-[#647068]">
              {formatDateId(teacherStory.date)}
            </span>
          )}
        </div>

        {teacherStory ? (
          <div className="space-y-2.5 text-sm text-[#1E2B25] leading-relaxed">
            {teacherStory.learning && (
              <div className="rounded-xl bg-[#F6F1E5] p-3.5">
                <div className="text-[11px] font-semibold text-[#123D30] mb-1">
                  Kegiatan Belajar
                </div>
                <p>{teacherStory.learning}</p>
              </div>
            )}
            {teacherStory.worship && (
              <div className="rounded-xl bg-[#EFF9EB] p-3.5 text-[#1D5C40]">
                <div className="text-[11px] font-semibold mb-1">
                  Ibadah &amp; Adab
                </div>
                <p>{teacherStory.worship}</p>
              </div>
            )}
            {teacherStory.note && (
              <p className="text-sm text-[#35443C] px-1">
                {teacherStory.note}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-[#647068] rounded-xl bg-[#FAF8F3] border border-dashed border-[#DFD6C3] p-4">
            Belum ada cerita harian terbaru dari guru. Catatan kegiatan ananda akan tampil di sini.
          </p>
        )}
      </section>

      {/* 3. MUTABA'AH RUMAH */}
      <section className="rounded-2xl bg-white border border-[#DFD6C3] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-[#123D30]">
            <CheckCircle2 className="w-5 h-5 text-[#267451] shrink-0" />
            <h2 className="font-display text-base font-semibold">
              Mutaba&apos;ah Rumah
            </h2>
          </div>
          <input
            type="date"
            aria-label="Pilih tanggal mutaba'ah"
            className="rounded-lg border border-[#D4CBB7] bg-[#FBF8F1] px-2.5 py-1.5 text-xs text-[#1E2B25] focus:outline-none focus:border-[#123D30]"
            value={mutabaahDate}
            max={today}
            onChange={(e) => setMutabaahDate(e.target.value)}
          />
        </div>

        <form onSubmit={handleSaveMutabaah} className="space-y-2.5">
          {MUTABAAH_ITEMS.map((item) => {
            const done = checks[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleToggleCheck(item.key)}
                className={`w-full min-h-[54px] rounded-xl border px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  done
                    ? 'bg-[#EFF9EB] border-[#55B82E] text-[#123D30]'
                    : 'bg-[#FAF8F3] border-[#DFD6C3] text-[#35443C] hover:bg-[#F3EDE0]'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                    done
                      ? 'bg-[#55B82E] border-[#55B82E] text-white'
                      : 'bg-white border-[#C8BFB0]'
                  }`}
                >
                  {done && <Check className="w-4 h-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-snug">
                    {item.label}
                  </span>
                  <span className="block text-[11px] text-[#647068] leading-snug">
                    {item.hint}
                  </span>
                </span>
              </button>
            );
          })}

          <textarea
            rows={2}
            maxLength={600}
            className={`${inputCls} text-sm`}
            placeholder="Catatan singkat orang tua (opsional, mis. muraja'ah Al-Ikhlas sambil santai)..."
            value={mutabaahNote}
            onChange={(e) => setMutabaahNote(e.target.value)}
          />

          <Button
            type="submit"
            disabled={savingMutabaah}
            className="w-full min-h-[48px] text-sm font-semibold"
          >
            {savingMutabaah ? 'Menyimpan...' : 'Simpan Mutaba\'ah Hari Ini'}
          </Button>
        </form>

        {currentMutabaah?.teacherComment && (
          <div className="rounded-xl bg-[#E7F8FC] border border-[#12C4E0]/40 p-3.5 text-xs text-[#0F2A33]">
            <div className="font-semibold text-[#0A6275] mb-0.5">
              Apresiasi Guru ({currentMutabaah.teacherSeenBy || 'Guru Kelas'}):
            </div>
            <p className="leading-relaxed">{currentMutabaah.teacherComment}</p>
          </div>
        )}
      </section>

      {/* 4. HAFALAN (Personal child progress only — zero ranking or peer comparison) */}
      <section className="rounded-2xl bg-white border border-[#DFD6C3] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2 text-[#123D30]">
          <BookHeart className="w-5 h-5 text-[#1D5C40] shrink-0" />
          <h2 className="font-display text-base font-semibold">
            Hafalan Ananda
          </h2>
        </div>

        {myHafalan.length === 0 ? (
          <p className="text-sm text-[#647068] rounded-xl bg-[#FAF8F3] border border-dashed border-[#DFD6C3] p-4">
            Belum ada catatan hafalan yang ditambahkan guru. Setiap perkembangan ananda dicatat bertahap tanpa perbandingan antar teman.
          </p>
        ) : (
          <div className="space-y-2.5">
            {myHafalan.slice(0, 6).map((item) => {
              const meta = HAFALAN_STATUS_META[item.status];
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#DFD6C3] bg-[#FBF8F1] p-3.5 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-[#647068]">
                        {HAFALAN_CATEGORY_LABELS[item.category]}
                        {item.targetRange ? ` · ${item.targetRange}` : ''}
                      </div>
                      <div className="text-sm font-semibold text-[#1E2B25]">
                        {item.title}
                      </div>
                    </div>
                    <span
                      className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0"
                      style={{
                        backgroundColor: meta.bg,
                        color: meta.text,
                        borderColor: meta.border,
                      }}
                    >
                      {meta.label}
                    </span>
                  </div>
                  {item.teacherNote && (
                    <p className="text-xs text-[#4B5850] leading-relaxed">
                      {item.teacherNote}
                    </p>
                  )}
                  <div className="text-[11px] text-[#7A7465]">
                    {formatDateId(item.recordedDate)}
                    {item.recordedByName ? ` · ${item.recordedByName}` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. PENGUMUMAN */}
      <section className="rounded-2xl bg-white border border-[#DFD6C3] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2 text-[#123D30]">
          <Megaphone className="w-5 h-5 text-[#A9684A] shrink-0" />
          <h2 className="font-display text-base font-semibold">
            Pengumuman
          </h2>
        </div>

        {announcements.length === 0 ? (
          <p className="text-sm text-[#647068] rounded-xl bg-[#FAF8F3] border border-dashed border-[#DFD6C3] p-4">
            Belum ada pengumuman terbaru dari sekolah.
          </p>
        ) : (
          <ul className="divide-y divide-[#EFE9DC]">
            {announcements.map((item) => (
              <li key={item.id} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5">
                <div className="text-sm font-semibold text-[#1E2B25]">
                  {item.title}
                </div>
                <p className="text-xs text-[#4B5850] leading-relaxed">
                  {item.message}
                </p>
                <div className="text-[11px] text-[#7A7465]">
                  {formatDateId(item.createdAt)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 6. TOMBOL AKSI: RAPORT, IZIN SAKIT, PESAN KE GURU, SPP */}
      <section
        aria-label="Aksi Cepat Orang Tua"
        className={`grid grid-cols-1 ${onOpenSpp ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'} gap-2.5 pt-1`}
      >
        <button
          type="button"
          onClick={() => onOpenReport(student.id)}
          className="min-h-[54px] px-4 rounded-2xl bg-[#123D30] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm hover:bg-[#0B2920] transition-colors cursor-pointer"
        >
          <FileText className="w-4 h-4 text-[#C5A568]" />
          <span>Raport</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setLeaveStart(today);
            setLeaveEnd(today);
            setLeaveOpen(true);
          }}
          className="min-h-[54px] px-4 rounded-2xl bg-[#FFF8DF] text-[#7A5400] border border-[#FFC915] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#FEF0B8] transition-colors cursor-pointer"
        >
          <HeartPulse className="w-4 h-4" />
          <span>Izin sakit</span>
        </button>

        <button
          type="button"
          onClick={handleOpenMessages}
          className="relative min-h-[54px] px-4 rounded-2xl bg-white text-[#123D30] border border-[#123D30]/35 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#F3EDE0] transition-colors cursor-pointer"
        >
          <MessageCircle className="w-4 h-4 text-[#267451]" />
          <span>Pesan ke guru</span>
          {unreadTeacherMsgCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#267451] text-white text-[11px] font-bold">
              {unreadTeacherMsgCount}
            </span>
          )}
        </button>

        {onOpenSpp && (
          <button
            type="button"
            onClick={() => onOpenSpp(student.id)}
            className="min-h-[54px] px-4 rounded-2xl bg-[#E7F8FC] text-[#0A6275] border border-[#12C4E0]/60 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#D5F2F8] transition-colors cursor-pointer"
          >
            <Wallet className="w-4 h-4" />
            <span>Tagihan SPP</span>
          </button>
        )}
      </section>

      {/* Modal: Pengajuan Izin / Sakit */}
      <Modal
        open={leaveOpen}
        title="Izin / Sakit"
        subtitle={`Kirim pemberitahuan ketidakhadiran ananda ${student.nickname || student.fullName} ke guru kelas.`}
        onClose={() => setLeaveOpen(false)}
        maxWidth="max-w-lg"
      >
        <div className="space-y-5">
          <form onSubmit={handleSubmitLeave} className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { value: 'SAKIT', label: 'Sakit' },
                  { value: 'IZIN', label: 'Izin' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setLeaveType(opt.value)}
                  className={`min-h-[48px] rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                    leaveType === opt.value
                      ? 'bg-[#123D30] text-white border-[#123D30]'
                      : 'bg-[#FAF8F3] text-[#35443C] border-[#DFD6C3]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Mulai Tanggal" required>
                <input
                  type="date"
                  required
                  className={inputCls}
                  value={leaveStart}
                  onChange={(e) => {
                    setLeaveStart(e.target.value);
                    if (e.target.value > leaveEnd) setLeaveEnd(e.target.value);
                  }}
                />
              </Field>
              <Field label="Sampai Tanggal" required>
                <input
                  type="date"
                  required
                  min={leaveStart}
                  className={inputCls}
                  value={leaveEnd}
                  onChange={(e) => setLeaveEnd(e.target.value)}
                />
              </Field>
            </div>

            <Field label="Alasan / Keterangan" required>
              <textarea
                rows={3}
                required
                maxLength={600}
                className={inputCls}
                placeholder="Contoh: demam ringan dan batuk, istirahat di rumah."
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
              />
            </Field>

            <Button type="submit" disabled={savingLeave} className="w-full min-h-[48px]">
              {savingLeave ? 'Mengirim...' : 'Kirim ke Guru Kelas'}
            </Button>
          </form>

          {myLeaves.length > 0 && (
            <div className="pt-4 border-t border-[#EFE9DC] space-y-2">
              <div className="text-xs font-semibold text-[#123D30]">
                Riwayat Pengajuan Terakhir
              </div>
              {myLeaves.slice(0, 5).map((lv) => {
                const meta = LEAVE_STATUS_META[lv.status];
                return (
                  <div
                    key={lv.id}
                    className="rounded-xl border border-[#DFD6C3] bg-[#FBF8F1] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong>
                        {lv.leaveType} · {formatDateId(lv.startDate)}
                        {lv.endDate !== lv.startDate ? ` – ${formatDateId(lv.endDate)}` : ''}
                      </strong>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold border"
                        style={{
                          backgroundColor: meta.bg,
                          color: meta.text,
                          borderColor: meta.border,
                        }}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-[#4B5850]">{lv.reason}</p>
                    {lv.reviewNote && (
                      <p className="text-[#123D30] font-medium">
                        Balasan guru: {lv.reviewNote}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {/* Modal: Pesan ke Guru */}
      <Modal
        open={msgOpen}
        title="Pesan ke Guru"
        subtitle={`Komunikasi privat terkait ananda ${student.nickname || student.fullName}.`}
        onClose={() => setMsgOpen(false)}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="max-h-[45dvh] overflow-y-auto space-y-2.5 pr-1">
            {myMessages.length === 0 ? (
              <p className="text-sm text-[#647068] text-center py-6">
                Belum ada pesan. Sampaikan pertanyaan atau kabar singkat untuk guru kelas.
              </p>
            ) : (
              myMessages.map((m) => {
                const isMine = m.senderRole === 'ORANG_TUA';
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        isMine
                          ? 'bg-[#123D30] text-white'
                          : 'bg-[#F3EDE0] text-[#1E2B25]'
                      }`}
                    >
                      <div className={`text-[10px] font-semibold mb-0.5 ${isMine ? 'text-[#DFCFA8]' : 'text-[#267451]'}`}>
                        {m.senderName}
                      </div>
                      <p>{m.body}</p>
                    </div>
                    <span className="text-[10px] text-[#7A7465] mt-1 px-1">
                      {formatDateId(m.createdAt)} · {formatShortTime(m.createdAt)}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleSendMessage} className="flex items-end gap-2 pt-3 border-t border-[#EFE9DC]">
            <textarea
              rows={2}
              maxLength={1200}
              className={`${inputCls} flex-1 text-sm`}
              placeholder="Tulis pesan untuk guru..."
              value={msgBody}
              onChange={(e) => setMsgBody(e.target.value)}
            />
            <Button
              type="submit"
              disabled={sendingMsg || !msgBody.trim()}
              className="min-h-[48px] px-4 shrink-0"
              aria-label="Kirim pesan"
            >
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </div>
      </Modal>
    </div>
  );
}
