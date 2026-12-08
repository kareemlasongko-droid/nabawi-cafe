/**
 * Lapisan data pesanan: baca menu, buat pesanan, ubah status, tagihan.
 *
 * Setiap fungsi mengembalikan hasil yang bisa gagal (bukan melempar
 * exception), sesuai PRD bagian 4: sinyal di area terbuka tidak selalu
 * kuat, jadi kegagalan harus ditangani sebagai keadaan biasa.
 */
import { db, PESAN_ENV_KOSONG, punyaEnvBaca, punyaKunciServer } from "./db";
import {
  hitungTagihanPesanan,
  bayarTunaiKasir,
  sapuKedaluwarsa,
} from "./kasir-prabayar";
import {
  ATURAN_BAWAAN,
  bacaPilihan,
  hitungTagihan,
  pembayaranCukup,
  periksaPilihan,
  type AturanBiaya,
} from "./aturan";
import type {
  KategoriMenu,
  Menu,
  Meja,
  Pesanan,
  ItemPesanan,
  Tagihan,
  StatusPesanan,
  MetodeBayar,
  PilihanMenu,
} from "./tipe";
import { nomorPesanan } from "./aturan";
import { hanyaMenuDenganResep } from "./menu-jual";

export type Hasil<T> = { ok: true; data: T } | { ok: false; pesan: string };

// ─────────────────────────────────────────────────────────────
// Menu, meja, pengaturan — PINDAH ke katalog.ts
// ─────────────────────────────────────────────────────────────

/*
  Menu, meja, dan pengaturan biaya sekarang tinggal di satu pintu:
  `app/lib/order/katalog.ts`. Alasan pemindahan ada di berkas itu —
  ringkasnya: satu tempat untuk "dari mana data ini datang" jauh lebih
  mudah dijaga daripada definisi yang tersebar.

  Diekspor ulang di sini supaya pemanggil lama (rute API, halaman) tidak
  perlu diubah sekaligus, dan supaya hanya ada SATU definisi `ambilMenu`.
*/
export {
  ambilAturan,
  ambilMeja,
  ambilMenu,
  bacaAturan,
} from "./katalog";
export type { MenuLengkap } from "./katalog";
export {
  hitungTagihanPesanan,
  bayarTunaiKasir,
  sapuKedaluwarsa,
};

/** Katalog publik: menu tanpa resep tidak bisa dijual dan tidak ikut dikirim. */
export async function ambilMenuDijual() {
  if (!punyaEnvBaca()) return { ok: false as const, pesan: PESAN_ENV_KOSONG };

  // `resep_menu` tertutup untuk anon karena berisi takaran dan HPP.
  // Dijalankan paralel dengan `ambilMenu()` agar hanya 1 round-trip ke Supabase.
  const [katalog, resep] = await Promise.all([
    ambilMenu(),
    db<{ menu_id: number }[]>("resep_menu", { q: "select=menu_id" }),
  ]);
  if (!katalog.ok) return katalog;
  if (!resep.ok) return { ok: false as const, pesan: resep.pesan };

  const menu = hanyaMenuDenganResep(katalog.data.menu, resep.data);
  const kategoriDipakai = new Set(menu.map((item) => item.kategori_id).filter((id): id is number => id !== null));
  return {
    ok: true as const,
    data: {
      menu,
      kategori: katalog.data.kategori.filter((kategori) => kategoriDipakai.has(kategori.id)),
    },
  };
}

// Dipakai juga DI DALAM berkas ini (buatPesanan, hitungTagihanPesanan), jadi
// perlu diimpor, bukan hanya diekspor ulang.
import { ambilAturan, ambilMeja, ambilMenu } from "./katalog";

// ─────────────────────────────────────────────────────────────
// Buat pesanan
// ─────────────────────────────────────────────────────────────

export type ItemTersimpan = ItemPesanan;

export type HasilBuatPesanan = {
  pesanan: Pesanan;
  items: ItemTersimpan[];
  tagihan: Tagihan;
  /**
   * true bila biaya layanan tidak ditagihkan karena tagihan ini sudah
   * punya biaya layanan dari pesanan sebelumnya di meja yang sama.
   */
  layananSudahAda: boolean;
};

