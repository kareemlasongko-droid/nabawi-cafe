"use client";

/**
 * Tab "Stok & HPP" di portal admin.
 *
 * ── HIRARKI, BUKAN SATU HALAMAN PANJANG ──────────────────────────────
 *
 * Empat pekerjaan berbeda, dan mencampurnya dalam satu gulungan membuat
 * semuanya setengah terbaca:
 *
 *   Bahan    → apa yang ada di gudang, dan mana yang perlu dipesan
 *   Resep    → apa yang dipakai satu porsi menu (menentukan HPP)
 *   Catat    → pembelian dari supplier, opname, bahan dibuang
 *   HPP      → laba kotor per menu dan per hari
 *
 * Urutannya mengikuti cara kerja, bukan abjad: bahan harus ada sebelum
 * resep bisa menyebutnya, dan HPP baru bermakna setelah keduanya terisi.
 *
 * ── SATU HAL YANG SENGAJA TIDAK ADA DI SINI ──────────────────────────
 *
 * Tidak ada tombol "ubah harga bahan". Harga berubah hanya lewat
 * pembelian, karena hanya pembelian yang menyimpan alasan perubahan.
 * Menyediakan input harga langsung akan membuat HPP lama berbeda dari
 * harga sekarang tanpa dokumen yang menjelaskan sebabnya.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { rupiah, type KategoriMenu } from "@/app/lib/order/tipe";
import { hargaEfektif, rincianHppMenu, hppDenganTambahan, TAMBAHAN_HPP_PERSEN } from "@/app/lib/order/hpp";

// ── Tipe respons API (bentuk persis yang dikirim /api/order/stok) ──────
type Bahan = {
  id: number;
  nama: string;
  satuan: string;
  kategori: string;
  harga_satuan: number;
  yield_persen: number;
  stok_minimum: number;
  aktif: boolean;
  catatan: string;
  stok: number;
  status: "belum_dicatat" | "habis" | "kritis" | "cukup";
  nilai: number;
};

type Resep = {
  baris: {
    bahan_id: number;
    nama: string;
    satuan: string;
    jumlah: number;
    harga_satuan: number;
    biaya: number;
    perkiraan: boolean;
  }[];
  hpp: number;
  hpp_bahan: number;
  q_factor_persen: number;
  hpp_q_factor: number;
  biaya_kemasan: number;
  lengkap: boolean;
  perkiraan: boolean;
};

type HppMenu = {
  menu_id: number;
  nama: string;
  harga: number;
  hpp: number;
  hpp_bahan: number;
  hpp_q_factor: number;
  biaya_kemasan: number;
  q_factor_persen: number;
  foodCostPersen: number | null;
  laba: number;
  persen: number | null;
  lengkap: boolean;
  perkiraan: boolean;
  jumlah_bahan: number;
};

type MenuResepAdmin = {
  id: number;
  nama: string;
  harga: number;
  kategori_id: number | null;
  hpp: number;
  jumlah_bahan: number;
  biaya_kemasan: number;
  q_factor_persen: number;
};

type HppHari = {
  tanggal: string;
  omzet: number;
  hpp: number;
  laba: number;
  persen: number | null;
  hppTidakLengkap: number;
};

type Gerakan = {
  id: number;
  bahan: string;
  satuan: string;
  jenis: string;
  jumlah: number;
  nilai: number;
  catatan: string;
  oleh: string;
  dibuat_at: string;
};

type Bagian = "bahan" | "resep" | "catat" | "hpp";

const KATEGORI_BAHAN = [
  "Daging & protein",
  "Sayuran",
  "Bumbu",
  "Karbohidrat",
  "Susu & telur",
  "Minyak & saus",
  "Minuman",
  "Lainnya",
] as const;

const LABEL_JENIS: Record<string, string> = {
  beli: "Beli",
  pakai: "Terpakai",
  opname: "Opname",
  awal: "Stok awal",
  buang: "Dibuang",
};

export function TabStok({
  menuIdAwal = null,
  onTerbitkan,
  kategoriMenu = [],
}: {
  menuIdAwal?: number | null;
  onTerbitkan?: (id: number) => Promise<boolean>;
  kategoriMenu?: KategoriMenu[];
}) {
  const [bagian, setBagian] = useState<Bagian>(menuIdAwal ? "resep" : "bahan");

  return (
    <div className="grid w-full min-w-0 max-w-full gap-4 overflow-x-clip p-4 sm:p-6">
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["bahan", "Bahan"],
            ["resep", "Resep"],
            ["catat", "Catat"],
            ["hpp", "HPP"],
          ] as [Bagian, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setBagian(k)}
            aria-pressed={bagian === k}
            className={[
              "h-9 rounded-[0.625rem] px-3 text-[0.8125rem] font-bold",
              bagian === k
                ? "bg-forest-900 text-cream-50"
                : "border border-bersih-200 text-tinta-700",
            ].join(" ")}
          >
            {label}
          </button>
        ))}
      </div>

      {bagian === "bahan" && <BagianBahan />}
      {bagian === "resep" && <BagianResep menuIdAwal={menuIdAwal} onTerbitkan={onTerbitkan} kategoriMenu={kategoriMenu} />}
      {bagian === "catat" && <BagianCatat />}
      {bagian === "hpp" && <BagianHpp />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Bahan
// ─────────────────────────────────────────────────────────────────────

function BagianBahan() {
  const [bahan, setBahan] = useState<Bahan[] | null>(null);
  const [pesan, setPesan] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [formBuka, setFormBuka] = useState(false);
  const [cari, setCari] = useState("");
  const [kategoriSaring, setKategoriSaring] = useState<string>("semua");
  const [kategoriSibuk, setKategoriSibuk] = useState<number | null>(null);

  const muat = useCallback(async () => {
    setPesan("");
    try {
      const r = await fetch("/api/order/stok?lihat=bahan", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Daftar bahan gagal dibaca.");
        return;
      }
      setBahan(j.bahan ?? []);
    } catch {
      setPesan("Koneksi terputus. Daftar bahan belum diperbarui.");
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const bahanSetelahCari = useMemo(() => {
    const q = cari.trim().toLocaleLowerCase("id-ID");
    return (bahan ?? []).filter(
      (b) => !q || b.nama.toLocaleLowerCase("id-ID").includes(q) || (b.kategori ?? "Lainnya").toLocaleLowerCase("id-ID").includes(q),
    );
  }, [bahan, cari]);
  const bahanTersaring = useMemo(
    () => bahanSetelahCari.filter((b) => kategoriSaring === "semua" || (b.kategori || "Lainnya") === kategoriSaring),
    [bahanSetelahCari, kategoriSaring],
  );
  const jumlahPerKategori = useMemo(
    () => new Map(KATEGORI_BAHAN.map((kategori) => [
      kategori,
      bahanSetelahCari.filter((b) => (b.kategori || "Lainnya") === kategori).length,
    ])),
    [bahanSetelahCari],
  );
  // Ringkasan stok selalu memakai seluruh bahan aktif, bukan daftar yang
  // sedang dipersempit oleh pencarian atau chip kategori. Dengan begitu,
  // bahan berstatus habis tidak menghilang dari ringkasan saat daftar disaring.
  const hampirHabis = useMemo(
    () => (bahan ?? []).filter((b) => b.aktif && b.status === "kritis"),
    [bahan],
  );
  const habis = useMemo(
    () => (bahan ?? []).filter((b) => b.aktif && b.status === "habis"),
    [bahan],
  );
  const belumDicatat = useMemo(
    () => (bahan ?? []).filter((b) => b.aktif && b.status === "belum_dicatat"),
    [bahan],
  );
  const ubahKategori = async (b: Bahan, kategori: string) => {
    setKategoriSibuk(b.id);
    setPesan("");
    try {
      const r = await fetch("/api/order/stok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aksi: "ubah_bahan", id: b.id, kategori }),
      });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Kategori bahan gagal diperbarui.");
        return;
      }
      setBahan((daftar) => (daftar ?? []).map((item) => item.id === b.id ? { ...item, kategori } : item));
    } catch {
      setPesan("Koneksi terputus. Kategori bahan belum diperbarui.");
    } finally {
      setKategoriSibuk(null);
    }
  };

  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setFormBuka((b) => !b)}
          className="tombol-utama h-9 px-3 text-[0.8125rem]"
        >
          {formBuka ? "Tutup" : "+ Bahan"}
        </button>
      </div>

      {pesan && <KotakPesan pesan={pesan} />}

      {formBuka && (
        <FormBahan
          onSelesai={() => {
            setFormBuka(false);
            muat();
          }}
          onPesan={setPesan}
        />
      )}

      {bahan && bahan.length > 0 && (
        <section className="w-full min-w-0 rounded-[0.875rem] bg-bersih-0 p-2.5 shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)]">
          <label className="relative block">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-tinta-500" aria-hidden="true">⌕</span>
            <span className="sr-only">Cari bahan</span>
            <input
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              placeholder="Cari bahan atau kategori…"
              aria-label="Cari bahan atau kategori"
              className="h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 pl-9 pr-3 text-[0.9375rem] text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-tinta-700"
            />
          </label>

          <div role="group" aria-label="Saring bahan berdasarkan kategori" className="mt-2 flex w-full min-w-0 max-w-full gap-1.5 overflow-x-auto overscroll-x-contain pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setKategoriSaring("semua")}
              aria-pressed={kategoriSaring === "semua"}
              className={[
                "flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[0.8125rem] font-bold transition sm:h-9",
                kategoriSaring === "semua"
                  ? "bg-forest-900 text-cream-50"
                  : "bg-bersih-100 text-tinta-700 hover:bg-bersih-200 active:bg-bersih-200",
              ].join(" ")}
            >
              Semua <span className="tabular-nums opacity-60">{bahanSetelahCari.length}</span>
            </button>
            {KATEGORI_BAHAN.map((kategori) => {
              const jumlah = jumlahPerKategori.get(kategori) ?? 0;
              const aktif = kategoriSaring === kategori;
              return (
                <button
                  key={kategori}
                  type="button"
                  onClick={() => setKategoriSaring(aktif ? "semua" : kategori)}
                  aria-pressed={aktif}
                  className={[
                    "flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[0.8125rem] font-bold transition sm:h-9",
                    aktif
                      ? "bg-forest-900 text-cream-50"
                      : "bg-bersih-100 text-tinta-700 hover:bg-bersih-200 active:bg-bersih-200",
                  ].join(" ")}
                >
                  {kategori} <span className="tabular-nums opacity-60">{jumlah}</span>
                </button>
              );
            })}
          </div>

          <p aria-live="polite" className="mt-2 text-right text-[0.6875rem] tabular-nums text-tinta-500">
            {bahanTersaring.length} dari {bahan?.length ?? 0} bahan
          </p>
        </section>
      )}

      {bahan && bahan.length > 0 && (
        <section className="rounded-[0.875rem] border border-amber-200 bg-amber-50 p-3">
          <h3 className="text-[0.75rem] font-extrabold text-amber-900">Hampir habis · {hampirHabis.length}</h3>
          {hampirHabis.length > 0 ? (
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {hampirHabis.map((b) => (
                <li key={b.id} className="rounded-[0.625rem] border border-amber-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[0.8125rem] font-bold text-tinta-900">{b.nama}</p>
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[0.625rem] font-extrabold text-amber-900">
                      Hampir habis
                    </span>
                  </div>
                  <p className="mt-1 text-[0.6875rem] text-tinta-700">
                    Stok {fmt(b.stok)} {b.satuan} · minimum {fmt(b.stok_minimum)} {b.satuan}
                  </p>
                  <p className="mt-0.5 text-[0.625rem] text-tinta-500">{b.kategori || "Lainnya"}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[0.75rem] text-amber-900">Tidak ada bahan aktif yang hampir habis.</p>
          )}
        </section>
      )}

      {bahan && bahan.length > 0 && (
        <section className="rounded-[0.875rem] border border-sela-200 bg-sela-50 p-3">
          <h3 className="text-[0.75rem] font-extrabold text-sela-800">Habis · {habis.length}</h3>
          {habis.length > 0 ? (
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {habis.map((b) => (
                <li key={b.id} className="rounded-[0.625rem] border border-sela-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[0.8125rem] font-bold text-tinta-900">{b.nama}</p>
                    <span className="shrink-0 rounded-full bg-sela-700 px-2 py-0.5 text-[0.625rem] font-extrabold text-white">
                      Habis
                    </span>
                  </div>
                  <p className="mt-1 text-[0.6875rem] text-tinta-700">
                    Stok {fmt(b.stok)} {b.satuan} · minimum {fmt(b.stok_minimum)} {b.satuan}
                  </p>
                  <p className="mt-0.5 text-[0.625rem] text-tinta-500">{b.kategori || "Lainnya"}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[0.75rem] text-sela-800">Tidak ada bahan aktif yang habis.</p>
          )}
        </section>
      )}

      {belumDicatat.length > 0 && (
        <div className="rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 py-2">
          <p className="text-[0.75rem] font-extrabold text-tinta-700">
            Stok belum dicatat ({belumDicatat.length})
          </p>
          <p className="mt-0.5 text-[0.75rem] leading-snug text-tinta-500">
            Belum ada pembelian atau opname untuk bahan ini, jadi saldonya belum diketahui —
            bukan berarti habis.
          </p>
        </div>
      )}

      {bahan && bahan.length === 0 && (
        <KotakKosong
          judul="Belum ada bahan"
          isi="Tambahkan bahan baku dulu (cabai, beras, ayam…). Tanpa bahan, resep dan HPP belum bisa dihitung."
        />
      )}

      {bahan && bahan.length > 0 && bahanTersaring.length === 0 && (
        <KotakKosong judul="Bahan tidak ditemukan" isi="Coba kata pencarian lain." />
      )}

      {bahanTersaring.length > 0 && (
        <section className="overflow-hidden rounded-[0.875rem] border border-bersih-200 bg-bersih-0">
          <ul className="divide-y divide-bersih-200">
            {bahanTersaring.map((b) => (
              <li key={b.id} className="flex items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <p className="truncate text-[0.8125rem] font-bold text-tinta-900">{b.nama}</p>
                    <span
                      className={[
                        "shrink-0 rounded px-1 py-px text-[0.5625rem] font-extrabold uppercase",
                        !b.aktif
                          ? "bg-bersih-200 text-tinta-700"
                          : b.status === "habis"
                            ? "bg-sela-700 text-white"
                            : b.status === "kritis"
                              ? "bg-amber-100 text-amber-900"
                              : b.status === "belum_dicatat"
                                ? "bg-bersih-200 text-tinta-700"
                                : "bg-daun-100 text-forest-700",
                      ].join(" ")}
                    >
                      {!b.aktif ? "nonaktif" : b.status === "belum_dicatat" ? "belum dicatat" : b.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[0.6875rem] text-tinta-500">
                    Stok {fmt(b.stok)} {b.satuan} · beli {rupiah(b.harga_satuan)}/{b.satuan} · min {fmt(b.stok_minimum)}
                  </p>
                  <p className="mt-0.5 text-[0.625rem] text-tinta-500">
                    Efektif {rupiah(hargaEfektif(b.harga_satuan, b.yield_persen))}/{b.satuan} siap pakai
                  </p>
                  <label className="mt-1 inline-flex items-center gap-1.5 text-[0.625rem] text-tinta-500">
                    Kategori
                    <select
                      aria-label={`Kategori ${b.nama}`}
                      value={b.kategori || "Lainnya"}
                      disabled={kategoriSibuk === b.id}
                      onChange={(e) => ubahKategori(b, e.target.value)}
                      className="rounded border border-bersih-200 bg-white px-1.5 py-1 text-[0.6875rem] text-tinta-800 disabled:opacity-60"
                    >
                      {KATEGORI_BAHAN.map((pilihan) => <option key={pilihan} value={pilihan}>{pilihan}</option>)}
                    </select>
                  </label>
                  <YieldKecil bahan={b} onSelesai={muat} />
                </div>
                <OpnameKecil bahan={b} onSelesai={muat} onSibuk={setSibuk} sibuk={sibuk} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function FormBahan({
  onSelesai,
  onPesan,
}: {
  onSelesai: () => void;
  onPesan: (p: string) => void;
}) {
  const [nama, setNama] = useState("");
  const [satuan, setSatuan] = useState("gram");
  const [kategori, setKategori] = useState<string>("Lainnya");
  const [yieldPersen, setYieldPersen] = useState("100");
  const [minimum, setMinimum] = useState("");
  const [awal, setAwal] = useState("");
  const [sibuk, setSibuk] = useState(false);

  const simpan = async () => {
    if (sibuk) return;
    if (!nama.trim()) {
      onPesan("Nama bahan wajib diisi.");
      return;
    }
    setSibuk(true);
    try {
      const r = await fetch("/api/order/stok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aksi: "bahan",
          nama,
          satuan,
          kategori,
          // Harga berjalan hanya bersumber dari buku pembelian supplier.
          harga_satuan: 0,
          yield_persen: Number(yieldPersen),
          stok_minimum: Number(minimum) || 0,
          stok_awal: Number(awal) || 0,
          oleh: "admin",
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        onPesan(j.pesan ?? "Bahan gagal disimpan.");
        return;
      }
      onSelesai();
    } catch {
      onPesan("Koneksi terputus. Bahan belum tersimpan.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-3">
      <div className="grid grid-cols-2 gap-2">
        <Isian label="Nama bahan" nilai={nama} ubah={setNama} tempat="Cabai merah" lebar />
        <Isian label="Satuan" nilai={satuan} ubah={setSatuan} tempat="gram / ml / pcs" />
        <label className="grid min-w-0 gap-1 text-[0.6875rem] font-semibold text-tinta-700">
          Kategori
          <select
            value={kategori}
            onChange={(e) => setKategori(e.target.value)}
            className="h-10 min-w-0 rounded-[0.625rem] border border-bersih-200 bg-bersih-0 px-2 text-[0.8125rem] font-normal outline-none focus:border-forest-500"
          >
            {KATEGORI_BAHAN.map((pilihan) => <option key={pilihan} value={pilihan}>{pilihan}</option>)}
          </select>
        </label>
        <Isian label="Yield siap pakai (%)" nilai={yieldPersen} ubah={setYieldPersen} tempat="100" angka />
        <Isian label="Stok minimum" nilai={minimum} ubah={setMinimum} tempat="500" angka />
        <Isian label="Stok awal" nilai={awal} ubah={setAwal} tempat="1000" angka />
      </div>
      <p className="mt-2 text-[0.625rem] leading-snug text-tinta-500">
        Harga berjalan hanya diisi dari buku pembelian supplier. Yield 1–100% menghitung porsi siap
        pakai; contoh Yield 80% membuat biaya efektif 1,25× harga beli.
      </p>
      <button
        type="button"
        onClick={simpan}
        disabled={sibuk}
        className="tombol-utama mt-2 h-10 w-full text-[0.8125rem] disabled:opacity-50"
      >
        {sibuk ? "Menyimpan…" : "Simpan bahan"}
      </button>
    </div>
  );
}

/** Yield bahan siap pakai dapat disunting; harga pembelian tetap bersumber dari buku beli. */
function YieldKecil({ bahan, onSelesai }: { bahan: Bahan; onSelesai: () => void }) {
  const [nilai, setNilai] = useState(String(bahan.yield_persen ?? 100));
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState("");

  useEffect(() => setNilai(String(bahan.yield_persen ?? 100)), [bahan.id, bahan.yield_persen]);

  const simpan = async () => {
    const yieldPersen = Number(nilai);
    if (!Number.isFinite(yieldPersen) || yieldPersen < 1 || yieldPersen > 100) {
      setPesan("Yield harus 1–100%.");
      return;
    }
    setSibuk(true);
    setPesan("");
    try {
      const r = await fetch("/api/order/stok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aksi: "ubah_bahan", id: bahan.id, yield_persen: yieldPersen }),
      });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Yield gagal diperbarui.");
        return;
      }
      setPesan("Yield tersimpan.");
      onSelesai();
    } catch {
      setPesan("Koneksi terputus.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.625rem] text-tinta-500">
      <label className="inline-flex items-center gap-1">
        Yield %
        <input
          type="number"
          min={1}
          max={100}
          step="0.1"
          value={nilai}
          onChange={(e) => setNilai(e.target.value)}
          aria-label={`Yield siap pakai ${bahan.nama} dalam persen`}
          className="h-7 w-16 rounded border border-bersih-200 px-1.5 text-right text-[0.6875rem] text-tinta-900"
        />
      </label>
      <button
        type="button"
        onClick={() => void simpan()}
        disabled={sibuk || Number(nilai) === (bahan.yield_persen ?? 100)}
        className="h-7 rounded border border-bersih-200 px-2 font-bold text-tinta-700 disabled:opacity-40"
      >
        {sibuk ? "Menyimpan…" : "Simpan yield"}
      </button>
      {pesan && <span role="status">{pesan}</span>}
    </div>
  );
}

