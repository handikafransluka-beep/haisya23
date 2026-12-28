-- =============================================================================
-- 005_parent_hub.sql
-- Hafalan, Mutaba'ah Rumah, Pengajuan Izin/Sakit, dan Pesan Orang Tua <-> Guru
-- Haisya Pre School (Aman dijalankan ulang / idempotent)
-- =============================================================================
-- PRINSIP KEAMANAN:
--   - Seluruh tabel mengaktifkan Row Level Security (RLS) berbasis per-anak.
--   - Publik (anon) TIDAK memiliki akses baca maupun tulis.
--   - Orang tua HANYA dapat mengakses data anaknya sendiri (can_access_student).
--   - Guru (Kelas & Pendamping) HANYA dapat mengakses murid di kelas binaannya,
--     termasuk melihat dan menanggapi mutaba'ah rumah murid di kelasnya.
--   - Admin & Kepala Sekolah memiliki akses pengawasan penuh sesuai peran.
-- =============================================================================

-- 1. HAFALAN MURID (Surah, Doa Harian, Hadits, Iqra) — Tanpa Peringkat
create table if not exists public.student_hafalan (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  class_id text not null references public.classes(id) on delete cascade,
  semester_id text references public.semesters(id) on delete set null,
  category text not null default 'SURAH' check (category in ('SURAH', 'DOA', 'HADITS', 'IQRA')),
  title text not null,
  target_range text not null default '',
  status text not null default 'PROSES' check (status in ('MULAI', 'PROSES', 'LANCAR', 'MURAJAAH')),
  recorded_date date not null default current_date,
  teacher_note text not null default '',
  recorded_by text,
  recorded_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_hafalan_student_date on public.student_hafalan(student_id, recorded_date desc);
create index if not exists idx_hafalan_class on public.student_hafalan(class_id, recorded_date desc);

drop trigger if exists trg_student_hafalan_updated on public.student_hafalan;
create trigger trg_student_hafalan_updated
  before update on public.student_hafalan
  for each row execute function public.set_updated_at();

-- 2. MUTABA'AH RUMAH HARIAN PER ANAK
create table if not exists public.student_mutabaah (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  class_id text not null references public.classes(id) on delete cascade,
  semester_id text references public.semesters(id) on delete set null,
  log_date date not null,
  prayer_done boolean not null default false,
  murajaah_done boolean not null default false,
  adab_done boolean not null default false,
  independence_done boolean not null default false,
  sleep_on_time boolean not null default false,
  note text not null default '',
  parent_user_id text,
  parent_name text not null default '',
  teacher_seen_by text,
  teacher_seen_at timestamptz,
  teacher_comment text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, log_date)
);

create index if not exists idx_mutabaah_student_date on public.student_mutabaah(student_id, log_date desc);
create index if not exists idx_mutabaah_class_date on public.student_mutabaah(class_id, log_date desc);

drop trigger if exists trg_student_mutabaah_updated on public.student_mutabaah;
create trigger trg_student_mutabaah_updated
  before update on public.student_mutabaah
  for each row execute function public.set_updated_at();

