export type PublicPageId =
  | 'home'
  | 'tentang'
  | 'program'
  | 'sehari'
  | 'artikel'
  | 'faq'
  | 'kontak'
  | 'spmb'
  | 'privasi';

export interface PublicPageMeta {
  id: PublicPageId;
  path: string;
  label: string;
  title: string;
  description: string;
  priority: string;
}

export const PUBLIC_SITE_ORIGIN =
  'https://ais-pre-old2s5rby6bnpmuh3oh6s7-86537704713.asia-southeast1.run.app';

export const PUBLIC_PAGES: PublicPageMeta[] = [
  {
    id: 'home',
    path: '/',
    label: 'Beranda',
    title: 'Haisya Pre School Tangerang — Aku Siap Masuk Sekolah',
    description:
      'Di Haisya, ananda belajar mengenal Allah, beradab kepada orang tua dan guru, mengurus diri sendiri, lalu melangkah ke jenjang berikutnya dengan gembira.',
    priority: '1.0',
  },
  {
    id: 'tentang',
    path: '/tentang',
    label: 'Tentang',
    title: 'Tentang Haisya Pre School — Prasekolah Islam di Pinang, Tangerang',
    description:
      'Prasekolah Islam di Kecamatan Pinang, Kota Tangerang, yang berusaha mendidik di atas Al-Qur’an dan Sunnah sesuai pemahaman salafush shalih.',
    priority: '0.9',
  },
  {
    id: 'program',
    path: '/program',
    label: 'Program',
    title: 'Program Pendidikan — Haisya Pre School Tangerang',
    description:
      'Tiga program utama Haisya Pre School: Al-Qur’an dan doa, Adab dan kemandirian, serta Kesiapan sekolah dengan laporan perkembangan transparan.',
    priority: '0.9',
  },
  {
    id: 'sehari',
    path: '/sehari-di-haisya',
    label: 'Sehari di Haisya',
    title: 'Sehari di Haisya — Jadwal & Aktivitas Harian Anak',
    description:
      'Ritme kegiatan harian anak di Haisya Pre School dari penyambutan pagi, Al-Qur’an dan doa, kemandirian, motorik, hingga refleksi pulang.',
    priority: '0.8',
  },
  {
    id: 'artikel',
    path: '/artikel-parenting',
    label: 'Artikel Parenting',
    title: 'Artikel Parenting Islami — Haisya Pre School',
    description:
      'Bacaan ringkas untuk orang tua tentang mengenalkan Allah, melatih adab dan kemandirian, serta menyiapkan anak masuk sekolah dengan gembira.',
    priority: '0.8',
  },
  {
    id: 'faq',
    path: '/faq',
    label: 'FAQ',
    title: 'Pertanyaan Umum (FAQ) — Haisya Pre School Tangerang',
    description:
      'Jawaban seputar lokasi dua kampus di Pinang dan Duta Bintaro, sistem penilaian, privasi data anak, serta cara menjadwalkan kunjungan.',
    priority: '0.7',
  },
  {
    id: 'kontak',
    path: '/kontak',
    label: 'Kontak',
    title: 'Kontak & Lokasi Dua Kampus — Haisya Pre School Tangerang',
    description:
      'Hubungi WhatsApp 0896-3682-9238 untuk jadwal kunjungan ke Kampus Pusat Sudimara Pinang atau Cabang Duta Bintaro Kunciran, Kota Tangerang.',
    priority: '0.9',
  },
  {
    id: 'spmb',
    path: '/spmb',
    label: 'SPMB',
    title: 'Pendaftaran Murid Baru (SPMB) — Haisya Pre School Tangerang',
    description:
      'Formulir pendaftaran online 4 langkah Haisya Pre School: data ananda, data wali, dokumen privat, jadwal observasi, dan cek status pendaftaran.',
    priority: '0.95',
  },
  {
    id: 'privasi',
    path: '/kebijakan-privasi',
    label: 'Kebijakan Privasi',
    title: 'Kebijakan Privasi — Haisya Pre School',
    description:
      'Komitmen Haisya Pre School dalam melindungi privasi wajah, nama, portofolio, dan data perkembangan setiap peserta didik.',
    priority: '0.5',
  },
];

