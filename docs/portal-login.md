# Login portal staf, superadmin, dan pelanggan

## Siapkan database

1. Terapkan migrasi `supabase/migrations/20261208000000_portal_staf_auth.sql`, lalu migrasi lanjutan `supabase/migrations/20261208000001_staff_sessions_no_expiry.sql` pada proyek Supabase yang dipakai aplikasi.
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
- Portal pelanggan mengirim kode OTP melalui WhatsApp. Pelanggan baru bisa membuka menu dan riwayat setelah kode 6 digit diverifikasi; login lama yang hanya meminta nomor telepon sudah ditutup.
- Semua portal staf memiliki tombol **Keluar** di sidebar; superadmin dan pelanggan juga memiliki tombol keluar di portalnya.

## Verifikasi WhatsApp pelanggan

Alur OTP menggunakan Twilio WhatsApp Content Template. Server memerlukan `WHATSAPP_OTP_SECRET`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, dan `TWILIO_OTP_CONTENT_SID`. Simpan semuanya sebagai secret/environment server; jangan gunakan awalan `NEXT_PUBLIC_`.

OTP berlaku 5 menit dan dibatasi percobaan. Jika pengiriman OTP belum dikonfigurasi, pemesanan pelanggan akan tertahan di layar verifikasi dan aplikasi meminta pelanggan menghubungi pelayan. Jangan aktifkan kembali endpoint login berbasis nomor saja.

## Masa sesi

Sesi staf tidak lagi memiliki kedaluwarsa otomatis di server. Cookie staf adalah cookie sesi browser; tutup browser dapat mengakhiri cookie, dan tombol **Keluar** mencabut sesi di server. Pada perangkat bersama, selalu tekan Keluar. Migrasi lanjutan menghapus sesi lama yang sudah kedaluwarsa dan mengubah sesi aktif menjadi tanpa kedaluwarsa.

Sesi pelanggan tetap berlaku 30 hari. Akses riwayat terikat pada sesi server dan nomor WhatsApp yang telah diverifikasi. Logout mencabut sesi di server.
