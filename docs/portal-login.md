# Login portal staf, superadmin, dan pelanggan

## Siapkan database

1. Terapkan migrasi `supabase/migrations/20261208000000_portal_staf_auth.sql` pada proyek Supabase yang dipakai aplikasi.
2. Pastikan Supabase Auth mengizinkan login email/password. Akun staf memakai alamat internal yang dibentuk server dari nomor WhatsApp; email konfirmasi tidak dikirim.
3. Pastikan server memiliki `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_KEY`. Service key hanya di secret/environment server—jangan pernah memakai `NEXT_PUBLIC_` atau menaruh nilainya di Git/browser.

## Buat superadmin pertama

Bootstrap dibuat lewat terminal agar akun pertama tidak bisa direbut orang yang lebih cepat membuka halaman publik. Isi **environment lokal yang tidak masuk Git** (`.env.local`) dengan:

```dotenv
SUPERADMIN_NAMA=Nama Pemilik
SUPERADMIN_WHATSAPP=+62812xxxxxxxx
SUPERADMIN_PASSWORD=frasa-sandi-panjang-minimal-12-karakter
```

Jalankan sekali setelah migrasi dan konfigurasi Supabase tersedia:

```bash
npm run superadmin:bootstrap
```

Script menolak berjalan bila superadmin sudah ada. Password dikirim langsung ke Supabase Auth, yang menyimpan hash password; aplikasi tidak menyimpan atau menampilkan password. Hapus variabel `SUPERADMIN_PASSWORD` dari environment sesudah bootstrap.

## Cara masuk

- Buka **`/superadmin`**. Jika belum login, halaman mengarahkan ke formulir staf. Masuk dengan WhatsApp dan password akun superadmin yang dibuat saat bootstrap.
- Login untuk portal staf memakai halaman yang sama: **`/order/masuk`**. Setelah login, akun diarahkan ke portal sesuai role. Alamat langsung: `/order/admin`, `/order/kasir`, `/order/dapur`, dan `/order/pelayan`.
- Superadmin dapat menambah staf, memilih role, mengaktifkan/menonaktifkan akun, dan mengatur ulang password. Daftar tidak pernah menampilkan password lama.
- Portal pelanggan saat ini cukup meminta nomor WhatsApp. Riwayat pesanan diambil berdasarkan nomor tersebut, sehingga tetap muncul saat pelanggan berganti perangkat.

## Login pelanggan sementara tanpa OTP

Login tanpa OTP diaktifkan sementara sampai WhatsApp Cloud API Meta siap. Nomor yang diketik belum diverifikasi kepemilikannya; siapa pun dapat mencoba masuk menggunakan nomor orang lain dan melihat riwayat pesanan nomor tersebut. Ini berisiko terhadap privasi dan sebaiknya hanya dipakai sementara.

Saat integrasi Cloud API siap, alur login perlu dikembalikan ke verifikasi OTP Authentication template Meta. Jangan menganggap nomor yang dimasukkan sebagai identitas terverifikasi sampai OTP aktif.