export const HEADER_NAV_PAGES: PublicPageId[] = [
  'home',
  'tentang',
  'program',
  'sehari',
  'artikel',
  'faq',
  'kontak',
  'spmb',
];

export function resolvePublicPageFromPath(pathname: string): PublicPageId {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const match = PUBLIC_PAGES.find((p) => p.path === clean);
  return match?.id ?? 'home';
}

export const HERO_TITLE = 'Aku Siap Masuk Sekolah';
export const HERO_INTRO =
  'Di Haisya, ananda belajar mengenal Allah, beradab kepada orang tua dan guru, mengurus diri sendiri, lalu melangkah ke jenjang berikutnya dengan gembira.';
export const ABOUT_NARRATIVE =
  'Prasekolah Islam di Kecamatan Pinang, Kota Tangerang, yang berusaha mendidik di atas Al-Qur’an dan Sunnah sesuai pemahaman salafush shalih.';
export const FOUNDATION_APPROVAL_NOTE =
  'Catatan: Narasi manhaj, visi, dan misi di halaman ini merupakan draf yang perlu disahkan oleh yayasan sebelum tayang resmi.';

export const CORE_VALUES = [
  {
    number: '01',
    title: 'Bertauhid',
    description:
      'Mengenalkan Allah, doa harian, dan kecintaan kepada Al-Qur’an dengan lembut sejak usia dini.',
    accent: '#12C4E0',
    bg: '#E7F8FC',
  },
  {
    number: '02',
    title: 'Beradab',
    description:
      'Membiasakan salam, sopan santun kepada orang tua dan guru, serta berkata jujur dalam keseharian.',
    accent: '#FFC915',
    bg: '#FFF8DF',
  },
  {
    number: '03',
    title: 'Mandiri',
    description:
      'Melatih anak mengurus barang pribadi, makan tertib, dan bertanggung jawab sesuai usianya.',
    accent: '#55B82E',
    bg: '#EFF9EB',
  },
  {
    number: '04',
    title: 'Siap belajar',
    description:
      'Menumbuhkan fokus, rasa ingin tahu, dan kesiapan memasuki jenjang sekolah berikutnya dengan gembira.',
    accent: '#12C4E0',
    bg: '#E7F8FC',
  },
];

export const CORE_HIGHLIGHTS = [
  {
    title: 'Pembiasaan Al-Qur’an & Doa',
    description: 'Halaqah ringan setiap hari untuk mengenal huruf hijaiyah, surat pendek, dan doa.',
    color: '#12C4E0',
  },
  {
    title: 'Adab & Kemandirian Nyata',
    description: 'Anak dilatih langsung dari kebiasaan kecil yang mudah dilanjutkan di rumah.',
    color: '#FFC915',
  },
  {
    title: 'Privasi Anak Terjaga',
    description: 'Foto wajah, nama, dan catatan perkembangan tidak dipublikasikan di web umum.',
    color: '#55B82E',
  },
  {
    title: 'Kemitraan dengan Orang Tua',
    description: 'Laporan perkembangan tersusun rapi dari harian hingga semester di portal khusus.',
    color: '#12C4E0',
  },
];

