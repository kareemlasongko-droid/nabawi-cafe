"use client";

/**
 * Sidebar portal staf — navbar samping yang berubah bentuk menurut layar.
 *
 * ── TIGA BENTUK, SATU KOMPONEN ────────────────────────────────────────
 *
 *   < 768px   RAIL 72px, hanya ikon + lencana. Tombol show/hide tetap
 *             tersedia; logo disembunyikan saat terbuka agar tombol muat.
 *
 *   ≥ 768px   SIDEBAR 232px dengan label dan tombol show/hide. Tablet
 *             punya ruang untuk label dan area konten yang lebih lebar.
 *
 *   ≥ 1280px  SIDEBAR 256px, area sentuh lebih lega.
 *
 * ── KENAPA BUKAN LACI GESER DI PONSEL ────────────────────────────────
 *
 * Laci butuh: tombol buka, latar gelap, tombol tutup, dan menangani
 * tombol kembali perangkat. Empat hal yang bisa salah, untuk menu berisi
 * empat tujuan. Rail ikon selalu terlihat, satu ketukan untuk berpindah,
 * dan tidak ada keadaan yang perlu ditutup.
 *
 * ── AKSESIBILITAS ────────────────────────────────────────────────────
 *
 * `<nav>` dengan `aria-label`, tiap tujuan `<a>` sungguhan (bukan
 * handler onClick) sehingga bisa dibuka di tab baru dan tetap bekerja
 * walau JS gagal. `aria-current="page"` menandai yang aktif.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ComponentType } from "react";
import { LogoNabawi } from "./LogoNabawi";

export type ItemSidebar = {
  kunci: string;
  label: string;
  /**
   * Tujuan navigasi. Salah satu:
   *
   *   · `onPilih` diisi → item dirender sebagai `<button>` yang memanggil
   *     `onPilih(kunci)`. Ini yang dipakai kasir: memilih LAYAR, bukan
   *     melompat ke anchor. `<button>` karena ia mengubah keadaan, bukan
   *     berpindah dokumen — dan pembaca layar mengumumkannya sebagai
   *     kontrol, bukan tautan.
   *   · `onPilih` kosong → `<Link href>`, untuk portal yang memang
   *     berpindah halaman.
   */
  href: string;
  Ikon: ComponentType<{ className?: string }>;
  /** Angka kecil di samping label. 0 = tidak ditampilkan. */
  lencana?: number;
  /** Warna lencana: "sela" untuk yang butuh tindakan, "netral" untuk hitungan. */
  warna?: "sela" | "netral";
};

