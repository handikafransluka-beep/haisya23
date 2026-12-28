import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  HeartHandshake,
  Lock,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { DEFAULT_PRINCIPAL_NAME } from '../lib/constants';
import { SafeLogo } from './ui';
import { SpmbPublicPage } from './SpmbPublicPage';
import {
  ABOUT_NARRATIVE,
  ACTIVITY_FILTER_TABS,
  CAMPUS_LOCATIONS,
  CORE_HIGHLIGHTS,
  CORE_PROGRAMS,
  CORE_VALUES,
  DAILY_ACTIVITIES,
  DEVELOPMENT_ASPECTS,
  FAQ_ITEMS,
  FOUNDATION_APPROVAL_NOTE,
  HEADER_NAV_PAGES,
  HERO_INTRO,
  HERO_TITLE,
  PARENTING_ARTICLES,
  PUBLIC_PAGES,
  PUBLIC_SITE_ORIGIN,
  REPORT_JOURNEY_STEPS,
  WHATSAPP_DISPLAY,
  WHATSAPP_E164,
  resolvePublicPageFromPath,
  type ActivityFilter,
  type ParentingArticle,
  type PublicPageId,
} from './publicPortalData';

interface PublicPortalProps {
  schoolName: string;
  schoolTagline: string;
  principalName?: string;
  logoUrl: string;
  studentCount: number;
  indicatorCount: number;
  onEnterInternal: () => void;
}

const TONE_STYLES = {
  sky: { bg: '#E7F8FC', border: '#12C4E0', badgeBg: '#12C4E0', badgeText: '#0F2A33' },
  sun: { bg: '#FFF8DF', border: '#FFC915', badgeBg: '#FFC915', badgeText: '#0F2A33' },
  leaf: { bg: '#EFF9EB', border: '#55B82E', badgeBg: '#55B82E', badgeText: '#FFFFFF' },
};