/**
 * Simpan pesanan pelanggan.
 *
 * URUTAN YANG PENTING:
 * 1. Ambil meja. Nomor meja divalidasi ke database, bukan dipercaya dari QR.
 * 2. Ambil menu yang diminta, lalu pakai HARGA DARI DATABASE. Harga kiriman
 *    browser diabaikan sepenuhnya.
 * 3. Tolak item yang ditandai habis.
 * 4. Pastikan ada tagihan terbuka untuk meja ini (open bill). Kalau belum,
 *    buat. Satu meja satu tagihan — dijaga indeks unik di database, jadi
 *    dua pesanan bersamaan tidak bisa menghasilkan dua tagihan.
 * 5. Simpan pesanan + item, lalu hitung ulang tagihan dari SEMUA pesanan
 *    aktif di meja itu (bukan hanya yang baru), agar pesanan tambahan
 *    otomatis menambah bill yang sama.
 */
export async function buatPesanan(masuk: {
  meja: string;
  sesi: string;
  /** Wajib — divalidasi di aturan.ts sebelum sampai ke sini. */
  nama: string;
  /** Sudah dinormalkan ke +62… */
  no_wa: string;
  items: { menu_id: number; jumlah: number; catatan: string | null; pilihan: string[] }[];
  /** Menit sampai pesanan dianggap kedaluwarsa bila belum dibayar. */
  batasBayarMenit: number;
  /**
   * Pilihan tamu: bayar online sekarang, atau bayar di kasir.
   *
   * Disimpan di `pesanan.metode_bayar` supaya kasir bisa MENGANTREKAN yang
   * memilih kasir, dan supaya laporan bisa menjawab "berapa persen tamu
   * membayar online" tanpa menebak.
   */
  metode_bayar: "online" | "kasir";
}): Promise<Hasil<HasilBuatPesanan>> {
  if (!punyaKunciServer()) {
    return {
      ok: false,
      pesan:
        "Mode demo: pesanan tidak bisa disimpan karena kunci server database belum dipasang.",
    };
  }

  // 1. Meja
  const meja = await ambilMeja(masuk.meja);
  if (!meja.ok) return meja;
  const m = meja.data as Meja;

  // 2. Menu + harga resmi
  const ids = [...new Set(masuk.items.map((i) => i.menu_id))];
  const menuRes = await db<Menu[]>("menu", {
    q: `select=*&id=in.(${ids.join(",")})`,
  });
  if (!menuRes.ok) return { ok: false, pesan: menuRes.pesan };

  const resepRes = await db<{ menu_id: number }[]>("resep_menu", {
    q: `select=menu_id&menu_id=in.(${ids.join(",")})`,
  });
  if (!resepRes.ok) return { ok: false, pesan: resepRes.pesan };
  const menuDenganResep = new Set(resepRes.data.map((baris) => baris.menu_id));

  const petaMenu = new Map(menuRes.data.map((x) => [x.id, x]));

  const itemFinal: {
    menu_id: number;
    nama_saat_pesan: string;
    jumlah: number;
    harga_satuan: number;
    catatan: string | null;
    pilihan: PilihanMenu[];
  }[] = [];

  for (const it of masuk.items) {
    const mnu = petaMenu.get(it.menu_id);
    if (!mnu) {
      return { ok: false, pesan: `Ada menu yang tidak dikenal (id ${it.menu_id}).` };
    }
    // Draf dan menu tanpa resep tidak boleh lolos meski ada permintaan
    // buatan yang melewati katalog publik.
    if (mnu.draf || !menuDenganResep.has(mnu.id)) {
      return { ok: false, pesan: `${mnu.nama} belum dapat dipesan.` };
    }
    // Item habis ditolak di server juga, bukan hanya disembunyikan di layar.
    if (!mnu.tersedia) {
      return { ok: false, pesan: `${mnu.nama} sedang habis. Hapus dari keranjang.` };
    }

    /*
      3b. Pilihan (sambal / saus / rasa).

      Browser hanya mengirim NAMA opsi. Tambahan harganya diambil dari sini,
      dari database, lalu dijumlahkan ke harga_satuan. Kalau kiriman browser
      dipercaya, siapa pun bisa mengirim {"nama":"Black Pepper","tambah":0}
      dan makan Wagyu dengan harga dasar — tidak ada yang menahannya karena
      total tagihan hanya menjumlahkan isi item_pesanan.
    */
    const pilihanMenu = bacaPilihan(mnu.pilihan);
    const cekP = periksaPilihan(pilihanMenu, it.pilihan);
    if (!cekP.ok) {
      return { ok: false, pesan: `${mnu.nama}: ${cekP.pesan}` };
    }

    itemFinal.push({
      menu_id: mnu.id,
      nama_saat_pesan: mnu.nama,
      jumlah: it.jumlah,
      harga_satuan: mnu.harga + cekP.tambah,
      catatan: it.catatan,
      pilihan: cekP.pilihan,
    });
  }

  /*
    4. TAGIHAN PER PESANAN (bukan per meja).

    Dulu satu tagihan per meja, menumpuk, dibayar di akhir. Dengan
    prabayar, setiap checkout adalah transaksi tersendiri: tamu memesan 2
    item lalu bayar, 20 menit kemudian memesan lagi dan bayar lagi. Satu
    tagihan per meja tidak bisa mewakili dua pembayaran itu — dan biaya
    layanan akan terhitung ganda.
  */
  /*
    ── DIBUAT SETELAH PESANAN, BUKAN SEBELUMNYA ──────────────────────

    Sebelumnya tagihan dibuat DULU, lalu pesanan, lalu tagihan itu diisi.
    Akibatnya: kalau pembuatan pesanan gagal dengan sebab apa pun, yang
    tertinggal adalah TAGIHAN KOSONG — dan tamu melihat "pesanan gagal"
    tanpa satu pun baris pesanan yang bisa diperiksa kasir. Persis
    kegagalan yang dilaporkan pemilik: checkout tidak tersimpan, tidak ada
    di kasir, tidak ada di dapur, dan tidak ada jejak apa pun.

    Urutan yang dipakai sekarang:
      1. pesanan (tanpa tagihan_id)
      2. tagihan (per pesanan)
      3. pesanan.tagihan_id diisi
      4. item

    Kalau langkah 2 atau 3 gagal, pesanan SUDAH ada dan kelihatan kasir —
    lebih baik pesanan tanpa tagihan (bisa ditagih manual) daripada tamu
    yang menunggu makanan yang tidak pernah tercatat.

    Kebalikannya juga tidak benar: tagihan tidak boleh dibuat sebelum ada
    pesanan, karena tagihan tanpa pesanan = meja tertahan tanpa isi.
  */

  /*
    5. Pesanan + item.

    Nomor pesanan WAJIB unik (ada unique index pada kolom nomor). Dulu
    nomornya hanya M{meja}-{jam}{menit}, jadi dua tamu di meja yang sama
    yang menambah pesanan dalam menit yang sama menghasilkan nomor identik
    dan INSERT-nya ditolak database — pesanan kedua hilang tanpa penjelasan.
    Sekarang ditambahkan dua digit acak, dan bila toh bentrok, dicoba ulang
    sekali dengan angka baru sebelum menyerah.
  */
  const kedaluwarsa = new Date(Date.now() + masuk.batasBayarMenit * 60_000).toISOString();

  let pesananRes: Hasil<Pesanan[]> = { ok: false, pesan: "belum dicoba" };
  let nomor = nomorPesanan(m.nomor);
  for (let percobaan = 0; percobaan < 2; percobaan++) {
    pesananRes = await db<Pesanan[]>("pesanan", {
      method: "POST",
      prefer: "return=representation",
      q: "select=*",
      body: {
        nomor,
        meja_id: m.id,
        /*
          `status` TIDAK dikirim. Nilainya tetap 'menunggu_konfirmasi' dari
          default database — dan itu memang yang diinginkan saat pesanan
          lunas nanti.

          Kenapa tidak dikirim eksplisit: kalau suatu saat default database
          berubah, dua tempat akan berbeda pendapat tentang status awal
          sebuah pesanan, dan yang menang adalah yang tidak terlihat di
          kode ini. Membiarkannya di satu tempat (skema) membuat perubahan
          skema berlaku menyeluruh.

          Pesanan BELUM terlihat kasir maupun dapur pada titik ini. Yang
          membuatnya terlihat adalah `status_bayar` berubah menjadi 'lunas'
          (lihat tandaiLunas di doku.ts) — bukan status dapur.
        */
        status_bayar: "menunggu",
        kedaluwarsa_at: kedaluwarsa,
        /*
          `metode_bayar` di sini adalah PILIHAN TAMU, bukan kanal yang
          dipakai. Saat lunas, kolom yang sama ditimpa metode sebenarnya
          ("doku", "tunai") — jadi riwayat pilihan tamu hanya terbaca
          selagi pesanan belum lunas. Itu cukup: yang perlu diketahui
          kasir hanyalah pesanan mana yang menunggu uangnya.
        */
        metode_bayar: masuk.metode_bayar,
        nama_pemesan: masuk.nama,
        no_wa: masuk.no_wa,
        sesi_id: masuk.sesi,
        total_item: itemFinal.reduce((n, i) => n + i.jumlah, 0),
      },
    });
    if (pesananRes.ok) break;
    // 23505 = unique violation. Selain itu tidak ada gunanya mengulang.
    if (!/duplicate|23505/i.test(pesananRes.pesan)) break;
    nomor = nomorPesanan(m.nomor);
  }
  if (!pesananRes.ok) {
    /*
      Pesan mentah Postgres ("duplicate key value violates unique
      constraint") tidak berarti apa pun bagi tamu. Yang penting: tamu tahu
      pesanannya BELUM masuk, dan tidak menekan Kirim berkali-kali.
    */
    return {
      ok: false,
      pesan:
        "Pesanan belum tersimpan karena ada gangguan sesaat. Coba tekan Kirim sekali lagi.",
    };
  }
  let pesanan = pesananRes.data[0];

  async function bersihkanGagal(tagihanId?: number) {
    await db("item_pesanan", { method: "DELETE", q: `pesanan_id=eq.${pesanan.id}` });
    await db("pesanan", { method: "DELETE", q: `id=eq.${pesanan.id}` });
    if (tagihanId) {
      await db("tagihan", { method: "DELETE", q: `id=eq.${tagihanId}` });
    }
  }

  /*
    6. TAGIHAN — dibuat SESUDAH pesanan ada.

    Statusnya 'terbuka' dan totalnya masih 0; `hitungTagihanPesanan` di
    langkah 8 yang mengisinya dari item. Membuatnya lebih awal berarti
    tagihan kosong bisa tertinggal saat pembuatan pesanan gagal.
  */
  const tagihanBaru = await db<Tagihan[]>("tagihan", {
    method: "POST",
    prefer: "return=representation",
    q: "select=*",
    body: { meja_id: m.id, status: "terbuka" },
  });
  if (!tagihanBaru.ok) {
    await bersihkanGagal();
    return { ok: false, pesan: tagihanBaru.pesan };
  }
  const tagihan = tagihanBaru.data[0];

  /*
    Tautkan tagihan ke pesanan. Kegagalan di sini TIDAK membatalkan
    pesanan: pesanan sudah ada dan kasir bisa menagihnya manual. Yang
    dibatalkan hanya tautannya — dan itu dicatat supaya kelihatan.
  */
  const taut = await db<Pesanan[]>("pesanan", {
    method: "PATCH",
    prefer: "return=representation",
    q: `id=eq.${pesanan.id}&select=*`,
    body: { tagihan_id: tagihan.id },
  });
  if (taut.ok && taut.data[0]) pesanan = taut.data[0];
  else {
    const sebab = taut.ok ? "respons kosong" : taut.pesan;
    console.error("tagihan tidak bisa ditautkan ke pesanan", pesanan.id, sebab);
  }

  // 7. Item
  const itemRes = await db<ItemPesanan[]>("item_pesanan", {
    method: "POST",
    prefer: "return=representation",
    q: "select=*",
    body: itemFinal.map((i) => ({ ...i, pesanan_id: pesanan.id })),
  });
  if (!itemRes.ok) {
    await bersihkanGagal(tagihan.id);
    return { ok: false, pesan: itemRes.pesan };
  }

  // Tandai meja ada pesanan (kasir melihat denah meja terisi).
  await db("meja", {
    method: "PATCH",
    q: `id=eq.${m.id}`,
    body: { status: "ada_pesanan" },
  });

  // 8. Hitung tagihan dari item yang baru disimpan.
  const hitung = await hitungTagihanPesanan(pesanan.id, tagihan.id);
  if (!hitung.ok) {
    await bersihkanGagal(tagihan.id);
    return { ok: false, pesan: hitung.pesan };
  }

  return {
    ok: true,
    data: {
      pesanan,
      items: itemRes.data,
      tagihan: hitung.data,
      layananSudahAda: false,
    },
  };
}

