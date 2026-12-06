"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { LogoNabawi } from "./LogoNabawi";
import { IkonAkun, IkonBeranda, IkonPesanan } from "./Ikon";
import { rupiah } from "@/app/lib/order/tipe";

const KUNCI_SESI = "nabawi-sesi-order";

type Pesanan = {
  id: number;
  sesi_id: string;
  nomor: string;
  status: string;
  created_at: string;
  total_item: number;
  status_bayar: string;
  total?: number | null;
};

const STATUS_SELESAI_BAYAR = ["kedaluwarsa", "gagal", "dikembalikan"];
const STATUS_SELESAI_PESANAN = ["diantar", "ditolak", "dibatalkan"];

function pesananAktif(p: Pesanan) {
  return p.status_bayar !== "lunas"
    ? !STATUS_SELESAI_BAYAR.includes(p.status_bayar)
    : !STATUS_SELESAI_PESANAN.includes(p.status);
}

function labelStatus(p: Pesanan) {
  if (p.status_bayar === "menunggu") return "Menunggu pembayaran";
  if (p.status_bayar === "kedaluwarsa") return "Pembayaran kedaluwarsa";
  if (p.status_bayar === "gagal") return "Pembayaran gagal";
  if (p.status_bayar === "dikembalikan") return "Dana dikembalikan";
  const label: Record<string, string> = {
    menunggu_konfirmasi: "Menunggu kasir",
    diterima: "Diterima kasir",
    diproses: "Sedang disiapkan",
    siap: "Siap diantar",
    diantar: "Selesai diantar",
    ditolak: "Ditolak",
    dibatalkan: "Dibatalkan",
  };
  return label[p.status] ?? p.status;
}