export const CORE_PROGRAMS = [
  {
    id: 'quran-doa',
    number: '01',
    title: 'Al-Qur’an dan doa',
    summary:
      'Pengenalan huruf hijaiyah, makhraj dasar, surat-surat pendek, dan doa harian melalui halaqah kecil yang hangat dan konsisten.',
    points: [
      'Pendampingan BTQ bertahap sesuai irama masing-masing anak',
      'Pembiasaan doa sebelum belajar, makan, masuk/keluar ruangan, dan pulang',
      'Pengenalan adab mendengar dan memuliakan Al-Qur’an',
    ],
    photoHint: 'Sudut halaqah Al-Qur’an & rehal kayu',
    illustrationSrc: '/images/ilustrasi/quran.webp',
    illustrationAlt: 'Ilustrasi anak prasekolah Islam tanpa wajah duduk membaca mushaf di meja kecil',
    tone: 'sun' as const,
  },
  {
    id: 'adab-kemandirian',
    number: '02',
    title: 'Adab dan kemandirian',
    summary:
      'Pembiasaan sopan santun kepada orang tua, guru, dan teman, dipadukan latihan mengurus diri sendiri setiap hari.',
    points: [
      'Salam, antre, berbagi, dan meminta maaf atau terima kasih',
      'Merapikan sepatu, tas, perlengkapan makan, dan alat bermain',
      'Latihan kebersihan diri dan tanggung jawab sederhana (practical life)',
    ],
    photoHint: 'Rak sepatu & alat kemandirian anak',
    illustrationSrc: '/images/ilustrasi/adab.webp',
    illustrationAlt: 'Ilustrasi anak prasekolah Islam memberi salam kepada ustadzah berjilbab tanpa wajah',
    tone: 'leaf' as const,
  },
  {
    id: 'kesiapan-sekolah',
    number: '03',
    title: 'Kesiapan sekolah',
    summary:
      'Menyiapkan kematangan fokus, bahasa, logika dasar, dan motorik agar anak melangkah ke jenjang berikutnya dengan percaya diri.',
    points: [
      'Sensori, pengenalan angka & pola konkret, serta kosakata bertahap',
      'Motorik kasar & halus melalui bermain luar ruang dan kriya',
      'Kematangan sosial-emosi dan mengikuti arahan sederhana tanpa tekanan',
    ],
    photoHint: 'Meja balok, buku cerita & alat sensori',
    illustrationSrc: '/images/ilustrasi/mandiri.webp',
    illustrationAlt: 'Ilustrasi anak prasekolah Islam tanpa wajah belajar memakai sepatu sendiri',
    tone: 'sky' as const,
  },
];

export type ActivityFilter = 'ALL' | 'QURAN' | 'ADAB' | 'KESIAPAN';

export interface DailyActivityRec {
  id: string;
  timeRange: string;
  title: string;
  categoryLabel: string;
  filterKey: Exclude<ActivityFilter, 'ALL'>;
  description: string;
  homeTip: string;
  photoHint: string;
  illustrationSrc: string;
  illustrationAlt: string;
  tone: 'sky' | 'sun' | 'leaf';
}