// Hitung ulang tagihan dipindahkan ke `./kasir-prabayar.ts` dan diekspor ulang di atas.

// ─────────────────────────────────────────────────────────────
// Status pesanan
// ─────────────────────────────────────────────────────────────

/** Urutan maju yang sah. Mencegah "Diantar" melompat dari "Menunggu konfirmasi". */
export const URUTAN_STATUS: StatusPesanan[] = [
  "menunggu_konfirmasi",
  "diterima",
  "diproses",
  "siap",
  "diantar",
];

export function transisiSah(dari: StatusPesanan, ke: StatusPesanan): boolean {
  if (dari === ke) return false;
  // Status akhir: tidak bisa berpindah lagi sama sekali.
  if (dari === "diantar" || dari === "ditolak" || dari === "dibatalkan") return false;

  // DUA jalur keluar selain maju satu langkah:
  //  a) Ditolak — HANYA dari "menunggu_konfirmasi". Setelah kasir menerima,
  //     pesanan sudah masuk dapur; membatalkannya harus lewat pembatalan
  //     supaya alasannya tercatat dan dapur tahu harus berhenti.
  //  b) Dibatalkan — hanya sebelum "diproses". Setelah dapur mulai memasak,
  //     pembatalan berarti makanan terbuang; itu keputusan kasir/pemilik
  //     lewat alur tersendiri, bukan tombol pelanggan.
  if (ke === "ditolak") return dari === "menunggu_konfirmasi";
  if (ke === "dibatalkan") {
    return dari === "menunggu_konfirmasi" || dari === "diterima";
  }

  const iDari = URUTAN_STATUS.indexOf(dari);
  const iKe = URUTAN_STATUS.indexOf(ke);
  if (iDari === -1 || iKe === -1) return false;

  // Maju tepat satu langkah saja. Tidak boleh melompat dari "diterima"
  // langsung ke "siap": pelanggan akan melihat status yang tidak pernah
  // benar-benar terjadi, dan dapur kehilangan penanda "sedang dikerjakan".
  return iKe === iDari + 1;
}

