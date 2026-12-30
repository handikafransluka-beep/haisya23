import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Printer,
  Sparkles,
  CheckCircle2,
  Send,
  History,
  FileDown,
} from 'lucide-react';
import {
  apiRequest,
  downloadAuthenticatedFile,
  type WorkspaceData,
} from '../lib/api';
import {
  getMergedAttendanceRecords,
  getStudentAttendanceSummary,
} from '../lib/attendance';
import { DEFAULT_PRINCIPAL_NAME, WORKFLOW_LABELS, formatDateId } from '../lib/constants';
import type { ReportWorkflowStatus, SemesterReport } from '../types';
import {
  Banner,
  Button,
  Field,
  Modal,
  PageHeader,
  SafeLogo,
  ScaleValue,
  WorkflowStatusText,
  inputCls,
  selectCls,
} from './ui';
import {
  BRAND_POSITIONING,
  BRAND_STATEMENT,
  BRAND_TAGLINE,
  CoverCornerOrnament,
  NusantaraDivider,
} from './NusantaraMotifs';

interface SemesterReportViewProps {
  data: WorkspaceData;
  activeSemesterId: string;
  initialStudentId?: string;
  onRefresh: () => Promise<void>;
}

function DomainTable({
  domainCode,
  domainName,
  scaleType,
  indicators,
  getVal,
  domainNote,
}: {
  domainCode: string;
  domainName: string;
  scaleType: 'UMUM' | 'BTQ';
  indicators: { id: string; code: string; title: string; subdomainName: string }[];
  getVal: (indId: string) => string;
  domainNote?: string;
}) {
  return (
    <div className="mb-6 avoid-break">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b-2 border-[#123D30] pb-1.5 mb-2">
        <h3 className="font-display text-sm sm:text-base font-semibold text-[#123D30]">
          {domainCode}. {domainName}
        </h3>
        <span className="font-mono text-[10px] text-[#5B6860] uppercase">
          Skala: {scaleType === 'BTQ' ? 'BTQ (Maqbul – Mumtaz)' : 'Umum (BB – BSB)'}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] print:min-w-0 text-[11px] border-collapse">
          <thead>
            <tr className="bg-[#F3F0E8] text-left text-[#1E2B25]">
              <th className="border border-[#D4CBB7] px-2.5 py-1.5 w-14">Kode</th>
              <th className="border border-[#D4CBB7] px-2.5 py-1.5">Indikator Perkembangan</th>
              <th className="border border-[#D4CBB7] px-2.5 py-1.5 w-32">Subdomain</th>
              <th className="border border-[#D4CBB7] px-2.5 py-1.5 w-24 text-center">Capaian</th>
            </tr>
          </thead>
          <tbody>
            {indicators.map((ind) => (
              <tr key={ind.id}>
                <td className="border border-[#DFD6C3] px-2.5 py-1 font-mono text-[10px] text-[#123D30]">
                  {ind.code}
                </td>
                <td className="border border-[#DFD6C3] px-2.5 py-1 text-[#1E2B25]">
                  {ind.title}
                </td>
                <td className="border border-[#DFD6C3] px-2.5 py-1 text-[10px] text-[#5B6860]">
                  {ind.subdomainName}
                </td>
                <td className="border border-[#DFD6C3] px-2 py-1 text-center">
                  <ScaleValue value={getVal(ind.id)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {domainNote && (
        <div className="mt-1.5 text-[11px] text-[#4B5850] bg-[#FAF9F5] border border-[#ECE5D4] px-3 py-1.5 rounded">
          <strong>Catatan guru:</strong> {domainNote}
        </div>
      )}
    </div>
  );
}

function ReportFooter({
  schoolName,
  studentName,
  pageNo,
  totalPages = 11,
}: {
  schoolName: string;
  studentName: string;
  pageNo: number;
  totalPages?: number;
}) {
  return (
    <div className="mt-8 sm:mt-0 sm:absolute sm:bottom-6 sm:left-11 sm:right-11 print:absolute print:bottom-6 print:left-11 print:right-11 pt-2 border-t border-[#DFD6C3] flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#7A8780]">
      <span className="truncate">{schoolName} · Raport Peserta Didik</span>
      <span className="hidden sm:inline truncate max-w-[220px]">{studentName}</span>
      <span className="font-mono tabular-nums whitespace-nowrap">
        Halaman {pageNo} / {totalPages}
      </span>
    </div>
  );
}

export function SemesterReportView({
  data,
  activeSemesterId,
  initialStudentId,
  onRefresh,
}: SemesterReportViewProps) {
  const [selectedStudentId, setSelectedStudentId] = useState(
    initialStudentId && data.students.some((s) => s.id === initialStudentId)
      ? initialStudentId
      : data.students[0]?.id ?? ''
  );
  const [mode, setMode] = useState<'editor' | 'preview'>('editor');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [narrative, setNarrative] = useState('');
  const [homeRec, setHomeRec] = useState('');
  const [localSavedReport, setLocalSavedReport] = useState<SemesterReport | null>(null);
  const [confirmReplaceAi, setConfirmReplaceAi] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [transitionNote, setTransitionNote] = useState('');
  const loadedContextRef = useRef<string>('');

  useEffect(() => {
    if (initialStudentId && data.students.some((s) => s.id === initialStudentId)) {
      setSelectedStudentId(initialStudentId);
    }
  }, [initialStudentId, data.students]);

  const student = data.students.find((s) => s.id === selectedStudentId);
  const cls = data.classes.find((c) => c.id === student?.classId);
  const sem = data.semesters.find((s) => s.id === activeSemesterId);
  const ay = data.academicYears.find((y) => y.id === sem?.academicYearId);
  const teacher = data.teachers.find((t) => t.id === cls?.homeroomTeacherId);
  const serverReport = data.semesterReports.find(
    (r) => r.studentId === selectedStudentId && r.semesterId === activeSemesterId
  );
  const report =
    localSavedReport &&
    localSavedReport.studentId === selectedStudentId &&
    localSavedReport.semesterId === activeSemesterId &&
    (!serverReport || (localSavedReport.updatedAt || '') >= (serverReport.updatedAt || ''))
      ? localSavedReport
      : serverReport;

  const isDirty =
    narrative !== (report?.narrative ?? '') ||
    homeRec !== (report?.homeRecommendation ?? '');
  const isDirtyRef = useRef(false);
  isDirtyRef.current = isDirty;

  useEffect(() => {
    const contextKey = `${selectedStudentId}:${activeSemesterId}`;
    const switchingContext = loadedContextRef.current !== contextKey;
    if (switchingContext) {
      loadedContextRef.current = contextKey;
      setLocalSavedReport(null);
      setConfirmReplaceAi(false);
      setNarrative(serverReport?.narrative ?? '');
      setHomeRec(serverReport?.homeRecommendation ?? '');
      return;
    }
    if (!isDirtyRef.current) {
      setNarrative(report?.narrative ?? '');
      setHomeRec(report?.homeRecommendation ?? '');
    }
  }, [selectedStudentId, activeSemesterId, serverReport?.id, serverReport?.updatedAt, report?.narrative, report?.homeRecommendation]);

  const canEdit =
    data.activeRole === 'SUPER_ADMIN' ||
    data.activeRole === 'KEPALA_SEKOLAH' ||
    data.activeRole === 'GURU_KELAS';
  const canApprove =
    data.activeRole === 'SUPER_ADMIN' || data.activeRole === 'KEPALA_SEKOLAH';
  const isAiLocked =
    !canApprove && (report?.status === 'APPROVED' || report?.status === 'PUBLISHED');

  const getVal = (indicatorId: string) => {
    const base = data.baselineAssessments.find(
      (b) =>
        b.studentId === selectedStudentId &&
        b.semesterId === activeSemesterId &&
        b.indicatorId === indicatorId
    );
    return base?.normalizedValue ?? '';
  };

  const getDomainRows = (domainCode: string) => {
    const dom = data.domains.find((d) => d.code === domainCode);
    if (!dom) return [];
    return data.indicators
      .filter((i) => i.domainId === dom.id && i.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((i) => ({
        id: i.id,
        code: i.code,
        title: i.title,
        subdomainName: data.subdomains.find((s) => s.id === i.subdomainId)?.name ?? '',
      }));
  };

  const studentPortfolio = useMemo(
    () =>
      data.portfolios.filter(
        (p) => p.studentId === selectedStudentId && p.semesterId === activeSemesterId
      ),
    [data.portfolios, selectedStudentId, activeSemesterId]
  );

  const attendanceSummary = useMemo(() => {
    const merged = getMergedAttendanceRecords(data);
    return getStudentAttendanceSummary(merged, selectedStudentId, activeSemesterId);
  }, [data, selectedStudentId, activeSemesterId]);

  const handleGenerateAi = async (skipConfirm = false) => {
    if (!student || isAiLocked) return;
    if (!skipConfirm && narrative.trim().length > 0) {
      setConfirmReplaceAi(true);
      return;
    }
    setConfirmReplaceAi(false);
    setAiLoading(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        narrative: string;
        homeRecommendation: string;
        saved?: boolean;
        savedAt?: string;
        report?: SemesterReport;
        contextStats?: {
          indicators: number;
          btq: number;
          observations: number;
          hafalan: number;
          daily: number;
        };
      }>('/api/ai/generate-narrative', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id,
          semesterId: activeSemesterId,
        }),
      });
      if (res.report) {
        setLocalSavedReport(res.report);
      }
      setNarrative(res.narrative);
      setHomeRec(res.homeRecommendation ?? '');
      const stats = res.contextStats;
      const sourceCount = stats
        ? stats.indicators + stats.btq + stats.observations + stats.hafalan + stats.daily
        : 0;
      const statsText = sourceCount > 0 ? ` dari ${sourceCount} data aktual ananda` : '';
      setBanner({
        type: 'success',
        msg: res.saved
          ? `Draf narasi berhasil disusun${statsText} dan langsung tersimpan di Supabase. Silakan periksa, sunting bila perlu, lalu ajukan review.`
          : `Draf narasi berhasil disusun${statsText}. Silakan tekan Simpan Draf untuk menyimpan ke database.`,
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menyusun narasi AI.',
      });
    } finally {
      setAiLoading(false);
    }
  };

  const handleSave = async (transitionTo?: ReportWorkflowStatus) => {
    if (!student) return;
    setSaving(true);
    setBanner(null);
    try {
      const saved = await apiRequest<SemesterReport>(`/api/semester-reports/${student.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          semesterId: activeSemesterId,
          narrative,
          homeRecommendation: homeRec,
          transitionTo,
          note: transitionNote,
        }),
      });
      setLocalSavedReport(saved);
      setNarrative(saved.narrative);
      setHomeRec(saved.homeRecommendation);
      setTransitionNote('');
      setBanner({
        type: 'success',
        msg: transitionTo
          ? `Status raport diperbarui ke ${WORKFLOW_LABELS[transitionTo]} dan tersimpan di Supabase.`
          : 'Narasi dan rekomendasi raport berhasil disimpan ke Supabase.',
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menyimpan raport.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAcknowledge = async () => {
    if (!report) return;
    try {
      await apiRequest(`/api/semester-reports/${report.id}/acknowledge`, {
        method: 'POST',
      });
      setBanner({
        type: 'success',
        msg: 'Konfirmasi penerimaan raport telah tercatat.',
      });
      await onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal mengonfirmasi.',
      });
    }
  };

  if (!student) {
    return (
      <PageHeader
        title="Raport Semester"
        subtitle="Belum ada peserta didik yang tersedia pada akun Anda."
      />
    );
  }

  return (
    <div className="space-y-6 fade-in">
      {/* Control Chrome (Hidden when printing) */}
      <div className="no-print space-y-5">
        <PageHeader
          title="Raport Semester Individual"
          subtitle="Workflow pengesahan bertahap, generator narasi berbasis AI, dan layout cetak A4 portrait 11 halaman."
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  downloadAuthenticatedFile(
                    `/api/excel/export?semesterId=${encodeURIComponent(activeSemesterId)}`,
                    'Master_WebApp_Raport_Haisya.xlsx'
                  )
                }
              >
                <FileDown className="w-4 h-4" />
                <span>Export Excel</span>
              </Button>
              <Button
                onClick={() => {
                  setMode('preview');
                  setTimeout(() => window.print(), 250);
                }}
              >
                <Printer className="w-4 h-4" />
                <span>Cetak / Unduh PDF A4</span>
              </Button>
            </>
          }
        />

        {banner && (
          <Banner type={banner.type} message={banner.msg} onDismiss={() => setBanner(null)} />
        )}

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white rounded-xl border border-[#DFD6C3] p-3.5 sm:p-4">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3">
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className={`${selectCls} w-full sm:w-auto sm:min-w-[250px]`}
            >
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
            <div className="text-xs text-[#5B6860] flex items-center gap-2">
              <span>Status:</span>
              <WorkflowStatusText status={report?.status ?? 'DRAFT'} />
              <span className="text-[#9BA59F]">·</span>
              <span className="font-mono tabular-nums">v{report?.version ?? 1}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-1 sm:flex-none items-center gap-1 p-1 bg-[#F2EBDC] rounded-lg">
              <button
                type="button"
                onClick={() => setMode('editor')}
                className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  mode === 'editor' ? 'bg-white text-[#123D30] shadow-xs' : 'text-[#5B6860]'
                }`}
              >
                Editor &amp; Narasi
              </button>
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  mode === 'preview' ? 'bg-white text-[#123D30] shadow-xs' : 'text-[#5B6860]'
                }`}
              >
                Preview A4 (11 Hal.)
              </button>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setHistoryOpen(true)}
            >
              <History className="w-4 h-4" />
              <span>Riwayat</span>
            </Button>
          </div>
        </div>

        {/* Editor & Narrative Panel */}
        {mode === 'editor' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 bg-white rounded-xl border border-[#DFD6C3] p-4 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F2EBDC]">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#123D30]">
                    Narasi Perkembangan Individual
                  </h2>
                  <p className="text-xs text-[#6B766F]">
                    Guru wajib memeriksa dan menyetujui narasi sebelum raport diterbitkan.
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                    {isDirty ? (
                      <span className="font-medium text-[#B45309]">
                        Perubahan belum disimpan ke database
                      </span>
                    ) : report?.updatedAt ? (
                      <span className="font-medium text-[#1D5C40]">
                        Tersimpan di Supabase · {formatDateId(report.updatedAt)}
                      </span>
                    ) : (
                      <span className="text-[#7A8780]">Belum ada draf tersimpan</span>
                    )}
                    {report?.sourceNarrativeOriginal && (
                      <span className="text-[#6B766F]">· Draf AI awal tercatat</span>
                    )}
                  </div>
                </div>
                {canEdit && (
                  <Button
                    variant="gold"
                    size="sm"
                    disabled={aiLoading || isAiLocked}
                    title={
                      isAiLocked
                        ? 'Raport sudah disahkan/diterbitkan dan tidak dapat ditimpa langsung.'
                        : 'Susun draf narasi dari data aktual ananda dan simpan otomatis ke Supabase'
                    }
                    onClick={() => handleGenerateAi(false)}
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{aiLoading ? 'Menyusun & Menyimpan...' : 'Susun Narasi AI'}</span>
                  </Button>
                )}
              </div>

              {confirmReplaceAi && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-[#E6D4AA] bg-[#FAF4E4] px-4 py-3 text-xs text-[#5B4514]">
                  <span>
                    Draf narasi saat ini akan diganti dengan susunan AI baru dan langsung disimpan ke Supabase. Lanjutkan?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setConfirmReplaceAi(false)}
                    >
                      Batal
                    </Button>
                    <Button
                      variant="gold"
                      size="sm"
                      disabled={aiLoading}
                      onClick={() => handleGenerateAi(true)}
                    >
                      Ya, Susun &amp; Simpan
                    </Button>
                  </div>
                </div>
              )}

              <Field label="Narasi Perkembangan Semester">
                <textarea
                  rows={8}
                  disabled={!canEdit}
                  className={`${inputCls} leading-relaxed`}
                  value={narrative}
                  onChange={(e) => setNarrative(e.target.value)}
                  placeholder="Tuliskan narasi perkembangan individual peserta didik atau gunakan tombol Susun Narasi AI berbasis data aktual anak..."
                />
              </Field>

              <Field label="Rekomendasi Stimulasi di Rumah">
                <textarea
                  rows={4}
                  disabled={!canEdit}
                  className={`${inputCls} leading-relaxed`}
                  value={homeRec}
                  onChange={(e) => setHomeRec(e.target.value)}
                  placeholder="Saran aktivitas positif dan praktis yang dapat dilakukan orang tua di rumah..."
                />
              </Field>

              {canEdit && (
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 pt-3 border-t border-[#F2EBDC]">
                  <input
                    className={`${inputCls} w-full sm:max-w-xs text-xs`}
                    placeholder="Catatan review / pengesahan (opsional)"
                    value={transitionNote}
                    onChange={(e) => setTransitionNote(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      disabled={saving}
                      onClick={() => handleSave()}
                    >
                      Simpan Draf
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={saving}
                      onClick={() => handleSave('REVIEW_KEPSEK')}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Ajukan Review Kepsek</span>
                    </Button>
                    {canApprove && (
                      <>
                        <Button
                          variant="secondary"
                          disabled={saving}
                          onClick={() => handleSave('APPROVED')}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Sahkan</span>
                        </Button>
                        <Button
                          disabled={saving}
                          onClick={() => handleSave('PUBLISHED')}
                        >
                          Terbitkan Raport
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {data.activeRole === 'ORANG_TUA' && report && (
                <div className="pt-3 border-t border-[#F2EBDC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs text-[#5B6860]">
                    {report.parentAcknowledgedAt
                      ? `Dikonfirmasi pada ${formatDateId(report.parentAcknowledgedAt)}`
                      : 'Konfirmasi bahwa Anda telah membaca raport ananda.'}
                  </span>
                  {!report.parentAcknowledgedAt && (
                    <Button size="sm" onClick={handleAcknowledge}>
                      Konfirmasi Terima Raport
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Workflow Status Sidebar */}
            <div className="lg:col-span-4 bg-white rounded-xl border border-[#DFD6C3] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-[#123D30]">
                Tahapan Persetujuan Raport
              </h3>
              <ol className="space-y-3 text-xs">
                {(['DRAFT', 'REVIEW_GURU', 'REVIEW_KEPSEK', 'APPROVED', 'PUBLISHED'] as const).map(
                  (step, idx) => {
                    const order = ['DRAFT', 'REVIEW_GURU', 'REVIEW_KEPSEK', 'APPROVED', 'PUBLISHED'];
                    const currIdx = order.indexOf(report?.status ?? 'DRAFT');
                    const done = idx <= currIdx;
                    return (
                      <li key={step} className="flex items-center gap-3">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold shrink-0 ${
                            done
                              ? 'bg-[#123D30] text-white'
                              : 'bg-[#F2EBDC] text-[#7A8780]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className={done ? 'font-medium text-[#1E2B25]' : 'text-[#8E9A93]'}>
                          {WORKFLOW_LABELS[step]}
                        </span>
                      </li>
                    );
                  }
                )}
              </ol>
              {report?.principalApprovedBy && (
                <div className="pt-3 border-t border-[#F2EBDC] text-xs text-[#5B6860]">
                  <div>Disahkan oleh: <strong>{report.principalApprovedBy}</strong></div>
                  <div className="mt-0.5">{formatDateId(report.principalApprovedAt)}</div>
                </div>
              )}
              {student.specialNote && (
                <div className="pt-3 border-t border-[#F2EBDC] text-xs text-[#B45309]">
                  <strong>Catatan Khusus Data Asli:</strong> {student.specialNote}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* =================================================================
          10-PAGE A4 PORTRAIT PRINT-READY RAPORT PREVIEW
          ================================================================= */}
      <div className={`print-container ${mode === 'preview' ? 'block' : 'hidden print:block'}`}>
        {/* HALAMAN 1: COVER — Modern Islamic Nusantara Heirloom Edition */}
        <section className="report-page report-page-preview cover-frame flex flex-col items-center justify-between text-center relative bg-nusantara-ivory">
          <CoverCornerOrnament position="tl" />
          <CoverCornerOrnament position="tr" />
          <CoverCornerOrnament position="bl" />
          <CoverCornerOrnament position="br" />

          <div className="w-full pt-4 sm:pt-10 relative z-10">
            <div className="text-[11px] tracking-[0.22em] uppercase text-[#A68649] font-semibold">
              {BRAND_POSITIONING}
            </div>
            <NusantaraDivider tone="gold" className="max-w-xs mx-auto mt-3" />
            <div className="mt-3 text-xs tracking-[0.18em] uppercase text-[#123D30] font-semibold">
              Laporan Perkembangan Peserta Didik
            </div>
          </div>

          <div className="flex flex-col items-center my-6 relative z-10 w-full">
            <SafeLogo
              src={data.school.logoUrl}
              alt={data.school.name}
              className="w-32 h-32 sm:w-44 sm:h-44 object-contain mb-4 sm:mb-5"
            />
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#123D30]">
              {data.school.name}
            </h1>
            <p className="text-sm text-[#55635B] mt-1">{data.school.tagline}</p>
            <p className="font-display italic text-[13px] text-[#8C6A2E] mt-3 max-w-md">
              &ldquo;{BRAND_STATEMENT}&rdquo;
            </p>

            <div className="mt-7 sm:mt-9 w-full max-w-md border-[1.5px] border-[#123D30] rounded-xl p-4 sm:p-6 bg-white/95 shadow-[0_6px_20px_-10px_rgba(18,61,48,0.12)]">
              <div className="text-[10px] uppercase tracking-[0.2em] text-[#A68649] font-semibold">
                Nama Peserta Didik
              </div>
              <div className="font-display text-xl sm:text-2xl font-bold text-[#123D30] mt-1.5">
                {student.fullName}
              </div>
              <div className="mt-4 pt-3 border-t border-[#DFD6C3] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#35443C]">
                <div>
                  <div className="text-[#7A7465]">Kelas</div>
                  <div className="font-semibold mt-0.5 text-[#123D30]">{cls?.name ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[#7A7465]">Nomor Induk</div>
                  <div className="font-mono font-semibold mt-0.5 text-[#123D30]">{student.studentNumber}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="w-full pb-2 sm:pb-10 text-sm text-[#35443C] relative z-10">
            <div className="font-semibold text-[#123D30]">
              {sem?.name ?? 'Semester 1 (Ganjil)'} · Tahun Ajaran {ay?.name ?? '2025/2026'}
            </div>
            <div className="text-[11px] text-[#7A7465] mt-1">{BRAND_TAGLINE}</div>
            {data.school.address && (
              <div className="text-xs text-[#647068] mt-1">{data.school.address}</div>
            )}
          </div>
          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={1} />
        </section>

        {/* HALAMAN 2: IDENTITAS */}
        <section className="report-page report-page-preview">
          <div className="border-b-2 border-[#123D30] pb-3 mb-8 flex items-center gap-4">
            <SafeLogo src={data.school.logoUrl} alt={data.school.name} className="w-14 h-14 object-contain" />
            <div>
              <h2 className="font-display text-xl font-bold text-[#123D30]">
                Identitas Peserta Didik &amp; Lembaga
              </h2>
              <p className="text-xs text-[#6B766F]">{data.school.name} · {data.school.institutionIdentity}</p>
            </div>
          </div>

          <div className="space-y-6 text-sm">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#267451] mb-3">
                Data Peserta Didik
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <tbody>
                    {[
                      ['Nama Lengkap', student.fullName],
                      ['Nama Panggilan', student.nickname],
                      ['Nomor Induk Siswa', student.studentNumber],
                      ['Tempat, Tanggal Lahir', `${student.birthPlace || '—'}, ${formatDateId(student.birthDate)}`],
                      ['Jenis Kelamin', student.gender === 'L' ? 'Laki-laki' : student.gender === 'P' ? 'Perempuan' : '—'],
                      ['Kelas / Fase', `${cls?.name ?? '—'} (Fase ${cls?.phase ?? 'Fondasi'})`],
                      ['Nama Orang Tua / Wali', student.parentName || '—'],
                      ['Nomor Kontak Orang Tua', student.parentPhone || '—'],
                      ['Alamat', student.address || '—'],
                    ].map(([k, v]) => (
                      <tr key={k}>
                        <td className="border border-[#DFD6C3] bg-[#FAF9F5] px-3 sm:px-4 py-2 sm:py-2.5 w-32 sm:w-56 font-medium text-[#3B4942]">
                          {k}
                        </td>
                        <td className="border border-[#DFD6C3] px-3 sm:px-4 py-2 sm:py-2.5 text-[#1E2B25] break-words">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#267451] mb-3">
                Data Lembaga Pendidikan
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <tbody>
                    {[
                      ['Nama Lembaga', data.school.name],
                      ['NPSN', data.school.npsn || '—'],
                      ['Alamat Sekolah', data.school.address || '—'],
                      ['Telepon / Email', `${data.school.phone || '—'} · ${data.school.email || '—'}`],
                      ['Kepala Sekolah', data.school.principalName || DEFAULT_PRINCIPAL_NAME],
                      ['Wali Kelas', teacher?.fullName || '—'],
                    ].map(([k, v]) => (
                      <tr key={k}>
                        <td className="border border-[#DFD6C3] bg-[#FAF9F5] px-3 sm:px-4 py-2 sm:py-2.5 w-32 sm:w-56 font-medium text-[#3B4942]">
                          {k}
                        </td>
                        <td className="border border-[#DFD6C3] px-3 sm:px-4 py-2 sm:py-2.5 text-[#1E2B25] break-words">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={2} />
        </section>

        {/* HALAMAN 3: RINGKASAN 7 DOMAIN & SKALA */}
        <section className="report-page report-page-preview">
          <h2 className="font-display text-xl font-bold text-[#123D30] border-b-2 border-[#123D30] pb-2 mb-6">
            Ringkasan Perkembangan 7 Domain &amp; Keterangan Skala
          </h2>
          <div className="overflow-x-auto mb-8">
            <table className="w-full min-w-[480px] print:min-w-0 text-xs border-collapse">
              <thead>
                <tr className="bg-[#123D30] text-white text-left">
                  <th className="px-3 py-2 border border-[#123D30]">Domain Perkembangan</th>
                  <th className="px-3 py-2 border border-[#123D30] w-20 text-center">Skala</th>
                  <th className="px-3 py-2 border border-[#123D30] w-24 text-center">Jml Indikator</th>
                  <th className="px-3 py-2 border border-[#123D30] w-44">Ringkasan Capaian</th>
                </tr>
              </thead>
              <tbody>
                {data.domains.map((dom) => {
                  const rows = getDomainRows(dom.code);
                  const tally: Record<string, number> = {};
                  rows.forEach((r) => {
                    const v = getVal(r.id);
                    if (v) tally[v] = (tally[v] ?? 0) + 1;
                  });
                  return (
                    <tr key={dom.id}>
                      <td className="px-3 py-2 border border-[#DFD6C3] font-medium text-[#1E2B25]">
                        {dom.code}. {dom.name}
                      </td>
                      <td className="px-3 py-2 border border-[#DFD6C3] text-center font-mono text-[10px]">
                        {dom.scaleType}
                      </td>
                      <td className="px-3 py-2 border border-[#DFD6C3] text-center font-mono tabular-nums">
                        {rows.length}
                      </td>
                      <td className="px-3 py-2 border border-[#DFD6C3] text-[11px] text-[#3B4942]">
                        {Object.entries(tally)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(' · ') || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-4">
            {(['UMUM', 'BTQ'] as const).map((st) => (
              <div key={st} className="border border-[#D4CBB7] rounded-lg p-4 bg-[#FAF9F5]">
                <h3 className="text-xs font-semibold text-[#123D30] mb-2">
                  {st === 'UMUM' ? 'Keterangan Skala Umum (A–G)' : 'Keterangan Skala BTQ (H)'}
                </h3>
                <div className="space-y-2 text-[11px]">
                  {data.assessmentScales
                    .filter((s) => s.scaleType === st)
                    .sort((a, b) => a.rank - b.rank)
                    .map((s) => (
                      <div key={s.id} className="flex items-start gap-2">
                        <ScaleValue value={s.code} />
                        <div>
                          <div className="font-semibold text-[#1E2B25]">{s.label}</div>
                          <div className="text-[#5B6860] leading-snug">{s.description}</div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={3} />
        </section>

        {/* HALAMAN 4: DOMAIN A */}
        <section className="report-page report-page-preview">
          <DomainTable
            domainCode="A"
            domainName="Moral dan Nilai Agama"
            scaleType="UMUM"
            indicators={getDomainRows('A')}
            getVal={getVal}
            domainNote={report?.domainNotes?.A}
          />
          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={4} />
        </section>

        {/* HALAMAN 5: DOMAIN B */}
        <section className="report-page report-page-preview">
          <DomainTable
            domainCode="B"
            domainName="Sensori dan Kognitif"
            scaleType="UMUM"
            indicators={getDomainRows('B')}
            getVal={getVal}
            domainNote={report?.domainNotes?.B}
          />
          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={5} />
        </section>

        {/* HALAMAN 6: DOMAIN C */}
        <section className="report-page report-page-preview">
          <DomainTable
            domainCode="C"
            domainName="Fisik Motorik (Motorik Kasar & Halus)"
            scaleType="UMUM"
            indicators={getDomainRows('C')}
            getVal={getVal}
            domainNote={report?.domainNotes?.C}
          />
          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={6} />
        </section>

        {/* HALAMAN 7: DOMAIN D & E */}
        <section className="report-page report-page-preview">
          <DomainTable
            domainCode="D"
            domainName="Bahasa"
            scaleType="UMUM"
            indicators={getDomainRows('D')}
            getVal={getVal}
            domainNote={report?.domainNotes?.D}
          />
          <DomainTable
            domainCode="E"
            domainName="Practical Life Skill dan Kemandirian"
            scaleType="UMUM"
            indicators={getDomainRows('E')}
            getVal={getVal}
            domainNote={report?.domainNotes?.E}
          />
          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={7} />
        </section>

        {/* HALAMAN 8: DOMAIN G & H (BTQ) */}
        <section className="report-page report-page-preview">
          <DomainTable
            domainCode="G"
            domainName="Sosial Emosi"
            scaleType="UMUM"
            indicators={getDomainRows('G')}
            getVal={getVal}
            domainNote={report?.domainNotes?.G}
          />
          <DomainTable
            domainCode="H"
            domainName="Muatan Lokal BTQ"
            scaleType="BTQ"
            indicators={getDomainRows('H')}
            getVal={getVal}
            domainNote={report?.domainNotes?.H}
          />
          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={8} />
        </section>

        {/* HALAMAN 8: PORTOFOLIO */}
        <section className="report-page report-page-preview">
          <h2 className="font-display text-xl font-bold text-[#123D30] border-b-2 border-[#123D30] pb-2 mb-6">
            Portofolio &amp; Dokumentasi Hasil Karya
          </h2>
          {studentPortfolio.length === 0 ? (
            <div className="border border-dashed border-[#D4CBB7] rounded-xl p-12 text-center text-xs text-[#6B766F]">
              Belum ada dokumentasi foto atau hasil karya yang diunggah pada semester ini.
              Dokumentasi dapat ditambahkan melalui menu Learning Portfolio.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-4">
              {studentPortfolio.slice(0, 6).map((p) => (
                <figure key={p.id} className="border border-[#DFD6C3] rounded-lg overflow-hidden avoid-break">
                  <img
                    src={p.fileUrl}
                    alt={p.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-44 object-cover bg-[#F6F1E5]"
                  />
                  <figcaption className="p-3">
                    <div className="text-[10px] text-[#267451] font-medium">
                      {p.category} · {formatDateId(p.date)}
                    </div>
                    <div className="text-xs font-semibold text-[#1E2B25] mt-0.5">{p.title}</div>
                    {p.description && (
                      <p className="text-[11px] text-[#5B6860] mt-1 leading-snug">{p.description}</p>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={9} />
        </section>

        {/* HALAMAN 9: NARASI */}
        <section className="report-page report-page-preview">
          <h2 className="font-display text-xl font-bold text-[#123D30] border-b-2 border-[#123D30] pb-2 mb-6">
            Narasi Perkembangan Individual
          </h2>
          <div className="bg-[#FAF9F5] border border-[#DFD6C3] rounded-xl p-4 sm:p-8 text-sm leading-[1.85] sm:leading-[1.9] text-[#1E2B25] whitespace-pre-line">
            {narrative || 'Narasi perkembangan individual belum dilengkapi untuk semester ini.'}
          </div>
          {student.specialNote && (
            <div className="mt-6 text-xs text-[#5B6860] border border-[#DFD6C3] rounded-lg p-4">
              <strong>Catatan Evaluasi Khusus:</strong> {student.specialNote}
            </div>
          )}
          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={10} />
        </section>

        {/* HALAMAN 10: REKOMENDASI & PENGESAHAN */}
        <section className="report-page report-page-preview flex flex-col justify-between">
          <div className="space-y-6">
            <h2 className="font-display text-xl font-bold text-[#123D30] border-b-2 border-[#123D30] pb-2">
              Rekomendasi Stimulasi, Catatan Orang Tua &amp; Pengesahan
            </h2>

            <div className="border border-[#DFD6C3] rounded-lg p-4">
              <h3 className="text-xs font-semibold text-[#123D30] uppercase tracking-wider mb-2.5">
                Rekapitulasi Kehadiran Semester
              </h3>
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded bg-[#E4F1EA] py-2 border border-[#B8D5C5]/60">
                  <div className="text-[10px] text-[#1D5C40]">Hadir</div>
                  <div className="font-mono font-bold text-[#1D5C40]">
                    {attendanceSummary.hadir} hari
                  </div>
                </div>
                <div className="rounded bg-[#F8EFE0] py-2 border border-[#DFC080]/60">
                  <div className="text-[10px] text-[#8C6226]">Izin</div>
                  <div className="font-mono font-bold text-[#8C6226]">
                    {attendanceSummary.izin} hari
                  </div>
                </div>
                <div className="rounded bg-[#FEF3C7] py-2 border border-[#D97706]/30">
                  <div className="text-[10px] text-[#B45309]">Sakit</div>
                  <div className="font-mono font-bold text-[#B45309]">
                    {attendanceSummary.sakit} hari
                  </div>
                </div>
                <div className="rounded bg-[#F8EAE4] py-2 border border-[#B94A2F]/30">
                  <div className="text-[10px] text-[#8F3E28]">Tanpa Ket.</div>
                  <div className="font-mono font-bold text-[#8F3E28]">
                    {attendanceSummary.alpa} hari
                  </div>
                </div>
              </div>
              {attendanceSummary.totalDays > 0 && (
                <div className="text-[10px] text-[#5B6860] mt-2 text-right">
                  Persentase kehadiran: <strong className="text-[#123D30]">{attendanceSummary.percentage}%</strong> ({attendanceSummary.totalDays} hari efektif tercatat)
                </div>
              )}
            </div>

            <div className="border border-[#DFD6C3] rounded-lg p-5">
              <h3 className="text-xs font-semibold text-[#123D30] uppercase tracking-wider mb-2">
                Rekomendasi Stimulasi di Rumah
              </h3>
              <p className="text-xs leading-relaxed text-[#1E2B25] whitespace-pre-line">
                {homeRec ||
                  'Teruskan pendampingan hangat, komunikasi positif, penguatan adab sehari-hari, serta stimulasi sesuai minat dan kebutuhan ananda di rumah.'}
              </p>
            </div>

            <div className="border border-[#DFD6C3] rounded-lg p-5 min-h-[140px]">
              <h3 className="text-xs font-semibold text-[#123D30] uppercase tracking-wider mb-2">
                Tanggapan &amp; Harapan Orang Tua / Wali
              </h3>
              <p className="text-xs text-[#5B6860]">
                {data.parentFeedback.find((f) => f.studentId === student.id)?.message ??
                  '................................................................................................................................................'}
              </p>
            </div>
          </div>

          <div className="pt-8 sm:pt-0 sm:pb-12">
            <div className="text-center text-xs text-[#3B4942] mb-6">
              Ditetapkan pada: {formatDateId(sem?.reportDate)}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-8 sm:gap-6 text-center text-xs">
              <div>
                <div className="text-[#5B6860]">Orang Tua / Wali</div>
                <div className="h-20" />
                <div className="border-t border-[#1E2B25] pt-1 font-semibold">
                  {student.parentName || '( ........................ )'}
                </div>
              </div>
              <div>
                <div className="text-[#5B6860]">Guru Kelas</div>
                <div className="h-20" />
                <div className="border-t border-[#1E2B25] pt-1 font-semibold">
                  {teacher?.fullName || '( ........................ )'}
                </div>
              </div>
              <div>
                <div className="text-[#5B6860]">Kepala Sekolah</div>
                <div className="h-20" />
                <div className="border-t border-[#1E2B25] pt-1 font-semibold">
                  {data.school.principalName || DEFAULT_PRINCIPAL_NAME}
                </div>
              </div>
            </div>
          </div>

          <ReportFooter schoolName={data.school.name} studentName={student.fullName} pageNo={11} />
        </section>
      </div>

      {/* Approval History Modal */}
      <Modal
        open={historyOpen}
        title="Riwayat Persetujuan & Arsip Versi"
        subtitle={student.fullName}
        onClose={() => setHistoryOpen(false)}
      >
        <div className="space-y-4">
          {report?.approvalHistory && report.approvalHistory.length > 0 ? (
            <div className="divide-y divide-[#F2EBDC]">
              {report.approvalHistory.map((h) => (
                <div key={h.id} className="py-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#123D30]">
                      {h.fromStatus} → {h.toStatus}
                    </span>
                    <span className="text-[#7A8780]">{formatDateId(h.timestamp)}</span>
                  </div>
                  <div className="text-[#4B5850] mt-0.5">
                    Oleh {h.actorName} ({h.actorRole})
                  </div>
                  {h.note && <p className="text-[#6B766F] mt-1">{h.note}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#6B766F]">Belum ada riwayat perubahan status.</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
