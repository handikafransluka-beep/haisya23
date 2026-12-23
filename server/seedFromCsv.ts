import fs from 'node:fs';
import path from 'node:path';
import type {
  AssessmentScale,
  BaselineAssessment,
  ClassRoom,
  DatabasePayload,
  Domain,
  Indicator,
  SemesterReport,
  Student,
  Subdomain,
  SummaryColumnSnapshot,
} from '../src/types.ts';

const CSV_RELATIVE_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/raport_haisya_da1b292c'
);

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        field = '';
        if (row.some((cell) => cell !== '')) {
          rows.push(row);
        }
        row = [];
      } else {
        field += ch;
      }
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell !== '')) {
      rows.push(row);
    }
  }
  return rows;
}

const VALID_GENERAL = new Set(['BB', 'MB', 'BSH', 'BSB']);
const VALID_BTQ = new Set(['MAQBUL', 'JAYYID', 'J. JIDDAN', 'MUMTAZ']);

export function normalizeGeneralValue(raw: string): {
  normalized: string;
  warningFlag?: string;
} {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!cleaned) return { normalized: '' };
  if (VALID_GENERAL.has(cleaned)) return { normalized: cleaned };
  // Detect prefixed values such as "V BSB" or "X BSB" found in original CSV
  const match = cleaned.match(/^([VX])\s+(BB|MB|BSH|BSB)$/);
  if (match) {
    return {
      normalized: match[2],
      warningFlag: `Nilai asli memuat prefiks "${match[1]}" (${raw.trim()})`,
    };
  }
  return {
    normalized: cleaned,
    warningFlag: `Nilai di luar skala umum baku: "${raw.trim()}"`,
  };
}

export function normalizeBtqValue(raw: string): {
  normalized: string;
  warningFlag?: string;
} {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!cleaned) return { normalized: '' };
  if (cleaned === 'JAYYID JIDDAN') return { normalized: 'J. JIDDAN' };
  if (VALID_BTQ.has(cleaned)) return { normalized: cleaned };
  return {
    normalized: cleaned,
    warningFlag: `Nilai di luar skala BTQ baku: "${raw.trim()}"`,
  };
}

function buildAssessmentScales(): AssessmentScale[] {
  return [
    {
      id: 'scale-umum-bb',
      scaleType: 'UMUM',
      code: 'BB',
      label: 'Belum Berkembang',
      description:
        'Ananda masih memerlukan bimbingan dan contoh langsung dari guru dalam melakukan kegiatan.',
      rank: 1,
      colorHex: '#B91C1C',
      bgHex: '#FEE2E2',
    },
    {
      id: 'scale-umum-mb',
      scaleType: 'UMUM',
      code: 'MB',
      label: 'Mulai Berkembang',
      description:
        'Ananda mulai menunjukkan kemampuan namun masih membutuhkan pengingat atau pendampingan.',
      rank: 2,
      colorHex: '#B45309',
      bgHex: '#FEF3C7',
    },
    {
      id: 'scale-umum-bsh',
      scaleType: 'UMUM',
      code: 'BSH',
      label: 'Berkembang Sesuai Harapan',
      description:
        'Ananda mampu melaksanakan indikator secara mandiri dan konsisten sesuai tahap usianya.',
      rank: 3,
      colorHex: '#0F766E',
      bgHex: '#CCFBF1',
    },
    {
      id: 'scale-umum-bsb',
      scaleType: 'UMUM',
      code: 'BSB',
      label: 'Berkembang Sangat Baik',
      description:
        'Ananda melaksanakan indikator dengan sangat baik, konsisten, dan dapat menjadi teladan bagi teman.',
      rank: 4,
      colorHex: '#164B38',
      bgHex: '#DCFCE7',
    },
    {
      id: 'scale-btq-maqbul',
      scaleType: 'BTQ',
      code: 'MAQBUL',
      label: 'Maqbul',
      description:
        'Cukup; ananda mulai mengenal dan melafalkan materi BTQ dengan pendampingan guru.',
      rank: 1,
      colorHex: '#B45309',
      bgHex: '#FEF3C7',
    },
    {
      id: 'scale-btq-jayyid',
      scaleType: 'BTQ',
      code: 'JAYYID',
      label: 'Jayyid',
      description:
        'Baik; ananda mampu menghafal atau mengenal materi BTQ dengan lancar dengan sedikit bantuan.',
      rank: 2,
      colorHex: '#0E7490',
      bgHex: '#CFFAFE',
    },
    {
      id: 'scale-btq-jjiddan',
      scaleType: 'BTQ',
      code: 'J. JIDDAN',
      label: 'Jayyid Jiddan',
      description:
        'Sangat Baik; ananda menguasai bacaan/hafalan BTQ dengan baik dan konsisten.',
      rank: 3,
      colorHex: '#1D4ED8',
      bgHex: '#DBEAFE',
    },
    {
      id: 'scale-btq-mumtaz',
      scaleType: 'BTQ',
      code: 'MUMTAZ',
      label: 'Mumtaz',
      description:
        'Istimewa; ananda melafalkan dan menghafal materi BTQ dengan sangat lancar, jelas, dan mandiri.',
      rank: 4,
      colorHex: '#164B38',
      bgHex: '#DCFCE7',
    },
  ];
}