export function Sidebar({
  judul,
  item,
  aktif,
  kaki,
  onPilih,
  terbuka = true,
  onToggle,
}: {
  /** Nama portal, tampil di atas. "Kasir", "Dapur & Bar", dst. */
  judul: string;
  item: ItemSidebar[];
  /** `kunci` tujuan yang sedang dibuka. */
  aktif: string;
  /** Bila diisi, item jadi tombol pemilih layar, bukan tautan. */
  onPilih?: (kunci: string) => void;
  /**
   * Bila `false`, sidebar menyusut jadi rel ikon saja di SEMUA lebar
   * layar. Tidak dihapus dari DOM dan tidak digeser keluar layar — rel
   * ikon tetap ada karena kasir masih harus bisa memilih layar lain
   * setelah menyembunyikannya. Tanpa rel, "sembunyikan" sama dengan
   * "keluar dari aplikasi".
   */
  terbuka?: boolean;
  /** Bila diisi, tombol lipat muncul. Bila tidak, lebar mengikuti layar. */
  onToggle?: () => void;
  /** Isi bagian bawah sidebar (mis. penanda mode demo). */
  kaki?: React.ReactNode;
}) {
  const router = useRouter();
  const [keluarSibuk, setKeluarSibuk] = useState(false);
  const [galatKeluar, setGalatKeluar] = useState("");

  async function keluar() {
    setKeluarSibuk(true);
    setGalatKeluar("");
    try {
      const res = await fetch("/api/order/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!res.ok) throw new Error("Sesi belum berhasil diakhiri. Coba lagi.");
      router.replace("/order/masuk");
      router.refresh();
    } catch (e) {
      setGalatKeluar(e instanceof Error ? e.message : "Sesi belum berhasil diakhiri. Coba lagi.");
    } finally {
      setKeluarSibuk(false);
    }
  }

  return (
    <nav
      id="navigasi-portal-staf"
      aria-label={`Navigasi ${judul}`}
      className={[
        "sticky top-0 z-30 flex h-dvh shrink-0 flex-col",
        "border-r border-cream-50/10 bg-forest-950 text-cream-50",
        /*
          Lebar bertingkat. `w-[4.5rem]` = 72px: cukup untuk ikon 24px,
          lencana, dan area sentuh 56px tanpa label terpotong.
        */
        terbuka ? "w-[4.5rem] md:w-[14.5rem] xl:w-64" : "w-[4.5rem]",
        "print:hidden",
      ].join(" ")}
    >
      {/*
        ── IDENTITAS: LOGO YANG SAMA DENGAN NAVBAR ──────────────────────

        Sebelumnya huruf "N" dalam kotak — monogram buatan sendiri.
        Alasannya waktu itu: logo asli memuat nama kafe di dalamnya,
        sehingga pada rel 72px ia "hanya tampak sebagai noda".

        Alasan itu tidak berlaku lagi karena dua hal. Pertama, logonya
        bulat dan dibaca sebagai merek bahkan dalam 28px — sama seperti
        favicon. Kedua, dan lebih penting: portal ini dipakai bergantian
        dengan aplikasi lain di perangkat yang sama, dan dua logo berbeda
        untuk satu kafe membuat staf ragu apakah mereka masih di sistem
        yang sama. Identitas harus persis sama di mana pun ia muncul.
      */}
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-cream-50/10 px-3 md:px-4">
        {/*
          ── LOGO DAN TOMBOL LIPAT ──────────────────────────────────────

          Di rel 72px, tombol show/hide tetap mudah dijangkau: logo hanya
          ditampilkan mulai md agar tombol muat saat layar sempit. Pada layar
          lebih lebar, logo, nama portal, dan tombol tampil bersama.
        */}
        {(terbuka || !onToggle) && (
          <div className={onToggle ? "hidden md:block" : "block"}>
            <LogoNabawi tema="gelap" ukuran={32} hanyaLogo label="Nabawi Cafe" />
          </div>
        )}
        {terbuka && (
          <div className="hidden min-w-0 flex-1 md:block">
            <p className="truncate text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-cream-50/60">
              Nabawi Cafe
            </p>
            <p className="truncate text-[0.9375rem] font-extrabold leading-tight">{judul}</p>
          </div>
        )}

        {/*
          ── TOMBOL LIPAT: IKON SAJA, DI KEPALA ────────────────────────

          Dulu tombol teks "Sembunyikan" di kaki. Dipindah ke kepala,
          sebaris dengan logo dan nama kafe, karena:

          1. Ia mengatur lebar sidebar — tempatnya di sidebar itu sendiri,
             bukan di kaki yang jarang dilewati mata saat kasir bekerja.
          2. Ikon saja: kata "Sembunyikan" panjang dan mendorong logo serta
             nama kafe keluar dari rel 72px. Panah panel samping sudah
             dibaca benar oleh siapa pun yang pernah memakainya.

          Ikonnya BERUBAH ARAH, bukan berputar: panah kiri = lipat, panah
          kanan = buka. Tombol yang hanya berputar 180° terbaca sebagai
          hiasan.

          Tombol show/hide tersedia di semua lebar. Di bawah 768px sidebar
          memakai rel 72px; mulai 768px, label dan nama portal ditampilkan.

          `aria-expanded` + `aria-controls` tetap ada — ikon tanpa teks
          tidak memberi tahu pembaca layar apakah sidebar sedang terbuka.
        */}
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={terbuka}
            aria-controls="navigasi-portal-staf"
            title={terbuka ? "Sembunyikan sidebar" : "Tampilkan sidebar"}
            className={[
              /*
                Satu ikon sidebar untuk kedua keadaan. Saat sidebar
                tertutup, latar dan cincin memberi isyarat bahwa tombol
                tetap bisa ditekan di rel 72px.
              */
              "relative shrink-0 text-cream-50/60 transition hover:text-cream-50",
              terbuka
                ? "ml-auto grid size-9 place-items-center rounded-[0.5rem] hover:bg-cream-50/10"
                : "grid size-10 place-items-center rounded-[0.625rem] bg-cream-50/10 ring-1 ring-inset ring-cream-50/15 hover:bg-cream-50/20",
            ].join(" ")}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="size-[1.125rem]"
            >
              <path d="M4 5.5h16M4 12h7M4 18.5h16" />
              {terbuka ? (
                <path d="M20.5 8.5 17 12l3.5 3.5" />
              ) : (
                <path d="M17 8.5 20.5 12 17 15.5" />
              )}
            </svg>
            <span className="sr-only">
              {terbuka ? "Sembunyikan sidebar" : "Tampilkan sidebar"}
            </span>
          </button>
        )}
      </div>

      {/* ── Tujuan ── */}
      <ul className="flex-1 space-y-1 overflow-y-auto p-2 md:p-3">
        {item.map(({ kunci, label, href, Ikon, lencana = 0, warna = "netral" }) => {
          const ini = kunci === aktif;
          return (
            <li key={kunci}>
              {(() => {
                const kelas = [
                  "relative flex w-full h-12 items-center gap-3 rounded-[0.625rem] px-3 transition md:h-11",
                  "justify-center md:justify-start",
                  ini
                    ? "bg-cream-50 text-forest-900 shadow-[0_4px_14px_-8px_rgba(0,0,0,0.6)]"
                    : "text-cream-50/75 hover:bg-cream-50/10 hover:text-cream-50 active:bg-cream-50/15",
                ].join(" ");
                const isi = (
                  <>
                    <Ikon className="size-[1.25rem] shrink-0" />
                    <span
                      className={[
                        "min-w-0 flex-1 truncate text-left text-[0.875rem] font-bold",
                        terbuka ? "hidden md:block" : "hidden",
                      ].join(" ")}
                    >
                      {label}
                    </span>
                    {lencana > 0 && (
                      <span
                        className={[
                          "shrink-0 rounded-full px-1.5 py-0.5 text-[0.6875rem] font-extrabold tabular-nums leading-none",
                          "md:static md:ml-auto",
                          ini
                            ? "bg-forest-900 text-cream-50"
                            : warna === "sela"
                              ? "bg-sela-500 text-forest-950"
                              : "bg-cream-50/20 text-cream-50",
                          "absolute right-1.5 top-1.5 md:relative md:right-auto md:top-auto",
                        ].join(" ")}
                        aria-label={`${lencana} ${label}`}
                      >
                        {lencana > 99 ? "99+" : lencana}
                      </span>
                    )}
                  </>
                );
                return onPilih ? (
                  <button
                    type="button"
                    onClick={() => onPilih(kunci)}
                    aria-current={ini ? "page" : undefined}
                    className={kelas}
                  >
                    {isi}
                  </button>
                ) : (
                  <Link href={href} aria-current={ini ? "page" : undefined} className={kelas}>
                    {isi}
                  </Link>
                );
              })()}
            </li>
          );
        })}
      </ul>

      <div className="shrink-0 border-t border-cream-50/10 p-2 md:p-3">
        {galatKeluar && <p role="alert" className="mb-2 text-center text-[0.6875rem] leading-snug text-sela-200 md:text-left">{galatKeluar}</p>}
        <button
          type="button"
          onClick={keluar}
          disabled={keluarSibuk}
          title={keluarSibuk ? "Sedang keluar…" : "Keluar"}
          className="flex h-11 w-full items-center justify-center gap-3 rounded-[0.625rem] text-cream-50/75 transition hover:bg-cream-50/10 hover:text-cream-50 disabled:opacity-50 md:justify-start md:px-3"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-5 shrink-0">
            <path d="M10 17l5-5-5-5M15 12H3" />
            <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
          </svg>
          <span className={terbuka ? "hidden text-sm font-bold md:block" : "hidden"}>{keluarSibuk ? "Keluar…" : "Keluar"}</span>
          <span className="sr-only">{keluarSibuk ? "Sedang keluar" : "Keluar dari akun"}</span>
        </button>
      </div>
    </nav>
  );
}