export const DAILY_ACTIVITIES: DailyActivityRec[] = [
  {
    id: 'act-01',
    timeRange: '07.30 – 08.15',
    title: 'Penyambutan, Salam & Pembiasaan Pagi',
    categoryLabel: 'Adab & Kemandirian',
    filterKey: 'ADAB',
    description:
      'Anak mengucapkan salam kepada guru, meletakkan sepatu rapi di rak masing-masing, dan menyimpan tas secara mandiri sebelum duduk bersama.',
    homeTip: 'Biasakan salam, doa keluar rumah, dan menaruh sepatu sejajar di teras.',
    photoHint: 'Area rak sepatu & penyambutan pagi',
    illustrationSrc: '/images/ilustrasi/adab.webp',
    illustrationAlt: 'Ilustrasi anak prasekolah Islam memberi salam kepada ustadzah tanpa wajah',
    tone: 'sky',
  },
  {
    id: 'act-02',
    timeRange: '08.15 – 09.15',
    title: 'Al-Qur’an, Doa Harian & Program BTQ',
    categoryLabel: 'Al-Qur’an & Doa',
    filterKey: 'QURAN',
    description:
      'Halaqah kecil yang tenang dan menyenangkan untuk mengenal huruf hijaiyah, makhraj dasar, surat pendek, dan zikir pagi melalui keteladanan.',
    homeTip: 'Luangkan 10 menit mengulang satu surat pendek atau Iqra setiap sore/malam.',
    photoHint: 'Sudut baca Iqra & rehal kayu',
    illustrationSrc: '/images/ilustrasi/quran.webp',
    illustrationAlt: 'Ilustrasi anak prasekolah Islam tanpa wajah membaca mushaf di meja kecil',
    tone: 'sun',
  },
  {
    id: 'act-03',
    timeRange: '09.15 – 10.30',
    title: 'Eksplorasi Sensori, Logika & Bahasa',
    categoryLabel: 'Kesiapan Sekolah',
    filterKey: 'KESIAPAN',
    description:
      'Belajar konkret menggunakan balok kayu, manik hitung, benda sekitar, dan cerita bergambar untuk melatih fokus, logika, dan kosakata.',
    homeTip: 'Ajak anak mengelompokkan benda di rumah berdasarkan warna, bentuk, atau ukuran.',
    photoHint: 'Meja balok & alat belajar sensori',
    illustrationSrc: '/images/ilustrasi/hero.webp',
    illustrationAlt: 'Ilustrasi anak-anak prasekolah Islam tanpa wajah menuju sekolah membawa tas',
    tone: 'leaf',
  },
  {
    id: 'act-04',
    timeRange: '10.30 – 11.15',
    title: 'Kemandirian & Makan Tertib',
    categoryLabel: 'Adab & Kemandirian',
    filterKey: 'ADAB',
    description:
      'Latihan mencuci tangan, membaca doa sebelum dan sesudah makan, makan duduk rapi, serta membersihkan meja sendiri.',
    homeTip: 'Libatkan anak mengambil gelas dan mengelap tumpahan air dengan tenang.',
    photoHint: 'Perlengkapan makan & area cuci tangan',
    illustrationSrc: '/images/ilustrasi/mandiri.webp',
    illustrationAlt: 'Ilustrasi anak prasekolah Islam tanpa wajah melatih kemandirian memakai sepatu',
    tone: 'sky',
  },
  {
    id: 'act-05',
    timeRange: '11.15 – 12.00',
    title: 'Motorik Luar Ruang & Sahabat Alam',
    categoryLabel: 'Kesiapan Sekolah',
    filterKey: 'KESIAPAN',
    description:
      'Permainan keseimbangan, menyiram tanaman, dan aktivitas bersama teman untuk melatih koordinasi tubuh, antre, dan empati.',
    homeTip: 'Berikan waktu 20 menit bergerak di luar ruangan setiap hari.',
    photoHint: 'Taman bermain & jalur keseimbangan',
    illustrationSrc: '/images/ilustrasi/outdoor.webp',
    illustrationAlt: 'Ilustrasi anak-anak prasekolah Islam tanpa wajah menanam dan menyiram di kebun',
    tone: 'leaf',
  },
  {
    id: 'act-06',
    timeRange: '12.00 – 12.45',
    title: 'Kriya, Cerita Akhlak & Doa Pulang',
    categoryLabel: 'Al-Qur’an & Doa',
    filterKey: 'QURAN',
    description:
      'Berkarya sederhana dengan kertas dan bahan alam, ditutup dengan cerita akhlak singkat, refleksi hari ini, dan doa pulang.',
    homeTip: 'Tanyakan satu kebaikan yang ananda lakukan hari ini sebelum tidur.',
    photoHint: 'Meja seni & hasil kriya anak',
    illustrationSrc: '/images/ilustrasi/quran.webp',
    illustrationAlt: 'Ilustrasi anak prasekolah Islam tanpa wajah membaca bersama di meja kecil',
    tone: 'sun',
  },
];