function buildDomains(): Domain[] {
  return [
    {
      id: 'dom-A',
      code: 'A',
      name: 'Moral dan Nilai Agama',
      scaleType: 'UMUM',
      sortOrder: 1,
      description:
        'Pengenalan tauhid, doa harian, dzikir pagi, adab islami, dan sikap bersyukur.',
      isActive: true,
    },
    {
      id: 'dom-B',
      code: 'B',
      name: 'Sensori dan Kognitif',
      scaleType: 'UMUM',
      sortOrder: 2,
      description:
        'Pengenalan warna, simbol angka, berhitung, tekstur, indera, sains sederhana, dan budaya.',
      isActive: true,
    },
    {
      id: 'dom-C',
      code: 'C',
      name: 'Fisik Motorik',
      scaleType: 'UMUM',
      sortOrder: 3,
      description:
        'Koordinasi gerak tubuh melalui kemampuan motorik kasar dan motorik halus.',
      isActive: true,
    },
    {
      id: 'dom-D',
      code: 'D',
      name: 'Bahasa',
      scaleType: 'UMUM',
      sortOrder: 4,
      description:
        'Kemampuan bahasa reseptif, ekspresif, komunikasi non-verbal, dan artikulasi bicara.',
      isActive: true,
    },
    {
      id: 'dom-E',
      code: 'E',
      name: 'Practical Life Skill dan Kemandirian',
      scaleType: 'UMUM',
      sortOrder: 5,
      description:
        'Keterampilan hidup sehari-hari, tanggung jawab barang pribadi, dan kemandirian diri.',
      isActive: true,
    },
    {
      id: 'dom-G',
      code: 'G',
      name: 'Sosial Emosi',
      scaleType: 'UMUM',
      sortOrder: 6,
      description:
        'Interaksi dengan teman dan guru, regulasi emosi, kesabaran, keberanian, dan sopan santun.',
      isActive: true,
    },
    {
      id: 'dom-H',
      code: 'H',
      name: 'Muatan Lokal BTQ',
      scaleType: 'BTQ',
      sortOrder: 7,
      description:
        'Pencapaian huruf hijaiyah, kosakata bahasa Arab, hafalan surat, hadits, dan gerakan wudhu.',
      isActive: true,
    },
  ];
}

