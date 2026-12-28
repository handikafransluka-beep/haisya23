-- =============================================================================
-- 006_navigation_campus_rpph_admin_spmb.sql
-- Pembaruan Peran ADMIN_SPMB, Penanda Kampus (Kelas & Murid), serta Tema & RPPH
-- Haisya Pre School (Aman dijalankan ulang / idempotent)
-- =============================================================================
-- KEAMANAN UTAMA:
--   - Peran baru ADMIN_SPMB ditambahkan ke constraint profiles.role & notifications.target_role.
--   - ADMIN_SPMB hanya berhak membaca/mengubah data pendaftaran SPMB & dokumen privat
--     di bucket "spmb-documents" serta mengonversi pendaftar ke tabel students/semester_reports.
--   - ADMIN_SPMB TIDAK berhak membaca raport, observasi harian, hafalan, mutaba'ah,
--     izin/sakit, atau pesan orang tua.
--   - Kolom `campus` ditambahkan pada `classes` dan `students` ('PUSAT' | 'CABANG_DUTA_BINTARO').
--   - Tabel `public.lesson_plans` untuk perencanaan Tema & RPPH dengan RLS aktif.
-- =============================================================================

-- 1. TAMBAH PERAN BARU ADMIN_SPMB PADA PROFILES & NOTIFICATIONS
do $$
declare
  c_name text;
begin
  -- Drop existing role check constraint on public.profiles
  for c_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'profiles'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%GURU_PENDAMPING%'
  loop
    execute format('alter table public.profiles drop constraint if exists %I', c_name);
  end loop;

  alter table public.profiles
    add constraint profiles_role_check
    check (role in ('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'ADMIN_SPMB', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA'));

  -- Drop existing target_role check constraint on public.notifications
  for c_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'notifications'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%GURU_PENDAMPING%'
  loop
    execute format('alter table public.notifications drop constraint if exists %I', c_name);
  end loop;

  alter table public.notifications
    add constraint notifications_target_role_check
    check (target_role is null or target_role in ('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'ADMIN_SPMB', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA'));
end $$;

-- Helper RLS untuk peran ADMIN_SPMB
create or replace function public.is_admin_spmb()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_profile_role() = 'ADMIN_SPMB', false);
$$;

create or replace function public.can_manage_spmb()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    public.current_profile_role() in ('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'ADMIN_SPMB'),
    false
  );
$$;

grant execute on function public.is_admin_spmb() to authenticated;
grant execute on function public.can_manage_spmb() to authenticated;

-- 2. PERBARUI RLS SPMB & BUCKET DOKUMEN PRIVAT AGAR ADMIN_SPMB MEMILIKI AKSES RESMI
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'spmb_registrations') then
    drop policy if exists spmb_select_admin on public.spmb_registrations;
    drop policy if exists spmb_update_admin on public.spmb_registrations;

    create policy spmb_select_admin on public.spmb_registrations
      for select to authenticated
      using (public.can_manage_spmb());

    create policy spmb_update_admin on public.spmb_registrations
      for update to authenticated
      using (public.can_manage_spmb())
      with check (public.can_manage_spmb());
  end if;
end $$;

drop policy if exists "spmb_docs_select_admin" on storage.objects;
create policy "spmb_docs_select_admin" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'spmb-documents'
    and public.can_manage_spmb()
  );

-- Izinkan ADMIN_SPMB membaca daftar kelas untuk keperluan penempatan pendaftar baru
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'classes') then
    drop policy if exists classes_select_admin_spmb on public.classes;
    create policy classes_select_admin_spmb on public.classes
      for select to authenticated
      using (public.is_admin_spmb());
  end if;

  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'notifications') then
    drop policy if exists notifications_select_admin_spmb on public.notifications;
    create policy notifications_select_admin_spmb on public.notifications
      for select to authenticated
      using (
        public.is_admin_spmb()
        and (target_role = 'ADMIN_SPMB' or target_user_id = public.current_profile_id())
      );
  end if;
end $$;

-- 3. PENANDA KAMPUS PADA KELAS & PESERTA DIDIK
alter table public.classes
  add column if not exists campus text not null default 'PUSAT';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'classes_campus_check'
      and conrelid = 'public.classes'::regclass
  ) then
    alter table public.classes
      add constraint classes_campus_check
      check (campus in ('PUSAT', 'CABANG_DUTA_BINTARO'));
  end if;
