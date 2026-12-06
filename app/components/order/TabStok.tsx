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
import { IkonCari } from "./Ikon";
import {
  hargaEfektif,
  rincianHppMenu,
  rekomendasiHargaJual,
  MARKUP_REKOMENDASI_HARGA,
} from "@/app/lib/order/hpp";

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

export type ResepMaster = {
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
  baris: {
    bahan_id: number;
    nama: string;
    satuan: string;
    jumlah: number;
    harga_satuan: number;
    harga_efektif: number;
    biaya: number;
  }[];
  dipakai_menu: { id: number; nama: string }[];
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

type PembelianLaporan = {
  id: number;
  nomor: string;
  supplier: string;
  no_nota: string;
  total: number;
  dibayar: boolean;
  catatan: string;
  oleh: string;
  dibeli_at: string;
  item: Array<{
    id: number;
    bahan_id: number;
    bahan: string;
    satuan: string;
    jumlah: number;
    harga_satuan: number;
  }>;
};

type Bagian = "bahan" | "resep" | "catat" | "belanja" | "hpp";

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
  tabAwal,
  onBuatMenuDariResep,
  onResepBerubah,
}: {
  menuIdAwal?: number | null;
  tabAwal?: Bagian;
  onTerbitkan?: (id: number) => Promise<boolean>;
  onBuatMenuDariResep?: (resepId: number) => void;
  onResepBerubah?: () => void;
  kategoriMenu?: KategoriMenu[];
}) {
  const [bagian, setBagian] = useState<Bagian>(tabAwal ?? (menuIdAwal ? "resep" : "bahan"));

  useEffect(() => {
    if (tabAwal) setBagian(tabAwal);
  }, [tabAwal]);

  return (
    <div className="grid w-full min-w-0 max-w-full gap-4 overflow-x-clip p-4 sm:p-6">
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["bahan", "Bahan"],
            ["resep", "Resep"],
            ["catat", "Catat"],
            ["belanja", "Belanja"],
            ["hpp", "HPP"],
          ] as [Bagian, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setBagian(k)}
            aria-pressed={bagian === k}
            className={[
              "h-11 rounded-[0.625rem] px-3.5 text-[0.8125rem] font-bold transition",
              bagian === k
                ? "bg-forest-900 text-cream-50"
                : "border border-bersih-200 text-tinta-700 hover:bg-bersih-100",
            ].join(" ")}
          >
            {label}
          </button>
        ))}
      </div>

      {bagian === "bahan" && <BagianBahan />}
      {bagian === "resep" && (
        <BagianResep
          onBuatMenuDariResep={onBuatMenuDariResep}
          onResepBerubah={onResepBerubah}
        />
      )}
      {bagian === "catat" && <BagianCatat />}
      {bagian === "belanja" && <BagianBelanja />}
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
  const [editId, setEditId] = useState<number | null>(null);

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
          className="tombol-utama h-11 px-4 text-[0.8125rem]"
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
            <IkonCari className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-tinta-500" />
            <span className="sr-only">Cari bahan</span>
            <input
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              placeholder="Cari bahan atau kategori…"
              aria-label="Cari bahan atau kategori"
              className="h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 pl-10 pr-3 text-[0.9375rem] text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-tinta-700"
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
        <section className="rounded-[0.875rem] border border-sela-200 bg-sela-50/70 p-3">
          <h3 className="text-[0.75rem] font-extrabold text-sela-800">Hampir habis · {hampirHabis.length}</h3>
          {hampirHabis.length > 0 ? (
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {hampirHabis.map((b) => (
                <li key={b.id} className="rounded-[0.625rem] border border-sela-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[0.8125rem] font-bold text-tinta-900">{b.nama}</p>
                    <span className="shrink-0 rounded-full bg-sela-100 px-2 py-0.5 text-[0.6875rem] font-extrabold text-sela-800">
                      Hampir habis
                    </span>
                  </div>
                  <p className="mt-1 text-[0.75rem] text-tinta-700">
                    Stok {fmt(b.stok)} {b.satuan} · minimum {fmt(b.stok_minimum)} {b.satuan}
                  </p>
                  <p className="mt-0.5 text-[0.6875rem] text-tinta-500">{b.kategori || "Lainnya"}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[0.75rem] text-sela-800">Tidak ada bahan aktif yang hampir habis.</p>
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
                    <span className="shrink-0 rounded-full bg-sela-700 px-2 py-0.5 text-[0.6875rem] font-extrabold text-white">
                      Habis
                    </span>
                  </div>
                  <p className="mt-1 text-[0.75rem] text-tinta-700">
                    Stok {fmt(b.stok)} {b.satuan} · minimum {fmt(b.stok_minimum)} {b.satuan}
                  </p>
                  <p className="mt-0.5 text-[0.6875rem] text-tinta-500">{b.kategori || "Lainnya"}</p>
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
              <li key={b.id} className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <p className="truncate text-[0.8125rem] font-bold text-tinta-900">{b.nama}</p>
                      <span
                        className={[
                          "shrink-0 rounded px-1.5 py-0.5 text-[0.6875rem] font-extrabold uppercase",
                          !b.aktif
                            ? "bg-bersih-200 text-tinta-700"
                            : b.status === "habis"
                              ? "bg-sela-700 text-white"
                              : b.status === "kritis"
                                ? "bg-sela-100 text-sela-800"
                                : b.status === "belum_dicatat"
                                  ? "bg-bersih-200 text-tinta-700"
                                  : "bg-daun-100 text-forest-700",
                        ].join(" ")}
                      >
                        {!b.aktif ? "nonaktif" : b.status === "belum_dicatat" ? "belum dicatat" : b.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[0.75rem] text-tinta-500">
                      Stok {fmt(b.stok)} {b.satuan} · beli {rupiah(b.harga_satuan)}/{b.satuan} · min {fmt(b.stok_minimum)}
                    </p>
                    <p className="mt-0.5 text-[0.6875rem] text-tinta-500">
                      Efektif {rupiah(hargaEfektif(b.harga_satuan, b.yield_persen))}/{b.satuan} siap pakai
                    </p>
                    {b.catatan && (
                      <p className="mt-0.5 text-[0.6875rem] text-tinta-500">Catatan: {b.catatan}</p>
                    )}
                    <label className="mt-1 inline-flex items-center gap-1.5 text-[0.6875rem] text-tinta-500">
                      Kategori
                      <select
                        aria-label={`Kategori ${b.nama}`}
                        value={b.kategori || "Lainnya"}
                        disabled={kategoriSibuk === b.id}
                        onChange={(e) => ubahKategori(b, e.target.value)}
                        className="h-9 rounded border border-bersih-200 bg-white pl-2.5 pr-9 text-[0.75rem] text-tinta-800 disabled:opacity-60"
                      >
                        {KATEGORI_BAHAN.map((pilihan) => <option key={pilihan} value={pilihan}>{pilihan}</option>)}
                      </select>
                    </label>
                    <YieldKecil bahan={b} onSelesai={muat} />
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditId((cur) => (cur === b.id ? null : b.id))}
                      aria-expanded={editId === b.id}
                      className="h-9 rounded-[0.5rem] border border-bersih-200 px-3 text-[0.75rem] font-bold text-tinta-700 transition hover:bg-bersih-100"
                    >
                      {editId === b.id ? "Tutup" : "Edit"}
                    </button>
                    <OpnameKecil bahan={b} onSelesai={muat} onSibuk={setSibuk} sibuk={sibuk} />
                  </div>
                </div>
                {editId === b.id && (
                  <FormEditBahan
                    bahan={b}
                    onTutup={() => setEditId(null)}
                    onSelesai={() => {
                      setEditId(null);
                      muat();
                    }}
                    onPesan={setPesan}
                  />
                )}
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
            className="h-10 min-w-0 rounded-[0.625rem] border border-bersih-200 bg-bersih-0 pl-2.5 pr-9 text-[0.8125rem] font-normal outline-none focus:border-forest-500"
          >
            {KATEGORI_BAHAN.map((pilihan) => <option key={pilihan} value={pilihan}>{pilihan}</option>)}
          </select>
        </label>
        <Isian label="Yield siap pakai (%)" nilai={yieldPersen} ubah={setYieldPersen} tempat="100" angka />
        <Isian label="Stok minimum" nilai={minimum} ubah={setMinimum} tempat="500" angka />
        <Isian label="Stok awal" nilai={awal} ubah={setAwal} tempat="1000" angka />
      </div>
      <p className="mt-2 text-[0.75rem] leading-snug text-tinta-500">
        Harga berjalan hanya diisi dari buku pembelian supplier. Yield 1–100% menghitung porsi siap
        pakai; contoh Yield 80% membuat biaya efektif 1,25× harga beli.
      </p>
      <button
        type="button"
        onClick={simpan}
        disabled={sibuk}
        className="tombol-utama mt-2 h-11 w-full text-[0.8125rem] disabled:opacity-50"
      >
        {sibuk ? "Menyimpan…" : "Simpan bahan"}
      </button>
    </div>
  );
}

function FormEditBahan({
  bahan,
  onTutup,
  onSelesai,
  onPesan,
}: {
  bahan: Bahan;
  onTutup: () => void;
  onSelesai: () => void;
  onPesan: (p: string) => void;
}) {
  const [nama, setNama] = useState(bahan.nama);
  const [satuan, setSatuan] = useState(bahan.satuan);
  const [kategori, setKategori] = useState(bahan.kategori || "Lainnya");
  const [yieldPersen, setYieldPersen] = useState(String(bahan.yield_persen ?? 100));
  const [minimum, setMinimum] = useState(String(bahan.stok_minimum ?? 0));
  const [catatan, setCatatan] = useState(bahan.catatan ?? "");
  const [sibuk, setSibuk] = useState(false);

  const simpan = async () => {
    if (sibuk) return;
    if (!nama.trim() || !satuan.trim()) {
      onPesan("Nama dan satuan bahan wajib diisi.");
      return;
    }
    const y = Number(yieldPersen);
    if (!Number.isFinite(y) || y < 1 || y > 100) {
      onPesan("Yield harus 1–100%.");
      return;
    }
    const min = Number(minimum);
    if (!Number.isFinite(min) || min < 0) {
      onPesan("Stok minimum harus angka 0 atau lebih.");
      return;
    }
    setSibuk(true);
    try {
      const res = await fetch("/api/order/stok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aksi: "ubah_bahan",
          id: bahan.id,
          nama: nama.trim(),
          satuan: satuan.trim(),
          kategori,
          yield_persen: y,
          stok_minimum: min,
          catatan: catatan.trim(),
        }),
      });
      const j = await res.json();
      if (!res.ok) {
        onPesan(j.pesan ?? "Bahan gagal diperbarui.");
        return;
      }
      onPesan(`Bahan ${nama.trim()} diperbarui.`);
      onSelesai();
    } catch {
      onPesan("Koneksi terputus.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="mt-2.5 rounded-[0.75rem] border border-bersih-200 bg-bersih-50 p-3">
      <div className="grid grid-cols-2 gap-2">
        <Isian label="Nama bahan" nilai={nama} ubah={setNama} tempat="Cabai merah" lebar />
        <Isian label="Satuan" nilai={satuan} ubah={setSatuan} tempat="gram / ml / pcs" />
        <label className="grid min-w-0 gap-1 text-[0.6875rem] font-semibold text-tinta-700">
          Kategori
          <select
            value={kategori}
            onChange={(e) => setKategori(e.target.value)}
            className="h-10 min-w-0 rounded-[0.625rem] border border-bersih-200 bg-bersih-0 pl-2.5 pr-9 text-[0.8125rem] font-normal outline-none focus:border-forest-500"
          >
            {KATEGORI_BAHAN.map((pilihan) => (
              <option key={pilihan} value={pilihan}>
                {pilihan}
              </option>
            ))}
          </select>
        </label>
        <Isian label="Yield siap pakai (%)" nilai={yieldPersen} ubah={setYieldPersen} tempat="100" angka />
        <Isian label="Stok minimum" nilai={minimum} ubah={setMinimum} tempat="500" angka />
        <Isian label="Catatan (opsional)" nilai={catatan} ubah={setCatatan} tempat="Catatan bahan" lebar />
      </div>
      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          onClick={simpan}
          disabled={sibuk}
          className="tombol-utama h-10 flex-1 text-[0.8125rem] disabled:opacity-50"
        >
          {sibuk ? "Menyimpan…" : "Simpan perubahan"}
        </button>
        <button
          type="button"
          onClick={onTutup}
          className="h-10 rounded-[0.625rem] border border-bersih-200 bg-bersih-0 px-3 text-[0.8125rem] text-tinta-700"
        >
          Batal
        </button>
      </div>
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
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-tinta-500">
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
          className="h-9 w-16 rounded border border-bersih-200 px-2 text-right text-[0.75rem] text-tinta-900"
        />
      </label>
      <button
        type="button"
        onClick={() => void simpan()}
        disabled={sibuk || Number(nilai) === (bahan.yield_persen ?? 100)}
        className="h-9 rounded border border-bersih-200 px-2.5 font-bold text-tinta-700 disabled:opacity-40"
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
          className="h-11 sm:h-8 shrink-0 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.75rem] sm:text-[0.6875rem] font-bold text-tinta-700 disabled:opacity-50"
        >
          Batal
        </button>
      </div>
      {pesan && <p className="mt-1 text-[0.6875rem] leading-snug text-tinta-500">{pesan}</p>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Resep Master & Perhitungan HPP + Rekomendasi Harga Jual
// ─────────────────────────────────────────────────────────────────────

function BagianResep({
  onBuatMenuDariResep,
  onResepBerubah,
}: {
  onBuatMenuDariResep?: (resepId: number) => void;
  onResepBerubah?: () => void;
}) {
  const [resepList, setResepList] = useState<ResepMaster[] | null>(null);
  const [bahan, setBahan] = useState<Bahan[]>([]);
  const [cari, setCari] = useState("");
  const [dipilihId, setDipilihId] = useState<number | null>(null);
  const [modeBaru, setModeBaru] = useState(false);
  const [pesan, setPesan] = useState("");

  const muat = useCallback(async () => {
    try {
      const [rRes, bRes] = await Promise.all([
        fetch("/api/order/stok?lihat=resep_master", { cache: "no-store" }),
        fetch("/api/order/stok?lihat=bahan", { cache: "no-store" }),
      ]);
      const rJson = await rRes.json();
      const bJson = await bRes.json();
      if (!rRes.ok) {
        setPesan(rJson.pesan ?? "Daftar resep gagal dibaca.");
        return;
      }
      setResepList(rJson.resep ?? []);
      setBahan(bJson.bahan ?? []);
    } catch {
      setPesan("Koneksi terputus.");
    }
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  const resepTersaring = useMemo(() => {
    const q = cari.trim().toLocaleLowerCase("id-ID");
    return (resepList ?? []).filter((r) => {
      if (!q) return true;
      const namaMenuTerkait = r.dipakai_menu.map((m) => m.nama).join(" ");
      return `${r.nama} ${namaMenuTerkait}`.toLocaleLowerCase("id-ID").includes(q);
    });
  }, [resepList, cari]);

  const terpilih = !modeBaru && dipilihId !== null
    ? (resepList ?? []).find((r) => r.id === dipilihId) ?? null
    : null;

  return (
    <div className="grid gap-3">
      {pesan && <KotakPesan pesan={pesan} />}

      {bahan.length === 0 && !pesan && (
        <KotakKosong
          judul="Belum ada bahan baku"
          isi="Tambahkan bahan di tab Bahan dulu. Stok dikelola per bahan, bukan per menu."
        />
      )}

      {bahan.length > 0 && resepList && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-3 shadow-[0_1px_2px_rgba(22,19,15,0.04)]">
            <div className="min-w-0">
              <p className="text-[0.875rem] font-extrabold text-tinta-900">
                Resep &amp; perhitungan harga jual
              </p>
              <p className="mt-0.5 text-[0.75rem] leading-snug text-tinta-500">
                Susun takaran bahan untuk menghitung HPP dan rekomendasi harga jual ({MARKUP_REKOMENDASI_HARGA}× HPP), lalu jadikan menu siap jual.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setModeBaru(true);
                setDipilihId(null);
              }}
              className="tombol-utama h-11 shrink-0 px-4 text-[0.8125rem]"
            >
              + Resep baru
            </button>
          </div>

          {(modeBaru || terpilih) && (
            <FormResepMaster
              key={modeBaru ? "baru" : `edit-${terpilih?.id}`}
              resep={terpilih}
              bahan={bahan}
              onTutup={() => {
                setModeBaru(false);
                setDipilihId(null);
              }}
              onTersimpan={async (idBaru) => {
                setModeBaru(false);
                setDipilihId(idBaru);
                await muat();
                onResepBerubah?.();
              }}
              onTerhapus={async () => {
                setModeBaru(false);
                setDipilihId(null);
                await muat();
                onResepBerubah?.();
              }}
              onBuatMenuDariResep={onBuatMenuDariResep}
            />
          )}

          <section className="rounded-[0.875rem] bg-bersih-0 p-2.5 shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)]">
            <label className="relative block">
              <IkonCari className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-tinta-500" />
              <span className="sr-only">Cari resep atau menu</span>
              <input
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                type="search"
                inputMode="search"
                placeholder="Cari nama resep atau menu terkait…"
                aria-label="Cari resep atau menu"
                className="h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 pl-10 pr-3 text-[0.9375rem] text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-tinta-700"
              />
            </label>
            <p aria-live="polite" className="mt-2 text-right text-[0.6875rem] tabular-nums text-tinta-500">
              {resepTersaring.length} dari {resepList.length} resep
            </p>
          </section>

          {resepTersaring.length === 0 ? (
            <KotakKosong
              judul={resepList.length === 0 ? "Belum ada resep" : "Resep tidak ditemukan"}
              isi={resepList.length === 0 ? "Tekan “+ Resep baru” untuk membuat resep pertama Anda." : "Coba kata pencarian lain."}
            />
          ) : (
            <ul
              className="grid w-full min-w-0 gap-3"
              style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 16rem), 1fr))" }}
            >
              {resepTersaring.map((r) => {
                const aktif = !modeBaru && dipilihId === r.id;
                const dipakai = r.dipakai_menu.length;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setModeBaru(false);
                        setDipilihId(r.id);
                      }}
                      aria-pressed={aktif}
                      className={[
                        "flex h-full min-h-36 w-full flex-col gap-3 rounded-[0.875rem] border bg-bersih-0 p-3 text-left shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)] transition",
                        aktif ? "border-forest-700 ring-2 ring-forest-700/15" : "border-bersih-200 hover:border-forest-700/50",
                      ].join(" ")}
                    >
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="line-clamp-2 text-[0.9375rem] font-extrabold leading-snug text-tinta-900">
                            {r.nama}
                          </h3>
                          <p className="mt-0.5 text-[0.6875rem] font-semibold text-tinta-500">
                            {r.jumlah_bahan} bahan
                            {dipakai > 0 ? ` · dipakai di ${dipakai} menu` : " · siap dijadikan menu"}
                          </p>
                        </div>
                        <span
                          className={[
                            "shrink-0 rounded-full px-2 py-1 text-[0.6875rem] font-extrabold",
                            dipakai > 0
                              ? "bg-daun-100 text-forest-900"
                              : "border border-sela-200 bg-sela-50 text-sela-800",
                          ].join(" ")}
                        >
                          {dipakai > 0 ? "Terhubung" : "Siap pakai"}
                        </span>
                      </div>
                      <div className="mt-auto grid grid-cols-2 gap-2 border-t border-bersih-100 pt-2">
                        <span className="flex flex-col gap-0.5">
                          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
                            HPP / porsi
                          </span>
                          <span className="text-[0.8125rem] font-extrabold tabular-nums text-forest-900">
                            {rupiah(r.hpp)}
                          </span>
                        </span>
                        <span className="flex flex-col gap-0.5">
                          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
                            Harga jual
                          </span>
                          <span className="text-[0.8125rem] font-extrabold tabular-nums text-tinta-900">
                            {rupiah(r.harga_jual)}
                          </span>
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function FormResepMaster({
  resep,
  bahan,
  onTutup,
  onTersimpan,
  onTerhapus,
  onBuatMenuDariResep,
}: {
  resep: ResepMaster | null;
  bahan: Bahan[];
  onTutup: () => void;
  onTersimpan: (id: number) => Promise<void>;
  onTerhapus: () => Promise<void>;
  onBuatMenuDariResep?: (resepId: number) => void;
}) {
  const [nama, setNama] = useState(resep?.nama ?? "");
  const [baris, setBaris] = useState<{ bahan_id: number; jumlah: string }[]>(() =>
    resep && resep.baris.length > 0
      ? resep.baris.map((b) => ({ bahan_id: b.bahan_id, jumlah: String(b.jumlah) }))
      : bahan[0]
        ? [{ bahan_id: bahan[0].id, jumlah: "" }]
        : [],
  );
  const [qFactor, setQFactor] = useState(String(resep?.q_factor_persen ?? 0));
  const [biayaKemasan, setBiayaKemasan] = useState(String(resep?.biaya_kemasan ?? 0));
  const [hargaJual, setHargaJual] = useState(
    resep ? String(resep.harga_jual > 0 ? resep.harga_jual : resep.harga_rekomendasi) : "",
  );
  const [hargaManual, setHargaManual] = useState(Boolean(resep));
  const [kotor, setKotor] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState("");

  /*
    HPP & rekomendasi harga jual dihitung LANGSUNG saat mengetik.
    Resep baru otomatis mengikuti rekomendasi 2× HPP sampai admin menyunting
    kolom harga jual secara manual.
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
    const rincian = rincianHppMenu(
      hppBahan,
      Number(qFactor),
      Math.max(0, Math.round(Number(biayaKemasan.replace(/\D/g, "")) || 0)),
    );
    const rekomendasi = rekomendasiHargaJual(rincian.total);
    return { ...rincian, adaKosong, rekomendasi };
  }, [baris, bahan, qFactor, biayaKemasan]);

  useEffect(() => {
    if (!hargaManual) {
      setHargaJual(hppDraf.rekomendasi > 0 ? String(hppDraf.rekomendasi) : "");
    }
  }, [hargaManual, hppDraf.rekomendasi]);

  const hargaJualAngka = Math.max(0, Math.round(Number(hargaJual.replace(/\D/g, "")) || 0));
  const margin = hargaJualAngka > 0
    ? Math.round(((hargaJualAngka - hppDraf.total) / hargaJualAngka) * 100)
    : null;
  const foodCost = hargaJualAngka > 0
    ? Math.round((hppDraf.total / hargaJualAngka) * 100)
    : null;

  const simpan = async () => {
    if (sibuk) return;
    const namaBersih = nama.trim();
    if (!namaBersih) {
      setPesan("Nama resep wajib diisi.");
      return;
    }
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
          aksi: "simpan_resep_master",
          resep_id: resep?.id ?? null,
          nama: namaBersih,
          q_factor_persen: qFactorPersen,
          biaya_kemasan: Math.max(0, Math.round(Number(biayaKemasan.replace(/\D/g, "")) || 0)),
          harga_jual: hargaJualAngka,
          baris: barisTerisi.map((b) => ({ bahan_id: b.bahan_id, jumlah: Number(b.jumlah) })),
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Resep gagal disimpan.");
        return;
      }
      setKotor(false);
      setPesan("Resep & harga jual tersimpan.");
      await onTersimpan(Number(j.data?.id ?? resep?.id ?? 0));
    } catch {
      setPesan("Koneksi terputus. Resep belum tersimpan.");
    } finally {
      setSibuk(false);
    }
  };

  const hapusResep = async () => {
    if (!resep || sibuk) return;
    if (resep.dipakai_menu.length > 0) {
      setPesan("Resep masih dipakai oleh menu. Hapus menunya dulu jika ingin menghapus resep ini.");
      return;
    }
    if (!window.confirm(`Hapus resep “${resep.nama}” secara permanen?`)) return;
    setSibuk(true);
    setPesan("");
    try {
      const r = await fetch("/api/order/stok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aksi: "hapus_resep_master", resep_id: resep.id }),
      });
      const j = await r.json();
      if (!r.ok) {
        setPesan(j.pesan ?? "Resep gagal dihapus.");
        return;
      }
      await onTerhapus();
    } catch {
      setPesan("Koneksi terputus. Resep belum terhapus.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="rounded-[0.875rem] border border-forest-700/25 bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04),0_8px_20px_-12px_rgba(22,19,15,0.18)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-forest-700">
            {resep ? "Sunting resep" : "Buat resep baru"}
          </p>
          <h3 className="text-[1rem] font-extrabold text-tinta-900">
            {resep ? resep.nama : "Resep baru"}
          </h3>
        </div>
        <button
          type="button"
          onClick={onTutup}
          className="h-11 rounded-[0.5rem] border border-bersih-200 px-3 text-[0.75rem] font-bold text-tinta-700 hover:bg-bersih-100 sm:h-9"
        >
          Tutup
        </button>
      </div>

      {resep && resep.dipakai_menu.length > 0 && (
        <p className="mt-2 rounded-[0.5rem] border border-daun-100 bg-daun-100/60 px-3 py-1.5 text-[0.75rem] text-forest-900">
          Terhubung ke menu:{" "}
          <strong>{resep.dipakai_menu.map((m) => m.nama).join(", ")}</strong>. Perubahan takaran bahan otomatis ikut menyinkronkan HPP menu tersebut.
        </p>
      )}

      <label className="mt-3 block">
        <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
          Nama resep <span className="text-sela-700">*</span>
        </span>
        <input
          value={nama}
          onChange={(e) => {
            setNama(e.target.value);
            setKotor(true);
          }}
          maxLength={80}
          placeholder="Mis. Nasi Goreng Kebuli"
          className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 text-[0.9375rem] text-tinta-900 outline-none focus:border-forest-700"
        />
      </label>

      <div className="mt-3">
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
            Komposisi bahan baku (per 1 porsi)
          </span>
          <span className="text-[0.6875rem] text-tinta-500">Stok dikelola di Bahan</span>
        </div>

        <div className="grid gap-1.5">
          {baris.map((b, i) => {
            const bh = bahan.find((x) => x.id === b.bahan_id);
            const biaya = Math.round(
              (Number(b.jumlah) || 0) * hargaEfektif(bh?.harga_satuan ?? 0, bh?.yield_persen ?? 100),
            );
            return (
              <div key={i} className="flex items-center gap-1.5">
                <select
                  value={b.bahan_id}
                  onChange={(e) => {
                    setBaris((l) => l.map((x, k) => (k === i ? { ...x, bahan_id: Number(e.target.value) } : x)));
                    setKotor(true);
                  }}
                  aria-label={`Bahan ${i + 1}`}
                  className="h-11 w-full min-w-0 rounded-[0.5rem] border border-bersih-200 bg-bersih-0 pl-2.5 pr-9 text-[0.875rem] sm:h-9 sm:w-auto sm:flex-1 sm:text-[0.75rem]"
                >
                  {bahan.map((x) => (
                    <option
                      key={x.id}
                      value={x.id}
                      disabled={baris.some((lain, indeks) => indeks !== i && lain.bahan_id === x.id)}
                    >
                      {x.nama} ({x.satuan} · stok {fmt(x.stok)})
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
                  placeholder="Takaran"
                  aria-label={`Takaran ${bh?.nama ?? "bahan"}`}
                  className="h-11 w-24 flex-1 rounded-[0.5rem] border border-bersih-200 px-2 text-right text-[0.875rem] tabular-nums outline-none sm:h-9 sm:w-20 sm:flex-none sm:text-[0.75rem]"
                />
                <span className="w-16 shrink-0 text-right text-[0.75rem] font-semibold tabular-nums text-tinta-700">
                  {rupiah(biaya)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBaris((l) => l.filter((_, k) => k !== i));
                    setKotor(true);
                  }}
                  aria-label={`Hapus ${bh?.nama ?? "bahan"}`}
                  className="grid size-11 shrink-0 place-items-center rounded-[0.5rem] text-[1.0625rem] text-tinta-500 hover:bg-bersih-100 sm:size-9 sm:text-[0.875rem]"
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
          className="mt-2 h-11 w-full rounded-[0.5rem] border border-dashed border-bersih-300 text-[0.8125rem] font-bold text-tinta-700 hover:bg-bersih-50 sm:h-9"
        >
          + Tambah bahan
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-bersih-200 pt-3">
        <label>
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
            Q-Factor (%)
          </span>
          <input
            type="number"
            min={0}
            max={100}
            step="0.1"
            value={qFactor}
            onChange={(e) => {
              setQFactor(e.target.value);
              setKotor(true);
            }}
            className="mt-1 h-11 w-full rounded-[0.5rem] border border-bersih-200 px-2.5 text-right text-[0.875rem] tabular-nums outline-none focus:border-forest-700"
          />
        </label>
        <label>
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
            Biaya kemasan (Rp)
          </span>
          <input
            value={biayaKemasan}
            onChange={(e) => {
              setBiayaKemasan(e.target.value.replace(/\D/g, ""));
              setKotor(true);
            }}
            inputMode="numeric"
            placeholder="0"
            className="mt-1 h-11 w-full rounded-[0.5rem] border border-bersih-200 px-2.5 text-right text-[0.875rem] tabular-nums outline-none focus:border-forest-700"
          />
        </label>
      </div>

      {/* Ringkasan HPP + Rekomendasi Harga Jual */}
      <div className="mt-3 rounded-[0.625rem] border border-bersih-200 bg-bersih-50 p-3">
        <div className="grid gap-1 text-[0.75rem]">
          <div className="flex justify-between text-tinta-700">
            <span>Subtotal bahan siap pakai</span>
            <span className="tabular-nums">{rupiah(hppDraf.hppBahan)}</span>
          </div>
          <div className="flex justify-between text-tinta-700">
            <span>Q-Factor ({qFactor || 0}%)</span>
            <span className="tabular-nums">{rupiah(hppDraf.hppQFactor)}</span>
          </div>
          <div className="flex justify-between text-tinta-700">
            <span>Kemasan / porsi</span>
            <span className="tabular-nums">{rupiah(hppDraf.biayaKemasan)}</span>
          </div>
          <div className="flex justify-between border-t border-bersih-200 pt-1.5 text-[0.875rem] font-extrabold text-forest-900">
            <span>Total HPP / porsi</span>
            <span className="tabular-nums">{rupiah(hppDraf.total)}</span>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[0.5rem] border border-sela-200 bg-sela-50 px-3 py-2">
          <div>
            <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-sela-800">
              Rekomendasi harga jual ({MARKUP_REKOMENDASI_HARGA}× HPP)
            </p>
            <p className="text-[1rem] font-extrabold tabular-nums text-sela-800">
              {hppDraf.rekomendasi > 0 ? rupiah(hppDraf.rekomendasi) : "Isi takaran & harga bahan"}
            </p>
          </div>
          {hppDraf.rekomendasi > 0 && hargaJualAngka !== hppDraf.rekomendasi && (
            <button
              type="button"
              onClick={() => {
                setHargaJual(String(hppDraf.rekomendasi));
                setHargaManual(false);
                setKotor(true);
              }}
              className="h-11 rounded-[0.5rem] border border-sela-700/30 bg-bersih-0 px-3 text-[0.75rem] font-bold text-sela-800 hover:bg-sela-100 sm:h-9"
            >
              Pakai rekomendasi
            </button>
          )}
        </div>

        <label className="mt-2.5 block">
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-700">
            Harga jual (dapat diubah manual)
          </span>
          <input
            value={hargaJual}
            onChange={(e) => {
              setHargaManual(true);
              setHargaJual(e.target.value.replace(/\D/g, ""));
              setKotor(true);
            }}
            inputMode="numeric"
            placeholder="0"
            className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-300 bg-bersih-0 px-3 text-[0.9375rem] font-extrabold tabular-nums text-tinta-900 outline-none focus:border-forest-700"
          />
        </label>

        {margin !== null && foodCost !== null && (
          <p className="mt-1.5 text-[0.75rem] font-semibold tabular-nums text-tinta-700">
            Laba kotor {rupiah(hargaJualAngka - hppDraf.total)} · Food Cost {foodCost}% · Margin {margin}%
          </p>
        )}

        {hppDraf.adaKosong && (
          <p className="mt-1.5 text-[0.75rem] leading-snug text-sela-800">
            Ada bahan yang harganya belum diisi — isi harga lewat tab <strong>Catat</strong> (pembelian) agar HPP dan rekomendasi harga akurat.
          </p>
        )}
      </div>

      {pesan && <p role="status" className="mt-2 text-[0.75rem] font-semibold text-tinta-800">{pesan}</p>}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => void simpan()}
          disabled={sibuk}
          className="tombol-utama h-11 w-full text-[0.8125rem] disabled:opacity-50"
        >
          {sibuk ? "Menyimpan…" : "Simpan resep"}
        </button>

        {resep && onBuatMenuDariResep && (
          <button
            type="button"
            disabled={sibuk || kotor}
            onClick={() => onBuatMenuDariResep(resep.id)}
            className="h-11 w-full rounded-[0.625rem] border border-forest-700/30 bg-daun-100 px-3 text-[0.8125rem] font-extrabold text-forest-900 transition hover:bg-daun-100/70 disabled:opacity-45"
          >
            {kotor ? "Simpan resep dulu" : "Buat menu dari resep ini"}
          </button>
        )}
      </div>

      {resep && (
        <button
          type="button"
          onClick={() => void hapusResep()}
          disabled={sibuk || resep.dipakai_menu.length > 0}
          className="mt-2 h-11 w-full rounded-[0.625rem] border border-sela-200 bg-sela-50 px-3 text-[0.8125rem] font-bold text-sela-800 hover:bg-sela-100 disabled:opacity-45"
        >
          {resep.dipakai_menu.length > 0
            ? `Dipakai di ${resep.dipakai_menu.length} menu (tidak bisa dihapus)`
            : sibuk
              ? "Menghapus…"
              : "Hapus resep"}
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
  const [cariBuku, setCariBuku] = useState("");
  const [filterJenis, setFilterJenis] = useState<string>("semua");
  const [filterOleh, setFilterOleh] = useState<string>("semua");
  const [filterTanggal, setFilterTanggal] = useState<string>("");

  const muat = useCallback(async () => {
    try {
      const [bRes, gRes] = await Promise.all([
        fetch("/api/order/stok?lihat=bahan", { cache: "no-store" }),
        fetch("/api/order/stok?lihat=gerakan&batas=200", { cache: "no-store" }),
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

  const daftarStaff = useMemo(() => {
    const unik = new Set<string>();
    for (const g of gerakan) {
      const nama = (g.oleh || "").trim();
      if (nama) unik.add(nama);
    }
    return [...unik].sort((a, b) => a.localeCompare(b, "id"));
  }, [gerakan]);

  const gerakanTersaring = useMemo(() => {
    const q = cariBuku.trim().toLowerCase();
    return gerakan.filter((g) => {
      if (filterJenis !== "semua" && g.jenis !== filterJenis) return false;
      if (filterOleh !== "semua" && (g.oleh || "").trim() !== filterOleh) return false;
      if (filterTanggal && formatWaktuStok(g.dibuat_at).tanggalKey !== filterTanggal) return false;
      if (q) {
        const cocok =
          g.bahan.toLowerCase().includes(q) ||
          (g.catatan || "").toLowerCase().includes(q) ||
          (g.oleh || "").toLowerCase().includes(q);
        if (!cocok) return false;
      }
      return true;
    });
  }, [gerakan, cariBuku, filterJenis, filterOleh, filterTanggal]);

  const adaFilter =
    cariBuku.trim() !== "" ||
    filterJenis !== "semua" ||
    filterOleh !== "semua" ||
    filterTanggal !== "";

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
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="text-[0.75rem] font-extrabold uppercase tracking-wider text-tinta-500">
            Buku besar stok
          </p>
          <span className="text-[0.6875rem] tabular-nums text-tinta-500">
            {gerakanTersaring.length} dari {gerakan.length} catatan
          </span>
        </div>

        <div className="mb-2 grid gap-2 rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-2.5">
          <label className="relative block">
            <IkonCari className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-tinta-500" />
            <span className="sr-only">Cari buku besar stok</span>
            <input
              value={cariBuku}
              onChange={(e) => setCariBuku(e.target.value)}
              type="search"
              inputMode="search"
              placeholder="Cari bahan, catatan, atau staff…"
              aria-label="Cari bahan, catatan, atau staff"
              className="h-10 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-50 pl-10 pr-3 text-[0.8125rem] text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-tinta-700"
            />
          </label>

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            <select
              aria-label="Filter jenis gerakan stok"
              value={filterJenis}
              onChange={(e) => setFilterJenis(e.target.value)}
              className="h-10 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-0 pl-2.5 pr-9 text-[0.8125rem] text-tinta-800 outline-none focus:border-forest-500"
            >
              <option value="semua">Semua jenis</option>
              {Object.entries(LABEL_JENIS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter staff pencatat"
              value={filterOleh}
              onChange={(e) => setFilterOleh(e.target.value)}
              className="h-10 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-0 pl-2.5 pr-9 text-[0.8125rem] text-tinta-800 outline-none focus:border-forest-500"
            >
              <option value="semua">Semua staff</option>
              {daftarStaff.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Filter tanggal"
              value={filterTanggal}
              onChange={(e) => setFilterTanggal(e.target.value)}
              className="h-10 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-0 px-2.5 text-[0.8125rem] text-tinta-800 outline-none focus:border-forest-500"
            />
          </div>

          {adaFilter && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setCariBuku("");
                  setFilterJenis("semua");
                  setFilterOleh("semua");
                  setFilterTanggal("");
                }}
                className="text-[0.75rem] font-bold text-sela-800 hover:underline"
              >
                Reset filter
              </button>
            </div>
          )}
        </div>

        <ul className="divide-y divide-bersih-200 overflow-hidden rounded-[0.875rem] border border-bersih-200 bg-bersih-0">
          {gerakanTersaring.map((g) => {
            const waktu = formatWaktuStok(g.dibuat_at);
            return (
              <li key={g.id} className="px-3 py-2">
                <div className="flex items-baseline gap-2">
                  <span className="w-16 shrink-0 text-[0.6875rem] font-bold uppercase text-tinta-500">
                    {LABEL_JENIS[g.jenis] ?? g.jenis}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold text-tinta-900">
                    {g.bahan}
                  </span>
                  <span
                    className={[
                      "shrink-0 text-[0.8125rem] font-extrabold tabular-nums",
                      Number(g.jumlah) < 0 ? "text-sela-800" : "text-forest-700",
                    ].join(" ")}
                  >
                    {Number(g.jumlah) > 0 ? "+" : ""}
                    {fmt(Number(g.jumlah))} {g.satuan}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-[4.5rem] text-[0.6875rem] text-tinta-500">
                  {waktu.tampilan && <span className="tabular-nums">{waktu.tampilan}</span>}
                  {Number(g.nilai) > 0 && (
                    <span className="font-semibold tabular-nums text-tinta-700">
                      · {rupiah(Number(g.nilai))}
                    </span>
                  )}
                  {g.oleh && <span>· oleh {g.oleh}</span>}
                  {g.catatan && <span className="text-tinta-700">· {g.catatan}</span>}
                </div>
              </li>
            );
          })}
          {gerakanTersaring.length === 0 && (
            <li className="px-3 py-4 text-center text-[0.75rem] text-tinta-500">
              {gerakan.length === 0 ? "Belum ada gerakan stok." : "Tidak ada catatan yang cocok dengan filter."}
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
              className="h-11 w-full min-w-0 rounded-[0.5rem] border border-bersih-200 bg-bersih-0 pl-2.5 pr-9 text-[0.875rem] sm:h-8 sm:w-auto sm:flex-1 sm:pl-2 sm:pr-8 sm:text-[0.75rem]"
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
              <p className="w-full text-right text-[0.6875rem] tabular-nums text-tinta-500">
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
        className="mt-1.5 h-11 w-full rounded-[0.5rem] border border-dashed border-bersih-200 text-[0.8125rem] font-bold text-tinta-700 sm:h-9"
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

      {pesan && <p className="mt-1 text-[0.75rem] leading-snug text-tinta-700">{pesan}</p>}

      <button
        type="button"
        onClick={kirim}
        disabled={sibuk}
        className="tombol-utama mt-2 h-11 w-full text-[0.8125rem] disabled:opacity-50"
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
// Belanja: laporan uang pengeluaran belanja stok/bahan
// ─────────────────────────────────────────────────────────────────────

function BagianBelanja() {
  const [daftar, setDaftar] = useState<PembelianLaporan[] | null>(null);
  const [pesan, setPesan] = useState("");
  const [periode, setPeriode] = useState<"semua" | "hari" | "7hari" | "30hari">("semua");
  const [cari, setCari] = useState("");
  const [filterOleh, setFilterOleh] = useState("semua");
  const [filterTanggal, setFilterTanggal] = useState("");

  const muat = useCallback(async () => {
    try {
      const res = await fetch("/api/order/stok?lihat=pembelian&batas=200", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) {
        setPesan(j.pesan ?? "Laporan pengeluaran belanja gagal dibaca.");
        return;
      }
      setDaftar(j.pembelian ?? []);
    } catch {
      setPesan("Koneksi terputus.");
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const daftarStaff = useMemo(() => {
    const unik = new Set<string>();
    for (const p of daftar ?? []) {
      const nama = (p.oleh || "").trim();
      if (nama) unik.add(nama);
    }
    return [...unik].sort((a, b) => a.localeCompare(b, "id"));
  }, [daftar]);

  const pembelianTersaring = useMemo(() => {
    const list = daftar ?? [];
    const q = cari.trim().toLowerCase();
    const hariIniKey = formatWaktuStok(new Date().toISOString()).tanggalKey;
    const batasMs =
      periode === "7hari"
        ? Date.now() - 7 * 86400_000
        : periode === "30hari"
          ? Date.now() - 30 * 86400_000
          : null;

    return list.filter((p) => {
      const waktu = formatWaktuStok(p.dibeli_at);
      if (filterTanggal) {
        if (waktu.tanggalKey !== filterTanggal) return false;
      } else if (periode === "hari") {
        if (waktu.tanggalKey !== hariIniKey) return false;
      } else if (batasMs !== null) {
        const ms = new Date(p.dibeli_at).getTime();
        if (!Number.isFinite(ms) || ms < batasMs) return false;
      }
      if (filterOleh !== "semua" && (p.oleh || "").trim() !== filterOleh) return false;
      if (q) {
        const cocokItem = (p.item ?? []).some((it) => it.bahan.toLowerCase().includes(q));
        const cocok =
          p.supplier.toLowerCase().includes(q) ||
          p.nomor.toLowerCase().includes(q) ||
          (p.no_nota || "").toLowerCase().includes(q) ||
          (p.oleh || "").toLowerCase().includes(q) ||
          (p.catatan || "").toLowerCase().includes(q) ||
          cocokItem;
        if (!cocok) return false;
      }
      return true;
    });
  }, [daftar, periode, cari, filterOleh, filterTanggal]);

  const totalPengeluaran = useMemo(
    () => pembelianTersaring.reduce((sum, p) => sum + (Number(p.total) || 0), 0),
    [pembelianTersaring],
  );
  const rataPerNota =
    pembelianTersaring.length > 0 ? Math.round(totalPengeluaran / pembelianTersaring.length) : 0;

  const adaFilter =
    periode !== "semua" || cari.trim() !== "" || filterOleh !== "semua" || filterTanggal !== "";

  return (
    <div className="grid gap-3">
      {pesan && <KotakPesan pesan={pesan} />}

      {daftar === null ? (
        <div className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-4 text-center text-[0.8125rem] text-tinta-500">
          Memuat laporan pengeluaran belanja…
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-3">
              <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
                Total pengeluaran belanja
              </p>
              <p className="mt-1 text-[1.25rem] font-extrabold tabular-nums text-sela-800">
                {rupiah(totalPengeluaran)}
              </p>
            </div>
            <div className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-3">
              <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
                Jumlah nota pembelian
              </p>
              <p className="mt-1 text-[1.25rem] font-extrabold tabular-nums text-tinta-900">
                {pembelianTersaring.length} nota
              </p>
            </div>
            <div className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-3">
              <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
                Rata-rata per nota
              </p>
              <p className="mt-1 text-[1.25rem] font-extrabold tabular-nums text-tinta-900">
                {rupiah(rataPerNota)}
              </p>
            </div>
          </div>

          <div className="grid gap-2 rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-2.5">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["semua", "Semua"],
                  ["hari", "Hari ini"],
                  ["7hari", "7 hari"],
                  ["30hari", "30 hari"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setPeriode(k);
                    setFilterTanggal("");
                  }}
                  aria-pressed={!filterTanggal && periode === k}
                  className={[
                    "h-9 rounded-[0.5rem] px-3 text-[0.75rem] font-bold transition",
                    !filterTanggal && periode === k
                      ? "bg-forest-900 text-cream-50"
                      : "border border-bersih-200 text-tinta-700 hover:bg-bersih-100",
                  ].join(" ")}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="relative block">
              <IkonCari className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-tinta-500" />
              <span className="sr-only">Cari belanja stok</span>
              <input
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                type="search"
                inputMode="search"
                placeholder="Cari supplier, no. nota, bahan, atau staff…"
                aria-label="Cari supplier, no. nota, bahan, atau staff"
                className="h-10 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-50 pl-10 pr-3 text-[0.8125rem] text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-tinta-700"
              />
            </label>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <select
                aria-label="Filter staff pembelanjaan"
                value={filterOleh}
                onChange={(e) => setFilterOleh(e.target.value)}
                className="h-10 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-0 pl-2.5 pr-9 text-[0.8125rem] text-tinta-800 outline-none focus:border-forest-500"
              >
                <option value="semua">Semua staff</option>
                {daftarStaff.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <input
                type="date"
                aria-label="Filter tanggal belanja"
                value={filterTanggal}
                onChange={(e) => setFilterTanggal(e.target.value)}
                className="h-10 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-0 px-2.5 text-[0.8125rem] text-tinta-800 outline-none focus:border-forest-500"
              />
            </div>

            {adaFilter && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setPeriode("semua");
                    setCari("");
                    setFilterOleh("semua");
                    setFilterTanggal("");
                  }}
                  className="text-[0.75rem] font-bold text-sela-800 hover:underline"
                >
                  Reset filter
                </button>
              </div>
            )}
          </div>

          {pembelianTersaring.length === 0 ? (
            <KotakKosong
              judul={daftar.length === 0 ? "Belum ada belanja stok" : "Tidak ada nota yang cocok"}
              isi={
                daftar.length === 0
                  ? "Catat pembelian dari supplier di tab Catat untuk melihat laporan pengeluaran belanja."
                  : "Ubah kata kunci, staff, atau rentang tanggal filter."
              }
            />
          ) : (
            <ul className="grid gap-2">
              {pembelianTersaring.map((p) => {
                const waktu = formatWaktuStok(p.dibeli_at);
                return (
                  <li
                    key={p.id}
                    className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[0.875rem] font-extrabold text-tinta-900">
                          {p.supplier}
                        </p>
                        <p className="mt-0.5 text-[0.6875rem] text-tinta-500">
                          <span className="font-semibold text-tinta-700">{p.nomor}</span>
                          {p.no_nota && <span> · Nota {p.no_nota}</span>}
                          {waktu.tampilan && <span> · {waktu.tampilan}</span>}
                          {p.oleh && <span> · oleh {p.oleh}</span>}
                        </p>
                      </div>
                      <p className="shrink-0 text-[0.9375rem] font-extrabold tabular-nums text-sela-800">
                        {rupiah(Number(p.total) || 0)}
                      </p>
                    </div>

                    {p.item && p.item.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {p.item.map((it) => (
                          <span
                            key={it.id}
                            className="inline-flex items-center gap-1 rounded-[0.5rem] bg-bersih-50 px-2 py-1 text-[0.6875rem] text-tinta-800"
                          >
                            <span className="font-semibold">{it.bahan}</span>
                            <span className="tabular-nums text-tinta-500">
                              {fmt(it.jumlah)} {it.satuan} · {rupiah(it.harga_satuan)}/{it.satuan}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    {p.catatan && (
                      <p className="mt-1.5 text-[0.6875rem] text-tinta-500">{p.catatan}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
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
        <p className="mb-1.5 text-[0.75rem] leading-snug text-tinta-500">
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
                <p className="mt-0.5 text-[0.6875rem] text-sela-800">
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
          <p className="mb-1.5 rounded bg-sela-50 px-2 py-1 text-[0.75rem] leading-snug text-sela-800">
            {belumResep > 0 && <>{belumResep} menu belum punya resep. </>}
            {perkiraan > 0 && <>{perkiraan} menu memakai resep perkiraan yang belum diverifikasi.</>}
          </p>
        )}

        <ul className="divide-y divide-bersih-200 overflow-hidden rounded-[0.875rem] border border-bersih-200 bg-bersih-0">
          {daftarMenu.slice(0, 80).map((m) => (
            <li
              key={m.menu_id}
              className="grid gap-0.5 px-3 py-2.5 sm:flex sm:items-baseline sm:gap-2 sm:py-1.5"
            >
              <span className="min-w-0 flex-1 text-[0.875rem] font-semibold text-tinta-900 sm:truncate sm:text-[0.75rem] sm:font-normal">
                {m.nama}
              </span>
              {m.jumlah_bahan === 0 ? (
                <span className="text-[0.75rem] font-bold text-sela-800 sm:shrink-0 sm:text-[0.6875rem]">
                  tanpa resep
                </span>
              ) : (
                <>
                  <span className="flex gap-3 sm:hidden">
                    <span className="flex flex-col">
                      <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
                        HPP
                      </span>
                      <span className="text-[0.8125rem] tabular-nums text-tinta-900">
                        {rupiah(m.hpp)}
                      </span>
                    </span>
                    <span className="flex flex-col">
                      <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
                        Harga
                      </span>
                      <span className="text-[0.8125rem] tabular-nums text-tinta-900">
                        {rupiah(m.harga)}
                      </span>
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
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
          <p className="mt-1 text-[0.6875rem] leading-snug text-tinta-500">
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
      <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
        {label}
      </span>
      <input
        value={nilai}
        onChange={(e) => ubah(e.target.value)}
        inputMode={angka ? "numeric" : undefined}
        placeholder={tempat}
        className="mt-0.5 h-10 w-full rounded-[0.5rem] border border-bersih-200 px-2.5 text-[0.8125rem] outline-none"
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

/** Format timestamp ISO ke tanggal & jam WIB serta kunci YYYY-MM-DD untuk filter tanggal. */
function formatWaktuStok(iso: string): { tanggalKey: string; tampilan: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { tanggalKey: "", tampilan: "" };
  const tanggalKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  const tanggal = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
  const jam = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return { tanggalKey, tampilan: `${tanggal} · ${jam} WIB` };
}