export const ACTIVITY_FILTER_TABS: { key: ActivityFilter; label: string }[] = [
  { key: 'ALL', label: 'Semua Sesi' },
  { key: 'QURAN', label: 'Al-Qur’an & Doa' },
  { key: 'ADAB', label: 'Adab & Kemandirian' },
  { key: 'KESIAPAN', label: 'Kesiapan Sekolah' },
];

export interface ParentingArticle {
  id: string;
  category: string;
  readTime: string;
  title: string;
  excerpt: string;
  paragraphs: string[];
  practicalTip: string;
  tone: 'sky' | 'sun' | 'leaf';
}

export const PARENTING_ARTICLES: ParentingArticle[] = [
  {
    id: 'art-01',
    category: 'Bertauhid',
    readTime: '3 menit baca',
    title: 'Mengenalkan Allah kepada Anak Usia Dini lewat Keseharian',
    excerpt:
      'Tidak perlu istilah yang rumit — anak paling mudah mengenal Allah dari syukur harian, keindahan ciptaan-Nya, dan doa yang dibaca bersama.',
    paragraphs: [
      'Di usia prasekolah, anak belajar paling kuat melalui hal yang dilihat, disentuh, dan didengar setiap hari. Mulailah dari kalimat sederhana saat hujan turun, bunga mekar, atau makanan tersaji di meja.',
      'Tunjukkan keteladanan: mengucapkan bismillah sebelum makan, alhamdulillah saat selesai, serta mengajak anak berdoa sebelum tidur dengan tenang tanpa tergesa-gesa.',
    ],
    practicalTip: 'Pilih satu doa pendek untuk dibaca bersama selama satu pekan penuh hingga anak terbiasa.',
    tone: 'sky',
  },
  {
    id: 'art-02',
    category: 'Mandiri',
    readTime: '4 menit baca',
    title: 'Melatih Anak Mengurus Diri Sendiri Tanpa Memaksa',
    excerpt:
      'Langkah kecil seperti melepas sepatu, meletakkan gelas di dapur, dan merapikan mainan menumbuhkan rasa mampu yang besar pada diri anak.',
    paragraphs: [
      'Sering kali orang tua mengambil alih tugas anak karena ingin cepat selesai. Padahal, memberi kesempatan anak mencoba sendiri — meski belum rapi — adalah investasi kemandirian.',
      'Pecah tugas menjadi langkah kecil yang jelas: "Yuk taruh dua sepatu sejajar di rak dulu." Beri apresiasi pada usahanya, bukan hanya kesempurnaan hasilnya.',
    ],
    practicalTip: 'Siapkan waktu tambahan 10 menit setiap pagi agar anak sempat memakai sepatu dan tasnya sendiri.',
    tone: 'leaf',
  },
  {
    id: 'art-03',
    category: 'Beradab',
    readTime: '3 menit baca',
    title: 'Menumbuhkan Adab kepada Orang Tua dan Guru dari Rumah',
    excerpt:
      'Sapaan lembut, kontak mata saat berbicara, dan kebiasaan meminta tolong menjadi bahasa kasih yang menenangkan di rumah maupun di sekolah.',
    paragraphs: [
      'Anak meniru cara orang dewasa berbicara dan menyelesaikan masalah. Ketika orang tua menyapa dengan ramah, mengucapkan terima kasih, dan meminta maaf saat keliru, anak belajar bahwa adab berlaku untuk semua usia.',
      'Saat mengantar anak ke sekolah, biasakan salam kepada guru dengan tenang dan beri pelukan singkat agar anak merasa aman memulai harinya.',
    ],
    practicalTip: 'Jadikan tiga kata — permisi, tolong, terima kasih — sebagai kebiasaan utama di rumah.',
    tone: 'sun',
  },
  {
    id: 'art-04',
    category: 'Siap belajar',
    readTime: '4 menit baca',
    title: 'Kesiapan Masuk SD Bukan Hanya Soal Cepat Membaca',
    excerpt:
      'Anak yang siap sekolah adalah anak yang mampu duduk fokus sebentar, mau bertanya, menghormati aturan sederhana, dan merasa gembira saat belajar.',
    paragraphs: [
      'Banyak orang tua khawatir jika anak belum lancar membaca atau berhitung sebelum SD. Padahal fondasi terpenting justru berada pada kematangan emosi, kemandirian mengurus barang, koordinasi tangan, dan kebiasaan mendengarkan.',
      'Ketika hati anak aman dan senang, kemampuan literasi serta numerasi akan tumbuh lebih kokoh pada waktunya.',
    ],
    practicalTip: 'Bacakan cerita bergambar 10 menit sehari lalu ajak anak menceritakan ulang dengan bahasanya sendiri.',
    tone: 'sky',
  },
];

