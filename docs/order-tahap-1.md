# Sistem Order Meja — Tahap 1

> **Berubah sejak prabayar.** Alur sekarang **bayar dulu, baru diproses**:
>
>     pelanggan (nama + WA) → bayar (DOKU atau tunai kasir) → kasir → dapur → pelayan
>
> Kasir dan dapur **hanya** melihat pesanan yang sudah **lunas**. Pesanan yang
> belum dibayar tetap ada di database, menahan mejanya, dan dibatalkan sendiri
> setelah 15 menit (dapat diubah di tabel `pengaturan`).
>
> Rincian lengkap ada di [prabayar-doku.md](prabayar-doku.md).

## Alur uang (ringkas)

| Kejadian | Yang berubah | Yang melihat |
| --- | --- | --- |
| Tamu kirim pesanan | `pesanan.status_bayar = 'menunggu'`, `kedaluwarsa_at = +15 menit` | hanya tamu (status "Menunggu pembayaran") |
| Tamu bayar online | notifikasi DOKU → `status_bayar = 'lunas'` | kasir & dapur |
| Tamu bayar tunai di kasir | kasir menekan "Bayar tunai" → `status_bayar = 'lunas'` | kasir & dapur |
| Lewat 15 menit tanpa bayar | `status_bayar = 'kedaluwarsa'`, `status = 'dibatalkan'`, meja dikosongkan | tidak ada |

**Yang menentukan "sudah dibayar" hanya notifikasi bertanda tangan dari DOKU.**
Redirect balik ke `?status=success` tidak dipercaya: URL apa pun bisa diketik.

**Refund dicatat manual oleh kasir**, bukan lewat API DOKU. Sistem hanya
mencatat `status_bayar = 'dikembalikan'` bila kasir mengubahnya.

## Alamat

| Halaman           | Untuk siapa | Login |
| ----------------- | ----------- | ----- |
| `/order?meja=12`  | Tamu (scan QR di meja) | tidak perlu (sesi perangkat `nabawi-sesi-order`, tanpa OTP) |
| `/order/profil`   | Riwayat pesanan perangkat tamu | tidak perlu (sesi perangkat) |
| `/order/kasir`    | Kasir       | wajib login staf (`/order/masuk`) |
| `/order/dapur`    | Dapur & bar | wajib login staf (`/order/masuk`) |
| `/order/pelayan`  | Pelayan     | wajib login staf (`/order/masuk`) |
| `/order/admin`    | Pemilik / admin menu & stok | wajib login staf (`/order/masuk`) |
| `/superadmin`     | Pengelolaan akun staf & superadmin | wajib login superadmin |
| `/order/masuk`    | Halaman login staf & pengarah portal | — |

Detail autentikasi staf & superadmin ada di [portal-login.md](portal-login.md). Portal internal **tidak ditautkan** dari website publik dan diberi `robots: noindex`.

## Mengaktifkan mode sungguhan

Sistem berjalan **mode demo** selama `SUPABASE_SERVICE_KEY` belum ada: data
pesanan hidup di memori proses, hilang saat server restart, dan setiap portal
menampilkan pita "Mode demo".

### Langkah

1. Supabase → **Settings → API** → salin kunci **`service_role`**
   (project `mvuqdakfzffhrnzxnmke`).
2. Cloudflare → Worker `nabawi-cafe` → **Settings → Variables** (Vercel sudah dihapus).
3. Tambah `SUPABASE_SERVICE_KEY` = kunci tadi, centang **Production, Preview,
   Development**.
4. **Redeploy.** Variabel baru tidak berlaku pada deployment yang sudah jadi.

Tidak ada perubahan kode. `PUNYA_KUNCI_SERVER` otomatis menjadi `true`, pita
mode demo hilang, dan semua penulisan memakai kunci server.

### Menu tidak lagi jatuh ke data contoh

Selama ini, kalau database tidak terbaca, portal pelanggan menampilkan
`MENU_CONTOH` — 14 hidangan contoh (Harira, Tajine, Couscous) dengan harga
karangan. Itu wajar saat aplikasi belum punya menu sungguhan, tapi berbahaya
sekarang menu asli sudah terisi 126 item: tamu bisa memesan makanan yang tidak
dijual Nabawi dengan harga yang tidak berlaku, lalu kecewa saat kasir menolak.

Aturan sekarang:

| Keadaan | Yang ditampilkan |
|---|---|
| Database terbaca | Menu asli dari database |
| Database gagal / env kosong | Layar "Menu belum bisa dimuat" + saran panggil pelayan |
| Belum ada kunci server (`mode demo`) | **Menu yang sama dari database**; hanya aksi tulis yang ditolak |

