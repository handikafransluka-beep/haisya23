import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  ChevronDown,
  Lock,
  Globe2,
  X,
  Menu,
  Maximize2,
  MapPin,
  Phone,
  MessageCircle,
  ExternalLink,
  Copy,
  Check,
  Send,
} from 'lucide-react';
import {
  BRAND_POSITIONING,
  BRAND_STATEMENT,
  BRAND_TAGLINE,
  ISLAMIC_EDUCATION_PILLARS,
  NUSANTARA_IMAGES,
  NusantaraDivider,
} from './NusantaraMotifs';
import { DEFAULT_PRINCIPAL_NAME } from '../lib/constants';
import { SafeLogo } from './ui';

interface PublicPortalProps {
  schoolName: string;
  schoolTagline: string;
  principalName?: string;
  logoUrl: string;
  studentCount: number;
  indicatorCount: number;
  onEnterInternal: () => void;
}

type ActivityFilter = 'ALL' | 'TAUHID' | 'ILMU' | 'ADAB_AMANAH' | 'RAHMAH_MOTORIK';

interface DailyActivityRec {
  id: string;
  timeRange: string;
  title: string;
  pillarLabel: string;
  filterKey: Exclude<ActivityFilter, 'ALL'>;
  description: string;
  homeTip: string;
  image: string;
  imageAlt: string;
}

const DAILY_ACTIVITIES: DailyActivityRec[] = [
  {
    id: 'act-01',
    timeRange: '07.30 – 08.15',
    title: 'Penyambutan, Salam & Pembiasaan Pagi',
    pillarLabel: 'Adab & Akhlak',
    filterKey: 'ADAB_AMANAH',
    description:
      'Anak mengucapkan salam dengan kontak mata santun, meletakkan sepatu di rak kayu masing-masing, dan merapikan tas secara mandiri sebelum masuk lingkaran pagi.',
    homeTip:
      'Biasakan salam, doa keluar rumah, dan meletakkan sepatu sejajar di teras.',
    image: NUSANTARA_IMAGES.portalPracticalLife,
    imageAlt: 'Sudut kemandirian dan rak sepatu kayu anak usia dini di Haisya Pre School',
  },
  {
    id: 'act-02',
    timeRange: '08.15 – 09.15',
    title: 'Tahfidz Ringan, Doa Harian & Program BTQ',
    pillarLabel: 'Tauhid',
    filterKey: 'TAUHID',
    description:
      'Halaqah kecil yang tenang dan hangat untuk mengenal huruf hijaiyah, makhraj dasar, surat pendek, dan zikir pagi dengan pendekatan lembut serta keteladanan.',
    homeTip:
      'Dampingi 10 menit membaca Iqra atau mengulang satu surat pendek setiap ba’da Maghrib.',
    image: NUSANTARA_IMAGES.portalIbadahBtq,
    imageAlt: 'Sudut baca Iqra dan rehal kayu bernuansa Islam Nusantara',
  },
  {
    id: 'act-03',
    timeRange: '09.15 – 10.30',
    title: 'Eksplorasi Sensori, Logika & Bahasa',
    pillarLabel: 'Ilmu',
    filterKey: 'ILMU',
    description:
      'Kegiatan manipulatif menggunakan balok kayu, manik berhitung, batu sungai halus, dan spesimen daun tropis untuk menumbuhkan logika, kosakata, dan rasa ingin tahu.',
    homeTip:
      'Ajak anak mengelompokkan benda di rumah berdasarkan warna, bentuk, atau ukuran.',
    image: NUSANTARA_IMAGES.portalMontessoriIlmu,
    imageAlt: 'Meja belajar sensori kayu dan eksplorasi daun tropis',
  },
  {
    id: 'act-04',
    timeRange: '10.30 – 11.15',
    title: 'Kemandirian (Practical Life) & Makan Sehat',
    pillarLabel: 'Amanah',
    filterKey: 'ADAB_AMANAH',
    description:
      'Latihan menuang air dari kendi, mencuci tangan, membaca doa sebelum makan, berbagi porsi secara adil, serta membersihkan meja setelah selesai.',
    homeTip:
      'Libatkan anak menyiapkan gelas dan mengelap tumpahan air dengan tenang tanpa dimarahi.',
    image: NUSANTARA_IMAGES.characterBanner,
    imageAlt: 'Komposisi alat belajar alami kayu, linen, dan keramik hangat',
  },
  {
    id: 'act-05',
    timeRange: '11.15 – 12.00',
    title: 'Motorik Luar Ruang & Sahabat Alam',
    pillarLabel: 'Rahmah',
    filterKey: 'RAHMAH_MOTORIK',
    description:
      'Menjaga keseimbangan di atas pijakan kayu, menyiram tanaman, dan permainan kooperatif yang melatih empati, antre, serta kerja sama antar teman.',
    homeTip:
      'Luangkan 20 menit bermain di luar ruangan atau merawat satu tanaman kecil bersama.',
    image: NUSANTARA_IMAGES.portalOutdoorMotorik,
    imageAlt: 'Taman bermain kayu tropis dan jalur keseimbangan edukatif',
  },
  {
    id: 'act-06',
    timeRange: '12.00 – 12.45',
    title: 'Seni Kriya Nusantara & Refleksi Pulang',
    pillarLabel: 'Ilmu & Rahmah',
    filterKey: 'RAHMAH_MOTORIK',
    description:
      'Berkarya dengan cap daun tropis, pigmen alami tanah liat, dan anyaman bambu sederhana, ditutup dengan cerita akhlak, syukur hari ini, dan doa pulang.',
    homeTip:
      'Tanyakan satu hal baik yang dilakukan anak hari ini sebelum tidur malam.',
    image: NUSANTARA_IMAGES.portalSeniNusantara,
    imageAlt: 'Meja seni dan kriya botani Nusantara dengan pigmen alami',
  },
];

interface PortfolioShowcaseItem {
  id: string;
  category: string;
  title: string;
  caption: string;
  pillar: string;
  image: string;
  span: string;
}

