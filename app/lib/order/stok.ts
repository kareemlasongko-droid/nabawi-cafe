/**
 * Stok bahan, pembelian, opname, dan HPP — lapisan database.
 *
 * ── ATURAN YANG DIJAGA BERKAS INI ────────────────────────────────────
 *
 * 1. **Stok tidak pernah ditulis langsung.** Semua perubahan lewat
 *    `gerakan_stok`. Saldo adalah hasil penjumlahan, bukan kolom yang
 *    di-PATCH. Kalau saldo bisa ditulis langsung, suatu saat ia akan
 *    berbeda dari riwayatnya dan tidak ada cara mengetahui mana yang benar.
 *
 * 2. **Potong stok SATU TEMPAT.** Hanya `potongStokPesanan()` — dipanggil
 *    dari satu titik di alur pembayaran. Fungsi ini idempoten lewat indeks
 *    unik `hpp_pesanan(item_id)`, jadi notifikasi pembayaran ganda tidak
 *    menggandakan pemakaian.
 *
 * 3. **Costing dikunci saat kejadian.** HPP memakai harga, yield, Q-Factor,
 *    dan kemasan yang berlaku saat pesanan lunas, bukan nilai hari ini.
 *    Laporan historis tidak berubah karena biaya diperbarui.
 *
 * 4. **Gagal potong stok TIDAK membatalkan pembayaran.** Uang sudah
 *    diterima; menolak mencatatnya karena stok bermasalah akan membuat
 *    kasir mengulang pembayaran. Kegagalan dikembalikan sebagai pesan
 *    untuk ditampilkan, bukan dilempar.
 */
import { db } from "./db";
import type { Hasil } from "./data";
import {
  hargaRataRataBaru,
  hargaEfektif,
  rincianHppMenu,
  rekomendasiHargaJual,
  kebutuhanBahan,
  marginKotor,
  nilaiOpname,
  nilaiPakai,
  rp,
  selisihOpname,
  statusBahan,
  totalHpp,
  type BarisPesanan,
  type BarisResep,
  type StatusStok,
} from "./hpp";

// ─────────────────────────────────────────────────────────────────────
// Tipe baris database
// ─────────────────────────────────────────────────────────────────────

export type Bahan = {
  id: number;
  nama: string;
  satuan: string;
  kategori: string;
  harga_satuan: number;
  yield_persen: number;
  stok_minimum: number;
  aktif: boolean;
  catatan: string;
};

export type BahanDenganSaldo = Bahan & {
  stok: number;
  status: StatusStok;
  /** Nilai rupiah stok yang ada sekarang, memakai harga rata-rata. */
  nilai: number;
};

type Gerakan = {
  bahan_id: number;
  jumlah: number;
  harga_satuan: number;
  nilai: number;
};

// ─────────────────────────────────────────────────────────────────────
// Bahan & saldo
// ─────────────────────────────────────────────────────────────────────

const KATEGORI_BAHAN_VALID = new Set([
  "Daging & protein",
  "Sayuran",
  "Bumbu",
  "Karbohidrat",
  "Susu & telur",
  "Minyak & saus",
  "Minuman",
  "Lainnya",
]);

/**
 * Saldo stok seluruh bahan.
 *
 * ── KENAPA DIJUMLAH DI SINI, BUKAN DI DATABASE ──────────────────────
 *
 * View dengan SUM akan lebih cepat, tetapi menambah objek skema yang
 * harus ikut dijaga saat migrasi. Untuk kafe dengan puluhan bahan (bukan
 * puluhan ribu), menarik seluruh gerakan lalu menjumlahkannya di sini
 * masih di bawah 50 ms — dan yang lebih penting: aturannya terbaca di
 * kode yang sama dengan aturan HPP.
 *
 * Kalau jumlah gerakan suatu saat melewati ~5000 baris, pindahkan ke
 * view dengan SUM — dan uji `uji:stok` akan menangkap kalau hasilnya
 * berbeda.
 */
export async function daftarBahan(): Promise<Hasil<BahanDenganSaldo[]>> {
  const [bahanRes, gerakRes] = await Promise.all([
    db<Bahan[]>("bahan", { q: "select=*&order=nama.asc" }),
    db<Gerakan[]>("gerakan_stok", { q: "select=bahan_id,jumlah,harga_satuan,nilai" }),
  ]);
  if (!bahanRes.ok) return { ok: false, pesan: bahanRes.pesan };
  if (!gerakRes.ok) return { ok: false, pesan: gerakRes.pesan };

  const saldo = new Map<number, number>();
  // Bahan yang punya gerakan apa pun sudah "pernah dicatat". Dibedakan dari
  // saldo 0 yang berarti belum pernah ada pembelian/opname sama sekali.
  const pernahDicatat = new Set<number>();
  for (const g of gerakRes.data) {
    saldo.set(g.bahan_id, (saldo.get(g.bahan_id) ?? 0) + Number(g.jumlah));
    pernahDicatat.add(g.bahan_id);
  }

  return {
    ok: true,
    data: bahanRes.data.map((b) => {
      const stok = Math.round((saldo.get(b.id) ?? 0) * 1000) / 1000;
      return {
        ...b,
        stok,
        status: statusBahan(stok, b.stok_minimum, pernahDicatat.has(b.id)),
        nilai: rp(stok * b.harga_satuan),
      };
    }),
  };
}

/** Bahan yang perlu dipesan: habis atau di bawah minimum. */
export async function bahanPerluDipesan(): Promise<Hasil<BahanDenganSaldo[]>> {
  const r = await daftarBahan();
  if (!r.ok) return r;
  return {
    ok: true,
    // "belum dicatat" memang perlu diisi stoknya, tetapi bukan karena
    // kehabisan — ia tetap masuk daftar, dengan alasannya sendiri.
    data: r.data.filter((b) => b.aktif && b.status !== "cukup"),
  };
}

export async function buatBahan(masuk: {
  nama: string;
  satuan: string;
  kategori?: string;
  harga_satuan: number;
  yield_persen?: number;
  stok_minimum?: number;
  stok_awal?: number;
  oleh: string;
}): Promise<Hasil<Bahan>> {
  const nama = masuk.nama.trim();
  const satuan = masuk.satuan.trim();
  if (!nama) return { ok: false, pesan: "Nama bahan wajib diisi." };
  if (!satuan) return { ok: false, pesan: "Satuan wajib diisi (mis. gram, ml, pcs)." };
  if (!Number.isFinite(masuk.harga_satuan) || masuk.harga_satuan < 0) {
    return { ok: false, pesan: "Harga satuan tidak sah." };
  }
  const yieldPersen = masuk.yield_persen ?? 100;
  if (!Number.isFinite(yieldPersen) || yieldPersen < 1 || yieldPersen > 100) {
    return { ok: false, pesan: "Yield harus antara 1 dan 100 persen." };
  }

  /*
    INSERT bahan dan INSERT gerakan awal TIDAK atomik (PostgREST tanpa
    transaksi). Kalau langkah kedua gagal, bahan tetap ada dengan stok 0 —
    dan itu keadaan yang benar, bukan rusak: pengguna tinggal mengisi
    stok lewat pembelian atau opname. Kegagalannya dikembalikan sebagai
    peringatan supaya tidak diam-diam dianggap berhasil.
  */
  const r = await db<Bahan[]>("bahan", {
    method: "POST",
    prefer: "return=representation",
    q: "select=*",
    body: {
      nama,
      satuan,
      kategori: KATEGORI_BAHAN_VALID.has(masuk.kategori ?? "Lainnya") ? masuk.kategori ?? "Lainnya" : "Lainnya",
      harga_satuan: rp(masuk.harga_satuan),
      yield_persen: yieldPersen,
      stok_minimum: Number(masuk.stok_minimum ?? 0) || 0,
    },
  });
  if (!r.ok) return { ok: false, pesan: r.pesan };
  const bahan = r.data[0];

  const awal = Number(masuk.stok_awal ?? 0);
  if (awal > 0) {
    const g = await db("gerakan_stok", {
      method: "POST",
      body: {
        bahan_id: bahan.id,
        jenis: "awal",
        jumlah: awal,
        harga_satuan: bahan.harga_satuan,
        nilai: rp(awal * bahan.harga_satuan),
        oleh: masuk.oleh,
        catatan: "Stok awal saat bahan dibuat",
      },
    });
    if (!g.ok) {
      return {
        ok: false,
        pesan: `Bahan tersimpan, tetapi stok awalnya gagal dicatat (${g.pesan}). Isi lewat pembelian atau opname.`,
      };
    }
  }

  return { ok: true, data: bahan };
}