`MENU_CONTOH` sudah **dihapus dari kode**. Mode demo sekarang hanya saklar
untuk aksi tulis (melunasi, menandai siap, memesan); datanya — menu, kategori,
meja, venue — selalu dari database. Tidak ada lagi jalur di mana halaman
tampak normal padahal database tidak pernah dibaca.

Yang dijaga: **pelanggan, kasir, dan dapur selalu melihat sumber menu yang
sama**, jadi harga yang dilihat tamu = harga yang dihitung tagihan.

Cara memastikannya di produksi: buka portal pelanggan, lalu periksa ada
`Nasi Goreng Kebuli` dan `Cappuccino Dingin`. Kalau yang muncul `Harira`, berarti
kuncinya belum terpasang dan halaman sedang mode demo.

### Izin tabel `service_role` (migrasi `izin_service_role`)

Jebakan yang baru ketahuan **setelah** kunci dipasang di production: peran
`service_role` ternyata hanya memegang `REFERENCES`, `TRIGGER`, dan `TRUNCATE`
pada seluruh tabel `public` — **tidak ada `SELECT`, `INSERT`, `UPDATE`, maupun
`DELETE`**. Akibatnya production menampilkan:

```
Meja 1 tidak dikenali — permission denied for table meja
```

Yang menyesatkan: di sandbox ini **tidak pernah terlihat**, karena sandbox tidak
punya jaringan keluar sehingga selalu jatuh ke mode demo yang tidak menyentuh
database sama sekali.

Perlu dicatat: **RLS tidak menggantikan izin tabel.** RLS menentukan baris mana
yang boleh disentuh; izin tabel menentukan apakah peran itu boleh menyentuh tabel
tersebut sama sekali. Keduanya harus benar.

Migrasi `20261102000100_izin_service_role.sql` memberi `SELECT, INSERT, UPDATE,
DELETE` pada semua tabel, `USAGE, SELECT` pada semua sekuens, plus
`ALTER DEFAULT PRIVILEGES` supaya tabel baru otomatis ikut.

### Periksa sendiri setelah live: satu permintaan HTTP

Cara tercepat memastikan mode sungguhan benar-benar jalan — bukan hanya pitanya
hilang — adalah membuka alamat ini di browser:

```
https://nabawi-cafe.<subdomain-akun>.workers.dev/api/order/kasir
```

Perhatikan **`"demo": false`** di akhir jawabannya.

| Yang terlihat | Artinya |
| --- | --- |
| `"demo": false` + daftar 20 meja | Mode sungguhan jalan |
| `"demo": true` | Kunci belum terbaca — redeploy belum jalan |
| `permission denied for table ...` | Izin `service_role` belum diperbaiki |

Ini menguji **baca dan tulis** sekaligus: endpoint kasir membaca pesanan,
tagihan, dan panggilan dari database sungguhan.

### Kenapa harus kunci server, bukan anon

Seluruh penulisan lewat route server. Browser tamu tidak pernah memegang kunci
apa pun selain anon key yang memang publik. Kalau browser diberi hak tulis
langsung ke tabel pesanan, siapa pun bisa mengubah status atau harga pesanan
orang lain — dan semua validasi di server (jam buka, harga dari database,
batas laju) bisa dilewati.

### Policy RLS (sudah dirapikan di migrasi `kunci_mode_sungguhan_rls`)

| Tabel | Anon bisa | Catatan |
| --- | --- | --- |
| `menu`, `kategori_menu`, `meja`, `pengaturan` | SELECT | halaman publik |
| `pesanan` | SELECT **hanya sesi sendiri** | syarat `sesi_id = header x-sesi-order` |
| `pesanan`, `item_pesanan`, `panggilan` | **tidak bisa tulis** | ditutup; penulisan lewat server |
| `tagihan`, `pembayaran`, `log_perubahan`, `pengguna_internal` | tidak bisa | berisi uang & data internal |

Policy tulis anon untuk `pesanan`/`item_pesanan`/`panggilan` **dihapus**.
Sebelumnya syaratnya `true`, artinya siapa pun yang memegang anon key bisa
menyuntik pesanan palsu langsung ke database tanpa lewat validasi server.
Aplikasi tidak membutuhkannya karena semua penulisan memakai `service_role`
yang melewati RLS.

### Tiga hal yang akan patah tanpa perbaikan ini

Ketiganya tidak terlihat di mode demo karena demo tidak menyentuh RLS:

