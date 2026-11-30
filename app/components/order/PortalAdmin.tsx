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
import { hppDenganTambahan, TAMBAHAN_HPP_PERSEN } from "@/app/lib/order/hpp";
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
import { saringMenu, hitungPerKategori, type SaringanStatus } from "@/app/lib/order/saring";
import { TabMeja } from "./TabMeja";
import { TabStok } from "./TabStok";
import { TabResep } from "./TabResep";
import { KartuRingkasan } from "./KartuRingkasan";
import { DaftarRiwayat } from "./DaftarRiwayat";
import type { BarisRiwayat, RingkasanPenjualan } from "@/app/lib/order/riwayat";

type Saringan = SaringanStatus;
type HppMenuAdmin = { hpp: number; lengkap: boolean; jumlah_bahan: number; laba: number; persen: number | null; resep_nama: string[] };
type MenuDraft = Partial<Menu> & { resep?: { resep_id: number; jumlah: number }[] };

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
  const [sibukBiaya, setSibukBiaya] = useState(false);
  const [pesanBiaya, setPesanBiaya] = useState("");
  const [galat, setGalat] = useState(galatAwal);
  const [tab, setTab] = useState<"menu" | "biaya" | "jam" | "meja" | "penjualan" | "stok" | "resep">("penjualan");
  const [sidebarTerbuka, setSidebarTerbuka] = useState(true);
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
        menu?: { menu_id: number; hpp: number; lengkap: boolean; jumlah_bahan: number; laba: number; persen: number | null; resep_nama: string[] }[];
      };
      if (!Array.isArray(j.menu)) return;
      setHppMenu(new Map(j.menu.map((item) => [item.menu_id, item])));
    } catch {
      // HPP tidak menghalangi pengelolaan menu; tampilkan kosong sampai terbaca.
    }
  }, [bisaUbah]);

  useEffect(() => {
    if (tab === "menu") void muatHppMenu();
  }, [tab, menu.length, muatHppMenu]);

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

  // Peta id → nama. Dipakai kolom tabel, pencarian, dan chip kategori.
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
  const jumlahPerKategori = useMemo(() => hitungPerKategori(hasilSaring), [hasilSaring]);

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
      setPesanBiaya("Biaya tersimpan dan berlaku untuk tagihan berikutnya.");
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

  async function ubahMenu(m: Menu, patch: MenuDraft) {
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
      const { resep: _resep, ...patchMenu } = patch;
      setMenu((daftar) => daftar.map((x) => (x.id === m.id ? { ...x, ...patchMenu } : x)));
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

  async function simpanBaru(data: {
    nama: string;
    deskripsi: string;
    harga: number;
    kategori_id: number | null;
    pilihan: PilihanMenu[];
    rekomendasi: boolean;
    foto_url: string | null;
    resep: { resep_id: number; jumlah: number }[];
  }) {
    setSibuk(true);
    setGalat("");
    try {
      const res = await fetch("/api/order/menu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, tersedia: true, urutan: 99 }),
      });
      const j = await res.json();
      if (!res.ok) {
        setGalat(j.pesan ?? "Gagal menambah menu.");
        return false;
      }
      const dibuat = Array.isArray(j.data) ? j.data[0] : j.data;
      if (dibuat) setMenu((d) => [...d, dibuat as Menu]);
      setBaru(false);
      // Menu baru yang tidak cocok saringan akan "hilang" dari tabel tepat
      // setelah disimpan — admin mengira penyimpanan gagal. Saringan
      // dibersihkan supaya baris barunya pasti terlihat.
      bersihkanSaringan();
      setTersimpan("Menu baru ditambahkan");
      setTimeout(() => setTersimpan(""), 2500);
      return true;
    } catch {
      setGalat("Koneksi terputus. Menu belum tersimpan.");
      return false;
    } finally {
      setSibuk(false);
    }
  }

  async function duplikatMenu(m: Menu) {
    try {
      const res = await fetch(`/api/order/resep?menu_id=${m.id}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) { setGalat(data.pesan ?? "Tautan resep menu gagal dibaca."); return; }
      await simpanBaru({
        nama: `${m.nama} (Salinan)`.slice(0, 80),
        deskripsi: m.deskripsi ?? "",
        harga: m.harga,
        kategori_id: m.kategori_id,
        pilihan: m.pilihan ?? [],
        rekomendasi: false,
        foto_url: m.foto_url ?? null,
        resep: data.tertaut ?? [],
      });
    } catch { setGalat("Koneksi terputus. Menu belum diduplikasi."); }
  }

  async function hapusMenuAdmin(m: Menu) {
    if (!window.confirm(`Hapus menu “${m.nama}”? Menu yang sudah masuk riwayat pesanan akan ditolak penghapusannya.`)) return;
    try {
      const res = await fetch("/api/order/menu", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: m.id }) });
      const data = await res.json();
      if (!res.ok) { setGalat(data.pesan ?? "Menu tidak dapat dihapus."); return; }
      setMenu((items) => items.filter((item) => item.id !== m.id));
      setHppMenu((current) => { const next = new Map(current); next.delete(m.id); return next; });
      setGalat("");
    } catch { setGalat("Koneksi terputus. Menu belum dihapus."); }
  }

  return (
    <div className="flex min-h-dvh bg-cream-50">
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
          { kunci: "resep", label: "Resep", href: "#resep", Ikon: IkonStok },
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
      <div className="mx-auto w-full max-w-[64rem] p-3 sm:p-4 lg:p-6">
      {tab === "penjualan" && (
        <div className="grid gap-4">
          <section aria-labelledby="rangkuman-admin">
            <div className="mb-2 flex items-center gap-2">
              <h2
                id="rangkuman-admin"
                className="flex-1 text-[0.9375rem] font-extrabold uppercase tracking-[0.12em] text-tinta-500"
              >
                Penjualan hari ini
              </h2>
              <button
                type="button"
                onClick={muatPenjualan}
                disabled={muatPenjualanSibuk}
                className="tombol-tenang h-11 px-3 text-[0.8125rem] sm:h-9 sm:text-[0.75rem]"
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
              className="mb-2 text-[0.9375rem] font-extrabold uppercase tracking-[0.12em] text-tinta-500"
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

      {tab === "menu" && (
        <div className="p-4 sm:p-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-[0.6875rem] leading-snug text-tinta-500">
              Harga yang diubah di sini tidak mengubah tagihan yang sudah terbuka — tagihan
              memakai harga saat dipesan.
            </p>
            <button
              type="button"
              onClick={() => setBaru(true)}
              disabled={!bisaUbah}
              className="tombol-utama h-11 shrink-0 px-3.5 text-[0.8125rem] sm:h-10"
            >
              <IkonTambah className="size-4" />
              Menu baru
            </button>
          </div>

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
              <IkonCari className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-tinta-500" />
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
                className="h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-50 pl-9 pr-10 text-[0.9375rem] text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-tinta-700 [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
              />
              {cari && (
                <button
                  type="button"
                  onClick={() => setCari("")}
                  aria-label="Hapus kata pencarian"
                  className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-tinta-500 transition active:bg-bersih-100"
                >
                  <IkonCariHapus className="size-4" />
                </button>
              )}
            </div>

            {/* Kategori: satu baris yang bisa digeser, sama seperti chip di
                portal pelanggan supaya staf dan tamu melihat kosakata yang
                sama. Hitungan di tiap chip memakai daftar SETELAH kata kunci
                dan status diterapkan — jadi angka itu menjawab "kalau saya
                pilih kategori ini, akan ada berapa baris", bukan sekadar
                jumlah mentah yang menyesatkan. */}
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <ChipSaring
                aktif={kategoriSaring === "semua"}
                onClick={() => setKategoriSaring("semua")}
              >
                Semua
              </ChipSaring>
              {awal.kategori.map((k) => {
                const jumlah = jumlahPerKategori.get(k.id) ?? 0;
                return (
                  <ChipSaring
                    key={k.id}
                    aktif={kategoriSaring === k.id}
                    onClick={() => {
                      setKategoriSaring(kategoriSaring === k.id ? "semua" : k.id);
                      setHalamanMenu(1);
                    }}
                  >
                    {k.nama}
                    <span className="tabular-nums opacity-60">{jumlah}</span>
                  </ChipSaring>
                );
              })}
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
              <ul className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
                {terlihatMenu.map((m) => (
                  <li
                    key={m.id}
                    className={[
                      "group flex min-w-0 flex-col overflow-hidden rounded-[0.875rem] border bg-bersih-0 shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)]",
                      m.tersedia ? "border-bersih-200" : "border-sela-200",
                    ].join(" ")}
                  >
                    <div className="relative aspect-square w-full overflow-hidden bg-daun-100">
                      <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
                        <IkonKategoriMenu kategoriId={m.kategori_id} className="size-12 text-forest-700/60" />
                      </span>
                      {m.foto_url && (
                        <img
                          src={m.foto_url}
                          alt=""
                          loading="lazy"
                          onError={(e) => { e.currentTarget.style.display = "none"; }}
                          className="relative size-full object-cover"
                        />
                      )}
                      {m.rekomendasi === true && m.tersedia && (
                        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-cream-50/95 px-2 py-1 text-[0.6875rem] font-bold text-sela-800 shadow-sm">
                          <IkonBintang className="size-3" /> Rekomendasi
                        </span>
                      )}
                      {!m.tersedia && (
                        <span className="absolute inset-0 grid place-items-center bg-forest-950/55 text-[0.75rem] font-extrabold uppercase tracking-[0.16em] text-cream-50">
                          Habis
                        </span>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3">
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
                      <p className="text-[0.6875rem] text-tinta-500">Resep: {hppMenu.get(m.id)?.resep_nama.join(", ") || "belum tertaut"}</p>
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
                      {(() => {
                        const dataHpp = hppMenu.get(m.id);
                        return dataHpp?.lengkap && dataHpp.jumlah_bahan > 0 ? (
                          <p className="text-[0.6875rem] font-semibold text-tinta-500">
                            Profit {rupiah(dataHpp.laba)} · margin {dataHpp.persen === null ? "—" : `${dataHpp.persen}%`}
                          </p>
                        ) : null;
                      })()}
                      <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void ubahMenu(m, { tersedia: !m.tersedia })}
                          disabled={!bisaUbah || sibuk}
                          aria-pressed={m.tersedia}
                          className={[
                            "inline-flex h-10 items-center justify-center gap-1 rounded-[0.5rem] px-2 text-[0.75rem] font-bold transition disabled:opacity-50",
                            m.tersedia ? "bg-daun-100 text-forest-700" : "bg-sela-50 text-sela-800",
                          ].join(" ")}
                        >
                          {m.tersedia ? <><IkonCentang className="size-3" /> Tersedia</> : <><IkonSilang className="size-3" /> Habis</>}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSunting(m)}
                          disabled={!bisaUbah}
                          className="h-10 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.75rem] font-bold text-tinta-700 disabled:opacity-40"
                        >Ubah</button>
                        <button type="button" onClick={() => void duplikatMenu(m)} disabled={!bisaUbah || sibuk} className="h-10 rounded-[0.5rem] border border-bersih-200 px-2 text-[0.75rem] font-bold text-tinta-700 disabled:opacity-40">Duplikat</button>
                        <button type="button" onClick={() => void hapusMenuAdmin(m)} disabled={!bisaUbah || sibuk} className="h-10 rounded-[0.5rem] border border-sela-200 px-2 text-[0.75rem] font-bold text-sela-800 disabled:opacity-40">Hapus</button>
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
      )}

      {tab === "biaya" && (
        <div className="max-w-xl p-4 sm:p-6">
          <p className="mb-3 text-[0.8125rem] leading-relaxed text-tinta-500">
            Atur biaya yang diterapkan pada tagihan baru. Jika biaya layanan persen lebih dari 0,
            nilai tetap diabaikan; isi 0% untuk memakai biaya tetap.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void simpanAturanBiaya();
            }}
            className="space-y-3 rounded-[0.875rem] bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)]"
          >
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
                className="mt-1 h-11 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-100 px-3 font-semibold tabular-nums text-tinta-900 outline-none focus:border-forest-700 disabled:opacity-50"
              />
            </label>
            <label className="block text-[0.8125rem] font-bold text-tinta-700">
              Biaya layanan (%) — 0 untuk memakai biaya tetap
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                required
                value={aturanDraf.layananPersen}
                onChange={(e) => setAturanDraf((a) => ({ ...a, layananPersen: Number(e.target.value) }))}
                disabled={!bisaUbah || sibukBiaya}
                className="mt-1 h-11 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-100 px-3 font-semibold tabular-nums text-tinta-900 outline-none focus:border-forest-700 disabled:opacity-50"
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
                className="mt-1 h-11 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-100 px-3 font-semibold tabular-nums text-tinta-900 outline-none focus:border-forest-700 disabled:opacity-50"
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
                className="mt-1 h-11 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-100 px-3 font-semibold tabular-nums text-tinta-900 outline-none focus:border-forest-700 disabled:opacity-50"
              />
            </label>
            <button
              type="submit"
              disabled={!bisaUbah || sibukBiaya}
              className="tombol-utama h-11 w-full justify-center px-4 text-[0.875rem] disabled:opacity-50"
            >
              {sibukBiaya ? "Menyimpan…" : "Simpan biaya"}
            </button>
            {pesanBiaya && <p role="status" className="text-[0.75rem] font-semibold text-tinta-700">{pesanBiaya}</p>}
          </form>

          <div className="mt-3 rounded-[0.875rem] bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)]">
            <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
              Contoh pada subtotal Rp100.000
            </p>
            <ContohBiaya aturan={aturanDraf} />
          </div>
          <p className="mt-3 text-[0.6875rem] leading-relaxed text-tinta-500">
            Perubahan hanya berlaku untuk tagihan yang dibuat setelah biaya disimpan.
          </p>
        </div>
      )}

      {tab === "meja" && <TabMeja meja={meja} />}

      {tab === "stok" && <TabStok />}
      {tab === "resep" && <TabResep />}

      {tab === "jam" && (
        <div className="max-w-xl p-4 sm:p-6">
          {/*
            ── JAM BUKA ──
            Pemilik meminta 24 jam "sementara". Dua tombol di bawah membuat
            "sementara" itu benar-benar sementara: kembali ke jam normal
            juga satu tekan, tanpa deploy dan tanpa mengedit database.
          */}
          <div className="rounded-[0.875rem] bg-bersih-0 p-4 shadow-[0_1px_2px_rgba(22,19,15,0.04),0_6px_16px_-10px_rgba(22,19,15,0.16)]">
            <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
              Berlaku sekarang
            </p>

            {!jam ? (
              <p className="mt-2 text-[0.875rem] text-tinta-500">Memuat…</p>
            ) : (
              <>
                <p className="mt-1 text-[1.25rem] font-extrabold text-tinta-900">
                  {jam.buka24Jam ? "Buka 24 jam" : "Jam terbatas"}
                </p>
                <p className="mt-0.5 font-mono text-[0.8125rem] text-tinta-500">
                  {jam.mentah}
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void simpanJam(`${jamHariKerja},${jamAkhirPekan}`);
                  }}
                  className="mt-3 grid gap-2"
                >
                  <label className="text-[0.75rem] font-bold text-tinta-700">
                    Senin–Kamis
                    <input
                      type="text"
                      value={jamHariKerja}
                      onChange={(e) => setJamHariKerja(e.target.value)}
                      placeholder="09.00-20.00"
                      aria-label="Jam buka Senin sampai Kamis"
                      disabled={!bisaUbah || sibukJam}
                      className="mt-1 h-11 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-100 px-3 font-mono text-[0.875rem] text-tinta-900 outline-none focus:border-forest-700 disabled:opacity-50"
                    />
                  </label>
                  <label className="text-[0.75rem] font-bold text-tinta-700">
                    Jumat–Minggu
                    <input
                      type="text"
                      value={jamAkhirPekan}
                      onChange={(e) => setJamAkhirPekan(e.target.value)}
                      placeholder="08.00-21.00"
                      aria-label="Jam buka Jumat sampai Minggu"
                      disabled={!bisaUbah || sibukJam}
                      className="mt-1 h-11 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-100 px-3 font-mono text-[0.875rem] text-tinta-900 outline-none focus:border-forest-700 disabled:opacity-50"
                    />
                  </label>
                  <p className="text-[0.6875rem] text-tinta-500">Format waktu: HH.MM-HH.MM</p>
                  <button
                    type="submit"
                    disabled={!bisaUbah || sibukJam}
                    className="tombol-utama h-11 px-4 text-[0.8125rem] disabled:opacity-45"
                  >
                    {sibukJam ? "Menyimpan…" : "Simpan jam buka"}
                  </button>
                </form>

                {/*
                  Catatan ini HANYA muncul bila nilai tersimpan tidak
                  terbaca. Tanpa ini, pemilik yang salah ketik melihat jam
                  lama tetap berlaku dan menyimpulkan aplikasinya rusak.
                */}
                {jam.catatan && (
                  <p className="mt-2 rounded-[0.5rem] bg-sela-600/10 p-2 text-[0.75rem] font-semibold leading-snug text-sela-800">
                    {jam.catatan}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => simpanJam(jam.contoh24Jam)}
                    disabled={!bisaUbah || sibukJam || jam.buka24Jam}
                    className="tombol-utama h-11 px-3 text-[0.8125rem] disabled:opacity-45 sm:h-10"
                  >
                    Buka 24 jam
                  </button>
                  <button
                    type="button"
                    onClick={() => simpanJam("09.00-20.00,08.00-21.00")}
                    disabled={!bisaUbah || sibukJam}
                    className="h-11 rounded-[0.625rem] border border-bersih-200 px-3 text-[0.8125rem] font-bold text-tinta-700 disabled:opacity-45 sm:h-10"
                  >
                    Kembali ke jam normal
                  </button>
                </div>

                {pesanJam && (
                  <p
                    role="status"
                    className="mt-2 text-[0.75rem] font-semibold leading-snug text-tinta-700"
                  >
                    {pesanJam}
                  </p>
                )}

                <p className="mt-3 text-[0.6875rem] leading-relaxed text-tinta-500">
                  Jam normal: Senin–Kamis 09.00–20.00, Jumat–Minggu 08.00–21.00.
                  Perubahan berlaku langsung untuk pesanan berikutnya — tidak
                  perlu deploy, dan tamu yang sedang memesan tidak terputus.
                </p>
              </>
            )}
          </div>

          <p className="mt-3 text-[0.6875rem] leading-relaxed text-tinta-500">
            Nilai disimpan di tabel <code className="font-mono">pengaturan</code> baris{" "}
            <code className="font-mono">jam_mingguan</code>. Formatnya{" "}
            <code className="font-mono">HH.MM-HH.MM,HH.MM-HH.MM</code> — sisi pertama
            Senin–Kamis, sisi kedua Jumat–Minggu.
          </p>
        </div>
      )}

      {sunting && (
        <DialogMenu
          menu={sunting}
          kategori={awal.kategori}
          onTutup={() => setSunting(null)}
          onSimpan={async (patch) => {
            const ok = await ubahMenu(sunting, patch);
            if (ok) setSunting(null);
          }}
          sibuk={sibuk}
        />
      )}

      {baru && (
        <DialogMenu
          kategori={awal.kategori}
          onTutup={() => setBaru(false)}
          onSimpan={async (patch) => {
            await simpanBaru({
              nama: patch.nama ?? "",
              deskripsi: patch.deskripsi ?? "",
              harga: patch.harga ?? 0,
              kategori_id: patch.kategori_id ?? null,
              pilihan: patch.pilihan ?? [],
              rekomendasi: patch.rekomendasi === true,
              foto_url: patch.foto_url ?? null,
              resep: patch.resep ?? [],
            });
          }}
          sibuk={sibuk}
        />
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

function DialogMenu({
  menu,
  kategori,
  onTutup,
  onSimpan,
  sibuk,
}: {
  menu?: Menu;
  kategori: KategoriMenu[];
  onTutup: () => void;
  onSimpan: (patch: MenuDraft) => void;
  sibuk: boolean;
}) {
  const [nama, setNama] = useState(menu?.nama ?? "");
  const [deskripsi, setDeskripsi] = useState(menu?.deskripsi ?? "");
  const [fotoUrl, setFotoUrl] = useState(menu?.foto_url ?? "");
  const [harga, setHarga] = useState(String(menu?.harga ?? ""));
  const [kategoriId, setKategoriId] = useState<string>(
    menu?.kategori_id ? String(menu.kategori_id) : String(kategori[0]?.id ?? "")
  );

  /**
   * Pilihan disimpan sebagai teks di state, bukan angka.
   *
   * Alasannya bukan kemalasan: kalau `tambah` disimpan sebagai number dan
   * langsung dirapikan ke rupiah, admin yang mengetik "50000" akan melihat
   * angkanya melompat jadi "50.000" di tengah pengetikan dan kursor pindah
   * ke ujung. Teks mentah dipertahankan sampai disimpan; yang dirapikan
   * hanya saat dihitung.
   */
  const [pilihan, setPilihan] = useState<{ nama: string; tambah: string }[]>(
    () => (menu?.pilihan ?? []).map((p) => ({ nama: p.nama, tambah: p.tambah ? String(p.tambah) : "" }))
  );
  const [rekomendasi, setRekomendasi] = useState(menu?.rekomendasi === true);
  const [daftarResep, setDaftarResep] = useState<{ id: number; nama: string; kategori: string; hpp: number; bahan: { nama: string; jumlah: number; satuan: string; subtotal: number }[] }[]>([]);
  const [bahanMaster, setBahanMaster] = useState<{ id: number; nama: string; kategori: string; satuan: string; harga_satuan: number }[]>([]);
  const [resepCepatBuka, setResepCepatBuka] = useState(false);
  const [resepMenu, setResepMenu] = useState<{ resep_id: number; jumlah: string }[]>([]);
  const [memuatResep, setMemuatResep] = useState(true);
  useEffect(() => {
    let aktif = true;
    const url = menu ? `/api/order/resep?menu_id=${menu.id}` : "/api/order/resep";
    Promise.all([fetch(url, { cache: "no-store" }), fetch("/api/order/stok?lihat=bahan", { cache: "no-store" })]).then(async ([res, bahanRes]) => {
      const [data, bahanData] = await Promise.all([res.json(), bahanRes.json()]);
      if (!res.ok || !bahanRes.ok) throw new Error(data.pesan ?? bahanData.pesan ?? "Resep gagal dimuat.");
      if (!aktif) return;
      setDaftarResep(data.resep ?? []);
      setBahanMaster(bahanData.bahan ?? []);
      setResepMenu((data.tertaut ?? []).map((x: { resep_id: number; jumlah: number }) => ({ resep_id: x.resep_id, jumlah: String(x.jumlah) })));
    }).catch(() => { if (aktif) setDaftarResep([]); }).finally(() => { if (aktif) setMemuatResep(false); });
    return () => { aktif = false; };
  }, [menu?.id]);

  const angka = Number(harga.replace(/\D/g, "")) || 0;
  // Baris pilihan yang namanya kosong diabaikan, bukan membuat seluruh
  // penyimpanan gagal: admin sering menekan "+ Tambah pilihan" lalu berubah
  // pikiran dan langsung menyimpan.
  const pilihanBersih = pilihan
    .map((p) => ({ nama: p.nama.trim(), tambah: Math.max(0, Math.round(Number(p.tambah.replace(/\D/g, "")) || 0)) }))
    .filter((p) => p.nama.length > 0);
  const namaPilihanGanda = pilihanBersih.some(
    (p, i) => pilihanBersih.findIndex((q) => q.nama.toLowerCase() === p.nama.toLowerCase()) !== i
  );
  const sah = nama.trim().length > 0 && angka > 0 && !namaPilihanGanda;
  const totalHppResep = resepMenu.reduce((sum, x) => {
    const r = daftarResep.find((item) => item.id === x.resep_id);
    return sum + (r?.hpp ?? 0) * (Number(x.jumlah) || 0);
  }, 0);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-tinta-900/50 p-4">
      <div className="max-h-[92dvh] w-full max-w-xl overflow-auto rounded-[0.875rem] bg-bersih-0 p-4 shadow-2xl">
        <h3 className="text-[1.0625rem] font-extrabold text-tinta-900">
          {menu ? "Ubah menu" : "Menu baru"}
        </h3>

        <label className="mt-3 block text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
          Nama
        </label>
        <input
          value={nama}
          onChange={(e) => setNama(e.target.value)}
          maxLength={80}
          className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-100 px-3 text-[0.9375rem] text-tinta-900 outline-none focus:border-forest-700"
        />

        <label className="mt-2.5 block text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
          Deskripsi satu baris
        </label>
        <input
          value={deskripsi}
          onChange={(e) => setDeskripsi(e.target.value)}
          maxLength={240}
          className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-100 px-3 text-[0.9375rem] text-tinta-900 outline-none focus:border-forest-700"
        />

        <label className="mt-2.5 block text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
          URL foto produk
        </label>
        <input
          type="url"
          value={fotoUrl}
          onChange={(e) => setFotoUrl(e.target.value)}
          maxLength={400}
          placeholder="https://…"
          className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-100 px-3 text-[0.875rem] text-tinta-900 outline-none focus:border-forest-700"
        />
        <p className="mt-1 text-[0.6875rem] leading-snug text-tinta-500">
          Tautan gambar publik (JPG, PNG, atau WebP). Kosongkan jika belum ada foto.
        </p>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
              Harga
            </label>
            <input
              value={harga}
              onChange={(e) => setHarga(e.target.value.replace(/\D/g, ""))}
              inputMode="numeric"
              className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-100 px-3 text-[0.9375rem] font-bold tabular-nums text-tinta-900 outline-none focus:border-forest-700"
            />
            <p className="mt-0.5 text-[0.6875rem] text-tinta-500">{rupiah(angka)}</p>
          </div>
          <div>
            <label className="block text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
              Kategori
            </label>
            <select
              value={kategoriId}
              onChange={(e) => setKategoriId(e.target.value)}
              className="mt-1 h-11 w-full rounded-[0.625rem] border border-bersih-200 bg-bersih-100 px-2 text-[0.9375rem] text-tinta-900 outline-none focus:border-forest-700"
            >
              {kategori.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama}
                </option>
              ))}
            </select>
          </div>
        </div>

        <section className="mt-3 rounded-[0.625rem] border border-bersih-200 p-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wide text-tinta-600">Tautan resep</h4>
            <div className="flex gap-3">
              <button type="button" onClick={() => setResepCepatBuka(true)} className="text-xs font-bold text-tinta-700">+ Buat resep baru</button>
              <button type="button" onClick={() => setResepMenu((list) => [...list, { resep_id: daftarResep.find((r) => !list.some((x) => x.resep_id === r.id))?.id ?? 0, jumlah: "1" }])} disabled={!daftarResep.some((r) => !resepMenu.some((x) => x.resep_id === r.id))} className="text-xs font-bold text-forest-800">+ Tambah resep</button>
            </div>
          </div>
          {memuatResep ? <p className="mt-2 text-xs text-tinta-500">Memuat resep…</p> : resepMenu.length === 0 ? <p className="mt-2 text-xs text-tinta-500">Belum ada resep tertaut. Menu belum dapat dijual sampai resep disiapkan.</p> : null}
          <div className="mt-2 grid gap-2">
            {resepMenu.map((row, i) => {
              const r = daftarResep.find((x) => x.id === row.resep_id);
              return <div key={`${row.resep_id}-${i}`} className="rounded border border-bersih-100 p-2">
                <div className="grid grid-cols-[1fr_5rem_auto] gap-2">
                  <select value={row.resep_id} onChange={(e) => setResepMenu((list) => list.map((x, j) => j === i ? { ...x, resep_id: Number(e.target.value) } : x))} className="h-10 min-w-0 rounded border border-bersih-200 bg-white px-2 text-xs">
                    <option value={0}>Pilih resep</option>
                    {daftarResep.filter((x) => !resepMenu.some((y, j) => y.resep_id === x.id && j !== i)).map((x) => <option key={x.id} value={x.id}>{x.nama} · HPP {rupiah(x.hpp)}</option>)}
                  </select>
                  <input type="number" min="0.001" step="0.001" aria-label="Qty resep" value={row.jumlah} onChange={(e) => setResepMenu((list) => list.map((x, j) => j === i ? { ...x, jumlah: e.target.value } : x))} className="h-10 rounded border border-bersih-200 px-2 text-xs" />
                  <button type="button" onClick={() => setResepMenu((list) => list.filter((_, j) => j !== i))} className="text-xs font-bold text-sela-800">Hapus</button>
                </div>
                {r && <div className="mt-2 text-[0.6875rem] text-tinta-500">{r.bahan.map((b) => `${b.nama} ${b.jumlah} ${b.satuan}`).join(" · ")}<br />Subtotal resep: {rupiah(r.hpp * (Number(row.jumlah) || 0))}</div>}
              </div>;
            })}
          </div>
          <div className="mt-3 flex flex-wrap justify-between gap-1 border-t border-bersih-100 pt-2 text-xs">
            <span>HPP menu {rupiah(totalHppResep)}</span><span>Estimasi profit {rupiah(angka - totalHppResep)}</span><span>Margin {angka ? `${Math.round(((angka - totalHppResep) / angka) * 100)}%` : "—"}</span>
          </div>
          {resepMenu.length > 0 && angka <= totalHppResep && <p className="mt-2 rounded bg-sela-50 p-2 text-xs font-bold text-sela-800">Harga jual tidak lebih tinggi dari total HPP.</p>}
        </section>

        {/* ── Pilihan / add-on ─────────────────────────────────────────
            Satu pilihan per item (keputusan pemilik). Kalau daftar kosong,
            pelanggan tidak ditanya apa pun; kalau berisi, pelanggan WAJIB
            memilih satu — jadi menambah opsi berarti menambah satu langkah
            pemesanan. Kalimat penjelas di bawah ini menyatakan akibat itu
            terang-terangan supaya tidak ada yang mengira ini "opsional". */}
        <div className="mt-3 rounded-[0.625rem] bg-bersih-50 p-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-tinta-500">
              Pilihan / add-on
            </p>
            <span className="text-[0.6875rem] tabular-nums text-tinta-500">
              {pilihanBersih.length}/{12}
            </span>
          </div>

          {pilihan.length === 0 ? (
            <p className="mt-1 text-[0.8125rem] leading-snug text-tinta-500">
              Tanpa pilihan. Pelanggan langsung memasukkan menu ini ke keranjang.
            </p>
          ) : (
            <ul className="mt-1.5 space-y-1.5">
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
                    className="h-11 min-w-0 flex-1 rounded-[0.5rem] border border-bersih-200 bg-bersih-0 px-2.5 text-[0.9375rem] sm:h-10 text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-tinta-700"
                  />
                  <div className="relative w-[6.5rem] shrink-0">
                    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[0.6875rem] text-tinta-500">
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
                      className="h-11 w-full rounded-[0.5rem] border border-bersih-200 bg-bersih-0 pl-8 pr-2 text-right text-[0.9375rem] sm:h-10 font-bold tabular-nums text-tinta-900 outline-none placeholder:text-tinta-500 focus:border-tinta-700"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPilihan((d) => d.filter((_, j) => j !== i))}
                    aria-label={`Hapus pilihan ${p.nama || i + 1}`}
                    className="grid size-11 shrink-0 place-items-center rounded-[0.5rem] text-tinta-500 transition active:bg-sela-50 active:text-sela-800 sm:size-10"
                  >
                    <IkonHapus className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {namaPilihanGanda && (
            <p className="mt-1.5 text-[0.75rem] font-semibold text-sela-800">
              Ada nama pilihan yang sama. Samakan ejaannya atau hapus salah satu.
            </p>
          )}

          <button
            type="button"
            onClick={() =>
              setPilihan((d) => (d.length >= 12 ? d : [...d, { nama: "", tambah: "" }]))
            }
            disabled={pilihan.length >= 12}
            className="mt-2 flex h-11 items-center gap-1 rounded-[0.5rem] border border-dashed border-bersih-300 px-2.5 text-[0.8125rem] font-bold text sm:h-9-tinta-700 disabled:opacity-40"
          >
            <IkonTambah className="size-3.5" />
            Tambah pilihan
          </button>

          <p className="mt-1.5 text-[0.75rem] leading-snug text-tinta-500">
            {pilihanBersih.length > 0
              ? "Pelanggan wajib memilih satu. Tambahan harga ditambahkan ke harga satuan saat dipesan."
              : "Isi minimal satu pilihan agar pelanggan ditanya saus/sambal/rasa."}
          </p>
        </div>

        {/* Rekomendasi juga bisa diatur dari dialog, supaya admin yang sudah
            membuka satu menu tidak perlu menutupnya untuk menandai bintang. */}
        <label className="mt-3 flex cursor-pointer items-center gap-2.5 rounded-[0.625rem] bg-bersih-50 p-2.5">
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

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onTutup}
            className="h-11 flex-1 rounded-[0.625rem] border border-bersih-200 text-[0.9375rem] font-bold text-tinta-700"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!sah || sibuk}
            onClick={() =>
              onSimpan({
                nama: nama.trim(),
                deskripsi: deskripsi.trim(),
                foto_url: fotoUrl.trim() || null,
                harga: angka,
                kategori_id: kategoriId ? Number(kategoriId) : null,
                // Selalu dikirim, termasuk array kosong: itulah caranya
                // menghapus semua pilihan dari sebuah menu.
                pilihan: pilihanBersih,
                rekomendasi,
                resep: resepMenu.filter((x) => x.resep_id > 0 && Number(x.jumlah) > 0).map((x) => ({ resep_id: x.resep_id, jumlah: Number(x.jumlah) })),
              })
            }
            className="tombol-utama h-11 flex-1 text-[0.9375rem]"
          >
            {sibuk ? "Menyimpan…" : "Simpan"}
          </button>
        </div>
        {resepCepatBuka && (
          <DialogResepCepat
            bahan={bahanMaster}
            onTutup={() => setResepCepatBuka(false)}
            onSelesai={(resepBaru) => {
              setDaftarResep((daftar) => [...daftar, resepBaru]);
              setResepMenu((daftar) => [...daftar, { resep_id: resepBaru.id, jumlah: "1" }]);
              setResepCepatBuka(false);
            }}
          />
        )}
      </div>
    </div>
  );
}

function DialogResepCepat({ bahan, onTutup, onSelesai }: {
  bahan: { id: number; nama: string; kategori: string; satuan: string; harga_satuan: number }[];
  onTutup: () => void;
  onSelesai: (resep: { id: number; nama: string; kategori: string; hpp: number; bahan: { nama: string; jumlah: number; satuan: string; subtotal: number }[] }) => void;
}) {
  const [nama, setNama] = useState("");
  const [kategori, setKategori] = useState("Utama");
  const [baris, setBaris] = useState<{ bahan_id: number; jumlah: string }[]>([{ bahan_id: bahan[0]?.id ?? 0, jumlah: "" }]);
  const [sibuk, setSibuk] = useState(false);
  const hpp = baris.reduce((sum, x) => sum + (Number(x.jumlah) || 0) * (bahan.find((b) => b.id === x.bahan_id)?.harga_satuan ?? 0), 0);
  const simpan = async () => {
    setSibuk(true);
    try {
      const res = await fetch("/api/order/resep", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aksi: "buat", nama, kategori, bahan: baris.map((x) => ({ bahan_id: x.bahan_id, jumlah: Number(x.jumlah) })) }) });
      const j = await res.json();
      if (!res.ok) { window.alert(j.pesan ?? "Resep gagal dibuat."); return; }
      onSelesai(j.data);
    } catch { window.alert("Koneksi terputus. Resep belum dibuat."); }
    finally { setSibuk(false); }
  };
  return <div className="fixed inset-0 z-[60] grid place-items-center bg-tinta-900/60 p-3"><section role="dialog" aria-modal="true" aria-label="Buat resep baru" className="max-h-[85dvh] w-full max-w-lg overflow-auto rounded-xl bg-white p-4 shadow-2xl">
    <h3 className="text-lg font-extrabold">Buat resep baru</h3>
    <div className="mt-3 grid grid-cols-2 gap-2"><label className="text-xs font-bold">Nama resep<input value={nama} onChange={(e) => setNama(e.target.value)} className="mt-1 h-10 w-full rounded border px-2" /></label><label className="text-xs font-bold">Kategori resep<input value={kategori} onChange={(e) => setKategori(e.target.value)} className="mt-1 h-10 w-full rounded border px-2" /></label></div>
    <div className="mt-3 grid gap-2">{baris.map((x, i) => <div key={i} className="grid grid-cols-[1fr_7rem_auto] gap-2"><select value={x.bahan_id} onChange={(e) => setBaris((v) => v.map((y, j) => j === i ? { ...y, bahan_id: Number(e.target.value) } : y))} className="h-10 min-w-0 rounded border px-2 text-xs"><option value={0}>Pilih bahan</option>{bahan.filter((b) => !baris.some((y, j) => j !== i && y.bahan_id === b.id)).map((b) => <option key={b.id} value={b.id}>{b.nama} · {b.kategori} · {b.satuan} · {rupiah(b.harga_satuan)}</option>)}</select><input type="number" min="0.001" step="0.001" value={x.jumlah} onChange={(e) => setBaris((v) => v.map((y, j) => j === i ? { ...y, jumlah: e.target.value } : y))} placeholder="Qty" className="h-10 rounded border px-2 text-xs" /><button onClick={() => setBaris((v) => v.filter((_, j) => j !== i))} className="text-xs text-sela-800">Hapus</button></div>)}</div>
    <button onClick={() => setBaris((v) => [...v, { bahan_id: bahan.find((b) => !v.some((x) => x.bahan_id === b.id))?.id ?? 0, jumlah: "" }])} disabled={baris.length >= bahan.length} className="mt-2 text-xs font-bold">+ Tambah bahan</button>
    <p className="mt-3 font-extrabold">HPP/porsi: {rupiah(hpp)}</p>
    <div className="mt-3 flex justify-end gap-2"><button onClick={onTutup} className="h-10 rounded border px-3">Batal</button><button disabled={sibuk || !nama.trim() || !baris.length} onClick={() => void simpan()} className="tombol-utama h-10 px-4 disabled:opacity-50">{sibuk ? "Menyimpan…" : "Buat dan tautkan"}</button></div>
  </section></div>;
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
