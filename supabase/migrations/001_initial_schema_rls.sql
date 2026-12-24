-- =============================================================================
-- Haisya Pre School — Child Development & Learning Report System
-- Migrasi 001: Skema Lengkap (25 Tabel), Helper RBAC, RLS Ketat & Storage Privat
-- =============================================================================
-- PENTING:
--   - Semua tabel memiliki RLS AKTIF.
--   - TIDAK ADA kebijakan using (true) untuk data pribadi maupun tabel operasional.
--   - Peran disimpan di tabel public.profiles terhubung ke auth.users(id).
--   - Guru tanpa teacher_id atau tanpa penugasan kelas TIDAK melihat siswa mana pun.
--   - Orang tua HANYA melihat anaknya sendiri & raport semester berstatus PUBLISHED.
--   - Foto siswa & portofolio disimpan di bucket Storage privat (signed URL).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. UTILITAS TRIGGER updated_at
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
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
create table if not exists public.schools (
  id text primary key,
  name text not null,
  tagline text not null default '',
  logo_url text not null default '',
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  principal_name text not null default 'Cynthia Dwi P. Amd.',
  npsn text not null default '',
  institution_identity text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.academic_years (
  id text primary key,
  school_id text not null references public.schools(id) on delete cascade,
  name text not null unique,
  is_active boolean not null default false,
  start_date date,
  end_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.semesters (
  id text primary key,
  academic_year_id text not null references public.academic_years(id) on delete cascade,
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
-- 2. GURU, ORANG TUA, KELAS, PESERTA DIDIK & PROFIL PENGGUNA (SUPABASE AUTH)
-- -----------------------------------------------------------------------------
create table if not exists public.teachers (
  id text primary key,
  employee_code text not null default '',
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

create table if not exists public.parents (
  id text primary key,
  full_name text not null,
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.classes (
  id text primary key,
  academic_year_id text not null references public.academic_years(id) on delete restrict,
  homeroom_teacher_id text references public.teachers(id) on delete set null,
  name text not null,
  phase text not null default 'Fondasi',
  age_group text not null default '',
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.class_teachers (
  class_id text not null references public.classes(id) on delete cascade,
  teacher_id text not null references public.teachers(id) on delete cascade,
  assignment_role text not null default 'PENDAMPING' check (assignment_role in ('WALI_KELAS', 'PENDAMPING')),
  primary key (class_id, teacher_id)
);
create index if not exists idx_class_teachers_teacher on public.class_teachers(teacher_id);

create table if not exists public.students (
  id text primary key,
  student_number text not null unique,
  class_id text references public.classes(id) on delete set null,
  parent_id text references public.parents(id) on delete set null,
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
create index if not exists idx_students_class on public.students(class_id);
create index if not exists idx_students_parent on public.students(parent_id);

create table if not exists public.profiles (
  id text primary key,
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  username text unique,
  email text not null unique,
  full_name text not null,
  role text not null check (role in ('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA')),
  teacher_id text references public.teachers(id) on delete set null,
  parent_id text references public.parents(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_profiles_auth_user on public.profiles(auth_user_id);

-- -----------------------------------------------------------------------------
-- 3. MASTER KURIKULUM, 7 DOMAIN ASLI (A-H), 92 INDIKATOR & 2 SKALA TERPISAH
-- -----------------------------------------------------------------------------
create table if not exists public.assessment_scales (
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

create table if not exists public.domains (
  id text primary key,
  code text not null unique,
  name text not null,
  scale_type text not null check (scale_type in ('UMUM', 'BTQ')),
  sort_order integer not null,
  description text not null default '',
  is_active boolean not null default true
);

create table if not exists public.subdomains (
  id text primary key,
  domain_id text not null references public.domains(id) on delete cascade,
  code text not null unique,
  name text not null,
  sort_order integer not null,
  is_active boolean not null default true
);
create index if not exists idx_subdomains_domain on public.subdomains(domain_id);

create table if not exists public.indicators (
  id text primary key,
  domain_id text not null references public.domains(id) on delete restrict,
  subdomain_id text not null references public.subdomains(id) on delete restrict,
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
create index if not exists idx_indicators_domain on public.indicators(domain_id);
create index if not exists idx_indicators_subdomain on public.indicators(subdomain_id);

-- -----------------------------------------------------------------------------
-- 4. NILAI DASAR (HASIL IMPOR EXCEL ALL) & SNAPSHOT KOLOM RINGKASAN
-- -----------------------------------------------------------------------------
create table if not exists public.baseline_assessments (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  semester_id text not null references public.semesters(id) on delete cascade,
  indicator_id text not null references public.indicators(id) on delete cascade,
  raw_value text not null default '',
  normalized_value text not null default '',
  scale_type text not null check (scale_type in ('UMUM', 'BTQ')),
  raw_btq_value text,
  raw_summary_value text,
  warning_flag text,
  updated_at timestamptz not null default now(),
  unique (student_id, semester_id, indicator_id)
);
create index if not exists idx_baseline_stu_sem on public.baseline_assessments(student_id, semester_id);
create index if not exists idx_baseline_indicator on public.baseline_assessments(indicator_id);

create table if not exists public.summary_column_snapshots (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  semester_id text not null references public.semesters(id) on delete cascade,
  column_index integer not null,
  column_header text not null,
  raw_value text not null default ''
);
create index if not exists idx_snapshots_stu_sem on public.summary_column_snapshots(student_id, semester_id);

-- -----------------------------------------------------------------------------
-- 5. LAPORAN HARIAN, OBSERVASI INDIKATOR, MINGGUAN & BULANAN
-- -----------------------------------------------------------------------------
create table if not exists public.daily_reports (
  id text primary key,
  report_date date not null,
  student_id text not null references public.students(id) on delete cascade,
  class_id text references public.classes(id) on delete set null,
  teacher_id text references public.teachers(id) on delete set null,
  semester_id text not null references public.semesters(id) on delete cascade,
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
create index if not exists idx_daily_stu_date on public.daily_reports(student_id, report_date desc);

create table if not exists public.observations (
  id text primary key,
  daily_report_id text references public.daily_reports(id) on delete set null,
  student_id text not null references public.students(id) on delete cascade,
  class_id text references public.classes(id) on delete set null,
  semester_id text not null references public.semesters(id) on delete cascade,
  indicator_id text not null references public.indicators(id) on delete restrict,
  observed_at timestamptz not null default now(),
  activity text not null default '',
  observed_behavior text not null,
  assessment_value text not null,
  scale_type text not null check (scale_type in ('UMUM', 'BTQ')),
  teacher_id text references public.teachers(id) on delete set null,
  teacher_name text not null default '',
  follow_up text not null default '',
  evidence_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_observations_stu_sem on public.observations(student_id, semester_id);
create index if not exists idx_observations_indicator on public.observations(indicator_id);

create table if not exists public.weekly_reports (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  class_id text references public.classes(id) on delete set null,
  semester_id text not null references public.semesters(id) on delete cascade,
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
create index if not exists idx_weekly_stu_sem on public.weekly_reports(student_id, semester_id);

create table if not exists public.monthly_reports (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  class_id text references public.classes(id) on delete set null,
  semester_id text not null references public.semesters(id) on delete cascade,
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
create table if not exists public.semester_reports (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  class_id text references public.classes(id) on delete set null,
  semester_id text not null references public.semesters(id) on delete cascade,
  teacher_id text references public.teachers(id) on delete set null,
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
create index if not exists idx_sem_reports_status on public.semester_reports(semester_id, status);

-- -----------------------------------------------------------------------------
-- 7. PORTOFOLIO, IDP, PORTAL ORANG TUA, NOTIFIKASI & AUDIT LOG
-- -----------------------------------------------------------------------------
create table if not exists public.portfolios (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  class_id text references public.classes(id) on delete set null,
  semester_id text not null references public.semesters(id) on delete cascade,
  activity_date date not null,
  category text not null,
  title text not null,
  description text not null default '',
  file_url text not null,
  file_mime_type text not null default '',
  file_name text not null default '',
  indicator_id text references public.indicators(id) on delete set null,
  uploaded_by text not null default '',
  uploaded_by_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_portfolios_stu_sem on public.portfolios(student_id, semester_id);

create table if not exists public.individual_development_plans (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  semester_id text not null references public.semesters(id) on delete cascade,
  strengths text not null default '',
  priority_indicator_ids jsonb not null default '[]'::jsonb,
  stimulation_goal text not null default '',
  recommended_activities text not null default '',
  period_start date,
  period_end date,
  responsible_teacher_id text references public.teachers(id) on delete set null,
  evaluation_result text not null default '',
  status text not null default 'AKTIF' check (status in ('AKTIF', 'TERCAPAI', 'PERLU_LANJUTAN')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_idp_stu_sem on public.individual_development_plans(student_id, semester_id);

create table if not exists public.parent_feedback (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  semester_report_id text references public.semester_reports(id) on delete set null,
  parent_user_id text not null default '',
  parent_name text not null,
  message text not null,
  teacher_reply text,
  replied_by_name text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_parent_feedback_student on public.parent_feedback(student_id);

create table if not exists public.notifications (
  id text primary key,
  target_role text check (target_role in ('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA')),
  target_user_id text references public.profiles(id) on delete cascade,
  student_id text references public.students(id) on delete cascade,
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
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
create index if not exists idx_audit_logs_created on public.audit_logs(created_at desc);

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
    execute format('drop trigger if exists trg_%I_updated_at on public.%I', t, t);
    execute format('create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 9. HELPER FUNCTIONS RBAC (SECURITY DEFINER, FAIL-CLOSED)
-- -----------------------------------------------------------------------------
create or replace function public.current_profile_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.id
  from public.profiles p
  where p.auth_user_id = auth.uid()
    and p.is_active = true
  limit 1;
$$;

create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role
  from public.profiles p
  where p.auth_user_id = auth.uid()
    and p.is_active = true
  limit 1;
$$;

create or replace function public.current_teacher_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.teacher_id
  from public.profiles p
  where p.auth_user_id = auth.uid()
    and p.is_active = true
  limit 1;
$$;

create or replace function public.current_parent_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.parent_id
  from public.profiles p
  where p.auth_user_id = auth.uid()
    and p.is_active = true
  limit 1;
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_profile_role() = 'SUPER_ADMIN', false);
$$;

create or replace function public.is_admin_or_principal()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_profile_role() in ('SUPER_ADMIN', 'KEPALA_SEKOLAH'), false);
$$;

create or replace function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_profile_role() in ('GURU_KELAS', 'GURU_PENDAMPING'), false);
$$;

create or replace function public.is_homeroom_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_profile_role() = 'GURU_KELAS', false);
$$;

-- Fail-closed: guru tanpa teacher_id atau tanpa kelas tidak memiliki akses ke kelas mana pun
create or replace function public.can_access_class(p_class_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_class_id is null or p_class_id = '' then false
    when public.is_admin_or_principal() then true
    when public.is_teacher() then (
      public.current_teacher_id() is not null
      and exists (
        select 1
        from public.classes c
        where c.id = p_class_id
          and (
            c.homeroom_teacher_id = public.current_teacher_id()
            or exists (
              select 1
              from public.class_teachers ct
              where ct.class_id = c.id
                and ct.teacher_id = public.current_teacher_id()
            )
          )
      )
    )
    else false
  end;
$$;

create or replace function public.can_access_student(p_student_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_student_id is null or p_student_id = '' then false
    when public.is_admin_or_principal() then true
    when public.is_teacher() then exists (
      select 1
      from public.students s
      where s.id = p_student_id
        and public.can_access_class(s.class_id)
    )
    when public.current_profile_role() = 'ORANG_TUA' then (
      public.current_parent_id() is not null
      and exists (
        select 1
        from public.students s
        where s.id = p_student_id
          and s.parent_id = public.current_parent_id()
      )
    )
    else false
  end;
$$;

create or replace function public.can_parent_view_class(p_class_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (
    public.current_profile_role() = 'ORANG_TUA'
    and public.current_parent_id() is not null
    and exists (
      select 1
      from public.students s
      where s.class_id = p_class_id
        and s.parent_id = public.current_parent_id()
    )
  );
$$;

-- -----------------------------------------------------------------------------
-- 10. AKTIFKAN RLS PADA SELURUH 25 TABEL & HAPUS POLICY LAMA YANG TERBUKA
-- -----------------------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'schools', 'academic_years', 'semesters', 'teachers', 'parents',
    'classes', 'class_teachers', 'students', 'profiles',
    'assessment_scales', 'domains', 'subdomains', 'indicators',
    'baseline_assessments', 'summary_column_snapshots',
    'daily_reports', 'observations', 'weekly_reports', 'monthly_reports',
    'semester_reports', 'portfolios', 'individual_development_plans',
    'parent_feedback', 'notifications', 'audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('drop policy if exists "sync_%I_all" on public.%I', tbl, tbl);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 11. POLICIES PER PERAN (TANPA using (true) UNTUK DATA PRIBADI)
-- -----------------------------------------------------------------------------

-- SCHOOLS
drop policy if exists schools_select_auth on public.schools;
drop policy if exists schools_write_super_admin on public.schools;
create policy schools_select_auth on public.schools
  for select to authenticated
  using (public.current_profile_role() is not null);
create policy schools_write_super_admin on public.schools
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ACADEMIC YEARS & SEMESTERS
drop policy if exists academic_years_select_auth on public.academic_years;
drop policy if exists academic_years_write_super_admin on public.academic_years;
create policy academic_years_select_auth on public.academic_years
  for select to authenticated
  using (public.current_profile_role() is not null);
create policy academic_years_write_super_admin on public.academic_years
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists semesters_select_auth on public.semesters;
drop policy if exists semesters_write_super_admin on public.semesters;
create policy semesters_select_auth on public.semesters
  for select to authenticated
  using (public.current_profile_role() is not null);
create policy semesters_write_super_admin on public.semesters
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- MASTER KURIKULUM (Hanya pengguna terautentikasi yang aktif)
drop policy if exists assessment_scales_select_auth on public.assessment_scales;
drop policy if exists assessment_scales_write_admin on public.assessment_scales;
create policy assessment_scales_select_auth on public.assessment_scales
  for select to authenticated
  using (public.current_profile_role() is not null);
create policy assessment_scales_write_admin on public.assessment_scales
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists domains_select_auth on public.domains;
drop policy if exists domains_write_admin on public.domains;
create policy domains_select_auth on public.domains
  for select to authenticated
  using (public.current_profile_role() is not null);
create policy domains_write_admin on public.domains
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists subdomains_select_auth on public.subdomains;
drop policy if exists subdomains_write_admin on public.subdomains;
create policy subdomains_select_auth on public.subdomains
  for select to authenticated
  using (public.current_profile_role() is not null);
create policy subdomains_write_admin on public.subdomains
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists indicators_select_auth on public.indicators;
drop policy if exists indicators_write_admin on public.indicators;
create policy indicators_select_auth on public.indicators
  for select to authenticated
  using (public.current_profile_role() is not null);
create policy indicators_write_admin on public.indicators
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- PROFILES (Pengguna hanya profil sendiri; Admin & Kepsek baca semua; Super Admin kelola semua)
drop policy if exists profiles_select_scope on public.profiles;
drop policy if exists profiles_insert_super_admin on public.profiles;
drop policy if exists profiles_update_super_admin on public.profiles;
drop policy if exists profiles_delete_super_admin on public.profiles;
create policy profiles_select_scope on public.profiles
  for select to authenticated
  using (auth_user_id = auth.uid() or public.is_admin_or_principal());
create policy profiles_insert_super_admin on public.profiles
  for insert to authenticated
  with check (public.is_super_admin());
create policy profiles_update_super_admin on public.profiles
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());
create policy profiles_delete_super_admin on public.profiles
  for delete to authenticated
  using (public.is_super_admin());

-- TEACHERS
drop policy if exists teachers_select_scope on public.teachers;
drop policy if exists teachers_write_admin on public.teachers;
create policy teachers_select_scope on public.teachers
  for select to authenticated
  using (
    public.is_admin_or_principal()
    or (public.is_teacher() and id = public.current_teacher_id())
  );
create policy teachers_write_admin on public.teachers
  for all to authenticated
  using (public.is_admin_or_principal())
  with check (public.is_admin_or_principal());

-- PARENTS
drop policy if exists parents_select_scope on public.parents;
drop policy if exists parents_write_admin on public.parents;
create policy parents_select_scope on public.parents
  for select to authenticated
  using (
    public.is_admin_or_principal()
    or (public.current_profile_role() = 'ORANG_TUA' and id = public.current_parent_id())
  );
create policy parents_write_admin on public.parents
  for all to authenticated
  using (public.is_admin_or_principal())
  with check (public.is_admin_or_principal());

-- CLASSES & CLASS_TEACHERS
drop policy if exists classes_select_scope on public.classes;
drop policy if exists classes_write_admin on public.classes;
create policy classes_select_scope on public.classes
  for select to authenticated
  using (
    public.can_access_class(id)
    or public.can_parent_view_class(id)
  );
create policy classes_write_admin on public.classes
  for all to authenticated
  using (public.is_admin_or_principal())
  with check (public.is_admin_or_principal());

drop policy if exists class_teachers_select_scope on public.class_teachers;
drop policy if exists class_teachers_write_admin on public.class_teachers;
create policy class_teachers_select_scope on public.class_teachers
  for select to authenticated
  using (
    public.is_admin_or_principal()
    or (public.is_teacher() and teacher_id = public.current_teacher_id())
  );
create policy class_teachers_write_admin on public.class_teachers
  for all to authenticated
  using (public.is_admin_or_principal())
  with check (public.is_admin_or_principal());

-- STUDENTS (Hapus khusus SUPER_ADMIN; orang tua hanya anaknya; guru hanya kelasnya)
drop policy if exists students_select_scope on public.students;
drop policy if exists students_insert_scope on public.students;
drop policy if exists students_update_scope on public.students;
drop policy if exists students_delete_super_admin on public.students;
create policy students_select_scope on public.students
  for select to authenticated
  using (public.can_access_student(id));
create policy students_insert_scope on public.students
  for insert to authenticated
  with check (
    public.is_admin_or_principal()
    or (public.is_homeroom_teacher() and public.can_access_class(class_id))
  );
create policy students_update_scope on public.students
  for update to authenticated
  using (
    public.is_admin_or_principal()
    or (public.is_homeroom_teacher() and public.can_access_class(class_id))
  )
  with check (
    public.is_admin_or_principal()
    or (public.is_homeroom_teacher() and public.can_access_class(class_id))
  );
create policy students_delete_super_admin on public.students
  for delete to authenticated
  using (public.is_super_admin());

-- BASELINE ASSESSMENTS
drop policy if exists baseline_select_scope on public.baseline_assessments;
drop policy if exists baseline_write_staff on public.baseline_assessments;
create policy baseline_select_scope on public.baseline_assessments
  for select to authenticated
  using (public.can_access_student(student_id));
create policy baseline_write_staff on public.baseline_assessments
  for all to authenticated
  using (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
  )
  with check (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
  );

-- SUMMARY COLUMN SNAPSHOTS
drop policy if exists snapshots_select_scope on public.summary_column_snapshots;
drop policy if exists snapshots_write_staff on public.summary_column_snapshots;
create policy snapshots_select_scope on public.summary_column_snapshots
  for select to authenticated
  using (public.can_access_student(student_id));
create policy snapshots_write_staff on public.summary_column_snapshots
  for all to authenticated
  using (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
  )
  with check (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
  );

-- DAILY REPORTS
drop policy if exists daily_select_scope on public.daily_reports;
drop policy if exists daily_write_staff on public.daily_reports;
create policy daily_select_scope on public.daily_reports
  for select to authenticated
  using (public.can_access_student(student_id));
create policy daily_write_staff on public.daily_reports
  for all to authenticated
  using (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
  )
  with check (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
  );

-- OBSERVATIONS
drop policy if exists obs_select_scope on public.observations;
drop policy if exists obs_write_staff on public.observations;
create policy obs_select_scope on public.observations
  for select to authenticated
  using (public.can_access_student(student_id));
create policy obs_write_staff on public.observations
  for all to authenticated
  using (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
  )
  with check (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
  );

-- WEEKLY REPORTS
drop policy if exists weekly_select_scope on public.weekly_reports;
drop policy if exists weekly_write_staff on public.weekly_reports;
create policy weekly_select_scope on public.weekly_reports
  for select to authenticated
  using (public.can_access_student(student_id));
create policy weekly_write_staff on public.weekly_reports
  for all to authenticated
  using (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
  )
  with check (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
  );

-- MONTHLY REPORTS
drop policy if exists monthly_select_scope on public.monthly_reports;
drop policy if exists monthly_write_staff on public.monthly_reports;
create policy monthly_select_scope on public.monthly_reports
  for select to authenticated
  using (public.can_access_student(student_id));
create policy monthly_write_staff on public.monthly_reports
  for all to authenticated
  using (
    (public.is_admin_or_principal() or public.is_homeroom_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
  )
  with check (
    (public.is_admin_or_principal() or public.is_homeroom_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
  );

-- SEMESTER REPORTS (Orang tua HANYA status PUBLISHED)
drop policy if exists sem_reports_select_scope on public.semester_reports;
drop policy if exists sem_reports_insert_staff on public.semester_reports;
drop policy if exists sem_reports_update_staff on public.semester_reports;
drop policy if exists sem_reports_delete_super_admin on public.semester_reports;
create policy sem_reports_select_scope on public.semester_reports
  for select to authenticated
  using (
    case
      when public.current_profile_role() = 'ORANG_TUA' then
        public.can_access_student(student_id) and status = 'PUBLISHED'
      else
        public.can_access_student(student_id)
    end
  );
create policy sem_reports_insert_staff on public.semester_reports
  for insert to authenticated
  with check (
    (public.is_admin_or_principal() or public.is_homeroom_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
    and (public.is_admin_or_principal() or status not in ('APPROVED', 'PUBLISHED'))
  );
create policy sem_reports_update_staff on public.semester_reports
  for update to authenticated
  using (
    (public.is_admin_or_principal() or public.is_homeroom_teacher())
    and public.can_access_student(student_id)
  )
  with check (
    (public.is_admin_or_principal() or public.is_homeroom_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
    and (public.is_admin_or_principal() or status not in ('APPROVED', 'PUBLISHED'))
  );
create policy sem_reports_delete_super_admin on public.semester_reports
  for delete to authenticated
  using (public.is_super_admin());

-- PORTFOLIOS
drop policy if exists portfolios_select_scope on public.portfolios;
drop policy if exists portfolios_write_staff on public.portfolios;
create policy portfolios_select_scope on public.portfolios
  for select to authenticated
  using (public.can_access_student(student_id));
create policy portfolios_write_staff on public.portfolios
  for all to authenticated
  using (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
  )
  with check (
    (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(student_id)
    and public.can_access_class(class_id)
  );

-- INDIVIDUAL DEVELOPMENT PLANS
drop policy if exists idp_select_scope on public.individual_development_plans;
drop policy if exists idp_write_staff on public.individual_development_plans;
create policy idp_select_scope on public.individual_development_plans
  for select to authenticated
  using (public.can_access_student(student_id));
create policy idp_write_staff on public.individual_development_plans
  for all to authenticated
  using (
    (public.is_admin_or_principal() or public.is_homeroom_teacher())
    and public.can_access_student(student_id)
  )
  with check (
    (public.is_admin_or_principal() or public.is_homeroom_teacher())
    and public.can_access_student(student_id)
  );

-- PARENT FEEDBACK
drop policy if exists feedback_select_scope on public.parent_feedback;
drop policy if exists feedback_insert_scope on public.parent_feedback;
drop policy if exists feedback_update_staff on public.parent_feedback;
drop policy if exists feedback_delete_super_admin on public.parent_feedback;
create policy feedback_select_scope on public.parent_feedback
  for select to authenticated
  using (public.can_access_student(student_id));
create policy feedback_insert_scope on public.parent_feedback
  for insert to authenticated
  with check (public.can_access_student(student_id));
create policy feedback_update_staff on public.parent_feedback
  for update to authenticated
  using (
    (public.is_admin_or_principal() or public.is_homeroom_teacher())
    and public.can_access_student(student_id)
  )
  with check (
    (public.is_admin_or_principal() or public.is_homeroom_teacher())
    and public.can_access_student(student_id)
  );
create policy feedback_delete_super_admin on public.parent_feedback
  for delete to authenticated
  using (public.is_super_admin());

-- NOTIFICATIONS (Orang tua HANYA notifikasi anaknya atau pengumuman tanpa student_id)
drop policy if exists notifications_select_scope on public.notifications;
drop policy if exists notifications_insert_staff on public.notifications;
drop policy if exists notifications_update_scope on public.notifications;
drop policy if exists notifications_delete_super_admin on public.notifications;
create policy notifications_select_scope on public.notifications
  for select to authenticated
  using (
    public.is_admin_or_principal()
    or (target_user_id is not null and target_user_id = public.current_profile_id())
    or (
      public.current_profile_role() = 'ORANG_TUA'
      and (
        (student_id is not null and public.can_access_student(student_id))
        or (student_id is null and (target_role is null or target_role = 'ORANG_TUA'))
      )
    )
    or (
      public.is_teacher()
      and (
        (student_id is not null and public.can_access_student(student_id))
        or (student_id is null and (target_role is null or target_role = public.current_profile_role()))
      )
    )
  );
create policy notifications_insert_staff on public.notifications
  for insert to authenticated
  with check (public.is_admin_or_principal() or public.is_homeroom_teacher());
create policy notifications_update_scope on public.notifications
  for update to authenticated
  using (
    public.is_admin_or_principal()
    or target_user_id = public.current_profile_id()
  )
  with check (
    public.is_admin_or_principal()
    or target_user_id = public.current_profile_id()
  );
create policy notifications_delete_super_admin on public.notifications
  for delete to authenticated
  using (public.is_super_admin());

-- AUDIT LOGS (Hanya SUPER_ADMIN & KEPALA_SEKOLAH yang dapat membaca)
drop policy if exists audit_logs_select_admin on public.audit_logs;
drop policy if exists audit_logs_insert_admin on public.audit_logs;
create policy audit_logs_select_admin on public.audit_logs
  for select to authenticated
  using (public.is_admin_or_principal());
create policy audit_logs_insert_admin on public.audit_logs
  for insert to authenticated
  with check (public.current_profile_role() is not null);

-- -----------------------------------------------------------------------------
-- 12. SUPABASE STORAGE BUCKETS & POLICIES (FOTO PRIVAT + SIGNED URL)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('school-assets', 'school-assets', true, 4194304, array['image/png', 'image/jpeg', 'image/webp']),
  ('student-photos', 'student-photos', false, 4194304, array['image/png', 'image/jpeg', 'image/webp']),
  ('portfolios', 'portfolios', false, 4194304, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "school_assets_public_read" on storage.objects;
drop policy if exists "school_assets_admin_write" on storage.objects;
create policy "school_assets_public_read" on storage.objects
  for select
  using (bucket_id = 'school-assets');
create policy "school_assets_admin_write" on storage.objects
  for all to authenticated
  using (bucket_id = 'school-assets' and public.is_super_admin())
  with check (bucket_id = 'school-assets' and public.is_super_admin());

-- Path konvensi: student-photos/<student_id>/<nama-file>
drop policy if exists "student_photos_select_scope" on storage.objects;
drop policy if exists "student_photos_write_staff" on storage.objects;
drop policy if exists "student_photos_delete_super_admin" on storage.objects;
create policy "student_photos_select_scope" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'student-photos'
    and public.can_access_student(split_part(name, '/', 1))
  );
create policy "student_photos_write_staff" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'student-photos'
    and (public.is_admin_or_principal() or public.is_homeroom_teacher())
    and public.can_access_student(split_part(name, '/', 1))
  );
create policy "student_photos_delete_super_admin" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'student-photos'
    and public.is_super_admin()
  );

-- Path konvensi: portfolios/<student_id>/<nama-file>
drop policy if exists "portfolios_select_scope" on storage.objects;
drop policy if exists "portfolios_write_staff" on storage.objects;
drop policy if exists "portfolios_delete_super_admin" on storage.objects;
create policy "portfolios_select_scope" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'portfolios'
    and public.can_access_student(split_part(name, '/', 1))
  );
create policy "portfolios_write_staff" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'portfolios'
    and (public.is_admin_or_principal() or public.is_teacher())
    and public.can_access_student(split_part(name, '/', 1))
  );
create policy "portfolios_delete_super_admin" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'portfolios'
    and public.is_super_admin()
  );

-- -----------------------------------------------------------------------------
-- 13. HAK AKSES (GRANT) UNTUK service_role & authenticated (RLS TETAP AKTIF!)
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all routines in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
