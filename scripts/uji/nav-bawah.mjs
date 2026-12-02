/**
 * Uji NAVIGASI portal staf — admin dan kasir memakai sidebar.
 *
 * ── KASIR PINDAH KE SIDEBAR (2026-11-02) ───────────────────────────────
 *
 * Kasir dulu memakai nav bawah yang sama dengan admin. Ia diganti sidebar
 * karena nav bawah menyembunyikan empat tujuan di balik ikon kecil sambil
 * membuang 72px tinggi layar yang justru paling sempit di tablet — dan
 * karena kasir bekerja sambil berdiri: tujuan yang selalu terlihat di
 * samping lebih cepat dijangkau daripada bilah yang harus dicari di kaki
 * layar.
 *
 * Kedua portal harus memiliki sidebar yang konsisten: menempel, tidak
 * tercetak, menampilkan seluruh tujuan, dan menandai pilihan aktif.
 *
 * ── MENGAPA UJI INI ADA ────────────────────────────────────────────────
 *
 * Navigasi portal staf pernah berubah beberapa kali; uji ini menjaga pola
 * sidebar tetap konsisten setelah admin beralih dari nav bawah.
 * Setiap perpindahan punya cara gagal yang berbeda dan tidak satu pun
 * menghasilkan galat:
 *
 *   · nav ada tetapi TERTUTUP isi halaman (z-index / posisi salah);
 *   · nav ada tetapi isi halaman tertutup nav karena tidak ada padding
 *     bawah — kartu terakhir, biasanya tombol bayar, tidak bisa ditekan;
 *   · tab tidak menandai dirinya aktif, jadi staf tidak tahu di mana ia;
 *   · nav ikut tercetak di struk.
 *
 * Semuanya hanya terlihat kalau ada yang memeriksa HTML yang dikirim
 * server. Uji ini melakukan itu — murah, dan gagal dengan pesan yang
 * menunjuk langsung ke penyebabnya.
 *
 * Jalankan (server menyala):
 *   BASE=http://127.0.0.1:3000 node scripts/uji/nav-bawah.mjs
 */

import { readFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3000";
const sumberAdmin = readFileSync(new URL("../../app/components/order/PortalAdmin.tsx", import.meta.url), "utf8");
const sumberMeja = readFileSync(new URL("../../app/components/order/TabMeja.tsx", import.meta.url), "utf8");
const sumberStok = readFileSync(new URL("../../app/components/order/TabStok.tsx", import.meta.url), "utf8");
const routeBiaya = readFileSync(new URL("../../app/api/order/biaya/route.ts", import.meta.url), "utf8");

let lulus = 0;
let gagal = 0;
const kegagalan = [];
const cek = (nama, syarat, detail = "") => {
  if (syarat) {
    lulus++;
    console.log(`  LULUS  ${nama}${detail ? " — " + detail : ""}`);
  } else {
    gagal++;
    kegagalan.push(nama);
    console.log(`  GAGAL  ${nama}${detail ? " — " + detail : ""}`);
  }
};

const TAB_ADMIN = ["Penjualan", "Menu", "Biaya", "Meja", "Stok", "Jam buka"];

/** Tujuan sidebar kasir, dalam urutan tampil. */
const TAB_KASIR = ["Antrean", "Meja", "Menu", "Laporan", "Riwayat"];

async function main() {
  console.log(`\n── Navigasi portal staf @ ${BASE} ──`);

  // ═══ KASIR: SIDEBAR ══════════════════════════════════════════════
  const kasirHtml = await (await fetch(BASE + "/order/kasir")).text();
  cek("kasir: halaman terbuka", kasirHtml.length > 0, `${kasirHtml.length} byte`);

  const bukaNav = kasirHtml.search(/<nav[^>]*aria-label="Navigasi Kasir"/i);
  const navKasir = bukaNav === -1 ? "" : kasirHtml.slice(bukaNav, kasirHtml.indexOf("</nav>", bukaNav) + 6);

  cek("kasir: sidebar berlabel untuk pembaca layar", /aria-label="Navigasi Kasir"/i.test(navKasir));

  /*
    Menempel di samping, bukan mengambang. `sticky top-0 h-dvh` membuat
    sidebar tetap terlihat saat isi digulir — kalau `h-dvh` hilang,
    sidebar setinggi isi (ribuan piksel) dan tombol di kakinya tidak
    pernah terjangkau.
  */
  cek(
    "kasir: sidebar menempel setinggi layar",
    navKasir.includes("sticky") && navKasir.includes("h-dvh"),
    "tanpa h-dvh, tombol di kaki sidebar tidak terjangkau",
  );

  /*
    Rail 72px di ponsel: cukup untuk ikon 24px + sasaran sentuh 44px,
    tidak memakan lebar isi. Angka ini yang diuji karena kalau melebar,
    360px menyisakan <290px untuk kartu antrean.
  */
  cek(
    "kasir: rail 72px di ponsel, sidebar dapat dibuka di tablet dan desktop",
    navKasir.includes("w-[4.5rem]") && navKasir.includes("md:w-[14.5rem]"),
    "72px < 768px, 232px ≥ 768px; tombol show/hide tersedia di semua lebar",
  );

  cek("kasir: sidebar tidak ikut tercetak", navKasir.includes("print:hidden"));

  cek(
    "kasir: sidebar tidak memakai baris geser horizontal",
    !navKasir.includes("overflow-x-auto"),
    "tujuan harus terlihat semua tanpa digeser",
  );

  const hilangKasir = TAB_KASIR.filter((t) => !navKasir.includes(">" + t + "<"));
  cek(
    `kasir: ${TAB_KASIR.length} tujuan semuanya ada (${TAB_KASIR.join(", ")})`,
    hilangKasir.length === 0,
    hilangKasir.length ? `tidak ada: ${hilangKasir.join(", ")}` : "",
  );

  cek(
    "kasir: tepat satu tujuan ditandai aktif",
    (navKasir.match(/aria-current="page"/g) ?? []).length === 1,
  );

  /*
    Isi tidak boleh dipaksa selebar layar + lebar sidebar. `min-w-0` pada
    kolom isi adalah satu-satunya hal yang mencegah flex item melebar
    mengikuti grid kartu — penyebab gulir horizontal paling sering saat
    sidebar dipasang.
  */
  cek(
    "kasir: kolom isi memakai min-w-0",
    kasirHtml.includes("min-w-0 flex-1") || /min-w-0[^"]{0,40}flex-1/.test(kasirHtml),
    "tanpa ini grid kartu melebar melewati layar",
  );

  cek(
    "kasir: nav bawah lama sudah tidak dipakai",
    !kasirHtml.includes('aria-label="Navigasi kasir" data-nav') &&
      !/fixed[^"]{0,60}inset-x-0[^"]{0,40}bottom-0/.test(kasirHtml),
    "kasir memakai sidebar, bukan bilah bawah",
  );

  // ═══ ADMIN: SIDEBAR ═══════════════════════════════════════════════
  const adminHtml = await (await fetch(BASE + "/order/admin")).text();
  cek("admin: halaman terbuka", adminHtml.length > 0, `${adminHtml.length} byte`);
  const bukaAdmin = adminHtml.search(/<nav[^>]*aria-label="Navigasi Admin"/i);
  const navAdmin = bukaAdmin === -1 ? "" : adminHtml.slice(bukaAdmin, adminHtml.indexOf("</nav>", bukaAdmin) + 6);
  cek("admin: sidebar berlabel untuk pembaca layar", /aria-label="Navigasi Admin"/i.test(navAdmin));
  cek("admin: sidebar menempel setinggi layar", navAdmin.includes("sticky") && navAdmin.includes("h-dvh"));
  cek("admin: sidebar dapat dibuka dan disembunyikan di semua lebar", navAdmin.includes("w-[4.5rem]") && navAdmin.includes("md:w-[14.5rem]") && navAdmin.includes("ml-auto grid size-9") && navAdmin.includes("aria-controls"));
  cek("admin: sidebar tidak ikut tercetak", navAdmin.includes("print:hidden"));
  cek("admin: navigasi bukan nav bawah", !/fixed[^"]{0,60}inset-x-0[^"]{0,40}bottom-0/.test(navAdmin));
  const hilangAdmin = TAB_ADMIN.filter((tujuan) => !navAdmin.includes(">" + tujuan + "<"));
  cek(`admin: ${TAB_ADMIN.length} tujuan tampil (${TAB_ADMIN.join(", ")})`, hilangAdmin.length === 0, hilangAdmin.join(", "));
  cek("admin: tepat satu tujuan aktif", (navAdmin.match(/aria-current="page"/g) ?? []).length === 1);
  cek("admin: kolom isi aman di samping sidebar", /min-w-0 flex-1/.test(adminHtml));
  cek(
    "admin: katalog menu berbentuk kartu yang menyesuaikan layar",
    sumberAdmin.includes("<ul className=\"space-y-3 p-3\"") &&
      sumberAdmin.includes("group flex min-w-0 overflow-hidden rounded-[0.875rem] border") &&
      sumberAdmin.includes("w-20 shrink-0") && sumberAdmin.includes("sm:w-32"),
  );
  cek("admin: kartu menampilkan foto produk dari foto_url", sumberAdmin.includes("src={m.foto_url}") && sumberAdmin.includes("object-cover"));
  cek("admin: foto produk dapat diatur di editor menu", sumberAdmin.includes("URL foto produk") && sumberAdmin.includes("foto_url: fotoUrl.trim() || null"));
  cek("admin: kartu menu menampilkan HPP bahan +10%", sumberAdmin.includes("TAMBAHAN_HPP_PERSEN") && sumberAdmin.includes("hppDenganTambahan(dataHpp.hpp)"));
  cek("admin: halaman default membuka Penjualan dan memuat datanya", /const \[tab, setTab\] = useState<[^;]+>\("penjualan"\)/.test(sumberAdmin) && sumberAdmin.includes('if (tab === "penjualan") void muatPenjualan();'));
  cek("admin: setelah menu baru disimpan langsung membuka tab stok", sumberAdmin.includes("setMenuResepAwalId(dibuat.id)") && sumberAdmin.includes('setTab("stok")'));
  cek("stok: tab resep otomatis memilih menu yang baru dibuat", sumberStok.includes('menuIdAwal ? "resep" : "bahan"') && sumberStok.includes("useState<number | null>(menuIdAwal)"));
  cek("admin: pengaturan biaya dapat disimpan", sumberAdmin.includes("/api/order/biaya") && routeBiaya.includes("export async function PATCH"));
  cek("admin: jam buka memiliki input hari kerja dan akhir pekan", sumberAdmin.includes("jamHariKerja") && sumberAdmin.includes("jamAkhirPekan"));
  cek("admin: daftar meja tidak menampilkan area", !/m\.area/.test(sumberMeja));
  cek("admin: nama meja dapat diedit dan disimpan", sumberMeja.includes("Nama meja") && sumberMeja.includes("/api/order/meja"));

  console.log(`\n═══ ${lulus} lulus, ${gagal} gagal ═══`);
  if (gagal > 0) {
    console.log("Yang gagal: " + kegagalan.join(", "));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("Uji berhenti karena kesalahan:", e.message);
  process.exit(1);
});