1. **Tagihan gagal dibuat.** `tagihan` tidak punya policy tulis. Tanpa kunci
   server, alur pertama berhenti setelah pesanan tersimpan — tamu melihat
   error dan pesanannya menggantung tanpa tagihan.
2. **Status pesanan tamu tidak pernah muncul.** Policy baca mencocokkan header
   `x-sesi-order`, tetapi kode tidak pernah mengirimnya. Sekarang dikirim di
   `GET /api/order/pesanan`.
3. **Nomor pesanan bertabrakan.** Dulu `M12-2030` (jam:menit). Dua tamu di
   meja yang sama menambah pesanan dalam menit yang sama = unique violation,
   pesanan kedua ditolak. Sekarang `M12-2030-47` + satu kali coba ulang, dan
   pesan galatnya bahasa manusia, bukan pesan Postgres.

### Setelah kunci terpasang, wajib dicoba

- [ ] Kirim pesanan dari `/order?meja=12` → muncul di kasir.
- [ ] Terima → muncul di dapur → Siap → pelayan → Sudah diantar.
- [ ] Status di layar tamu berubah tanpa memuat ulang.
- [ ] Tutup tagihan → struk berisi item → meja kembali kosong.
- [ ] Tandai menu habis dari kasir → hilang dari portal tamu dalam ~5 detik.

Kalau salah satu gagal, kembalikan ke mode demo dengan menghapus variabel
`SUPABASE_SERVICE_KEY` lalu redeploy — sistem tidak akan kehilangan data
yang sudah ada, hanya berhenti menyimpan yang baru.

## Skema database

Migrasi `sistem_order_tahap1` sudah terpasang: 11 tabel + fungsi
`hitung_tagihan(meja_id)`.

`meja`, `kategori_menu`, `menu`, `pesanan`, `item_pesanan`, `tagihan`,
`pembayaran`, `panggilan`, `pengguna_internal`, `pengaturan`, `log_perubahan`.

Dua pengaman yang penting untuk dipahami sebelum mengubah data:

1. **Satu tagihan belum lunas per meja** — dijaga oleh unique index parsial.
   Ini yang membuat tamu bisa menambah pesanan kapan saja lalu membayar sekali.
2. **Harga tidak pernah datang dari klien.** `item_pesanan` menyimpan
   `nama_saat_pesan` dan `harga_satuan`; tagihan yang sudah terbuka tidak
   berubah saat harga menu diubah.

## Rumus tagihan

```
layanan = subtotal × persen   (kalau persen 0 → Rp2.000 flat)
pajak   = (subtotal + layanan) × 11%
total   = subtotal + layanan + pajak, dibulatkan sekali ke kelipatan 100
```

Biaya layanan dikenakan **sekali per tagihan**, bukan per pesanan — tamu yang
menambah menu dua kali tidak membayar dua kali biaya layanan.

## Struk (K-10)

Struk memuat: nama cafe, wilayah, nomor meja, tanggal & jam, nama kasir,
daftar item (nama, jumlah, harga satuan, harga baris), subtotal, biaya
layanan dengan persentasenya, pajak dengan persentasenya, pembulatan, total,
metode bayar, nominal diterima, dan kembalian.

Dua keputusan yang perlu diketahui:

- **Item digabung per menu + harga.** Tamu yang memesan 2 kopi di awal lalu
  1 kopi lagi menuliskan "3× Kopi" sebagai satu baris, bukan dua baris yang
  mudah disangka tagihan ganda. Jumlah baris struk selalu sama dengan
  subtotal — diuji.
- **Harga satuan hanya dicetak bila jumlahnya lebih dari satu.** Untuk satu
  item, harga satuan sama persis dengan harga baris dan hanya menambah baris
  yang harus dibaca.
- **Alamat baru berupa wilayah ("Yogyakarta").** Alamat lengkap Nabawi belum
  ada di repo maupun PRD. Nomor rumah tidak dikarang: alamat salah di dokumen
  yang diserahkan ke tamu lebih buruk daripada alamat singkat yang benar.
  Ganti `ALAMAT_STRUK` di `PortalKasir.tsx` setelah alamat resmi ada.

## Menandai menu habis (K-08 dan D-07)

Yang menandai bisa **kasir** dan **dapur**, karena yang tahu bahan habis lebih
dulu adalah dapur. Kalau hanya kasir yang bisa, dapur harus berteriak atau
berjalan ke depan, dan selama jeda itu tamu tetap bisa memesan menu yang tidak
bisa dibuat.