/** Opname cepat: ketik jumlah fisik, sistem menghitung selisihnya. */
function OpnameKecil({
  bahan,
  onSelesai,
  onSibuk,
  sibuk,
}: {
  bahan: Bahan;
  onSelesai: () => void;
  onSibuk: (b: boolean) => void;
  sibuk: boolean;
}) {
  const [buka, setBuka] = useState(false);
  const [fisik, setFisik] = useState("");
  const [pesan, setPesan] = useState("");

  const batal = () => {
    if (sibuk) return;
    setFisik("");
    setPesan("");
    setBuka(false);
  };

  const kirim = async () => {
    if (sibuk) return;
    onSibuk(true);
    setPesan("");
    try {
      const r = await fetch("/api/order/stok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aksi: "opname",
          bahan_id: bahan.id,
          fisik: Number(fisik),
          oleh: "admin",
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Opname gagal disimpan.");
        return;
      }
      setPesan(
        j.data.selisih === 0
          ? "Cocok — tidak ada selisih."
          : `Selisih ${j.data.selisih > 0 ? "+" : ""}${fmt(j.data.selisih)} ${bahan.satuan}`,
      );
      setFisik("");
      onSelesai();
    } catch {
      setPesan("Koneksi terputus.");
    } finally {
      onSibuk(false);
    }
  };

  if (!buka) {
    return (
      <button
        type="button"
        onClick={() => setBuka(true)}
        className="h-11 sm:h-8 shrink-0 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.8125rem] sm:text-[0.6875rem] font-bold text-tinta-700"
      >
        Opname
      </button>
    );
  }

  return (
    <div className="w-40 shrink-0">
      <div className="flex gap-1">
        <input
          value={fisik}
          onChange={(e) => setFisik(e.target.value)}
          inputMode="decimal"
          placeholder={`fisik (${bahan.satuan})`}
          className="h-11 sm:h-8 w-full min-w-0 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.75rem] outline-none"
        />
        <button
          type="button"
          onClick={kirim}
          disabled={sibuk || fisik === ""}
          className="h-11 sm:h-8 shrink-0 rounded-[0.5rem] bg-forest-900 px-2 text-[0.8125rem] sm:text-[0.6875rem] font-bold text-cream-50 transition hover:bg-forest-800 disabled:opacity-40"
        >
          OK
        </button>
        <button
          type="button"
          onClick={batal}
          disabled={sibuk}
          aria-label={`Batalkan opname ${bahan.nama}`}
          className="h-11 sm:h-8 shrink-0 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.75rem] sm:text-[0.625rem] font-bold text-tinta-700 disabled:opacity-50"
        >
          Batal
        </button>
      </div>
      {pesan && <p className="mt-1 text-[0.625rem] leading-snug text-tinta-500">{pesan}</p>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Resep
// ─────────────────────────────────────────────────────────────────────

function BagianResep({
  menuIdAwal = null,
  onTerbitkan,
  kategoriMenu = [],
}: {
  menuIdAwal?: number | null;
  onTerbitkan?: (id: number) => Promise<boolean>;
  kategoriMenu?: KategoriMenu[];
}) {
  const [menu, setMenu] = useState<MenuResepAdmin[] | null>(null);
  const [bahan, setBahan] = useState<Bahan[]>([]);
  const [cari, setCari] = useState("");
  const [kategoriSaring, setKategoriSaring] = useState<number | "semua" | "tanpa">("semua");
  const [dipilih, setDipilih] = useState<number | null>(menuIdAwal);
  const [pesan, setPesan] = useState("");

  const muat = useCallback(async () => {
    try {
      const [mRes, bRes] = await Promise.all([
        fetch("/api/order/stok?lihat=menu", { cache: "no-store" }),
        fetch("/api/order/stok?lihat=bahan", { cache: "no-store" }),
      ]);
      const m = await mRes.json();
      const b = await bRes.json();
      if (!mRes.ok) {
        setPesan(m.pesan ?? "Daftar menu gagal dibaca.");
        return;
      }
      setMenu(m.menu ?? []);
      setBahan(b.bahan ?? []);
    } catch {
      setPesan("Koneksi terputus.");
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const menuSetelahCari = useMemo(() => {
    const q = cari.trim().toLocaleLowerCase("id-ID");
    return (menu ?? []).filter((m) => {
      if (!q) return true;
      const namaKategori = kategoriMenu.find((k) => k.id === m.kategori_id)?.nama ?? "Tanpa kategori";
      return `${m.nama} ${namaKategori}`.toLocaleLowerCase("id-ID").includes(q);
    });
  }, [menu, cari, kategoriMenu]);

  const jumlahPerKategori = useMemo(() => {
    const jumlah = new Map<number, number>();
    for (const m of menuSetelahCari) {
      if (m.kategori_id !== null) jumlah.set(m.kategori_id, (jumlah.get(m.kategori_id) ?? 0) + 1);
    }
    return jumlah;
  }, [menuSetelahCari]);
  const jumlahTanpaKategori = menuSetelahCari.filter((m) => m.kategori_id === null).length;
  const menuTersaring = useMemo(
    () => menuSetelahCari.filter((m) => {
      if (kategoriSaring === "semua") return true;
      if (kategoriSaring === "tanpa") return m.kategori_id === null;
      return m.kategori_id === kategoriSaring;
    }),
    [menuSetelahCari, kategoriSaring],
  );
  const terpilih = menu?.find((m) => m.id === dipilih);
  const namaKategori = (id: number | null) => id === null
    ? "Tanpa kategori"
    : kategoriMenu.find((k) => k.id === id)?.nama ?? "Kategori lain";

  return (
    <div className="grid gap-3">
      {pesan && <KotakPesan pesan={pesan} />}

      {bahan.length === 0 && !pesan && (
        <KotakKosong
          judul="Belum ada bahan"
          isi="Isi tab Bahan dulu. Resep menghubungkan menu ke bahan baku."
        />
      )}

      {bahan.length > 0 && menu && (
        <>
          <section className="rounded-[0.875rem] bg-bersih-0 p-2.5 shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)]">
            <label className="relative block">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-tinta-500" aria-hidden="true">⌕</span>
              <span className="sr-only">Cari resep atau menu</span>
              <input
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                type="search"
                inputMode="search"
                placeholder="Cari resep atau menu…"
                aria-label="Cari resep atau menu"
                className="h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 pl-9 pr-3 text-[0.9375rem] text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-tinta-700"
              />
            </label>

            <div role="group" aria-label="Saring resep berdasarkan kategori menu" className="mt-2 flex w-full min-w-0 max-w-full gap-1.5 overflow-x-auto overscroll-x-contain pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setKategoriSaring("semua")}
                aria-pressed={kategoriSaring === "semua"}
                className={[
                  "flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[0.8125rem] font-bold transition sm:h-9",
                  kategoriSaring === "semua" ? "bg-forest-900 text-cream-50" : "bg-bersih-100 text-tinta-700 hover:bg-bersih-200",
                ].join(" ")}
              >
                Semua <span className="tabular-nums opacity-60">{menuSetelahCari.length}</span>
              </button>
              {kategoriMenu.map((kategori) => {
                const jumlah = jumlahPerKategori.get(kategori.id) ?? 0;
                const aktif = kategoriSaring === kategori.id;
                return (
                  <button
                    key={kategori.id}
                    type="button"
                    onClick={() => setKategoriSaring(aktif ? "semua" : kategori.id)}
                    aria-pressed={aktif}
                    className={[
                      "flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[0.8125rem] font-bold transition sm:h-9",
                      aktif ? "bg-forest-900 text-cream-50" : "bg-bersih-100 text-tinta-700 hover:bg-bersih-200",
                    ].join(" ")}
                  >
                    {kategori.nama} <span className="tabular-nums opacity-60">{jumlah}</span>
                  </button>
                );
              })}
              {jumlahTanpaKategori > 0 && (
                <button
                  type="button"
                  onClick={() => setKategoriSaring(kategoriSaring === "tanpa" ? "semua" : "tanpa")}
                  aria-pressed={kategoriSaring === "tanpa"}
                  className={[
                    "flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[0.8125rem] font-bold transition sm:h-9",
                    kategoriSaring === "tanpa" ? "bg-forest-900 text-cream-50" : "bg-bersih-100 text-tinta-700 hover:bg-bersih-200",
                  ].join(" ")}
                >
                  Tanpa kategori <span className="tabular-nums opacity-60">{jumlahTanpaKategori}</span>
                </button>
              )}
            </div>
            <p aria-live="polite" className="mt-2 text-right text-[0.6875rem] tabular-nums text-tinta-500">
              {menuTersaring.length} dari {menu.length} menu
            </p>
          </section>

          {menuTersaring.length === 0 ? (
            <KotakKosong
              judul={menu.length === 0 ? "Belum ada menu" : "Resep tidak ditemukan"}
              isi={menu.length === 0 ? "Tambahkan menu terlebih dahulu untuk membuat resep." : "Coba kata pencarian atau kategori lain."}
            />
          ) : (
            <ul
              className="grid w-full min-w-0 gap-3"
              style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 16rem), 1fr))" }}
            >
              {menuTersaring.map((m) => {
                const aktif = dipilih === m.id;
                const adaResep = m.jumlah_bahan > 0;
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => setDipilih(m.id)}
                      aria-pressed={aktif}
                      className={[
                        "flex h-full min-h-36 w-full flex-col gap-3 rounded-[0.875rem] border bg-bersih-0 p-3 text-left shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)] transition",
                        aktif ? "border-forest-700 ring-2 ring-forest-700/15" : "border-bersih-200 hover:border-forest-700/50",
                      ].join(" ")}
                    >
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="line-clamp-2 text-[0.9375rem] font-extrabold leading-snug text-tinta-900">{m.nama}</h3>
                          <span className="mt-1 inline-flex max-w-full rounded-full bg-bersih-100 px-2 py-0.5 text-[0.625rem] font-bold text-tinta-600">
                            <span className="truncate">{namaKategori(m.kategori_id)}</span>
                          </span>
                        </div>
                        <span className={[
                          "shrink-0 rounded-full px-2 py-1 text-[0.625rem] font-extrabold",
                          adaResep ? "bg-daun-100 text-forest-900" : "bg-amber-100 text-amber-900",
                        ].join(" ")}>
                          {adaResep ? `${m.jumlah_bahan} bahan` : "Perlu resep"}
                        </span>
                      </div>
                      <div className="mt-auto grid grid-cols-2 gap-2 border-t border-bersih-100 pt-2">
                        <span className="flex flex-col gap-0.5">
                          <span className="text-[0.625rem] font-bold uppercase tracking-wider text-tinta-500">Harga jual</span>
                          <span className="text-[0.8125rem] font-extrabold tabular-nums text-tinta-900">{rupiah(m.harga)}</span>
                        </span>
                        <span className="flex flex-col gap-0.5">
                          <span className="text-[0.625rem] font-bold uppercase tracking-wider text-tinta-500">HPP / porsi</span>
                          <span className="text-[0.8125rem] font-extrabold tabular-nums text-forest-900">{rupiah(m.hpp)}</span>
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {terpilih && (
            <EditorResep
              menu={terpilih}
              bahan={bahan}
              onSelesai={muat}
              draf={menuIdAwal === terpilih.id && !!onTerbitkan}
              onTerbitkan={onTerbitkan}
            />
          )}
        </>
      )}
    </div>
  );
}

function EditorResep({
  menu,
  bahan,
  onSelesai,
  draf = false,
  onTerbitkan,
}: {
  menu: { id: number; nama: string; harga: number; hpp: number; biaya_kemasan: number; q_factor_persen: number };
  bahan: Bahan[];
  onSelesai: () => void;
  draf?: boolean;
  onTerbitkan?: (id: number) => Promise<boolean>;
}) {
  const [resep, setResep] = useState<Resep | null>(null);
  const [baris, setBaris] = useState<{ bahan_id: number; jumlah: string }[]>([]);
  const [qFactor, setQFactor] = useState("0");
  const [pesan, setPesan] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [kotor, setKotor] = useState(false);
  const [terbitkanSibuk, setTerbitkanSibuk] = useState(false);
  const [menuDraf, setMenuDraf] = useState(draf);

  const muat = useCallback(async () => {
    setPesan("");
    try {
      const r = await fetch(`/api/order/stok?lihat=resep&menu_id=${menu.id}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Resep gagal dibaca.");
        return;
      }
      setResep(j);
      setBaris(j.baris.map((b: { bahan_id: number; jumlah: number }) => ({ bahan_id: b.bahan_id, jumlah: String(b.jumlah) })));
      setQFactor(String(j.q_factor_persen ?? menu.q_factor_persen ?? 0));
      setKotor(false);
    } catch {
      setPesan("Koneksi terputus.");
    }
  }, [menu.id, menu.q_factor_persen]);

  useEffect(() => {
    muat();
  }, [muat]);

  useEffect(() => {
    setMenuDraf(draf);
  }, [menu.id, draf]);

  /*
    HPP dihitung LANGSUNG saat mengetik, memakai harga bahan yang sudah
    dimuat. Itu yang membuat layar ini berguna: admin bisa mengubah takaran
    dan melihat akibatnya pada margin sebelum menyimpan.
  */
  const hppDraf = useMemo(() => {
    let hppBahan = 0;
    let adaKosong = false;
    for (const b of baris) {
      const bh = bahan.find((x) => x.id === b.bahan_id);
      const jml = Number(b.jumlah);
      if (!bh || !Number.isFinite(jml) || jml <= 0) continue;
      if (bh.harga_satuan <= 0) adaKosong = true;
      hppBahan += Math.round(jml * hargaEfektif(bh.harga_satuan, bh.yield_persen ?? 100));
    }
    const rincian = rincianHppMenu(hppBahan, Number(qFactor), menu.biaya_kemasan ?? 0);
    return { ...rincian, adaKosong };
  }, [baris, bahan, qFactor, menu.biaya_kemasan]);

  const simpan = async () => {
    if (sibuk) return;
    const barisTerisi = baris.filter((b) => b.jumlah.trim() !== "");
    if (barisTerisi.length === 0) {
      setPesan("Resep harus berisi minimal satu bahan dengan takaran.");
      return;
    }
    const qFactorPersen = Number(qFactor);
    if (!Number.isFinite(qFactorPersen) || qFactorPersen < 0 || qFactorPersen > 100) {
      setPesan("Q-Factor harus antara 0 dan 100 persen.");
      return;
    }
    const bahanTerpilih = new Set<number>();
    for (const b of barisTerisi) {
      const jumlah = Number(b.jumlah);
      if (!Number.isFinite(jumlah) || jumlah <= 0) {
        setPesan("Takaran setiap bahan harus lebih dari 0.");
        return;
      }
      if (bahanTerpilih.has(b.bahan_id)) {
        setPesan("Bahan yang sama tidak boleh ditambahkan dua kali dalam satu resep.");
        return;
      }
      bahanTerpilih.add(b.bahan_id);
    }
    setSibuk(true);
    setPesan("");
    try {
      const r = await fetch("/api/order/stok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aksi: "resep",
          menu_id: menu.id,
          q_factor_persen: qFactorPersen,
          // `perkiraan: false` — resep yang diketik manusia di layar ini
          // dianggap sudah diverifikasi. Hanya resep yang diisi sistem
          // (seed) yang ditandai perkiraan.
          baris: barisTerisi.map((b) => ({ bahan_id: b.bahan_id, jumlah: Number(b.jumlah), perkiraan: false })),
          oleh: "admin",
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Resep gagal disimpan.");
        return;
      }
      setPesan(`Tersimpan (${j.data.jumlah} bahan).`);
      setKotor(false);
      await muat();
      onSelesai();
    } catch {
      setPesan("Koneksi terputus. Resep belum tersimpan.");
    } finally {
      setSibuk(false);
    }
  };

  const hapusResep = async () => {
    if (sibuk || !resep?.baris.length) return;
    const setuju = window.confirm(
      `Hapus resep ${menu.nama}? Menu akan dijadikan draf dan dinonaktifkan, sehingga tidak tampil dan tidak bisa dipesan sampai resep dibuat lagi dan diterbitkan.`,
    );
    if (!setuju) return;

    setSibuk(true);
    setPesan("");
    try {
      const r = await fetch("/api/order/stok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aksi: "hapus_resep", menu_id: menu.id, oleh: "admin" }),
      });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Resep gagal dihapus.");
        return;
      }
      setMenuDraf(true);
      await muat();
      onSelesai();
      setPesan("Resep dihapus. Menu dinonaktifkan dan kembali menjadi draf.");
    } catch {
      setPesan("Koneksi terputus. Resep belum dipastikan terhapus.");
    } finally {
      setSibuk(false);
    }
  };

  const margin = menu.harga > 0 ? Math.round(((menu.harga - hppDraf.total) / menu.harga) * 1000) / 10 : null;
  const foodCost = menu.harga > 0 ? Math.round((hppDraf.total / menu.harga) * 1000) / 10 : null;

  return (
    <div className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-3">
      <div className="flex items-baseline gap-2">
        <p className="min-w-0 flex-1 truncate text-[0.875rem] font-extrabold text-tinta-900">
          {menu.nama}
        </p>
        <span className="shrink-0 text-[0.75rem] tabular-nums text-tinta-500">
          jual {rupiah(menu.harga)}
        </span>
      </div>

      {menuDraf && (
        <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-[0.6875rem] leading-snug text-amber-900">
          Menu ini masih draf dan belum tampil untuk pelanggan sampai resep disimpan dan menu diterbitkan.
        </p>
      )}

      {resep?.perkiraan && (
        <p className="mt-1 rounded bg-sela-50 px-2 py-1 text-[0.625rem] leading-snug text-sela-800">
          Resep ini <strong>perkiraan</strong> — diisi sistem, belum dicocokkan dengan takaran
          dapur. HPP-nya belum bisa dipakai mengambil keputusan harga.
        </p>
      )}

      <div className="mt-2 grid gap-1.5">
        {baris.map((b, i) => {
          const bh = bahan.find((x) => x.id === b.bahan_id);
          const biaya = Math.round((Number(b.jumlah) || 0) * hargaEfektif(bh?.harga_satuan ?? 0, bh?.yield_persen ?? 100));
          return (
            <div key={i} className="flex items-center gap-1.5">
              <select
                value={b.bahan_id}
                onChange={(e) => {
                  setBaris((l) => l.map((x, k) => (k === i ? { ...x, bahan_id: Number(e.target.value) } : x)));
                  setKotor(true);
                }}
                className="h-11 w-full min-w-0 rounded-[0.5rem] border border-bersih-200 px-1.5 text-[0.875rem] sm:h-8 sm:w-auto sm:flex-1 sm:text-[0.75rem]"
              >
                {bahan.map((x) => (
                  <option
                    key={x.id}
                    value={x.id}
                    disabled={baris.some((lain, indeks) => indeks !== i && lain.bahan_id === x.id)}
                  >
                    {x.nama} ({x.satuan})
                  </option>
                ))}
              </select>
              <input
                value={b.jumlah}
                onChange={(e) => {
                  setBaris((l) => l.map((x, k) => (k === i ? { ...x, jumlah: e.target.value } : x)));
                  setKotor(true);
                }}
                inputMode="decimal"
                className="h-11 w-24 flex-1 rounded-[0.5rem] border border-bersih-200 px-2 text-right text-[0.875rem] tabular-nums outline-none sm:h-8 sm:w-16 sm:flex-none sm:px-1.5 sm:text-[0.75rem]"
              />
              <span className="w-16 shrink-0 text-right text-[0.6875rem] tabular-nums text-tinta-500">
                {rupiah(biaya)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setBaris((l) => l.filter((_, k) => k !== i));
                  setKotor(true);
                }}
                aria-label={`Hapus ${bh?.nama ?? "bahan"}`}
                className="h-11 w-9 shrink-0 text-[1.0625rem] text-tinta-500 sm:h-8 sm:w-6 sm:text-[0.875rem]"
              >
                ×
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => {
          const berikutnya = bahan.find((x) => !baris.some((b) => b.bahan_id === x.id));
          if (!berikutnya) {
            setPesan("Semua bahan sudah dipakai dalam resep ini.");
            return;
          }
          setBaris((l) => [...l, { bahan_id: berikutnya.id, jumlah: "" }]);
          setKotor(true);
          setPesan("");
        }}
        className="mt-1.5 h-11 w-full sm:h-8 rounded-[0.5rem] border border-dashed border-bersih-200 text-[0.8125rem] font-bold text-tinta-700"
      >
        + Bahan
      </button>

      <label className="mt-2 flex items-center justify-between gap-3 border-t border-bersih-200 pt-2 text-[0.6875rem] font-bold text-tinta-700">
        <span>Q-Factor resep (%)</span>
        <input
          type="number"
          min={0}
          max={100}
          step="0.1"
          value={qFactor}
          onChange={(e) => { setQFactor(e.target.value); setKotor(true); }}
          aria-label={`Q-Factor resep ${menu.nama} dalam persen`}
          className="h-9 w-24 rounded border border-bersih-200 px-2 text-right text-[0.8125rem]"
        />
      </label>
      <p className="text-[0.625rem] leading-snug text-tinta-500">
        Cadangan biaya kecil yang belum tercatat di bahan; default 0%. Yield sudah menangani susut bahan.
      </p>

      <div className="mt-1 grid gap-0.5 rounded bg-bersih-50 p-2 text-[0.6875rem]">
        <div className="flex justify-between"><span>Subtotal bahan siap pakai</span><span>{rupiah(hppDraf.hppBahan)}</span></div>
        <div className="flex justify-between"><span>Q-Factor ({qFactor || 0}%)</span><span>{rupiah(hppDraf.hppQFactor)}</span></div>
        <div className="flex justify-between"><span>Kemasan / porsi</span><span>{rupiah(hppDraf.biayaKemasan)}</span></div>
        <div className="flex justify-between border-t border-bersih-200 pt-1 font-extrabold">
          <span>Total HPP / porsi</span><span>{rupiah(hppDraf.total)}</span>
        </div>
        <div className="flex justify-between text-tinta-500">
          <span>HPP +{TAMBAHAN_HPP_PERSEN}% (estimasi biaya)</span>
          <span>{rupiah(hppDenganTambahan(hppDraf.total))}</span>
        </div>
      </div>

      {hppDraf.adaKosong && (
        <p className="mt-1 text-[0.625rem] leading-snug text-sela-800">
          Ada bahan yang harganya belum diisi — HPP ini <strong>kurang</strong> dari biaya
          sebenarnya. Isi harga lewat pembelian.
        </p>
      )}

      {margin !== null && foodCost !== null && (
        <p className="mt-0.5 text-[0.625rem] text-tinta-500">
          Laba kotor {rupiah(menu.harga - hppDraf.total)} · Food Cost {foodCost}% · Gross Margin {margin}%
        </p>
      )}

      {pesan && <p className="mt-1.5 text-[0.6875rem] leading-snug text-tinta-700">{pesan}</p>}

      <button
        type="button"
        onClick={simpan}
        disabled={sibuk}
        className="tombol-utama mt-2 h-10 w-full text-[0.8125rem] disabled:opacity-50"
      >
        {sibuk ? "Menyimpan…" : "Simpan resep"}
      </button>

      {!!resep?.baris.length && (
        <button
          type="button"
          onClick={() => void hapusResep()}
          disabled={sibuk || terbitkanSibuk}
          className="mt-2 h-10 w-full rounded-[0.625rem] border border-red-300 px-3 text-[0.8125rem] font-bold text-red-800 disabled:opacity-50"
        >
          {sibuk ? "Menghapus…" : "Hapus seluruh resep"}
        </button>
      )}

      {menuDraf && (
        <button
          type="button"
          onClick={async () => {
            if (!onTerbitkan || terbitkanSibuk) return;
            setTerbitkanSibuk(true);
            const berhasil = await onTerbitkan(menu.id);
            if (!berhasil) setPesan("Resep tersimpan, tetapi menu belum berhasil diterbitkan.");
            setTerbitkanSibuk(false);
          }}
          disabled={
            terbitkanSibuk || sibuk || kotor || !resep?.baris.length || !onTerbitkan
          }
          className="mt-2 h-11 w-full rounded-[0.625rem] bg-forest-900 px-3 text-[0.8125rem] font-extrabold text-cream-50 disabled:opacity-40"
        >
          {terbitkanSibuk
            ? "Menerbitkan…"
            : kotor
              ? "Simpan perubahan resep dulu"
              : "Terbitkan menu"}
        </button>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Catat: pembelian, opname, buang
// ─────────────────────────────────────────────────────────────────────

function BagianCatat() {
  const [bahan, setBahan] = useState<Bahan[]>([]);
  const [gerakan, setGerakan] = useState<Gerakan[]>([]);
  const [pesan, setPesan] = useState("");

  const muat = useCallback(async () => {
    try {
      const [bRes, gRes] = await Promise.all([
        fetch("/api/order/stok?lihat=bahan", { cache: "no-store" }),
        fetch("/api/order/stok?lihat=gerakan&batas=40", { cache: "no-store" }),
      ]);
      const b = await bRes.json();
      const g = await gRes.json();
      setBahan(b.bahan ?? []);
      setGerakan(g.gerakan ?? []);
    } catch {
      setPesan("Koneksi terputus.");
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  if (bahan.length === 0) {
    return (
      <KotakKosong
        judul="Belum ada bahan"
        isi="Pembelian dan opname butuh bahan. Isi tab Bahan lebih dulu."
      />
    );
  }

  return (
    <div className="grid gap-3">
      {pesan && <KotakPesan pesan={pesan} />}
      <FormPembelian bahan={bahan} onSelesai={muat} />
      <FormBuang bahan={bahan} onSelesai={muat} />

      <div>
        <p className="mb-1.5 text-[0.75rem] font-extrabold uppercase tracking-wider text-tinta-500">
          Buku besar stok
        </p>
        <ul className="divide-y divide-bersih-200 overflow-hidden rounded-[0.875rem] border border-bersih-200 bg-bersih-0">
          {gerakan.map((g) => (
            <li key={g.id} className="flex items-baseline gap-2 px-3 py-1.5">
              <span className="w-16 shrink-0 text-[0.625rem] font-bold uppercase text-tinta-500">
                {LABEL_JENIS[g.jenis] ?? g.jenis}
              </span>
              <span className="min-w-0 flex-1 truncate text-[0.75rem] text-tinta-900">
                {g.bahan}
              </span>
              <span
                className={[
                  "shrink-0 text-[0.75rem] font-bold tabular-nums",
                  Number(g.jumlah) < 0 ? "text-sela-800" : "text-forest-700",
                ].join(" ")}
              >
                {Number(g.jumlah) > 0 ? "+" : ""}
                {fmt(Number(g.jumlah))} {g.satuan}
              </span>
            </li>
          ))}
          {gerakan.length === 0 && (
            <li className="px-3 py-4 text-center text-[0.75rem] text-tinta-500">
              Belum ada gerakan stok.
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}

function FormPembelian({ bahan, onSelesai }: { bahan: Bahan[]; onSelesai: () => void }) {
  const [supplier, setSupplier] = useState("");
  const [nota, setNota] = useState("");
  const [baris, setBaris] = useState<{ bahan_id: number; jumlah: string; total_harga: string }[]>([]);
  const [pesan, setPesan] = useState("");
  const [sibuk, setSibuk] = useState(false);

  const total = baris.reduce((n, b) => n + (Number(b.total_harga) || 0), 0);

  const kirim = async () => {
    if (sibuk) return;
    if (!supplier.trim()) {
      setPesan("Nama supplier wajib diisi.");
      return;
    }
    const barisTerisi = baris.filter((b) => b.jumlah.trim() !== "" || b.total_harga.trim() !== "");
    if (barisTerisi.length === 0) {
      setPesan("Tambahkan minimal satu bahan beserta jumlah dan total harganya.");
      return;
    }
    for (const b of barisTerisi) {
      const jumlah = Number(b.jumlah);
      const totalHarga = Number(b.total_harga);
      if (!Number.isFinite(jumlah) || jumlah <= 0) {
        setPesan("Jumlah pembelian harus lebih dari 0 dan memakai satuan bahan.");
        return;
      }
      if (b.total_harga.trim() === "" || !Number.isInteger(totalHarga) || totalHarga < 0) {
        setPesan("Total harga tiap bahan wajib diisi dalam rupiah bulat dan tidak boleh negatif.");
        return;
      }
    }
    setSibuk(true);
    setPesan("");
    try {
      const r = await fetch("/api/order/stok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aksi: "pembelian",
          supplier,
          no_nota: nota,
          item: barisTerisi.map((b) => ({
            bahan_id: b.bahan_id,
            jumlah: Number(b.jumlah),
            total_harga: Number(b.total_harga),
          })),
          oleh: "admin",
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Pembelian gagal disimpan.");
        return;
      }
      setPesan(`Tersimpan · ${rupiah(j.data.pembelian.total)} · ${j.data.pembelian.nomor}`);
      setBaris([]);
      setNota("");
      onSelesai();
    } catch {
      setPesan("Koneksi terputus. Pembelian belum tersimpan.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-3">
      <p className="text-[0.8125rem] font-extrabold text-tinta-900">Pembelian dari supplier</p>
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        <Isian label="Supplier" nilai={supplier} ubah={setSupplier} tempat="Pasar Induk" />
        <Isian label="No. nota (opsional)" nilai={nota} ubah={setNota} tempat="INV-0123" />
      </div>
      <p className="mt-2 text-[0.6875rem] leading-snug text-tinta-500">
        Masukkan jumlah dalam satuan bahan (gram, ml, pcs, dan sebagainya) serta total yang dibayar.
        Harga per satuan dihitung otomatis.
      </p>

      <div className="mt-2 grid gap-1.5">
{/*
          ── DUA BARIS DI PONSEL, SATU BARIS DI LAYAR LEBAR ──────────

          Empat isian dalam satu baris di layar 360px: pilihan bahan
          menyusut sampai namanya terpotong ("Biji Kopi Arab…"),
          sedangkan kolom jumlah dan total harga tinggal ~56px — terlalu
          sempit untuk total nota yang nilainya bisa besar.

          Di ponsel: bahan selebar baris, lalu jumlah · total harga · hapus di
          baris kedua. Di layar lebar tetap satu baris seperti semula,
          karena di sana keempatnya memang muat.
        */}
        {baris.map((b, i) => (
          <div key={i} className="flex flex-wrap items-center gap-1.5">
            <select
              value={b.bahan_id}
              onChange={(e) =>
                setBaris((l) => l.map((x, k) => (k === i ? { ...x, bahan_id: Number(e.target.value) } : x)))
              }
              className="h-11 w-full min-w-0 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.875rem] sm:h-8 sm:w-auto sm:flex-1 sm:px-1.5 sm:text-[0.75rem]"
            >
              {bahan.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nama} ({x.satuan})
                </option>
              ))}
            </select>
            <input
              value={b.jumlah}
              onChange={(e) =>
                setBaris((l) => l.map((x, k) => (k === i ? { ...x, jumlah: e.target.value } : x)))
              }
              inputMode="decimal"
              placeholder="jumlah"
              aria-label={`Jumlah dalam ${bahan.find((x) => x.id === b.bahan_id)?.satuan ?? "satuan bahan"}`}
              className="h-11 w-20 flex-1 rounded-[0.5rem] border border-bersih-200 px-2 text-right text-[0.875rem] tabular-nums outline-none sm:h-8 sm:w-14 sm:flex-none sm:px-1.5 sm:text-[0.75rem]"
            />
            <input
              value={b.total_harga}
              onChange={(e) =>
                setBaris((l) => l.map((x, k) => (k === i ? { ...x, total_harga: e.target.value } : x)))
              }
              inputMode="numeric"
              placeholder="total Rp"
              aria-label={`Total harga untuk ${bahan.find((x) => x.id === b.bahan_id)?.nama ?? "bahan"}`}
              className="h-11 w-28 shrink-0 rounded-[0.5rem] border border-bersih-200 px-2 text-right text-[0.75rem] tabular-nums outline-none sm:h-8 sm:w-24"
            />
            <button
              type="button"
              onClick={() => setBaris((l) => l.filter((_, k) => k !== i))}
              aria-label="Hapus baris"
              className="h-11 w-9 shrink-0 text-[1.0625rem] text-tinta-500 sm:h-8 sm:w-6 sm:text-[0.875rem]"
            >
              ×
            </button>
            {Number(b.jumlah) > 0 && b.total_harga.trim() !== "" && Number.isFinite(Number(b.total_harga)) && (
              <p className="w-full text-right text-[0.625rem] tabular-nums text-tinta-500">
                Harga satuan ≈ {rupiah(Math.round(Number(b.total_harga) / Number(b.jumlah)))}/
                {bahan.find((x) => x.id === b.bahan_id)?.satuan ?? "satuan"}
              </p>
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => setBaris((l) => [...l, { bahan_id: bahan[0]?.id ?? 0, jumlah: "", total_harga: "" }])}
        className="mt-1.5 h-11 sm:h-11 w-full sm:h-8 rounded-[0.5rem] border border-dashed border-bersih-200 text-[0.8125rem] font-bold text-tinta-700"
      >
        + Bahan
      </button>

      <div className="mt-2 flex items-baseline justify-between">
        <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
          Total nota
        </span>
        <span className="text-[0.9375rem] font-extrabold tabular-nums text-tinta-900">
          {rupiah(total)}
        </span>
      </div>

      {pesan && <p className="mt-1 text-[0.6875rem] leading-snug text-tinta-700">{pesan}</p>}

      <button
        type="button"
        onClick={kirim}
        disabled={sibuk}
        className="tombol-utama mt-2 h-10 w-full text-[0.8125rem] disabled:opacity-50"
      >
        {sibuk ? "Menyimpan…" : "Simpan pembelian"}
      </button>
    </div>
  );
}

function FormBuang({ bahan, onSelesai }: { bahan: Bahan[]; onSelesai: () => void }) {
  const [bahanId, setBahanId] = useState(bahan[0]?.id ?? 0);
  const [jumlah, setJumlah] = useState("");
  const [alasan, setAlasan] = useState("");
  const [pesan, setPesan] = useState("");
  const [sibuk, setSibuk] = useState(false);

  const kirim = async () => {
    if (sibuk || !jumlah) return;
    setSibuk(true);
    setPesan("");
    try {
      const r = await fetch("/api/order/stok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aksi: "buang",
          bahan_id: bahanId,
          jumlah: Number(jumlah),
          catatan: alasan || "Dibuang",
          oleh: "admin",
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Gagal disimpan.");
        return;
      }
      setPesan("Tercatat.");
      setJumlah("");
      setAlasan("");
      onSelesai();
    } catch {
      setPesan("Koneksi terputus.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-3">
      <p className="text-[0.8125rem] font-extrabold text-tinta-900">Bahan dibuang / rusak</p>
      <div className="mt-1.5 flex items-center gap-1.5">
        <select
          value={bahanId}
          onChange={(e) => setBahanId(Number(e.target.value))}
          className="h-11 w-full min-w-0 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.875rem] sm:h-8 sm:w-auto sm:flex-1 sm:px-1.5 sm:text-[0.75rem]"
        >
          {bahan.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nama} ({x.satuan})
            </option>
          ))}
        </select>
        <input
          value={jumlah}
          onChange={(e) => setJumlah(e.target.value)}
          inputMode="decimal"
          placeholder="jumlah"
          className="h-11 sm:h-8 w-20 shrink-0 rounded-[0.5rem] border border-bersih-200 px-1.5 text-right text-[0.75rem] tabular-nums outline-none"
        />
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <input
          value={alasan}
          onChange={(e) => setAlasan(e.target.value)}
          placeholder="Alasan (rusak, tumpah…)"
          className="h-11 sm:h-8 min-w-0 flex-1 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.75rem] outline-none"
        />
        <button
          type="button"
          onClick={kirim}
          disabled={sibuk || !jumlah}
          className="h-11 sm:h-8 shrink-0 rounded-[0.5rem] bg-forest-900 px-3 text-[0.75rem] font-bold text-cream-50 transition hover:bg-forest-800 disabled:opacity-40"
        >
          Catat
        </button>
      </div>
      {pesan && <p className="mt-1 text-[0.6875rem] text-tinta-700">{pesan}</p>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// HPP
// ─────────────────────────────────────────────────────────────────────

function BagianHpp() {
  const [harian, setHarian] = useState<HppHari[] | null>(null);
  const [menu, setMenu] = useState<HppMenu[] | null>(null);
  const [pesan, setPesan] = useState("");
  const [urut, setUrut] = useState<"margin" | "nama">("margin");

  const muat = useCallback(async () => {
    try {
      const [hRes, mRes] = await Promise.all([
        fetch("/api/order/stok?lihat=harian&hari=14", { cache: "no-store" }),
        fetch("/api/order/stok?lihat=hpp", { cache: "no-store" }),
      ]);
      const h = await hRes.json();
      const m = await mRes.json();
      if (!hRes.ok) {
        setPesan(h.pesan ?? "Laporan HPP gagal dibaca.");
        return;
      }
      setHarian(h.harian ?? []);
      setMenu(m.menu ?? []);
    } catch {
      setPesan("Koneksi terputus.");
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const daftarMenu = useMemo(() => {
    const arr = [...(menu ?? [])];
    if (urut === "margin") {
      /*
        Diurutkan dari margin TERBURUK. Pertanyaan yang mendorong orang
        membuka tab ini adalah "menu mana yang tidak menghasilkan", bukan
        "menu mana yang paling untung" — yang terakhir tidak menuntut
        tindakan apa pun.
      */
      arr.sort((a, b) => (a.persen ?? 999) - (b.persen ?? 999));
    } else {
      arr.sort((a, b) => a.nama.localeCompare(b.nama, "id"));
    }
    return arr;
  }, [menu, urut]);

  const belumResep = (menu ?? []).filter((m) => m.jumlah_bahan === 0).length;
  const perkiraan = (menu ?? []).filter((m) => m.perkiraan).length;

  return (
    <div className="grid gap-3">
      {pesan && <KotakPesan pesan={pesan} />}

      <div>
        <p className="mb-1.5 text-[0.75rem] font-extrabold uppercase tracking-wider text-tinta-500">
          Laba kotor per hari
        </p>
        {/* Label tegas: hanya BAHAN. Menyebutnya "laba" akan membuat
            pemilik mengira tenaga kerja & sewa sudah terhitung. */}
        <p className="mb-1.5 text-[0.625rem] leading-snug text-tinta-500">
          HPP mencakup bahan siap pakai, Q-Factor dan kemasan — belum termasuk tenaga kerja,
          listrik, sewa, atau penyusutan. Angkanya laba kotor, bukan laba bersih.
        </p>
        <ul className="divide-y divide-bersih-200 overflow-hidden rounded-[0.875rem] border border-bersih-200 bg-bersih-0">
          {(harian ?? []).map((h) => (
            <li key={h.tanggal} className="px-3 py-1.5">
              <div className="flex items-baseline gap-2">
                <span className="flex-1 text-[0.75rem] font-semibold text-tinta-900">
                  {h.tanggal}
                </span>
                <span className="text-[0.75rem] font-bold tabular-nums text-tinta-900">
                  {rupiah(h.omzet)}
                </span>
                <span className="w-14 text-right text-[0.6875rem] tabular-nums text-tinta-500">
                  HPP {rupiah(h.hpp)}
                </span>
                <span
                  className={[
                    "w-12 text-right text-[0.75rem] font-bold tabular-nums",
                    h.laba < 0 ? "text-sela-800" : "text-forest-700",
                  ].join(" ")}
                >
                  {h.persen === null ? "—" : `${h.persen}%`}
                </span>
              </div>
              {h.hppTidakLengkap > 0 && (
                <p className="mt-0.5 text-[0.5625rem] text-sela-800">
                  Termasuk {rupiah(h.hppTidakLengkap)} dari resep yang belum lengkap — laba
                  sebenarnya lebih kecil.
                </p>
              )}
            </li>
          ))}
          {(harian ?? []).length === 0 && (
            <li className="px-3 py-4 text-center text-[0.75rem] text-tinta-500">
              Belum ada penjualan lunas dalam 14 hari terakhir.
            </li>
          )}
        </ul>
      </div>

      <div>
        <div className="mb-1.5 flex items-center gap-2">
          <p className="flex-1 text-[0.75rem] font-extrabold uppercase tracking-wider text-tinta-500">
            HPP per menu
          </p>
          <button
            type="button"
            onClick={() => setUrut((u) => (u === "margin" ? "nama" : "margin"))}
            className="h-11 sm:h-8 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.8125rem] sm:text-[0.6875rem] font-bold text-tinta-700"
          >
            {urut === "margin" ? "Margin terburuk" : "Urut nama"}
          </button>
        </div>

        {(belumResep > 0 || perkiraan > 0) && (
          <p className="mb-1.5 rounded bg-sela-50 px-2 py-1 text-[0.625rem] leading-snug text-sela-800">
            {belumResep > 0 && <>{belumResep} menu belum punya resep. </>}
            {perkiraan > 0 && <>{perkiraan} menu memakai resep perkiraan yang belum diverifikasi.</>}
          </p>
        )}

        <ul className="divide-y divide-bersih-200 overflow-hidden rounded-[0.875rem] border border-bersih-200 bg-bersih-0">
          {daftarMenu.slice(0, 80).map((m) => (
            /*
              ── NAMA DI ATAS, ANGKA BERLABEL DI BAWAH ──────────────────

              Sebelumnya satu baris memuat nama + tiga kolom angka berlebar
              tetap (w-16 + w-16 + w-12 = 176px). Di layar 360px itu
              menyisakan ~110px untuk NAMA MENU — dan nama menu Nabawi
              ("Crispy Chicken Steak", "Flavoured Latte Panas / Dingin")
              terpotong di tengah kata.

              Yang lebih buruk: tiga angka berdampingan tanpa label —
              38.400 · 55.000 · 30% — dan hanya kepala daftar di atas
              halaman yang menjelaskan urutannya. Begitu digulir, labelnya
              hilang dan angkanya jadi tiga bilangan tanpa arti.

              Di ponsel sekarang: nama selebar layar, lalu tiga angka
              BERLABEL di baris kedua. Di layar lebar tetap satu baris,
              karena di sana kolomnya memang sejajar dan labelnya terbaca.
            */
            <li
              key={m.menu_id}
              className="grid gap-0.5 px-3 py-2.5 sm:flex sm:items-baseline sm:gap-2 sm:py-1.5"
            >
              <span className="min-w-0 flex-1 text-[0.875rem] font-semibold text-tinta-900 sm:truncate sm:text-[0.75rem] sm:font-normal">
                {m.nama}
              </span>
              {m.jumlah_bahan === 0 ? (
                <span className="text-[0.75rem] font-bold text-sela-800 sm:shrink-0 sm:text-[0.625rem]">
                  tanpa resep
                </span>
              ) : (
                <>
                  {/*
                    Di ponsel: tiga pasangan label+nilai dalam satu baris
                    yang bisa membungkus. `flex-1` membuatnya berbagi lebar
                    rata, jadi tidak ada kolom yang "menang" lebar tetap.
                  */}
                  <span className="flex gap-3 sm:hidden">
                    <span className="flex flex-col">
                      <span className="text-[0.5625rem] font-bold uppercase tracking-wider text-tinta-500">
                        HPP
                      </span>
                      <span className="text-[0.8125rem] tabular-nums text-tinta-900">
                        {rupiah(m.hpp)}
                      </span>
                    </span>
                    <span className="flex flex-col">
                      <span className="text-[0.5625rem] font-bold uppercase tracking-wider text-tinta-500">
                        Harga
                      </span>
                      <span className="text-[0.8125rem] tabular-nums text-tinta-900">
                        {rupiah(m.harga)}
                      </span>
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[0.5625rem] font-bold uppercase tracking-wider text-tinta-500">
                        Food Cost · Margin
                      </span>
                      <span
                        className={[
                          "text-[0.75rem] font-bold tabular-nums",
                          (m.persen ?? 0) < 0 ? "text-sela-800" : "text-forest-700",
                        ].join(" ")}
                      >
                        {m.foodCostPersen === null ? "—" : `${m.foodCostPersen}%`}
                        {m.persen === null ? " · —" : ` · ${m.persen}%`}
                        {!m.lengkap && <span title="ada bahan tanpa harga">*</span>}
                      </span>
                    </span>
                  </span>

                  {/* Layar lebar: satu baris, seperti sebelumnya. */}
                  <span className="hidden w-16 shrink-0 text-right text-[0.6875rem] tabular-nums text-tinta-500 sm:block">
                    {rupiah(m.hpp)}
                  </span>
                  <span className="hidden w-16 shrink-0 text-right text-[0.6875rem] tabular-nums text-tinta-500 sm:block">
                    {rupiah(m.harga)}
                  </span>
                  <span
                    className={[
                      "hidden w-28 shrink-0 text-right text-[0.6875rem] font-bold tabular-nums sm:block",
                      (m.persen ?? 0) < 0 ? "text-sela-800" : "text-forest-700",
                    ].join(" ")}
                  >
                    {m.foodCostPersen === null ? "—" : `FC ${m.foodCostPersen}%`}
                    {m.persen === null ? " · GM —" : ` · GM ${m.persen}%`}
                    {!m.lengkap && <span title="ada bahan tanpa harga">*</span>}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
        {perkiraan > 0 && (
          <p className="mt-1 text-[0.5625rem] leading-snug text-tinta-500">
            * HPP kurang dari biaya sebenarnya karena ada bahan yang harganya belum diisi.
          </p>
        )}
      </div>
    </div>
  );
}

// ── Potongan kecil yang dipakai berulang ──────────────────────────────

function Isian({
  label,
  nilai,
  ubah,
  tempat,
  angka,
  lebar,
}: {
  label: string;
  nilai: string;
  ubah: (v: string) => void;
  tempat?: string;
  angka?: boolean;
  lebar?: boolean;
}) {
  return (
    <label className={lebar ? "col-span-2" : ""}>
      <span className="text-[0.625rem] font-bold uppercase tracking-wider text-tinta-500">
        {label}
      </span>
      <input
        value={nilai}
        onChange={(e) => ubah(e.target.value)}
        inputMode={angka ? "numeric" : undefined}
        placeholder={tempat}
        className="mt-0.5 h-8 w-full rounded-[0.5rem] border border-bersih-200 px-2 text-[0.75rem] outline-none"
      />
    </label>
  );
}

function KotakPesan({ pesan }: { pesan: string }) {
  return (
    <div className="rounded-[0.625rem] border border-sela-200 bg-sela-50 px-3 py-2">
      <p className="text-[0.75rem] leading-snug text-sela-800">{pesan}</p>
    </div>
  );
}

function KotakKosong({ judul, isi }: { judul: string; isi: string }) {
  return (
    <div className="rounded-[0.875rem] border border-dashed border-bersih-200 bg-bersih-100 px-4 py-8 text-center">
      <p className="text-[0.9375rem] font-semibold text-tinta-500">{judul}</p>
      <p className="mt-1 text-[0.8125rem] leading-snug text-tinta-500">{isi}</p>
    </div>
  );
}

/** Angka stok: 2 desimal paling banyak, tanpa nol berekor. */
function fmt(n: number): string {
  if (!Number.isFinite(n)) return "0";
  return String(Math.round(n * 100) / 100);
}
