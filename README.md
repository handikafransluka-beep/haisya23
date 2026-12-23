# Haisya Pre School — Child Development & Learning Report System

Aplikasi web pelaporan perkembangan peserta didik PAUD Islami dengan konsep **Modern Islamic Nusantara**, memisahkan **Portal Publik (`/`)** dan **Portal Internal (`/internal`)**, menggunakan **Supabase** (PostgreSQL + Auth + Storage privat) sebagai satu-satunya sumber data, dan siap di-deploy ke **Vercel**.

---

## 1. Variabel Environment

Salin `.env.example` menjadi `.env` (lokal) dan isi variabel yang sama di **Vercel Project Settings → Environment Variables**:

| Variabel | Scope | Keterangan |
|---|---|---|
| `SUPABASE_URL` | Server | URL proyek Supabase |
| `SUPABASE_PUBLISHABLE_KEY` | Server | Publishable / anon key Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | Service Role key Supabase (**dilarang** diberi prefix `VITE_`) |
| `SETUP_TOKEN` | **Server-only** | Token rahasia satu kali untuk `/api/auth/setup-admin` |
| `GEMINI_API_KEY` | **Server-only** | Opsional untuk draf narasi otomatis (nama anak disamarkan ke placeholder) |
| `APP_URL` | Server | URL deployment aplikasi |
| `VITE_SUPABASE_URL` | Client | URL proyek Supabase untuk persistensi sesi Auth |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Client | Publishable / anon key untuk sesi Auth di browser |

> **Catatan keamanan:** Jangan pernah menyimpan `SUPABASE_SERVICE_ROLE_KEY` di kode frontend atau menggunakan prefix `VITE_`.

---

## 2. Langkah Menjalankan Migrasi Supabase (Wajib)

1. Buka **Supabase Dashboard** → pilih proyek Anda → menu **SQL Editor**.
2. Buka file **`supabase/migrations/001_initial_schema_rls.sql`**.
3. Salin seluruh isinya ke SQL Editor lalu klik **Run**.
4. Migrasi ini bersifat idempoten dan akan membuat:
   - Seluruh **25 tabel** relasional dengan `profiles` terhubung ke `auth.users(id)`.
   - Fungsi helper RBAC *fail-closed* (`current_profile_role()`, `can_access_class()`, `can_access_student()`).
   - **Row Level Security (RLS)** aktif pada seluruh 25 tabel tanpa kebijakan `using (true)` untuk data pribadi.
   - **3 bucket Storage**: `school-assets` (publik, khusus logo), `student-photos` (privat, signed URL), dan `portfolios` (privat, signed URL), beserta policy `storage.objects`.
5. Saat aplikasi pertama kali dijalankan, master kurikulum non-pribadi (7 domain, 16 subdomain, 2 skala terpisah, dan 92 indikator) otomatis diisi dari `server/indicators.json` (tanpa data siswa).
6. Data siswa hanya dimasukkan lewat menu **Tambah Siswa** atau **Import Excel**.

---

## 3. Membuat Akun Super Admin Pertama

1. Pastikan `SETUP_TOKEN` dan `SUPABASE_SERVICE_ROLE_KEY` sudah terpasang di environment server.
2. Buka `/internal` di browser → isi:
   - **Setup Token Server** (harus sama persis dengan `SETUP_TOKEN`).
   - Nama lengkap, email, dan kata sandi (**minimal 10 karakter**).
3. Setelah Super Admin berhasil dibuat, hapus atau rotasi `SETUP_TOKEN` pada environment server.

---

## 4. Cara Menguji RLS Tiap Peran (Gunakan Data Dummy)

Buat 2 kelas dummy (**Kelas Dummy A**, **Kelas Dummy B**), 2 siswa dummy (**Siswa Dummy A** di Kelas A, **Siswa Dummy B** di Kelas B), lalu buat 5 akun dummy dari menu **User Management**:

1. **`SUPER_ADMIN`**:
   - Login, pastikan melihat semua kelas, siswa, laporan, log audit, dan tombol **Hapus Permanen** siswa + **Reset Sandi**.
2. **`KEPALA_SEKOLAH`**:
   - Login, pastikan dapat melihat semua kelas/siswa dan mengesahkan/menerbitkan raport (`APPROVED` → `PUBLISHED`), tetapi **tidak** dapat menghapus siswa (`DELETE /api/students/:id` → HTTP 403) atau mereset sandi user.