function buildSubdomains(): Subdomain[] {
  return [
    { id: 'sub-A1', domainId: 'dom-A', code: 'A.1', name: 'Aqidah & Ibadah Harian', sortOrder: 1, isActive: true },
    { id: 'sub-A2', domainId: 'dom-A', code: 'A.2', name: 'Adab & Akhlak Islami', sortOrder: 2, isActive: true },
    { id: 'sub-B1', domainId: 'dom-B', code: 'B.1', name: 'Pra-Matematika & Warna', sortOrder: 1, isActive: true },
    { id: 'sub-B2', domainId: 'dom-B', code: 'B.2', name: 'Stimulasi Sensori & Persepsi', sortOrder: 2, isActive: true },
    { id: 'sub-B3', domainId: 'dom-B', code: 'B.3', name: 'Sains, Lingkungan & Budaya', sortOrder: 3, isActive: true },
    { id: 'sub-C1', domainId: 'dom-C', code: 'C.1', name: 'Motorik Kasar', sortOrder: 1, isActive: true },
    { id: 'sub-C2', domainId: 'dom-C', code: 'C.2', name: 'Motorik Halus', sortOrder: 2, isActive: true },
    { id: 'sub-D1', domainId: 'dom-D', code: 'D.1', name: 'Bahasa Reseptif', sortOrder: 1, isActive: true },
    { id: 'sub-D2', domainId: 'dom-D', code: 'D.2', name: 'Bahasa Ekspresif & Komunikasi', sortOrder: 2, isActive: true },
    { id: 'sub-E1', domainId: 'dom-E', code: 'E.1', name: 'Perawatan Diri & Kebersihan', sortOrder: 1, isActive: true },
    { id: 'sub-E2', domainId: 'dom-E', code: 'E.2', name: 'Kemandirian & Tanggung Jawab', sortOrder: 2, isActive: true },
    { id: 'sub-G1', domainId: 'dom-G', code: 'G.1', name: 'Interaksi & Kerjasama Sosial', sortOrder: 1, isActive: true },
    { id: 'sub-G2', domainId: 'dom-G', code: 'G.2', name: 'Regulasi Emosi & Sikap Santun', sortOrder: 2, isActive: true },
    { id: 'sub-H1', domainId: 'dom-H', code: 'H.1', name: 'Hijaiyah & Bahasa Arab', sortOrder: 1, isActive: true },
    { id: 'sub-H2', domainId: 'dom-H', code: 'H.2', name: 'Tahfidz Surat & Hadits Pilihan', sortOrder: 2, isActive: true },
    { id: 'sub-H3', domainId: 'dom-H', code: 'H.3', name: 'Praktik Wudhu', sortOrder: 3, isActive: true },
  ];
}

// Explicit mapping of summary column index (cols 2..29) to main indicator column index (cols 30..121)
const SUMMARY_TO_INDICATOR_COL: Record<number, number> = {
  34: 2, // MEMAHAMI/MENGENAL PERTANYAAN AQIDAH -> Tanya Aqidah
  35: 3, // MEMAHAMI PERTANYAAN AQIDAH -> Paham Aqidah
  41: 22, // Cara Bersyukur
  42: 28, // Adab Terjadap Ortu
  43: 29, // Adab Masjid
  45: 14, // Simbol angka -> Simbol
  46: 13, // Berhitung (1-10)
  50: 16, // Membedakan besar-kecil
  51: 18, // Mengenal bentuk
  52: 17, // Mengenal rasa manis/asam/asin
  53: 9, // Bagian Otak
  54: 24, // Mata & Telinga
  55: 25, // Cara Membersihkan Tubuh
  56: 26, // Kompos
  57: 27, // Mengenal Pulau Jawa
  73: 20, // Menggunting
  75: 21, // Pegang Pensil
  81: 23, // Melipat
  114: 4, // Kosakata Arab (BTQ)
  115: 11, // Al Fatihah (BTQ)
  116: 12, // An-Naba (BTQ)
  117: 5, // Hadist Aurat (BTQ)
  118: 6, // Hadist Ilmu (BTQ)
  119: 7, // Hadist Marah (BTQ)
  120: 8, // Hadis Makan (BTQ)
  121: 10, // Gerakan Wudhu (BTQ)
};