export async function ubahBahan(
  id: number,
  patch: Partial<Pick<Bahan, "nama" | "satuan" | "kategori" | "yield_persen" | "stok_minimum" | "aktif" | "catatan">>,
): Promise<Hasil<Bahan>> {
  /*
    `harga_satuan` SENGAJA tidak bisa diubah langsung.

    Harga hanya berubah lewat pembelian, karena hanya pembelian yang
    menyimpan alasan perubahan (supplier, tanggal, jumlah). Kalau harga
    bisa disunting langsung, HPP yang sudah terkunci di pesanan lama akan
    berbeda dari harga bahan sekarang tanpa ada dokumen yang menjelaskan —
    dan saat pemilik bertanya "kenapa HPP bulan ini beda", jawabannya tidak
    akan ada di mana pun.

    Untuk mengoreksi harga karena salah input, pakai pembelian koreksi.
  */
  if (!Object.keys(patch).length) return { ok: false, pesan: "Tidak ada yang diubah." };
  const body: Partial<Pick<Bahan, "nama" | "satuan" | "kategori" | "yield_persen" | "stok_minimum" | "aktif" | "catatan">> = {
    ...patch,
  };
  if (body.nama !== undefined) {
    body.nama = body.nama.trim();
    if (!body.nama) return { ok: false, pesan: "Nama bahan wajib diisi." };
  }
  if (body.satuan !== undefined) {
    body.satuan = body.satuan.trim();
    if (!body.satuan) return { ok: false, pesan: "Satuan bahan wajib diisi." };
  }
  if (body.kategori !== undefined && !KATEGORI_BAHAN_VALID.has(body.kategori)) {
    return { ok: false, pesan: "Kategori bahan tidak dikenal." };
  }
  if (body.yield_persen !== undefined && (!Number.isFinite(body.yield_persen) || body.yield_persen < 1 || body.yield_persen > 100)) {
    return { ok: false, pesan: "Yield harus antara 1 dan 100 persen." };
  }
  if (body.stok_minimum !== undefined && (!Number.isFinite(body.stok_minimum) || body.stok_minimum < 0)) {
    return { ok: false, pesan: "Stok minimum tidak sah." };
  }
  if (body.catatan !== undefined) {
    body.catatan = body.catatan.trim();
  }
  const r = await db<Bahan[]>("bahan", {
    method: "PATCH",
    prefer: "return=representation",
    q: `id=eq.${id}&select=*`,
    body,
  });
  if (!r.ok) return { ok: false, pesan: r.pesan };
  if (!r.data[0]) return { ok: false, pesan: "Bahan tidak ditemukan." };
  return { ok: true, data: r.data[0] };
}

// ─────────────────────────────────────────────────────────────────────
// Resep
// ─────────────────────────────────────────────────────────────────────

export type BarisResepTampil = {
  bahan_id: number;
  nama: string;
  satuan: string;
  jumlah: number;
  harga_satuan: number;
  harga_efektif: number;
  biaya: number;
  perkiraan: boolean;
};

/**
 * Resep satu menu + HPP satu porsinya.
 *
 * `hpp` = 0 dan `lengkap = false` bila ada bahan tanpa harga. Menu tanpa
 * resep mengembalikan daftar kosong dengan `lengkap = false` — bukan galat,
 * karena memang belum diisi.
 */
export async function resepMenu(menuId: number): Promise<
  Hasil<{
    baris: BarisResepTampil[];
    hpp: number;
    hpp_bahan: number;
    q_factor_persen: number;
    hpp_q_factor: number;
    biaya_kemasan: number;
    lengkap: boolean;
    perkiraan: boolean;
  }>
> {
  const [resepRes, bahanRes, menuRes] = await Promise.all([
    db<{ bahan_id: number; jumlah: number; perkiraan: boolean }[]>("resep_menu", {
      q: `select=bahan_id,jumlah,perkiraan&menu_id=eq.${menuId}`,
    }),
    db<Bahan[]>("bahan", { q: "select=*" }),
    db<{ q_factor_persen: number; biaya_kemasan: number }[]>("menu", {
      q: `select=q_factor_persen,biaya_kemasan&id=eq.${menuId}&limit=1`,
    }),
  ]);
  if (!resepRes.ok) return { ok: false, pesan: resepRes.pesan };
  if (!bahanRes.ok) return { ok: false, pesan: bahanRes.pesan };
  if (!menuRes.ok) return { ok: false, pesan: menuRes.pesan };

  const peta = new Map(bahanRes.data.map((b) => [b.id, b]));
  const baris: BarisResepTampil[] = resepRes.data.map((r) => {
    const b = peta.get(r.bahan_id);
    const harga = b?.harga_satuan ?? 0;
    const efektif = hargaEfektif(harga, b?.yield_persen ?? 100);
    return {
      bahan_id: r.bahan_id,
      nama: b?.nama ?? `Bahan #${r.bahan_id}`,
      satuan: b?.satuan ?? "",
      jumlah: Number(r.jumlah),
      harga_satuan: harga,
      harga_efektif: efektif,
      biaya: rp(Number(r.jumlah) * efektif),
      perkiraan: r.perkiraan,
    };
  });

  const hppBahan = baris.reduce((n, b) => n + b.biaya, 0);
  const qFactor = Number(menuRes.data[0]?.q_factor_persen ?? 0);
  const biayaKemasan = Number(menuRes.data[0]?.biaya_kemasan ?? 0);
  const rincian = rincianHppMenu(hppBahan, qFactor, biayaKemasan);
  const lengkap = baris.length > 0 && baris.every((b) => b.harga_satuan > 0);
  return {
    ok: true,
    data: {
      baris,
      hpp: rincian.total,
      hpp_bahan: rincian.hppBahan,
      q_factor_persen: rincian.qFactorPersen,
      hpp_q_factor: rincian.hppQFactor,
      biaya_kemasan: rincian.biayaKemasan,
      lengkap,
      perkiraan: baris.some((b) => b.perkiraan),
    },
  };
}

