"use client";

/**
 * Portal admin: kelola menu, harga, ketersediaan, pajak & biaya layanan.
 *
 * KEPUTUSAN DESAIN
 *
 * 1. Daftar, bukan kartu. Admin mengerjakan tugas berulang (mengubah harga,
 *    menandai habis) — yang dibutuhkan adalah kepadatan dan kolom yang
 *    sejajar, bukan kartu besar yang memakan ruang.
 *
 * 2. "Tandai habis" adalah sakelar di baris, bukan buka detail lalu simpan.
 *    Ini aksi yang paling sering dilakukan saat jam sibuk dan harus bisa
 *    selesai dalam satu ketukan.
 *
 * 3. Harga disunting dengan input angka + format rupiah saat kehilangan
 *    fokus. Kasir/admin mengetik "68000", bukan "Rp68.000".
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { rupiah } from "@/app/lib/order/tipe";
import { BilahStaf } from "./Kerangka";
import type { KategoriMenu, Meja, Menu, PilihanMenu } from "@/app/lib/order/tipe";
import type { AturanBiaya } from "@/app/lib/order/aturan";
import { hppDenganTambahan, MARKUP_REKOMENDASI_HARGA, TAMBAHAN_HPP_PERSEN } from "@/app/lib/order/hpp";
import {
  IkonCentang,
  IkonSilang,
  IkonTambah,
  IkonHapus,
  IkonBintang,
  IkonCari,
  IkonCariHapus,
  IkonBill,
  IkonJam,
  IkonMeja,
  IkonMenu,
  IkonKategoriMenu,
  IkonMuatUlang,
  IkonPajak,
  IkonStok,
} from "./Ikon";
import { TombolKepala } from "./TombolKepala";
import { Sidebar } from "./Sidebar";
import { saringMenu, type SaringanStatus } from "@/app/lib/order/saring";
import { TabMeja } from "./TabMeja";
import { TabStok, type ResepMaster } from "./TabStok";
import { KartuRingkasan } from "./KartuRingkasan";
import { DaftarRiwayat } from "./DaftarRiwayat";
import type { BarisRiwayat, RingkasanPenjualan } from "@/app/lib/order/riwayat";

type Saringan = SaringanStatus;
type HppMenuAdmin = { hpp: number; lengkap: boolean; jumlah_bahan: number };

type RiwayatBiaya = {
  id: number;
  siapa: string;
  sebelum: AturanBiaya | null;
  sesudah: AturanBiaya | null;
  created_at: string;
};

export function PortalAdmin({
  awal,
  aturanAwal,
  bisaUbah,
  galatAwal,
  meja,
}: {
  awal: { kategori: KategoriMenu[]; menu: Menu[] };
  aturanAwal: AturanBiaya;
  bisaUbah: boolean;
  galatAwal: string;
  /** Meja aktif — untuk tab Meja (daftar + QR). */
  meja: Meja[];
}) {
  const [menu, setMenu] = useState<Menu[]>(awal.menu);
  const [hppMenu, setHppMenu] = useState<Map<number, HppMenuAdmin>>(new Map());
  const [aturan, setAturan] = useState<AturanBiaya>(aturanAwal);
  const [aturanDraf, setAturanDraf] = useState<AturanBiaya>(aturanAwal);
  const [riwayatBiaya, setRiwayatBiaya] = useState<RiwayatBiaya[] | null>(null);
  const [sibukBiaya, setSibukBiaya] = useState(false);
  const [pesanBiaya, setPesanBiaya] = useState("");
  const [galat, setGalat] = useState(galatAwal);
  const [tab, setTab] = useState<"menu" | "biaya" | "jam" | "meja" | "penjualan" | "stok">("penjualan");
  const [sidebarTerbuka, setSidebarTerbuka] = useState(true);
  const [menuResepAwalId, setMenuResepAwalId] = useState<number | null>(null);
  const [resepMaster, setResepMaster] = useState<ResepMaster[]>([]);
  const [resepAwalUntukMenu, setResepAwalUntukMenu] = useState<number | null>(null);
  const [tabStokAwal, setTabStokAwal] = useState<"bahan" | "resep" | "catat" | "hpp">("bahan");
  useEffect(() => {
    try {
      if (window.localStorage.getItem("nabawi.sidebar") === "tutup") setSidebarTerbuka(false);
    } catch {
      /* mode privat: biarkan terbuka */
    }
  }, []);
  /** Jam buka yang sedang berlaku (dibaca dari database, bukan konstanta). */
  const [jam, setJam] = useState<{
    buka24Jam: boolean;
    mentah: string;
    contoh24Jam: string;
    catatan: string;
  } | null>(null);
  const [sibukJam, setSibukJam] = useState(false);
  const [pesanJam, setPesanJam] = useState("");
  const [jamHariKerja, setJamHariKerja] = useState("");
  const [jamAkhirPekan, setJamAkhirPekan] = useState("");
  const [sunting, setSunting] = useState<Menu | null>(null);
  /*
    ── HALAMAN, BUKAN SATU DAFTAR 126 BARIS ────────────────────────────

    Tabel menu dirender SELURUH barisnya sekaligus: 126 baris × 5 kolom,
    tanpa halaman. Di ponsel itu berarti menggulir 126 kartu untuk sampai
    ke menu yang namanya berawalan "W", dan setiap kali saringan berubah
    tinggi halaman melompat sejauh ribuan piksel.

    Sepuluh baris per halaman adalah yang bisa dilihat sekaligus di layar
    360px tanpa menggulir, dan itu juga yang membuat nomor menu bisa
    dihitung mundur ("tadi yang saya ubah nomor berapa").
  */
  const [halamanMenu, setHalamanMenu] = useState(1);
  const [baru, setBaru] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [tersimpan, setTersimpan] = useState("");

  // ── Tab Penjualan: rangkuman hari ini + riwayat pesanan ────────────────
  //
  // Dimuat saat tabnya DIBUKA, bukan saat halaman dimuat. Admin yang datang
  // untuk mengubah harga tidak perlu menunggu dua kueri agregat sebelum
  // tabel menunya tampil.
  const [ringkasan, setRingkasan] = useState<RingkasanPenjualan | null>(null);
  const [pesanRingkasan, setPesanRingkasan] = useState("");
  const [riwayat, setRiwayat] = useState<BarisRiwayat[]>([]);
  const [pesanRiwayat, setPesanRiwayat] = useState("");
  const [muatPenjualanSibuk, setMuatPenjualanSibuk] = useState(false);

  function toggleSidebar() {
    setSidebarTerbuka((terbuka) => {
      const berikutnya = !terbuka;
      try {
        window.localStorage.setItem("nabawi.sidebar", berikutnya ? "buka" : "tutup");
      } catch {
        /* abaikan */
      }
      return berikutnya;
    });
  }

  const muatHppMenu = useCallback(async () => {
    if (!bisaUbah) return;
    try {
      const res = await fetch("/api/order/stok?lihat=hpp", { cache: "no-store" });
      if (!res.ok) return;
      const j = (await res.json()) as {
        menu?: { menu_id: number; hpp: number; lengkap: boolean; jumlah_bahan: number }[];
      };
      if (!Array.isArray(j.menu)) return;
      setHppMenu(new Map(j.menu.map((item) => [item.menu_id, item])));
    } catch {
      // HPP tidak menghalangi pengelolaan menu; tampilkan kosong sampai terbaca.
    }
  }, [bisaUbah]);

  const muatResepMaster = useCallback(async () => {
    if (!bisaUbah) return;
    try {
      const res = await fetch("/api/order/stok?lihat=resep_master", { cache: "no-store" });
      if (!res.ok) return;
      const j = (await res.json()) as { resep?: ResepMaster[] };
      if (Array.isArray(j.resep)) setResepMaster(j.resep);
    } catch {
      // Abaikan jika gagal sementara; dialog tetap memberi pesan jelas.
    }
  }, [bisaUbah]);

  useEffect(() => {
    if (tab === "menu") {
      void muatHppMenu();
      void muatResepMaster();
    }
  }, [tab, menu.length, muatHppMenu, muatResepMaster]);

  const muatPenjualan = useCallback(async () => {
    setMuatPenjualanSibuk(true);
    try {
      const res = await fetch("/api/order/riwayat?batas=60", { cache: "no-store" });
      const j = (await res.json()) as {
        ringkasan?: RingkasanPenjualan | null;
        pesan_ringkasan?: string;
        riwayat?: BarisRiwayat[];
        pesan_riwayat?: string;
        pesan?: string;
      };
      if (!res.ok) {
        setPesanRingkasan(j.pesan ?? "Rangkuman belum bisa dibaca.");
        setPesanRiwayat(j.pesan ?? "Riwayat belum bisa dibaca.");
        return;
      }
      setRingkasan(j.ringkasan ?? null);
      setPesanRingkasan(j.pesan_ringkasan ?? "");
      setRiwayat(j.riwayat ?? []);
      setPesanRiwayat(j.pesan_riwayat ?? "");
    } catch {
      setPesanRingkasan("Koneksi terputus. Rangkuman belum diperbarui.");
      setPesanRiwayat("Koneksi terputus. Riwayat belum diperbarui.");
    } finally {
      setMuatPenjualanSibuk(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "penjualan") void muatPenjualan();
  }, [tab, muatPenjualan]);

  const muatBiaya = useCallback(async () => {
    try {
      const res = await fetch("/api/order/biaya", { cache: "no-store" });
      if (!res.ok) return;
      const j = (await res.json()) as { aturan?: AturanBiaya; riwayat?: RiwayatBiaya[] };
      if (j.aturan) {
        setAturan(j.aturan);
        setAturanDraf(j.aturan);
      }
      if (Array.isArray(j.riwayat)) setRiwayatBiaya(j.riwayat);
    } catch {
      /* abaikan gangguan sesaat; nilai awal tetap tampil */
    }
  }, []);

  useEffect(() => {
    if (tab === "biaya") void muatBiaya();
  }, [tab, muatBiaya]);

  // Peta id → nama. Dipakai pencarian menu dan label kategori.
  // Identitasnya dijaga stabil karena ikut jadi dependensi useMemo di bawah:
  // kalau dibuat ulang tiap render, hasil saringan dihitung ulang terus.
  const namaKategori = useMemo(
    () => new Map(awal.kategori.map((k) => [k.id, k.nama])),
    [awal.kategori]
  );


  // ── Saringan daftar menu ──────────────────────────────────────────────
  // 126 menu berarti admin harus menggulir ±3 layar untuk sampai ke "Wagyu".
  // Tiga saringan ini menjawab tiga cara orang mencari: mengetik nama,
  // memilih kategori, atau mencari yang sedang habis untuk ditandai ulang.
  const [cari, setCari] = useState("");
  const [kategoriSaring, setKategoriSaring] = useState<number | "semua">("semua");
  const [statusSaring, setStatusSaring] = useState<Saringan>("semua");
  const [hanyaRekomendasi, setHanyaRekomendasi] = useState(false);

  const hasilSaringDasar = useMemo(
    () =>
      saringMenu(menu, namaKategori, {
        cari,
        kategori: kategoriSaring,
        status: statusSaring,
      }),
    [menu, cari, kategoriSaring, statusSaring, namaKategori]
  );

  /*
    Saringan rekomendasi diterapkan SETELAH saringMenu, bukan ditambahkan ke
    dalamnya: `saringMenu` juga dipakai uji dan logikanya harus tetap soal
    "cari + kategori + status". Menumpuk dua urusan di satu fungsi membuat
    keduanya lebih sulit diuji, bukan lebih mudah.
  */
  const hasilSaring = useMemo(
    () => (hanyaRekomendasi ? hasilSaringDasar.filter((m) => m.rekomendasi === true) : hasilSaringDasar),
    [hasilSaringDasar, hanyaRekomendasi]
  );

  const adaSaringan =
    cari.trim() !== "" || kategoriSaring !== "semua" || statusSaring !== "semua" || hanyaRekomendasi;

  /**
   * Jumlah menu per kategori SETELAH kata kunci dan status diterapkan.
   *
   * Angka ini sengaja bukan jumlah mentah: kalau admin mengetik "ayam",
   * chip "Kopi 24" akan menipu — diklik, hasilnya nol. Dengan hitungan
   * gabungan, setiap chip menjawab "kalau saya pilih ini, akan ada berapa".
   */

  /*
    ── 10 BARIS PER HALAMAN ──────────────────────────────────────────

    Angka 10 dipilih dari yang bisa dilihat sekaligus di layar 360px
    (kartu menu tingginya ~150px; lebih dari itu sudah harus menggulir
    untuk sekadar tahu ada berapa baris di halaman ini).

    Saringan yang berubah mengembalikan ke halaman 1: kalau tidak,
    menyaring dari halaman 7 bisa mendarat di halaman yang sudah tidak
    ada, dan tabelnya tampak kosong padahal hasilnya ada.
  */
  const PER_HALAMAN = 10;
  const jumlahHalamanMenu = Math.max(1, Math.ceil(hasilSaring.length / PER_HALAMAN));
  const halamanAman = Math.min(halamanMenu, jumlahHalamanMenu);
  const mulaiMenu = (halamanAman - 1) * PER_HALAMAN;
  const terlihatMenu = hasilSaring.slice(mulaiMenu, mulaiMenu + PER_HALAMAN);

  function bersihkanSaringan() {
    setCari("");
    setKategoriSaring("semua");
    setStatusSaring("semua");
    setHalamanMenu(1);
    setHanyaRekomendasi(false);
  }


  async function simpanAturanBiaya() {
    setSibukBiaya(true);
    setPesanBiaya("");
    try {
      const res = await fetch("/api/order/biaya", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(aturanDraf),
      });
      const j = await res.json();
      if (!res.ok) {
        setPesanBiaya(j.pesan ?? "Biaya gagal disimpan.");
        return;
      }
      setAturan(j.aturan);
      setAturanDraf(j.aturan);
      setPesanBiaya("Biaya tersimpan dan langsung berlaku untuk pesanan baru.");
      void muatBiaya();
    } catch {
      setPesanBiaya("Koneksi terputus. Biaya belum tersimpan.");
    } finally {
      setSibukBiaya(false);
    }
  }

  /*
    Jam buka dibaca saat tab dibuka, bukan saat halaman dimuat: pemilik
    yang membuka tab ini ingin nilai TERKINI (mungkin baru diubah orang
    lain lewat dashboard), bukan nilai dari waktu halaman dibuka.
  */
  async function muatJam() {
    try {
      const res = await fetch("/api/order/jam-buka", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) {
        setPesanJam(j.pesan ?? "Gagal memuat jam buka.");
        return;
      }
      setJam(j);
      const [hariKerja, akhirPekan] = String(j.mentah ?? "").split(",");
      setJamHariKerja(hariKerja ?? "");
      setJamAkhirPekan(akhirPekan ?? "");
      if (j.catatan) setPesanJam(j.catatan);
    } catch {
      setPesanJam("Koneksi terputus. Jam yang berlaku tidak bisa dipastikan.");
    }
  }

  async function simpanJam(nilai: string) {
    setSibukJam(true);
    setPesanJam("");
    try {
      const res = await fetch("/api/order/jam-buka", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nilai }),
      });
      const j = await res.json();
      if (!res.ok) {
        setPesanJam(j.pesan ?? "Jam gagal disimpan.");
        return;
      }
      setJam(j);
      const [hariKerja, akhirPekan] = String(j.mentah ?? nilai).split(",");
      setJamHariKerja(hariKerja ?? "");
      setJamAkhirPekan(akhirPekan ?? "");
      setPesanJam("Jam buka tersimpan. Berlaku untuk pesanan berikutnya.");
    } catch {
      setPesanJam("Koneksi terputus. Jam belum tersimpan.");
    } finally {
      setSibukJam(false);
    }
  }

  async function ubahMenu(m: Menu, patch: Partial<Menu>) {
    setSibuk(true);
    setGalat("");
    try {
      const res = await fetch("/api/order/menu", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: m.id, ...patch }),
      });
      const j = await res.json();
      if (!res.ok) {
        setGalat(j.pesan ?? "Gagal menyimpan perubahan.");
        return false;
      }
      setMenu((daftar) => daftar.map((x) => (x.id === m.id ? { ...x, ...patch } : x)));
      setTersimpan(`${m.nama} diperbarui`);
      setTimeout(() => setTersimpan(""), 2500);
      return true;
    } catch {
      setGalat("Koneksi terputus. Perubahan belum tersimpan.");
      return false;
    } finally {
      setSibuk(false);
    }
  }

  async function hapusMenu(m: Menu) {
    if (!bisaUbah || sibuk) return;
    const setuju = window.confirm(
      `Hapus menu “${m.nama}” secara permanen?\n\nResepnya ikut terhapus. Riwayat pesanan tetap menyimpan nama dan harga saat dipesan, tetapi tautan ke menu ini dilepas. Menu yang masih menunggu pembayaran tidak bisa dihapus.\n\nTindakan ini tidak dapat dibatalkan.`,
    );
    if (!setuju) return;

    setSibuk(true);
    setGalat("");
    try {
      const res = await fetch(`/api/order/menu?id=${m.id}`, { method: "DELETE" });
      const j = await res.json();
      if (!res.ok) {
        setGalat(j.pesan ?? "Menu gagal dihapus.");
        return;
      }
      setMenu((daftar) => daftar.filter((item) => item.id !== m.id));
      setHppMenu((sebelumnya) => {
        const berikutnya = new Map(sebelumnya);
        berikutnya.delete(m.id);
        return berikutnya;
      });
      setTersimpan(`Menu “${m.nama}” dan resepnya dihapus`);
      setTimeout(() => setTersimpan(""), 3500);
    } catch {
      setGalat("Koneksi terputus. Menu belum dipastikan terhapus.");
    } finally {
      setSibuk(false);
    }
  }

  async function simpanBaru(data: {
    resep_id?: number;
    nama: string;
    deskripsi: string;
    harga: number;
    kategori_id: number | null;
    biaya_kemasan: number;
    pilihan: PilihanMenu[];
    rekomendasi: boolean;
    foto_url: string | null;
  }) {
    setSibuk(true);
    setGalat("");
    try {
      const pakaiResepMaster = Boolean(data.resep_id && data.resep_id > 0);
      const res = await fetch("/api/order/menu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          pakaiResepMaster
            ? data
            : { ...data, tersedia: false, draf: true, urutan: 99 },
        ),
      });
      const j = await res.json();
      if (!res.ok) {
        setGalat(j.pesan ?? "Gagal menambah menu.");
        return false;
      }
      const dibuat = Array.isArray(j.data) ? j.data[0] : j.data;
      if (dibuat) setMenu((d) => [...d, dibuat as Menu]);
      setBaru(false);
      setResepAwalUntukMenu(null);
      if (pakaiResepMaster) {
        void muatHppMenu();
        void muatResepMaster();
        bersihkanSaringan();
        setTersimpan("Menu ditambahkan dari resep dan langsung tampil");
      } else if (typeof dibuat?.id === "number") {
        setMenuResepAwalId(dibuat.id);
        setTab("stok");
        window.scrollTo({ top: 0 });
        bersihkanSaringan();
        setTersimpan("Menu disimpan sebagai draf");
      }
      setTimeout(() => setTersimpan(""), 2500);
      return true;
    } catch {
      setGalat("Koneksi terputus. Menu belum tersimpan.");
      return false;
    } finally {
      setSibuk(false);
    }
  }

  async function terbitkanMenu(id: number) {
    if (!bisaUbah || sibuk) return false;
    setSibuk(true);
    setGalat("");
    try {
      const res = await fetch("/api/order/menu", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, tersedia: true, draf: false }),
      });
      const j = await res.json();
      if (!res.ok) {
        setGalat(j.pesan ?? "Menu gagal diterbitkan.");
        return false;
      }
      setMenu((daftar) => daftar.map((m) => m.id === id ? { ...m, tersedia: true, draf: false } : m));
      setMenuResepAwalId(null);
      setTab("menu");
      window.scrollTo({ top: 0 });
      setTersimpan("Menu diterbitkan dan siap dijual");
      setTimeout(() => setTersimpan(""), 2500);
      return true;
    } catch {
      setGalat("Koneksi terputus. Menu belum diterbitkan.");
      return false;
    } finally {
      setSibuk(false);
    }
  }

  return (
    <div className="flex min-h-dvh w-full max-w-full overflow-x-clip bg-cream-50">
      <Sidebar
        judul="Admin"
        aktif={tab}
        terbuka={sidebarTerbuka}
        onToggle={toggleSidebar}
        onPilih={(k) => {
          const tujuan = k as typeof tab;
          setTab(tujuan);
          window.scrollTo({ top: 0 });
          if (tujuan === "jam") muatJam();
        }}
        item={[
          { kunci: "penjualan", label: "Penjualan", href: "#penjualan", Ikon: IkonBill },
          { kunci: "menu", label: "Menu", href: "#menu", Ikon: IkonMenu },
          { kunci: "biaya", label: "Biaya", href: "#biaya", Ikon: IkonPajak },
          { kunci: "meja", label: "Meja", href: "#meja", Ikon: IkonMeja },
          { kunci: "stok", label: "Stok", href: "#stok", Ikon: IkonStok },
          { kunci: "jam", label: "Jam buka", href: "#jam", Ikon: IkonJam },
        ]}
      />
      <div className="flex min-w-0 flex-1 flex-col">
      <BilahStaf
        tanpaLogo
        judul="Admin menu"
        keterangan={
          (bisaUbah
            ? `${menu.length} menu · ${menu.filter((m) => m.tersedia).length} tersedia`
            : "Hanya-baca: kunci server database belum dipasang")
        }
        ringkasan={{ layar: "Admin", keteranganPonsel: `${menu.length}` }}
        kanan={
          /*
            Kepala admin SEKARANG TIDAK LAGI memuat enam tab.

            Dulu keenam tab berdesakan di sini: di ponsel 360px sisa ruangnya
            hanya 10px, dan label "Pajak & layanan" harus dipendekkan jadi
            "Pajak" supaya muat. Itu kompromi yang mahal untuk navigasi
            utama sebuah dashboard.

            Tab pindah ke PANEL KIRI (di bawah), sehingga kepala kembali
            tipis dan label tab boleh utuh di semua lebar.
          */
          <div className="flex gap-1.5">
            <TombolKepala
              tema="gelap"
              onClick={() => {
                if (tab === "penjualan") muatPenjualan();
                else setTab("penjualan");
              }}
              ikon={<IkonMuatUlang className="size-4" />}
              label="Muat ulang"
            />
          </div>
        }
      />

      {!bisaUbah && (
        <div className="border-b border-sela-200 bg-sela-50 px-4 py-2 sm:px-6">
          <p className="text-[0.6875rem] leading-snug text-sela-800">
            <strong>Hanya-baca.</strong> Perubahan admin memerlukan kunci server database
            (SUPABASE_SERVICE_KEY) yang dipasang di Cloudflare. Tanpa itu, halaman ini hanya
            menampilkan data.
          </p>
        </div>
      )}

      {/*
        Satu tempat untuk galat, dan hanya bila penyebabnya bukan sekadar
        kunci server yang belum dipasang — keadaan itu sudah dijelaskan oleh
        pita di atas. Dua pita kuning bertumpuk dengan pesan yang sama
        membuat admin mengira ada dua masalah berbeda.
      */}
      {galat && bisaUbah && (
        <div className="border-b border-sela-200 bg-sela-50 px-4 py-2 sm:px-6">
          <p className="text-[0.8125rem] font-semibold text-sela-800">{galat}</p>
        </div>
      )}

      {/*
        ── ISI TAB, LEBAR PENUH ───────────────────────────────────────────

        Navigasi berada di sidebar seperti portal kasir dan dapur. Area
        isi tetap dibatasi 64rem agar tabel mudah dipindai, dengan lebar
        penuh yang tersisa setelah sidebar.
      */}
      <div className="mx-auto min-w-0 w-full max-w-[64rem] p-3 sm:p-4 lg:p-6">
      {tab === "penjualan" && (
        <div className="grid gap-4">
          <section aria-labelledby="rangkuman-admin">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2
                  id="rangkuman-admin"
                  className="text-[1rem] font-extrabold tracking-[-0.015em] text-tinta-900"
                >
                  Penjualan hari ini
                </h2>
                <p className="mt-0.5 text-[0.75rem] text-tinta-500">
                  Ringkasan omzet dan transaksi yang sudah dibayar.
                </p>
              </div>
              <button
                type="button"
                onClick={muatPenjualan}
                disabled={muatPenjualanSibuk}
                className="tombol-tenang h-11 rounded-[0.625rem] px-3.5 text-[0.8125rem] sm:h-9 sm:text-[0.75rem]"
              >
                {muatPenjualanSibuk ? "Memuat…" : "Muat ulang"}
              </button>
            </div>
            <KartuRingkasan
              memuat={muatPenjualanSibuk}
              ringkasan={ringkasan}
              galat={pesanRingkasan}
              varian="penuh"
            />
          </section>

          <section aria-labelledby="riwayat-admin">
            <h2
              id="riwayat-admin"
              className="mb-2 text-[1rem] font-extrabold tracking-[-0.015em] text-tinta-900"
            >
              Riwayat pesanan
            </h2>
            {/*
              `awal={20}`: admin memeriksa lebih jauh ke belakang daripada
              kasir, dan layarnya lebih besar. Riwayat di sini TERBUKA
              langsung — berbeda dari kasir, karena membuka tab ini berarti
              memang ingin melihat daftarnya.
            */}
            <DaftarRiwayat riwayat={riwayat} galat={pesanRiwayat} awal={20} />
          </section>
        </div>
      )}

      {tab === "menu" && (baru || sunting) && (
        <FormHalamanMenu
          menu={sunting ?? undefined}
          kategori={awal.kategori}
          resepList={resepMaster}
          resepAwalId={resepAwalUntukMenu}
          onBuatResepDulu={() => {
            setBaru(false);
            setSunting(null);
            setResepAwalUntukMenu(null);
            setTabStokAwal("resep");
            setTab("stok");
            window.scrollTo({ top: 0 });
          }}
          onTutup={() => {
            setBaru(false);
            setSunting(null);
            setResepAwalUntukMenu(null);
          }}
          onSimpan={async (patch) => {
            if (sunting) {
              const ok = await ubahMenu(sunting, patch);
              if (ok) setSunting(null);
            } else {
              await simpanBaru({
                resep_id: patch.resep_id ?? undefined,
                nama: patch.nama ?? "",
                deskripsi: patch.deskripsi ?? "",
                harga: patch.harga ?? 0,
                kategori_id: patch.kategori_id ?? null,
                biaya_kemasan: patch.biaya_kemasan ?? 0,
                pilihan: patch.pilihan ?? [],
                rekomendasi: patch.rekomendasi === true,
                foto_url: patch.foto_url ?? null,
              });
            }
          }}
          sibuk={sibuk}
        />
      )}

      {tab === "menu" && !baru && !sunting && (
        <div className="p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[1.0625rem] font-extrabold tracking-tight text-tinta-900">
                Daftar menu
              </h2>
              <p className="mt-0.5 text-[0.75rem] text-tinta-500">
                Perubahan harga hanya berlaku untuk pesanan baru.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setResepAwalUntukMenu(null);
                void muatResepMaster();
                setBaru(true);
                window.scrollTo({ top: 0 });
              }}
              disabled={!bisaUbah}
              className="tombol-utama h-11 shrink-0 rounded-[0.625rem] px-4 text-[0.8125rem]"
            >
              <IkonTambah className="size-4" />
              Menu baru
            </button>
          </div>

          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
            <aside aria-label="Kategori menu" className="sticky top-20 max-h-[calc(100dvh-6rem)] self-start overflow-y-auto overscroll-contain border-r border-bersih-200 pr-1.5 [scrollbar-width:thin] sm:pr-2">
              <div className="space-y-1">
                <button type="button" onClick={() => { setKategoriSaring("semua"); setHalamanMenu(1); }} aria-pressed={kategoriSaring === "semua"} className={`min-h-11 w-full rounded-lg px-2 py-2 text-left text-xs font-bold ${kategoriSaring === "semua" ? "bg-forest-900 text-cream-50" : "text-tinta-700 hover:bg-bersih-100"}`}>Semua</button>
                {awal.kategori.map((k) => (
                  <button key={k.id} type="button" onClick={() => { setKategoriSaring(kategoriSaring === k.id ? "semua" : k.id); setHalamanMenu(1); }} aria-pressed={kategoriSaring === k.id} className={`min-h-11 w-full rounded-lg px-2 py-2 text-left text-xs font-bold leading-tight sm:px-3 ${kategoriSaring === k.id ? "bg-forest-900 text-cream-50" : "text-tinta-700 hover:bg-bersih-100"}`}>{k.nama}</button>
                ))}
              </div>
            </aside>
            <div className="min-w-0">
          {/*
            ── Saringan ──────────────────────────────────────────────────
            Selalu terbuka, tidak dilipat: admin membuka halaman ini untuk
            mencari satu menu tertentu, bukan untuk membaca seluruh daftar.
            Kolom yang harus dibuka dulu akan membuat pencarian jadi dua
            ketukan, padahal itu pekerjaan yang paling sering dilakukan.

            Urutannya mengikuti kebiasaan: ketik dulu (paling cepat), lalu
            kategori, lalu status. Status diletakkan paling kanan karena
            hanya dipakai saat jam sibuk atau saat menandai menu kembali ada.
          */}
          <div className="mb-3 rounded-[0.875rem] bg-bersih-0 p-2.5 shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)]">
            <div className="relative">
              <IkonCari className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-tinta-500" />
              <input
                value={cari}
                onChange={(e) => {
                  setCari(e.target.value);
                  setHalamanMenu(1);
                }}
                type="search"
                inputMode="search"
                enterKeyHint="search"
                placeholder="Cari menu atau kategori…"
                aria-label="Cari menu atau kategori"
                className="h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 pl-10 pr-11 text-[0.9375rem] text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-tinta-700 [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
              />
              {cari && (
                <button
                  type="button"
                  onClick={() => setCari("")}
                  aria-label="Hapus kata pencarian"
                  className="absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-tinta-500 transition active:bg-bersih-100"
                >
                  <IkonCariHapus className="size-4" />
                </button>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["semua", "Semua status"],
                  ["ada", "Tersedia"],
                  ["habis", "Habis"],
                ] as const
              ).map(([nilai, label]) => (
                <ChipSaring
                  key={nilai}
                  aktif={statusSaring === nilai}
                  onClick={() => {
                    setStatusSaring(nilai);
                    setHalamanMenu(1);
                  }}
                  kecil
                >
                  {label}
                </ChipSaring>
              ))}

              {/* Saringan rekomendasi dipisah garis tipis: ia bukan status
                  ketersediaan, dan mencampurnya ke baris yang sama membuat
                  admin mengira "Rekomendasi" sama jenisnya dengan "Habis". */}
              <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-bersih-200" />
              <button
                type="button"
                onClick={() => {
                  setHanyaRekomendasi((b) => !b);
                  setHalamanMenu(1);
                }}
                aria-pressed={hanyaRekomendasi}
                className={[
                  "flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[0.8125rem] font-bold transition sm:h-8 sm:px-2.5 sm:text-[0.6875rem]",
                  hanyaRekomendasi
                    ? "bg-forest-900 text-cream-50"
                    : "bg-bersih-100 text-tinta-700 hover:bg-bersih-200 active:bg-bersih-200",
                ].join(" ")}
              >
                <IkonBintang className="size-3.5" />
                Rekomendasi
                <span className="tabular-nums opacity-60">
                  {menu.filter((m) => m.rekomendasi === true).length}
                </span>
              </button>

              {/* Ringkasan hasil + tombol bersihkan. Diletakkan di baris yang
                  sama dengan status supaya mata tidak perlu berpindah jauh
                  untuk tahu "berapa yang tersisa". */}
              {/* aria-live: saat admin mengetik, angka ini berubah terus.
                  Tanpa pengumuman, pengguna pembaca layar tidak tahu
                  pencariannya menyisakan berapa baris. */}
              <span
                aria-live="polite"
                className="ml-auto text-[0.6875rem] tabular-nums text-tinta-500"
              >
                {hasilSaring.length} dari {menu.length} menu
              </span>
              {adaSaringan && (
                <button
                  type="button"
                  onClick={bersihkanSaringan}
                  className="rounded-full px-2 py-1 text-[0.6875rem] font-bold text-tinta-700 underline decoration-bersih-300 underline-offset-2"
                >
                  Bersihkan
                </button>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-[0.875rem] shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)] bg-bersih-0">
            {hasilSaring.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-[0.9375rem] font-bold text-tinta-700">Tidak ada menu yang cocok</p>
                <p className="mx-auto mt-1 max-w-[22rem] text-[0.8125rem] leading-relaxed text-tinta-500">
                  Coba kata lain, atau kosongkan saringan. Pencarian memeriksa nama, deskripsi, dan nama kategori.
                </p>
                {adaSaringan && (
                  <button
                    type="button"
                    onClick={bersihkanSaringan}
                    className="mt-3 h-11 rounded-[0.5rem] border border-bersih-200 px-3 text-[0.8125rem] font-bold text-tinta-700 sm:h-9"
                  >
                    Tampilkan semua menu
                  </button>
                )}
              </div>
            ) : (
              <ul className="space-y-3 p-3">
                {terlihatMenu.map((m) => (
                  <li
                    key={m.id}
                    className={[
                      "group flex min-w-0 items-start gap-3 overflow-hidden rounded-[0.875rem] border bg-bersih-0 p-3 shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)]",
                      m.tersedia ? "border-bersih-200" : "border-sela-200",
                    ].join(" ")}
                  >
                    <div className="relative aspect-square size-24 shrink-0 overflow-hidden rounded-[0.625rem] bg-daun-100 sm:size-28">
                      <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
                        <IkonKategoriMenu kategoriId={m.kategori_id} className="size-12 text-forest-700/60" />
                      </span>
                      {m.foto_url && (
                        <img
                          src={m.foto_url}
                          alt=""
                          loading="lazy"
                          onError={(e) => { e.currentTarget.style.display = "none"; }}
                          className="absolute inset-0 size-full object-cover"
                        />
                      )}
                      {m.rekomendasi === true && m.tersedia && (
                        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-cream-50/95 px-2 py-1 text-[0.6875rem] font-bold text-sela-800 shadow-sm">
                          <IkonBintang className="size-3" /> Rekomendasi
                        </span>
                      )}
                      {(m.draf || !m.tersedia || hppMenu.get(m.id)?.jumlah_bahan === 0) && (
                        <span className="absolute inset-0 grid place-items-center bg-forest-950/55 px-3 text-center text-[0.75rem] font-extrabold uppercase tracking-[0.12em] text-cream-50">
                          {m.draf || hppMenu.get(m.id)?.jumlah_bahan === 0
                            ? hppMenu.get(m.id)?.jumlah_bahan === 0 ? "Draf · perlu resep" : "Draf · siap diterbitkan"
                            : "Habis"}
                        </span>
                      )}
                    </div>

                    <div className="flex min-h-24 min-w-0 flex-1 flex-col gap-1.5 sm:min-h-28">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className={[
                          "line-clamp-2 min-w-0 text-[0.9375rem] font-extrabold leading-snug",
                          m.tersedia ? "text-tinta-900" : "text-tinta-500",
                        ].join(" ")}>
                          {m.nama}
                        </h3>
                        <button
                          type="button"
                          onClick={() => void ubahMenu(m, { rekomendasi: !m.rekomendasi })}
                          disabled={!bisaUbah || sibuk}
                          aria-pressed={m.rekomendasi === true}
                          aria-label={m.rekomendasi ? `Cabut rekomendasi ${m.nama}` : `Jadikan ${m.nama} rekomendasi`}
                          title={m.rekomendasi ? "Rekomendasi" : "Jadikan rekomendasi"}
                          className={[
                            "grid size-10 shrink-0 place-items-center rounded-[0.5rem] border transition disabled:opacity-40",
                            m.rekomendasi ? "border-aksi-700/40 bg-sela-50 text-sela-800" : "border-bersih-200 text-tinta-500",
                          ].join(" ")}
                        >
                          <IkonBintang className="size-4" />
                        </button>
                      </div>
                      <p className="text-[0.6875rem] font-semibold text-tinta-500">
                        {m.kategori_id ? namaKategori.get(m.kategori_id) ?? "Kategori lain" : "Tanpa kategori"}
                      </p>
                      {m.deskripsi && <p className="line-clamp-2 text-[0.75rem] leading-relaxed text-tinta-500">{m.deskripsi}</p>}
                      {Array.isArray(m.pilihan) && m.pilihan.length > 0 && (
                        <p className="flex flex-wrap gap-1">
                          <span className="rounded-full bg-bersih-100 px-1.5 py-0.5 text-[0.6875rem] font-bold text-tinta-700">
                            {m.pilihan.length} pilihan
                          </span>
                          {m.pilihan.some((pilihan) => pilihan.tambah > 0) && (
                            <span className="rounded-full bg-sela-50 px-1.5 py-0.5 text-[0.6875rem] font-bold text-sela-800">
                              ada tambahan harga
                            </span>
                          )}
                        </p>
                      )}
                      <p className="mt-1 text-[1rem] font-extrabold tabular-nums text-forest-900">{rupiah(m.harga)}</p>
                      <div className="flex items-baseline justify-between border-t border-bersih-100 pt-1 text-[0.6875rem]">
                        <span
                          title={`HPP bahan ditambah ${TAMBAHAN_HPP_PERSEN}%`}
                          className="font-semibold text-tinta-500"
                        >
                          HPP +{TAMBAHAN_HPP_PERSEN}%
                        </span>
                        <span className="font-extrabold tabular-nums text-tinta-800">
                          {(() => {
                            const dataHpp = hppMenu.get(m.id);
                            return dataHpp && dataHpp.lengkap && dataHpp.jumlah_bahan > 0
                              ? rupiah(hppDenganTambahan(dataHpp.hpp))
                              : "—";
                          })()}
                        </span>
                      </div>
                      <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
                        {(m.draf || hppMenu.get(m.id)?.jumlah_bahan === 0) ? (
                          m.draf && (hppMenu.get(m.id)?.jumlah_bahan ?? 0) > 0 ? (
                            <button
                              type="button"
                              onClick={() => void terbitkanMenu(m.id)}
                              disabled={!bisaUbah || sibuk}
                              className="inline-flex h-11 items-center justify-center gap-1 rounded-[0.5rem] bg-forest-900 px-2 text-[0.75rem] font-bold text-cream-50 disabled:opacity-50"
                            >
                              Terbitkan
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setMenuResepAwalId(m.id);
                                setTab("stok");
                                window.scrollTo({ top: 0 });
                              }}
                              disabled={!bisaUbah || sibuk}
                              className="inline-flex h-11 items-center justify-center gap-1 rounded-[0.5rem] border border-sela-200 bg-sela-50 px-2 text-[0.75rem] font-bold text-sela-800 disabled:opacity-50"
                            >
                              Lanjutkan resep
                            </button>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => void ubahMenu(m, { tersedia: !m.tersedia })}
                            disabled={!bisaUbah || sibuk}
                            aria-pressed={m.tersedia}
                            className={[
                              "inline-flex h-11 items-center justify-center gap-1 rounded-[0.5rem] px-2 text-[0.75rem] font-bold transition disabled:opacity-50",
                              m.tersedia ? "bg-daun-100 text-forest-700" : "bg-sela-50 text-sela-800",
                            ].join(" ")}
                          >
                            {m.tersedia ? <><IkonCentang className="size-3" /> Tersedia</> : <><IkonSilang className="size-3" /> Habis</>}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSunting(m)}
                          disabled={!bisaUbah || sibuk}
                          className="h-11 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.75rem] font-bold text-tinta-700 disabled:opacity-40"
                        >
                          Ubah produk
                        </button>
                        <button
                          type="button"
                          onClick={() => void hapusMenu(m)}
                          disabled={!bisaUbah || sibuk}
                          className="col-span-2 h-11 rounded-[0.5rem] border border-sela-200 bg-sela-50 px-2 text-[0.75rem] font-bold text-sela-800 hover:bg-sela-100 disabled:opacity-40"
                        >
                          Hapus menu
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/*
              ── KETERANGAN JANGKAUAN + TOMBOL HALAMAN ────────────────

              Keterangan ditaruh SEBELUM tombol: mata membaca "11–20 dari
              126" lalu mencari tombol yang arahnya cocok. Tanpa keterangan
              itu, nomor halaman tidak berarti apa-apa begitu hasil
              pencarian menyusut jadi satu halaman.

              Tombol 44px di ponsel: ini kontrol yang ditekan berulang saat
              menyisir 126 menu, dan 36px terlalu kecil untuk ibu jari.
            */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-bersih-200 bg-bersih-50 px-3 py-2">
              <p className="text-[0.75rem] tabular-nums text-tinta-500">
                Menampilkan{" "}
                <span className="font-bold text-tinta-900">
                  {hasilSaring.length === 0 ? 0 : mulaiMenu + 1}–
                  {Math.min(mulaiMenu + PER_HALAMAN, hasilSaring.length)}
                </span>{" "}
                dari <span className="font-bold text-tinta-900">{hasilSaring.length}</span> menu
              </p>

              {jumlahHalamanMenu > 1 && (
                <nav aria-label="Halaman menu" className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setHalamanMenu(halamanAman - 1)}
                    disabled={halamanAman === 1}
                    aria-label="Halaman sebelumnya"
                    className="tombol-tenang size-11 p-0 text-[0.9375rem] disabled:opacity-35 sm:size-9 sm:text-[0.8125rem]"
                  >
                    ‹
                  </button>

                  {/*
                    Maksimal lima nomor. Lebih dari itu tombolnya lebih
                    sulit ditekan di ponsel daripada bergeser beberapa
                    kali — dan jendelanya ikut halaman aktif, jadi nomor
                    yang sedang dibuka tidak pernah hilang dari layar.
                  */}
                  {jendelaHalaman(jumlahHalamanMenu, halamanAman).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setHalamanMenu(n)}
                      aria-current={n === halamanAman ? "page" : undefined}
                      className={[
                        "size-11 rounded-[0.5rem] text-[0.8125rem] font-bold tabular-nums transition sm:size-9",
                        n === halamanAman
                          ? "bg-forest-900 text-cream-50"
                          : "bg-bersih-0 text-tinta-700 ring-1 ring-bersih-200 hover:bg-bersih-100",
                      ].join(" ")}
                    >
                      {n}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setHalamanMenu(halamanAman + 1)}
                    disabled={halamanAman === jumlahHalamanMenu}
                    aria-label="Halaman berikutnya"
                    className="tombol-tenang size-11 p-0 text-[0.9375rem] disabled:opacity-35 sm:size-9 sm:text-[0.8125rem]"
                  >
                    ›
                  </button>
                </nav>
              )}
            </div>
          </div>
            </div>
          </div>
        </div>
      )}

      {tab === "biaya" && (
        <div className="max-w-3xl space-y-5 p-4 sm:p-6">
          {/* Section 1: Biaya yang sedang berjalan */}
          <section
            aria-labelledby="biaya-berjalan-judul"
            className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04)] sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="biaya-berjalan-judul" className="text-[1rem] font-extrabold text-tinta-900">
                  Biaya yang sedang berjalan
                </h2>
                <p className="mt-0.5 text-[0.75rem] text-tinta-500">
                  Aturan aktif yang otomatis diterapkan pada setiap pesanan pelanggan saat ini.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-daun-100 px-2.5 py-1 text-[0.6875rem] font-extrabold uppercase tracking-wider text-forest-700">
                <span className="size-1.5 rounded-full bg-forest-700" aria-hidden="true" />
                Aktif
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-[0.625rem] bg-bersih-50 p-3">
                <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">Pajak</p>
                <p className="mt-1 text-[1.125rem] font-extrabold tabular-nums text-tinta-900">
                  {aturan.pajakPersen}%
                </p>
              </div>
              <div className="rounded-[0.625rem] bg-bersih-50 p-3">
                <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">Layanan</p>
                <p className="mt-1 text-[1.125rem] font-extrabold tabular-nums text-tinta-900">
                  {aturan.layananPersen > 0 ? `${aturan.layananPersen}%` : rupiah(aturan.layananRp)}
                </p>
              </div>
              <div className="rounded-[0.625rem] bg-bersih-50 p-3">
                <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">Pembulatan</p>
                <p className="mt-1 text-[1.125rem] font-extrabold tabular-nums text-tinta-900">
                  {rupiah(aturan.pembulatan)}
                </p>
              </div>
              <div className="rounded-[0.625rem] bg-bersih-50 p-3">
                <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">Mode layanan</p>
                <p className="mt-1 text-[0.875rem] font-extrabold text-tinta-900">
                  {aturan.layananPersen > 0 ? "Persentase" : "Nominal tetap"}
                </p>
              </div>
            </div>

            <div className="mt-3 rounded-[0.625rem] border border-bersih-200 bg-bersih-50/70 p-3">
              <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
                Simulasi tagihan aktif (subtotal Rp100.000)
              </p>
              <ContohBiaya aturan={aturan} />
            </div>
          </section>

          {/* Section 2: Ubah aturan biaya */}
          <section aria-labelledby="ubah-biaya-judul">
            <div className="mb-2.5">
              <h2 id="ubah-biaya-judul" className="text-[1rem] font-extrabold text-tinta-900">
                Ubah aturan biaya
              </h2>
              <p className="mt-0.5 text-[0.75rem] text-tinta-500">
                Jika biaya layanan (%) lebih dari 0, biaya tetap diabaikan. Perubahan hanya berlaku untuk pesanan baru.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void simpanAturanBiaya();
              }}
              className="space-y-4 rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04)] sm:p-5"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-[0.8125rem] font-bold text-tinta-700">
                  Pajak (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    required
                    value={aturanDraf.pajakPersen}
                    onChange={(e) => setAturanDraf((a) => ({ ...a, pajakPersen: Number(e.target.value) }))}
                    disabled={!bisaUbah || sibukBiaya}
                    className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 font-semibold tabular-nums text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0 disabled:opacity-50"
                  />
                </label>
                <label className="block text-[0.8125rem] font-bold text-tinta-700">
                  Biaya layanan (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    required
                    value={aturanDraf.layananPersen}
                    onChange={(e) => setAturanDraf((a) => ({ ...a, layananPersen: Number(e.target.value) }))}
                    disabled={!bisaUbah || sibukBiaya}
                    className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 font-semibold tabular-nums text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0 disabled:opacity-50"
                  />
                </label>
                <label className="block text-[0.8125rem] font-bold text-tinta-700">
                  Biaya layanan tetap (Rp)
                  <input
                    type="number"
                    min="0"
                    step="100"
                    required
                    value={aturanDraf.layananRp}
                    onChange={(e) => setAturanDraf((a) => ({ ...a, layananRp: Number(e.target.value) }))}
                    disabled={!bisaUbah || sibukBiaya}
                    className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 font-semibold tabular-nums text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0 disabled:opacity-50"
                  />
                </label>
                <label className="block text-[0.8125rem] font-bold text-tinta-700">
                  Pembulatan ke (Rp)
                  <input
                    type="number"
                    min="1"
                    max="1000000"
                    step="1"
                    required
                    value={aturanDraf.pembulatan}
                    onChange={(e) => setAturanDraf((a) => ({ ...a, pembulatan: Number(e.target.value) }))}
                    disabled={!bisaUbah || sibukBiaya}
                    className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 font-semibold tabular-nums text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0 disabled:opacity-50"
                  />
                </label>
              </div>

              {(aturanDraf.pajakPersen !== aturan.pajakPersen ||
                aturanDraf.layananPersen !== aturan.layananPersen ||
                aturanDraf.layananRp !== aturan.layananRp ||
                aturanDraf.pembulatan !== aturan.pembulatan) && (
                <div className="rounded-[0.625rem] border border-sela-200 bg-sela-50/70 p-3">
                  <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-sela-800">
                    Pratinjau perubahan (subtotal Rp100.000)
                  </p>
                  <ContohBiaya aturan={aturanDraf} />
                </div>
              )}

              <button
                type="submit"
                disabled={!bisaUbah || sibukBiaya}
                className="tombol-utama h-11 w-full justify-center rounded-[0.625rem] px-4 text-[0.875rem] disabled:opacity-50"
              >
                {sibukBiaya ? "Menyimpan…" : "Simpan biaya"}
              </button>
              {pesanBiaya && (
                <p role="status" className="text-[0.75rem] font-semibold text-forest-800">
                  {pesanBiaya}
                </p>
              )}
            </form>
          </section>

          {/* Section 3: Riwayat biaya yang sudah pernah dipakai */}
          <section
            aria-labelledby="riwayat-biaya-judul"
            className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04)] sm:p-5"
          >
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <div>
                <h2 id="riwayat-biaya-judul" className="text-[1rem] font-extrabold text-tinta-900">
                  Riwayat biaya
                </h2>
                <p className="mt-0.5 text-[0.75rem] text-tinta-500">
                  Catatan aturan pajak dan layanan yang pernah diterapkan sebelumnya.
                </p>
              </div>
              {riwayatBiaya && (
                <span className="shrink-0 text-[0.75rem] font-semibold tabular-nums text-tinta-500">
                  {riwayatBiaya.length} perubahan
                </span>
              )}
            </div>

            {riwayatBiaya === null ? (
              <p className="py-4 text-center text-[0.8125rem] text-tinta-500">Memuat riwayat biaya…</p>
            ) : riwayatBiaya.length === 0 ? (
              <p className="rounded-[0.625rem] border border-dashed border-bersih-200 bg-bersih-50 px-4 py-6 text-center text-[0.8125rem] text-tinta-500">
                Belum ada riwayat perubahan biaya yang tercatat.
              </p>
            ) : (
              <ul className="divide-y divide-bersih-200">
                {riwayatBiaya.map((r) => {
                  const baruVal = r.sesudah;
                  const lamaVal = r.sebelum;
                  const waktu = formatWaktuBiaya(r.created_at);
                  return (
                    <li key={r.id} className="py-3 first:pt-1 last:pb-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[0.8125rem] font-bold text-tinta-900">
                          {baruVal ? ringkasAturanBiaya(baruVal) : "Pembaruan aturan biaya"}
                        </p>
                        <span className="text-[0.6875rem] tabular-nums text-tinta-500">
                          {waktu} · oleh {r.siapa}
                        </span>
                      </div>
                      {lamaVal && (
                        <p className="mt-1 text-[0.75rem] text-tinta-500">
                          Sebelumnya: {ringkasAturanBiaya(lamaVal)}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {tab === "meja" && <TabMeja meja={meja} />}

      {tab === "stok" && (
        <TabStok
          menuIdAwal={menuResepAwalId}
          tabAwal={tabStokAwal}
          onTerbitkan={terbitkanMenu}
          onBuatMenuDariResep={(resepId) => {
            void muatResepMaster();
            setResepAwalUntukMenu(resepId);
            setTab("menu");
            setBaru(true);
            window.scrollTo({ top: 0 });
          }}
          onResepBerubah={() => {
            void muatHppMenu();
            void muatResepMaster();
          }}
          kategoriMenu={awal.kategori}
        />
      )}

      {tab === "jam" && (
        <div className="max-w-2xl space-y-5 p-4 sm:p-6">
          <section className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04)] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[1rem] font-extrabold tracking-[-0.015em] text-tinta-900">
                  Jam buka operasional
                </h2>
                <p className="mt-0.5 text-[0.75rem] text-tinta-500">
                  Berlaku langsung untuk pesanan baru tanpa memutus pesanan yang sedang berjalan.
                </p>
              </div>
              {jam && (
                <span
                  className={[
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6875rem] font-extrabold uppercase tracking-wider",
                    jam.buka24Jam ? "bg-daun-100 text-forest-700" : "bg-sela-50 text-sela-800",
                  ].join(" ")}
                >
                  <span
                    className={`size-1.5 rounded-full ${jam.buka24Jam ? "bg-forest-700" : "bg-sela-700"}`}
                    aria-hidden="true"
                  />
                  {jam.buka24Jam ? "24 jam" : "Jam terbatas"}
                </span>
              )}
            </div>

            {!jam ? (
              <p className="mt-4 text-[0.875rem] text-tinta-500">Memuat jadwal…</p>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[0.625rem] bg-bersih-50 px-3.5 py-3">
                  <div>
                    <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
                      Jadwal aktif
                    </p>
                    <p className="mt-0.5 font-mono text-[0.9375rem] font-bold text-tinta-900">
                      {jam.mentah}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => simpanJam(jam.contoh24Jam)}
                      disabled={!bisaUbah || sibukJam || jam.buka24Jam}
                      className="tombol-utama h-10 rounded-[0.625rem] px-3.5 text-[0.8125rem] disabled:opacity-45"
                    >
                      Buka 24 jam
                    </button>
                    <button
                      type="button"
                      onClick={() => simpanJam("09.00-20.00,08.00-21.00")}
                      disabled={!bisaUbah || sibukJam}
                      className="h-10 rounded-[0.625rem] border border-bersih-200 bg-bersih-0 px-3.5 text-[0.8125rem] font-bold text-tinta-700 transition hover:bg-bersih-100 disabled:opacity-45"
                    >
                      Jam normal
                    </button>
                  </div>
                </div>

                {jam.catatan && (
                  <p className="mt-3 rounded-[0.625rem] border border-sela-200 bg-sela-50 p-3 text-[0.75rem] font-semibold leading-snug text-sela-800">
                    {jam.catatan}
                  </p>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void simpanJam(`${jamHariKerja},${jamAkhirPekan}`);
                  }}
                  className="mt-4 space-y-3 border-t border-bersih-200 pt-4"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-[0.8125rem] font-bold text-tinta-700">
                      Senin–Kamis
                      <input
                        type="text"
                        value={jamHariKerja}
                        onChange={(e) => setJamHariKerja(e.target.value)}
                        placeholder="09.00-20.00"
                        aria-label="Jam buka Senin sampai Kamis"
                        disabled={!bisaUbah || sibukJam}
                        className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 font-mono text-[0.875rem] text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0 disabled:opacity-50"
                      />
                    </label>
                    <label className="block text-[0.8125rem] font-bold text-tinta-700">
                      Jumat–Minggu
                      <input
                        type="text"
                        value={jamAkhirPekan}
                        onChange={(e) => setJamAkhirPekan(e.target.value)}
                        placeholder="08.00-21.00"
                        aria-label="Jam buka Jumat sampai Minggu"
                        disabled={!bisaUbah || sibukJam}
                        className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 font-mono text-[0.875rem] text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0 disabled:opacity-50"
                      />
                    </label>
                  </div>
                  <p className="text-[0.75rem] text-tinta-500">
                    Format waktu: <span className="font-mono">HH.MM-HH.MM</span> · Bawaan normal: Senin–Kamis 09.00–20.00, Jumat–Minggu 08.00–21.00.
                  </p>
                  <button
                    type="submit"
                    disabled={!bisaUbah || sibukJam}
                    className="tombol-utama h-11 w-full rounded-[0.625rem] px-4 text-[0.875rem] disabled:opacity-45"
                  >
                    {sibukJam ? "Menyimpan…" : "Simpan jam buka"}
                  </button>
                </form>

                {pesanJam && (
                  <p
                    role="status"
                    className="mt-3 text-[0.75rem] font-semibold leading-snug text-forest-800"
                  >
                    {pesanJam}
                  </p>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {tersimpan && (
        <div
          role="status"
          className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-50 -translate-x-1/2 rounded-full bg-forest-900 px-4 py-2 text-[0.8125rem] font-bold text-cream-50 shadow-[0_10px_30px_-12px_rgb(20_35_26/0.6)]"
        >
          {tersimpan}
        </div>
      )}
      </div>

      </div>
    </div>
  );
}

function ContohBiaya({ aturan }: { aturan: AturanBiaya }) {
  const subtotal = 100000;
  const layanan =
    aturan.layananPersen > 0
      ? Math.round((subtotal * aturan.layananPersen) / 100)
      : aturan.layananRp;
  const pajak = Math.round(((subtotal + layanan) * aturan.pajakPersen) / 100);
  const mentah = subtotal + layanan + pajak;
  const total = Math.round(mentah / (aturan.pembulatan || 1)) * (aturan.pembulatan || 1);

  return (
    <dl className="mt-2 space-y-1 text-[0.8125rem]">
      <div className="flex justify-between">
        <dt className="text-tinta-500">Subtotal</dt>
        <dd className="tabular-nums text-tinta-900">{rupiah(subtotal)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-tinta-500">Biaya layanan</dt>
        <dd className="tabular-nums text-tinta-900">{rupiah(layanan)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-tinta-500">Pajak</dt>
        <dd className="tabular-nums text-tinta-900">{rupiah(pajak)}</dd>
      </div>
      <div className="flex justify-between border-t border-bersih-200 pt-1">
        <dt className="font-bold text-tinta-900">Total</dt>
        <dd className="font-extrabold tabular-nums text-tinta-900">{rupiah(total)}</dd>
      </div>
    </dl>
  );
}

function ringkasAturanBiaya(a: AturanBiaya): string {
  const layanan = a.layananPersen > 0 ? `Layanan ${a.layananPersen}%` : `Layanan ${rupiah(a.layananRp)}`;
  return `Pajak ${a.pajakPersen}% · ${layanan} · Bulat ${rupiah(a.pembulatan)}`;
}

function formatWaktuBiaya(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const tgl = new Intl.DateTimeFormat("id-ID", {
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
  return `${tgl} · ${jam} WIB`;
}

function FormHalamanMenu({
  menu,
  kategori,
  resepList = [],
  resepAwalId = null,
  onBuatResepDulu,
  onTutup,
  onSimpan,
  sibuk,
}: {
  menu?: Menu;
  kategori: KategoriMenu[];
  resepList?: ResepMaster[];
  resepAwalId?: number | null;
  onBuatResepDulu?: () => void;
  onTutup: () => void;
  onSimpan: (patch: Partial<Menu>) => void;
  sibuk: boolean;
}) {
  const resepDefault = !menu
    ? (resepList.find((r) => r.id === resepAwalId) ?? resepList[0] ?? null)
    : null;
  const [resepId, setResepId] = useState<string>(resepDefault ? String(resepDefault.id) : "");
  const [nama, setNama] = useState(menu?.nama ?? resepDefault?.nama ?? "");
  const [deskripsi, setDeskripsi] = useState(menu?.deskripsi ?? "");
  const [fotoUrl, setFotoUrl] = useState(menu?.foto_url ?? "");
  const [harga, setHarga] = useState(
    menu
      ? String(menu.harga)
      : resepDefault
        ? String(resepDefault.harga_jual > 0 ? resepDefault.harga_jual : resepDefault.harga_rekomendasi)
        : "",
  );
  const [biayaKemasan, setBiayaKemasan] = useState(String(menu?.biaya_kemasan ?? 0));
  const [kategoriId, setKategoriId] = useState<string>(
    menu?.kategori_id ? String(menu.kategori_id) : String(kategori[0]?.id ?? "")
  );
  const [pilihan, setPilihan] = useState<{ nama: string; tambah: string }[]>(
    () => (menu?.pilihan ?? []).map((p) => ({ nama: p.nama, tambah: p.tambah ? String(p.tambah) : "" }))
  );
  const [rekomendasi, setRekomendasi] = useState(menu?.rekomendasi === true);

  // Bila daftar resep master selesai dimuat setelah dialog dibuka, pilih otomatis.
  useEffect(() => {
    if (menu || resepId || resepList.length === 0) return;
    const pilih = resepList.find((r) => r.id === resepAwalId) ?? resepList[0];
    if (!pilih) return;
    setResepId(String(pilih.id));
    if (!nama.trim()) setNama(pilih.nama);
    if (!harga) setHarga(String(pilih.harga_jual > 0 ? pilih.harga_jual : pilih.harga_rekomendasi));
  }, [menu, resepId, resepList, resepAwalId, nama, harga]);

  const resepTerpilih = !menu ? resepList.find((r) => String(r.id) === resepId) ?? null : null;

  const angka = Number(harga.replace(/\D/g, "")) || 0;
  const angkaKemasan = Number(biayaKemasan.replace(/\D/g, "")) || 0;
  const pilihanBersih = pilihan
    .map((p) => ({ nama: p.nama.trim(), tambah: Math.max(0, Math.round(Number(p.tambah.replace(/\D/g, "")) || 0)) }))
    .filter((p) => p.nama.length > 0);
  const namaPilihanGanda = pilihanBersih.some(
    (p, i) => pilihanBersih.findIndex((q) => q.nama.toLowerCase() === p.nama.toLowerCase()) !== i
  );
  const sah = nama.trim().length > 0 && angka > 0 && !namaPilihanGanda && (Boolean(menu) || Boolean(resepTerpilih));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onTutup();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onTutup]);

  const marginBaru = resepTerpilih && angka > 0
    ? Math.round(((angka - resepTerpilih.hpp) / angka) * 100)
    : null;
  const foodCostBaru = resepTerpilih && angka > 0
    ? Math.round((resepTerpilih.hpp / angka) * 100)
    : null;

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onTutup}
          className="inline-flex h-11 items-center gap-2 rounded-[0.625rem] border border-bersih-200 bg-bersih-0 px-3.5 text-[0.8125rem] font-bold text-tinta-700 transition hover:bg-bersih-100"
        >
          ← Kembali ke daftar menu
        </button>
      </div>

      <div className="mb-5">
        <h2 className="text-[1.25rem] font-extrabold tracking-[-0.02em] text-tinta-900">
          {menu ? `Edit menu · ${menu.nama}` : "Tambah menu baru"}
        </h2>
        <p className="mt-1 text-[0.8125rem] leading-snug text-tinta-500">
          {menu
            ? "Perbarui detail menu, harga jual, atau varian. Perubahan harga hanya berlaku untuk pesanan baru."
            : "Pilih resep yang sudah dibuat, lalu lengkapi nama dan deskripsi menu. Stok dikelola pada bahan baku."}
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        {/* Kolom kiri: informasi menu & varian */}
        <div className="space-y-4">
          <section className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04)] sm:p-5">
            <h3 className="text-[0.9375rem] font-extrabold text-tinta-900">Informasi menu</h3>
            <div className="mt-3 space-y-3">
              <label className="block text-[0.75rem] font-bold text-tinta-700">
                Nama menu <span className="text-sela-700">*</span>
                <input
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  maxLength={80}
                  placeholder="Mis. Nasi Goreng Kebuli Spesial"
                  className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 text-[0.9375rem] font-normal text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0"
                />
              </label>

              <label className="block text-[0.75rem] font-bold text-tinta-700">
                Deskripsi menu
                <input
                  value={deskripsi}
                  onChange={(e) => setDeskripsi(e.target.value)}
                  maxLength={240}
                  placeholder="Jelaskan cita rasa atau porsi dalam satu kalimat"
                  className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 text-[0.9375rem] font-normal text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-[0.75rem] font-bold text-tinta-700">
                  Kategori
                  <select
                    value={kategoriId}
                    onChange={(e) => setKategoriId(e.target.value)}
                    className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 pl-3 pr-9 text-[0.875rem] font-normal text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0"
                  >
                    {kategori.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-[0.75rem] font-bold text-tinta-700">
                  URL foto produk
                  <input
                    type="url"
                    value={fotoUrl}
                    onChange={(e) => setFotoUrl(e.target.value)}
                    maxLength={400}
                    placeholder="https://…"
                    className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 text-[0.875rem] font-normal text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0"
                  />
                </label>
              </div>
              <p className="text-[0.6875rem] leading-snug text-tinta-500">
                Tautan gambar publik (JPG, PNG, atau WebP). Kosongkan jika belum ada foto.
              </p>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-[0.625rem] border border-bersih-200 bg-bersih-50 p-3">
                <input
                  type="checkbox"
                  checked={rekomendasi}
                  onChange={(e) => setRekomendasi(e.target.checked)}
                  className="size-4 accent-[var(--color-aksi-500)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[0.8125rem] font-bold text-tinta-900">
                    Tampilkan sebagai rekomendasi
                  </span>
                  <span className="block text-[0.75rem] leading-snug text-tinta-500">
                    Muncul paling atas di kategorinya dengan lencana bintang.
                  </span>
                </span>
              </label>
            </div>
          </section>

          <section className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04)] sm:p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[0.9375rem] font-extrabold text-tinta-900">Pilihan / varian</h3>
              <span className="text-[0.75rem] tabular-nums text-tinta-500">
                {pilihanBersih.length}/12
              </span>
            </div>

            {pilihan.length === 0 ? (
              <p className="mt-1.5 text-[0.8125rem] leading-snug text-tinta-500">
                Tanpa pilihan. Pelanggan langsung memasukkan menu ini ke keranjang.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {pilihan.map((p, i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    <input
                      value={p.nama}
                      onChange={(e) =>
                        setPilihan((d) => d.map((x, j) => (j === i ? { ...x, nama: e.target.value } : x)))
                      }
                      maxLength={80}
                      placeholder="Nama pilihan"
                      aria-label={`Nama pilihan ${i + 1}`}
                      className="h-11 min-w-0 flex-1 rounded-[0.5rem] border border-bersih-200 bg-bersih-50 px-3 text-[0.875rem] text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-forest-800 focus:bg-bersih-0"
                    />
                    <div className="relative w-[6.5rem] shrink-0">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[0.6875rem] text-tinta-500">
                        +Rp
                      </span>
                      <input
                        value={p.tambah}
                        onChange={(e) =>
                          setPilihan((d) =>
                            d.map((x, j) =>
                              j === i ? { ...x, tambah: e.target.value.replace(/\D/g, "") } : x
                            )
                          )
                        }
                        inputMode="numeric"
                        placeholder="0"
                        aria-label={`Tambahan harga pilihan ${i + 1}`}
                        className="h-11 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-50 pl-9 pr-2.5 text-right text-[0.875rem] font-bold tabular-nums text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-forest-800 focus:bg-bersih-0"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setPilihan((d) => d.filter((_, j) => j !== i))}
                      aria-label={`Hapus pilihan ${p.nama || i + 1}`}
                      className="grid size-11 shrink-0 place-items-center rounded-[0.5rem] text-tinta-500 transition hover:bg-sela-50 hover:text-sela-800"
                    >
                      <IkonHapus className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {namaPilihanGanda && (
              <p className="mt-2 text-[0.75rem] font-semibold text-sela-800">
                Ada nama pilihan yang sama. Samakan ejaannya atau hapus salah satu.
              </p>
            )}

            <button
              type="button"
              onClick={() =>
                setPilihan((d) => (d.length >= 12 ? d : [...d, { nama: "", tambah: "" }]))
              }
              disabled={pilihan.length >= 12}
              className="mt-3 flex h-10 items-center gap-1.5 rounded-[0.5rem] border border-dashed border-bersih-300 px-3 text-[0.8125rem] font-bold text-tinta-700 hover:bg-bersih-50 disabled:opacity-40"
            >
              <IkonTambah className="size-3.5" />
              Tambah pilihan
            </button>

            <p className="mt-2 text-[0.75rem] leading-snug text-tinta-500">
              {pilihanBersih.length > 0
                ? "Pelanggan wajib memilih satu varian saat memesan."
                : "Tambahkan pilihan bila ada opsi saus, level pedas, atau ukuran."}
            </p>
          </section>
        </div>

        {/* Kolom kanan: resep, HPP, harga jual & simpan */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <section className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04)] sm:p-5">
            <h3 className="text-[0.9375rem] font-extrabold text-tinta-900">
              {menu ? "Harga & kemasan" : "Resep & harga jual"}
            </h3>

            {!menu && (
              <div className="mt-3 rounded-[0.625rem] border border-bersih-200 bg-bersih-50 p-3">
                {resepList.length === 0 ? (
                  <div>
                    <p className="text-[0.8125rem] font-bold text-sela-800">Belum ada resep tersedia</p>
                    <p className="mt-0.5 text-[0.75rem] leading-snug text-tinta-600">
                      Buat resep terlebih dahulu di tab Stok → Resep untuk menghitung HPP dan rekomendasi harga.
                    </p>
                    {onBuatResepDulu && (
                      <button
                        type="button"
                        onClick={onBuatResepDulu}
                        className="tombol-utama mt-2.5 h-11 w-full text-[0.8125rem]"
                      >
                        Buat resep dulu
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <label className="block text-[0.75rem] font-bold text-tinta-700">
                      Pilih resep <span className="text-sela-700">*</span>
                    </label>
                    <select
                      value={resepId}
                      onChange={(e) => {
                        const idBaru = e.target.value;
                        const rLama = resepTerpilih;
                        const rBaru = resepList.find((x) => String(x.id) === idBaru) ?? null;
                        setResepId(idBaru);
                        if (rBaru) {
                          if (!nama.trim() || nama.trim() === rLama?.nama) setNama(rBaru.nama);
                          setHarga(String(rBaru.harga_jual > 0 ? rBaru.harga_jual : rBaru.harga_rekomendasi));
                        }
                      }}
                      className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-300 bg-bersih-0 pl-3 pr-9 text-[0.875rem] font-bold text-tinta-900 outline-none focus:border-forest-800"
                    >
                      {resepList.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nama} · HPP {rupiah(r.hpp)} · Rek {rupiah(r.harga_rekomendasi)}
                        </option>
                      ))}
                    </select>
                    {resepTerpilih && (
                      <div className="mt-2.5 space-y-2 text-[0.75rem]">
                        <div className="flex items-center justify-between text-tinta-700">
                          <span>HPP per porsi</span>
                          <span className="font-bold tabular-nums text-tinta-900">{rupiah(resepTerpilih.hpp)}</span>
                        </div>
                        <div className="flex items-center justify-between text-sela-800">
                          <span>Rekomendasi ({MARKUP_REKOMENDASI_HARGA}×)</span>
                          <span className="font-extrabold tabular-nums">{rupiah(resepTerpilih.harga_rekomendasi)}</span>
                        </div>
                        {resepTerpilih.harga_rekomendasi > 0 && angka !== resepTerpilih.harga_rekomendasi && (
                          <button
                            type="button"
                            onClick={() => setHarga(String(resepTerpilih.harga_rekomendasi))}
                            className="h-9 w-full rounded-[0.5rem] border border-sela-700/30 bg-bersih-0 px-2.5 text-[0.75rem] font-bold text-sela-800 hover:bg-sela-100"
                          >
                            Pakai rekomendasi
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="mt-3 space-y-3">
              <label className="block text-[0.75rem] font-bold text-tinta-700">
                Harga jual <span className="text-sela-700">*</span>
                <input
                  value={harga}
                  onChange={(e) => setHarga(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                  className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 text-[1rem] font-extrabold tabular-nums text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0"
                />
              </label>

              <div className="flex items-center justify-between rounded-[0.5rem] bg-bersih-50 px-3 py-2 text-[0.75rem]">
                <span className="font-semibold text-tinta-500">Tampil di menu</span>
                <span className="font-extrabold tabular-nums text-forest-900">{rupiah(angka)}</span>
              </div>

              {marginBaru !== null && foodCostBaru !== null && (
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-[0.5rem] bg-daun-100/70 px-2.5 py-2">
                    <p className="text-[0.6875rem] font-semibold text-forest-700">Margin kotor</p>
                    <p className="text-[0.9375rem] font-extrabold tabular-nums text-forest-900">{marginBaru}%</p>
                  </div>
                  <div className="rounded-[0.5rem] bg-bersih-50 px-2.5 py-2">
                    <p className="text-[0.6875rem] font-semibold text-tinta-500">Food cost</p>
                    <p className="text-[0.9375rem] font-extrabold tabular-nums text-tinta-900">{foodCostBaru}%</p>
                  </div>
                </div>
              )}

              {menu && (
                <label className="block text-[0.75rem] font-bold text-tinta-700">
                  Biaya kemasan per porsi
                  <input
                    value={biayaKemasan}
                    onChange={(e) => setBiayaKemasan(e.target.value.replace(/\D/g, ""))}
                    inputMode="numeric"
                    placeholder="0"
                    className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 px-3 text-[0.9375rem] font-bold tabular-nums text-tinta-900 outline-none focus:border-forest-800 focus:bg-bersih-0"
                  />
                  <span className="mt-1 block text-[0.6875rem] font-normal text-tinta-500">
                    {rupiah(angkaKemasan)} · isi 0 jika tidak ada.
                  </span>
                </label>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2 border-t border-bersih-200 pt-4">
              <button
                type="button"
                disabled={!sah || sibuk}
                onClick={() =>
                  onSimpan({
                    resep_id: resepTerpilih?.id ?? undefined,
                    nama: nama.trim(),
                    deskripsi: deskripsi.trim(),
                    foto_url: fotoUrl.trim() || null,
                    harga: angka,
                    kategori_id: kategoriId ? Number(kategoriId) : null,
                    biaya_kemasan: menu ? angkaKemasan : (resepTerpilih?.biaya_kemasan ?? 0),
                    pilihan: pilihanBersih,
                    rekomendasi,
                  })
                }
                className="tombol-utama h-11 w-full rounded-[0.625rem] text-[0.9375rem]"
              >
                {sibuk ? "Menyimpan…" : menu ? "Simpan perubahan" : "Terbitkan menu"}
              </button>
              <button
                type="button"
                onClick={onTutup}
                className="h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-0 text-[0.875rem] font-bold text-tinta-700 transition hover:bg-bersih-100"
              >
                Batal
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/**
 * Lima nomor halaman di sekitar halaman aktif.
 *
 * Selalu memuat halaman pertama dan terakhir, karena keduanya yang dicari
 * saat ingin melompat ("saya mau lihat menu yang terakhir"). Jendela di
 * tengah bergeser supaya halaman aktif tidak pernah jatuh di luar layar.
 */
function jendelaHalaman(jumlah: number, aktif: number): number[] {
  const semua = Array.from({ length: jumlah }, (_, i) => i + 1);
  if (jumlah <= 5) return semua;
  let mulai = Math.max(0, aktif - 3);
  if (mulai + 5 > jumlah) mulai = jumlah - 5;
  return semua.slice(mulai, mulai + 5);
}

/**
 * Chip saringan.
 *
 * Kenapa tombol biasa, bukan <select>: di tablet kasir/admin, memilih
 * kategori lewat dropdown berarti buka-tutup panel sistem, dan pilihannya
 * tersembunyi sampai dibuka. Chip menampilkan semua pilihan sekaligus —
 * untuk enam kategori itu masih masuk akal, dan angkanya terlihat langsung.
 *
 * `aria-pressed` dipakai supaya pembaca layar mengumumkan keadaan terpilih,
 * bukan hanya "tombol". Warna saja tidak cukup.
 */
function ChipSaring({
  aktif,
  onClick,
  children,
  kecil = false,
}: {
  aktif: boolean;
  onClick: () => void;
  children: React.ReactNode;
  kecil?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={aktif}
      className={[
        "flex shrink-0 items-center gap-1 rounded-full font-bold transition",
        kecil ? "h-11 px-3 text-[0.8125rem] sm:h-8 sm:px-2.5 sm:text-[0.6875rem]" : "h-11 px-3 text-[0.8125rem] sm:h-9",
        aktif
          ? "bg-forest-900 text-cream-50"
          : "bg-bersih-100 text-tinta-700 hover:bg-bersih-200 active:bg-bersih-200",
      ].join(" ")}
    >
      {children}
    </button>
  );
}