end $$;

create index if not exists idx_classes_campus on public.classes(campus);

alter table public.students
  add column if not exists campus text not null default 'PUSAT';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'students_campus_check'
      and conrelid = 'public.students'::regclass
  ) then
    alter table public.students
      add constraint students_campus_check
      check (campus in ('PUSAT', 'CABANG_DUTA_BINTARO'));
  end if;
end $$;

create index if not exists idx_students_campus on public.students(campus);

-- Sinkronisasi awal kampus murid mengikuti kelasnya bila masih default
update public.students s
set campus = c.campus
from public.classes c
where s.class_id = c.id
  and s.campus <> c.campus;

-- 4. TABEL PERENCANAAN TEMA & RPPH
create table if not exists public.lesson_plans (
  id text primary key,
  semester_id text not null references public.semesters(id) on delete cascade,
  class_id text references public.classes(id) on delete set null,
  campus text not null default 'SEMUA'
    check (campus in ('SEMUA', 'PUSAT', 'CABANG_DUTA_BINTARO')),
  plan_type text not null default 'TEMA'
    check (plan_type in ('TEMA', 'RPPH')),
  title text not null,
  theme text not null,
  sub_theme text not null default '',
  week_number integer check (week_number is null or (week_number >= 1 and week_number <= 52)),
  plan_date date,
  age_group text not null default '',
  adab_focus text not null default '',
  hafalan_focus text not null default '',
  objectives text not null default '',
  materials text not null default '',
  opening_activity text not null default '',
  core_activity text not null default '',
  closing_activity text not null default '',
  assessment_plan text not null default '',
  status text not null default 'DRAFT'
    check (status in ('DRAFT', 'SIAP', 'SELESAI')),
  created_by text references public.profiles(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lesson_plans_sem_type on public.lesson_plans(semester_id, plan_type, created_at desc);
create index if not exists idx_lesson_plans_class on public.lesson_plans(class_id);
create index if not exists idx_lesson_plans_campus on public.lesson_plans(campus);
create index if not exists idx_lesson_plans_date on public.lesson_plans(plan_date desc);

drop trigger if exists trg_lesson_plans_updated on public.lesson_plans;
create trigger trg_lesson_plans_updated
  before update on public.lesson_plans
  for each row execute function public.set_updated_at();

alter table public.lesson_plans enable row level security;

drop policy if exists lesson_plans_select_staff on public.lesson_plans;
drop policy if exists lesson_plans_insert_staff on public.lesson_plans;
drop policy if exists lesson_plans_update_staff on public.lesson_plans;
drop policy if exists lesson_plans_delete_staff on public.lesson_plans;

create policy lesson_plans_select_staff on public.lesson_plans
  for select to authenticated
  using (
    public.is_admin_or_principal()
    or (
      public.is_teacher_role()
      and (class_id is null or public.can_access_class(class_id))
    )
  );

create policy lesson_plans_insert_staff on public.lesson_plans
  for insert to authenticated
  with check (
    public.is_admin_or_principal()
    or (
      public.is_teacher_role()
      and (class_id is null or public.can_access_class(class_id))
    )
  );

create policy lesson_plans_update_staff on public.lesson_plans
  for update to authenticated
  using (
    public.is_admin_or_principal()
    or (
      public.is_teacher_role()
      and (class_id is null or public.can_access_class(class_id))
    )
  )
  with check (
    public.is_admin_or_principal()
    or (
      public.is_teacher_role()
      and (class_id is null or public.can_access_class(class_id))
    )
  );

create policy lesson_plans_delete_staff on public.lesson_plans
  for delete to authenticated
  using (
    public.is_admin_or_principal()
    or (
      public.current_profile_role() = 'GURU_KELAS'
      and (class_id is null or public.can_access_class(class_id))
    )
  );

revoke all privileges on public.lesson_plans from anon;
revoke all privileges on public.lesson_plans from public;
grant all privileges on public.lesson_plans to service_role;
grant select, insert, update, delete on public.lesson_plans to authenticated;
