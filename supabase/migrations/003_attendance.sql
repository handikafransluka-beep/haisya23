-- =============================================================================
-- 003_attendance.sql
-- Sistem Absensi Harian Peserta Didik, Rekap Absensi, dan Konfirmasi Kehadiran
-- Haisya Pre School (Aman dijalankan ulang / idempotent)
-- =============================================================================

-- 1. SESI ABSENSI HARIAN PER KELAS (Status Kunci & Konfirmasi Guru)
create table if not exists public.daily_attendance_sessions (
  id text primary key,
  class_id text not null references public.classes(id) on delete cascade,
  semester_id text not null references public.semesters(id) on delete cascade,
  attendance_date date not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'CONFIRMED')),
  confirmed_by text,
  confirmed_by_name text not null default '',
  confirmed_at timestamptz,
  total_students integer not null default 0,
  present_count integer not null default 0,
  izin_count integer not null default 0,
  sakit_count integer not null default 0,
  alpa_count integer not null default 0,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, attendance_date)
);

create index if not exists idx_att_sessions_date on public.daily_attendance_sessions(attendance_date desc);
create index if not exists idx_att_sessions_sem_class on public.daily_attendance_sessions(semester_id, class_id, attendance_date desc);

drop trigger if exists trg_daily_attendance_sessions_updated on public.daily_attendance_sessions;
create trigger trg_daily_attendance_sessions_updated
  before update on public.daily_attendance_sessions
  for each row execute function public.set_updated_at();

-- 2. DATA ABSENSI HARIAN PER PESERTA DIDIK (1 baris per siswa per tanggal)
create table if not exists public.daily_attendance (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  class_id text not null references public.classes(id) on delete cascade,
  semester_id text not null references public.semesters(id) on delete cascade,
  attendance_date date not null,
  status text not null default 'HADIR' check (status in ('HADIR', 'IZIN', 'SAKIT', 'ALPA')),
  check_in_time text not null default '',
  note text not null default '',
  source text not null default 'TEACHER' check (source in ('TEACHER', 'PARENT_PREINFO')),
  confirmed_by text,
  confirmed_by_name text not null default '',
  confirmed_at timestamptz,
  parent_confirmed_by text,
  parent_confirmed_by_name text not null default '',
  parent_confirmed_at timestamptz,
  parent_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, attendance_date)
);

create index if not exists idx_daily_att_date on public.daily_attendance(attendance_date desc);
create index if not exists idx_daily_att_stu_sem on public.daily_attendance(student_id, semester_id, attendance_date desc);
create index if not exists idx_daily_att_class_date on public.daily_attendance(class_id, attendance_date desc);

drop trigger if exists trg_daily_attendance_updated on public.daily_attendance;
create trigger trg_daily_attendance_updated
  before update on public.daily_attendance
  for each row execute function public.set_updated_at();

-- 3. ROW LEVEL SECURITY (RLS)
alter table public.daily_attendance_sessions enable row level security;
alter table public.daily_attendance enable row level security;

-- daily_attendance_sessions policies
drop policy if exists att_sessions_select_scope on public.daily_attendance_sessions;
drop policy if exists att_sessions_write_staff on public.daily_attendance_sessions;
drop policy if exists att_sessions_delete_admin on public.daily_attendance_sessions;

create policy att_sessions_select_scope on public.daily_attendance_sessions
  for select to authenticated
  using (
    public.is_admin_or_principal()
    or (public.is_teacher() and public.can_access_class(class_id))
    or (public.current_profile_role() = 'ORANG_TUA' and public.can_parent_view_class(class_id))
  );

create policy att_sessions_write_staff on public.daily_attendance_sessions
  for all to authenticated
  using (
    public.is_admin_or_principal()
    or (public.is_teacher() and public.can_access_class(class_id))
  )
  with check (
    public.is_admin_or_principal()
    or (public.is_teacher() and public.can_access_class(class_id))
  );

create policy att_sessions_delete_admin on public.daily_attendance_sessions
  for delete to authenticated
  using (public.is_admin_or_principal());

-- daily_attendance policies
drop policy if exists daily_att_select_scope on public.daily_attendance;
drop policy if exists daily_att_write_staff on public.daily_attendance;
drop policy if exists daily_att_parent_insert on public.daily_attendance;
drop policy if exists daily_att_parent_update on public.daily_attendance;
drop policy if exists daily_att_delete_admin on public.daily_attendance;

create policy daily_att_select_scope on public.daily_attendance
  for select to authenticated
  using (public.can_access_student(student_id));

create policy daily_att_write_staff on public.daily_attendance
  for all to authenticated
  using (
    public.is_admin_or_principal()
    or (public.is_teacher() and public.can_access_student(student_id))
  )
  with check (
    public.is_admin_or_principal()
    or (public.is_teacher() and public.can_access_student(student_id))
  );

-- Orang tua dapat mengirim konfirmasi kehadiran atau info Izin/Sakit untuk anaknya sendiri
create policy daily_att_parent_insert on public.daily_attendance
  for insert to authenticated
  with check (
    public.current_profile_role() = 'ORANG_TUA'
    and public.can_access_student(student_id)
    and source = 'PARENT_PREINFO'
  );

create policy daily_att_parent_update on public.daily_attendance
  for update to authenticated
  using (
    public.current_profile_role() = 'ORANG_TUA'
    and public.can_access_student(student_id)
  )
  with check (
    public.current_profile_role() = 'ORANG_TUA'
    and public.can_access_student(student_id)
  );

create policy daily_att_delete_admin on public.daily_attendance
  for delete to authenticated
  using (public.is_admin_or_principal());

-- 4. GRANTS (RLS tetap aktif)
grant all privileges on public.daily_attendance_sessions to service_role;
grant all privileges on public.daily_attendance to service_role;
grant select, insert, update, delete on public.daily_attendance_sessions to authenticated;
grant select, insert, update, delete on public.daily_attendance to authenticated;
