import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  Info,
  Lock,
  MessageCircle,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { fileToBase64 } from '../lib/api';
import { formatDateId } from '../lib/constants';
import {
  SPMB_ACCEPT_ATTR,
  SPMB_ALLOWED_MIME_TYPES,
  SPMB_CAMPUS_OPTIONS,
  SPMB_FEE_ITEMS,
  SPMB_GUARDIAN_RELATIONS,
  SPMB_MAX_FILE_BYTES,
  SPMB_OBSERVATION_SLOTS,
  SPMB_PAYMENT_LABELS,
  SPMB_PROGRAM_OPTIONS,
  SPMB_STATUS_META,
  formatFileSize,
  getCampusLabel,
  getTomorrowIsoDate,
} from '../lib/spmb';
import type { SpmbCampus, SpmbPublicStatusResult } from '../types';

interface SpmbPublicPageProps {
  whatsappE164: string;
  whatsappDisplay: string;
  onNavigatePrivacy: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}

interface SelectedDoc {
  name: string;
  size: number;
  mimeType: string;
  dataUrl: string;
}

interface SubmittedReceipt {
  registrationCode: string;
  campus: SpmbCampus;
  programLevel: string;
  observationDate: string;
  observationSlot: string;
  paymentStatus: string;
  guardianPhone: string;
}

const STEPS = [
  { id: 1, title: 'Data Ananda', short: 'Ananda' },
  { id: 2, title: 'Data Wali', short: 'Wali' },
  { id: 3, title: 'Dokumen & Biaya', short: 'Dokumen' },
  { id: 4, title: 'Jadwal Observasi', short: 'Observasi' },
] as const;

const fieldInputCls =
  'w-full min-h-[48px] rounded-2xl border-2 border-[#CBECF4] bg-white px-4 py-2.5 text-sm sm:text-base text-[#0F2A33] placeholder:text-[#0A6275]/45 focus:outline-none focus:border-[#12C4E0] transition-colors';

function validateFileClient(file: File): string | null {
  const allowedExts = /\.(pdf|png|jpe?g|webp)$/i;
  const mimeOk =
    (SPMB_ALLOWED_MIME_TYPES as readonly string[]).includes(file.type) ||
    (file.type === '' && allowedExts.test(file.name));
  if (!mimeOk || !allowedExts.test(file.name)) {
    return 'Format file tidak didukung. Gunakan PDF, JPG, PNG, atau WebP.';
  }
  if (file.size === 0) {
    return 'File tampak kosong. Silakan pilih file lain.';
  }
  if (file.size > SPMB_MAX_FILE_BYTES) {
    return `Ukuran file terlalu besar (${formatFileSize(file.size)}). Maksimal 3 MB per dokumen.`;
  }
  return null;
}

