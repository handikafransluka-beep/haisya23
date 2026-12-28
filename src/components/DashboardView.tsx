import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CalendarCheck2,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  UserPlus,
  Wallet,
} from 'lucide-react';
import type { WorkspaceData } from '../lib/api';
import { getLocalToday, getMergedAttendanceRecords } from '../lib/attendance';
import { formatRupiah, isInvoiceOverdue } from '../lib/spp';
import {
  CAMPUS_OPTIONS,
  DEFAULT_PRINCIPAL_NAME,
  formatDateId,
  getCampusShortLabel,
} from '../lib/constants';
import type { CampusCode } from '../types';
import { PreTeachingAttendanceBanner } from './AttendanceView';
import { ParentHomeView } from './ParentHomeView';
import { Button, MetricBlock, PageHeader, SafeLogo, WorkflowStatusText } from './ui';
import {
  BRAND_POSITIONING,
  BRAND_STATEMENT,
  FivePillarsStrip,
  NUSANTARA_IMAGES,
} from './NusantaraMotifs';

interface DashboardViewProps {
  data: WorkspaceData;
  activeSemesterId: string;
  onNavigate: (view: string, studentId?: string) => void;
  onRefresh: () => Promise<void>;
}

export function DashboardView({
  data,
  activeSemesterId,
  onNavigate,
  onRefresh,
}: DashboardViewProps) {
  const isParent = data.activeRole === 'ORANG_TUA';
  const isAdminSpmb = data.activeRole === 'ADMIN_SPMB';
  const isBendahara = data.activeRole === 'BENDAHARA';
  const canSeeSpmb =
    data.activeRole === 'SUPER_ADMIN' ||
    data.activeRole === 'KEPALA_SEKOLAH' ||
    data.activeRole === 'ADMIN_SPMB';

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [campusFilter, setCampusFilter] = useState<'ALL' | CampusCode>('ALL');

  const today = getLocalToday();
  const activeSem = data.semesters.find((s) => s.id === activeSemesterId);
  const activeYear = data.academicYears.find((y) => y.id === activeSem?.academicYearId);

  const scopedClasses = useMemo(
    () =>
      campusFilter === 'ALL'
        ? data.classes
        : data.classes.filter((c) => (c.campus ?? 'PUSAT') === campusFilter),
    [data.classes, campusFilter]
  );

  const scopedStudents = useMemo(
    () =>
      campusFilter === 'ALL'
        ? data.students
        : data.students.filter((s) => (s.campus ?? 'PUSAT') === campusFilter),
    [data.students, campusFilter]
  );

  const activeStudents = useMemo(
    () => scopedStudents.filter((s) => s.status === 'AKTIF'),
    [scopedStudents]
  );

  const scopedStudentIds = useMemo(
    () => new Set(scopedStudents.map((s) => s.id)),
    [scopedStudents]
  );

  const stats = useMemo(() => {
    const semBase = data.baselineAssessments.filter(
      (b) => b.semesterId === activeSemesterId && scopedStudentIds.has(b.studentId)
    );
    const generalBase = semBase.filter((b) => b.scaleType === 'UMUM' && b.normalizedValue);
    const btqBase = semBase.filter((b) => b.scaleType === 'BTQ' && b.normalizedValue);

    const generalDist = { BB: 0, MB: 0, BSH: 0, BSB: 0 };
    generalBase.forEach((b) => {
      if (b.normalizedValue in generalDist) {
        generalDist[b.normalizedValue as keyof typeof generalDist]++;
      }
    });

    const btqDist = { MAQBUL: 0, JAYYID: 0, 'J. JIDDAN': 0, MUMTAZ: 0 };
    btqBase.forEach((b) => {
      if (b.normalizedValue in btqDist) {
        btqDist[b.normalizedValue as keyof typeof btqDist]++;
      }
    });

    const semReports = data.semesterReports.filter(
      (r) => r.semesterId === activeSemesterId && scopedStudentIds.has(r.studentId)
    );
    const narrativeCount = semReports.filter((r) => r.narrative.trim().length > 0).length;
    const pendingApproval = semReports.filter(
      (r) => r.status === 'REVIEW_GURU' || r.status === 'REVIEW_KEPSEK'
    ).length;
    const publishedCount = semReports.filter((r) => r.status === 'PUBLISHED').length;

    // Hadir hari ini
    const mergedAtt = getMergedAttendanceRecords(data);
    const activeIds = new Set(activeStudents.map((s) => s.id));
    const todayAtt = mergedAtt.filter((r) => r.date === today && activeIds.has(r.studentId));
    const hadirToday = todayAtt.filter((r) => r.status === 'HADIR').length;

    // Laporan belum diisi hari ini (murid aktif tanpa laporan harian/observasi hari ini)
    const reportedTodayIds = new Set<string>();
    data.dailyReports
      .filter((dr) => dr.date === today && activeIds.has(dr.studentId))
      .forEach((dr) => {
        const hasContent =
          Boolean(dr.learningActivity?.trim()) ||
          Boolean(dr.worshipActivity?.trim()) ||
          Boolean(dr.behavior?.trim()) ||
          Boolean(dr.teacherNotes?.trim());
        if (hasContent) reportedTodayIds.add(dr.studentId);
      });
    data.observations
      .filter((o) => (o.observedAt || o.createdAt).slice(0, 10) === today && activeIds.has(o.studentId))
      .forEach((o) => reportedTodayIds.add(o.studentId));
    const missingDailyReports = activeStudents.filter((s) => !reportedTodayIds.has(s.id)).length;

    // Pendaftar baru SPMB
    const spmb = data.spmbSummary;
    const newApplicants = spmb
      ? campusFilter === 'ALL'
        ? spmb.newCount
        : spmb.byCampus[campusFilter]?.newCount ?? 0
      : null;

    const domainChart = data.domains
      .filter((d) => d.scaleType === 'UMUM')
      .map((dom) => {
        const indIds = new Set(
          data.indicators.filter((i) => i.domainId === dom.id).map((i) => i.id)
        );
        const rows = generalBase.filter((b) => indIds.has(b.indicatorId));
        return {
          code: dom.code,
          name: `${dom.code}. ${dom.name}`,
          BSB: rows.filter((r) => r.normalizedValue === 'BSB').length,
          BSH: rows.filter((r) => r.normalizedValue === 'BSH').length,
          MB: rows.filter((r) => r.normalizedValue === 'MB').length,
          BB: rows.filter((r) => r.normalizedValue === 'BB').length,
        };
      });

    const completionPct = scopedStudents.length
      ? Math.round((narrativeCount / scopedStudents.length) * 100)
      : 0;

    const anomalyCount = semBase.filter((b) => Boolean(b.warningFlag)).length;

    return {
      generalDist,
      btqDist,
      btqTotal: btqBase.length,
      btqPie: [
        { name: 'Mumtaz', value: btqDist.MUMTAZ, color: '#123D30' },
        { name: 'J. Jiddan', value: btqDist['J. JIDDAN'], color: '#1E467A' },
        { name: 'Jayyid', value: btqDist.JAYYID, color: '#1B5E6B' },
        { name: 'Maqbul', value: btqDist.MAQBUL, color: '#A9684A' },
      ].filter((x) => x.value > 0),
      domainChart,
      narrativeCount,
      completionPct,
      pendingApproval,
      publishedCount,
      anomalyCount,
      hadirToday,
      recordedAttToday: todayAtt.length,
      missingDailyReports,
      reportedTodayCount: reportedTodayIds.size,
      newApplicants,
    };
  }, [data, activeSemesterId, scopedStudentIds, activeStudents, scopedStudents.length, today, campusFilter]);

  if (isParent) {
    return (
      <ParentHomeView
        data={data}
        activeSemesterId={activeSemesterId}
        onRefresh={onRefresh}
        onOpenReport={(id) => onNavigate('raport', id)}
        onOpenSpp={(id) => onNavigate('spp', id)}
      />
    );
  }

  if (isBendahara) {
    const spp = data.sppSummary;
    const invoices = data.sppInvoices ?? [];
    return (
      <div className="space-y-6 fade-in">
        <PageHeader
          title="Beranda Bendahara"
          subtitle="Pantau tagihan SPP, verifikasi bukti transfer masuk, dan rekap tunggakan kedua kampus. Akses dibatasi khusus modul keuangan."
          actions={
            <Button onClick={() => onNavigate('spp')}>
              <Wallet className="w-4 h-4" />
              <span>Buka Keuangan &amp; SPP</span>
            </Button>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          <div className="card-elevate rounded-xl">
            <MetricBlock
              label="Menunggu Verifikasi"
              value={spp?.tableReady ? spp.pendingVerificationCount : '—'}
              meta="Bukti transfer masuk"
            />
          </div>
          <div className="card-elevate rounded-xl">
            <MetricBlock
              label="Total Tunggakan"
              value={spp?.tableReady ? formatRupiah(spp.totalArrearsAmount) : '—'}
              meta={spp?.tableReady ? `${spp.overdueCount} lewat jatuh tempo` : 'Belum aktif'}
            />
          </div>
          <div className="card-elevate rounded-xl">
            <MetricBlock
              label="Sudah Lunas"
              value={spp?.tableReady ? formatRupiah(spp.totalPaidAmount) : '—'}
              meta={spp?.tableReady ? `${spp.paidCount} tagihan terverifikasi` : 'Belum aktif'}
            />
          </div>
          <div className="card-elevate rounded-xl">
            <MetricBlock
              label="Total Tagihan"
              value={spp?.tableReady ? formatRupiah(spp.totalBilledAmount) : '—'}
              meta="Semua periode aktif"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {CAMPUS_OPTIONS.map((c) => {
            const rows = invoices.filter(
              (i) => i.campus === c.value && i.status !== 'DIBATALKAN'
            );
            const arrears = rows
              .filter((i) => i.status !== 'LUNAS')
              .reduce((acc, i) => acc + i.amount, 0);
            const paid = rows
              .filter((i) => i.status === 'LUNAS')
              .reduce((acc, i) => acc + i.amount, 0);
            const overdue = rows.filter((i) => isInvoiceOverdue(i, today)).length;
            return (
              <div key={c.value} className="card-surface p-5 space-y-2">
                <div className="text-xs font-medium text-[#0A6275]">{c.shortLabel}</div>
                <div className="font-display text-lg font-semibold text-[#123D30]">
                  {c.label}
                </div>
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#ECE5D4] text-sm">
                  <div>
                    <div className="text-[11px] text-[#647068]">Tunggakan</div>
                    <strong className="text-[#991B1B]">{formatRupiah(arrears)}</strong>
                    <div className="text-[11px] text-[#647068]">{overdue} terlambat</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#647068]">Terbayar</div>
                    <strong className="text-[#166534]">{formatRupiah(paid)}</strong>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (isAdminSpmb) {
    const spmb = data.spmbSummary;
    return (
      <div className="space-y-6 fade-in">
        <PageHeader
          title="Beranda Admin SPMB"
          subtitle="Pantau pendaftar murid baru dari kedua kampus. Akses dibatasi khusus untuk pengelolaan pendaftaran SPMB."
          actions={
            <Button onClick={() => onNavigate('spmb')}>
              <UserPlus className="w-4 h-4" />
              <span>Buka Daftar Pendaftar</span>
            </Button>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          <div className="card-elevate rounded-xl">
            <MetricBlock
              label="Pendaftar Baru"
              value={spmb?.tableReady ? spmb.newCount : '—'}
              meta="Menunggu verifikasi"
            />
          </div>
          <div className="card-elevate rounded-xl">
            <MetricBlock
              label="Total Pendaftar"
              value={spmb?.tableReady ? spmb.totalCount : '—'}
              meta="Semua status"
            />
          </div>
          <div className="card-elevate rounded-xl">
            <MetricBlock
              label="Tahap Observasi"
              value={spmb?.tableReady ? spmb.observationCount : '—'}
              meta="Terjadwal observasi"
            />
          </div>
          <div className="card-elevate rounded-xl">
            <MetricBlock
              label="Diterima / Murid"
              value={spmb?.tableReady ? spmb.acceptedCount : '—'}
              meta="Siap daftar ulang"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {CAMPUS_OPTIONS.map((c) => {
            const info = spmb?.byCampus[c.value] ?? { newCount: 0, totalCount: 0 };
            return (
              <div key={c.value} className="card-surface p-5 space-y-2">
                <div className="text-xs font-medium text-[#0A6275]">{c.shortLabel}</div>
                <div className="font-display text-lg font-semibold text-[#123D30]">
                  {c.label}
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-[#ECE5D4] text-sm">
                  <span className="text-[#4B5850]">
                    Baru: <strong className="text-[#123D30]">{info.newCount}</strong>
                  </span>
                  <span className="text-[#4B5850]">
                    Total: <strong className="text-[#123D30]">{info.totalCount}</strong>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 fade-in">
      {/* Compact Hero Banner */}
      <section className="relative overflow-hidden bg-[#123D30] text-white rounded-2xl border border-[#123D30] shadow-[0_20px_44px_-24px_rgba(11,41,32,0.52)]">
        {!heroImgFailed && (
          <img
            src={NUSANTARA_IMAGES.campusHero}
            alt="Paviliun pendidikan Modern Islamic Nusantara"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-40"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B2920]/96 via-[#123D30]/88 to-[#123D30]/62" />
        <div className="absolute inset-0 bg-nusantara-dark opacity-50" />

        <div className="relative z-10 p-5 sm:p-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4 min-w-0">
              <div className="hidden sm:flex bg-white rounded-2xl p-2 shrink-0 shadow-sm border border-[#C5A568]/40">
                <SafeLogo
                  src={data.school.logoUrl}
                  alt={data.school.name}
                  className="w-14 h-14 object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-[#DFCFA8] font-medium tracking-wide">
                  {BRAND_POSITIONING} · {activeSem?.name ?? 'Semester Aktif'} · TA{' '}
                  {activeYear?.name ?? '2025/2026'}
                </div>
                <h1 className="mt-1 font-display text-2xl sm:text-[32px] font-semibold leading-tight text-white">
                  {data.school.name}
                </h1>
                <p className="mt-1 font-display italic text-sm text-[#E6D4AA]">
                  &ldquo;{BRAND_STATEMENT}&rdquo;
                </p>
                <div className="mt-1.5 text-xs text-[#CBD8D0]">
                  Kepala Sekolah:{' '}
                  <span className="font-semibold text-white">
                    {data.school.principalName || DEFAULT_PRINCIPAL_NAME}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                onClick={() => onNavigate('presensi')}
                className="bg-white/10 text-white border-white/25 hover:bg-white/20"
              >
                <CalendarCheck2 className="w-4 h-4" />
                <span>Presensi</span>
              </Button>
              <Button
                variant="secondary"
                onClick={() => onNavigate('pembelajaran')}
                className="bg-white/10 text-white border-white/25 hover:bg-white/20"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>Pembelajaran</span>
              </Button>
              <Button variant="gold" onClick={() => onNavigate('raport')}>
                <FileText className="w-4 h-4" />
                <span>Raport</span>
              </Button>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 max-w-md">
              <span className="text-xs text-[#CBD8D0] whitespace-nowrap">
                Kelengkapan narasi raport
              </span>
              <div className="flex-1 h-1.5 bg-white/15 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#C5A568] rounded-full transition-all duration-300"
                  style={{ width: `${stats.completionPct}%` }}
                />
              </div>
              <span className="font-mono text-xs font-semibold text-white tabular-nums">
                {stats.completionPct}%
              </span>
            </div>
            <div className="text-xs text-[#CBD8D0]">
              {stats.narrativeCount} dari {scopedStudents.length} murid memiliki narasi guru
            </div>
          </div>
        </div>
      </section>

      <PreTeachingAttendanceBanner
        data={data}
        onOpenAttendance={() => onNavigate('presensi')}
      />

      {/* Campus Filter for Beranda */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-medium text-[#5B6860]">
          Ringkasan harian ({formatDateId(today)})
        </div>
        <div className="flex flex-wrap gap-1.5">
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
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                campusFilter === code
                  ? 'bg-[#123D30] text-white border-[#123D30]'
                  : 'bg-white text-[#4B5850] border-[#DFD6C3] hover:bg-[#FAF8F3]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Core Beranda KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        <button
          type="button"
          onClick={() => onNavigate('presensi')}
          className="card-elevate rounded-xl text-left cursor-pointer"
        >
          <MetricBlock
            label="Hadir Hari Ini"
            value={stats.hadirToday}
            meta={
              stats.recordedAttToday > 0
                ? `${stats.recordedAttToday} tercatat dari ${activeStudents.length} murid`
                : `Dari ${activeStudents.length} murid aktif`
            }
          />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('daily')}
          className="card-elevate rounded-xl text-left cursor-pointer"
        >
          <MetricBlock
            label="Laporan Belum Diisi"
            value={stats.missingDailyReports}
            meta={`${stats.reportedTodayCount} murid sudah terisi hari ini`}
          />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('raport')}
          className="card-elevate rounded-xl text-left cursor-pointer"
        >
          <MetricBlock
            label="Raport Menunggu Pengesahan"
            value={stats.pendingApproval}
            meta={`${stats.publishedCount} raport sudah diterbitkan`}
          />
        </button>

        <button
          type="button"
          onClick={() => (canSeeSpmb ? onNavigate('spmb') : undefined)}
          className={`card-elevate rounded-xl text-left ${canSeeSpmb ? 'cursor-pointer' : 'cursor-default'}`}
        >
          <MetricBlock
            label="Pendaftar Baru"
            value={
              canSeeSpmb
                ? data.spmbSummary?.tableReady
                  ? stats.newApplicants ?? 0
                  : '—'
                : '—'
            }
            meta={
              canSeeSpmb
                ? data.spmbSummary?.tableReady
                  ? 'Menunggu verifikasi SPMB'
                  : 'Migrasi 004 belum aktif'
                : 'Khusus Admin SPMB / Kepsek'
            }
          />
        </button>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 card-surface p-4 sm:p-6 flex flex-col min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-base sm:text-lg font-semibold text-[#123D30]">
                Distribusi Capaian Skala Umum per Domain
              </h2>
              <p className="text-xs text-[#647068] mt-0.5">
                Domain A, B, C, D, E, dan G (BB · MB · BSH · BSB) — terpisah dari Muatan Lokal BTQ
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-[#45534B]">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#123D30]" />BSB</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#267451]" />BSH</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#C5A568]" />MB</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-[#A9684A]" />BB</span>
            </div>
          </div>
          <div className="h-[240px] sm:h-[280px] w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.domainChart} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECE5D4" vertical={false} />
                <XAxis
                  dataKey="code"
                  tick={{ fontSize: 12, fill: '#45534B', fontWeight: 500 }}
                  axisLine={{ stroke: '#DFD6C3' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#7A7465' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F6F1E5' }}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #DFD6C3',
                    borderRadius: '10px',
                    fontSize: '12px',
                    boxShadow: '0 8px 20px -8px rgba(18,61,48,0.18)',
                  }}
                />
                <Bar dataKey="BSB" stackId="a" fill="#123D30" name="BSB" />
                <Bar dataKey="BSH" stackId="a" fill="#267451" name="BSH" />
                <Bar dataKey="MB" stackId="a" fill="#C5A568" name="MB" />
                <Bar dataKey="BB" stackId="a" fill="#A9684A" name="BB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Dedicated BTQ Donut Card */}
        <div className="lg:col-span-4 card-surface p-4 sm:p-6 flex flex-col justify-between min-w-0">
          <div>
            <h2 className="font-display text-base sm:text-lg font-semibold text-[#123D30]">
              Muatan Lokal BTQ
            </h2>
            <p className="text-xs text-[#647068] mt-0.5">
              Domain H · Skala khusus terpisah ({stats.btqTotal} entri nilai)
            </p>
          </div>
          <div className="h-[190px] sm:h-[195px] w-full my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.btqPie}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {stats.btqPie.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #DFD6C3',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-x-3 sm:gap-x-5 gap-y-2 text-xs pt-3 border-t border-[#ECE5D4]">
            {stats.btqPie.map((entry) => (
              <div key={entry.name} className="flex items-center justify-between">
                <span className="text-[#45534B] flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: entry.color }}
                  />
                  {entry.name}
                </span>
                <span className="font-mono font-semibold text-[#1E2B25] tabular-nums">
                  {entry.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Operational Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-surface overflow-hidden min-w-0">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-[#ECE5D4]">
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#123D30]">
                Antrean Raport Semester
              </h2>
              <p className="text-xs text-[#647068]">
                Akses cepat pemeriksaan narasi dan pencetakan raport individual
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('raport')}
              className="text-xs font-semibold text-[#267451] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Lihat semua
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-sm">
              <thead>
                <tr className="bg-[#F6F1E5] text-left text-[11px] font-medium text-[#647068] border-b border-[#ECE5D4]">
                  <th className="px-4 sm:px-6 py-3">Peserta Didik</th>
                  <th className="px-4 py-3">Kelas &amp; Kampus</th>
                  <th className="px-4 py-3">Narasi</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 sm:px-6 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EADF]">
                {scopedStudents.slice(0, 7).map((stu) => {
                  const cls = data.classes.find((c) => c.id === stu.classId);
                  const rep = data.semesterReports.find(
                    (r) => r.studentId === stu.id && r.semesterId === activeSemesterId
                  );
                  return (
                    <tr key={stu.id} className="hover:bg-[#FAF7F0] transition-colors">
                      <td className="px-4 sm:px-6 py-3 font-medium text-[#1E2B25]">
                        {stu.fullName}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#647068] whitespace-nowrap">
                        <div>{cls?.name ?? '—'}</div>
                        <div className="text-[10px] text-[#0A6275] font-medium">
                          {getCampusShortLabel(stu.campus)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#45534B] whitespace-nowrap">
                        {rep?.narrative ? 'Terisi' : 'Belum diisi'}
                      </td>
                      <td className="px-4 py-3">
                        <WorkflowStatusText status={rep?.status ?? 'DRAFT'} />
                      </td>
                      <td className="px-4 sm:px-6 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onNavigate('raport', stu.id)}
                          className="text-xs font-semibold text-[#123D30] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          Buka
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 card-surface p-4 sm:p-6 flex flex-col justify-between space-y-6 min-w-0">
          <div>
            <h2 className="font-display text-base font-semibold text-[#123D30]">
              Ringkasan Kelas &amp; Validasi Data
            </h2>
            <p className="text-xs text-[#647068] mt-0.5">
              Status rombongan belajar per kampus dan integritas skala penilaian
            </p>
            <div className="mt-5 space-y-3 text-sm">
              {scopedClasses.map((cls) => {
                const count = data.students.filter((s) => s.classId === cls.id).length;
                return (
                  <div
                    key={cls.id}
                    className="flex items-center justify-between py-2 border-b border-[#F0EADF]"
                  >
                    <div className="min-w-0">
                      <div className="text-[#1E2B25] font-medium text-xs truncate">{cls.name}</div>
                      <div className="text-[10px] text-[#0A6275]">
                        {getCampusShortLabel(cls.campus)}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#123D30] tabular-nums shrink-0">
                      {count} murid
                    </span>
                  </div>
                );
              })}
              <div className="flex items-center justify-between py-2 border-b border-[#F0EADF]">
                <span className="text-[#45534B] text-xs">Sel dengan catatan validasi</span>
                <span className="font-mono text-xs font-semibold text-[#A9684A] tabular-nums">
                  {stats.anomalyCount}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-[#45534B] text-xs">Pembaruan terakhir</span>
                <span className="text-xs text-[#647068] tabular-nums">
                  {formatDateId(data.meta.lastUpdated)}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#ECE5D4] flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => onNavigate('indicators')}>
              Audit Indikator
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('excel')}>
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel ALL/AUTO</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('pengaturan')}>
              Pengaturan
            </Button>
          </div>
        </div>
      </div>

      <FivePillarsStrip />
    </div>
  );
}
