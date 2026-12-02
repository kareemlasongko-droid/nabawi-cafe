/**
 * Uji bug yang ditemukan saat audit menyeluruh (2026-11-11).
 *
 * KENAPA BERKAS INI ADA
 * Tiga cacat di bawah ini lolos dari seluruh uji sebelumnya karena uji lama
 * memeriksa alur yang BENAR, bukan masukan yang salah. Ketiganya baru
 * ketahuan setelah dicoba langsung ke server dengan data yang tidak wajar.
 * Uji yang tinggal di repo membuatnya tidak bisa kembali diam-diam.
 *
 * Pakai:
 *   npm start
 *   node scripts/uji/bug-audit.mjs
 */

const BASE = process.env.BASE ?? "http://localhost:3000";
let lulus = 0;
let gagal = 0;
const kegagalan = [];

function cek(nama, syarat, detail = "") {
  if (syarat) {
    lulus++;
    console.log(`  LULUS  ${nama}${detail ? " — " + detail : ""}`);
  } else {
    gagal++;
    kegagalan.push(nama);
    console.log(`  GAGAL  ${nama}${detail ? " — " + detail : ""}`);
  }
}

const json = (p, opsi) => fetch(BASE + p, opsi).then(async (r) => ({ status: r.status, data: await r.json() }));
const waAudit = "08" + String(Date.now()).slice(-8) + String(Math.floor(Math.random() * 10));
const tamuAudit = { nama: "Tamu Audit", no_wa: waAudit, lewatiJamBuka: true };
const kirim = (body) =>
  json("/api/order/pesanan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...tamuAudit, ...body }),
  });


/**
 * Tagihan milik SATU pesanan, dibaca lewat /api/order/invoice.
 *
 * Dipakai alih-alih menebak dari daftar meja: satu meja bisa punya beberapa
 * pesanan (prabayar = satu tagihan per pesanan), jadi "tagihan meja 8"
 * bukan pertanyaan yang punya satu jawaban.
 */
async function bacaTagihan(idTagihan) {
  if (!idTagihan) return null;
  const r = await json(`/api/order/kasir`);
  for (const m of r.data.meja ?? []) {
    if (m.tagihan?.id === idTagihan) return m.tagihan;
    for (const t of m.tagihan_terbuka ?? []) {
      if (t.id === idTagihan) return t;
    }
  }
  return null;
}

/** Jumlah baris item yang masih dihitung pada tagihan pesanan ini. */
async function bacaItemTagihan(idPesanan) {
  const r = await json("/api/order/kasir");
  for (const m of r.data.meja ?? []) {
    const milikPesanan = (m.items_tagihan ?? []).filter(
      (i) => i.pesanan_id === idPesanan,
    );
    if (milikPesanan.length > 0) return milikPesanan.length;
  }
  return 0;
}