function tanggal(dibuatAt: string) {
  const date = new Date(dibuatAt);
  if (Number.isNaN(date.getTime())) return "Waktu tidak tersedia";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function ProfilPelanggan({ meja }: { meja: string }) {
  const [pesanan, setPesanan] = useState<Pesanan[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const hrefMenu = `/order${meja ? `?meja=${encodeURIComponent(meja)}` : ""}`;

  const muatPesanan = useCallback(async () => {
    let sesi = "";
    try {
      sesi = localStorage.getItem(KUNCI_SESI) ?? "";
    } catch {
      sesi = "";
    }
    if (!sesi) {
      setPesanan([]);
      setMemuat(false);
      return;
    }
    try {
      const res = await fetch(`/api/order/pesanan?sesi=${encodeURIComponent(sesi)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.pesan ?? "Riwayat belum bisa dimuat.");
      setPesanan(Array.isArray(data.pesanan) ? data.pesanan : []);
      setGalat("");
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Riwayat belum bisa dimuat.");
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    void muatPesanan();
    const timer = window.setInterval(() => void muatPesanan(), 15_000);
    return () => window.clearInterval(timer);
  }, [muatPesanan]);

  const aktif = useMemo(() => pesanan.filter(pesananAktif), [pesanan]);
  const riwayat = useMemo(() => pesanan.filter((p) => !pesananAktif(p)), [pesanan]);

  return (
    <div className="min-h-dvh bg-cream-50 text-tinta-900">
      <header className="sticky top-0 z-30 border-b border-bersih-200/80 bg-cream-50/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[45rem] items-center justify-between gap-3 px-4 py-2.5">
          <LogoNabawi ukuran={28} setinggiKontrol ringkas label="Nabawi Cafe & Resto" />
          <a
            href={hrefMenu}
            className="inline-flex h-11 items-center rounded-[0.625rem] border border-bersih-200 bg-bersih-0 px-3.5 text-[0.8125rem] font-bold text-forest-900 transition hover:bg-bersih-100"
          >
            Kembali ke menu
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[45rem] px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-4">
        <section className="rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-5 shadow-[0_1px_2px_rgb(22_19_15/0.04)] sm:p-6">
          <p className="text-[0.75rem] font-bold uppercase tracking-[0.12em] text-forest-700">
            Pesanan perangkat ini
          </p>
          <h1 className="mt-1 text-[1.375rem] font-extrabold leading-tight text-forest-900">
            Riwayat saya
          </h1>
          <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-tinta-500">
            Menampilkan pesanan yang dibuat dari browser ini tanpa perlu login atau kode OTP.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-daun-100 px-3 py-1.5 text-[0.8125rem] font-bold text-forest-900">
              {pesanan.length} pesanan terbaru
            </span>
            <span className="rounded-full border border-sela-200 bg-sela-50 px-3 py-1.5 text-[0.8125rem] font-bold text-sela-800">
              {aktif.length} sedang berjalan
            </span>
          </div>
        </section>

        {galat && (
          <p
            role="alert"
            className="mt-4 rounded-[0.75rem] border border-sela-200 bg-sela-50 px-4 py-3 text-[0.8125rem] font-semibold text-sela-800"
          >
            {galat}
          </p>
        )}

        <section
          className="mt-4 rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-5 shadow-[0_1px_2px_rgb(22_19_15/0.04)] sm:p-6"
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[0.75rem] font-bold uppercase tracking-[0.12em] text-forest-700">
                Pesanan
              </p>
              <h2 className="mt-0.5 text-[1.125rem] font-extrabold text-tinta-900">Sedang berjalan</h2>
            </div>
            <button
              type="button"
              onClick={() => void muatPesanan()}
              className="tombol-tenang h-11 px-4 text-[0.8125rem]"
            >
              Segarkan
            </button>
          </div>
          {memuat ? (
            <p className="mt-4 text-[0.8125rem] text-tinta-500">Memuat pesanan…</p>
          ) : aktif.length === 0 ? (
            <p className="mt-4 rounded-[0.75rem] bg-bersih-100 p-4 text-[0.8125rem] text-tinta-700">
              Tidak ada pesanan yang sedang berjalan.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {aktif.map((p) => (
                <KartuPesanan key={p.id} pesanan={p} />
              ))}
            </div>
          )}
        </section>

        <section
          className="mt-4 rounded-[0.875rem] border border-bersih-200 bg-bersih-0 p-5 shadow-[0_1px_2px_rgb(22_19_15/0.04)] sm:p-6"
          id="riwayat"
        >
          <p className="text-[0.75rem] font-bold uppercase tracking-[0.12em] text-forest-700">
            Arsip
          </p>
          <h2 className="mt-0.5 text-[1.125rem] font-extrabold text-tinta-900">Riwayat pesanan</h2>
          {memuat ? (
            <p className="mt-4 text-[0.8125rem] text-tinta-500">Memuat riwayat…</p>
          ) : riwayat.length === 0 ? (
            <p className="mt-4 rounded-[0.75rem] bg-bersih-100 p-4 text-[0.8125rem] text-tinta-700">
              Belum ada riwayat pesanan pada perangkat ini.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {riwayat.map((p) => (
                <KartuPesanan key={p.id} pesanan={p} />
              ))}
            </div>
          )}
          {!memuat && pesanan.length >= 40 && (
            <p className="mt-3 text-[0.75rem] text-tinta-500">
              Yang ditampilkan adalah 40 pesanan terbaru.
            </p>
          )}
        </section>
      </main>

      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-bersih-200 bg-cream-50/95 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1 backdrop-blur-md print:hidden"
      >
        <ul className="mx-auto flex max-w-[45rem] items-stretch justify-around px-2">
          <li className="flex-1">
            <a
              href={hrefMenu}
              className="flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-[0.625rem] py-1.5 text-[0.6875rem] font-bold text-tinta-500 transition hover:text-forest-900"
            >
              <IkonBeranda className="size-5 opacity-75" />
              Beranda
            </a>
          </li>
          <li className="flex-1">
            <a
              href="#riwayat"
              className="flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-[0.625rem] py-1.5 text-[0.6875rem] font-bold text-tinta-500 transition hover:text-forest-900"
            >
              <IkonPesanan className="size-5 opacity-75" />
              Pesanan
            </a>
          </li>
          <li className="flex-1">
            <span
              aria-current="page"
              className="flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-[0.625rem] py-1.5 text-[0.6875rem] font-bold text-forest-900"
            >
              <IkonAkun className="size-5" />
              Akun
            </span>
          </li>
        </ul>
      </nav>
    </div>
  );
}

function KartuPesanan({ pesanan: p }: { pesanan: Pesanan }) {
  return (
    <article className="rounded-[0.75rem] border border-bersih-200 bg-bersih-50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[0.9375rem] font-extrabold text-tinta-900">{labelStatus(p)}</p>
          <p className="mt-1 text-[0.75rem] text-tinta-500">{tanggal(p.created_at)}</p>
        </div>
        <span className="rounded-[0.5rem] border border-bersih-200 bg-bersih-0 px-2 py-1 font-mono text-[0.75rem] font-semibold text-tinta-700">
          {p.nomor}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.8125rem] text-tinta-700">
        <span>{p.total_item} item</span>
        {typeof p.total === "number" && (
          <span className="font-extrabold tabular-nums text-tinta-900">{rupiah(p.total)}</span>
        )}
      </div>
      <a
        href={`/order/invoice/${p.id}?sesi=${encodeURIComponent(p.sesi_id)}`}
        className="mt-2 inline-flex min-h-11 items-center rounded-lg text-[0.8125rem] font-bold text-forest-700 underline underline-offset-4"
      >
        Lihat invoice
      </a>
    </article>
  );
}