- Kasir: panel "Ketersediaan menu" di bawah denah meja.
- Dapur: tombol "Menu habis" di bilah atas, membuka deretan tombol besar.
- Portal pelanggan: daftar menu diperbarui tiap **5 detik** tanpa memuat ulang
  halaman, sehingga kata kunci pencarian dan posisi gulir tamu tidak hilang.
  Sebelum ini terukur 14 detik — cukup lama bagi tamu untuk memesan menu yang
  sudah habis.
- Semua penandaan tercatat di `log_perubahan` (siapa, kapan, sebelum/sesudah).

Endpoint: `GET /api/order/menu/tersedia` (publik, ramping),
`POST /api/order/kasir` dan `POST /api/order/dapur` dengan
`{aksi:"set_tersedia", menu_id, tersedia}`.

## Aturan status

```
menunggu_konfirmasi → diterima → diproses → siap → diantar   (selesai)
        ↓                ↓
     ditolak         dibatalkan
```

- Maju **tepat satu langkah**. Tidak boleh melompat: pelanggan akan melihat
  status yang tak pernah terjadi, dan dapur kehilangan penanda "dikerjakan".
- `ditolak` wajib beralasan dan hanya dari `menunggu_konfirmasi`.
- `dibatalkan` hanya sebelum `diproses`. Setelah dapur mulai memasak,
  pembatalan berarti makanan terbuang dan harus lewat keputusan kasir.
- **Dapur hanya melihat pesanan yang sudah diterima kasir.** Ini yang mencegah
  dapur memasak pesanan yang belum dikonfirmasi (mis. tamu salah meja).
- Saat kasir menutup tagihan: meja kembali `kosong` **dan** semua panggilan
  meja itu ditutup, supaya pelayan tidak mendatangi meja yang sudah pergi.

Aturan ini ada di satu tempat (`app/lib/order/data.ts` → `transisiSah`) dan
dipakai **baik oleh jalur database maupun mode demo**. Kalau hanya jalur
database yang memeriksa, bug alur baru muncul di produksi.

## Keputusan tampilan yang perlu dijaga

- **Kasir**: 2 kolom. Antrean konfirmasi di kiri (paling atas, paling kontras),
  meja + tagihan di kanan. Tombol ≥48 px. Uang rata kanan, angka tabular.
  Penolakan beralasan lewat baris inline, bukan modal.
- **Dapur**: latar gelap `forest-950`, tiga kolom Baru / Diproses / Siap.
  Layar menyala sepanjang hari di area teduh — gelap mengurangi silau. Catatan
  pesanan **tidak boleh dipotong**. Menit tunggu selalu angka; warna
  (kuning 10 mnt, merah 15 mnt) hanya penguat, supaya tetap terbaca oleh
  orang dengan buta warna.
- **Pelayan**: satu kolom, seluruh baris = tombol, tanpa input teks. Getar
  dulu, baru bunyi — pelayan memegang HP sambil berjalan.
- **Pelanggan**: nomor meja besar dan area, bukan nama kafe. Tombol Panggil dan
  Minta bill selalu berteks (bukan ikon saja).
- Semua ikon SVG garis sendiri (`app/components/order/Ikon.tsx`,
  `IkonDapur.tsx`). **Tidak ada emoji sebagai ikon.**
- Semua bunyi memakai WebAudio — tidak ada aset audio yang perlu diunduh.

## Yang belum ada (jangan dianggap selesai)

- **Login per peran** (`pengguna_internal.pin_hash` sudah ada kolomnya, alur
  masuknya belum). Portal staf saat ini terbuka bagi siapa pun yang tahu
  alamatnya. `/order/masuk` menyatakan ini terang-terangan, bukan menampilkan
  formulir sandi palsu.
- Pelanggan belum bisa membatalkan pesanan sendiri (P-11).
- Kasir belum bisa: pindah pesanan ke meja lain (K-06), batalkan pesanan/item
  dengan alasan (K-07), buat pesanan manual (K-13).
- Login per peran (bagian 13) dan penanda offline (bagian 14).
- Alamat lengkap kafe di struk.
- Pengaturan pajak/layanan masih lewat database; halaman admin hanya
  menampilkannya.

## Menguji

Alat uji ada di `/home/user/uji` (di luar repo):

- `alur.js` — 47 pemeriksaan API + screenshot semua portal.
- `pelanggan.js` — uji UI: tambah ke keranjang, kirim, ukur jeda status.
- `responsif.js` — screenshot 390 px, 430 px, 820 px, 1100 px.

```bash
cd /home/user/uji
LD_LIBRARY_PATH=/tmp/chrom/lib/lib node alur.js
```

Kalau `/tmp/chrom` hilang (tidak persist antar sesi), ekstrak ulang dari
tarball `@sparticuz/chromium`.