/**
 * Simpan resep satu menu — MENGGANTI seluruh isinya.
 *
 * Mengganti, bukan menambah: resep yang disunting di layar adalah daftar
 * lengkap. Kalau baris yang dihapus di layar tidak ikut terhapus di
 * database, bahan yang sudah tidak dipakai tetap terpotong setiap kali
 * menu itu terjual — dan stok akan menyusut tanpa penjelasan.
 */
export async function simpanResep(
  menuId: number,
  baris: { bahan_id: number; jumlah: number; perkiraan?: boolean }[],
  qFactorPersen = 0,
): Promise<Hasil<{ jumlah: number }>> {
  const bersih = baris.filter((b) => Number(b.jumlah) > 0);
  const bahanDipakai = new Set<number>();
  for (const b of bersih) {
    if (!Number.isInteger(b.bahan_id) || b.bahan_id <= 0) {
      return { ok: false, pesan: "Bahan pada resep tidak sah." };
    }
    if (!Number.isFinite(b.jumlah) || b.jumlah <= 0) {
      return { ok: false, pesan: "Jumlah bahan harus lebih dari 0." };
    }
    if (bahanDipakai.has(b.bahan_id)) {
      return { ok: false, pesan: "Bahan yang sama tidak boleh ditambahkan dua kali dalam satu resep." };
    }
    bahanDipakai.add(b.bahan_id);
  }

  if (bersih.length === 0) {
    return { ok: false, pesan: "Resep harus berisi minimal satu bahan; menu tanpa resep tidak bisa diterbitkan." };
  }
  if (!Number.isFinite(qFactorPersen) || qFactorPersen < 0 || qFactorPersen > 100) {
    return { ok: false, pesan: "Q-Factor harus antara 0 dan 100 persen." };
  }

  // Satu RPC PostgreSQL mengganti seluruh resep dalam satu transaksi. Bila
  // insert melanggar FK/constraint, PostgreSQL membatalkan DELETE juga dan
  // resep sebelumnya tetap utuh.
  const tulis = await db("rpc/simpan_resep_menu", {
    method: "POST",
    body: {
      p_menu_id: menuId,
      p_baris: bersih.map((b) => ({
        bahan_id: b.bahan_id,
        jumlah: Number(b.jumlah),
        // Resep yang diketik manusia dianggap sudah diverifikasi.
        perkiraan: b.perkiraan ?? false,
      })),
      p_q_factor_persen: qFactorPersen,
    },
  });
  if (!tulis.ok) return { ok: false, pesan: tulis.pesan };
  return { ok: true, data: { jumlah: bersih.length } };
}

/** Hapus resep dan nonaktifkan menu dalam satu transaksi database. */
export async function hapusResepMenu(
  menuId: number,
): Promise<Hasil<{ jumlah: number }>> {
  if (!Number.isInteger(menuId) || menuId <= 0) {
    return { ok: false, pesan: "Menu tidak sah." };
  }
  const hasil = await db("rpc/hapus_resep_menu", {
    method: "POST",
    body: { p_menu_id: menuId },
  });
  if (!hasil.ok) return { ok: false, pesan: hasil.pesan };
  return { ok: true, data: { jumlah: 0 } };
}

export type BarisResepMasterTampil = {
  bahan_id: number;
  nama: string;
  satuan: string;
  jumlah: number;
  harga_satuan: number;
  harga_efektif: number;
  biaya: number;
};

export type ResepMasterTampil = {
  id: number;
  nama: string;
  q_factor_persen: number;
  biaya_kemasan: number;
  harga_jual: number;
  harga_rekomendasi: number;
  hpp_bahan: number;
  hpp_q_factor: number;
  hpp: number;
  lengkap: boolean;
  jumlah_bahan: number;
  baris: BarisResepMasterTampil[];
  dipakai_menu: { id: number; nama: string }[];
};

/** Daftar resep master berdiri sendiri lengkap dengan rincian HPP, 2x rekomendasi harga, dan menu tertaut. */
export async function daftarResepMaster(): Promise<Hasil<ResepMasterTampil[]>> {
  const [resepRes, rbRes, bahanRes, menuRes] = await Promise.all([
    db<{
      id: number;
      nama: string;
      q_factor_persen: number;
      biaya_kemasan: number;
      harga_jual: number;
    }[]>("resep", {
      q: "select=id,nama,q_factor_persen,biaya_kemasan,harga_jual&order=nama.asc",
    }),
    db<{ resep_id: number; bahan_id: number; jumlah: number }[]>("resep_bahan", {
      q: "select=resep_id,bahan_id,jumlah",
    }),
    db<Bahan[]>("bahan", { q: "select=*" }),
    db<{ id: number; nama: string; resep_id: number | null }[]>("menu", {
      q: "select=id,nama,resep_id&order=nama.asc",
    }),
  ]);
  if (!resepRes.ok) return { ok: false, pesan: resepRes.pesan };
  if (!rbRes.ok) return { ok: false, pesan: rbRes.pesan };
  if (!bahanRes.ok) return { ok: false, pesan: bahanRes.pesan };
  if (!menuRes.ok) return { ok: false, pesan: menuRes.pesan };

  const petaBahan = new Map(bahanRes.data.map((b) => [b.id, b]));
  const barisPerResep = new Map<number, BarisResepMasterTampil[]>();
  for (const rb of rbRes.data) {
    const b = petaBahan.get(rb.bahan_id);
    const hargaSatuan = b?.harga_satuan ?? 0;
    const efektif = hargaEfektif(hargaSatuan, b?.yield_persen ?? 100);
    const jumlah = Number(rb.jumlah);
    const daftar = barisPerResep.get(rb.resep_id) ?? [];
    daftar.push({
      bahan_id: rb.bahan_id,
      nama: b?.nama ?? `Bahan #${rb.bahan_id}`,
      satuan: b?.satuan ?? "",
      jumlah,
      harga_satuan: hargaSatuan,
      harga_efektif: efektif,
      biaya: rp(jumlah * efektif),
    });
    barisPerResep.set(rb.resep_id, daftar);
  }

  const menuPerResep = new Map<number, { id: number; nama: string }[]>();
  for (const m of menuRes.data) {
    if (m.resep_id == null) continue;
    const daftar = menuPerResep.get(m.resep_id) ?? [];
    daftar.push({ id: m.id, nama: m.nama });
    menuPerResep.set(m.resep_id, daftar);
  }

  return {
    ok: true,
    data: resepRes.data.map((r) => {
      const baris = barisPerResep.get(r.id) ?? [];
      const hppBahan = baris.reduce((n, b) => n + b.biaya, 0);
      const qFactor = Number(r.q_factor_persen ?? 0);
      const biayaKemasan = Number(r.biaya_kemasan ?? 0);
      const rincian = rincianHppMenu(hppBahan, qFactor, biayaKemasan);
      const hargaRekomendasi = rekomendasiHargaJual(rincian.total);
      const hargaJual = Number(r.harga_jual ?? 0);
      const lengkap = baris.length > 0 && baris.every((b) => b.harga_satuan > 0);
      return {
        id: r.id,
        nama: r.nama,
        q_factor_persen: rincian.qFactorPersen,
        biaya_kemasan: rincian.biayaKemasan,
        harga_jual: hargaJual > 0 ? hargaJual : hargaRekomendasi,
        harga_rekomendasi: hargaRekomendasi,
        hpp_bahan: rincian.hppBahan,
        hpp_q_factor: rincian.hppQFactor,
        hpp: rincian.total,
        lengkap,
        jumlah_bahan: baris.length,
        baris,
        dipakai_menu: menuPerResep.get(r.id) ?? [],
      };
    }),
  };
}

