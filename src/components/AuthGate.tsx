import React, { useState } from 'react';
import { apiRequest, setSessionToken } from '../lib/api';
import { supabaseClient } from '../lib/supabase';
import type { AppUser, UserRole } from '../types';
import { Banner, Button, Field, SafeLogo, inputCls } from './ui';
import {
  BRAND_POSITIONING,
  BRAND_STATEMENT,
  BRAND_TAGLINE,
  ISLAMIC_EDUCATION_PILLARS,
  NUSANTARA_IMAGES,
  NusantaraDivider,
} from './NusantaraMotifs';
import { ArrowLeft, ArrowRight, ShieldCheck, BookOpen, FileSpreadsheet, Award } from 'lucide-react';

interface AuthGateProps {
  hasAdmin: boolean;
  schoolName: string;
  schoolTagline: string;
  logoUrl: string;
  studentCount: number;
  indicatorCount: number;
  configWarning?: string;
  onAuthenticated: (user: AppUser, activeRole: UserRole) => void;
  onBackToPublic?: () => void;
}

export function AuthGate({
  schoolName,
  schoolTagline,
  logoUrl,
  studentCount,
  indicatorCount,
  onAuthenticated,
  onBackToPublic,
}: AuthGateProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [bgFailed, setBgFailed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{
        token: string | null;
        refreshToken?: string | null;
        user: AppUser;
        activeRole: UserRole;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: username.trim(),
          password,
        }),
      });
      if (res.token) {
        setSessionToken(res.token);
      }
      if (supabaseClient && res.token && res.refreshToken) {
        await supabaseClient.auth.setSession({
          access_token: res.token,
          refresh_token: res.refreshToken,
        });
      }
      onAuthenticated(res.user, res.activeRole);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F1E5] bg-nusantara-ivory flex items-center justify-center p-3 sm:p-8 lg:p-10">
      <div className="w-full max-w-[1160px] grid grid-cols-1 lg:grid-cols-12 items-stretch bg-white rounded-2xl border border-[#DFD6C3] overflow-hidden shadow-[0_28px_64px_-24px_rgba(18,61,48,0.28)]">
        {/* Left Editorial Brand Showcase — Modern Islamic Nusantara */}
        <div className="lg:col-span-7 bg-[#123D30] text-[#F6F1E5] relative overflow-hidden flex flex-col justify-between">
          {!bgFailed && (
            <img
              src={NUSANTARA_IMAGES.authEditorial}
              alt="Arsitektur pembelajaran Modern Islamic Nusantara"
              referrerPolicy="no-referrer"
              onError={() => setBgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-45"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-br from-[#0B2920]/94 via-[#123D30]/86 to-[#123D30]/78" />
          <div className="absolute inset-0 bg-nusantara-dark opacity-70" />

          <div className="relative z-10 p-6 sm:p-12 lg:p-14 flex flex-col justify-between flex-1">
            <div>
              <div className="flex items-center gap-4">
                <div className="bg-white rounded-2xl p-2 shadow-sm shrink-0 border border-[#C5A568]/30">
                  <SafeLogo
                    src={logoUrl}
                    alt={schoolName}
                    className="w-12 h-12 object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-xl font-semibold leading-tight text-white">
                    {schoolName}
                  </div>
                  <div className="text-xs text-[#DFCFA8] mt-0.5 tracking-wide">
                    {BRAND_POSITIONING}
                  </div>
                </div>
              </div>

              <NusantaraDivider tone="light" className="mt-10 max-w-xs" />

              <h1 className="mt-5 font-display text-3xl sm:text-[38px] font-semibold leading-[1.15] text-white tracking-tight max-w-xl">
                Child Development &amp; Learning Report System
              </h1>
              <p className="mt-4 font-display italic text-base sm:text-[17px] text-[#E6D4AA] leading-snug max-w-lg">
                &ldquo;{BRAND_STATEMENT}&rdquo;
              </p>
              <p className="mt-2 text-xs sm:text-[13px] text-[#D3E0D8] leading-relaxed max-w-lg">
                {BRAND_TAGLINE} Platform akademik terpadu yang menghubungkan observasi harian, evaluasi berkala, narasi raport semester, dan komunikasi orang tua — selaras dengan {schoolTagline || 'Aku Siap Masuk Sekolah'}.
              </p>
            </div>

            <div className="mt-8 sm:mt-10 pt-6 sm:pt-7 border-t border-white/15 space-y-6">
              <div className="grid grid-cols-3 gap-3 sm:gap-6">
                <div>
                  <div className="font-mono text-2xl sm:text-3xl font-semibold text-[#C5A568] tabular-nums">
                    {studentCount}
                  </div>
                  <div className="text-[11px] sm:text-xs text-[#CBD8D0] mt-1">
                    Peserta Didik
                  </div>
                </div>
                <div>
                  <div className="font-mono text-2xl sm:text-3xl font-semibold text-[#C5A568] tabular-nums">
                    {indicatorCount}
                  </div>
                  <div className="text-[11px] sm:text-xs text-[#CBD8D0] mt-1">
                    Indikator Asli
                  </div>
                </div>
                <div>
                  <div className="font-mono text-2xl sm:text-3xl font-semibold text-[#C5A568] tabular-nums">
                    7
                  </div>
                  <div className="text-[11px] sm:text-xs text-[#CBD8D0] mt-1">
                    Domain (A–H)
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10">
                <div className="text-[11px] text-[#DFCFA8] mb-2">
                  Lima Pilar Pendidikan Islam
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#E4ECE7]">
                  {ISLAMIC_EDUCATION_PILLARS.map((pillar, idx) => (
                    <React.Fragment key={pillar.number}>
                      <span className="font-medium whitespace-nowrap">{pillar.title}</span>
                      {idx < ISLAMIC_EDUCATION_PILLARS.length - 1 && (
                        <span className="text-[#C5A568]" aria-hidden="true">·</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#DCE6DF]">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#C5A568] shrink-0" />
                  <span>Akses 5 peran &amp; isolasi orang tua</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <BookOpen className="w-4 h-4 text-[#C5A568] shrink-0" />
                  <span>Skala Umum &amp; BTQ terpisah</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <FileSpreadsheet className="w-4 h-4 text-[#C5A568] shrink-0" />
                  <span>Sinkron Excel (ALL &amp; AUTO)</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Award className="w-4 h-4 text-[#C5A568] shrink-0" />
                  <span>Raport A4 11 halaman siap cetak</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Authentication Form Panel — Clean Username & Password Only */}
        <div className="lg:col-span-5 p-6 sm:p-12 flex flex-col justify-center bg-white">
          <div className="max-w-sm w-full mx-auto">
            {onBackToPublic && (
              <button
                type="button"
                onClick={onBackToPublic}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#55635B] hover:text-[#123D30] mb-6 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Portal Publik</span>
              </button>
            )}

            <div className="text-xs font-semibold text-[#267451] mb-2">
              Portal Internal
            </div>
            <h2 className="font-display text-2xl sm:text-[28px] font-semibold text-[#123D30] tracking-tight">
              Masuk ke Sistem
            </h2>

            {error && (
              <div className="mt-5">
                <Banner type="error" message={error} onDismiss={() => setError('')} />
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              <Field label="Username" required>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  className={inputCls}
                />
              </Field>

              <Field label="Password" required>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className={inputCls}
                />
              </Field>

              <Button type="submit" disabled={loading} className="w-full mt-2 py-2.5">
                <span>{loading ? 'Memverifikasi...' : 'Masuk'}</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