export function SpmbPublicPage({
  whatsappE164,
  whatsappDisplay,
  onNavigatePrivacy,
}: SpmbPublicPageProps) {
  const [mode, setMode] = useState<'form' | 'status'>('form');
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Honeypot field (anti-bot)
  const [website, setWebsite] = useState('');

  // Step 1: Data Ananda
  const [childFullName, setChildFullName] = useState('');
  const [childNickname, setChildNickname] = useState('');
  const [childGender, setChildGender] = useState<'L' | 'P' | ''>('');
  const [childBirthPlace, setChildBirthPlace] = useState('');
  const [childBirthDate, setChildBirthDate] = useState('');
  const [campus, setCampus] = useState<SpmbCampus>('PUSAT');
  const [programLevel, setProgramLevel] = useState<string>(SPMB_PROGRAM_OPTIONS[1]);
  const [specialNote, setSpecialNote] = useState('');

  // Step 2: Data Wali
  const [guardianName, setGuardianName] = useState('');
  const [guardianRelation, setGuardianRelation] = useState<'Ayah' | 'Ibu' | 'Wali'>('Ibu');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [address, setAddress] = useState('');

  // Step 3: Dokumen
  const [docKk, setDocKk] = useState<SelectedDoc | null>(null);
  const [docAkta, setDocAkta] = useState<SelectedDoc | null>(null);
  const [docPayment, setDocPayment] = useState<SelectedDoc | null>(null);

  // Step 4: Observasi & Persetujuan
  const [observationDate, setObservationDate] = useState(getTomorrowIsoDate());
  const [observationSlot, setObservationSlot] = useState<string>(SPMB_OBSERVATION_SLOTS[0]);
  const [observationNote, setObservationNote] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  // Status Checker
  const [checkCode, setCheckCode] = useState('');
  const [checkPhone, setCheckPhone] = useState('');
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [statusResult, setStatusResult] = useState<SpmbPublicStatusResult | null>(null);

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<SelectedDoc | null>>
  ) => {
    setErrorMsg('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validateFileClient(file);
    if (err) {
      setErrorMsg(err);
      return;
    }
    try {
      const dataUrl = await fileToBase64(file);
      setter({
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        dataUrl,
      });
    } catch {
      setErrorMsg('Gagal membaca file yang dipilih. Silakan coba lagi.');
    }
  };

  const validateStep = (targetStep: 1 | 2 | 3 | 4): string | null => {
    if (targetStep === 1) {
      if (childFullName.trim().length < 2) return 'Nama lengkap ananda wajib diisi.';
      if (!childGender) return 'Pilih jenis kelamin ananda.';
      if (childBirthPlace.trim().length < 2) return 'Tempat lahir ananda wajib diisi.';
      if (!childBirthDate) return 'Tanggal lahir ananda wajib diisi.';
      if (childBirthDate >= new Date().toISOString().slice(0, 10)) {
        return 'Tanggal lahir ananda harus sebelum hari ini.';
      }
      return null;
    }
    if (targetStep === 2) {
      if (guardianName.trim().length < 2) return 'Nama orang tua/wali wajib diisi.';
      const digits = guardianPhone.replace(/\D/g, '');
      if (digits.length < 9 || digits.length > 16) {
        return 'Nomor HP/WhatsApp wali harus berisi 9–15 digit angka.';
      }
      if (
        guardianEmail.trim() &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail.trim())
      ) {
        return 'Format email wali tidak valid.';
      }
      if (address.trim().length < 8) return 'Alamat domisili lengkap wajib diisi.';
      return null;
    }
    if (targetStep === 3) {
      if (!docKk) return 'Mohon unggah file Kartu Keluarga (KK) terlebih dahulu.';
      if (!docAkta) return 'Mohon unggah file Akta Kelahiran terlebih dahulu.';
      return null;
    }
    if (!observationDate) return 'Pilih tanggal observasi.';
    if (observationDate < new Date().toISOString().slice(0, 10)) {
      return 'Tanggal observasi tidak boleh di masa lalu.';
    }
    if (!observationSlot) return 'Pilih sesi waktu observasi.';
    if (!consentAccepted) {
      return 'Centang persetujuan orang tua dan Kebijakan Privasi sebelum mengirim pendaftaran.';
    }
    return null;
  };

  const goNextStep = () => {
    const err = validateStep(step);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg('');
    if (step < 4) {
      setStep((s) => (s + 1) as 1 | 2 | 3 | 4);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const goPrevStep = () => {
    setErrorMsg('');
    if (step > 1) {
      setStep((s) => (s - 1) as 1 | 2 | 3 | 4);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err1 = validateStep(1);
    const err2 = validateStep(2);
    const err3 = validateStep(3);
    const err4 = validateStep(4);
    const firstErr = err1 || err2 || err3 || err4;
    if (firstErr) {
      setErrorMsg(firstErr);
      if (err1) setStep(1);
      else if (err2) setStep(2);
      else if (err3) setStep(3);
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    try {
      const response = await fetch('/api/spmb/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          website,
          childFullName: childFullName.trim(),
          childNickname: childNickname.trim(),
          childGender,
          childBirthPlace: childBirthPlace.trim(),
          childBirthDate,
          campus,
          programLevel,
          specialNote: specialNote.trim(),
          guardianName: guardianName.trim(),
          guardianRelation,
          guardianPhone: guardianPhone.trim(),
          guardianEmail: guardianEmail.trim(),
          address: address.trim(),
          docKkDataUrl: docKk!.dataUrl,
          docAktaDataUrl: docAkta!.dataUrl,
          docPaymentDataUrl: docPayment?.dataUrl ?? '',
          observationDate,
          observationSlot,
          observationNote: observationNote.trim(),
          consentAccepted: true,
        }),
      });
      const json = (await response.json()) as {
        error?: string;
        registrationCode?: string;
        campus?: SpmbCampus;
        programLevel?: string;
        observationDate?: string;
        observationSlot?: string;
        paymentStatus?: string;
      };
      if (!response.ok || !json.registrationCode) {
        throw new Error(json.error || 'Gagal mengirim pendaftaran. Silakan coba lagi.');
      }

      setReceipt({
        registrationCode: json.registrationCode,
        campus: json.campus ?? campus,
        programLevel: json.programLevel ?? programLevel,
        observationDate: json.observationDate ?? observationDate,
        observationSlot: json.observationSlot ?? observationSlot,
        paymentStatus: json.paymentStatus ?? 'BELUM_BAYAR',
        guardianPhone: guardianPhone.trim(),
      });
      setCheckCode(json.registrationCode);
      setCheckPhone(guardianPhone.trim());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengirim pendaftaran. Silakan coba lagi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError('');
    setStatusResult(null);
    if (!checkCode.trim() || !checkPhone.trim()) {
      setStatusError('Isi nomor pendaftaran dan nomor HP wali terlebih dahulu.');
      return;
    }
    setCheckingStatus(true);
    try {
      const response = await fetch('/api/spmb/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registrationCode: checkCode.trim().toUpperCase(),
          guardianPhone: checkPhone.trim(),
        }),
      });
      const json = (await response.json()) as SpmbPublicStatusResult & { error?: string };
      if (!response.ok) {
        throw new Error(json.error || 'Data pendaftaran tidak ditemukan.');
      }
      setStatusResult(json);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Gagal memeriksa status.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const resetForm = () => {
    setReceipt(null);
    setStep(1);
    setErrorMsg('');
    setChildFullName('');
    setChildNickname('');
    setChildGender('');
    setChildBirthPlace('');
    setChildBirthDate('');
    setSpecialNote('');
    setDocKk(null);
    setDocAkta(null);
    setDocPayment(null);
    setObservationNote('');
    setConsentAccepted(false);
  };

  const renderDocUploader = (
    id: string,
    title: string,
    subtitle: string,
    required: boolean,
    doc: SelectedDoc | null,
    setter: React.Dispatch<React.SetStateAction<SelectedDoc | null>>
  ) => (
    <div className="rounded-3xl border-2 border-[#CBECF4] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <h3 className="font-public-display text-lg font-bold text-[#0F2A33]">
            {title}{' '}
            {required ? (
              <span className="text-xs font-bold text-[#B3261E] align-middle">*Wajib</span>
            ) : (
              <span className="text-xs font-bold text-[#0A6275] align-middle">(Opsional)</span>
            )}
          </h3>
          <p className="text-xs sm:text-sm text-[#0F2A33]/75">{subtitle}</p>
        </div>
        {doc && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF9EB] border border-[#55B82E] px-3 py-1 text-xs font-bold text-[#2B6E14]">
            <Check className="w-3.5 h-3.5" />
            Siap diunggah
          </span>
        )}
      </div>

      {doc ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#E7F8FC] border-2 border-[#12C4E0]/40 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[#0A6275]" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#0F2A33] truncate">{doc.name}</div>
              <div className="text-xs text-[#0A6275]">{formatFileSize(doc.size)}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setter(null)}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-white text-[#8F3E28] hover:bg-[#F8EAE4] transition-colors shrink-0 cursor-pointer"
            aria-label={`Hapus ${title}`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <label
          htmlFor={id}
          className="flex flex-col sm:flex-row items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#12C4E0] bg-[#E7F8FC]/60 px-4 py-5 text-center sm:text-left hover:bg-[#E7F8FC] transition-colors cursor-pointer min-h-[76px]"
        >
          <div className="w-11 h-11 rounded-2xl bg-white border-2 border-[#12C4E0]/40 flex items-center justify-center shrink-0">
            <Upload className="w-5 h-5 text-[#0A6275]" />
          </div>
          <div>
            <span className="block text-sm font-bold text-[#0F2A33]">
              Pilih file {title}
            </span>
            <span className="block text-xs text-[#0A6275]">
              Format PDF, JPG, PNG, atau WebP · Maks. 3 MB
            </span>
          </div>
          <input
            id={id}
            type="file"
            accept={SPMB_ACCEPT_ATTR}
            onChange={(e) => handleFileChange(e, setter)}
            className="sr-only"
          />
        </label>
      )}
    </div>
  );

  return (
    <section className="py-10 sm:py-14 bg-[#FFFFFF]">
      <div className="max-w-[920px] mx-auto px-4 sm:px-6 space-y-7">
        {/* Mode Switcher Tabs: Formulir vs Cek Status */}
        <div
          className="grid grid-cols-2 gap-2 p-1.5 rounded-full bg-[#E7F8FC] border-2 border-[#CBECF4] max-w-[440px] mx-auto"
          role="tablist"
          aria-label="Menu SPMB"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'form'}
            onClick={() => setMode('form')}
            className={`min-h-[48px] px-4 rounded-full text-sm font-bold transition-colors cursor-pointer ${
              mode === 'form'
                ? 'bg-[#0F2A33] text-white'
                : 'text-[#0A6275] hover:bg-white/70'
            }`}
          >
            Formulir 4 Langkah
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'status'}
            onClick={() => setMode('status')}
            className={`min-h-[48px] px-4 rounded-full text-sm font-bold transition-colors cursor-pointer ${
              mode === 'status'
                ? 'bg-[#0F2A33] text-white'
                : 'text-[#0A6275] hover:bg-white/70'
            }`}
          >
            Cek Status
          </button>
        </div>

        {/* ================================================================
            MODE 1: FORMULIR PENDAFTARAN 4 LANGKAH
            ================================================================ */}
        {mode === 'form' && receipt && (
          <div className="rounded-[32px] border-2 border-[#55B82E] bg-[#EFF9EB] p-6 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-[#55B82E] text-white flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h2 className="font-public-display text-2xl sm:text-3xl font-extrabold text-[#0F2A33]">
                Alhamdulillah, Pendaftaran Terkirim
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[#0F2A33]/85 max-w-xl mx-auto">
                Simpan nomor pendaftaran di bawah ini bersama nomor HP wali Anda untuk mengecek status verifikasi dan jadwal observasi.
              </p>
            </div>

            <div className="max-w-md mx-auto rounded-3xl bg-white border-2 border-[#55B82E] p-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wide text-[#0A6275]">
                Nomor Pendaftaran
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-extrabold text-[#0F2A33] tracking-wider break-all">
                {receipt.registrationCode}
              </div>
              <button
                type="button"
                onClick={() => handleCopyCode(receipt.registrationCode)}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-full bg-[#E7F8FC] text-[#0A6275] text-sm font-bold hover:bg-[#12C4E0] hover:text-[#0F2A33] transition-colors cursor-pointer"
              >
                {copiedCode ? <Check className="w-4 h-4 text-[#55B82E]" /> : <Copy className="w-4 h-4" />}
                <span>{copiedCode ? 'Nomor Tersalin' : 'Salin Nomor'}</span>
              </button>
            </div>

            <div className="max-w-lg mx-auto rounded-2xl bg-white border-2 border-[#CBECF4] p-4 text-left text-sm space-y-1.5 text-[#0F2A33]">
              <div>
                <span className="text-[#0A6275] font-bold">Kampus:</span>{' '}
                {getCampusLabel(receipt.campus)}
              </div>
              <div>
                <span className="text-[#0A6275] font-bold">Kelompok:</span>{' '}
                {receipt.programLevel}
              </div>
              <div>
                <span className="text-[#0A6275] font-bold">Rencana Observasi:</span>{' '}
                {formatDateId(receipt.observationDate)} ({receipt.observationSlot})
              </div>
            </div>

            <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setMode('status')}
                className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-full bg-[#FFC915] text-[#0F2A33] text-sm sm:text-base font-bold cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Cek Status Sekarang</span>
              </button>
              <a
                href={`https://wa.me/${whatsappE164}?text=${encodeURIComponent(
                  `Assalamu’alaikum admin Haisya Pre School, saya baru mengirim formulir SPMB dengan nomor ${receipt.registrationCode}. Mohon konfirmasi verifikasi dan jadwal observasinya.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-full bg-[#55B82E] text-white text-sm sm:text-base font-bold hover:bg-[#469C24] transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Konfirmasi WhatsApp ({whatsappDisplay})</span>
              </a>
            </div>

            <button
              type="button"
              onClick={resetForm}
              className="text-sm font-bold text-[#0A6275] underline cursor-pointer"
            >
              Isi pendaftaran untuk anak lainnya
            </button>
          </div>
        )}

        {mode === 'form' && !receipt && (
          <form onSubmit={handleSubmit} className="space-y-6" noValidate>
            {/* Anti-bot honeypot (invisible to humans) */}
            <div className="sr-only" aria-hidden="true">
              <label htmlFor="spmb-website">Kosongkan kolom ini</label>
              <input
                id="spmb-website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>

            {/* Progress Stepper (Mobile-Friendly) */}
            <ol className="grid grid-cols-4 gap-2 sm:gap-3" aria-label="Tahapan Pendaftaran">
              {STEPS.map((item) => {
                const isActive = step === item.id;
                const isDone = step > item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (item.id < step) {
                          setErrorMsg('');
                          setStep(item.id as 1 | 2 | 3 | 4);
                        }
                      }}
                      disabled={item.id > step}
                      className={`w-full rounded-2xl border-2 px-2 py-2.5 sm:px-3 sm:py-3 text-center transition-colors ${
                        isActive
                          ? 'bg-[#E7F8FC] border-[#12C4E0] text-[#0F2A33]'
                          : isDone
                          ? 'bg-[#EFF9EB] border-[#55B82E] text-[#2B6E14] cursor-pointer'
                          : 'bg-white border-[#CBECF4] text-[#0A6275]/60'
                      }`}
                    >
                      <div
                        className={`w-7 h-7 rounded-full mx-auto flex items-center justify-center text-xs font-extrabold mb-1 ${
                          isActive
                            ? 'bg-[#FFC915] text-[#0F2A33]'
                            : isDone
                            ? 'bg-[#55B82E] text-white'
                            : 'bg-[#E7F8FC] text-[#0A6275]'
                        }`}
                      >
                        {isDone ? <Check className="w-4 h-4" /> : item.id}
                      </div>
                      <span className="block text-[11px] sm:text-xs font-bold leading-tight">
                        <span className="hidden sm:inline">{item.title}</span>
                        <span className="sm:hidden">{item.short}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {/* Privacy Assurance Notice */}
            <div className="flex items-start gap-2.5 rounded-2xl bg-[#E7F8FC] border-2 border-[#12C4E0]/30 px-4 py-3 text-xs sm:text-sm text-[#0F2A33]">
              <Lock className="w-4 h-4 text-[#0A6275] shrink-0 mt-0.5" />
              <span>
                Data dan dokumen ananda disimpan di ruang privat khusus admin sekolah dan tidak dapat diakses publik.
              </span>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl bg-[#F8EAE4] border-2 border-[#E4C2B3] px-4 py-3.5 text-sm font-semibold text-[#7D3520]"
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* STEP 1: DATA ANANDA */}
            {step === 1 && (
              <div className="rounded-[28px] border-2 border-[#CBECF4] bg-white p-5 sm:p-7 space-y-5">
                <div>
                  <h2 className="font-public-display text-2xl font-bold text-[#0F2A33]">
                    Langkah 1 — Data Ananda
                  </h2>
                  <p className="mt-1 text-sm text-[#0A6275]">
                    Lengkapi identitas dasar calon peserta didik sesuai Akta Kelahiran.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block sm:col-span-2 space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Nama Lengkap Ananda <span className="text-[#B3261E]">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={160}
                      className={fieldInputCls}
                      placeholder="Contoh: Aisyah Humaira"
                      value={childFullName}
                      onChange={(e) => setChildFullName(e.target.value)}
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Nama Panggilan
                    </span>
                    <input
                      type="text"
                      maxLength={60}
                      className={fieldInputCls}
                      placeholder="Contoh: Aisyah"
                      value={childNickname}
                      onChange={(e) => setChildNickname(e.target.value)}
                    />
                  </label>

                  <div className="space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Jenis Kelamin <span className="text-[#B3261E]">*</span>
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { value: 'L' as const, label: 'Laki-laki' },
                        { value: 'P' as const, label: 'Perempuan' },
                      ].map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setChildGender(opt.value)}
                          className={`min-h-[48px] rounded-2xl border-2 text-sm font-bold transition-colors cursor-pointer ${
                            childGender === opt.value
                              ? 'bg-[#E7F8FC] border-[#12C4E0] text-[#0F2A33]'
                              : 'bg-white border-[#CBECF4] text-[#0A6275] hover:bg-[#E7F8FC]/50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Tempat Lahir <span className="text-[#B3261E]">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      className={fieldInputCls}
                      placeholder="Contoh: Tangerang"
                      value={childBirthPlace}
                      onChange={(e) => setChildBirthPlace(e.target.value)}
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Tanggal Lahir <span className="text-[#B3261E]">*</span>
                    </span>
                    <input
                      type="date"
                      required
                      max={new Date().toISOString().slice(0, 10)}
                      className={fieldInputCls}
                      value={childBirthDate}
                      onChange={(e) => setChildBirthDate(e.target.value)}
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <span className="block text-sm font-bold text-[#0F2A33]">
                    Pilih Kampus Tujuan <span className="text-[#B3261E]">*</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {SPMB_CAMPUS_OPTIONS.map((opt) => {
                      const active = campus === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setCampus(opt.value)}
                          className={`text-left rounded-2xl border-2 p-4 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#E7F8FC] border-[#12C4E0]'
                              : 'bg-white border-[#CBECF4] hover:bg-[#E7F8FC]/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-public-display text-base font-bold text-[#0F2A33]">
                              {opt.label}
                            </span>
                            {active && (
                              <span className="w-6 h-6 rounded-full bg-[#55B82E] text-white flex items-center justify-center shrink-0">
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-[#0A6275] leading-snug">
                            {opt.address}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-sm font-bold text-[#0F2A33]">
                    Kelompok / Program <span className="text-[#B3261E]">*</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {SPMB_PROGRAM_OPTIONS.map((prog) => {
                      const active = programLevel === prog;
                      return (
                        <button
                          key={prog}
                          type="button"
                          onClick={() => setProgramLevel(prog)}
                          className={`min-h-[52px] px-4 py-2.5 rounded-2xl border-2 text-sm font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#FFF8DF] border-[#FFC915] text-[#0F2A33]'
                              : 'bg-white border-[#CBECF4] text-[#0A6275] hover:bg-[#E7F8FC]/40'
                          }`}
                        >
                          {prog}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <span className="block text-sm font-bold text-[#0F2A33]">
                    Catatan Khusus / Alergi / Kebiasaan (Opsional)
                  </span>
                  <textarea
                    rows={2}
                    maxLength={500}
                    className={`${fieldInputCls} py-3`}
                    placeholder="Contoh: alergi susu sapi, perlu pendampingan adaptasi minggu pertama..."
                    value={specialNote}
                    onChange={(e) => setSpecialNote(e.target.value)}
                  />
                </label>
              </div>
            )}

            {/* STEP 2: DATA WALI */}
            {step === 2 && (
              <div className="rounded-[28px] border-2 border-[#CBECF4] bg-white p-5 sm:p-7 space-y-5">
                <div>
                  <h2 className="font-public-display text-2xl font-bold text-[#0F2A33]">
                    Langkah 2 — Data Orang Tua / Wali
                  </h2>
                  <p className="mt-1 text-sm text-[#0A6275]">
                    Nomor HP/WhatsApp ini juga dipakai untuk verifikasi saat mengecek status pendaftaran.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block sm:col-span-2 space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Nama Lengkap Orang Tua / Wali <span className="text-[#B3261E]">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      className={fieldInputCls}
                      placeholder="Contoh: Ahmad Fauzi / Siti Rahma"
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                    />
                  </label>

                  <div className="space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Hubungan dengan Ananda <span className="text-[#B3261E]">*</span>
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {SPMB_GUARDIAN_RELATIONS.map((rel) => (
                        <button
                          key={rel}
                          type="button"
                          onClick={() => setGuardianRelation(rel)}
                          className={`min-h-[48px] rounded-2xl border-2 text-sm font-bold transition-colors cursor-pointer ${
                            guardianRelation === rel
                              ? 'bg-[#E7F8FC] border-[#12C4E0] text-[#0F2A33]'
                              : 'bg-white border-[#CBECF4] text-[#0A6275]'
                          }`}
                        >
                          {rel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Nomor HP / WhatsApp Aktif <span className="text-[#B3261E]">*</span>
                    </span>
                    <input
                      type="tel"
                      required
                      maxLength={30}
                      className={fieldInputCls}
                      placeholder="Contoh: 0812-3456-7890"
                      value={guardianPhone}
                      onChange={(e) => setGuardianPhone(e.target.value)}
                    />
                  </label>

                  <label className="block sm:col-span-2 space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Email Wali (Opsional)
                    </span>
                    <input
                      type="email"
                      maxLength={160}
                      className={fieldInputCls}
                      placeholder="Contoh: nama@email.com"
                      value={guardianEmail}
                      onChange={(e) => setGuardianEmail(e.target.value)}
                    />
                  </label>

                  <label className="block sm:col-span-2 space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Alamat Domisili Lengkap <span className="text-[#B3261E]">*</span>
                    </span>
                    <textarea
                      rows={3}
                      required
                      maxLength={500}
                      className={`${fieldInputCls} py-3`}
                      placeholder="Jalan, RT/RW, kelurahan, kecamatan, kota..."
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </label>
                </div>
              </div>
            )}

            {/* STEP 3: DOKUMEN & BIAYA */}
            {step === 3 && (
              <div className="rounded-[28px] border-2 border-[#CBECF4] bg-white p-5 sm:p-7 space-y-5">
                <div>
                  <h2 className="font-public-display text-2xl font-bold text-[#0F2A33]">
                    Langkah 3 — Dokumen & Informasi Biaya
                  </h2>
                  <p className="mt-1 text-sm text-[#0A6275]">
                    Unggah foto jelas atau PDF (maksimal 3 MB per file). Semua dokumen tersimpan aman di penyimpanan privat.
                  </p>
                </div>

                {/* Fee Overview Card */}
                <div className="rounded-3xl bg-[#FFF8DF] border-2 border-[#FFC915] p-5 space-y-3">
                  <div className="flex items-center gap-2 font-public-display text-lg font-bold text-[#0F2A33]">
                    <Info className="w-5 h-5 text-[#7A5400]" />
                    <span>Ringkasan Informasi Biaya</span>
                  </div>
                  <ul className="space-y-2 text-sm text-[#0F2A33]/90">
                    {SPMB_FEE_ITEMS.map((item) => (
                      <li key={item.label} className="flex flex-col sm:flex-row sm:gap-2">
                        <strong className="shrink-0">{item.label}:</strong>
                        <span>{item.detail}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-[#7A5400] font-semibold">
                    Bukti transfer pendaftaran bersifat opsional pada langkah ini dan dapat dikirimkan setelah admin mengonfirmasi nominal serta jadwal observasi melalui WhatsApp ({whatsappDisplay}).
                  </p>
                </div>

                <div className="space-y-4">
                  {renderDocUploader(
                    'spmb-doc-kk',
                    'Kartu Keluarga (KK)',
                    'Scan atau foto jelas satu halaman penuh Kartu Keluarga.',
                    true,
                    docKk,
                    setDocKk
                  )}
                  {renderDocUploader(
                    'spmb-doc-akta',
                    'Akta Kelahiran Ananda',
                    'Scan atau foto jelas Akta Kelahiran calon peserta didik.',
                    true,
                    docAkta,
                    setDocAkta
                  )}
                  {renderDocUploader(
                    'spmb-doc-payment',
                    'Bukti Transfer Pendaftaran',
                    'Unggah jika Anda sudah melakukan transfer biaya pendaftaran.',
                    false,
                    docPayment,
                    setDocPayment
                  )}
                </div>
              </div>
            )}

            {/* STEP 4: JADWAL OBSERVASI & PERSETUJUAN */}
            {step === 4 && (
              <div className="rounded-[28px] border-2 border-[#CBECF4] bg-white p-5 sm:p-7 space-y-6">
                <div>
                  <h2 className="font-public-display text-2xl font-bold text-[#0F2A33]">
                    Langkah 4 — Jadwal Observasi & Persetujuan
                  </h2>
                  <p className="mt-1 text-sm text-[#0A6275]">
                    Pilih tanggal dan sesi kunjungan observasi yang nyaman untuk ananda dan keluarga.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="flex items-center gap-1.5 text-sm font-bold text-[#0F2A33]">
                      <CalendarDays className="w-4 h-4 text-[#0A6275]" />
                      Tanggal Observasi <span className="text-[#B3261E]">*</span>
                    </span>
                    <input
                      type="date"
                      required
                      min={new Date().toISOString().slice(0, 10)}
                      className={fieldInputCls}
                      value={observationDate}
                      onChange={(e) => setObservationDate(e.target.value)}
                    />
                  </label>

                  <div className="space-y-1.5">
                    <span className="block text-sm font-bold text-[#0F2A33]">
                      Sesi Waktu Observasi <span className="text-[#B3261E]">*</span>
                    </span>
                    <div className="space-y-2">
                      {SPMB_OBSERVATION_SLOTS.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setObservationSlot(slot)}
                          className={`w-full min-h-[48px] px-4 rounded-2xl border-2 text-sm font-bold text-left flex items-center justify-between cursor-pointer transition-colors ${
                            observationSlot === slot
                              ? 'bg-[#E7F8FC] border-[#12C4E0] text-[#0F2A33]'
                              : 'bg-white border-[#CBECF4] text-[#0A6275]'
                          }`}
                        >
                          <span>{slot}</span>
                          {observationSlot === slot && (
                            <Check className="w-4 h-4 text-[#55B82E]" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <span className="block text-sm font-bold text-[#0F2A33]">
                    Catatan untuk Tim Observasi (Opsional)
                  </span>
                  <textarea
                    rows={2}
                    maxLength={400}
                    className={`${fieldInputCls} py-3`}
                    placeholder="Contoh: ananda baru bangun sekitar pukul 08.00, datang bersama ayah dan ibu."
                    value={observationNote}
                    onChange={(e) => setObservationNote(e.target.value)}
                  />
                </label>

                {/* Ringkasan Singkat */}
                <div className="rounded-3xl bg-[#E7F8FC] border-2 border-[#12C4E0]/40 p-5 space-y-2 text-sm text-[#0F2A33]">
                  <div className="flex items-center gap-2 font-public-display text-base font-bold mb-1">
                    <ClipboardCheck className="w-5 h-5 text-[#0A6275]" />
                    <span>Ringkasan Pendaftaran</span>
                  </div>
                  <div>
                    <span className="font-bold text-[#0A6275]">Ananda:</span>{' '}
                    {childFullName} ({childGender === 'P' ? 'Perempuan' : 'Laki-laki'})
                  </div>
                  <div>
                    <span className="font-bold text-[#0A6275]">Kampus & Kelompok:</span>{' '}
                    {getCampusLabel(campus)} · {programLevel}
                  </div>
                  <div>
                    <span className="font-bold text-[#0A6275]">Wali:</span>{' '}
                    {guardianName} ({guardianRelation}) · {guardianPhone}
                  </div>
                  <div>
                    <span className="font-bold text-[#0A6275]">Dokumen:</span>{' '}
                    KK ({docKk ? 'Terlampir' : 'Belum'}), Akta ({docAkta ? 'Terlampir' : 'Belum'}), Bukti Bayar ({docPayment ? 'Terlampir' : 'Belum'})
                  </div>
                </div>

                {/* Wajib Centang Persetujuan Orang Tua + Tautan Kebijakan Privasi */}
                <label className="flex items-start gap-3 rounded-3xl border-2 border-[#55B82E]/60 bg-[#EFF9EB] p-4 sm:p-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    required
                    className="w-5 h-5 mt-0.5 rounded accent-[#55B82E] shrink-0 cursor-pointer"
                  />
                  <span className="text-sm text-[#0F2A33] leading-relaxed">
                    Saya sebagai orang tua/wali menyatakan bahwa data dan dokumen yang diisi adalah benar, serta menyetujui pengolahan data ini secara privat oleh Haisya Pre School sesuai{' '}
                    <a
                      href="/kebijakan-privasi"
                      onClick={onNavigatePrivacy}
                      className="font-bold text-[#0A6275] underline hover:text-[#0F2A33]"
                    >
                      Kebijakan Privasi
                    </a>
                    . <span className="text-[#B3261E] font-bold">*</span>
                  </span>
                </label>
              </div>
            )}

            {/* Navigation Buttons */}
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={goPrevStep}
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 min-h-[52px] px-6 rounded-full border-2 border-[#CBECF4] bg-white text-[#0A6275] text-sm sm:text-base font-bold hover:bg-[#E7F8FC] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Kembali</span>
                </button>
              ) : (
                <div />
              )}

              {step < 4 ? (
                <button
                  type="button"
                  onClick={goNextStep}
                  className="inline-flex items-center justify-center gap-2 min-h-[52px] px-8 rounded-full bg-[#FFC915] text-[#0F2A33] text-base font-bold shadow-[0_6px_0_#D8A700] hover:translate-y-[1px] hover:shadow-[0_4px_0_#D8A700] transition-all cursor-pointer"
                >
                  <span>Lanjut</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting || !consentAccepted}
                  className="inline-flex items-center justify-center gap-2 min-h-[52px] px-8 rounded-full bg-[#55B82E] text-white text-base font-bold shadow-[0_6px_0_#3A861D] hover:translate-y-[1px] hover:shadow-[0_4px_0_#3A861D] disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  <ShieldCheck className="w-5 h-5" />
                  <span>{submitting ? 'Mengirim Pendaftaran...' : 'Kirim Pendaftaran'}</span>
                </button>
              )}
            </div>
          </form>
        )}

        {/* ================================================================
            MODE 2: CEK STATUS (Nomor Pendaftaran Acak + Nomor HP Wali)
            ================================================================ */}
        {mode === 'status' && (
          <div className="space-y-6">
            <form
              onSubmit={handleCheckStatus}
              className="rounded-[28px] border-2 border-[#CBECF4] bg-white p-5 sm:p-7 space-y-5"
            >
              <div>
                <h2 className="font-public-display text-2xl font-bold text-[#0F2A33]">
                  Cek Status Pendaftaran
                </h2>
                <p className="mt-1 text-sm text-[#0A6275]">
                  Masukkan nomor pendaftaran acak dan nomor HP wali yang terdaftar. Demi privasi, dokumen dan alamat tidak ditampilkan pada halaman ini.
                </p>
              </div>

              {statusError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-2xl bg-[#F8EAE4] border-2 border-[#E4C2B3] px-4 py-3 text-sm font-semibold text-[#7D3520]"
                >
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{statusError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="block text-sm font-bold text-[#0F2A33]">
                    Nomor Pendaftaran
                  </span>
                  <input
                    type="text"
                    required
                    className={`${fieldInputCls} font-mono uppercase`}
                    placeholder="SPMB-2026-XXXXXXXX"
                    value={checkCode}
                    onChange={(e) => setCheckCode(e.target.value.toUpperCase())}
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="block text-sm font-bold text-[#0F2A33]">
                    Nomor HP / WhatsApp Wali
                  </span>
                  <input
                    type="tel"
                    required
                    className={fieldInputCls}
                    placeholder="0812-3456-7890"
                    value={checkPhone}
                    onChange={(e) => setCheckPhone(e.target.value)}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={checkingStatus}
                className="inline-flex items-center justify-center gap-2 min-h-[52px] px-8 rounded-full bg-[#12C4E0] text-[#0F2A33] text-base font-bold hover:bg-[#0FB0CA] disabled:opacity-60 transition-colors cursor-pointer w-full sm:w-auto"
              >
                <Search className="w-5 h-5" />
                <span>{checkingStatus ? 'Memeriksa...' : 'Lihat Status'}</span>
              </button>
            </form>

            {statusResult && (() => {
              const meta = SPMB_STATUS_META[statusResult.status];
              return (
                <div
                  className="rounded-[28px] border-2 p-6 sm:p-7 space-y-4"
                  style={{ backgroundColor: meta.bg, borderColor: meta.border }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-[#0F2A33]">
                      {statusResult.registrationCode}
                    </span>
                    <span
                      className="rounded-full px-4 py-1.5 text-xs font-extrabold border-2 bg-white"
                      style={{ color: meta.text, borderColor: meta.border }}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <p className="text-sm sm:text-base font-semibold text-[#0F2A33]">
                    {meta.publicDesc}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl bg-white p-4 border border-[#CBECF4] text-sm text-[#0F2A33]">
                    <div>
                      <span className="block text-xs font-bold text-[#0A6275]">Ananda</span>
                      <span className="font-bold">{statusResult.childLabel}</span>
                    </div>
                    <div>
                      <span className="block text-xs font-bold text-[#0A6275]">Kampus</span>
                      <span className="font-bold">{getCampusLabel(statusResult.campus)}</span>
                    </div>
                    <div>
                      <span className="block text-xs font-bold text-[#0A6275]">Kelompok</span>
                      <span className="font-bold">{statusResult.programLevel}</span>
                    </div>
                    <div>
                      <span className="block text-xs font-bold text-[#0A6275]">Status Pembayaran</span>
                      <span className="font-bold">
                        {SPMB_PAYMENT_LABELS[statusResult.paymentStatus]}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs font-bold text-[#0A6275]">Jadwal Observasi</span>
                      <span className="font-bold">
                        {formatDateId(statusResult.observationDate)} · {statusResult.observationSlot}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs font-bold text-[#0A6275]">Terakhir Diperbarui</span>
                      <span className="font-bold">{formatDateId(statusResult.updatedAt)}</span>
                    </div>
                  </div>
                  {statusResult.publicStatusNote && (
                    <div className="rounded-2xl bg-white p-4 border-2 border-[#12C4E0]/40 text-sm text-[#0F2A33]">
                      <span className="block text-xs font-bold text-[#0A6275] mb-1">
                        Pesan dari Admin Sekolah:
                      </span>
                      <p className="leading-relaxed">{statusResult.publicStatusNote}</p>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </section>
  );
}