const KOLOM_WAKTU: Partial<Record<StatusPesanan, string>> = {
  diterima: "diterima_at",
  diproses: "diproses_at",
  siap: "siap_at",
  diantar: "diantar_at",
};

export async function ubahStatus(
  pesananId: number,
  ke: StatusPesanan,
  opsi: { alasan?: string; oleh?: string } = {}
): Promise<Hasil<Pesanan>> {
  const ada = await db<Pesanan[]>("pesanan", { q: `select=*&id=eq.${pesananId}&limit=1` });
  if (!ada.ok) return { ok: false, pesan: ada.pesan };
  if (ada.data.length === 0) return { ok: false, pesan: "Pesanan tidak ditemukan." };

  const p = ada.data[0];

  /*
    ── PESANAN BELUM LUNAS TIDAK BOLEH MASUK ALUR DAPUR ────────────────

    Ini AKAR dari bug yang membuat pesanan hilang dari semua papan.

    Dulu `ubahStatus` hanya memeriksa transisi status, tidak status bayar.
    Akibatnya pesanan yang belum dibayar bisa dipindahkan ke "diterima"
    lewat API mana pun. Begitu statusnya bukan `menunggu_konfirmasi` lagi,
    pesanan itu:

      · tidak muncul di antrean kasir  (query: status_bayar=lunas AND
                                        status=menunggu_konfirmasi)
      · tidak muncul di dapur          (query: status_bayar=lunas)
      · hanya tersisa di "Belum dibayar", dengan tombol bayar

    Jadi tamu duduk menunggu makanan yang tidak pernah masuk dapur, dan
    tidak ada satu layar pun yang menunjukkan itu.

    Aturannya: status dapur hanya berlaku untuk pesanan yang sudah dibayar.
    Membatalkan dan menolak TETAP diizinkan — keduanya justru jalan keluar
    untuk pesanan yang tidak jadi dibayar.
  */
  const keluarDariAlur = ke === "ditolak" || ke === "dibatalkan";
  if (!keluarDariAlur && p.status_bayar !== "lunas") {
    return {
      ok: false,
      pesan:
        "Pesanan ini belum dibayar. Terima pembayarannya dulu sebelum meneruskan ke dapur.",
    };
  }

  if (!transisiSah(p.status, ke)) {
    return {
      ok: false,
      pesan: `Tidak bisa memindahkan pesanan dari "${p.status}" ke "${ke}".`,
    };
  }

  const patch: Record<string, unknown> = { status: ke };
  const kolom = KOLOM_WAKTU[ke];
  if (kolom) patch[kolom] = new Date().toISOString();
  if (ke === "ditolak") patch.alasan_tolak = opsi.alasan ?? "Tidak disebutkan";
  if (ke === "dibatalkan") patch.alasan_batal = opsi.alasan ?? null;

  const upd = await db<Pesanan[]>("pesanan", {
    method: "PATCH",
    prefer: "return=representation",
    q: `id=eq.${pesananId}&select=*`,
    body: patch,
  });
  if (!upd.ok) return { ok: false, pesan: upd.pesan };

  // Catat di log bila ada yang membatalkan/menolak (PRD bagian 13: log).
  if (ke === "ditolak" || ke === "dibatalkan") {
    await db("log_perubahan", {
      method: "POST",
      body: {
        siapa: opsi.oleh ?? "sistem",
        aksi: ke,
        entitas: "pesanan",
        entitas_id: String(pesananId),
        sebelum: { status: p.status },
        sesudah: { status: ke, alasan: patch.alasan_tolak ?? patch.alasan_batal ?? null },
      },
    });

    /*
      TAGIHAN WAJIB DIHITUNG ULANG.

      hitungTagihanPesanan hanya dipanggil saat pesanan DIBUAT. Akibatnya
      pesanan yang ditolak atau dibatalkan tetap menempel di tagihan: tamu
      yang memesan Rp46.600 lalu dibatalkan melihat tagihan Rp46.600 di
      meja kasir padahal struknya kosong. Kalau kasir menagihnya, tamu
      membayar makanan yang tidak pernah dibuat — dan kalau kasir
      menyadarinya, ia harus menghitung ulang secara manual.

      Kegagalan di sini TIDAK membatalkan perubahan status: status sudah
      tersimpan, dan menolak pesanan tetap lebih penting daripada tagihan
      yang benar. Selisihnya akan terlihat di layar kasir sebagai total
      yang tidak cocok dengan daftar item — lebih mudah ditemukan daripada
      pesanan yang statusnya tidak berubah.
    */
    /*
      Dengan tagihan per-pesanan, tagihan yang dihitung ulang adalah
      tagihan MILIK pesanan ini — bukan tagihan mana pun milik mejanya.
      Menghitung ulang tagihan tetangga akan mengubah total yang sedang
      dibayar orang lain.
    */
    if (p.tagihan_id) {
      await hitungTagihanPesanan(p.id, p.tagihan_id);
    }
  }

  return { ok: true, data: upd.data[0] };
}

