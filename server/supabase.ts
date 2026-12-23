import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DatabasePayload } from '../src/types.ts';

function getConfig() {
  const url = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim();
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    ''
  ).trim();
  return { url, key };
}

export function getSupabaseServerClient(): SupabaseClient | null {
  const { url, key } = getConfig();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface SupabaseTableCheck {
  table: string;
  exists: boolean;
  rowCount: number | null;
  error?: string;
}

const CHECK_TABLES = [
  'schools',
  'classes',
  'domains',
  'subdomains',
  'indicators',
  'students',
  'baseline_assessments',
  'semester_reports',
] as const;

export async function checkSupabaseStatus(): Promise<{
  configured: boolean;
  reachable: boolean;
  readyForSync: boolean;
  projectUrl: string;
  message: string;
  tables: SupabaseTableCheck[];
}> {
  const { url, key } = getConfig();
  if (!url || !key) {
    return {
      configured: false,
      reachable: false,
      readyForSync: false,
      projectUrl: '',
      message: 'Variabel SUPABASE_URL atau SUPABASE_PUBLISHABLE_KEY belum diatur.',
      tables: [],
    };
  }

  const supabase = getSupabaseServerClient()!;
  const tables: SupabaseTableCheck[] = [];
  let reachable = false;
  let allExist = true;

  for (const table of CHECK_TABLES) {
    try {
      const res = await supabase
        .from(table)
        .select('id', { count: 'exact' })
        .limit(1);
      if (!res.error) {
        reachable = true;
        tables.push({ table, exists: true, rowCount: res.count ?? 0 });
      } else {
        // PGRST205 / 42P01 means Supabase responded cleanly but table is not created yet
        const isMissing =
          res.error.code === 'PGRST205' ||
          res.error.code === '42P01' ||
          res.status === 404;
        if (isMissing) {
          reachable = true;
          allExist = false;
          tables.push({
            table,
            exists: false,
            rowCount: null,
            error: 'Tabel belum dibuat',
          });
        } else {
          allExist = false;
          tables.push({
            table,
            exists: false,
            rowCount: null,
            error: res.error.message,
          });
        }
      }
    } catch (err) {
      allExist = false;
      tables.push({
        table,
        exists: false,
        rowCount: null,
        error: err instanceof Error ? err.message : 'Gagal terhubung',
      });
    }
  }

  const message = !reachable
    ? 'Tidak dapat menjangkau server Supabase. Periksa URL dan kunci publikasi.'
    : allExist
    ? 'Terhubung penuh ke Supabase PostgreSQL. Seluruh tabel inti siap disinkronkan.'
    : 'Terhubung ke proyek Supabase, tetapi skema tabel belum dijalankan. Jalankan skrip SQL Migrasi di Supabase SQL Editor lalu klik Sinkronkan.';

  return {
    configured: true,
    reachable,
    readyForSync: reachable && allExist,
    projectUrl: url,
    message,
    tables,
  };
}

export async function syncWorkspaceToSupabase(db: DatabasePayload): Promise<{
  syncedCounts: Record<string, number>;
}> {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    throw new Error('Koneksi Supabase belum dikonfigurasi pada server.');
  }

  const syncedCounts: Record<string, number> = {};

  const assertOk = (label: string, err: { message: string } | null) => {
    if (err) {
      throw new Error(`Gagal menyinkronkan tabel ${label}: ${err.message}`);
    }
  };

  // 1. Schools
  const schoolRes = await supabase.from('schools').upsert({
    id: db.school.id,
    name: db.school.name,
    tagline: db.school.tagline,
    logo_url: db.school.logoUrl,
    address: db.school.address,
    phone: db.school.phone,
    email: db.school.email,
    principal_name: db.school.principalName,
    npsn: db.school.npsn,
    institution_identity: db.school.institutionIdentity,
  });
  assertOk('schools', schoolRes.error);
  syncedCounts.schools = 1;

  // 2. Academic Years & Semesters
  const ayRes = await supabase.from('academic_years').upsert(
    db.academicYears.map((y) => ({
      id: y.id,
      school_id: db.school.id,
      name: y.name,
      is_active: y.isActive,
      start_date: y.startDate || null,
      end_date: y.endDate || null,
    }))
  );
  assertOk('academic_years', ayRes.error);
  syncedCounts.academic_years = db.academicYears.length;

  const semRes = await supabase.from('semesters').upsert(
    db.semesters.map((s) => ({
      id: s.id,
      academic_year_id: s.academicYearId,
      name: s.name,
      code: s.code,
      period_label: s.periodLabel,
      is_active: s.isActive,
      status: s.status,
      report_date: s.reportDate || null,
    }))
  );
  assertOk('semesters', semRes.error);
  syncedCounts.semesters = db.semesters.length;

  // 3. Classes
  const clsRes = await supabase.from('classes').upsert(
    db.classes.map((c) => ({
      id: c.id,
      academic_year_id: c.academicYearId,
      name: c.name,
      phase: c.phase,
      age_group: c.ageGroup,
      description: c.description,
      is_active: c.isActive,
    }))
  );
  assertOk('classes', clsRes.error);
  syncedCounts.classes = db.classes.length;

  // 4. Domains, Subdomains & Indicators
  const domRes = await supabase.from('domains').upsert(
    db.domains.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      scale_type: d.scaleType,
      sort_order: d.sortOrder,
      description: d.description,
      is_active: d.isActive,
    }))
  );
  assertOk('domains', domRes.error);
  syncedCounts.domains = db.domains.length;

  const subRes = await supabase.from('subdomains').upsert(
    db.subdomains.map((s) => ({
      id: s.id,
      domain_id: s.domainId,
      code: s.code,
      name: s.name,
      sort_order: s.sortOrder,
      is_active: s.isActive,
    }))
  );
  assertOk('subdomains', subRes.error);
  syncedCounts.subdomains = db.subdomains.length;

  const indRes = await supabase.from('indicators').upsert(
    db.indicators.map((i) => ({
      id: i.id,
      domain_id: i.domainId,
      subdomain_id: i.subdomainId,
      code: i.code,
      original_header: i.originalHeader,
      summary_column_header: i.summaryColumnHeader ?? null,
      source_column_index: i.sourceColumnIndex,
      title: i.title,
      learning_objective: i.learningObjective,
      success_criteria: i.successCriteria,
      scale_type: i.scaleType,
      sort_order: i.sortOrder,
      is_active: i.isActive,
    }))
  );
  assertOk('indicators', indRes.error);
  syncedCounts.indicators = db.indicators.length;

  // 5. Students
  const stuRes = await supabase.from('students').upsert(
    db.students.map((s) => ({
      id: s.id,
      student_number: s.studentNumber,
      class_id: s.classId,
      class_order_no: s.classOrderNo,
      full_name: s.fullName,
      nickname: s.nickname,
      birth_place: s.birthPlace,
      birth_date: s.birthDate || null,
      gender: s.gender,
      parent_name: s.parentName,
      parent_phone: s.parentPhone,
      address: s.address,
      status: s.status,
      special_note: s.specialNote,
    }))
  );
  assertOk('students', stuRes.error);
  syncedCounts.students = db.students.length;

  // 6. Baseline Assessments (chunked in batches of 400)
  const baseRows = db.baselineAssessments.map((b) => ({
    id: b.id,
    student_id: b.studentId,
    semester_id: b.semesterId,
    indicator_id: b.indicatorId,
    raw_value: b.rawValue,
    normalized_value: b.normalizedValue,
    scale_type: b.scaleType,
    raw_btq_value: b.rawBtqValue ?? null,
    raw_summary_value: b.rawSummaryValue ?? null,
    warning_flag: b.warningFlag ?? null,
  }));
  for (let i = 0; i < baseRows.length; i += 400) {
    const chunk = baseRows.slice(i, i + 400);
    const res = await supabase.from('baseline_assessments').upsert(chunk);
    assertOk('baseline_assessments', res.error);
  }
  syncedCounts.baseline_assessments = baseRows.length;

  // 7. Semester Reports
  const repRes = await supabase.from('semester_reports').upsert(
    db.semesterReports.map((r) => ({
      id: r.id,
      student_id: r.studentId,
      class_id: r.classId,
      semester_id: r.semesterId,
      version: r.version,
      status: r.status,
      narrative: r.narrative,
      home_recommendation: r.homeRecommendation,
      published_at: r.publishedAt ?? null,
    }))
  );
  assertOk('semester_reports', repRes.error);
  syncedCounts.semester_reports = db.semesterReports.length;

  return { syncedCounts };
}
