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
import { ArrowRight, CalendarCheck2, FileSpreadsheet, ClipboardCheck, FileText } from 'lucide-react';
import type { WorkspaceData } from '../lib/api';
import {
  ATTENDANCE_STATUS_META,
  getLocalToday,
  getMergedAttendanceRecords,
  getStudentAttendanceSummary,
} from '../lib/attendance';
import { DEFAULT_PRINCIPAL_NAME, formatDateId, WORKFLOW_LABELS } from '../lib/constants';
import { PreTeachingAttendanceBanner } from './AttendanceView';
import { Button, MetricBlock, PageHeader, SafeLogo, WorkflowStatusText } from './ui';
import {
  BRAND_POSITIONING,
  BRAND_STATEMENT,
  BRAND_TAGLINE,
  FivePillarsStrip,
  NUSANTARA_IMAGES,
} from './NusantaraMotifs';

interface DashboardViewProps {
  data: WorkspaceData;
  activeSemesterId: string;
  onNavigate: (view: string, studentId?: string) => void;
}

export function DashboardView({
  data,
  activeSemesterId,
  onNavigate,
}: DashboardViewProps) {
  const isParent = data.activeRole === 'ORANG_TUA';
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const stats = useMemo(() => {
    const semBase = data.baselineAssessments.filter(
      (b) => b.semesterId === activeSemesterId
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
      (r) => r.semesterId === activeSemesterId
    );
    const narrativeCount = semReports.filter((r) => r.narrative.trim().length > 0).length;
    const pendingApproval = semReports.filter(
      (r) => r.status === 'REVIEW_GURU' || r.status === 'REVIEW_KEPSEK'
    ).length;
    const publishedCount = semReports.filter((r) => r.status === 'PUBLISHED').length;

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

    const completionPct = data.students.length
      ? Math.round((narrativeCount / data.students.length) * 100)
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
    };
  }, [data, activeSemesterId]);

  const activeSem = data.semesters.find((s) => s.id === activeSemesterId);
  const activeYear = data.academicYears.find((y) => y.id === activeSem?.academicYearId);

  if (isParent) {
    const myChild = data.students[0];
    if (!myChild) {
      return (
        <div className="space-y-6">
          <PageHeader
            title="Portal Orang Tua"
            subtitle="Akun Anda belum terhubung ke profil peserta didik. Silakan hubungi administrator sekolah."
          />
        </div>
      );
    }
    const childRep = data.semesterReports.find(
      (r) => r.studentId === myChild.id && r.semesterId === activeSemesterId
    );
    const childObs = data.observations.filter((o) => o.studentId === myChild.id);
    const childPort = data.portfolios.filter((p) => p.studentId === myChild.id);
    const today = getLocalToday();
    const mergedAtt = getMergedAttendanceRecords(data);
    const todayAtt = mergedAtt.find((r) => r.studentId === myChild.id && r.date === today);
    const attSummary = getStudentAttendanceSummary(mergedAtt, myChild.id, activeSemesterId);
    return (
      <div className="space-y-6 fade-in">
        <section className="relative overflow-hidden rounded-2xl bg-[#123D30] text-white border border-[#123D30] shadow-[0_18px_40px_-24px_rgba(11,41,32,0.5)]">
          {!heroImgFailed && (
            <img
              src={NUSANTARA_IMAGES.campusHero}
              alt="Paviliun pendidikan Haisya Pre School"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-35"
            />
          )}
          <div className="relative z-10 bg-gradient-to-r from-[#0B2920]/94 via-[#123D30]/86 to-[#123D30]/65 p-5 sm:p-9 flex flex-col sm:flex-row sm:items-center justify-between gap-5 sm:gap-6">
            <div>
              <div className="text-xs text-[#DFCFA8] font-medium">
                {data.school.name} · {activeSem?.name ?? ''} · Kepala Sekolah: {data.school.principalName || DEFAULT_PRINCIPAL_NAME}
              </div>
              <h1 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-white">
                Assalamu&apos;alaikum, Wali {myChild.nickname}
              </h1>
              <p className="mt-1.5 text-sm text-[#D6E3DB]">
                Ringkasan perkembangan ananda {myChild.fullName}. {BRAND_TAGLINE}
              </p>
            </div>
            <Button variant="gold" onClick={() => onNavigate('parent-portal', myChild.id)}>
              <span>Buka Parent Portal</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <MetricBlock
            label="Kehadiran Hari Ini"
            value={todayAtt ? ATTENDANCE_STATUS_META[todayAtt.status].label : 'Belum Diabsen'}
            meta={attSummary.totalDays > 0 ? `Semester ini: ${attSummary.percentage}% hadir` : undefined}
          />
          <MetricBlock
            label="Status Raport Semester"
            value={childRep ? WORKFLOW_LABELS[childRep.status] : 'Belum Diterbitkan'}
          />
          <MetricBlock label="Catatan Observasi Harian" value={childObs.length} />
          <MetricBlock label="Dokumentasi Portofolio" value={childPort.length} />
        </div>
        {childRep?.narrative && (
          <div className="card-surface p-7">
            <h2 className="font-display text-lg font-semibold text-[#123D30]">
              Narasi Perkembangan Guru
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#1E2B25] max-w-3xl">
              {childRep.narrative}
            </p>
          </div>
        )}
        <FivePillarsStrip />
      </div>
    );
  }

  return (
    <div className="space-y-7 fade-in">
      {/* Editorial Hero Banner — Modern Islamic Nusantara Pavilion */}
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

        <div className="relative z-10 p-5 sm:p-9">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-7">
            <div className="flex items-start gap-5 min-w-0">
              <div className="hidden sm:flex bg-white rounded-2xl p-2 shrink-0 shadow-sm border border-[#C5A568]/40">
                <SafeLogo
                  src={data.school.logoUrl}
                  alt={data.school.name}
                  className="w-16 h-16 object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-[#DFCFA8] font-medium tracking-wide">
                  {BRAND_POSITIONING} · {activeSem?.name ?? 'Semester Aktif'} · TA {activeYear?.name ?? '2025/2026'}
                </div>
                <div className="mt-1 text-xs text-[#CBD8D0]">
                  Kepala Sekolah:{' '}
                  <span className="font-semibold text-white">
                    {data.school.principalName || DEFAULT_PRINCIPAL_NAME}
                  </span>
                </div>
                <h1 className="mt-1.5 font-display text-2xl sm:text-[34px] font-semibold leading-tight text-white">
                  {data.school.name}
                </h1>
                <p className="mt-1.5 font-display italic text-sm sm:text-[15px] text-[#E6D4AA]">
                  &ldquo;{BRAND_STATEMENT}&rdquo;
                </p>
                <p className="mt-2 text-xs sm:text-sm text-[#D6E3DB] max-w-2xl leading-relaxed">
                  Pantau progres {data.indicators.length} indikator perkembangan peserta didik, kelola observasi harian, tinjau capaian Muatan Lokal BTQ, dan terbitkan raport semester siap cetak A4.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                variant="secondary"
                onClick={() => onNavigate('attendance')}
                className="bg-white/10 text-white border-white/25 hover:bg-white/20"
              >
                <CalendarCheck2 className="w-4 h-4" />
                <span>Absensi Kelas</span>
              </Button>
              <Button
                variant="secondary"
                onClick={() => onNavigate('daily')}
                className="bg-white/10 text-white border-white/25 hover:bg-white/20"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>Observasi Baru</span>
              </Button>
              <Button variant="gold" onClick={() => onNavigate('semester')}>
                <FileText className="w-4 h-4" />
                <span>Raport Semester</span>
              </Button>
            </div>
          </div>

          {/* Completion hairline bar inside hero */}
          <div className="mt-7 pt-5 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 flex-1 max-w-md">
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
              {stats.narrativeCount} dari {data.students.length} siswa telah memiliki narasi guru
            </div>
          </div>
        </div>
      </section>

      <PreTeachingAttendanceBanner
        data={data}
        onOpenAttendance={() => onNavigate('attendance')}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        <div className="card-elevate rounded-xl">
          <MetricBlock
            label="Peserta Didik Aktif"
            value={data.students.filter((s) => s.status === 'AKTIF').length}
            meta={`${data.classes.length} rombongan kelas`}
          />
        </div>
        <div className="card-elevate rounded-xl">
          <MetricBlock
            label="Master Indikator"
            value={data.indicators.length}
            meta={`${data.domains.length} domain asli (A–H)`}
          />
        </div>
        <div className="card-elevate rounded-xl">
          <MetricBlock
            label="Menunggu Pengesahan"
            value={stats.pendingApproval}
            meta={`${stats.publishedCount} raport diterbitkan`}
          />
        </div>
        <div className="card-elevate rounded-xl">
          <MetricBlock
            label="Observasi & Portofolio"
            value={data.observations.length + data.portfolios.length}
            meta={`${data.observations.length} observasi · ${data.portfolios.length} foto`}
          />
        </div>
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
              onClick={() => onNavigate('semester')}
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
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Narasi</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 sm:px-6 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EADF]">
                {data.students.slice(0, 7).map((stu) => {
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
                        {cls?.name ?? '—'}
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
                          onClick={() => onNavigate('semester', stu.id)}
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
              Status rombongan belajar dan integritas skala penilaian asli
            </p>
            <div className="mt-5 space-y-3 text-sm">
              {data.classes.map((cls) => {
                const count = data.students.filter((s) => s.classId === cls.id).length;
                return (
                  <div key={cls.id} className="flex items-center justify-between py-2 border-b border-[#F0EADF]">
                    <span className="text-[#1E2B25] font-medium text-xs">{cls.name}</span>
                    <span className="font-mono text-xs font-semibold text-[#123D30] tabular-nums">
                      {count} siswa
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
            <Button variant="secondary" size="sm" onClick={() => onNavigate('settings')}>
              Koneksi Supabase
            </Button>
          </div>
        </div>
      </div>

      {/* 5 Pillars of Islamic Education Philosophy — Modern Islamic Nusantara */}
      <FivePillarsStrip />
    </div>
  );
}