function resolveDomainAndSubdomain(colIdx: number): {
  domainId: string;
  subdomainId: string;
  domainCode: string;
  scaleType: 'UMUM' | 'BTQ';
} {
  if (colIdx >= 30 && colIdx <= 43) {
    const isAqidah = colIdx <= 35;
    return {
      domainId: 'dom-A',
      subdomainId: isAqidah ? 'sub-A1' : 'sub-A2',
      domainCode: 'A',
      scaleType: 'UMUM',
    };
  }
  if (colIdx >= 44 && colIdx <= 57) {
    const sub = colIdx <= 46 ? 'sub-B1' : colIdx <= 52 ? 'sub-B2' : 'sub-B3';
    return {
      domainId: 'dom-B',
      subdomainId: sub,
      domainCode: 'B',
      scaleType: 'UMUM',
    };
  }
  if (colIdx >= 58 && colIdx <= 81) {
    return {
      domainId: 'dom-C',
      subdomainId: colIdx <= 71 ? 'sub-C1' : 'sub-C2',
      domainCode: 'C',
      scaleType: 'UMUM',
    };
  }
  if (colIdx >= 82 && colIdx <= 89) {
    return {
      domainId: 'dom-D',
      subdomainId: colIdx <= 85 ? 'sub-D1' : 'sub-D2',
      domainCode: 'D',
      scaleType: 'UMUM',
    };
  }
  if (colIdx >= 90 && colIdx <= 99) {
    return {
      domainId: 'dom-E',
      subdomainId: colIdx <= 93 ? 'sub-E1' : 'sub-E2',
      domainCode: 'E',
      scaleType: 'UMUM',
    };
  }
  if (colIdx >= 100 && colIdx <= 112) {
    return {
      domainId: 'dom-G',
      subdomainId: colIdx <= 106 ? 'sub-G1' : 'sub-G2',
      domainCode: 'G',
      scaleType: 'UMUM',
    };
  }
  // H. Muatan Lokal BTQ (cols 113..121)
  const sub = colIdx <= 114 ? 'sub-H1' : colIdx <= 120 ? 'sub-H2' : 'sub-H3';
  return {
    domainId: 'dom-H',
    subdomainId: sub,
    domainCode: 'H',
    scaleType: 'BTQ',
  };
}