/** Simpan atau perbarui resep master berdiri sendiri (dan sinkronkan menu tertaut secara atomik). */
export async function simpanResepMaster(masuk: {
  resep_id?: number | null;
  nama: string;
  baris: { bahan_id: number; jumlah: number }[];
  q_factor_persen?: number;
  biaya_kemasan?: number;
  harga_jual?: number;
}): Promise<Hasil<{ id: number }>> {
  const nama = masuk.nama.trim().slice(0, 80);
  if (!nama) return { ok: false, pesan: "Nama resep wajib diisi." };

  const bersih = masuk.baris.filter((b) => Number(b.jumlah) > 0);
  const bahanDipakai = new Set<number>();
  for (const b of bersih) {
    if (!Number.isInteger(b.bahan_id) || b.bahan_id <= 0) {
      return { ok: false, pesan: "Bahan pada resep tidak sah." };
    }
    if (!Number.isFinite(b.jumlah) || b.jumlah <= 0) {
      return { ok: false, pesan: "Jumlah bahan harus lebih dari 0." };
    }
    if (bahanDipakai.has(b.bahan_id)) {
      return { ok: false, pesan: "Bahan yang sama tidak boleh ditambahkan dua kali dalam satu resep." };
    }
    bahanDipakai.add(b.bahan_id);
  }
  if (bersih.length === 0) {
    return { ok: false, pesan: "Resep harus berisi minimal satu bahan." };
  }

  const qFactor = Number(masuk.q_factor_persen ?? 0);
  if (!Number.isFinite(qFactor) || qFactor < 0 || qFactor > 100) {
    return { ok: false, pesan: "Q-Factor harus antara 0 dan 100 persen." };
  }
  const biayaKemasan = Math.round(Number(masuk.biaya_kemasan ?? 0));
  if (!Number.isFinite(biayaKemasan) || biayaKemasan < 0) {
    return { ok: false, pesan: "Biaya kemasan tidak boleh negatif." };
  }
  const hargaJual = Math.round(Number(masuk.harga_jual ?? 0));
  if (!Number.isFinite(hargaJual) || hargaJual < 0) {
    return { ok: false, pesan: "Harga jual tidak boleh negatif." };
  }

  const idResep = masuk.resep_id && Number.isInteger(masuk.resep_id) && masuk.resep_id > 0
    ? masuk.resep_id
    : null;
  const tulis = await db<number>("rpc/simpan_resep_master", {
    method: "POST",
    body: {
      p_resep_id: idResep,
      p_nama: nama,
      p_baris: bersih.map((b) => ({ bahan_id: b.bahan_id, jumlah: Number(b.jumlah) })),
      p_q_factor_persen: qFactor,
      p_biaya_kemasan: biayaKemasan,
      p_harga_jual: hargaJual,
    },
  });
  if (!tulis.ok) return { ok: false, pesan: tulis.pesan };
  const idBaru = Number(tulis.data);
  if (!Number.isInteger(idBaru) || idBaru <= 0) {
    return { ok: false, pesan: "Resep gagal disimpan." };
  }
  return { ok: true, data: { id: idBaru } };
}

/** Hapus resep master jika belum dipakai oleh menu mana pun. */
export async function hapusResepMaster(resepId: number): Promise<Hasil<{ id: number }>> {
  if (!Number.isInteger(resepId) || resepId <= 0) {
    return { ok: false, pesan: "Resep tidak sah." };
  }
  const res = await db("rpc/hapus_resep_master", {
    method: "POST",
    body: { p_resep_id: resepId },
  });
  if (!res.ok) return { ok: false, pesan: res.pesan };
  return { ok: true, data: { id: resepId } };
}

/** HPP satu porsi seluruh menu, untuk tab HPP di admin. */
export async function hppSemuaMenu(): Promise<
  Hasil<
    {
      menu_id: number;
      nama: string;
      harga: number;
      kategori_id: number | null;
      hpp: number;
      hpp_bahan: number;
      hpp_q_factor: number;
      q_factor_persen: number;
      biaya_kemasan: number;
      foodCostPersen: number | null;
      laba: number;
      persen: number | null;
      lengkap: boolean;
      perkiraan: boolean;
      jumlah_bahan: number;
    }[]
  >
> {
  const [menuRes, resepRes, bahanRes] = await Promise.all([
    db<{ id: number; nama: string; harga: number; kategori_id: number | null; q_factor_persen: number; biaya_kemasan: number }[]>("menu", {
      q: "select=id,nama,harga,kategori_id,q_factor_persen,biaya_kemasan&order=nama.asc",
    }),
    db<{ menu_id: number; bahan_id: number; jumlah: number; perkiraan: boolean }[]>("resep_menu", {
      q: "select=menu_id,bahan_id,jumlah,perkiraan",
    }),
    db<Bahan[]>("bahan", { q: "select=id,harga_satuan,yield_persen" }),
  ]);
  if (!menuRes.ok) return { ok: false, pesan: menuRes.pesan };
  if (!resepRes.ok) return { ok: false, pesan: resepRes.pesan };
  if (!bahanRes.ok) return { ok: false, pesan: bahanRes.pesan };

  const bahanPerId = new Map(bahanRes.data.map((b) => [b.id, b]));
  const perMenu = new Map<number, { biaya: number; kosong: boolean; perkiraan: boolean; n: number }>();
  for (const r of resepRes.data) {
    const k = perMenu.get(r.menu_id) ?? { biaya: 0, kosong: false, perkiraan: false, n: 0 };
    const bahan = bahanPerId.get(r.bahan_id);
    const h = bahan?.harga_satuan ?? 0;
    if (h <= 0) k.kosong = true;
    k.biaya += rp(Number(r.jumlah) * hargaEfektif(h, bahan?.yield_persen ?? 100));
    k.n += 1;
    if (r.perkiraan) k.perkiraan = true;
    perMenu.set(r.menu_id, k);
  }

  return {
    ok: true,
    data: menuRes.data.map((m) => {
      const k = perMenu.get(m.id);
      const rincian = rincianHppMenu(k?.biaya ?? 0, m.q_factor_persen ?? 0, m.biaya_kemasan ?? 0);
      const hpp = rincian.total;
      const { laba, persen } = marginKotor(m.harga, hpp);
      return {
        menu_id: m.id,
        nama: m.nama,
        harga: m.harga,
        kategori_id: m.kategori_id,
        hpp,
        hpp_bahan: rincian.hppBahan,
        hpp_q_factor: rincian.hppQFactor,
        q_factor_persen: rincian.qFactorPersen,
        biaya_kemasan: rincian.biayaKemasan,
        foodCostPersen: m.harga > 0 ? rp(hpp / m.harga * 1000) / 10 : null,
        laba,
        persen,
        lengkap: !!k && k.n > 0 && !k.kosong,
        perkiraan: k?.perkiraan ?? false,
        jumlah_bahan: k?.n ?? 0,
      };
    }),
  };
}

// ─────────────────────────────────────────────────────────────────────
// Pembelian
// ─────────────────────────────────────────────────────────────────────