// ─────────────────────────────────────────────────────────────
// Pembayaran
// ─────────────────────────────────────────────────────────────

export async function catatPembayaran(masuk: {
  tagihan_id: number;
  metode: MetodeBayar;
  diterima: number;
  kasir: string;
}): Promise<Hasil<{ tagihan: Tagihan; pesanan_id: number | null }>> {
  const t = await db<Tagihan[]>("tagihan", {
    q: `select=*&id=eq.${masuk.tagihan_id}&limit=1`,
  });
  if (!t.ok) return { ok: false, pesan: t.pesan };
  if (t.data.length === 0) return { ok: false, pesan: "Tagihan tidak ditemukan." };

  const tagihan = t.data[0];
  if (tagihan.status === "lunas") {
    return { ok: false, pesan: "Tagihan ini sudah lunas." };
  }

  /*
    Sejak tagihan per-pesanan, "lunas"-nya tagihan bukan lagi akhir cerita:
    kasir dan dapur menyaring lewat `pesanan.status_bayar`. Kalau baris ini
    tidak ikut diperbarui, uangnya sudah masuk tetapi pesanannya tetap
    tidak muncul di dapur — tamu membayar lalu menunggu selamanya.
  */
  const pesananTagihan = await db<Pesanan[]>("pesanan", {
    q: `select=*&tagihan_id=eq.${tagihan.id}`,
  });
  const belumLunas = (pesananTagihan.ok ? pesananTagihan.data : []).filter(
    (p) => p.status_bayar !== "lunas" && p.status !== "dibatalkan"
  );

  /*
    Pesanan yang ikut dilunasi dikembalikan ke pemanggil.

    Kasir membutuhkannya untuk membuka INVOICE PESANAN ITU setelah uang
    diterima. Tanpa id ini, layar kasir hanya tahu tagihannya — dan satu
    meja bisa berisi dua pesanan, jadi struk yang dibuka berisiko milik
    pesanan tetangga.
  */
  const pesananDilunasi = belumLunas[0]?.id ?? null;

  const bayar = await db("pembayaran", {
    method: "POST",
    body: {
      tagihan_id: tagihan.id,
      metode: masuk.metode,
      diterima: Math.round(masuk.diterima),
      kembalian:
        masuk.metode === "tunai" ? Math.max(0, Math.round(masuk.diterima - tagihan.total)) : 0,
      kasir: masuk.kasir,
    },
  });
  if (!bayar.ok) return { ok: false, pesan: bayar.pesan };

  const upd = await db<Tagihan[]>("tagihan", {
    method: "PATCH",
    prefer: "return=representation",
    q: `id=eq.${tagihan.id}&select=*`,
    body: {
      status: "lunas",
      ditutup_at: new Date().toISOString(),
      kasir: masuk.kasir,
    },
  });
  if (!upd.ok) return { ok: false, pesan: upd.pesan };

  const kini = new Date().toISOString();
  for (const p of belumLunas) {
    await db("pesanan", {
      method: "PATCH",
      q: `id=eq.${p.id}`,
      /*
        Metode yang DIPILIH tamu ("kasir") dipertahankan; kanal sebenarnya
        (tunai / qris_kasir / kartu) tersimpan di baris `pembayaran`.

        Kenapa tidak ditimpa: pertanyaan yang muncul belakangan adalah
        "tamu memilih bayar di kasir atau online?", dan menimpanya dengan
        kanal menghapus jawaban itu. Kolom `pembayaran.metode` sudah
        menyimpan kanal dengan tepat.
      */
      body: { status_bayar: "lunas", dibayar_at: kini },
    });
  }

  // Meja kembali kosong setelah kasir menutupnya (PRD K-11).
  await db("meja", {
    method: "PATCH",
    q: `id=eq.${tagihan.meja_id}`,
    body: { status: "kosong" },
  });

  return { ok: true, data: { tagihan: upd.data[0], pesanan_id: pesananDilunasi } };
}

