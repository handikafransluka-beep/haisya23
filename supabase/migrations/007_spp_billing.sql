-- =============================================================================
-- 007_spp_billing.sql
-- Modul SPP & Keuangan: Jenis Biaya, Tagihan Bulanan, Bukti Bayar Privat,
-- Verifikasi, Rekap Tunggakan, Log Perubahan Status, dan Peran Baru BENDAHARA
-- Haisya Pre School (Aman dijalankan ulang / idempotent)
-- =============================================================================
-- KEAMANAN UTAMA:
--   - Peran baru BENDAHARA ditambahkan ke profiles.role & notifications.target_role.
--   - Guru (GURU_KELAS, GURU_PENDAMPING) & ADMIN_SPMB TIDAK memiliki akses ke
--     tabel keuangan maupun bucket bukti bayar privat.
--   - BENDAHARA hanya berhak mengelola data SPP, membaca daftar dasar kelas/murid
--     untuk penagihan, dan TIDAK berhak mengakses raport/observasi/hafalan/pesan.
--   - ORANG_TUA hanya dapat melihat tagihan & log milik anaknya sendiri serta
--     mengunggah bukti bayar lewat server (bucket privat "spp-proofs").
--   - Seluruh perubahan status tagihan tercatat permanen di spp_status_logs.
-- =============================================================================

-- 1. TAMBAH PERAN BARU BENDAHARA PADA PROFILES & NOTIFICATIONS
do $$
declare
  c_name text;
begin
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
    check (
      role in (
        'SUPER_ADMIN',
        'KEPALA_SEKOLAH',
        'ADMIN_SPMB',
        'BENDAHARA',
        'GURU_KELAS',
        'GURU_PENDAMPING',
        'ORANG_TUA'
      )
    );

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
    check (
      target_role is null
      or target_role in (
        'SUPER_ADMIN',
        'KEPALA_SEKOLAH',
        'ADMIN_SPMB',
        'BENDAHARA',
        'GURU_KELAS',
        'GURU_PENDAMPING',
        'ORANG_TUA'
      )
    );
end $$;

-- Helper RLS khusus Keuangan / SPP
create or replace function public.is_bendahara()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_profile_role() = 'BENDAHARA', false);
$$;

create or replace function public.can_manage_finance()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    public.current_profile_role() in ('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'BENDAHARA'),
    false
  );
$$;

grant execute on function public.is_bendahara() to authenticated;
grant execute on function public.can_manage_finance() to authenticated;

-- Izinkan BENDAHARA membaca daftar dasar kelas & murid (untuk penagihan SPP)
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'classes') then
    drop policy if exists classes_select_bendahara on public.classes;
    create policy classes_select_bendahara on public.classes
      for select to authenticated
      using (public.is_bendahara());
  end if;

  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'students') then
    drop policy if exists students_select_bendahara on public.students;
    create policy students_select_bendahara on public.students
      for select to authenticated
      using (public.is_bendahara());
  end if;

  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'notifications') then
    drop policy if exists notifications_select_bendahara on public.notifications;
    create policy notifications_select_bendahara on public.notifications
      for select to authenticated
      using (
        public.is_bendahara()
        and (target_role = 'BENDAHARA' or target_user_id = public.current_profile_id())
      );
  end if;
end $$;

-- 2. BUCKET PRIVAT BUKTI PEMBAYARAN SPP (HANYA DIAKSES LEWAT SERVER / SIGNED URL)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'spp-proofs',
  'spp-proofs',
  false,
  3145728,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 3145728,
  allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "spp_proofs_select_finance" on storage.objects;
create policy "spp_proofs_select_finance" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'spp-proofs'
    and public.can_manage_finance()
  );