-- 3. PENGAJUAN IZIN / SAKIT
create table if not exists public.student_leave_requests (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  class_id text not null references public.classes(id) on delete cascade,
  semester_id text references public.semesters(id) on delete set null,
  leave_type text not null check (leave_type in ('SAKIT', 'IZIN')),
  start_date date not null,
  end_date date not null,
  reason text not null,
  status text not null default 'MENUNGGU' check (status in ('MENUNGGU', 'DITERIMA', 'DITOLAK')),
  submitted_by text,
  submitted_by_name text not null default '',
  reviewed_by text,
  reviewed_by_name text not null default '',
  reviewed_at timestamptz,
  review_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create index if not exists idx_leave_student_date on public.student_leave_requests(student_id, start_date desc);
create index if not exists idx_leave_class_status on public.student_leave_requests(class_id, status, created_at desc);

drop trigger if exists trg_student_leave_requests_updated on public.student_leave_requests;
create trigger trg_student_leave_requests_updated
  before update on public.student_leave_requests
  for each row execute function public.set_updated_at();

-- 4. PESAN ORANG TUA <-> GURU PER ANAK
create table if not exists public.parent_messages (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  class_id text not null references public.classes(id) on delete cascade,
  sender_user_id text,
  sender_name text not null,
  sender_role text not null,
  body text not null,
  is_read_by_teacher boolean not null default false,
  is_read_by_parent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_parent_messages_student on public.parent_messages(student_id, created_at asc);
create index if not exists idx_parent_messages_class on public.parent_messages(class_id, created_at desc);

drop trigger if exists trg_parent_messages_updated on public.parent_messages;
create trigger trg_parent_messages_updated
  before update on public.parent_messages
  for each row execute function public.set_updated_at();

-- 5. ROW LEVEL SECURITY (RLS PER ANAK)
alter table public.student_hafalan enable row level security;
alter table public.student_mutabaah enable row level security;
alter table public.student_leave_requests enable row level security;
alter table public.parent_messages enable row level security;

-- student_hafalan policies
drop policy if exists hafalan_select_scope on public.student_hafalan;
drop policy if exists hafalan_write_staff on public.student_hafalan;
drop policy if exists hafalan_delete_staff on public.student_hafalan;

create policy hafalan_select_scope on public.student_hafalan
  for select to authenticated
  using (public.can_access_student(student_id));

create policy hafalan_write_staff on public.student_hafalan
  for all to authenticated
  using (
    public.is_admin_or_principal()
    or (public.is_teacher() and public.can_access_student(student_id))
  )
  with check (
    public.is_admin_or_principal()
    or (public.is_teacher() and public.can_access_student(student_id))
  );

create policy hafalan_delete_staff on public.student_hafalan
  for delete to authenticated
  using (
    public.is_admin_or_principal()
    or (public.is_teacher() and public.can_access_student(student_id))
  );

-- student_mutabaah policies (orang tua isi anaknya sendiri; guru melihat & menanggapi kelasnya)
drop policy if exists mutabaah_select_scope on public.student_mutabaah;
drop policy if exists mutabaah_insert_scope on public.student_mutabaah;
drop policy if exists mutabaah_update_scope on public.student_mutabaah;
drop policy if exists mutabaah_delete_admin on public.student_mutabaah;

create policy mutabaah_select_scope on public.student_mutabaah
  for select to authenticated
  using (public.can_access_student(student_id));

create policy mutabaah_insert_scope on public.student_mutabaah
  for insert to authenticated
  with check (
    public.can_access_student(student_id)
    and (
      public.current_profile_role() = 'ORANG_TUA'
      or public.is_teacher()
      or public.is_admin_or_principal()
    )
  );

create policy mutabaah_update_scope on public.student_mutabaah
  for update to authenticated
  using (
    public.can_access_student(student_id)
    and (
      public.current_profile_role() = 'ORANG_TUA'
      or public.is_teacher()
      or public.is_admin_or_principal()
    )
  )
  with check (
    public.can_access_student(student_id)
    and (
      public.current_profile_role() = 'ORANG_TUA'
      or public.is_teacher()
      or public.is_admin_or_principal()
    )
  );

create policy mutabaah_delete_admin on public.student_mutabaah
  for delete to authenticated
  using (public.is_admin_or_principal());

-- student_leave_requests policies
drop policy if exists leave_select_scope on public.student_leave_requests;
drop policy if exists leave_insert_scope on public.student_leave_requests;
drop policy if exists leave_update_staff on public.student_leave_requests;
drop policy if exists leave_delete_admin on public.student_leave_requests;

create policy leave_select_scope on public.student_leave_requests
  for select to authenticated
  using (public.can_access_student(student_id));

create policy leave_insert_scope on public.student_leave_requests
  for insert to authenticated
  with check (public.can_access_student(student_id));

create policy leave_update_staff on public.student_leave_requests
  for update to authenticated
  using (
    public.is_admin_or_principal()
    or (public.is_teacher() and public.can_access_student(student_id))
  )
  with check (
    public.is_admin_or_principal()
    or (public.is_teacher() and public.can_access_student(student_id))
  );

create policy leave_delete_admin on public.student_leave_requests
  for delete to authenticated
  using (public.is_admin_or_principal());

-- parent_messages policies
drop policy if exists parent_msg_select_scope on public.parent_messages;
drop policy if exists parent_msg_insert_scope on public.parent_messages;
drop policy if exists parent_msg_update_scope on public.parent_messages;
drop policy if exists parent_msg_delete_admin on public.parent_messages;

create policy parent_msg_select_scope on public.parent_messages
  for select to authenticated
  using (public.can_access_student(student_id));

create policy parent_msg_insert_scope on public.parent_messages
  for insert to authenticated
  with check (public.can_access_student(student_id));

create policy parent_msg_update_scope on public.parent_messages
  for update to authenticated
  using (public.can_access_student(student_id))
  with check (public.can_access_student(student_id));

create policy parent_msg_delete_admin on public.parent_messages
  for delete to authenticated
  using (public.is_admin_or_principal());

-- 6. HAK AKSES TABEL (Cabut penuh akses anon/publik; RLS tetap aktif!)
revoke all privileges on public.student_hafalan from anon, public;
revoke all privileges on public.student_mutabaah from anon, public;
revoke all privileges on public.student_leave_requests from anon, public;
revoke all privileges on public.parent_messages from anon, public;

grant all privileges on public.student_hafalan to service_role;
grant all privileges on public.student_mutabaah to service_role;
grant all privileges on public.student_leave_requests to service_role;
grant all privileges on public.parent_messages to service_role;

grant select, insert, update, delete on public.student_hafalan to authenticated;
grant select, insert, update, delete on public.student_mutabaah to authenticated;
grant select, insert, update, delete on public.student_leave_requests to authenticated;
grant select, insert, update, delete on public.parent_messages to authenticated;