// ─────────────────────────────────────────────────────────────
// Item per tagihan (untuk struk)
// ─────────────────────────────────────────────────────────────

export type BarisStruk = {
  nama: string;
  /** Opsi yang dipilih; kosong bila menu tidak punya pilihan. */
  pilihan?: PilihanMenu[];
  jumlah: number;
  /** Sudah termasuk tambahan pilihan. */
  harga_satuan: number;
  /** nama, jumlah, harga satuan, harga baris (PRD bagian 11). */
  harga_baris: number;
};

/**
 * Semua item yang termasuk dalam satu tagihan sebuah meja.
 *
 * Dipakai struk (K-10). Struk baru bisa dicetak SETELAH tagihan lunas, dan
 * saat itu pesanan sudah tidak masuk daftar aktif — jadi item tidak bisa
 * lagi diambil dari /api/order/kasir. Karena itu server mengirimkannya
 * bersama tagihan.
 *
 * Pesanan yang ditolak/dibatalkan tidak dihitung, sama seperti
 * hitungTagihanPesanan, supaya jumlah baris struk selalu cocok dengan
 * subtotalnya.
 */
export async function ambilItemTagihan(mejaId: number): Promise<Hasil<BarisStruk[]>> {
  const pesananRes = await db<{ id: number }[]>("pesanan", {
    q: `select=id&meja_id=eq.${mejaId}&status=not.in.(ditolak,dibatalkan)`,
  });
  if (!pesananRes.ok) return { ok: false, pesan: pesananRes.pesan };

  const ids = pesananRes.data.map((p) => p.id);
  if (ids.length === 0) return { ok: true, data: [] };

  const itemRes = await db<ItemPesanan[]>("item_pesanan", {
    q: `select=*&pesanan_id=in.(${ids.join(",")})&order=id.asc`,
  });
  if (!itemRes.ok) return { ok: false, pesan: itemRes.pesan };

  /*
    Item dengan menu yang sama digabung menjadi satu baris. Kalau tidak,
    struk tamu yang memesan 2 kopi di awal lalu 1 kopi lagi di tengah makan
    akan menampilkan dua baris "Kopi Mint" — lebih sulit dicocokkan dengan
    yang diingat tamu, dan mudah disangka tagihan ganda. Harga satuan
    dipakai dari item pertama; dalam satu tagihan harganya sama karena
    harga dikunci saat dipesan.
  */
  const peta = new Map<string, BarisStruk>();
  for (const i of itemRes.data) {
    /*
      Pilihan ikut masuk kunci penggabungan. Dua Rice Bowl dengan saus
      berbeda tetapi tambahan harga yang sama akan tergabung kalau kuncinya
      hanya nama+harga — struk lalu menampilkan "2× Rice Bowl" padahal
      dapurnya mengerjakan dua rasa. Nama pilihan diurutkan supaya
      urutannya tidak memengaruhi penggabungan.
    */
    const pilihan = bacaPilihan(i.pilihan);
    const labelPilihan = pilihan
      .map((p) => p.nama)
      .sort()
      .join(",");
    const kunci = `${i.nama_saat_pesan}|${i.harga_satuan}|${labelPilihan}`;
    const ada = peta.get(kunci);
    if (ada) {
      ada.jumlah += i.jumlah;
      ada.harga_baris = ada.jumlah * ada.harga_satuan;
    } else {
      peta.set(kunci, {
        nama: i.nama_saat_pesan,
        pilihan,
        jumlah: i.jumlah,
        harga_satuan: i.harga_satuan,
        harga_baris: i.jumlah * i.harga_satuan,
      });
    }
  }

  return { ok: true, data: [...peta.values()] };
}