-- 3. TABEL JENIS BIAYA SPP (fee_types)
create table if not exists public.spp_fee_types (
  id text primary key,
  name text not null,
  category text not null default 'SPP_BULANAN'
    check (category in ('SPP_BULANAN', 'UANG_GEDUNG', 'KEGIATAN', 'SERAGAM', 'BUKU', 'LAINNYA')),
  campus text not null default 'SEMUA'
    check (campus in ('SEMUA', 'PUSAT', 'CABANG_DUTA_BINTARO')),
  amount integer not null check (amount >= 0),
  billing_cycle text not null default 'BULANAN'
    check (billing_cycle in ('BULANAN', 'SEKALI', 'SEMESTER')),
  description text not null default '',
  is_active boolean not null default true,
  created_by text references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_spp_fee_types_active on public.spp_fee_types(is_active, campus);

drop trigger if exists trg_spp_fee_types_updated on public.spp_fee_types;
create trigger trg_spp_fee_types_updated
  before update on public.spp_fee_types
  for each row execute function public.set_updated_at();

-- 4. TABEL TAGIHAN SPP (spp_invoices)
create table if not exists public.spp_invoices (
  id text primary key,
  invoice_number text not null unique,
  student_id text not null references public.students(id) on delete cascade,
  class_id text not null references public.classes(id) on delete restrict,
  campus text not null default 'PUSAT'
    check (campus in ('PUSAT', 'CABANG_DUTA_BINTARO')),
  semester_id text references public.semesters(id) on delete set null,
  fee_type_id text references public.spp_fee_types(id) on delete set null,
  fee_type_name text not null,
  billing_month integer not null check (billing_month >= 1 and billing_month <= 12),
  billing_year integer not null check (billing_year >= 2020 and billing_year <= 2100),
  amount integer not null check (amount >= 0),
  due_date date not null,
  status text not null default 'BELUM_BAYAR'
    check (status in ('BELUM_BAYAR', 'MENUNGGU_VERIFIKASI', 'LUNAS', 'DITOLAK', 'DIBATALKAN')),
  payment_method text not null default '',
  payment_date date,
  proof_file_ref text not null default '',
  proof_file_name text not null default '',
  proof_mime_type text not null default '',
  proof_uploaded_at timestamptz,
  proof_uploaded_by text references public.profiles(id) on delete set null,
  proof_note text not null default '',
  verified_by text references public.profiles(id) on delete set null,
  verified_by_name text not null default '',
  verified_at timestamptz,
  verification_note text not null default '',
  created_by text references public.profiles(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_spp_invoices_student on public.spp_invoices(student_id, billing_year desc, billing_month desc);
create index if not exists idx_spp_invoices_period on public.spp_invoices(billing_year desc, billing_month desc, status);
create index if not exists idx_spp_invoices_campus on public.spp_invoices(campus, status);
create index if not exists idx_spp_invoices_due_date on public.spp_invoices(due_date);

-- Cegah tagihan ganda untuk murid + jenis biaya + bulan + tahun yang masih aktif
create unique index if not exists idx_spp_invoices_unique_active
  on public.spp_invoices(student_id, fee_type_id, billing_year, billing_month)
  where fee_type_id is not null and status <> 'DIBATALKAN';

drop trigger if exists trg_spp_invoices_updated on public.spp_invoices;
create trigger trg_spp_invoices_updated
  before update on public.spp_invoices
  for each row execute function public.set_updated_at();

-- 5. TABEL LOG PERUBAHAN STATUS SPP (spp_status_logs — APPEND-ONLY)
create table if not exists public.spp_status_logs (
  id text primary key,
  invoice_id text not null references public.spp_invoices(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  action text not null,
  previous_status text not null default '',
  new_status text not null,
  note text not null default '',
  actor_id text references public.profiles(id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_spp_status_logs_invoice on public.spp_status_logs(invoice_id, created_at desc);
create index if not exists idx_spp_status_logs_student on public.spp_status_logs(student_id, created_at desc);

-- 6. AKTIFKAN ROW LEVEL SECURITY (RLS)
alter table public.spp_fee_types enable row level security;
alter table public.spp_invoices enable row level security;
alter table public.spp_status_logs enable row level security;

-- spp_fee_types policies: hanya BENDAHARA/KEPSEK/SUPER_ADMIN untuk kelola; ORANG_TUA hanya baca aktif
drop policy if exists spp_fee_types_select_finance on public.spp_fee_types;
drop policy if exists spp_fee_types_select_parent on public.spp_fee_types;
drop policy if exists spp_fee_types_insert_finance on public.spp_fee_types;
drop policy if exists spp_fee_types_update_finance on public.spp_fee_types;
drop policy if exists spp_fee_types_delete_finance on public.spp_fee_types;

create policy spp_fee_types_select_finance on public.spp_fee_types
  for select to authenticated
  using (public.can_manage_finance());

create policy spp_fee_types_select_parent on public.spp_fee_types
  for select to authenticated
  using (public.current_profile_role() = 'ORANG_TUA' and is_active = true);

create policy spp_fee_types_insert_finance on public.spp_fee_types
  for insert to authenticated
  with check (public.can_manage_finance());

create policy spp_fee_types_update_finance on public.spp_fee_types
  for update to authenticated
  using (public.can_manage_finance())
  with check (public.can_manage_finance());

create policy spp_fee_types_delete_finance on public.spp_fee_types
  for delete to authenticated
  using (public.can_manage_finance());

-- spp_invoices policies:
--   - BENDAHARA / KEPALA_SEKOLAH / SUPER_ADMIN: baca & kelola semua
--   - ORANG_TUA: HANYA baca tagihan anaknya sendiri (can_access_student = parent_id match)
--   - GURU_KELAS / GURU_PENDAMPING / ADMIN_SPMB: TIDAK ADA akses sama sekali
drop policy if exists spp_invoices_select_finance on public.spp_invoices;
drop policy if exists spp_invoices_select_parent on public.spp_invoices;
drop policy if exists spp_invoices_insert_finance on public.spp_invoices;
drop policy if exists spp_invoices_update_finance on public.spp_invoices;
drop policy if exists spp_invoices_delete_finance on public.spp_invoices;

create policy spp_invoices_select_finance on public.spp_invoices
  for select to authenticated
  using (public.can_manage_finance());

create policy spp_invoices_select_parent on public.spp_invoices
  for select to authenticated
  using (
    public.current_profile_role() = 'ORANG_TUA'
    and exists (
      select 1 from public.students s
      where s.id = spp_invoices.student_id
        and s.parent_id = public.current_parent_id()
    )
  );

create policy spp_invoices_insert_finance on public.spp_invoices
  for insert to authenticated
  with check (public.can_manage_finance());

create policy spp_invoices_update_finance on public.spp_invoices
  for update to authenticated
  using (public.can_manage_finance())
  with check (public.can_manage_finance());

create policy spp_invoices_delete_finance on public.spp_invoices
  for delete to authenticated
  using (public.current_profile_role() = 'SUPER_ADMIN');

-- spp_status_logs policies: append-only (tanpa UPDATE/DELETE dari client)
drop policy if exists spp_status_logs_select_finance on public.spp_status_logs;
drop policy if exists spp_status_logs_select_parent on public.spp_status_logs;
drop policy if exists spp_status_logs_insert_finance on public.spp_status_logs;

create policy spp_status_logs_select_finance on public.spp_status_logs
  for select to authenticated
  using (public.can_manage_finance());

create policy spp_status_logs_select_parent on public.spp_status_logs
  for select to authenticated
  using (
    public.current_profile_role() = 'ORANG_TUA'
    and exists (
      select 1 from public.students s
      where s.id = spp_status_logs.student_id
        and s.parent_id = public.current_parent_id()
    )
  );

create policy spp_status_logs_insert_finance on public.spp_status_logs
  for insert to authenticated
  with check (public.can_manage_finance());

-- Hak akses tabel minimum (server-side service_role menangani unggah bukti & validasi)
revoke all privileges on public.spp_fee_types from anon, public;
revoke all privileges on public.spp_invoices from anon, public;
revoke all privileges on public.spp_status_logs from anon, public;

grant all privileges on public.spp_fee_types to service_role;
grant all privileges on public.spp_invoices to service_role;
grant all privileges on public.spp_status_logs to service_role;

grant select, insert, update, delete on public.spp_fee_types to authenticated;
grant select, insert, update on public.spp_invoices to authenticated;
grant select, insert on public.spp_status_logs to authenticated;

-- 7. DATA AWAL CONTOH JENIS BIAYA (OPSIONAL, IDEMPOTEN)
insert into public.spp_fee_types (id, name, category, campus, amount, billing_cycle, description, is_active)
values
  ('fee-spp-bulanan', 'SPP Bulanan', 'SPP_BULANAN', 'SEMUA', 350000, 'BULANAN', 'Iuran bulanan pendidikan dan kegiatan rutin.', true),
  ('fee-kegiatan-semester', 'Dana Kegiatan Semester', 'KEGIATAN', 'SEMUA', 250000, 'SEMESTER', 'Kegiatan outing, puncak tema, dan perlengkapan belajar.', true)
on conflict (id) do nothing;