export type Pembelian = {
  id: number;
  nomor: string;
  supplier: string;
  no_nota: string;
  total: number;
  dibayar: boolean;
  catatan: string;
  oleh: string;
  dibeli_at: string;
};

export type PembelianItem = {
  id: number;
  pembelian_id: number;
  bahan_id: number;
  jumlah: number;
  harga_satuan: number;
};

/**
 * Catat pembelian: dokumen + item + gerakan stok + harga rata-rata baru.
 *
 * ── URUTAN YANG DIPAKAI ─────────────────────────────────────────────
 *
 *  1. dokumen pembelian (nomor unik — ini yang mencegah pencatatan ganda)
 *  2. item
 *  3. gerakan stok per bahan
 *  4. harga rata-rata bahan diperbarui
 *
 * Kalau langkah mana pun gagal, pembelian sudah tercatat dan bisa
 * diperbaiki manual. Yang TIDAK boleh terjadi adalah kebalikannya: stok
 * naik tetapi tidak ada dokumen yang menjelaskan dari mana.
 */
export async function catatPembelian(masuk: {
  supplier: string;
  no_nota?: string;
  item: {
    bahan_id: number;
    jumlah: number;
    /** Bentuk baru: total yang dibayar untuk jumlah ini. */
    total_harga?: number;
    /** Kompatibilitas dengan klien lama yang mengirim harga per satuan. */
    harga_satuan?: number;
  }[];
  dibayar?: boolean;
  catatan?: string;
  oleh: string;
  dibeli_at?: string;
}): Promise<Hasil<{ pembelian: Pembelian; diperbarui: number }>> {
  const supplier = masuk.supplier.trim();
  if (!supplier) return { ok: false, pesan: "Nama supplier wajib diisi." };
  const item = masuk.item
    .filter((i) => Number(i.jumlah) > 0)
    .map((i) => {
      const jumlah = Number(i.jumlah);
      if (i.total_harga !== undefined) {
        const total_harga = Number(i.total_harga);
        return {
          bahan_id: i.bahan_id,
          jumlah,
          // Harga satuan pada database berupa rupiah bulat; nilai total
          // nota tetap disimpan persis pada dokumen dan gerakan stok.
          harga_satuan: rp(total_harga / jumlah),
          total_harga: rp(total_harga),
        };
      }
      const harga_satuan = Number(i.harga_satuan);
      return {
        bahan_id: i.bahan_id,
        jumlah,
        harga_satuan,
        total_harga: rp(jumlah * harga_satuan),
      };
    });
  if (item.length === 0) return { ok: false, pesan: "Pembelian harus berisi minimal satu bahan." };
  for (const i of item) {
    if (!Number.isFinite(i.jumlah) || i.jumlah <= 0) {
      return { ok: false, pesan: "Jumlah pembelian tidak sah." };
    }
    if (!Number.isFinite(i.total_harga) || i.total_harga < 0) {
      return { ok: false, pesan: "Total harga pembelian tidak sah." };
    }
    if (!Number.isFinite(i.harga_satuan) || i.harga_satuan < 0) {
      return { ok: false, pesan: "Harga satuan tidak sah." };
    }
  }

  const total = item.reduce((n, i) => n + i.total_harga, 0);
  const nomor = `BLI-${Date.now().toString(36).toUpperCase()}`;

  const dok = await db<Pembelian[]>("pembelian", {
    method: "POST",
    prefer: "return=representation",
    q: "select=*",
    body: {
      nomor,
      supplier,
      no_nota: (masuk.no_nota ?? "").trim(),
      total,
      dibayar: masuk.dibayar ?? true,
      catatan: masuk.catatan ?? "",
      oleh: masuk.oleh,
      ...(masuk.dibeli_at ? { dibeli_at: masuk.dibeli_at } : {}),
    },
  });
  if (!dok.ok) {
    // 23505 pada indeks (supplier, no_nota) = nota ini sudah pernah dicatat.
    if (/duplicate|23505/i.test(dok.pesan)) {
      return {
        ok: false,
        pesan: `Nota "${masuk.no_nota}" dari ${supplier} sudah pernah dicatat.`,
      };
    }
    return { ok: false, pesan: dok.pesan };
  }
  const pembelian = dok.data[0];

  const tulisItem = await db<PembelianItem[]>("pembelian_item", {
    method: "POST",
    prefer: "return=representation",
    q: "select=*",
    body: item.map((i) => ({
      pembelian_id: pembelian.id,
      bahan_id: i.bahan_id,
      jumlah: Number(i.jumlah),
      harga_satuan: rp(i.harga_satuan),
    })),
  });
  if (!tulisItem.ok) {
    return {
      ok: false,
      pesan: `Pembelian ${nomor} tercatat tetapi itemnya gagal disimpan (${tulisItem.pesan}). Stok belum bertambah.`,
    };
  }

  /*
    Satu gerakan per bahan — kalau satu nota memuat bahan yang sama dua
    kali (pembelian dua batch dengan harga beda), keduanya digabung setelah
    harga rata-ratanya dihitung, supaya gerakan stok tidak bercabang dua
    untuk bahan yang sama di nota yang sama.
  */
  const perBahan = new Map<number, { jumlah: number; nilai: number }>();
  for (const i of item) {
    const k = perBahan.get(i.bahan_id) ?? { jumlah: 0, nilai: 0 };
    k.jumlah += Number(i.jumlah);
    k.nilai += i.total_harga;
    perBahan.set(i.bahan_id, k);
  }

  const semuaBahan = await db<Bahan[]>("bahan", { q: "select=*" });
  if (!semuaBahan.ok) {
    return { ok: false, pesan: `Pembelian ${nomor} tercatat, tetapi bahan gagal dibaca (${semuaBahan.pesan}).` };
  }
  const saldo = await saldoPerBahan(semuaBahan.data.map((b) => b.id));
  if (!saldo.ok) {
    return { ok: false, pesan: `Pembelian ${nomor} tercatat, tetapi saldo stok gagal dibaca (${saldo.pesan}).` };
  }

  const gerakan: Record<string, unknown>[] = [];
  const perubahanHarga: { id: number; harga: number }[] = [];

  for (const [bahan_id, k] of perBahan) {
    const bahan = semuaBahan.data.find((b) => b.id === bahan_id);
    if (!bahan) continue;
    const hargaMasuk = rp(k.nilai / k.jumlah);
    const stokLama = saldo.data.get(bahan_id) ?? 0;
    const hargaBaru = hargaRataRataBaru(stokLama, bahan.harga_satuan, k.jumlah, hargaMasuk);
    perubahanHarga.push({ id: bahan_id, harga: hargaBaru });

    gerakan.push({
      bahan_id,
      jenis: "beli",
      jumlah: k.jumlah,
      harga_satuan: hargaMasuk,
      nilai: k.nilai,
      pembelian_id: pembelian.id,
      oleh: masuk.oleh,
      catatan: `${supplier}${masuk.no_nota ? ` · nota ${masuk.no_nota}` : ""}`,
    });
  }

  const geser = await db("gerakan_stok", { method: "POST", body: gerakan });
  if (!geser.ok) {
    return {
      ok: false,
      pesan: `Pembelian ${nomor} dan itemnya tercatat, tetapi stok gagal diperbarui (${geser.pesan}). Catat ulang lewat opname.`,
    };
  }

  /*
    Harga rata-rata diperbarui SETELAH gerakan stok tersimpan.

    Urutan ini penting: kalau harga diperbarui lebih dulu lalu penyimpanan
    gerakan gagal, harga bahan akan mencerminkan pembelian yang tidak ada
    di buku besar. Dengan urutan ini, kegagalan paling buruk membuat harga
    tertinggal satu pembelian — dan itu bisa dikoreksi tanpa menyentuh
    riwayat stok.
  */
  let diperbarui = 0;
  for (const p of perubahanHarga) {
    const r = await db("bahan", { method: "PATCH", q: `id=eq.${p.id}`, body: { harga_satuan: p.harga } });
    if (r.ok) diperbarui += 1;
  }

  return { ok: true, data: { pembelian, diperbarui } };
}