const PORTFOLIO_ITEMS: PortfolioShowcaseItem[] = [
  {
    id: 'port-01',
    category: 'Kegiatan Ibadah & BTQ',
    title: 'Sudut Halaqah & Literasi Hijaiyah',
    caption:
      'Lingkungan tenang dengan pencahayaan alami dan rehal kayu untuk menumbuhkan kecintaan anak pada Al-Qur’an sejak usia dini.',
    pillar: 'Tauhid',
    image: NUSANTARA_IMAGES.portalIbadahBtq,
    span: 'lg:col-span-7',
  },
  {
    id: 'port-02',
    category: 'Sensori & Kognitif',
    title: 'Laboratorium Alam & Balok Geometri',
    caption:
      'Observasi nyata tekstur daun, batuan sungai, dan bilangan konkret menggunakan material alami yang ramah anak.',
    pillar: 'Ilmu',
    image: NUSANTARA_IMAGES.portalMontessoriIlmu,
    span: 'lg:col-span-5',
  },
  {
    id: 'port-03',
    category: 'Kemandirian (Practical Life)',
    title: 'Pembiasaan Tanggung Jawab Harian',
    caption:
      'Latihan menuang air, menjaga kerapian alas kaki, dan merawat kebersihan meja sebagai dasar sikap amanah.',
    pillar: 'Amanah',
    image: NUSANTARA_IMAGES.portalPracticalLife,
    span: 'lg:col-span-4',
  },
  {
    id: 'port-04',
    category: 'Seni & Budaya Nusantara',
    title: 'Kriya Botani & Pigmen Bumi',
    caption:
      'Apresiasi keindahan alam Indonesia melalui cetak daun, anyaman bambu dasar, dan eksplorasi warna alami.',
    pillar: 'Ilmu & Rahmah',
    image: NUSANTARA_IMAGES.portalSeniNusantara,
    span: 'lg:col-span-4',
  },
  {
    id: 'port-05',
    category: 'Aktivitas Motorik & Luar Kelas',
    title: 'Taman Keseimbangan Kayu Tropis',
    caption:
      'Ruang gerak terbuka yang aman untuk membangun koordinasi tubuh, keberanian terukur, dan persaudaraan.',
    pillar: 'Rahmah',
    image: NUSANTARA_IMAGES.portalOutdoorMotorik,
    span: 'lg:col-span-4',
  },
];

const THREE_CHARACTERS = [
  {
    number: '01',
    title: 'Islamic Heritage',
    description:
      'Menghadirkan nilai Islam secara bermartabat melalui adab keseharian, pengenalan tauhid, dan pembiasaan ibadah yang menggembirakan.',
  },
  {
    number: '02',
    title: 'Contemporary Education',
    description:
      'Pembelajaran berbasis observasi nyata, stimulasi bertahap sesuai usia, dan pelaporan tumbuh kembang yang mudah dipahami orang tua.',
  },
  {
    number: '03',
    title: 'Nusantara Identity',
    description:
      'Berakar pada kelembutan budi pekerti, kehangatan ruang belajar tropis Indonesia, serta kekayaan kearifan lokal Nusantara.',
  },
];

const REPORT_JOURNEY_STEPS = [
  {
    number: '01',
    title: 'Observasi Harian',
    description:
      'Guru mencatat momen penting, adab, kehadiran, serta interaksi belajar anak secara hangat tanpa mengganggu waktu bermainnya.',
  },
  {
    number: '02',
    title: 'Evaluasi Mingguan',
    description:
      'Ringkasan perkembangan mingguan membantu orang tua mengetahui hal yang sudah berkembang dan stimulasi ringan yang bisa dilanjutkan di rumah.',
  },
  {
    number: '03',
    title: 'Rekap Bulanan',
    description:
      'Potret menyeluruh pada 7 aspek tumbuh kembang dan muatan lokal BTQ agar kekuatan maupun kebutuhan pendampingan anak terbaca sejak dini.',
  },
  {
    number: '04',
    title: 'Raport Semester Siap Cetak',
    description:
      'Dokumen raport resmi 10 halaman dengan narasi personal guru dan pengesahan Kepala Sekolah yang dapat dibaca dan dicetak orang tua melalui Portal Internal.',
  },
];

const DEVELOPMENT_ASPECTS = [
  { code: 'A', label: 'Moral & Nilai Agama' },
  { code: 'B', label: 'Sensori & Kognitif' },
  { code: 'C', label: 'Fisik Motorik' },
  { code: 'D', label: 'Bahasa & Komunikasi' },
  { code: 'E', label: 'Kemandirian (Practical Life)' },
  { code: 'G', label: 'Sosial & Emosi' },
  { code: 'H', label: 'Muatan Lokal BTQ (Skala Khusus)', btq: true },
];

const FAQ_ITEMS = [
  {
    id: 'faq-01',
    question: 'Di mana lokasi Haisya Pre School di Tangerang?',
    answer:
      'Haisya Pre School memiliki dua lokasi di Kecamatan Pinang, Kota Tangerang: Kampus Pusat di Jl. Patriot No.104, Sudimara Pinang (15145) dan Cabang Duta Bintaro di Komplek Duta Bintaro Cluster Ubud 1, Jl. Utama Blok G9 No.18, Kunciran (15144).',
  },
  {
    id: 'faq-02',
    question:
      'Bagaimana sistem penilaian dan raport perkembangan anak di Haisya Pre School?',
    answer:
      'Perkembangan anak dipantau bertahap dari observasi harian, evaluasi mingguan, rekap bulanan, hingga raport semester siap cetak tanpa angka ranking. Penilaian menggunakan skala BB, MB, BSH, dan BSB untuk perkembangan umum, serta skala khusus BTQ yaitu Maqbul (Cukup), Jayyid (Baik), Jayyid Jiddan (Sangat Baik), dan Mumtaz (Istimewa).',
  },
  {
    id: 'faq-03',
    question:
      'Apakah orang tua dapat memantau perkembangan dan foto kegiatan anak secara privat?',
    answer:
      'Ya. Demi menjaga privasi peserta didik, raport semester, catatan perkembangan, dan dokumentasi portofolio individual hanya dapat diakses oleh orang tua terdaftar melalui Portal Internal menggunakan akun masing-masing.',
  },
  {
    id: 'faq-04',
    question:
      'Bagaimana cara menjadwalkan kunjungan atau menanyakan pendaftaran?',
    answer:
      'Calon orang tua dapat langsung menghubungi layanan informasi Haisya Pre School melalui WhatsApp di 0896-3682-9238 untuk informasi kelas, usia pendaftaran, serta jadwal kunjungan ke Kampus Pusat atau Cabang Duta Bintaro.',
  },
];