// ─────────────────────────────────────────────────────────────
// Pembacaan untuk portal internal
// ─────────────────────────────────────────────────────────────

export type PesananDenganItem = Pesanan & { items: ItemPesanan[]; meja_nomor: string };

/**
 * Pesanan yang boleh dilihat kasir dan dapur: HANYA YANG SUDAH LUNAS.
 *
 * Ini keputusan pemilik, dan konsekuensinya disengaja: pesanan yang belum
 * dibayar tidak muncul di dapur sama sekali. Kalau filter ini lupa
 * dipasang di salah satu portal, dapur akan memasak makanan yang belum
 * tentu dibayar — kerugian yang langsung terasa dan tidak bisa ditarik.
 */
export async function ambilPesananAktif(): Promise<Hasil<PesananDenganItem[]>> {
  const res = await db<Pesanan[]>("pesanan", {
    q:
      "select=*&status_bayar=eq.lunas" +
      "&status=in.(menunggu_konfirmasi,diterima,diproses,siap)&order=created_at.asc",
  });
  if (!res.ok) return { ok: false, pesan: res.pesan };
  if (res.data.length === 0) return { ok: true, data: [] };

  const ids = res.data.map((p) => p.id);
  const items = await db<ItemPesanan[]>("item_pesanan", {
    q: `select=*&pesanan_id=in.(${ids.join(",")})`,
  });
  if (!items.ok) return { ok: false, pesan: items.pesan };

  const mejaIds = [...new Set(res.data.map((p) => p.meja_id))];
  const mejaRes = await db<{ id: number; nomor: string }[]>("meja", {
    q: `select=id,nomor&id=in.(${mejaIds.join(",")})`,
  });
  if (!mejaRes.ok) return { ok: false, pesan: mejaRes.pesan };
  const petaMeja = new Map(mejaRes.data.map((m) => [m.id, m.nomor]));

  const petaItem = new Map<number, ItemPesanan[]>();
  for (const it of items.data) {
    const daftar = petaItem.get(it.pesanan_id) ?? [];
    daftar.push(it);
    petaItem.set(it.pesanan_id, daftar);
  }

  return {
    ok: true,
    data: res.data.map((p) => ({
      ...p,
      items: petaItem.get(p.id) ?? [],
      meja_nomor: petaMeja.get(p.meja_id) ?? String(p.meja_id),
    })),
  };
}

// Bayar tunai di kasir & penyapu kedaluwarsa dipindahkan ke `./kasir-prabayar.ts`
// dan diekspor ulang di atas.