/** Saldo stok per bahan — dipakai internal. */
export async function saldoPerBahan(ids?: number[]): Promise<Hasil<Map<number, number>>> {
  const q = ids?.length
    ? `select=bahan_id,jumlah&bahan_id=in.(${ids.join(",")})`
    : "select=bahan_id,jumlah";
  const r = await db<{ bahan_id: number; jumlah: number }[]>("gerakan_stok", { q });
  if (!r.ok) return { ok: false, pesan: r.pesan };
  const peta = new Map<number, number>();
  for (const g of r.data) {
    peta.set(g.bahan_id, (peta.get(g.bahan_id) ?? 0) + Number(g.jumlah));
  }
  return { ok: true, data: peta };
}

export type PembelianDenganItem = Pembelian & {
  item: Array<{
    id: number;
    bahan_id: number;
    bahan: string;
    satuan: string;
    jumlah: number;
    harga_satuan: number;
  }>;
};

export async function daftarPembelian(batas = 100): Promise<Hasil<PembelianDenganItem[]>> {
  const dok = await db<Pembelian[]>("pembelian", {
    q: `select=*&order=dibeli_at.desc&limit=${batas}`,
  });
  if (!dok.ok) return { ok: false, pesan: dok.pesan };
  if (dok.data.length === 0) return { ok: true, data: [] };

  const ids = dok.data.map((p) => p.id).join(",");
  const [it, bh] = await Promise.all([
    db<PembelianItem[]>("pembelian_item", {
      q: `select=*&pembelian_id=in.(${ids})&order=id.asc`,
    }),
    db<Pick<Bahan, "id" | "nama" | "satuan">[]>("bahan", {
      q: "select=id,nama,satuan",
    }),
  ]);
  if (!it.ok) return { ok: false, pesan: it.pesan };
  if (!bh.ok) return { ok: false, pesan: bh.pesan };

  const petaBahan = new Map(bh.data.map((b) => [b.id, b]));
  const perNota = new Map<number, PembelianDenganItem["item"]>();
  for (const row of it.data) {
    const info = petaBahan.get(row.bahan_id);
    const list = perNota.get(row.pembelian_id) ?? [];
    list.push({
      id: row.id,
      bahan_id: row.bahan_id,
      bahan: info?.nama ?? `Bahan #${row.bahan_id}`,
      satuan: info?.satuan ?? "",
      jumlah: Number(row.jumlah),
      harga_satuan: Number(row.harga_satuan),
    });
    perNota.set(row.pembelian_id, list);
  }

  return {
    ok: true,
    data: dok.data.map((p) => ({
      ...p,
      item: perNota.get(p.id) ?? [],
    })),
  };
}

// ─────────────────────────────────────────────────────────────────────
// Opname, buang, dan gerakan stok
// ─────────────────────────────────────────────────────────────────────

export async function catatGerakan(masuk: {
  bahan_id: number;
  jenis: "opname" | "buang" | "awal";
  jumlah: number;
  catatan?: string;
  oleh: string;
}): Promise<Hasil<{ jumlah: number; nilai: number }>> {
  if (!Number.isFinite(masuk.jumlah) || masuk.jumlah === 0) {
    return { ok: false, pesan: "Jumlah harus angka dan tidak boleh 0." };
  }
  const b = await db<Bahan[]>("bahan", { q: `select=*&id=eq.${masuk.bahan_id}&limit=1` });
  if (!b.ok) return { ok: false, pesan: b.pesan };
  if (!b.data[0]) return { ok: false, pesan: "Bahan tidak ditemukan." };

  const g = await db("gerakan_stok", {
    method: "POST",
    body: {
      bahan_id: masuk.bahan_id,
      jenis: masuk.jenis,
      jumlah: masuk.jumlah,
      harga_satuan: b.data[0].harga_satuan,
      nilai: Math.abs(nilaiOpname(masuk.jumlah, b.data[0].harga_satuan)),
      catatan: masuk.catatan ?? "",
      oleh: masuk.oleh,
    },
  });
  if (!g.ok) return { ok: false, pesan: g.pesan };
  return {
    ok: true,
    data: {
      jumlah: masuk.jumlah,
      nilai: Math.abs(nilaiOpname(masuk.jumlah, b.data[0].harga_satuan)),
    },
  };
}

/**
 * Opname: catat hasil hitung fisik, tulis selisihnya sebagai gerakan.
 *
 * `fisik` adalah angka absolut hasil hitung di gudang, bukan selisih.
 * Pengguna mengetik "tinggal 2,5 kg", bukan "-1,5 kg" — meminta selisih
 * berarti meminta orang menghitung di kepalanya, dan itu sumber salah
 * input yang paling sering terjadi pada opname.
 */
export async function opname(
  bahanId: number,
  fisik: number,
  oleh: string,
  catatan = "",
): Promise<Hasil<{ tercatat: number; fisik: number; selisih: number; nilai: number }>> {
  if (!Number.isFinite(fisik) || fisik < 0) {
    return { ok: false, pesan: "Jumlah fisik tidak sah." };
  }
  const b = await db<Bahan[]>("bahan", { q: `select=*&id=eq.${bahanId}&limit=1` });
  if (!b.ok) return { ok: false, pesan: b.pesan };
  if (!b.data[0]) return { ok: false, pesan: "Bahan tidak ditemukan." };

  const saldo = await saldoPerBahan([bahanId]);
  if (!saldo.ok) return { ok: false, pesan: saldo.pesan };
  const tercatat = Math.round((saldo.data.get(bahanId) ?? 0) * 1000) / 1000;
  const selisih = selisihOpname(tercatat, fisik);

  if (selisih === 0) {
    // Tidak ada selisih = tidak ada yang perlu dicatat. Menulis gerakan
    // bernilai 0 akan membuat buku besar penuh baris tanpa arti.
    return { ok: true, data: { tercatat, fisik, selisih: 0, nilai: 0 } };
  }

  const g = await db("gerakan_stok", {
    method: "POST",
    body: {
      bahan_id: bahanId,
      jenis: "opname",
      jumlah: selisih,
      harga_satuan: b.data[0].harga_satuan,
      nilai: Math.abs(nilaiOpname(selisih, b.data[0].harga_satuan)),
      catatan: catatan || `Opname: tercatat ${tercatat}, fisik ${fisik}`,
      oleh,
    },
  });
  if (!g.ok) return { ok: false, pesan: g.pesan };

  return {
    ok: true,
    data: { tercatat, fisik, selisih, nilai: Math.abs(nilaiOpname(selisih, b.data[0].harga_satuan)) },
  };
}

