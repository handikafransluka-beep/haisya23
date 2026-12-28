import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  MessageCircle,
  RefreshCw,
  Search,
  UserPlus,
} from 'lucide-react';
import { apiRequest, type WorkspaceData } from '../lib/api';
import { formatDateId } from '../lib/constants';
import {
  SPMB_OBSERVATION_SLOTS,
  SPMB_PAYMENT_LABELS,
  SPMB_STATUS_META,
  getCampusLabel,
} from '../lib/spmb';
import type {
  SpmbDocType,
  SpmbPaymentStatus,
  SpmbRegistration,
  SpmbStatus,
} from '../types';
import {
  Banner,
  Button,
  EmptyState,
  Field,
  MetricBlock,
  Modal,
  PageHeader,
  inputCls,
  selectCls,
} from './ui';

interface SpmbAdminViewProps {
  data: WorkspaceData;
  onRefreshWorkspace: () => Promise<void>;
  onOpenStudentReport?: (studentId: string) => void;
}

const EDITABLE_STATUSES: SpmbStatus[] = [
  'MENUNGGU',
  'TERVERIFIKASI',
  'OBSERVASI',
  'DITERIMA',
  'CADANGAN',
  'DITOLAK',
];

function toWaNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

export function SpmbAdminView({
  data,
  onRefreshWorkspace,
  onOpenStudentReport,
}: SpmbAdminViewProps) {
  const [tableReady, setTableReady] = useState(true);
  const [registrations, setRegistrations] = useState<SpmbRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; msg: string } | null>(
    null
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SpmbStatus>('ALL');
  const [campusFilter, setCampusFilter] = useState<'ALL' | 'PUSAT' | 'CABANG_DUTA_BINTARO'>('ALL');

  const [selected, setSelected] = useState<SpmbRegistration | null>(null);
  const [editStatus, setEditStatus] = useState<SpmbStatus>('MENUNGGU');
  const [editPayment, setEditPayment] = useState<SpmbPaymentStatus>('BELUM_BAYAR');
  const [editObsDate, setEditObsDate] = useState('');
  const [editObsSlot, setEditObsSlot] = useState('');
  const [editAdminNote, setEditAdminNote] = useState('');
  const [editPublicNote, setEditPublicNote] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  const [convertClassId, setConvertClassId] = useState(data.classes[0]?.id ?? '');
  const [convertStudentNumber, setConvertStudentNumber] = useState('');
  const [converting, setConverting] = useState(false);
  const [openingDoc, setOpeningDoc] = useState<string | null>(null);

  const loadRegistrations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        tableReady: boolean;
        registrations: SpmbRegistration[];
      }>('/api/spmb/registrations');
      setTableReady(res.tableReady);
      setRegistrations(res.registrations);
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memuat data pendaftar SPMB.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  useEffect(() => {
    if (!convertClassId && data.classes.length > 0) {
      setConvertClassId(data.classes[0].id);
    }
  }, [data.classes, convertClassId]);

  const openDetail = (reg: SpmbRegistration) => {
    setSelected(reg);
    setEditStatus(reg.status === 'SUDAH_JADI_MURID' ? 'SUDAH_JADI_MURID' : reg.status);
    setEditPayment(reg.paymentStatus);
    setEditObsDate(reg.observationDate);
    setEditObsSlot(reg.observationSlot);
    setEditAdminNote(reg.adminNote);
    setEditPublicNote(reg.publicStatusNote);
    setConvertStudentNumber('');
  };

  const metrics = useMemo(() => {
    const total = registrations.length;
    const menunggu = registrations.filter((r) => r.status === 'MENUNGGU').length;
    const observasi = registrations.filter(
      (r) => r.status === 'OBSERVASI' || r.status === 'TERVERIFIKASI'
    ).length;
    const diterima = registrations.filter((r) => r.status === 'DITERIMA').length;
    const jadiMurid = registrations.filter((r) => r.status === 'SUDAH_JADI_MURID').length;
    return { total, menunggu, observasi, diterima, jadiMurid };
  }, [registrations]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return registrations.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (campusFilter !== 'ALL' && r.campus !== campusFilter) return false;
      if (!q) return true;
      return (
        r.registrationCode.toLowerCase().includes(q) ||
        r.childFullName.toLowerCase().includes(q) ||
        r.guardianName.toLowerCase().includes(q) ||
        r.guardianPhone.toLowerCase().includes(q)
      );
    });
  }, [registrations, statusFilter, campusFilter, searchQuery]);

  const handleSaveStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSavingStatus(true);
    setBanner(null);
    try {
      const updated = await apiRequest<SpmbRegistration>(
        `/api/spmb/registrations/${selected.id}/status`,
        {
          method: 'PUT',
          body: JSON.stringify({
            status: editStatus,
            paymentStatus: editPayment,
            observationDate: editObsDate,
            observationSlot: editObsSlot,
            adminNote: editAdminNote,
            publicStatusNote: editPublicNote,
          }),
        }
      );
      setRegistrations((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setSelected(updated);
      setBanner({
        type: 'success',
        msg: `Status pendaftaran ${updated.registrationCode} berhasil diperbarui.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memperbarui status.',
      });
    } finally {
      setSavingStatus(false);
    }
  };

  const handleConvertToStudent = async (reg: SpmbRegistration) => {
    if (!convertClassId) {
      setBanner({ type: 'error', msg: 'Pilih kelas tujuan terlebih dahulu.' });
      return;
    }
    setConverting(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        studentId: string;
        studentNumber: string;
        registration: SpmbRegistration;
      }>(`/api/spmb/registrations/${reg.id}/convert-to-student`, {
        method: 'POST',
        body: JSON.stringify({
          classId: convertClassId,
          studentNumber: convertStudentNumber.trim(),
        }),
      });
      setRegistrations((prev) =>
        prev.map((item) => (item.id === res.registration.id ? res.registration : item))
      );
      setSelected(res.registration);
      await onRefreshWorkspace();
      setBanner({
        type: 'success',
        msg: `${reg.childFullName} berhasil dijadikan peserta didik (${res.studentNumber}) tanpa ketik ulang.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menjadikan pendaftar sebagai murid.',
      });
    } finally {
      setConverting(false);
    }
  };

  const handleOpenDocument = async (reg: SpmbRegistration, docType: SpmbDocType) => {
    setOpeningDoc(docType);
    try {
      const res = await apiRequest<{ signedUrl: string }>(
        `/api/spmb/registrations/${reg.id}/document/${docType}`
      );
      // Create temporary anchor to open short-lived signed URL safely (avoids window.open popup blocks)
      const anchor = document.createElement('a');
      anchor.href = res.signedUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      setBanner({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal membuka dokumen privat.',
      });
    } finally {
      setOpeningDoc(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pendaftaran SPMB"
        subtitle="Kelola pendaftar baru dari halaman /spmb, tinjau dokumen privat, perbarui status observasi, dan jadikan murid tanpa mengetik ulang."
        actions={
          <Button variant="secondary" onClick={loadRegistrations} disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </Button>
        }
      />

      {banner && (
        <Banner
          type={banner.type}
          message={banner.msg}
          onDismiss={() => setBanner(null)}
        />
      )}

      {!tableReady && (
        <div className="rounded-xl border border-[#E6C77A] bg-[#FFF8E6] px-4 py-3.5 text-sm text-[#6E5009] leading-relaxed">
          <strong>Migrasi database belum aktif:</strong> Jalankan file{' '}
          <code className="font-mono text-xs bg-white/80 px-1.5 py-0.5 rounded">
            supabase/migrations/004_spmb.sql
          </code>{' '}
          di SQL Editor Supabase agar tabel <code className="font-mono text-xs">spmb_registrations</code> dan bucket privat{' '}
          <code className="font-mono text-xs">spmb-documents</code> tersedia.
        </div>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <MetricBlock label="Total Pendaftar" value={metrics.total} />
        <MetricBlock label="Menunggu" value={metrics.menunggu} meta="Perlu verifikasi" />
        <MetricBlock label="Observasi" value={metrics.observasi} meta="Verifikasi / terjadwal" />
        <MetricBlock label="Diterima" value={metrics.diterima} meta="Siap dijadikan murid" />
        <MetricBlock label="Sudah Jadi Murid" value={metrics.jadiMurid} />
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-[#DFD6C3] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#70786F] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            className={`${inputCls} pl-9`}
            placeholder="Cari kode, nama ananda, wali, HP..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <select
          className={selectCls}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | SpmbStatus)}
        >
          <option value="ALL">Semua Status</option>
          {Object.entries(SPMB_STATUS_META).map(([key, meta]) => (
            <option key={key} value={key}>
              {meta.label}
            </option>
          ))}
        </select>
        <select
          className={selectCls}
          value={campusFilter}
          onChange={(e) =>
            setCampusFilter(
              e.target.value as 'ALL' | 'PUSAT' | 'CABANG_DUTA_BINTARO'
            )
          }
        >
          <option value="ALL">Semua Kampus</option>
          <option value="PUSAT">Kampus Pusat (Sudimara Pinang)</option>
          <option value="CABANG_DUTA_BINTARO">Cabang Duta Bintaro (Kunciran)</option>
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="py-12 text-center text-sm text-[#647068]">
          Memuat daftar pendaftar...
        </div>
      ) : filteredList.length === 0 ? (
        <EmptyState
          title="Belum ada data pendaftar"
          description="Pendaftaran baru yang masuk dari halaman publik /spmb akan muncul otomatis di daftar ini."
        />
      ) : (
        <div className="bg-white rounded-xl border border-[#DFD6C3] overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F6F1E5] border-b border-[#DFD6C3] text-left text-xs font-semibold text-[#35443C]">
                <tr>
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Calon Murid</th>
                  <th className="px-4 py-3">Wali</th>
                  <th className="px-4 py-3">Kampus / Kelompok</th>
                  <th className="px-4 py-3">Observasi</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE9DC]">
                {filteredList.map((reg) => {
                  const meta = SPMB_STATUS_META[reg.status];
                  return (
                    <tr key={reg.id} className="hover:bg-[#FBF8F1]">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-[#123D30] whitespace-nowrap">
                        {reg.registrationCode}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#1E2B25]">
                          {reg.childFullName}
                        </div>
                        <div className="text-xs text-[#647068]">
                          {reg.childGender === 'P' ? 'Perempuan' : 'Laki-laki'} ·{' '}
                          {formatDateId(reg.childBirthDate)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-[#1E2B25]">{reg.guardianName}</div>
                        <div className="text-xs text-[#647068]">{reg.guardianPhone}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#35443C]">
                        <div className="font-medium">{getCampusLabel(reg.campus)}</div>
                        <div className="text-[#647068]">{reg.programLevel}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#35443C] whitespace-nowrap">
                        <div>{formatDateId(reg.observationDate)}</div>
                        <div className="text-[#647068]">{reg.observationSlot}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap"
                          style={{
                            backgroundColor: meta.bg,
                            color: meta.text,
                            borderColor: meta.border,
                          }}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant={reg.status === 'DITERIMA' ? 'primary' : 'secondary'}
                          onClick={() => openDetail(reg)}
                        >
                          {reg.status === 'DITERIMA' ? 'Proses / Jadikan Murid' : 'Detail'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-[#EFE9DC]">
            {filteredList.map((reg) => {
              const meta = SPMB_STATUS_META[reg.status];
              return (
                <div key={reg.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] text-[#647068]">
                        {reg.registrationCode}
                      </div>
                      <div className="font-semibold text-[#1E2B25]">
                        {reg.childFullName}
                      </div>
                    </div>
                    <span
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold border shrink-0"
                      style={{
                        backgroundColor: meta.bg,
                        color: meta.text,
                        borderColor: meta.border,
                      }}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <div className="text-xs text-[#55635B] space-y-0.5">
                    <div>
                      Wali: <strong>{reg.guardianName}</strong> ({reg.guardianPhone})
                    </div>
                    <div>
                      {getCampusLabel(reg.campus)} · {reg.programLevel}
                    </div>
                    <div>
                      Observasi: {formatDateId(reg.observationDate)} ({reg.observationSlot})
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-full"
                    onClick={() => openDetail(reg)}
                  >
                    Kelola Pendaftar
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Detail & Conversion Modal */}
      <Modal
        open={Boolean(selected)}
        title={selected ? selected.childFullName : ''}
        subtitle={
          selected
            ? `${selected.registrationCode} · Diterima ${formatDateId(selected.createdAt)}`
            : ''
        }
        onClose={() => setSelected(null)}
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-6">
            {/* Data Ringkas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="rounded-lg border border-[#DFD6C3] bg-[#FBF8F1] p-4 space-y-1.5">
                <div className="text-xs font-semibold text-[#123D30] uppercase tracking-wide">
                  Data Ananda
                </div>
                <div>
                  <span className="text-[#647068]">Nama Panggilan:</span>{' '}
                  <strong>{selected.childNickname || '—'}</strong>
                </div>
                <div>
                  <span className="text-[#647068]">Jenis Kelamin:</span>{' '}
                  {selected.childGender === 'P' ? 'Perempuan' : 'Laki-laki'}
                </div>
                <div>
                  <span className="text-[#647068]">TTL:</span>{' '}
                  {selected.childBirthPlace}, {formatDateId(selected.childBirthDate)}
                </div>
                <div>
                  <span className="text-[#647068]">Kampus:</span>{' '}
                  {getCampusLabel(selected.campus)}
                </div>
                <div>
                  <span className="text-[#647068]">Kelompok:</span>{' '}
                  {selected.programLevel}
                </div>
                {selected.specialNote && (
                  <div className="text-xs text-[#55635B] pt-1">
                    <strong>Catatan:</strong> {selected.specialNote}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-[#DFD6C3] bg-[#FBF8F1] p-4 space-y-1.5">
                <div className="text-xs font-semibold text-[#123D30] uppercase tracking-wide">
                  Data Orang Tua / Wali
                </div>
                <div>
                  <strong>{selected.guardianName}</strong> ({selected.guardianRelation})
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span>{selected.guardianPhone}</span>
                  {toWaNumber(selected.guardianPhone) && (
                    <a
                      href={`https://wa.me/${toWaNumber(selected.guardianPhone)}?text=${encodeURIComponent(
                        `Assalamu’alaikum Bapak/Ibu ${selected.guardianName}, kami dari Haisya Pre School terkait pendaftaran ${selected.childFullName} (${selected.registrationCode}).`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D5C40] underline"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  )}
                </div>
                {selected.guardianEmail && (
                  <div className="text-xs text-[#55635B]">{selected.guardianEmail}</div>
                )}
                <div className="text-xs text-[#55635B] leading-relaxed">
                  {selected.address}
                </div>
                <div className="pt-1 text-[11px] text-[#1D5C40] font-medium">
                  Persetujuan privasi dicentang: {formatDateId(selected.consentAcceptedAt)}
                </div>
              </div>
            </div>

            {/* Dokumen Privat (Signed URL 5 Menit) */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#123D30] uppercase tracking-wide">
                Dokumen Privat (Bucket Aman · Tautan Sementara 5 Menit)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    { key: 'kk', label: 'Kartu Keluarga (KK)' },
                    { key: 'akta', label: 'Akta Kelahiran' },
                    { key: 'payment', label: 'Bukti Transfer' },
                  ] as const
                ).map(({ key, label }) => {
                  const doc = selected.documents[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!doc.uploaded || openingDoc === key}
                      onClick={() => handleOpenDocument(selected, key)}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#D4CBB7] bg-white px-3 py-2.5 text-left text-xs hover:bg-[#F6F1E5] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-[#123D30] shrink-0" />
                        <span className="truncate font-medium text-[#1E2B25]">
                          {label}
                        </span>
                      </span>
                      {doc.uploaded ? (
                        <ExternalLink className="w-3.5 h-3.5 text-[#123D30] shrink-0" />
                      ) : (
                        <span className="text-[10px] text-[#7A7465]">Kosong</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Form Ubah Status */}
            <form
              onSubmit={handleSaveStatus}
              className="rounded-lg border border-[#DFD6C3] p-4 space-y-4"
            >
              <div className="text-xs font-semibold text-[#123D30] uppercase tracking-wide">
                Ubah Status & Jadwal Observasi
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Status Pendaftaran">
                  <select
                    className={selectCls}
                    value={editStatus}
                    disabled={selected.status === 'SUDAH_JADI_MURID'}
                    onChange={(e) => setEditStatus(e.target.value as SpmbStatus)}
                  >
                    {selected.status === 'SUDAH_JADI_MURID' ? (
                      <option value="SUDAH_JADI_MURID">Terdaftar sebagai Murid</option>
                    ) : (
                      EDITABLE_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {SPMB_STATUS_META[st].label}
                        </option>
                      ))
                    )}
                  </select>
                </Field>
                <Field label="Status Pembayaran">
                  <select
                    className={selectCls}
                    value={editPayment}
                    onChange={(e) => setEditPayment(e.target.value as SpmbPaymentStatus)}
                  >
                    {(Object.keys(SPMB_PAYMENT_LABELS) as SpmbPaymentStatus[]).map((p) => (
                      <option key={p} value={p}>
                        {SPMB_PAYMENT_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Tanggal Observasi">
                  <input
                    type="date"
                    className={inputCls}
                    value={editObsDate}
                    onChange={(e) => setEditObsDate(e.target.value)}
                  />
                </Field>
                <Field label="Sesi Observasi">
                  <select
                    className={selectCls}
                    value={editObsSlot}
                    onChange={(e) => setEditObsSlot(e.target.value)}
                  >
                    {SPMB_OBSERVATION_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                    {!SPMB_OBSERVATION_SLOTS.includes(
                      editObsSlot as (typeof SPMB_OBSERVATION_SLOTS)[number]
                    ) &&
                      editObsSlot && <option value={editObsSlot}>{editObsSlot}</option>}
                  </select>
                </Field>
              </div>
              <Field
                label="Pesan untuk Orang Tua (tampil saat Cek Status)"
                hint="Jangan tulis informasi rahasia atau nomor internal di kolom ini."
              >
                <textarea
                  rows={2}
                  maxLength={500}
                  className={inputCls}
                  placeholder="Contoh: Mohon datang 10 menit sebelum jadwal observasi."
                  value={editPublicNote}
                  onChange={(e) => setEditPublicNote(e.target.value)}
                />
              </Field>
              <Field label="Catatan Internal Admin (privat)">
                <textarea
                  rows={2}
                  maxLength={1000}
                  className={inputCls}
                  placeholder="Catatan hasil observasi atau tindak lanjut admin."
                  value={editAdminNote}
                  onChange={(e) => setEditAdminNote(e.target.value)}
                />
              </Field>
              <div className="flex justify-end">
                <Button type="submit" disabled={savingStatus}>
                  {savingStatus ? 'Menyimpan...' : 'Simpan Perubahan Status'}
                </Button>
              </div>
            </form>

            {/* Tombol Jadikan Murid (tanpa ketik ulang) */}
            {selected.convertedStudentId ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-[#B8D9C6] bg-[#E9F3ED] p-4">
                <div className="flex items-start gap-2.5 text-sm text-[#123D30]">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#1D5C40]" />
                  <div>
                    <div className="font-semibold">Sudah Menjadi Peserta Didik</div>
                    <div className="text-xs text-[#35443C]">
                      Dikonversi oleh {selected.convertedBy || 'Admin'} pada{' '}
                      {formatDateId(selected.convertedAt)}.
                    </div>
                  </div>
                </div>
                {onOpenStudentReport && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const sid = selected.convertedStudentId!;
                      setSelected(null);
                      onOpenStudentReport(sid);
                    }}
                  >
                    Buka Raport Murid
                  </Button>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-[#C5A568] bg-[#F7F1E2] p-4 space-y-3">
                <div>
                  <div className="font-semibold text-sm text-[#123D30]">
                    Jadikan Murid Tanpa Ketik Ulang
                  </div>
                  <p className="text-xs text-[#55635B]">
                    Nama, panggilan, TTL, jenis kelamin, nama &amp; HP wali, alamat, serta catatan khusus langsung disalin ke Data Peserta Didik dan draft raport semester aktif.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Kelas Tujuan" required>
                    <select
                      className={selectCls}
                      value={convertClassId}
                      onChange={(e) => setConvertClassId(e.target.value)}
                    >
                      {data.classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="NIS (opsional)" hint="Kosongkan untuk dibuat otomatis.">
                    <input
                      type="text"
                      className={inputCls}
                      placeholder="Contoh: HYS-2026-030"
                      value={convertStudentNumber}
                      onChange={(e) => setConvertStudentNumber(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="flex justify-end">
                  <Button
                    variant="gold"
                    disabled={converting || !convertClassId}
                    onClick={() => handleConvertToStudent(selected)}
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{converting ? 'Memproses...' : 'Jadikan murid'}</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