const FILTER_TABS: { key: ActivityFilter; label: string }[] = [
  { key: 'ALL', label: 'Semua Sesi' },
  { key: 'TAUHID', label: 'Tauhid & BTQ' },
  { key: 'ILMU', label: 'Ilmu' },
  { key: 'ADAB_AMANAH', label: 'Adab & Amanah' },
  { key: 'RAHMAH_MOTORIK', label: 'Rahmah & Motorik' },
];

const NAV_LINKS = [
  { href: '#latar-belakang', label: 'Profil' },
  { href: '#pilar', label: 'Kurikulum' },
  { href: '#alur-laporan', label: 'Raport' },
  { href: '#aktivitas', label: 'Aktivitas' },
  { href: '#faq', label: 'FAQ' },
  { href: '#kontak', label: 'Lokasi' },
];

function ResilientImage({
  src,
  alt,
  className = '',
  priority = false,
  width,
  height,
}: {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
  width?: number;
  height?: number;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`bg-[#123D30] bg-nusantara-dark flex items-center justify-center p-6 text-center text-[#DFCFA8] text-xs ${className}`}
      >
        {alt}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      fetchPriority={priority ? 'high' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

const WHATSAPP_DISPLAY = '0896-3682-9238';
const WHATSAPP_E164 = '6289636829238';

const CAMPUS_LOCATIONS = [
  {
    id: 'pusat',
    label: 'Kampus Pusat',
    listingName: 'Haisya Preschool',
    badge: 'Pusat',
    areaNote: 'Melayani area Sudimara Pinang, Cipondoh & Pinang',
    address:
      'Jl. Patriot No.104, RT.005/RW.002, Sudimara Pinang, Kec. Pinang, Kota Tangerang, Banten 15145.',
    shareUrl: 'https://share.google/uW8FETAGxhyYPEw6G',
    mapsUrl:
      'https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent(
        'Haisya Preschool Jl. Patriot No.104, RT.005/RW.002, Sudimara Pinang, Kec. Pinang, Kota Tangerang, Banten 15145'
      ),
    previewImage: NUSANTARA_IMAGES.campusHero,
    previewAlt: 'Ilustrasi konsep Kampus Pusat Haisya Pre School Sudimara Pinang Tangerang',
    waText:
      'Assalamu’alaikum Haisya Pre School (Kampus Pusat - Jl. Patriot), saya ingin menanyakan informasi pendaftaran dan jadwal kunjungan.',
  },
  {
    id: 'cabang',
    label: 'Alamat Cabang',
    listingName: 'Haisya Preschool Cabang Duta Bintaro',
    badge: 'Cabang',
    areaNote: 'Melayani area Kunciran, Duta Bintaro & Alam Sutera sekitarnya',
    address:
      'Komplek Duta Bintaro, Cluster Ubud 1, Jl. Utama Blok G9 No.18, RT.004/RW.012, Kunciran, Kec. Pinang, Kota Tangerang, Banten 15144.',
    shareUrl: 'https://share.google/IJj13d0uJTUBQyRgi',
    mapsUrl:
      'https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent(
        'Haisya Preschool Cabang Duta Bintaro Komplek Duta Bintaro Cluster Ubud 1 Jl. Utama Blok G9 No.18 Kunciran Tangerang 15144'
      ),
    previewImage: NUSANTARA_IMAGES.authEditorial,
    previewAlt: 'Ilustrasi konsep Haisya Pre School Cabang Duta Bintaro Kunciran Tangerang',
    waText:
      'Assalamu’alaikum Haisya Pre School (Cabang Duta Bintaro - Cluster Ubud 1), saya ingin menanyakan informasi pendaftaran dan jadwal kunjungan.',
  },
] as const;