export type BarisBukuBesar = {
  id: number;
  bahan_id: number;
  bahan: string;
  satuan: string;
  jenis: string;
  jumlah: number;
  harga_satuan: number;
  nilai: number;
  catatan: string;
  oleh: string;
  dibuat_at: string;
};

/** Riwayat gerakan stok — buku besar. */
export async function riwayatStok(batas = 60, bahanId?: number): Promise<Hasil<BarisBukuBesar[]>> {
  const filter = bahanId ? `&bahan_id=eq.${bahanId}` : "";
  const [g, b] = await Promise.all([
    db<Omit<BarisBukuBesar, "bahan" | "satuan">[]>("gerakan_stok", {
      q: `select=*&order=dibuat_at.desc&limit=${batas}${filter}`,
    }),
    db<Bahan[]>("bahan", { q: "select=id,nama,satuan" }),
  ]);
  if (!g.ok) return { ok: false, pesan: g.pesan };
  if (!b.ok) return { ok: false, pesan: b.pesan };
  const peta = new Map(b.data.map((x) => [x.id, x]));
  return {
    ok: true,
    data: g.data.map((x) => ({
      ...x,
      bahan: peta.get(x.bahan_id)?.nama ?? `Bahan #${x.bahan_id}`,
      satuan: peta.get(x.bahan_id)?.satuan ?? "",
    })),
  };
}

// ─────────────────────────────────────────────────────────────────────
// POTONG STOK — satu-satunya pintu
// ─────────────────────────────────────────────────────────────────────

export type HasilPotong = {
  /** True bila pemotongan baru saja dilakukan; false bila sudah pernah. */
  baru: boolean;
  hpp: number;
  lengkap: boolean;
  /** Bahan yang harganya belum ada — HPP-nya tidak bisa dipercaya penuh. */
  hargaKosong: string[];
  /** Menu yang belum punya resep. */
  tanpaResep: string[];
  pesan: string;
};

/**
 * Potong stok untuk satu pesanan yang BARU LUNAS, lalu kunci HPP-nya.
 *
 * ── TITIK PANGGIL ───────────────────────────────────────────────────
 *
 * Dipanggil dari `tandaiLunas` (DOKU) dan `bayarTunaiKasir` (kasir) —
 * dua jalur pembayaran yang ada. TIDAK dipanggil dari `buatPesanan`:
 * pesanan yang belum dibayar belum boleh menggerakkan stok, karena
 * pesanan yang ditolak atau kedaluwarsa tidak pernah menghasilkan
 * makanan. Ini keputusan pemilik: potong saat lunas.
 *
 * ── IDEMPOTEN ───────────────────────────────────────────────────────
 *
 * Kalau `hpp_pesanan` sudah punya baris untuk item ini, tidak ada yang
 * dikerjakan. Itu yang membuat notifikasi DOKU ganda, atau kasir menekan
 * tombol bayar dua kali, tidak memotong stok dua kali.
 *
 * ── KENAPA TIDAK PERNAH MELEMPAR ────────────────────────────────────
 *
 * Pemanggilnya adalah jalur pembayaran. Uang sudah diterima; melempar
 * galat di sini akan membuat pembayaran tampak gagal dan kasir mengulang.
 * Semua kegagalan dikembalikan sebagai `pesan`.
 */
export async function potongStokPesanan(
  pesananId: number,
  oleh: string,
): Promise<Hasil<HasilPotong>> {
  const itemRes = await db<{ id: number; menu_id: number | null; jumlah: number }[]>("item_pesanan", {
    q: `select=id,menu_id,jumlah&pesanan_id=eq.${pesananId}`,
  });
  if (!itemRes.ok) return { ok: false, pesan: itemRes.pesan };
  if (itemRes.data.length === 0) {
    return {
      ok: true,
      data: { baru: false, hpp: 0, lengkap: false, hargaKosong: [], tanpaResep: [], pesan: "Pesanan tanpa item." },
    };
  }

  // Sudah pernah dipotong? Berhenti di sini — inilah penjaga idempotennya.
  const sudah = await db<{ item_id: number }[]>("hpp_pesanan", {
    q: `select=item_id&pesanan_id=eq.${pesananId}`,
  });
  if (!sudah.ok) return { ok: false, pesan: sudah.pesan };
  if (sudah.data.length > 0) {
    return {
      ok: true,
      data: {
        baru: false,
        hpp: 0,
        lengkap: true,
        hargaKosong: [],
        tanpaResep: [],
        pesan: "Stok pesanan ini sudah dipotong sebelumnya.",
      },
    };
  }

  const menuIds = [
    ...new Set(itemRes.data.map((i) => i.menu_id).filter((x): x is number => typeof x === "number")),
  ];

  const [resepRes, bahanRes, menuRes] = await Promise.all([
    menuIds.length
      ? db<{ menu_id: number; bahan_id: number; jumlah: number }[]>("resep_menu", {
          q: `select=menu_id,bahan_id,jumlah&menu_id=in.(${menuIds.join(",")})`,
        })
      : Promise.resolve({ ok: true as const, data: [] }),
    db<Bahan[]>("bahan", { q: "select=id,nama,harga_satuan,yield_persen" }),
    menuIds.length
      ? db<{ id: number; nama: string; q_factor_persen: number; biaya_kemasan: number }[]>("menu", {
          q: `select=id,nama,q_factor_persen,biaya_kemasan&id=in.(${menuIds.join(",")})`,
        })
      : Promise.resolve({ ok: true as const, data: [] }),
  ]);
  if (!resepRes.ok) return { ok: false, pesan: resepRes.pesan };
  if (!bahanRes.ok) return { ok: false, pesan: bahanRes.pesan };
  if (!menuRes.ok) return { ok: false, pesan: menuRes.pesan };

  const resepPerMenu = new Map<number, BarisResep[]>();
  for (const r of resepRes.data) {
    const arr = resepPerMenu.get(r.menu_id) ?? [];
    arr.push({ bahan_id: r.bahan_id, jumlah: Number(r.jumlah) });
    resepPerMenu.set(r.menu_id, arr);
  }
  const hargaPerBahan = new Map(bahanRes.data.map((b) => [b.id, b.harga_satuan]));
  const yieldPerBahan = new Map(bahanRes.data.map((b) => [b.id, b.yield_persen ?? 100]));
  const namaBahan = new Map(bahanRes.data.map((b) => [b.id, b.nama]));
  const namaMenu = new Map(menuRes.data.map((m) => [m.id, m.nama]));
  const menuPerId = new Map(menuRes.data.map((m) => [m.id, m]));

  const baris: BarisPesanan[] = itemRes.data.map((i) => ({ menu_id: i.menu_id, jumlah: i.jumlah }));
  const kebutuhan = kebutuhanBahan(baris, resepPerMenu, hargaPerBahan, yieldPerBahan);

  // 1. HPP per baris pesanan.
  //
  // HPP bahan per porsi memakai jumlah resep dan harga berjalan yang
  // dikunci di bawah. Jumlah gerakan stok dihitung terpisah dalam satuan
  // bahan mentah; keduanya tetap bernilai sama setelah yield diterapkan.
  const hppPesanan: Record<string, unknown>[] = [];
  for (const i of itemRes.data) {
    if (i.menu_id == null) continue;
    const resep = resepPerMenu.get(i.menu_id) ?? [];
    const rincianBahan = resep.map((r) => {
      const hargaBeli = hargaPerBahan.get(r.bahan_id) ?? 0;
      const yieldPersen = yieldPerBahan.get(r.bahan_id) ?? 100;
      const hargaEfektifBahan = hargaEfektif(hargaBeli, yieldPersen);
      return {
        bahan_id: r.bahan_id,
        nama: namaBahan.get(r.bahan_id) ?? `Bahan #${r.bahan_id}`,
        takaran_siappakai_per_porsi: r.jumlah,
        yield_persen: yieldPersen,
        harga_beli_satuan: hargaBeli,
        harga_efektif_satuan: hargaEfektifBahan,
        biaya_per_porsi: rp(r.jumlah * hargaEfektifBahan),
      };
    });
    const pakaiItem = rincianBahan.map((r) => ({
      bahan_id: r.bahan_id,
      jumlah: r.takaran_siappakai_per_porsi,
      harga_satuan: r.harga_efektif_satuan,
    }));
    const hppBahan = totalHpp(pakaiItem);
    const menu = menuPerId.get(i.menu_id);
    const rincian = rincianHppMenu(
      hppBahan,
      menu?.q_factor_persen ?? 0,
      menu?.biaya_kemasan ?? 0,
    );
    hppPesanan.push({
      pesanan_id: pesananId,
      item_id: i.id,
      menu_id: i.menu_id,
      jumlah: i.jumlah,
      hpp_bahan_satuan: rincian.hppBahan,
      q_factor_persen: rincian.qFactorPersen,
      hpp_q_factor_satuan: rincian.hppQFactor,
      biaya_kemasan_satuan: rincian.biayaKemasan,
      rincian_bahan: rincianBahan,
      hpp_satuan: rincian.total,
      hpp_total: rincian.total * i.jumlah,
      lengkap: resep.length > 0 && pakaiItem.every((p) => p.harga_satuan > 0),
    });
  }
  if (hppPesanan.length > 0) {
    const tulis = await db("hpp_pesanan", { method: "POST", body: hppPesanan });
    if (!tulis.ok) return { ok: false, pesan: `HPP gagal dicatat: ${tulis.pesan}` };
  }

  // 2. Gerakan stok keluar.
  if (kebutuhan.pakai.length > 0) {
    const geser = await db(
      "gerakan_stok",
      { method: "POST", body: kebutuhan.pakai.map((p) => ({
        bahan_id: p.bahan_id,
        jenis: "pakai",
        // NEGATIF: stok keluar. Tanda disimpan di data, bukan di logika
        // pembacaan, supaya saldo = SUM(jumlah) tanpa pengecualian.
        jumlah: -p.jumlah,
        harga_satuan: p.harga_satuan,
        nilai: nilaiPakai(p),
        pesanan_id: pesananId,
        oleh,
        catatan: `Pesanan #${pesananId}`,
      })) },
    );
    if (!geser.ok) {
      return { ok: false, pesan: `HPP tercatat, tetapi stok gagal dipotong: ${geser.pesan}` };
    }
  }

  return {
    ok: true,
    data: {
      baru: true,
      hpp: hppPesanan.reduce((n, h) => n + Number(h.hpp_total), 0),
      lengkap: kebutuhan.lengkap,
      hargaKosong: kebutuhan.hargaKosong.map((id) => namaBahan.get(id) ?? `#${id}`),
      tanpaResep: kebutuhan.tanpaResep.map((id) => namaMenu.get(id) ?? `#${id}`),
      pesan: "",
    },
  };
}

