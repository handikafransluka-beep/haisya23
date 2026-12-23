export function generatePostgresMigrationSql(): string {
  return `-- =============================================================================
-- Haisya Pre School — Child Development & Learning Report System
-- Skema Database PostgreSQL Lengkap (23 Tabel) untuk Supabase SQL Editor
-- Konsep: Modern Islamic Nusantara · Skala Umum (BB-BSB) & BTQ Terpisah
-- Idempoten: Aman dijalankan ulang di Supabase SQL Editor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. UTILITAS TRIGGER updated_at
-- -----------------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. IDENTITAS LEMBAGA, TAHUN AJARAN & SEMESTER
-- -----------------------------------------------------------------------------
create table if not exists schools (
  id text primary key,
  name text not null,
  tagline text not null default '',
  logo_url text not null default '',
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  principal_name text not null default '',
  npsn text not null default '',
  institution_identity text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists academic_years (
  id text primary key,
  school_id text not null references schools(id) on delete cascade,
  name text not null unique,
  is_active boolean not null default false,
  start_date date,
  end_date date,
  created_at timestamptz not null default now()
);

create table if not exists semesters (
  id text primary key,
  academic_year_id text not null references academic_years(id) on delete cascade,
  name text not null,
  code text not null check (code in ('GANJIL', 'GENAP')),
  period_label text not null default '',
  is_active boolean not null default false,
  status text not null default 'AKTIF' check (status in ('AKTIF', 'ARSIP')),
  report_date date,
  created_at timestamptz not null default now(),
  unique (academic_year_id, code)
);

-- -----------------------------------------------------------------------------
-- 2. GURU, ORANG TUA, KELAS, PESERTA DIDIK & PENGGUNA (RBAC)
-- -----------------------------------------------------------------------------
create table if not exists teachers (
  id text primary key,
  employee_code text not null unique,
  full_name text not null,
  photo_url text default '',
  identity_number text not null default '',
  position text not null default '',
  phone text not null default '',
  email text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists parents (
  id text primary key,
  full_name text not null,
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists classes (
  id text primary key,
  academic_year_id text not null references academic_years(id) on delete restrict,
  homeroom_teacher_id text references teachers(id) on delete set null,
  name text not null,
  phase text not null default 'Fondasi',
  age_group text not null default '',
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists class_teachers (
  class_id text not null references classes(id) on delete cascade,
  teacher_id text not null references teachers(id) on delete cascade,
  assignment_role text not null default 'PENDAMPING' check (assignment_role in ('WALI_KELAS', 'PENDAMPING')),
  primary key (class_id, teacher_id)
);

create table if not exists students (
  id text primary key,
  student_number text not null unique,
  class_id text references classes(id) on delete set null,
  parent_id text references parents(id) on delete set null,
  class_order_no integer not null default 1,
  full_name text not null,
  nickname text not null default '',
  photo_url text default '',
  birth_place text not null default '',
  birth_date date,
  gender text not null default '' check (gender in ('L', 'P', '')),
  parent_name text not null default '',
  parent_phone text not null default '',
  address text not null default '',
  status text not null default 'AKTIF' check (status in ('AKTIF', 'LULUS', 'PINDAH', 'CUTI')),
  special_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_students_class on students(class_id);
create index if not exists idx_students_parent on students(parent_id);

-- Terhubung opsional ke Supabase Auth (auth.users.id) saat beralih ke Supabase Auth
create table if not exists profiles (
  id text primary key,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  username text unique,
  email text not null unique,
  full_name text not null,
  role text not null check (role in ('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA')),
  teacher_id text references teachers(id) on delete set null,
  parent_id text references parents(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 3. MASTER KURIKULUM, 7 DOMAIN ASLI (A-H), 92 INDIKATOR & 2 SKALA TERPISAH
-- -----------------------------------------------------------------------------
create table if not exists assessment_scales (
  id text primary key,
  scale_type text not null check (scale_type in ('UMUM', 'BTQ')),
  code text not null,
  label text not null,
  description text not null default '',
  rank integer not null,
  color_hex text not null default '#123D30',
  bg_hex text not null default '#D5E8DE',
  unique (scale_type, code)
);

create table if not exists domains (
  id text primary key,
  code text not null unique,
  name text not null,
  scale_type text not null check (scale_type in ('UMUM', 'BTQ')),
  sort_order integer not null,
  description text not null default '',
  is_active boolean not null default true
);

create table if not exists subdomains (
  id text primary key,
  domain_id text not null references domains(id) on delete cascade,
  code text not null unique,
  name text not null,
  sort_order integer not null,
  is_active boolean not null default true
);
create index if not exists idx_subdomains_domain on subdomains(domain_id);

create table if not exists indicators (
  id text primary key,
  domain_id text not null references domains(id) on delete restrict,
  subdomain_id text not null references subdomains(id) on delete restrict,
  code text not null unique,
  original_header text not null,
  summary_column_header text,
  summary_column_index integer,
  source_column_index integer,
  title text not null,
  learning_objective text not null default '',
  success_criteria text not null default '',
  scale_type text not null check (scale_type in ('UMUM', 'BTQ')),
  sort_order integer not null,
  is_active boolean not null default true
);
create index if not exists idx_indicators_domain on indicators(domain_id);
create index if not exists idx_indicators_subdomain on indicators(subdomain_id);

-- -----------------------------------------------------------------------------
-- 4. NILAI DASAR (HASIL MIGRASI EXCEL ALL) & SNAPSHOT KOLOM RINGKASAN
-- -----------------------------------------------------------------------------
create table if not exists baseline_assessments (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  semester_id text not null references semesters(id) on delete cascade,
  indicator_id text not null references indicators(id) on delete cascade,
  raw_value text not null default '',
  normalized_value text not null default '',
  scale_type text not null check (scale_type in ('UMUM', 'BTQ')),
  raw_btq_value text,
  raw_summary_value text,
  warning_flag text,
  updated_at timestamptz not null default now(),
  unique (student_id, semester_id, indicator_id)
);
create index if not exists idx_baseline_stu_sem on baseline_assessments(student_id, semester_id);
create index if not exists idx_baseline_indicator on baseline_assessments(indicator_id);

create table if not exists summary_column_snapshots (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  semester_id text not null references semesters(id) on delete cascade,
  column_index integer not null,
  column_header text not null,
  raw_value text not null default ''
);
create index if not exists idx_snapshots_stu_sem on summary_column_snapshots(student_id, semester_id);

-- -----------------------------------------------------------------------------
-- 5. LAPORAN HARIAN, OBSERVASI INDIKATOR, MINGGUAN & BULANAN
-- -----------------------------------------------------------------------------
create table if not exists daily_reports (
  id text primary key,
  report_date date not null,
  student_id text not null references students(id) on delete cascade,
  class_id text references classes(id) on delete set null,
  teacher_id text references teachers(id) on delete set null,
  semester_id text not null references semesters(id) on delete cascade,
  attendance text not null default 'HADIR' check (attendance in ('HADIR', 'IZIN', 'SAKIT', 'ALPA')),
  condition text not null default '',
  learning_activity text not null default '',
  worship_activity text not null default '',
  social_interaction text not null default '',
  independence text not null default '',
  meal_status text not null default '',
  rest_status text not null default '',
  behavior text not null default '',
  teacher_notes text not null default '',
  status text not null default 'SAVED' check (status in ('DRAFT', 'SAVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_daily_stu_date on daily_reports(student_id, report_date desc);

create table if not exists observations (
  id text primary key,
  daily_report_id text references daily_reports(id) on delete set null,
  student_id text not null references students(id) on delete cascade,
  class_id text references classes(id) on delete set null,
  semester_id text not null references semesters(id) on delete cascade,
  indicator_id text not null references indicators(id) on delete restrict,
  observed_at timestamptz not null default now(),
  activity text not null default '',
  observed_behavior text not null,
  assessment_value text not null,
  scale_type text not null check (scale_type in ('UMUM', 'BTQ')),
  teacher_id text references teachers(id) on delete set null,
  teacher_name text not null default '',
  follow_up text not null default '',
  evidence_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_observations_stu_sem on observations(student_id, semester_id);
create index if not exists idx_observations_indicator on observations(indicator_id);

create table if not exists weekly_reports (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  class_id text references classes(id) on delete set null,
  semester_id text not null references semesters(id) on delete cascade,
  week_start date not null,
  week_end date not null,
  week_label text not null,
  activity_summary text not null default '',
  positive_behavior text not null default '',
  challenges text not null default '',
  teacher_notes text not null default '',
  next_week_recommendation text not null default '',
  principal_review_notes text not null default '',
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SUBMITTED', 'REVIEWED')),
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_weekly_stu_sem on weekly_reports(student_id, semester_id);

create table if not exists monthly_reports (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  class_id text references classes(id) on delete set null,
  semester_id text not null references semesters(id) on delete cascade,
  month integer not null check (month between 1 and 12),
  year integer not null,
  period_label text not null,
  key_achievements text not null default '',
  focus_areas text not null default '',
  teacher_evaluation text not null default '',
  home_stimulation_recommendation text not null default '',
  next_learning_plan text not null default '',
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SUBMITTED', 'REVIEWED')),
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, semester_id, year, month)
);

-- -----------------------------------------------------------------------------
-- 6. RAPORT SEMESTER (WORKFLOW PENGESAHAN & RIWAYAT VERSI)
-- -----------------------------------------------------------------------------
create table if not exists semester_reports (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  class_id text references classes(id) on delete set null,
  semester_id text not null references semesters(id) on delete cascade,
  teacher_id text references teachers(id) on delete set null,
  version integer not null default 1,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'REVIEW_GURU', 'REVIEW_KEPSEK', 'APPROVED', 'PUBLISHED')),
  narrative text not null default '',
  source_narrative_original text not null default '',
  home_recommendation text not null default '',
  principal_approved_by text,
  principal_approved_at timestamptz,
  published_at timestamptz,
  parent_acknowledged_at timestamptz,
  parent_acknowledged_by text,
  domain_notes jsonb not null default '{}'::jsonb,
  domain_recommendations jsonb not null default '{}'::jsonb,
  approval_history jsonb not null default '[]'::jsonb,
  archived_versions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, semester_id)
);
create index if not exists idx_sem_reports_status on semester_reports(semester_id, status);

-- -----------------------------------------------------------------------------
-- 7. PORTOFOLIO, IDP, PORTAL ORANG TUA, NOTIFIKASI & AUDIT LOG
-- -----------------------------------------------------------------------------
create table if not exists portfolios (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  class_id text references classes(id) on delete set null,
  semester_id text not null references semesters(id) on delete cascade,
  activity_date date not null,
  category text not null,
  title text not null,
  description text not null default '',
  file_url text not null,
  file_mime_type text not null default '',
  file_name text not null default '',
  indicator_id text references indicators(id) on delete set null,
  uploaded_by text not null default '',
  uploaded_by_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_portfolios_stu_sem on portfolios(student_id, semester_id);

create table if not exists individual_development_plans (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  semester_id text not null references semesters(id) on delete cascade,
  strengths text not null default '',
  priority_indicator_ids jsonb not null default '[]'::jsonb,
  stimulation_goal text not null default '',
  recommended_activities text not null default '',
  period_start date,
  period_end date,
  responsible_teacher_id text references teachers(id) on delete set null,
  evaluation_result text not null default '',
  status text not null default 'AKTIF' check (status in ('AKTIF', 'TERCAPAI', 'PERLU_LANJUTAN')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_idp_stu_sem on individual_development_plans(student_id, semester_id);

create table if not exists parent_feedback (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  semester_report_id text references semester_reports(id) on delete set null,
  parent_user_id text not null default '',
  parent_name text not null,
  message text not null,
  teacher_reply text,
  replied_by_name text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_parent_feedback_student on parent_feedback(student_id);

create table if not exists notifications (
  id text primary key,
  target_role text check (target_role in ('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA')),
  target_user_id text references profiles(id) on delete cascade,
  student_id text references students(id) on delete cascade,
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id text primary key,
  actor_id text,
  actor_name text,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  summary text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_logs_created on audit_logs(created_at desc);

-- -----------------------------------------------------------------------------
-- 8. TRIGGER updated_at OTOMATIS
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'schools', 'teachers', 'parents', 'classes', 'students', 'profiles',
    'baseline_assessments', 'daily_reports', 'observations', 'weekly_reports',
    'monthly_reports', 'semester_reports', 'individual_development_plans'
  ] loop
    execute format('drop trigger if exists trg_%I_updated_at on %I', t, t);
    execute format('create trigger trg_%I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (RLS)
-- -----------------------------------------------------------------------------
alter table schools enable row level security;
alter table academic_years enable row level security;
alter table semesters enable row level security;
alter table teachers enable row level security;
alter table parents enable row level security;
alter table classes enable row level security;
alter table class_teachers enable row level security;
alter table students enable row level security;
alter table profiles enable row level security;
alter table assessment_scales enable row level security;
alter table domains enable row level security;
alter table subdomains enable row level security;
alter table indicators enable row level security;
alter table baseline_assessments enable row level security;
alter table summary_column_snapshots enable row level security;
alter table daily_reports enable row level security;
alter table observations enable row level security;
alter table weekly_reports enable row level security;
alter table monthly_reports enable row level security;
alter table semester_reports enable row level security;
alter table portfolios enable row level security;
alter table individual_development_plans enable row level security;
alter table parent_feedback enable row level security;
alter table notifications enable row level security;
alter table audit_logs enable row level security;

-- Kebijakan sinkronisasi awal (server Express memakai Publishable Key).
-- PENTING: Sebelum rilis publik, ganti kebijakan di bawah dengan kebijakan ketat
-- berbasis auth.uid() & profiles.role (atau pindahkan sync ke Service Role Key).
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'schools', 'academic_years', 'semesters', 'classes',
    'domains', 'subdomains', 'indicators', 'students',
    'baseline_assessments', 'semester_reports'
  ] loop
    execute format('drop policy if exists "sync_%I_all" on %I', tbl, tbl);
    execute format('create policy "sync_%I_all" on %I for all using (true) with check (true)', tbl, tbl);
  end loop;
end $$;
`;
}