export function PublicPortal({
  schoolName,
  schoolTagline,
  principalName,
  logoUrl,
  studentCount,
  indicatorCount,
  onEnterInternal,
}: PublicPortalProps) {
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('ALL');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<PortfolioShowcaseItem | null>(null);
  const [openFaqId, setOpenFaqId] = useState<string>(FAQ_ITEMS[0].id);
  const [waOpen, setWaOpen] = useState(false);
  const [waCampus, setWaCampus] = useState<'pusat' | 'cabang'>('pusat');
  const [waMessage, setWaMessage] = useState<string>(CAMPUS_LOCATIONS[0].waText);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const resolvedPrincipal = principalName || DEFAULT_PRINCIPAL_NAME;
  const activeWaHref = `https://wa.me/${WHATSAPP_E164}?text=${encodeURIComponent(waMessage)}`;

  const handleSelectWaCampus = (campusId: 'pusat' | 'cabang') => {
    setWaCampus(campusId);
    const found = CAMPUS_LOCATIONS.find((c) => c.id === campusId);
    if (found) setWaMessage(found.waText);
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

  const handleAnchorClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    e.preventDefault();
    setMobileNavOpen(false);
    const id = href.replace(/^#/, '');
    if (id === 'beranda') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F1E5] text-[#1E2B25] flex flex-col overflow-x-clip">
      {/* ------------------------------------------------------------------
          TOP BAR — Single Clean Row, Crawlable <a> Links
          ------------------------------------------------------------------ */}
      <header className="sticky top-0 z-40 h-16 bg-[#FFFFFF]/96 border-b border-[#DFD6C3]">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-8 flex items-center justify-between gap-3 sm:gap-8">
          <a
            href="#beranda"
            onClick={(e) => handleAnchorClick(e, '#beranda')}
            className="font-display text-base sm:text-lg font-semibold tracking-tight text-[#123D30] whitespace-nowrap truncate min-w-0"
          >
            {schoolName}
          </a>

          <nav
            aria-label="Navigasi Utama"
            className="hidden md:flex items-center gap-6 lg:gap-7 text-[13px] font-medium text-[#45534B]"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleAnchorClick(e, link.href)}
                className="hover:text-[#123D30] transition-colors whitespace-nowrap shrink-0"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onEnterInternal}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg bg-[#123D30] text-white text-[11px] sm:text-xs font-medium hover:bg-[#0B2920] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#123D30]"
            >
              <Lock className="w-3.5 h-3.5 text-[#C5A568]" />
              <span>Portal Internal</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-[#123D30] hover:bg-[#F3EDE0] cursor-pointer"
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
            className="md:hidden bg-white border-b border-[#DFD6C3] px-5 py-3 flex flex-col text-sm font-medium text-[#1E2B25] shadow-sm"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleAnchorClick(e, link.href)}
                className="py-2.5 border-b border-[#F2EBDC] last:border-b-0"
              >
                {link.label}
              </a>
            ))}
          </nav>
        )}
      </header>

      <main id="beranda" className="flex-1">
        {/* ----------------------------------------------------------------
            SECTION 1: HERO (Fast LCP, Parent-Focused Value Proposition)
            ---------------------------------------------------------------- */}
        <section className="relative bg-[#0B2920] text-white overflow-hidden">
          <ResilientImage
            src={NUSANTARA_IMAGES.campusHero}
            alt="Paviliun pendidikan PAUD Islam Modern Nusantara Haisya Pre School di Kota Tangerang"
            priority
            width={1280}
            height={714}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B2920]/94 via-[#123D30]/82 to-[#123D30]/38" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B2920]/72 via-transparent to-transparent" />

          <div className="relative z-10 max-w-[1280px] mx-auto px-5 sm:px-8 py-14 sm:py-24 lg:py-28">
            <div className="max-w-2xl">
              <div className="flex items-center gap-3.5 mb-6">
                <div className="bg-white rounded-xl p-1.5 shrink-0 border border-[#C5A568]/40">
                  <SafeLogo
                    src={logoUrl}
                    alt={`Logo ${schoolName}`}
                    className="w-10 h-10 object-contain"
                  />
                </div>
                <span className="text-xs font-medium tracking-wide text-[#E6D4AA]">
                  PAUD Islam Modern Nusantara · Pinang &amp; Duta Bintaro, Tangerang
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl lg:text-[52px] font-semibold leading-[1.1] tracking-tight text-white">
                {schoolTagline || 'Aku Siap Masuk Sekolah'} — Beriman, Berilmu, Berakhlak
              </h1>

              <p className="mt-5 text-sm sm:text-base text-[#E2EBE5] leading-relaxed max-w-xl">
                {BRAND_STATEMENT} Bersama {schoolName}, ananda bertumbuh dalam suasana tropis yang hangat dengan pembiasaan adab Islami, pengenalan BTQ, eksplorasi ilmu modern, serta raport perkembangan yang transparan bagi orang tua.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => {
                    handleSelectWaCampus('pusat');
                    setWaOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#C5A568] text-[#14221C] text-sm font-semibold hover:bg-[#B49354] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Jadwalkan Kunjungan</span>
                </button>
                <a
                  href="#aktivitas"
                  onClick={(e) => handleAnchorClick(e, '#aktivitas')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/10 text-white border border-white/30 text-sm font-medium hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Jelajahi Program Harian</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              </div>
            </div>

            {/* Grounded trust strip */}
            <div className="mt-12 sm:mt-14 pt-7 border-t border-white/15 grid grid-cols-2 sm:grid-cols-4 gap-6 max-w-3xl">
              <div>
                <div className="font-mono text-2xl font-semibold text-[#C5A568] tabular-nums">
                  2
                </div>
                <div className="text-xs text-[#D3E0D8] mt-0.5">Lokasi Kampus Tangerang</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-semibold text-[#C5A568] tabular-nums">
                  5
                </div>
                <div className="text-xs text-[#D3E0D8] mt-0.5">Pilar Pendidikan Islam</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-semibold text-[#C5A568] tabular-nums">
                  7
                </div>
                <div className="text-xs text-[#D3E0D8] mt-0.5">Aspek Tumbuh Kembang</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-semibold text-[#C5A568] tabular-nums">
                  {studentCount}
                </div>
                <div className="text-xs text-[#D3E0D8] mt-0.5">Peserta Didik Aktif</div>
              </div>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------
            SECTION 2: PROFIL LEMBAGA & SAMBUTAN KEPALA SEKOLAH
            ---------------------------------------------------------------- */}
        <section
          id="latar-belakang"
          className="py-16 sm:py-24 bg-[#F6F1E5] bg-nusantara-ivory"
        >
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-[#DFD6C3] bg-[#123D30] min-h-[300px] sm:min-h-[360px]">
                <ResilientImage
                  src={NUSANTARA_IMAGES.authEditorial}
                  alt="Ruang belajar modern bernuansa Islam Nusantara di Haisya Pre School"
                  width={896}
                  height={1200}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="lg:col-span-7 flex flex-col justify-center">
                <div className="text-xs font-semibold text-[#267451]">
                  Profil Lembaga · {BRAND_POSITIONING}
                </div>
                <h2 className="mt-2 font-display text-2xl sm:text-4xl font-semibold text-[#123D30] leading-tight">
                  Menyiapkan Generasi Muslim yang Santun, Mandiri, dan Siap Melangkah ke Jenjang Sekolah
                </h2>
                <p className="mt-4 text-sm sm:text-[15px] text-[#45534B] leading-relaxed max-w-2xl">
                  {schoolName} hadir di Kecamatan Pinang dan Duta Bintaro, Kota Tangerang, untuk mendampingi masa emas anak usia dini dengan penuh kasih sayang. Kami memadukan nilai ketauhidan, metode observasi perkembangan modern, serta kehangatan budaya Nusantara agar setiap anak tumbuh percaya diri dan mencintai ilmu tanpa tekanan akademik berlebih.
                </p>

                {/* Short Principal Note (builds authentic institutional trust) */}
                <blockquote className="mt-6 pl-4 border-l-2 border-[#C5A568] text-sm text-[#35443C] leading-relaxed max-w-2xl">
                  <p className="italic">
                    &ldquo;Setiap anak adalah amanah yang bertumbuh dengan irama uniknya sendiri. Tugas kami bukan menyeragamkan, melainkan menyemai iman, akhlak, kemandirian, dan rasa ingin tahu melalui pendampingan yang jujur dan transparan bersama keluarga.&rdquo;
                  </p>
                  <footer className="mt-2 text-xs font-semibold text-[#123D30] not-italic">
                    {resolvedPrincipal}
                    <span className="font-normal text-[#647068]">
                      {' '}· Kepala Sekolah {schoolName}
                    </span>
                  </footer>
                </blockquote>

                <NusantaraDivider tone="gold" className="my-7 max-w-md" />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  {THREE_CHARACTERS.map((item) => (
                    <div key={item.number} className="pt-3 border-t border-[#D4CBB7]">
                      <div className="font-mono text-xs font-semibold text-[#A68649] tabular-nums">
                        {item.number}.
                      </div>
                      <h3 className="mt-1 font-display text-base font-semibold text-[#123D30]">
                        {item.title}
                      </h3>
                      <p className="mt-1.5 text-xs text-[#55635B] leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------
            SECTION 3: LIMA PILAR PENDIDIKAN ISLAM & 7 ASPEK TUMBUH KEMBANG
            ---------------------------------------------------------------- */}
        <section
          id="pilar"
          className="below-fold-section py-16 sm:py-24 bg-white border-y border-[#DFD6C3]"
        >
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
              <div className="max-w-2xl">
                <div className="text-xs font-semibold text-[#267451]">
                  Filosofi &amp; Kurikulum
                </div>
                <h2 className="mt-2 font-display text-2xl sm:text-4xl font-semibold text-[#123D30] leading-tight">
                  Lima Pilar Pendidikan Islam
                </h2>
                <p className="mt-3 text-sm text-[#55635B] leading-relaxed">
                  Kelima pilar ini menjadi ruh pembiasaan harian, komunikasi guru, dan pembentukan karakter — mendampingi tujuh aspek penilaian tumbuh kembang yang adil dan menyeluruh.
                </p>
              </div>
              <div className="text-xs text-[#647068] max-w-sm leading-relaxed">
                Skala <strong className="text-[#123D30]">Umum (BB · MB · BSH · BSB)</strong> dan skala{' '}
                <strong className="text-[#123D30]">BTQ (Maqbul · Jayyid · Jayyid Jiddan · Mumtaz)</strong> dicatat terpisah agar capaian ibadah maupun perkembangan umum terbaca akurat.
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
              {ISLAMIC_EDUCATION_PILLARS.map((pillar) => (
                <div
                  key={pillar.number}
                  className="bg-[#FAF7F0] rounded-xl border border-[#DFD6C3] p-6"
                >
                  <span className="font-mono text-xs font-semibold text-[#A68649] tabular-nums">
                    {pillar.number}.
                  </span>
                  <h3 className="mt-2 font-display text-lg font-semibold text-[#123D30]">
                    {pillar.title}
                  </h3>
                  <p className="mt-2 text-xs text-[#55635B] leading-relaxed">
                    {pillar.description}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-10 pt-8 border-t border-[#ECE5D4] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4">
                <h3 className="font-display text-lg font-semibold text-[#123D30]">
                  Tujuh Aspek Tumbuh Kembang
                </h3>
                <p className="mt-1 text-xs text-[#647068] leading-relaxed">
                  Lebih dari {indicatorCount} indikator observasi dipantau bertahap dari kegiatan bermain dan belajar sehari-hari tanpa ranking angka.
                </p>
              </div>
              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs text-[#35443C]">
                {DEVELOPMENT_ASPECTS.map((asp) => (
                  <div key={asp.code} className="flex items-baseline gap-2">
                    <span
                      className={`font-mono font-semibold ${
                        asp.btq ? 'text-[#A9684A]' : 'text-[#123D30]'
                      }`}
                    >
                      {asp.code}.
                    </span>
                    <span className={asp.btq ? 'text-[#A9684A] font-medium' : ''}>
                      {asp.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------
            SECTION 4: ALUR TRANSPARANSI LAPORAN ORANG TUA (4 LANGKAH)
            ---------------------------------------------------------------- */}
        <section
          id="alur-laporan"
          className="below-fold-section py-16 sm:py-20 bg-[#123D30] bg-nusantara-dark text-white"
        >
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
              <div className="max-w-2xl">
                <div className="text-xs font-medium text-[#E6D4AA]">
                  Kemitraan Sekolah &amp; Keluarga
                </div>
                <h2 className="mt-2 font-display text-2xl sm:text-4xl font-semibold text-white leading-tight">
                  Pantau Perkembangan Ananda dengan Tenang dan Transparan
                </h2>
                <p className="mt-2.5 text-sm text-[#D3E0D8] leading-relaxed">
                  Setiap orang tua memahami langkah demi langkah pertumbuhan anaknya — dari pembiasaan pagi hingga raport semester siap cetak yang disahkan Kepala Sekolah.
                </p>
              </div>
              <button
                type="button"
                onClick={onEnterInternal}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 border border-white/25 text-white text-xs font-medium hover:bg-white/20 transition-colors cursor-pointer w-fit shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-[#E6D4AA]" />
                <span>Masuk Portal Orang Tua</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {REPORT_JOURNEY_STEPS.map((step) => (
                <div
                  key={step.number}
                  className="rounded-xl border border-white/15 bg-[#0B2920]/70 p-6 flex flex-col"
                >
                  <div className="font-mono text-xs font-semibold text-[#C5A568] tabular-nums">
                    {step.number}.
                  </div>
                  <h3 className="mt-2 font-display text-lg font-semibold text-white">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-xs text-[#D3E0D8] leading-relaxed">
                    {step.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------
            SECTION 5: AKTIVITAS HARIAN ANAK (INTERAKTIF + SCROLL MOBILE)
            ---------------------------------------------------------------- */}
        <section id="aktivitas" className="below-fold-section py-16 sm:py-24 bg-[#F6F1E5]">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
              <div className="max-w-2xl">
                <div className="text-xs font-semibold text-[#267451]">
                  Ritme Keseharian &amp; Stimulasi Rumah
                </div>
                <h2 className="mt-2 font-display text-2xl sm:text-4xl font-semibold text-[#123D30] leading-tight">
                  Rekomendasi Aktivitas Harian Anak
                </h2>
                <p className="mt-2.5 text-sm text-[#55635B] leading-relaxed">
                  Alur kegiatan yang seimbang antara ibadah, eksplorasi ilmiah, kemandirian, gerak luar ruang, dan seni Nusantara — dilengkapi saran sederhana untuk dilanjutkan orang tua di rumah.
                </p>
              </div>

              <div className="flex flex-nowrap overflow-x-auto scrollbar-none items-center gap-1 p-1 bg-[#EAE2D0] rounded-lg max-w-full w-fit">
                {FILTER_TABS.map((tab) => {
                  const active = activityFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActivityFilter(tab.key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white text-[#123D30] shadow-xs'
                          : 'text-[#55635B] hover:text-[#123D30]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredActivities.map((act) => (
                <article
                  key={act.id}
                  className="bg-white rounded-2xl border border-[#DFD6C3] overflow-hidden card-elevate flex flex-col"
                >
                  <div className="aspect-[4/3] bg-[#EAE2D0] overflow-hidden">
                    <ResilientImage
                      src={act.image}
                      alt={act.imageAlt}
                      width={960}
                      height={720}
                      className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500"
                    />
                  </div>
                  <div className="p-6 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-[11px] text-[#647068]">
                        <span className="font-mono font-semibold text-[#A68649] tabular-nums">
                          {act.timeRange}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{act.pillarLabel}</span>
                      </div>
                      <h3 className="mt-2 font-display text-lg font-semibold text-[#123D30] leading-snug">
                        {act.title}
                      </h3>
                      <p className="mt-2 text-xs text-[#55635B] leading-relaxed">
                        {act.description}
                      </p>
                    </div>
                    <div className="mt-5 pt-3.5 border-t border-[#ECE5D4] text-[11px] text-[#35443C] leading-relaxed">
                      <span className="font-semibold text-[#267451]">Saran di rumah:</span>{' '}
                      {act.homeTip}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------
            SECTION 6: PORTOFOLIO & DOKUMENTASI PROGRAM
            ---------------------------------------------------------------- */}
        <section
          id="portofolio"
          className="below-fold-section py-16 sm:py-24 bg-white border-t border-[#DFD6C3]"
        >
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div className="max-w-2xl">
                <div className="text-xs font-semibold text-[#267451]">
                  Dokumentasi Lingkungan &amp; Program
                </div>
                <h2 className="mt-2 font-display text-2xl sm:text-4xl font-semibold text-[#123D30] leading-tight">
                  Portofolio Pembelajaran Nusantara
                </h2>
                <p className="mt-2.5 text-sm text-[#55635B] leading-relaxed">
                  Ilustrasi suasana dan konsep ruang belajar {schoolName}. Foto asli kegiatan &amp; ulasan terbaru tersedia di profil Google Kampus Pusat maupun Cabang Duta Bintaro. Demi privasi anak, portofolio individual hanya dapat diakses melalui Portal Internal.
                </p>
              </div>
              <div className="text-xs text-[#7A7465] whitespace-nowrap">
                Klik foto untuk memperbesar
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5">
              {PORTFOLIO_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLightboxItem(item)}
                  className={`${item.span} group relative rounded-2xl overflow-hidden border border-[#DFD6C3] text-left bg-[#123D30] min-h-[260px] sm:min-h-[320px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#123D30]`}
                >
                  <ResilientImage
                    src={item.image}
                    alt={item.title}
                    width={960}
                    height={720}
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B2920]/90 via-[#0B2920]/30 to-transparent" />
                  <div className="absolute top-4 right-4 p-2 rounded-lg bg-[#0B2920]/55 text-white/90 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Maximize2 className="w-4 h-4" />
                  </div>
                  <div className="relative z-10 h-full flex flex-col justify-end p-6 sm:p-7">
                    <div className="text-[11px] text-[#E6D4AA]">
                      {item.category} · {item.pillar}
                    </div>
                    <h3 className="mt-1 font-display text-xl font-semibold text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs text-[#DCE6DF] max-w-lg leading-relaxed">
                      {item.caption}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------
            SECTION 7: FAQ (Synced with Schema.org FAQPage JSON-LD)
            ---------------------------------------------------------------- */}
        <section
          id="faq"
          className="below-fold-section py-16 sm:py-20 bg-[#FAF7F0] border-t border-[#DFD6C3]"
        >
          <div className="max-w-[920px] mx-auto px-5 sm:px-8">
            <div className="text-center mb-10">
              <div className="text-xs font-semibold text-[#267451]">
                Pertanyaan Umum Orang Tua
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-[#123D30]">
                Informasi Singkat Seputar {schoolName}
              </h2>
            </div>

            <div className="bg-white rounded-2xl border border-[#DFD6C3] divide-y divide-[#ECE5D4] overflow-hidden">
              {FAQ_ITEMS.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                      aria-expanded={isOpen}
                      className="w-full px-5 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-[#FAF7F0]/70 transition-colors"
                    >
                      <span className="font-display text-sm sm:text-base font-semibold text-[#123D30]">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#A68649] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 sm:px-6 pb-5 text-xs sm:text-sm text-[#45534B] leading-relaxed">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------
            SECTION 8: LOKASI KAMPUS & KONTAK RESMI
            ---------------------------------------------------------------- */}
        <section
          id="kontak"
          className="below-fold-section py-16 sm:py-24 bg-[#F6F1E5] bg-nusantara-ivory border-t border-[#DFD6C3]"
        >
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
              <div className="max-w-2xl">
                <div className="text-xs font-semibold text-[#267451]">
                  Kunjungan &amp; Layanan Informasi
                </div>
                <h2 className="mt-2 font-display text-2xl sm:text-4xl font-semibold text-[#123D30] leading-tight">
                  Lokasi Kampus &amp; Kontak WhatsApp
                </h2>
                <p className="mt-2.5 text-sm text-[#55635B] leading-relaxed">
                  Silakan hubungi kami untuk jadwal kunjungan sekolah, informasi program, dan konsultasi pendaftaran di Kampus Pusat (Sudimara Pinang) maupun Cabang Duta Bintaro (Kunciran, Kota Tangerang).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    handleSelectWaCampus('pusat');
                    setWaOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1F7A4D] text-white text-xs sm:text-sm font-semibold hover:bg-[#175F3B] transition-colors cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp: {WHATSAPP_DISPLAY}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyPhone}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#C9C0AA] bg-white text-[#123D30] text-xs font-medium hover:bg-[#EFE9DC] transition-colors cursor-pointer"
                >
                  {copiedPhone ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#1F7A4D]" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Nomor</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {CAMPUS_LOCATIONS.map((campus) => (
                <div
                  key={campus.id}
                  className="bg-white rounded-2xl border border-[#DFD6C3] overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative h-52 bg-[#123D30] overflow-hidden">
                    <ResilientImage
                      src={campus.previewImage}
                      alt={campus.previewAlt}
                      width={960}
                      height={540}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B2920]/85 via-[#0B2920]/25 to-transparent" />
                    <div className="absolute bottom-3.5 left-4 right-4 sm:left-5 sm:right-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#E6D4AA]">
                          {campus.badge} · Profil Resmi Google
                        </div>
                        <div className="font-display text-base sm:text-lg font-semibold text-white truncate">
                          {campus.listingName}
                        </div>
                      </div>
                      <a
                        href={campus.shareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 text-[#123D30] text-[11px] font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 w-fit"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Foto &amp; Ulasan</span>
                      </a>
                    </div>
                  </div>

                  <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between gap-6">
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#267451]">
                          <MapPin className="w-4 h-4 text-[#A68649] shrink-0" />
                          <span>{campus.label}</span>
                        </div>
                        <span className="font-mono text-xs text-[#647068] tabular-nums">
                          {WHATSAPP_DISPLAY}
                        </span>
                      </div>
                      <p className="mt-2.5 text-sm text-[#45534B] leading-relaxed">
                        {campus.address}
                      </p>
                      <p className="mt-1.5 text-[11px] text-[#7A7465]">
                        {campus.areaNote} · Visual di atas merupakan ilustrasi konsep.
                      </p>
                    </div>

                    <div className="pt-4 border-t border-[#ECE5D4] flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectWaCampus(campus.id);
                          setWaOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#123D30] text-white text-xs font-medium hover:bg-[#0B2920] transition-colors cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-[#E6D4AA]" />
                        <span>Chat {campus.badge}</span>
                      </button>
                      <a
                        href={campus.shareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#C5A568] bg-[#FAF7F0] text-[#123D30] text-xs font-semibold hover:bg-[#F1EAD9] transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#A68649]" />
                        <span>Profil Google {campus.badge}</span>
                      </a>
                      <a
                        href={campus.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D4CBB7] text-[#45534B] text-xs font-medium hover:bg-[#F6F1E5] transition-colors"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Maps</span>
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------
            SECTION 9: PEMISAHAN PORTAL PUBLIK & PORTAL INTERNAL
            ---------------------------------------------------------------- */}
        <section className="below-fold-section py-16 sm:py-24 bg-[#123D30] bg-nusantara-dark text-white">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
            <div className="max-w-2xl mb-10">
              <div className="text-xs font-medium text-[#E6D4AA]">
                Privasi &amp; Tata Kelola Sekolah
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-4xl font-semibold text-white leading-tight">
                Terbuka bagi Masyarakat, Terlindungi bagi Keluarga Sekolah
              </h2>
              <p className="mt-3 text-sm text-[#D3E0D8] leading-relaxed">
                Informasi profil sekolah terbuka untuk calon orang tua, sementara data peserta didik, catatan harian, foto kegiatan, dan raport semester disimpan dalam gerbang terpisah yang aman.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-white/15 bg-white/5 p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-xs font-medium text-[#E6D4AA]">
                    <Globe2 className="w-4 h-4" />
                    <span>Akses Terbuka · Portal Publik</span>
                  </div>
                  <h3 className="mt-3 font-display text-2xl font-semibold text-white">
                    Informasi Sekolah &amp; Kunjungan
                  </h3>
                  <p className="mt-2 text-sm text-[#D3E0D8] leading-relaxed">
                    Dapat diakses bebas oleh masyarakat, calon orang tua, dan mitra pendidikan tanpa kata sandi.
                  </p>
                  <ul className="mt-5 space-y-2 text-xs text-[#E2EBE5]">
                    <li>· Profil lembaga, filosofi Modern Islamic Nusantara &amp; 5 pilar</li>
                    <li>· Rekomendasi aktivitas harian anak &amp; saran stimulasi rumah</li>
                    <li>· Alur raport transparan, lokasi dua kampus &amp; tanya jawab</li>
                  </ul>
                </div>
                <a
                  href="#beranda"
                  onClick={(e) => handleAnchorClick(e, '#beranda')}
                  className="mt-7 inline-flex items-center gap-1.5 text-xs font-semibold text-[#E6D4AA] hover:underline w-fit"
                >
                  <span>Kembali ke bagian atas</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="rounded-2xl border border-[#C5A568]/50 bg-[#0B2920]/85 p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-xs font-medium text-[#C5A568]">
                    <Lock className="w-4 h-4" />
                    <span>Akses Terotentikasi · Khusus Keluarga &amp; Guru</span>
                  </div>
                  <h3 className="mt-3 font-display text-2xl font-semibold text-white">
                    Portal Internal &amp; Raport Anak
                  </h3>
                  <p className="mt-2 text-sm text-[#D3E0D8] leading-relaxed">
                    Khusus Kepala Sekolah, Guru Kelas, Guru Pendamping, Admin, dan Orang Tua terdaftar dengan perlindungan privasi data anak.
                  </p>
                  <ul className="mt-5 space-y-2 text-xs text-[#E2EBE5]">
                    <li>· Catatan observasi harian, evaluasi mingguan &amp; bulanan</li>
                    <li>· Portofolio foto individual yang privat per peserta didik</li>
                    <li>· Raport semester A4 siap cetak dengan pengesahan Kepala Sekolah</li>
                  </ul>
                </div>
                <div className="mt-7">
                  <button
                    type="button"
                    onClick={onEnterInternal}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#C5A568] text-[#14221C] text-sm font-semibold hover:bg-[#B49354] transition-colors cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Masuk Portal Internal</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Institutional Footer */}
      <footer className="bg-[#0B2920] text-[#CBD8D0] border-t border-white/10">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5">
            <div className="flex items-center gap-3">
              <div className="bg-white rounded-lg p-1 shrink-0">
                <SafeLogo
                  src={logoUrl}
                  alt={`Logo ${schoolName}`}
                  className="w-8 h-8 object-contain"
                />
              </div>
              <div className="font-display text-lg font-semibold text-white">
                {schoolName}
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#B6C8BE] max-w-sm">
              {BRAND_STATEMENT} — {BRAND_TAGLINE}
            </p>
            <div className="mt-3 text-xs text-[#DFCFA8]">
              <span className="text-[#97ACA0]">Kepala Sekolah: </span>
              <span className="font-semibold text-white">{resolvedPrincipal}</span>
            </div>
          </div>

          <div className="md:col-span-4">
            <div className="text-xs font-semibold text-white mb-3">Alamat Kampus</div>
            <div className="space-y-3 text-xs text-[#B6C8BE] leading-relaxed">
              {CAMPUS_LOCATIONS.map((campus) => (
                <div key={campus.id}>
                  <a
                    href={campus.shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#E6D4AA] hover:underline"
                  >
                    <span>{campus.label} ({campus.listingName})</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <div>{campus.address}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="md:col-span-3 md:text-right flex flex-col md:items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-white mb-2">Kontak WhatsApp</div>
              <button
                type="button"
                onClick={() => setWaOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E6D4AA] hover:underline cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{WHATSAPP_DISPLAY}</span>
              </button>
            </div>
            <div>
              <div className="text-xs font-semibold text-white mb-2">Akses Terbatas</div>
              <button
                type="button"
                onClick={onEnterInternal}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E6D4AA] hover:underline cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Portal Internal</span>
              </button>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-4 text-[11px] text-[#97ACA0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>&copy; {new Date().getFullYear()} {schoolName}. Seluruh hak cipta dilindungi.</span>
            <span>PAUD Islam Modern Nusantara · Kota Tangerang, Banten</span>
          </div>
        </div>
      </footer>

      {/* Lightbox Modal */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-[#0B2920]/85 flex items-center justify-center p-4 sm:p-8"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="max-w-4xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl border border-[#DFD6C3]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-[#123D30]">
              <ResilientImage
                src={lightboxItem.image}
                alt={lightboxItem.title}
                priority
                className="w-full max-h-[68vh] object-cover"
              />
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="absolute top-4 right-4 p-2 rounded-lg bg-[#0B2920]/70 text-white hover:bg-[#0B2920] cursor-pointer"
                aria-label="Tutup tampilan penuh"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <div className="text-xs text-[#267451] font-medium">
                {lightboxItem.category} · {lightboxItem.pillar}
              </div>
              <h3 className="mt-1 font-display text-xl font-semibold text-[#123D30]">
                {lightboxItem.title}
              </h3>
              <p className="mt-1.5 text-sm text-[#55635B] leading-relaxed">
                {lightboxItem.caption}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Floating WhatsApp Button & Popup */}
      <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50 flex flex-col items-end gap-3">
        {waOpen && (
          <div className="w-[330px] max-w-[calc(100vw-2.5rem)] bg-white rounded-2xl border border-[#DFD6C3] shadow-[0_24px_60px_-20px_rgba(11,41,32,0.38)] overflow-hidden">
            <div className="bg-[#123D30] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#1F7A4D] flex items-center justify-center shrink-0 border border-[#C5A568]/40">
                  <MessageCircle className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-semibold truncate">
                    WhatsApp {schoolName}
                  </div>
                  <div className="font-mono text-[11px] text-[#E6D4AA] tabular-nums">
                    {WHATSAPP_DISPLAY}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWaOpen(false)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Tutup pop up WhatsApp"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5">
              <div className="text-xs text-[#45534B] leading-relaxed">
                Pilih lokasi kampus tujuan dan sesuaikan pesan Anda sebelum terhubung ke WhatsApp.
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F3EDE0] rounded-lg">
                <button
                  type="button"
                  onClick={() => handleSelectWaCampus('pusat')}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    waCampus === 'pusat'
                      ? 'bg-white text-[#123D30] shadow-xs'
                      : 'text-[#55635B] hover:text-[#123D30]'
                  }`}
                >
                  Kampus Pusat
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectWaCampus('cabang')}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    waCampus === 'cabang'
                      ? 'bg-white text-[#123D30] shadow-xs'
                      : 'text-[#55635B] hover:text-[#123D30]'
                  }`}
                >
                  Cabang
                </button>
              </div>

              {(() => {
                const selectedCampus =
                  CAMPUS_LOCATIONS.find((c) => c.id === waCampus) ?? CAMPUS_LOCATIONS[0];
                return (
                  <div className="text-[11px] text-[#55635B] bg-[#FAF7F0] border border-[#E6DEC9] rounded-lg px-3 py-2 leading-relaxed space-y-1">
                    <div className="font-semibold text-[#123D30]">{selectedCampus.listingName}</div>
                    <div>{selectedCampus.address}</div>
                    <a
                      href={selectedCampus.shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#267451] hover:underline"
                    >
                      <span>Lihat Profil &amp; Foto di Google</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                );
              })()}

              <textarea
                rows={3}
                value={waMessage}
                onChange={(e) => setWaMessage(e.target.value)}
                className="w-full rounded-lg border border-[#D4CBB7] bg-white px-3 py-2 text-xs text-[#1E2B25] focus:outline-none focus:border-[#123D30]"
                aria-label="Pesan WhatsApp"
              />

              <div className="flex items-center gap-2">
                <a
                  href={activeWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1F7A4D] text-white text-xs font-semibold hover:bg-[#175F3B] transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Kirim via WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyPhone}
                  className="inline-flex items-center justify-center p-2.5 rounded-lg border border-[#D4CBB7] text-[#123D30] hover:bg-[#F3EDE0] transition-colors cursor-pointer"
                  title="Salin nomor WhatsApp"
                  aria-label="Salin nomor WhatsApp"
                >
                  {copiedPhone ? (
                    <Check className="w-4 h-4 text-[#1F7A4D]" />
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
          className="inline-flex items-center gap-2.5 pl-4 pr-5 py-3 rounded-full bg-[#1F7A4D] text-white shadow-[0_12px_28px_-8px_rgba(18,61,48,0.55)] hover:bg-[#175F3B] transition-colors border border-[#C5A568]/45 cursor-pointer"
          aria-label="Hubungi WhatsApp Haisya Pre School"
        >
          {waOpen ? (
            <X className="w-5 h-5" />
          ) : (
            <MessageCircle className="w-5 h-5" />
          )}
          <span className="text-xs sm:text-sm font-semibold whitespace-nowrap">
            WhatsApp Kami
          </span>
        </button>
      </div>
    </div>
  );
}