// ─────────────────────────────────────────────────────────────────────
// HPP & laba per hari — menyambung ke omzet
// ─────────────────────────────────────────────────────────────────────

export type HppHarian = {
  /** Tanggal WIB, "YYYY-MM-DD". */
  tanggal: string;
  omzet: number;
  hpp: number;
  laba: number;
  persen: number | null;
  /** HPP dari baris yang resepnya belum lengkap — angka ini UNDER-estimasi. */
  hppTidakLengkap: number;
};

/**
 * Omzet, HPP, dan laba untuk rentang tanggal (WIB).
 *
 * ── OMZET DARI `tagihan`, HPP DARI `hpp_pesanan` ────────────────────
 *
 * Keduanya sengaja tidak diambil dari tabel yang sama. Omzet adalah uang
 * yang ditagih (sudah termasuk pajak & layanan); HPP adalah biaya bahan.
 * Menghitung omzet dari item akan kehilangan pajak dan layanan, dan
 * membuat margin terlihat lebih tipis daripada kenyataan.
 *
 * ── YANG TIDAK DIHITUNG ─────────────────────────────────────────────
 *
 * Biaya tenaga kerja, listrik, sewa, dan penyusutan TIDAK masuk HPP.
 * Yang dihitung hanya bahan. Karena itu labelnya "laba kotor", bukan
 * "laba" — menampilkannya sebagai laba bersih akan membuat pemilik
 * mengira angkanya sudah final.
 */
export async function hppHarian(sejakIso: string): Promise<Hasil<HppHarian[]>> {
  const [tagihanRes, hppRes] = await Promise.all([
    db<{ total: number; ditutup_at: string | null; status: string }[]>("tagihan", {
      q: `select=total,ditutup_at,status&status=eq.lunas&ditutup_at=gte.${encodeURIComponent(sejakIso)}&limit=2000`,
    }),
    db<{ hpp_total: number; lengkap: boolean; dibuat_at: string }[]>("hpp_pesanan", {
      q: `select=hpp_total,lengkap,dibuat_at&dibuat_at=gte.${encodeURIComponent(sejakIso)}&limit=5000`,
    }),
  ]);
  if (!tagihanRes.ok) return { ok: false, pesan: tagihanRes.pesan };
  if (!hppRes.ok) return { ok: false, pesan: hppRes.pesan };

  /*
    Pengelompokan per tanggal WIB memakai fungsi yang SAMA dengan
    ringkasan penjualan (`awalHariIni`). Kalau di sini dipakai `toISOString`
    mentah, laporan HPP dan laporan omzet akan berbeda satu hari untuk
    transaksi setelah pukul 17.00 UTC — dan itu terjadi setiap malam.
  */
  const per: Record<string, { omzet: number; hpp: number; tidakLengkap: number }> = {};
  const kunci = (iso: string) => tanggalWib(iso);

  for (const t of tagihanRes.data) {
    if (!t.ditutup_at) continue;
    const k = kunci(t.ditutup_at);
    per[k] = per[k] ?? { omzet: 0, hpp: 0, tidakLengkap: 0 };
    per[k].omzet += t.total;
  }
  for (const h of hppRes.data) {
    const k = kunci(h.dibuat_at);
    per[k] = per[k] ?? { omzet: 0, hpp: 0, tidakLengkap: 0 };
    per[k].hpp += h.hpp_total;
    if (!h.lengkap) per[k].tidakLengkap += h.hpp_total;
  }

  return {
    ok: true,
    data: Object.entries(per)
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([tanggal, v]) => {
        const { laba, persen } = marginKotor(v.omzet, v.hpp);
        return { tanggal, omzet: v.omzet, hpp: v.hpp, laba, persen, hppTidakLengkap: v.tidakLengkap };
      }),
  };
}

/** Tanggal WIB "YYYY-MM-DD" dari ISO UTC. Offset tetap +07:00. */
export function tanggalWib(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "?";
  const geser = new Date(t.getTime() + 7 * 60 * 60 * 1000);
  return geser.toISOString().slice(0, 10);
}