export const DEVELOPMENT_ASPECTS = [
  { code: 'A', label: 'Moral & Nilai Agama' },
  { code: 'B', label: 'Sensori & Kognitif' },
  { code: 'C', label: 'Fisik Motorik' },
  { code: 'D', label: 'Bahasa & Komunikasi' },
  { code: 'E', label: 'Kemandirian (Practical Life)' },
  { code: 'G', label: 'Sosial & Emosi' },
  { code: 'H', label: 'Muatan Lokal BTQ (Skala Khusus)', btq: true },
];

export const REPORT_JOURNEY_STEPS = [
  {
    number: '01',
    title: 'Observasi Harian',
    description:
      'Guru mencatat momen penting, adab, kehadiran, dan interaksi belajar tanpa mengganggu waktu bermain anak.',
    dotColor: '#12C4E0',
  },
  {
    number: '02',
    title: 'Evaluasi Mingguan',
    description:
      'Ringkasan mingguan membantu orang tua mengetahui perkembangan terbaru dan stimulasi ringan di rumah.',
    dotColor: '#FFC915',
  },
  {
    number: '03',
    title: 'Rekap Bulanan',
    description:
      'Potret 7 aspek tumbuh kembang dan BTQ agar kekuatan serta kebutuhan pendampingan terbaca sejak dini.',
    dotColor: '#55B82E',
  },
  {
    number: '04',
    title: 'Raport Semester',
    description:
      'Dokumen raport 11 halaman dengan narasi personal guru dan pengesahan Kepala Sekolah melalui Portal Internal.',
    dotColor: '#12C4E0',
  },
];

export const FAQ_ITEMS = [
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
      'Ya. Demi menjaga privasi peserta didik, raport semester, catatan perkembangan, dan dokumentasi portofolio individual hanya dapat diakses oleh orang tua terdaftar melalui Portal Internal (/internal) menggunakan akun masing-masing.',
  },
  {
    id: 'faq-04',
    question:
      'Bagaimana cara menjadwalkan kunjungan atau menanyakan pendaftaran?',
    answer:
      'Calon orang tua dapat langsung menghubungi layanan informasi Haisya Pre School melalui WhatsApp di 0896-3682-9238 untuk informasi kelas, usia pendaftaran, serta jadwal kunjungan ke Kampus Pusat atau Cabang Duta Bintaro.',
  },
];

export const WHATSAPP_DISPLAY = '0896-3682-9238';
export const WHATSAPP_E164 = '6289636829238';

export const CAMPUS_LOCATIONS = [
  {
    id: 'pusat' as const,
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
    photoHint: 'Fasad & ruang kelas Kampus Pusat',
    waText:
      'Assalamu’alaikum Haisya Pre School (Kampus Pusat - Jl. Patriot), saya ingin menanyakan informasi pendaftaran dan jadwal kunjungan.',
  },
  {
    id: 'cabang' as const,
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
    photoHint: 'Fasad & ruang kelas Cabang Duta Bintaro',
    waText:
      'Assalamu’alaikum Haisya Pre School (Cabang Duta Bintaro - Cluster Ubud 1), saya ingin menanyakan informasi pendaftaran dan jadwal kunjungan.',
  },
];