function RealPhotoBox({
  hint,
  className = '',
  tone = 'sky',
  illustrationSrc,
  illustrationAlt,
}: {
  hint?: string;
  className?: string;
  tone?: 'sky' | 'sun' | 'leaf';
  illustrationSrc?: string;
  illustrationAlt?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const palette = TONE_STYLES[tone];

  if (illustrationSrc && !imgFailed) {
    return (
      <div
        className={`overflow-hidden border-2 ${className}`}
        style={{
          backgroundColor: palette.bg,
          borderColor: palette.border,
        }}
      >
        <img
          src={illustrationSrc}
          alt={illustrationAlt ?? hint ?? 'Ilustrasi kegiatan prasekolah Islam tanpa wajah'}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center text-center p-5 border-2 border-dashed ${className}`}
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
      }}
      role="img"
      aria-label={`Foto asli (tanpa wajah)${hint ? ` — ${hint}` : ''}`}
    >
      <div
        className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3 bg-white shadow-sm"
        style={{ border: `2px solid ${palette.border}` }}
      >
        <Camera className="w-6 h-6 text-[#0A6275]" />
      </div>
      <span className="font-public-display text-sm sm:text-base font-bold text-[#0F2A33]">
        Foto asli (tanpa wajah)
      </span>
      {hint && (
        <span className="mt-1 text-xs text-[#0A6275] max-w-[260px] leading-snug">
          {hint}
        </span>
      )}
    </div>
  );
}

function setMetaTag(selector: string, attr: string, value: string) {
  const el = document.querySelector(selector);
  if (el) {
    el.setAttribute(attr, value);
  }
}

export function PublicPortal({
  schoolName,
  principalName,
  logoUrl,
  indicatorCount,
  onEnterInternal,
}: PublicPortalProps) {
  const [page, setPage] = useState<PublicPageId>(() =>
    typeof window !== 'undefined' ? resolvePublicPageFromPath(window.location.pathname) : 'home'
  );
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('ALL');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string>(FAQ_ITEMS[0].id);
  const [activeArticle, setActiveArticle] = useState<ParentingArticle | null>(null);
  const [waOpen, setWaOpen] = useState(false);
  const [waCampus, setWaCampus] = useState<'pusat' | 'cabang'>('pusat');
  const [waMessage, setWaMessage] = useState<string>(CAMPUS_LOCATIONS[0].waText);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const resolvedPrincipal = principalName || DEFAULT_PRINCIPAL_NAME;
  const activeWaHref = `https://wa.me/${WHATSAPP_E164}?text=${encodeURIComponent(waMessage)}`;
  const activeMeta = useMemo(
    () => PUBLIC_PAGES.find((p) => p.id === page) ?? PUBLIC_PAGES[0],
    [page]
  );

  // Sync per-page SEO title, description, OpenGraph, Twitter, and canonical URL
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = activeMeta.title;
    setMetaTag('meta[name="description"]', 'content', activeMeta.description);
    setMetaTag('meta[property="og:title"]', 'content', activeMeta.title);
    setMetaTag('meta[property="og:description"]', 'content', activeMeta.description);
    setMetaTag('meta[name="twitter:title"]', 'content', activeMeta.title);
    setMetaTag('meta[name="twitter:description"]', 'content', activeMeta.description);
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : PUBLIC_SITE_ORIGIN;
    const fullUrl = `${origin}${activeMeta.path}`;
    setMetaTag('#canonical-link', 'href', fullUrl);
    setMetaTag('meta[property="og:url"]', 'content', fullUrl);
    setMetaTag('meta[name="robots"]', 'content', 'index, follow');
  }, [activeMeta]);

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname.startsWith('/internal')) return;
      setPage(resolvePublicPageFromPath(window.location.pathname));
      setMobileNavOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigatePage = (target: PublicPageId, e?: React.MouseEvent<HTMLAnchorElement>) => {
    if (e) e.preventDefault();
    const meta = PUBLIC_PAGES.find((p) => p.id === target) ?? PUBLIC_PAGES[0];
    setPage(target);
    setMobileNavOpen(false);
    if (typeof window !== 'undefined' && window.location.pathname !== meta.path) {
      window.history.pushState({ publicPage: target }, '', meta.path);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleSelectWaCampus = (campusId: 'pusat' | 'cabang') => {
    setWaCampus(campusId);
    const found = CAMPUS_LOCATIONS.find((c) => c.id === campusId);
    if (found) setWaMessage(found.waText);
  };

  const openWaFor = (campusId: 'pusat' | 'cabang' = 'pusat') => {
    handleSelectWaCampus(campusId);
    setWaOpen(true);
  };

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(WHATSAPP_DISPLAY);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const filteredActivities = useMemo(() => {
    if (activityFilter === 'ALL') return DAILY_ACTIVITIES;
    return DAILY_ACTIVITIES.filter((a) => a.filterKey === activityFilter);
  }, [activityFilter]);

  const headerPages = useMemo(
    () =>
      HEADER_NAV_PAGES.map((id) => PUBLIC_PAGES.find((p) => p.id === id)!).filter(Boolean),
    []
  );

  const renderCampusCards = () => (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {CAMPUS_LOCATIONS.map((campus, idx) => (
        <div
          key={campus.id}
          className="bg-white rounded-[28px] border-2 border-[#CBECF4] p-4 sm:p-5 flex flex-col gap-5"
        >
          <RealPhotoBox
            tone={idx === 0 ? 'sky' : 'sun'}
            hint={campus.photoHint}
            illustrationSrc={
              idx === 0 ? '/images/ilustrasi/hero.webp' : '/images/ilustrasi/outdoor.webp'
            }
            illustrationAlt={
              idx === 0
                ? 'Ilustrasi anak prasekolah Islam tanpa wajah berjalan menuju gedung sekolah'
                : 'Ilustrasi anak prasekolah Islam tanpa wajah berkebun di area luar ruang'
            }
            className="rounded-2xl aspect-[16/9] w-full"
          />

          <div className="px-1 flex-1 flex flex-col justify-between gap-5">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F8FC] text-[#0A6275] px-3 py-1 text-xs font-bold">
                  <MapPin className="w-3.5 h-3.5" />
                  {campus.label}
                </span>
                <span className="text-xs font-bold text-[#0A6275] tabular-nums">
                  {WHATSAPP_DISPLAY}
                </span>
              </div>
              <h3 className="mt-2.5 font-public-display text-2xl font-bold text-[#0F2A33]">
                {campus.listingName}
              </h3>
              <p className="mt-1.5 text-sm text-[#0F2A33]/85 leading-relaxed">
                {campus.address}
              </p>
              <p className="mt-1.5 text-xs text-[#0A6275] font-medium">
                {campus.areaNote}
              </p>
            </div>

            <div className="pt-4 border-t-2 border-[#E7F8FC] flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={() => openWaFor(campus.id)}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-full bg-[#55B82E] text-white text-sm font-bold hover:bg-[#469C24] transition-colors cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Chat {campus.badge}</span>
              </button>
              <a
                href={campus.shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-5 rounded-full border-2 border-[#FFC915] bg-[#FFF8DF] text-[#0F2A33] text-sm font-bold hover:bg-[#FFEFA8] transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Profil Google</span>
              </a>
              <a
                href={campus.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-5 rounded-full border-2 border-[#CBECF4] text-[#0A6275] text-sm font-bold hover:bg-[#E7F8FC] transition-colors"
              >
                <MapPin className="w-4 h-4" />
                <span>Maps</span>
              </a>
            </div>
          </div>
        </div>
      ))}
    </div>
  );

  const renderPageHeader = (badge: string, title: string, subtitle: string) => (
    <section className="bg-[#E7F8FC] public-dots-bg py-10 sm:py-14 border-b-2 border-[#12C4E0]/20">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
        <div className="max-w-3xl">
          <div className="inline-block rounded-full bg-white border-2 border-[#12C4E0] px-4 py-1.5 text-xs font-bold text-[#0A6275] mb-3">
            {badge}
          </div>
          <h1 className="font-public-display text-3xl sm:text-5xl font-extrabold text-[#0F2A33] leading-tight">
            {title}
          </h1>
          <p className="mt-3 text-base sm:text-lg text-[#0F2A33]/85 leading-relaxed">
            {subtitle}
          </p>
        </div>
      </div>
    </section>
  );

  return (
    <div className="public-portal min-h-screen bg-[#FFFFFF] text-[#0F2A33] flex flex-col overflow-x-clip">
      {/* ------------------------------------------------------------------
          TOP NAVIGATION — Clean Multi-Page Header + Portal Internal
          ------------------------------------------------------------------ */}
      <header className="sticky top-0 z-40 h-[72px] bg-[#FFFFFF]/95 backdrop-blur-xs border-b-2 border-[#E7F8FC]">
        <div className="max-w-[1240px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          <a
            href="/"
            onClick={(e) => navigatePage('home', e)}
            className="flex items-center gap-2.5 min-w-0"
          >
            <div className="bg-[#E7F8FC] rounded-2xl p-1 shrink-0 border-2 border-[#12C4E0]/40">
              <SafeLogo
                src={logoUrl}
                alt={`Logo ${schoolName}`}
                className="w-9 h-9 object-contain"
              />
            </div>
            <span className="font-public-display text-lg sm:text-xl font-bold text-[#0F2A33] truncate">
              {schoolName}
            </span>
          </a>

          <nav
            aria-label="Navigasi Utama"
            className="hidden xl:flex items-center gap-2 text-sm font-semibold"
          >
            {headerPages.map((item) => {
              const active = page === item.id;
              return (
                <a
                  key={item.id}
                  href={item.path}
                  onClick={(e) => navigatePage(item.id, e)}
                  className={`whitespace-nowrap shrink-0 transition-colors px-2.5 py-1.5 rounded-full ${
                    active
                      ? 'bg-[#E7F8FC] text-[#0F2A33] font-bold'
                      : 'public-link hover:bg-[#E7F8FC]/60'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEnterInternal}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 sm:px-5 rounded-full bg-[#0F2A33] text-white text-xs sm:text-sm font-bold hover:bg-[#0A6275] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#12C4E0]"
            >
              <Lock className="w-4 h-4 text-[#FFC915]" />
              <span className="hidden sm:inline">Portal Internal</span>
              <span className="sm:hidden">Masuk</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="xl:hidden inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#E7F8FC] text-[#0F2A33] hover:bg-[#12C4E0]/20 cursor-pointer"
              aria-label="Toggle navigasi"
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <nav
            aria-label="Navigasi Mobile"
            className="xl:hidden bg-white border-b-2 border-[#E7F8FC] px-4 py-3 flex flex-col gap-1 shadow-lg max-h-[calc(100dvh-72px)] overflow-y-auto"
          >
            {PUBLIC_PAGES.map((item) => {
              const active = page === item.id;
              return (
                <a
                  key={item.id}
                  href={item.path}
                  onClick={(e) => navigatePage(item.id, e)}
                  className={`min-h-[48px] px-4 rounded-2xl flex items-center text-base font-bold ${
                    active ? 'bg-[#E7F8FC] text-[#0F2A33]' : 'text-[#0A6275] hover:bg-[#E7F8FC]/60'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* ================================================================
            PAGE 1: BERANDA (Exact order requested by user)
            1. Hero  2. Keunggulan singkat  3. Nilai  4. Program
            5. Keseharian  6. Peran orang tua  7. Dua kampus
            ================================================================ */}
        {page === 'home' && (
          <>
            {/* 1. HERO */}
            <section className="bg-[#E7F8FC] public-dots-bg py-10 sm:py-16 lg:py-20">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                  <div className="lg:col-span-7">
                    <div className="inline-flex items-center gap-2 rounded-full bg-white border-2 border-[#12C4E0] px-4 py-2 text-xs sm:text-sm font-bold text-[#0A6275] mb-5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#55B82E]" aria-hidden="true" />
                      <span>Prasekolah Islam · Kecamatan Pinang, Kota Tangerang</span>
                    </div>

                    <h1 className="font-public-display text-4xl sm:text-5xl lg:text-[56px] font-extrabold leading-[1.1] text-[#0F2A33]">
                      {HERO_TITLE}
                    </h1>

                    <p className="mt-4 sm:mt-5 text-base sm:text-lg text-[#0F2A33]/85 leading-relaxed max-w-xl">
                      {HERO_INTRO}
                    </p>

                    <div className="mt-7 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                      <a
                        href="/spmb"
                        onClick={(e) => navigatePage('spmb', e)}
                        className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-full bg-[#FFC915] text-[#0F2A33] text-base font-bold shadow-[0_6px_0_#D8A700] hover:translate-y-[1px] hover:shadow-[0_4px_0_#D8A700] transition-all"
                      >
                        <span>Daftar SPMB</span>
                        <ArrowRight className="w-5 h-5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => openWaFor('pusat')}
                        className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-full bg-white text-[#0A6275] border-2 border-[#12C4E0] text-base font-bold hover:bg-[#12C4E0]/10 transition-colors cursor-pointer"
                      >
                        <MessageCircle className="w-5 h-5" />
                        <span>Jadwalkan Kunjungan</span>
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-5">
                    <div className="bg-white rounded-[32px] p-3.5 sm:p-4 border-2 border-[#12C4E0] shadow-[0_18px_40px_-24px_rgba(15,42,51,0.25)]">
                      <RealPhotoBox
                        tone="sky"
                        hint="Suasana ruang kelas & area bermain Haisya Pre School"
                        illustrationSrc="/images/ilustrasi/hero.webp"
                        illustrationAlt="Ilustrasi dua anak prasekolah Islam tanpa wajah berjalan ke sekolah membawa tas"
                        className="rounded-[24px] aspect-[16/9] w-full"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. KEUNGGULAN SINGKAT */}
            <section className="py-12 sm:py-16 bg-[#FFFFFF]">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {CORE_HIGHLIGHTS.map((item) => (
                    <div
                      key={item.title}
                      className="rounded-3xl bg-white border-2 p-5"
                      style={{ borderColor: item.color }}
                    >
                      <div
                        className="w-3.5 h-3.5 rounded-full mb-3"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <h2 className="font-public-display text-lg font-bold text-[#0F2A33] leading-snug">
                        {item.title}
                      </h2>
                      <p className="mt-1.5 text-sm text-[#0F2A33]/80 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* 3. NILAI (Bertauhid, Beradab, Mandiri, Siap belajar) */}
            <section className="py-12 sm:py-16 bg-[#E7F8FC] border-y-2 border-[#12C4E0]/20">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                  <div className="max-w-xl">
                    <div className="inline-block rounded-full bg-white text-[#0A6275] font-bold text-xs px-3.5 py-1.5 mb-2.5">
                      Nilai Utama
                    </div>
                    <h2 className="font-public-display text-2xl sm:text-4xl font-extrabold text-[#0F2A33]">
                      Empat Nilai yang Kami Tumbuhkan
                    </h2>
                  </div>
                  <a
                    href="/tentang"
                    onClick={(e) => navigatePage('tentang', e)}
                    className="inline-flex items-center gap-1.5 text-sm font-bold public-link hover:underline"
                  >
                    <span>Tentang Haisya</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {CORE_VALUES.map((val) => (
                    <div
                      key={val.title}
                      className="bg-white rounded-3xl border-2 p-5 sm:p-6"
                      style={{ borderColor: val.accent }}
                    >
                      <span
                        className="inline-flex items-center justify-center w-9 h-9 rounded-full font-public-display text-sm font-extrabold text-[#0F2A33]"
                        style={{ backgroundColor: val.accent }}
                      >
                        {val.number}
                      </span>
                      <h3 className="mt-3 font-public-display text-2xl font-bold text-[#0F2A33]">
                        {val.title}
                      </h3>
                      <p className="mt-1.5 text-sm text-[#0F2A33]/80 leading-relaxed">
                        {val.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* 4. PROGRAM (Al-Qur'an dan doa; Adab dan kemandirian; Kesiapan sekolah) */}
            <section className="py-12 sm:py-16 bg-[#FFFFFF]">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                  <div className="max-w-xl">
                    <div className="inline-block rounded-full bg-[#E7F8FC] text-[#0A6275] font-bold text-xs px-3.5 py-1.5 mb-2.5">
                      Program Pendidikan
                    </div>
                    <h2 className="font-public-display text-2xl sm:text-4xl font-extrabold text-[#0F2A33]">
                      Tiga Program Utama Haisya
                    </h2>
                  </div>
                  <a
                    href="/program"
                    onClick={(e) => navigatePage('program', e)}
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-full border-2 border-[#12C4E0] text-[#0A6275] text-sm font-bold hover:bg-[#E7F8FC] transition-colors w-fit"
                  >
                    <span>Detail Program</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {CORE_PROGRAMS.map((prog) => {
                    const palette = TONE_STYLES[prog.tone];
                    return (
                      <article key={prog.id} className="public-card p-4 flex flex-col gap-4">
                        <RealPhotoBox
                          tone={prog.tone}
                          hint={prog.photoHint}
                          illustrationSrc={prog.illustrationSrc}
                          illustrationAlt={prog.illustrationAlt}
                          className="rounded-2xl aspect-[4/3] w-full"
                        />
                        <div className="px-1 pb-1">
                          <span
                            className="inline-block rounded-full px-3 py-1 text-xs font-bold"
                            style={{ backgroundColor: palette.badgeBg, color: palette.badgeText }}
                          >
                            Program {prog.number}
                          </span>
                          <h3 className="mt-2.5 font-public-display text-2xl font-bold text-[#0F2A33]">
                            {prog.title}
                          </h3>
                          <p className="mt-1.5 text-sm text-[#0F2A33]/80 leading-relaxed">
                            {prog.summary}
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 5. KESEHARIAN */}
            <section className="py-12 sm:py-16 bg-[#E7F8FC] border-y-2 border-[#12C4E0]/20">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                  <div className="max-w-xl">
                    <div className="inline-block rounded-full bg-white text-[#0A6275] font-bold text-xs px-3.5 py-1.5 mb-2.5">
                      Ritme Harian
                    </div>
                    <h2 className="font-public-display text-2xl sm:text-4xl font-extrabold text-[#0F2A33]">
                      Sehari di Haisya
                    </h2>
                  </div>
                  <a
                    href="/sehari-di-haisya"
                    onClick={(e) => navigatePage('sehari', e)}
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-full bg-[#12C4E0] text-[#0F2A33] text-sm font-bold hover:bg-[#0FB2CC] transition-colors w-fit"
                  >
                    <span>Lihat Jadwal Lengkap</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {DAILY_ACTIVITIES.slice(0, 3).map((act) => (
                    <article key={act.id} className="bg-white rounded-3xl border-2 border-[#CBECF4] p-5">
                      <span className="inline-block rounded-full bg-[#FFF8DF] border border-[#FFC915] px-3 py-1 text-xs font-bold text-[#0F2A33]">
                        {act.timeRange}
                      </span>
                      <h3 className="mt-3 font-public-display text-xl font-bold text-[#0F2A33]">
                        {act.title}
                      </h3>
                      <p className="mt-1.5 text-sm text-[#0F2A33]/80 leading-relaxed">
                        {act.description}
                      </p>
                    </article>
                  ))}
                </div>
              </div>
            </section>

            {/* 6. PERAN ORANG TUA */}
            <section className="py-12 sm:py-16 bg-[#FFFFFF]">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
                <div className="rounded-[32px] bg-[#0F2A33] text-white p-6 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                  <div className="lg:col-span-7">
                    <div className="inline-flex items-center gap-2 rounded-full bg-[#12C4E0] text-[#0F2A33] font-bold text-xs px-3.5 py-1.5 mb-3">
                      <HeartHandshake className="w-4 h-4" />
                      <span>Kemitraan Orang Tua &amp; Sekolah</span>
                    </div>
                    <h2 className="font-public-display text-2xl sm:text-4xl font-extrabold text-white leading-tight">
                      Peran Orang Tua dalam Setiap Langkah Tumbuh Kembang
                    </h2>
                    <p className="mt-3 text-sm sm:text-base text-[#D7EEF3] leading-relaxed max-w-2xl">
                      Pembiasaan di sekolah akan tumbuh lebih kokoh bila berjalan selaras bersama keluarga di rumah. Melalui Portal Internal yang privat, ayah dan bunda dapat memantau kehadiran, catatan harian, hingga raport semester ananda dengan tenang.
                    </p>
                    <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <button
                        type="button"
                        onClick={onEnterInternal}
                        className="inline-flex items-center justify-center gap-2 min-h-[48px] px-7 rounded-full bg-[#FFC915] text-[#0F2A33] text-sm font-bold hover:bg-[#FFD642] transition-colors cursor-pointer"
                      >
                        <Lock className="w-4 h-4" />
                        <span>Masuk Portal Orang Tua</span>
                      </button>
                      <a
                        href="/artikel-parenting"
                        onClick={(e) => navigatePage('artikel', e)}
                        className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-full border-2 border-white/30 text-white text-sm font-bold hover:bg-white/10 transition-colors"
                      >
                        <BookOpen className="w-4 h-4" />
                        <span>Artikel Parenting</span>
                      </a>
                    </div>
                  </div>
                  <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                    {REPORT_JOURNEY_STEPS.map((step) => (
                      <div key={step.number} className="rounded-2xl bg-white/10 border border-white/15 p-4">
                        <span
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full font-public-display text-xs font-extrabold text-[#0F2A33]"
                          style={{ backgroundColor: step.dotColor }}
                        >
                          {step.number}
                        </span>
                        <div className="mt-2 font-public-display text-base font-bold text-white">
                          {step.title}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* 7. DUA KAMPUS */}
            <section className="py-12 sm:py-16 bg-[#E7F8FC] border-t-2 border-[#12C4E0]/20">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                  <div className="max-w-xl">
                    <div className="inline-block rounded-full bg-white text-[#0A6275] font-bold text-xs px-3.5 py-1.5 mb-2.5">
                      Lokasi Kampus
                    </div>
                    <h2 className="font-public-display text-2xl sm:text-4xl font-extrabold text-[#0F2A33]">
                      Dua Kampus di Kecamatan Pinang, Tangerang
                    </h2>
                  </div>
                  <a
                    href="/kontak"
                    onClick={(e) => navigatePage('kontak', e)}
                    className="inline-flex items-center gap-1.5 text-sm font-bold public-link hover:underline"
                  >
                    <span>Halaman Kontak</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>
                {renderCampusCards()}
              </div>
            </section>
          </>
        )}

        {/* ================================================================
            PAGE 2: TENTANG
            ================================================================ */}
        {page === 'tentang' && (
          <>
            {renderPageHeader(
              'Tentang Haisya',
              schoolName,
              ABOUT_NARRATIVE
            )}

            <section className="py-12 sm:py-16 bg-[#FFFFFF]">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6 space-y-10">
                {/* Foundation approval notice */}
                <div className="rounded-3xl bg-[#FFF8DF] border-2 border-[#FFC915] p-5 flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#0F2A33] shrink-0 mt-0.5" />
                  <p className="text-sm text-[#0F2A33] font-semibold leading-relaxed">
                    {FOUNDATION_APPROVAL_NOTE}
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                  <div className="lg:col-span-5">
                    <RealPhotoBox
                      tone="leaf"
                      hint="Lingkungan kelas & sudut belajar (tanpa wajah anak)"
                      illustrationSrc="/images/ilustrasi/adab.webp"
                      illustrationAlt="Ilustrasi anak prasekolah Islam memberi salam kepada ustadzah berjilbab tanpa wajah"
                      className="rounded-[28px] aspect-[4/3] w-full"
                    />
                  </div>
                  <div className="lg:col-span-7 space-y-5">
                    <h2 className="font-public-display text-2xl sm:text-3xl font-extrabold text-[#0F2A33]">
                      Sambutan Kepala Sekolah
                    </h2>
                    <blockquote className="rounded-3xl bg-[#E7F8FC] border-2 border-[#12C4E0] p-6 text-base text-[#0F2A33] leading-relaxed">
                      <p className="italic">
                        &ldquo;Setiap anak adalah amanah yang bertumbuh dengan irama uniknya sendiri. Tugas kami bukan menyeragamkan, melainkan menyemai iman, akhlak, kemandirian, dan rasa ingin tahu melalui pendampingan yang jujur dan transparan bersama keluarga.&rdquo;
                      </p>
                      <footer className="mt-3 text-sm font-bold text-[#0F2A33] not-italic">
                        {resolvedPrincipal}
                        <span className="font-normal text-[#0A6275]">
                          {' '}· Kepala Sekolah {schoolName}
                        </span>
                      </footer>
                    </blockquote>
                  </div>
                </div>

                {/* Draf Visi & Misi (menunggu pengesahan yayasan) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="rounded-3xl border-2 border-[#CBECF4] bg-white p-6">
                    <span className="inline-block rounded-full bg-[#FFF8DF] border border-[#FFC915] px-3 py-1 text-xs font-bold text-[#0F2A33]">
                      Draf Visi — Menunggu Pengesahan Yayasan
                    </span>
                    <p className="mt-3 text-sm sm:text-base text-[#0F2A33]/85 leading-relaxed">
                      Menjadi prasekolah Islam yang membantu ananda mengenal Allah, berakhlak baik, mandiri, dan siap melanjutkan pendidikan dengan penuh kegembiraan di atas Al-Qur’an dan Sunnah sesuai pemahaman salafush shalih.
                    </p>
                  </div>
                  <div className="rounded-3xl border-2 border-[#CBECF4] bg-white p-6">
                    <span className="inline-block rounded-full bg-[#FFF8DF] border border-[#FFC915] px-3 py-1 text-xs font-bold text-[#0F2A33]">
                      Draf Misi — Menunggu Pengesahan Yayasan
                    </span>
                    <ul className="mt-3 space-y-2 text-sm text-[#0F2A33]/85 leading-relaxed">
                      <li>• Menanamkan kecintaan kepada Allah, Al-Qur’an, dan doa harian sejak dini.</li>
                      <li>• Membiasakan adab kepada orang tua, guru, dan sesama teman dalam keseharian.</li>
                      <li>• Melatih kemandirian dan kesiapan belajar sesuai tahap perkembangan anak.</li>
                      <li>• Membangun komunikasi yang jujur dan menjaga privasi bersama keluarga.</li>
                    </ul>
                  </div>
                </div>

                <div>
                  <h2 className="font-public-display text-2xl sm:text-3xl font-extrabold text-[#0F2A33] mb-5">
                    Nilai Utama {schoolName}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {CORE_VALUES.map((val) => (
                      <div
                        key={val.title}
                        className="rounded-3xl border-2 p-5"
                        style={{ backgroundColor: val.bg, borderColor: val.accent }}
                      >
                        <h3 className="font-public-display text-xl font-bold text-[#0F2A33]">
                          {val.title}
                        </h3>
                        <p className="mt-1.5 text-sm text-[#0F2A33]/85 leading-relaxed">
                          {val.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ================================================================
            PAGE 3: PROGRAM
            ================================================================ */}
        {page === 'program' && (
          <>
            {renderPageHeader(
              'Program Pendidikan',
              'Tiga Program Utama Haisya Pre School',
              'Al-Qur’an dan doa; Adab dan kemandirian; serta Kesiapan sekolah — dirancang bertahap sesuai usia anak tanpa tekanan angka ranking.'
            )}

            <section className="py-12 sm:py-16 bg-[#FFFFFF]">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6 space-y-10">
                <div className="space-y-6">
                  {CORE_PROGRAMS.map((prog, idx) => {
                    const palette = TONE_STYLES[prog.tone];
                    return (
                      <article
                        key={prog.id}
                        className="rounded-[28px] border-2 bg-white p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
                        style={{ borderColor: palette.border }}
                      >
                        <div className={`lg:col-span-5 ${idx % 2 === 1 ? 'lg:order-2' : ''}`}>
                          <RealPhotoBox
                            tone={prog.tone}
                            hint={prog.photoHint}
                            illustrationSrc={prog.illustrationSrc}
                            illustrationAlt={prog.illustrationAlt}
                            className="rounded-2xl aspect-[4/3] w-full"
                          />
                        </div>
                        <div className={`lg:col-span-7 ${idx % 2 === 1 ? 'lg:order-1' : ''}`}>
                          <span
                            className="inline-block rounded-full px-3.5 py-1 text-xs font-bold"
                            style={{ backgroundColor: palette.badgeBg, color: palette.badgeText }}
                          >
                            Program {prog.number}
                          </span>
                          <h2 className="mt-3 font-public-display text-2xl sm:text-3xl font-extrabold text-[#0F2A33]">
                            {prog.title}
                          </h2>
                          <p className="mt-2 text-sm sm:text-base text-[#0F2A33]/85 leading-relaxed">
                            {prog.summary}
                          </p>
                          <ul className="mt-4 space-y-2 text-sm text-[#0F2A33]">
                            {prog.points.map((pt) => (
                              <li key={pt} className="flex items-start gap-2.5">
                                <Check className="w-4 h-4 text-[#55B82E] shrink-0 mt-1" />
                                <span>{pt}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Aspek Tumbuh Kembang & Sistem Laporan */}
                <div className="rounded-[28px] bg-[#E7F8FC] border-2 border-[#12C4E0]/40 p-6 sm:p-8 space-y-5">
                  <div className="max-w-2xl">
                    <h2 className="font-public-display text-2xl sm:text-3xl font-extrabold text-[#0F2A33]">
                      Aspek Perkembangan &amp; Skala Laporan
                    </h2>
                    <p className="mt-1.5 text-sm text-[#0A6275] leading-relaxed">
                      Lebih dari {indicatorCount} indikator observasi dipantau bertahap menggunakan skala Umum (BB · MB · BSH · BSB) dan skala BTQ terpisah (Maqbul · Jayyid · Jayyid Jiddan · Mumtaz).
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm text-[#0F2A33]">
                    {DEVELOPMENT_ASPECTS.map((asp) => (
                      <div
                        key={asp.code}
                        className={`flex items-center gap-3 rounded-2xl px-4 py-3 border-2 ${
                          asp.btq
                            ? 'bg-[#FFF8DF] border-[#FFC915]'
                            : 'bg-white border-[#CBECF4]'
                        }`}
                      >
                        <span
                          className="w-7 h-7 rounded-full flex items-center justify-center font-public-display text-xs font-extrabold shrink-0 text-[#0F2A33]"
                          style={{ backgroundColor: asp.btq ? '#FFC915' : '#12C4E0' }}
                        >
                          {asp.code}
                        </span>
                        <span className="font-bold">{asp.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ================================================================
            PAGE 4: SEHARI DI HAISYA
            ================================================================ */}
        {page === 'sehari' && (
          <>
            {renderPageHeader(
              'Ritme Keseharian',
              'Sehari di Haisya',
              'Alur kegiatan yang seimbang dari penyambutan pagi, Al-Qur’an dan doa, eksplorasi belajar, kemandirian, gerak luar ruang, hingga doa pulang.'
            )}

            <section className="py-12 sm:py-16 bg-[#FFFFFF]">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6 space-y-7">
                <div className="flex flex-nowrap overflow-x-auto scrollbar-none items-center gap-2 pb-1">
                  {ACTIVITY_FILTER_TABS.map((tab) => {
                    const active = activityFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setActivityFilter(tab.key)}
                        className={`min-h-[48px] px-5 rounded-full text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer border-2 ${
                          active
                            ? 'bg-[#0F2A33] text-white border-[#0F2A33]'
                            : 'bg-white text-[#0A6275] border-[#CBECF4] hover:border-[#12C4E0]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredActivities.map((act) => {
                    const palette = TONE_STYLES[act.tone];
                    return (
                      <article key={act.id} className="public-card p-4 flex flex-col gap-4">
                        <RealPhotoBox
                          tone={act.tone}
                          hint={act.photoHint}
                          illustrationSrc={act.illustrationSrc}
                          illustrationAlt={act.illustrationAlt}
                          className="rounded-2xl aspect-[4/3] w-full"
                        />
                        <div className="px-1 flex-1 flex flex-col justify-between gap-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                              <span
                                className="rounded-full px-3 py-1"
                                style={{
                                  backgroundColor: palette.badgeBg,
                                  color: palette.badgeText,
                                }}
                              >
                                {act.timeRange}
                              </span>
                              <span className="text-[#0A6275]">{act.categoryLabel}</span>
                            </div>
                            <h2 className="mt-2.5 font-public-display text-xl font-bold text-[#0F2A33]">
                              {act.title}
                            </h2>
                            <p className="mt-1.5 text-sm text-[#0F2A33]/80 leading-relaxed">
                              {act.description}
                            </p>
                          </div>
                          <div className="pt-3 border-t-2 border-[#E7F8FC] text-xs sm:text-sm text-[#0F2A33]">
                            <span className="font-bold text-[#0A6275]">Saran di rumah:</span>{' '}
                            {act.homeTip}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        )}

        {/* ================================================================
            PAGE 5: ARTIKEL PARENTING
            ================================================================ */}
        {page === 'artikel' && (
          <>
            {renderPageHeader(
              'Bacaan Orang Tua',
              'Artikel Parenting',
              'Catatan ringkas dan praktis untuk menemani ayah dan bunda menanamkan tauhid, adab, kemandirian, dan kesiapan sekolah di rumah.'
            )}

            <section className="py-12 sm:py-16 bg-[#FFFFFF]">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {PARENTING_ARTICLES.map((art) => {
                    const palette = TONE_STYLES[art.tone];
                    return (
                      <article key={art.id} className="public-card p-6 flex flex-col justify-between gap-5">
                        <div>
                          <div className="flex items-center gap-2 text-xs font-bold">
                            <span
                              className="rounded-full px-3 py-1"
                              style={{
                                backgroundColor: palette.badgeBg,
                                color: palette.badgeText,
                              }}
                            >
                              {art.category}
                            </span>
                            <span className="text-[#0A6275]">{art.readTime}</span>
                          </div>
                          <h2 className="mt-3 font-public-display text-2xl font-bold text-[#0F2A33] leading-snug">
                            {art.title}
                          </h2>
                          <p className="mt-2 text-sm sm:text-base text-[#0F2A33]/80 leading-relaxed">
                            {art.excerpt}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveArticle(art)}
                          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-full bg-[#E7F8FC] text-[#0A6275] text-sm font-bold hover:bg-[#12C4E0] hover:text-[#0F2A33] transition-colors w-fit cursor-pointer"
                        >
                          <span>Baca Selengkapnya</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </article>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        )}

        {/* ================================================================
            PAGE 6: FAQ
            ================================================================ */}
        {page === 'faq' && (
          <>
            {renderPageHeader(
              'Pertanyaan Umum',
              'FAQ Haisya Pre School',
              'Informasi singkat seputar lokasi dua kampus, cara penilaian perkembangan anak, privasi data, serta pendaftaran kunjungan.'
            )}

            <section className="py-12 sm:py-16 bg-[#FFFFFF]">
              <div className="max-w-[920px] mx-auto px-4 sm:px-6 space-y-3">
                {FAQ_ITEMS.map((item) => {
                  const isOpen = openFaqId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`bg-white rounded-3xl border-2 transition-colors overflow-hidden ${
                        isOpen ? 'border-[#12C4E0]' : 'border-[#CBECF4]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                        aria-expanded={isOpen}
                        className="w-full min-h-[64px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                      >
                        <span className="font-public-display text-base sm:text-lg font-bold text-[#0F2A33]">
                          {item.question}
                        </span>
                        <span
                          className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors"
                          style={{ backgroundColor: isOpen ? '#FFC915' : '#E7F8FC' }}
                        >
                          <ChevronDown
                            className={`w-5 h-5 text-[#0F2A33] transition-transform duration-200 ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </span>
                      </button>
                      {isOpen && (
                        <div className="px-5 sm:px-6 pb-5 text-sm sm:text-base text-[#0F2A33]/85 leading-relaxed">
                          {item.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* ================================================================
            PAGE 7: KONTAK
            ================================================================ */}
        {page === 'kontak' && (
          <>
            {renderPageHeader(
              'Kunjungan & Informasi',
              'Kontak & Lokasi Dua Kampus',
              'Silakan hubungi WhatsApp resmi kami untuk jadwal kunjungan ke Kampus Pusat (Sudimara Pinang) maupun Cabang Duta Bintaro (Kunciran, Kota Tangerang).'
            )}

            <section className="py-12 sm:py-16 bg-[#FFFFFF]">
              <div className="max-w-[1240px] mx-auto px-4 sm:px-6 space-y-8">
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                  <a
                    href="/spmb"
                    onClick={(e) => navigatePage('spmb', e)}
                    className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-full bg-[#FFC915] text-[#0F2A33] text-base font-bold shadow-[0_6px_0_#D8A700] hover:translate-y-[1px] hover:shadow-[0_4px_0_#D8A700] transition-all"
                  >
                    <span>Daftar SPMB Online</span>
                    <ArrowRight className="w-5 h-5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => openWaFor('pusat')}
                    className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-full bg-[#55B82E] text-white text-base font-bold hover:bg-[#469C24] transition-colors cursor-pointer"
                  >
                    <MessageCircle className="w-5 h-5" />
                    <span>WhatsApp: {WHATSAPP_DISPLAY}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    className="inline-flex items-center justify-center gap-2 min-h-[52px] px-6 rounded-full border-2 border-[#12C4E0] bg-white text-[#0A6275] text-sm font-bold hover:bg-[#E7F8FC] transition-colors cursor-pointer"
                  >
                    {copiedPhone ? (
                      <>
                        <Check className="w-4 h-4 text-[#55B82E]" />
                        <span>Nomor Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Salin Nomor</span>
                      </>
                    )}
                  </button>
                </div>

                {renderCampusCards()}
              </div>
            </section>
          </>
        )}

        {/* ================================================================
            PAGE 8: SPMB (Pendaftaran Murid Baru 4 Langkah + Cek Status)
            ================================================================ */}
        {page === 'spmb' && (
          <>
            {renderPageHeader(
              'Penerimaan Murid Baru',
              'SPMB Haisya Pre School',
              'Lengkapi pendaftaran dalam 4 langkah mudah: data ananda, data wali, dokumen privat & informasi biaya, serta pilih jadwal observasi.'
            )}
            <SpmbPublicPage
              whatsappE164={WHATSAPP_E164}
              whatsappDisplay={WHATSAPP_DISPLAY}
              onNavigatePrivacy={(e) => navigatePage('privasi', e)}
            />
          </>
        )}

        {/* ================================================================
            PAGE 9: KEBIJAKAN PRIVASI
            ================================================================ */}
        {page === 'privasi' && (
          <>
            {renderPageHeader(
              'Perlindungan Data Anak',
              'Kebijakan Privasi',
              'Komitmen Haisya Pre School dalam menjaga privasi nama, wajah, catatan perkembangan, dan dokumentasi setiap peserta didik.'
            )}

            <section className="py-12 sm:py-16 bg-[#FFFFFF]">
              <div className="max-w-[920px] mx-auto px-4 sm:px-6 space-y-5">
                {[
                  {
                    title: '1. Tanpa Publikasi Identitas & Wajah Anak di Web Publik',
                    body: 'Halaman publik Haisya Pre School tidak menampilkan nama anak, jumlah murid aktif, nilai perkembangan, maupun foto wajah peserta didik. Seluruh ruang foto publik hanya digunakan untuk foto lingkungan dan kegiatan tanpa menampilkan wajah anak.',
                  },
                  {
                    title: '2. Pemisahan Akses Portal Internal (/internal)',
                    body: 'Data absensi, observasi harian, evaluasi mingguan/bulanan, portofolio individual, dan raport semester disimpan secara terpisah di balik gerbang Portal Internal yang hanya dapat diakses oleh pihak sekolah dan orang tua terdaftar menggunakan akun masing-masing.',
                  },
                  {
                    title: '3. Komunikasi & Kontak Orang Tua',
                    body: 'Nomor WhatsApp resmi (0896-3682-9238) hanya digunakan untuk layanan informasi sekolah, penjadwalan kunjungan, dan komunikasi wali murid. Kami tidak membagikan data pribadi calon maupun wali murid kepada pihak ketiga.',
                  },
                  {
                    title: '4. Permintaan Perubahan atau Penghapusan Data',
                    body: 'Orang tua atau wali dapat mengajukan permintaan koreksi atau penghapusan dokumentasi/data melalui layanan informasi resmi WhatsApp 0896-3682-9238 atau langsung kepada Kepala Sekolah.',
                  },
                ].map((sec) => (
                  <div
                    key={sec.title}
                    className="rounded-3xl border-2 border-[#CBECF4] bg-white p-6"
                  >
                    <h2 className="font-public-display text-xl font-bold text-[#0F2A33]">
                      {sec.title}
                    </h2>
                    <p className="mt-2 text-sm sm:text-base text-[#0F2A33]/85 leading-relaxed">
                      {sec.body}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>

      {/* Footer with links to ALL 8 public pages + /internal */}
      <footer className="bg-[#0F2A33] text-[#D7EEF3]">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-4">
            <div className="flex items-center gap-3">
              <div className="bg-white rounded-2xl p-1.5 shrink-0">
                <SafeLogo
                  src={logoUrl}
                  alt={`Logo ${schoolName}`}
                  className="w-8 h-8 object-contain"
                />
              </div>
              <div className="font-public-display text-xl font-bold text-white">
                {schoolName}
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#C4E1E8]">
              {ABOUT_NARRATIVE}
            </p>
            <div className="mt-3 text-sm text-[#E7F8FC]">
              <span className="text-[#9AC5D0]">Kepala Sekolah: </span>
              <span className="font-bold text-white">{resolvedPrincipal}</span>
            </div>
          </div>

          <div className="md:col-span-3">
            <div className="font-public-display text-base font-bold text-white mb-3">
              Menu Halaman
            </div>
            <ul className="space-y-1.5 text-sm">
              {PUBLIC_PAGES.map((item) => (
                <li key={item.id}>
                  <a
                    href={item.path}
                    onClick={(e) => navigatePage(item.id, e)}
                    className="text-[#C4E1E8] hover:text-[#FFC915] transition-colors"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-5 space-y-4">
            <div className="font-public-display text-base font-bold text-white">
              Alamat Kampus &amp; Kontak
            </div>
            <div className="space-y-3 text-xs sm:text-sm text-[#C4E1E8] leading-relaxed">
              {CAMPUS_LOCATIONS.map((campus) => (
                <div key={campus.id}>
                  <a
                    href={campus.shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-[#FFC915] hover:underline"
                  >
                    <span>{campus.label} ({campus.listingName})</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <div>{campus.address}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={() => openWaFor('pusat')}
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#FFC915] hover:underline cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>{WHATSAPP_DISPLAY}</span>
              </button>
              <button
                type="button"
                onClick={onEnterInternal}
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#12C4E0] hover:underline cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Portal Internal</span>
              </button>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-4 text-xs text-[#9AC5D0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>&copy; {new Date().getFullYear()} {schoolName}. Seluruh hak cipta dilindungi.</span>
            <a
              href="/kebijakan-privasi"
              onClick={(e) => navigatePage('privasi', e)}
              className="hover:text-[#FFC915] transition-colors"
            >
              Kebijakan Privasi
            </a>
          </div>
        </div>
      </footer>

      {/* Article Reader Modal */}
      {activeArticle && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2A33]/80 flex items-center justify-center p-4"
          onClick={() => setActiveArticle(null)}
        >
          <div
            className="max-w-2xl w-full max-h-[88dvh] overflow-y-auto bg-white rounded-[28px] border-2 border-[#12C4E0] p-6 sm:p-8 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span
                  className="inline-block rounded-full px-3 py-1 text-xs font-bold"
                  style={{
                    backgroundColor: TONE_STYLES[activeArticle.tone].badgeBg,
                    color: TONE_STYLES[activeArticle.tone].badgeText,
                  }}
                >
                  {activeArticle.category} · {activeArticle.readTime}
                </span>
                <h3 className="mt-2 font-public-display text-2xl font-extrabold text-[#0F2A33] leading-snug">
                  {activeArticle.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="w-11 h-11 rounded-full bg-[#E7F8FC] text-[#0F2A33] flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Tutup artikel"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-sm sm:text-base text-[#0F2A33]/85 leading-relaxed">
              {activeArticle.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
            <div className="rounded-2xl bg-[#FFF8DF] border-2 border-[#FFC915] p-4 text-sm text-[#0F2A33]">
              <strong>Langkah kecil hari ini:</strong> {activeArticle.practicalTip}
            </div>
          </div>
        </div>
      )}

      {/* Floating WhatsApp Pill Button & Popup */}
      <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50 flex flex-col items-end gap-3">
        {waOpen && (
          <div className="w-[336px] max-w-[calc(100vw-2rem)] bg-white rounded-[28px] border-2 border-[#12C4E0] shadow-[0_24px_60px_-20px_rgba(15,42,51,0.35)] overflow-hidden">
            <div className="bg-[#0F2A33] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#55B82E] flex items-center justify-center shrink-0">
                  <MessageCircle className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <div className="font-public-display text-base font-bold truncate">
                    WhatsApp {schoolName}
                  </div>
                  <div className="text-xs text-[#FFC915] font-bold tabular-nums">
                    {WHATSAPP_DISPLAY}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWaOpen(false)}
                className="w-10 h-10 rounded-full text-white/80 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
                aria-label="Tutup pop up WhatsApp"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <p className="text-xs sm:text-sm text-[#0F2A33]/85 leading-relaxed">
                Pilih lokasi kampus tujuan dan sesuaikan pesan Anda sebelum terhubung ke WhatsApp.
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectWaCampus('pusat')}
                  className={`min-h-[44px] px-3 text-xs font-bold rounded-full border-2 transition-colors cursor-pointer ${
                    waCampus === 'pusat'
                      ? 'bg-[#12C4E0] text-[#0F2A33] border-[#12C4E0]'
                      : 'bg-white text-[#0A6275] border-[#CBECF4]'
                  }`}
                >
                  Kampus Pusat
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectWaCampus('cabang')}
                  className={`min-h-[44px] px-3 text-xs font-bold rounded-full border-2 transition-colors cursor-pointer ${
                    waCampus === 'cabang'
                      ? 'bg-[#12C4E0] text-[#0F2A33] border-[#12C4E0]'
                      : 'bg-white text-[#0A6275] border-[#CBECF4]'
                  }`}
                >
                  Cabang
                </button>
              </div>

              {(() => {
                const selectedCampus =
                  CAMPUS_LOCATIONS.find((c) => c.id === waCampus) ?? CAMPUS_LOCATIONS[0];
                return (
                  <div className="text-xs text-[#0F2A33] bg-[#E7F8FC] border border-[#12C4E0]/40 rounded-2xl px-3.5 py-2.5 leading-relaxed space-y-1">
                    <div className="font-bold">{selectedCampus.listingName}</div>
                    <div>{selectedCampus.address}</div>
                    <a
                      href={selectedCampus.shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold public-link hover:underline"
                    >
                      <span>Lihat Profil &amp; Foto di Google</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                );
              })()}

              <textarea
                rows={3}
                value={waMessage}
                onChange={(e) => setWaMessage(e.target.value)}
                className="w-full rounded-2xl border-2 border-[#CBECF4] bg-white px-3.5 py-2.5 text-xs sm:text-sm text-[#0F2A33] focus:outline-none focus:border-[#12C4E0]"
                aria-label="Pesan WhatsApp"
              />

              <div className="flex items-center gap-2">
                <a
                  href={activeWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-full bg-[#55B82E] text-white text-sm font-bold hover:bg-[#469C24] transition-colors"
                >
                  <Send className="w-4 h-4" />
                  <span>Kirim via WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyPhone}
                  className="w-12 h-12 rounded-full border-2 border-[#CBECF4] text-[#0A6275] hover:bg-[#E7F8FC] flex items-center justify-center shrink-0 cursor-pointer"
                  title="Salin nomor WhatsApp"
                  aria-label="Salin nomor WhatsApp"
                >
                  {copiedPhone ? (
                    <Check className="w-4 h-4 text-[#55B82E]" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setWaOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 min-h-[52px] pl-4 pr-5 rounded-full bg-[#55B82E] text-white shadow-[0_12px_28px_-10px_rgba(15,42,51,0.45)] hover:bg-[#469C24] transition-colors border-2 border-white cursor-pointer"
          aria-label="Hubungi WhatsApp Haisya Pre School"
        >
          {waOpen ? (
            <X className="w-5 h-5" />
          ) : (
            <MessageCircle className="w-5 h-5" />
          )}
          <span className="text-sm font-bold whitespace-nowrap">
            WhatsApp Kami
          </span>
        </button>
      </div>
    </div>
  );
}