3. **`GURU_KELAS` (ditugaskan hanya ke Kelas Dummy A)**:
   - Pastikan hanya melihat **Siswa Dummy A**; mencoba mengakses/mengubah **Siswa Dummy B** atau memindahkan ke Kelas B wajib ditolak (HTTP 403).
   - Pastikan **guru tanpa `teacher_id` atau tanpa penugasan kelas** melihat **0 siswa**.
4. **`GURU_PENDAMPING` (ditugaskan hanya ke Kelas Dummy A)**:
   - Pastikan hanya melihat dan mencatat laporan harian/observasi untuk **Siswa Dummy A**; tidak bisa menerbitkan raport atau menghapus siswa.
5. **`ORANG_TUA` (ditautkan hanya ke Siswa Dummy A)**:
   - Pastikan hanya melihat **Siswa Dummy A**, foto/portofolionya (via signed URL), dan notifikasi untuk Siswa Dummy A atau pengumuman umum tanpa `studentId`.
   - Pastikan raport berstatus `DRAFT` / `REVIEW_GURU` / `REVIEW_KEPSEK` / `APPROVED` **tidak muncul** — hanya raport berstatus **`PUBLISHED`**.

### Uji RLS Langsung di Supabase SQL Editor (Opsional)

```sql
-- Ganti UUID dengan auth.users.id milik akun dummy masing-masing:
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"<AUTH_USER_ID_ORANG_TUA_DUMMY>","role":"authenticated"}';

-- Hanya boleh mengembalikan 1 anak milik orang tua tersebut:
select id, full_name, class_id from public.students;

-- Hanya boleh mengembalikan raport berstatus PUBLISHED milik anaknya:
select id, student_id, status from public.semester_reports;
rollback;
```

---

## 5. Cara Menguji 9 Poin Pengamanan (Data Dummy)

1. File raport asli sudah dihapus dan 92 indikator dibaca dari `server/indicators.json`: buka `/assets/aistudio/raport_haisya_da1b292c` → tidak ditemukan (404 / SPA fallback, bukan CSV).
2. `data/` masuk `.gitignore` dan `data/users.json` + `data/db.json` sudah dihapus dari proyek.
3. `POST /api/auth/setup-admin` tanpa `SETUP_TOKEN` (atau token salah) → HTTP `403` / `503`.
4. `GET /api/workspace` sebagai `ORANG_TUA`: notifikasi milik `studentId` anak lain tidak dikembalikan.
5. `PUT /api/students/:id`, `POST /api/daily-reports`, `POST /api/observations`, `POST /api/weekly-reports`, `POST /api/monthly-reports`, `PUT /api/semester-reports/:studentId`, `POST /api/portfolios`, `POST /api/development-plans`, `PUT /api/parent-feedback/:id/reply`: ditolak (HTTP `403`) jika siswa lama atau `classId` tujuan di luar akses guru.
6. Guru tanpa `teacherId` atau tanpa kelas melihat `students: []` (0 siswa).
7. `GET /api/uploads/<nama-file>` tanpa login → HTTP `401`. Dengan login tapi bukan pemilik siswa → HTTP `403`.
8. Raport `APPROVED` disembunyikan dari `ORANG_TUA`; `POST /api/semester-reports/:id/acknowledge` ditolak untuk status selain `PUBLISHED`.
9. 5 kali login gagal berturut-turut untuk IP + identifier yang sama → HTTP `429` selama 15 menit. Pembuatan admin/user, ganti sandi, dan reset sandi menolak kata sandi `< 10` karakter.

---

## 6. Menjalankan Lokal & Deploy ke Vercel

### Lokal
```bash
npm install
npm run lint
npm run build
npm run dev
```

### Vercel
1. Hubungkan repositori ke proyek baru di Vercel.
2. Tambahkan seluruh variabel pada Bagian 1 di **Project Settings → Environment Variables**.
3. `vercel.json` otomatis mengarahkan `/api/*` ke Serverless Function `api/index.ts` (mengekspor Express `app` tanpa `app.listen` dan tanpa menulis file ke disk), serta seluruh rute UI ke `dist/index.html`.
4. Deploy proyek, lalu akses `/` (Portal Publik) dan `/internal` (Portal Internal).
