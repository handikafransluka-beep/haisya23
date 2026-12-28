-- =============================================================================
-- 004_spmb.sql
-- Sistem Penerimaan Murid Baru (SPMB) Online & Bucket Dokumen Privat
-- Haisya Pre School (Aman dijalankan ulang / idempotent)
-- =============================================================================
-- KEAMANAN UTAMA:
--   - RLS AKTIF di tabel public.spmb_registrations.
--   - Publik (anon) TIDAK memiliki akses baca, tulis, ubah, maupun hapus.
--   - Seluruh pengiriman formulir, unggah dokumen, dan cek status HANYA lewat server
--     (menggunakan service_role di server dengan validasi, pembatasan laju, dan
--     pencocokan nomor pendaftaran acak + nomor HP wali).
--   - Dokumen KK, Akta Kelahiran, dan Bukti Transfer disimpan di bucket privat
--     "spmb-documents" (tanpa URL publik; hanya signed URL berumur pendek bagi admin).
-- =============================================================================

-- 1. TABEL PENDAFTARAN SPMB
create table if not exists public.spmb_registrations (
  id text primary key,
  registration_code text not null unique,
  status text not null default 'MENUNGGU'
    check (status in ('MENUNGGU', 'TERVERIFIKASI', 'OBSERVASI', 'DITERIMA', 'CADANGAN', 'DITOLAK', 'SUDAH_JADI_MURID')),

  -- Langkah 1: Data Ananda
  child_full_name text not null,
  child_nickname text not null default '',
  child_gender text not null check (child_gender in ('L', 'P')),
  child_birth_place text not null,
  child_birth_date date not null,
  campus text not null check (campus in ('PUSAT', 'CABANG_DUTA_BINTARO')),
  program_level text not null,
  special_note text not null default '',

  -- Langkah 2: Data Wali
  guardian_name text not null,
  guardian_relation text not null default 'Wali' check (guardian_relation in ('Ayah', 'Ibu', 'Wali')),
  guardian_phone text not null,
  guardian_phone_normalized text not null,
  guardian_email text not null default '',
  address text not null,

  -- Langkah 3: Dokumen (referensi storage://spmb-documents/..., bukan URL publik) & Biaya
  doc_kk_ref text not null default '',
  doc_kk_name text not null default '',
  doc_kk_mime text not null default '',
  doc_akta_ref text not null default '',
  doc_akta_name text not null default '',
  doc_akta_mime text not null default '',
  doc_payment_ref text not null default '',
  doc_payment_name text not null default '',
  doc_payment_mime text not null default '',
  payment_status text not null default 'BELUM_BAYAR'
    check (payment_status in ('BELUM_BAYAR', 'MENUNGGU_CEK', 'LUNAS')),

  -- Langkah 4: Jadwal Observasi & Persetujuan Orang Tua (Wajib)
  observation_date date not null,
  observation_slot text not null,
  observation_note text not null default '',
  consent_accepted boolean not null default false check (consent_accepted = true),
  consent_accepted_at timestamptz not null default now(),

  -- Administrasi Internal & Konversi ke Peserta Didik
  admin_note text not null default '',
  public_status_note text not null default '',
  converted_student_id text references public.students(id) on delete set null,
  converted_at timestamptz,
  converted_by text,
  submission_ip_hash text not null default '',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_spmb_reg_code on public.spmb_registrations(registration_code);
create index if not exists idx_spmb_reg_status on public.spmb_registrations(status, created_at desc);
create index if not exists idx_spmb_reg_phone on public.spmb_registrations(guardian_phone_normalized);
create index if not exists idx_spmb_reg_ip_created on public.spmb_registrations(submission_ip_hash, created_at desc);
create index if not exists idx_spmb_reg_obs_date on public.spmb_registrations(observation_date asc);

drop trigger if exists trg_spmb_registrations_updated on public.spmb_registrations;
create trigger trg_spmb_registrations_updated
  before update on public.spmb_registrations
  for each row execute function public.set_updated_at();

-- 2. ROW LEVEL SECURITY (RLS KETAT: PUBLIK TIDAK BISA MEMBACA ATAU MENULIS)
alter table public.spmb_registrations enable row level security;

drop policy if exists spmb_select_admin on public.spmb_registrations;
drop policy if exists spmb_update_admin on public.spmb_registrations;
drop policy if exists spmb_delete_super_admin on public.spmb_registrations;

create policy spmb_select_admin on public.spmb_registrations
  for select to authenticated
  using (public.is_admin_or_principal());

create policy spmb_update_admin on public.spmb_registrations
  for update to authenticated
  using (public.is_admin_or_principal())
  with check (public.is_admin_or_principal());

create policy spmb_delete_super_admin on public.spmb_registrations
  for delete to authenticated
  using (public.is_super_admin());

-- 3. HAK AKSES TABEL (Cabut penuh akses anon/publik; simpan hanya lewat server)
revoke all privileges on public.spmb_registrations from anon;
revoke all privileges on public.spmb_registrations from public;
grant all privileges on public.spmb_registrations to service_role;
grant select, update, delete on public.spmb_registrations to authenticated;

-- 4. BUCKET STORAGE PRIVAT UNTUK DOKUMEN SPMB (KK, Akta, Bukti Transfer)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'spmb-documents',
  'spmb-documents',
  false,
  3145728, -- maks 3 MB per dokumen
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "spmb_docs_select_admin" on storage.objects;
drop policy if exists "spmb_docs_delete_admin" on storage.objects;

create policy "spmb_docs_select_admin" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'spmb-documents'
    and public.is_admin_or_principal()
  );

create policy "spmb_docs_delete_admin" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'spmb-documents'
    and public.is_super_admin()
  );