async function main() {
  console.log(`\n── Bug audit @ ${BASE} ──`);

  const menuRes = await fetch(BASE + "/api/order/menu/tersedia").then((r) => r.json());
  const menu = menuRes.menu ?? menuRes;
  const contoh = menu[0];

  // ── 1. menu_id palsu ────────────────────────────────────────────
  // Dulu mode demo menerimanya dan membuat item bernama "Menu 999999"
  // seharga Rp0. Jalur database menolaknya, jadi perilaku demo berbeda.
  const palsu = await kirim({
    meja: "1",
    sesi: "audit-palsu-" + Date.now(),
    items: [{ menu_id: 999999, jumlah: 1 }],
  });
  cek("menu_id tidak dikenal ditolak oleh validasi menu", palsu.status === 400 && /menu.*tidak dikenal/i.test(palsu.data.pesan), palsu.data.pesan);

  // ── 2. jumlah desimal ───────────────────────────────────────────
  // Math.floor diam-diam mengubah 1,9 menjadi 2 porsi.
  const desimal = await kirim({
    meja: "1",
    sesi: "audit-desimal-" + Date.now(),
    items: [{ menu_id: contoh.id, jumlah: 1.9 }],
  });
  cek("jumlah desimal ditolak oleh validasi jumlah", desimal.status === 400 && /jumlah item harus bilangan bulat/i.test(desimal.data.pesan), desimal.data.pesan);

  /*
    Sejak alur prabayar, `nama` dan `no_wa` WAJIB. Uji ini ditulis sebelum
    aturan itu ada, jadi permintaan sahnya ditolak 400 dengan pesan "Nama
    pemesan wajib diisi" — bukan karena jumlahnya salah. Data tamu
    dilengkapi di sini supaya yang diuji tetap JUMLAH, bukan validasi nama.
  */
  const tamu = { nama: "Tamu Audit", no_wa: waAudit, lewatiJamBuka: true };
  const bulat = await kirim({
    meja: "1",
    sesi: "audit-bulat-" + Date.now(),
    ...tamu,
    items: [{ menu_id: contoh.id, jumlah: 2 }],
  });
  cek("jumlah bulat tetap diterima", bulat.status === 200);

  /*
    Pesanan itu DIBATALKAN lagi sebelum uji selesai.

    Uji ini memang harus membuat pesanan sungguhan untuk membuktikan jumlah
    bulat diterima. Tetapi pesanan yang ditinggalkan dalam status "menunggu
    bayar" ikut terhitung di ringkasan kasir — dan uji lain
    (`riwayat:http`) membaca jumlah "belum dibayar" dari database yang sama.
    Akibatnya uji ini, yang seharusnya tidak meninggalkan jejak, membuat uji
    lain gagal dengan selisih tepat satu.

    Membatalkannya juga menguji jalur yang sudah ada: pesanan batal tidak
    dihitung sebagai belum dibayar.
  */
  if (bulat.status === 200) {
    await json("/api/order/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: bulat.data.pesanan?.id,
        ke: "dibatalkan",
        alasan: "pembersihan uji bug-audit",
      }),
    });
  }

  // ── 3. tagihan setelah pesanan dibatalkan ───────────────────────
  // Dulu total tetap Rp91.000 dengan daftar item kosong.
  const mejaUji = "8";
  const sesi = "audit-batal-" + Date.now();
  const buat = await kirim({
    meja: mejaUji,
    sesi,
    ...tamu,
    items: [{ menu_id: contoh.id, jumlah: 2 }],
  });
  if (buat.status !== 200) {
    cek("pesanan uji untuk pembatalan dibuat", false, buat.data.pesan);
  } else {
    const idPesanan = buat.data.pesanan.id;
    const idTagihan = buat.data.pesanan.tagihan_id;

    /*
      ── MEMBACA TAGIHAN MILIK PESANAN INI, BUKAN "TAGIHAN MEJA 8" ─────

      Versi lama mengambil `meja.find(...).tagihan` dari /api/order/kasir.
      Itu bekerja selama meja uji hanya punya SATU pesanan. Begitu ada
      pesanan lain di meja yang sama (cukup satu putaran uji sebelumnya),
      yang terbaca adalah tagihan pesanan orang lain — dan uji gagal
      padahal pembatalannya benar.

      Sekarang yang diperiksa adalah tagihan yang ID-nya dikembalikan
      server untuk pesanan ini. Itu memang yang dibatalkan.
    */
    const tagihanAwal = await bacaTagihan(idTagihan);
    cek(
      "tagihan terbentuk sebelum pembatalan",
      Boolean(tagihanAwal) && tagihanAwal.total > 0,
      `Rp${tagihanAwal?.total}`,
    );

    await json("/api/order/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: idPesanan, ke: "dibatalkan", alasan: "uji audit" }),
    });

    const tagihanAkhir = await bacaTagihan(idTagihan);
    const itemTersisa = await bacaItemTagihan(idPesanan);

    cek(
      "tagihan ikut nol setelah pesanan dibatalkan",
      tagihanAkhir?.total === 0 && itemTersisa === 0,
      `total Rp${tagihanAkhir?.total ?? "?"}, ${itemTersisa} item`,
    );
    cek(
      "biaya layanan tidak muncul di tagihan kosong",
      tagihanAkhir?.layanan === 0 && tagihanAkhir?.pajak === 0,
      `layanan ${tagihanAkhir?.layanan}, pajak ${tagihanAkhir?.pajak}`,
    );
  }

  // ── 4. masukan tidak wajar lain (jaring pengaman) ───────────────
  for (const [nama, body] of [
    ["tanpa body", undefined],
    ["items bukan array", { meja: "1", sesi: "x", items: "dua" }],
    ["jumlah negatif", { meja: "1", sesi: "x", items: [{ menu_id: contoh.id, jumlah: -3 }] }],
    ["jumlah nol", { meja: "1", sesi: "x", items: [{ menu_id: contoh.id, jumlah: 0 }] }],
    ["sesi kosong", { meja: "1", sesi: "", items: [{ menu_id: contoh.id, jumlah: 1 }] }],
  ]) {
    const r =
      body === undefined
        ? await json("/api/order/pesanan", { method: "POST" })
        : await kirim(body);
    cek(`masukan ditolak: ${nama}`, r.status === 400, r.data.pesan ?? "");
  }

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