function titleCaseIndonesian(input: string): string {
  const cleaned = input.trim().replace(/\s+/g, ' ');
  return cleaned
    .toLowerCase()
    .split(' ')
    .map((word) => {
      if (word === 'b.' || word === 'al-fatihah' || word === 'an-naba') {
        if (word === 'b.') return 'B.';
        if (word === 'al-fatihah') return 'Al-Fatihah';
        return 'An-Naba';
      }
      if (word === '(hamzah-shod)') return '(Hamzah–Shod)';
      if (['dan', 'di', 'ke', 'dari', 'pada', 'yang', 'saat', 'dengan'].includes(word)) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ')
    .replace(/^./, (c) => c.toUpperCase());
}

export function createSeededDatabase(): DatabasePayload {
  const now = new Date().toISOString();
  const academicYearId = 'ay-2025-2026';
  const semesterId = 'sem-2025-ganjil';

  const domains = buildDomains();
  const subdomains = buildSubdomains();
  const assessmentScales = buildAssessmentScales();

  const classes: ClassRoom[] = [
    {
      id: 'cls-group-a',
      name: 'Kelompok A (Kelas 1)',
      phase: 'Fondasi',
      academicYearId,
      homeroomTeacherId: null,
      assistantTeacherIds: [],
      ageGroup: '3–4 Tahun',
      description: 'Rombongan belajar pertama dari file raport asli (No. 1–14). Nama kelas dapat disesuaikan oleh administrator.',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cls-group-b',
      name: 'Kelompok B (Kelas 2)',
      phase: 'Fondasi',
      academicYearId,
      homeroomTeacherId: null,
      assistantTeacherIds: [],
      ageGroup: '4–5 Tahun',
      description: 'Rombongan belajar kedua dari file raport asli (No. 1–13). Nama kelas dapat disesuaikan oleh administrator.',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const indicators: Indicator[] = [];
  const students: Student[] = [];
  const baselineAssessments: BaselineAssessment[] = [];
  const summarySnapshots: SummaryColumnSnapshot[] = [];
  const semesterReports: SemesterReport[] = [];

  if (fs.existsSync(CSV_RELATIVE_PATH)) {
    const rawCsv = fs.readFileSync(CSV_RELATIVE_PATH, 'utf8');
    const rows = parseCsv(rawCsv);
    const header = rows[0] ?? [];
    const dataRows = rows.slice(1);

    // Track per-domain sequence numbers for clean indicator codes (A.01, B.01, ...)
    const domainCounter: Record<string, number> = {};

    for (let colIdx = 30; colIdx <= 121; colIdx++) {
      const rawHeader = (header[colIdx] ?? '').trim();
      if (!rawHeader) continue;
      const meta = resolveDomainAndSubdomain(colIdx);
      domainCounter[meta.domainCode] = (domainCounter[meta.domainCode] ?? 0) + 1;
      const seq = String(domainCounter[meta.domainCode]).padStart(2, '0');
      const code = `${meta.domainCode}.${seq}`;
      const summaryColIdx = SUMMARY_TO_INDICATOR_COL[colIdx] ?? null;

      indicators.push({
        id: `ind-${colIdx}`,
        domainId: meta.domainId,
        subdomainId: meta.subdomainId,
        code,
        originalHeader: rawHeader,
        summaryColumnHeader: summaryColIdx !== null ? (header[summaryColIdx] ?? '').trim() : null,
        summaryColumnIndex: summaryColIdx,
        sourceColumnIndex: colIdx,
        title: titleCaseIndonesian(rawHeader),
        learningObjective: `Mengamati capaian peserta didik pada indikator: ${titleCaseIndonesian(rawHeader)}.`,
        successCriteria:
          meta.scaleType === 'BTQ'
            ? 'Dinilai menggunakan skala Muatan Lokal BTQ (Maqbul / Jayyid / Jayyid Jiddan / Mumtaz).'
            : 'Dinilai menggunakan skala perkembangan umum PAUD (BB / MB / BSH / BSB).',
        scaleType: meta.scaleType,
        sortOrder: colIdx - 29,
        isActive: true,
      });
    }

    // Parse 27 students and preserve class split when No resets to 1
    let currentClassIdx = 0;
    let prevNo = 0;
    let globalStudentSeq = 0;

    for (const row of dataRows) {
      const noNum = Number((row[0] ?? '').trim()) || 0;
      const fullName = (row[1] ?? '').trim();
      if (!fullName) continue;

      if (globalStudentSeq > 0 && noNum === 1 && prevNo > 1) {
        currentClassIdx = Math.min(currentClassIdx + 1, classes.length - 1);
      }
      prevNo = noNum;
      globalStudentSeq++;

      const classId = classes[currentClassIdx].id;
      const studentId = `stu-${String(globalStudentSeq).padStart(3, '0')}`;
      const studentNumber = `HYS-2025-${String(globalStudentSeq).padStart(3, '0')}`;
      const nickname = fullName.split(' ')[0] ?? fullName;
      const specialNote = (row[19] ?? '').trim();

      students.push({
        id: studentId,
        studentNumber,
        classOrderNo: noNum || globalStudentSeq,
        fullName,
        nickname,
        birthPlace: '',
        birthDate: '',
        gender: '',
        parentName: '',
        parentPhone: '',
        parentId: null,
        address: '',
        classId,
        status: 'AKTIF',
        specialNote,
        createdAt: now,
        updatedAt: now,
      });

      // Store all 27 quick summary column snapshots (cols 2..18, 20..29)
      for (let colIdx = 2; colIdx <= 29; colIdx++) {
        if (colIdx === 19) continue; // Catatan stored on student.specialNote
        const colHeader = (header[colIdx] ?? '').trim();
        const rawVal = (row[colIdx] ?? '').trim();
        if (!colHeader) continue;
        summarySnapshots.push({
          id: `sum-${studentId}-${colIdx}`,
          studentId,
          semesterId,
          columnIndex: colIdx,
          columnHeader: colHeader,
          rawValue: rawVal,
        });
      }

      // Store all 92 baseline indicators preserving original BTQ & general values cleanly
      for (const ind of indicators) {
        const rawMain = (row[ind.sourceColumnIndex] ?? '').trim();
        const rawSummary =
          typeof ind.summaryColumnIndex === 'number'
            ? (row[ind.summaryColumnIndex] ?? '').trim()
            : '';

        if (ind.scaleType === 'BTQ') {
          // For BTQ indicators: col 113 already holds BTQ; cols 114-121 hold BTQ in their mapped summary col (4..8, 10..12)
          const btqCandidate =
            ind.sourceColumnIndex === 113 ? rawMain : rawSummary || rawMain;
          const btqCheck = normalizeBtqValue(btqCandidate);
          const warning =
            rawSummary && rawMain && rawMain !== btqCheck.normalized && VALID_GENERAL.has(rawMain.toUpperCase())
              ? `Kolom utama berisi skala umum (${rawMain}), skala BTQ diambil dari kolom ringkasan (${rawSummary}).`
              : btqCheck.warningFlag;

          baselineAssessments.push({
            id: `base-${studentId}-${ind.id}`,
            studentId,
            semesterId,
            indicatorId: ind.id,
            rawValue: rawMain,
            normalizedValue: btqCheck.normalized,
            scaleType: 'BTQ',
            rawBtqValue: btqCheck.normalized,
            rawSummaryValue: rawSummary || undefined,
            warningFlag: warning,
            updatedAt: now,
          });
        } else {
          // For General indicators (A, B, C, D, E, G)
          const mainCheck = normalizeGeneralValue(rawMain);
          const sumCheck = rawSummary ? normalizeGeneralValue(rawSummary) : null;
          const warning =
            sumCheck?.warningFlag && !mainCheck.warningFlag
              ? `Ringkasan (${ind.summaryColumnHeader}): ${sumCheck.warningFlag}`
              : mainCheck.warningFlag;

          baselineAssessments.push({
            id: `base-${studentId}-${ind.id}`,
            studentId,
            semesterId,
            indicatorId: ind.id,
            rawValue: rawMain,
            normalizedValue: mainCheck.normalized,
            scaleType: 'UMUM',
            rawSummaryValue: rawSummary || undefined,
            warningFlag: warning,
            updatedAt: now,
          });
        }
      }

      // Preserve original narrative from Column 122 (REKOMENDASI GURU 01)
      const originalNarrative = (row[122] ?? '').trim();
      semesterReports.push({
        id: `rep-${studentId}-${semesterId}`,
        studentId,
        classId,
        semesterId,
        version: 1,
        status: originalNarrative ? 'REVIEW_GURU' : 'DRAFT',
        narrative: originalNarrative,
        sourceNarrativeOriginal: originalNarrative,
        homeRecommendation: '',
        teacherId: null,
        principalApprovedBy: null,
        principalApprovedAt: null,
        publishedAt: null,
        parentAcknowledgedAt: null,
        parentAcknowledgedBy: null,
        domainNotes: {},
        domainRecommendations: {},
        approvalHistory: originalNarrative
          ? [
              {
                id: `hist-${studentId}-1`,
                fromStatus: 'NEW',
                toStatus: 'REVIEW_GURU',
                actorId: 'system-import',
                actorName: 'Impor Data Asli',
                actorRole: 'SUPER_ADMIN',
                note: 'Narasi awal diimpor dari kolom REKOMENDASI GURU 01 pada data asli.',
                timestamp: now,
              },
            ]
          : [],
        archivedVersions: [],
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  return {
    meta: {
      schemaVersion: 1,
      seededFromCsv: true,
      seededAt: now,
      lastUpdated: now,
    },
    school: {
      id: 'school-haisya',
      name: 'Haisya Pre School',
      tagline: 'Aku Siap Masuk Sekolah',
      logoUrl: '/assets/aistudio/KOP_HAISYApng_edbe720f.png',
      address: '',
      phone: '',
      email: '',
      principalName: '',
      npsn: '',
      institutionIdentity: 'Lembaga Pendidikan Anak Usia Dini',
      updatedAt: now,
    },
    academicYears: [
      {
        id: academicYearId,
        name: '2025/2026',
        isActive: true,
        startDate: '2025-07-14',
        endDate: '2026-06-20',
        createdAt: now,
      },
    ],
    semesters: [
      {
        id: semesterId,
        academicYearId,
        name: 'Semester 1 (Ganjil)',
        code: 'GANJIL',
        periodLabel: 'Juli – Desember 2025',
        isActive: true,
        status: 'AKTIF',
        reportDate: '2025-12-20',
        createdAt: now,
      },
    ],
    classes,
    teachers: [],
    parents: [],
    students,
    domains,
    subdomains,
    indicators,
    assessmentScales,
    baselineAssessments,
    summarySnapshots,
    dailyReports: [],
    observations: [],
    weeklyReports: [],
    monthlyReports: [],
    semesterReports,
    portfolios: [],
    developmentPlans: [],
    parentFeedback: [],
    notifications: [],
    auditLogs: [
      {
        id: 'audit-init',
        actorId: 'system',
        actorName: 'Inisialisasi Sistem',
        actorRole: 'SUPER_ADMIN',
        action: 'IMPORT_BASELINE_CSV',
        entityType: 'DATABASE',
        entityId: semesterId,
        summary: `Impor data awal: ${students.length} peserta didik, ${indicators.length} indikator asli (7 domain A, B, C, D, E, G, H), ${semesterReports.filter((r) => r.narrative).length} narasi rekomendasi guru.`,
        timestamp: now,
      },
    ],
  };
}
