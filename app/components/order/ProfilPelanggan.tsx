"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LogoNabawi } from "./LogoNabawi";
import { rupiah } from "@/app/lib/order/tipe";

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

export function ProfilPelanggan({ whatsapp, meja }: { whatsapp: string; meja: string }) {
  const router = useRouter();
  const [pesanan, setPesanan] = useState<Pesanan[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [keluar, setKeluar] = useState(false);
  const hrefMenu = `/order${meja ? `?meja=${encodeURIComponent(meja)}` : ""}`;

  const muatPesanan = useCallback(async () => {
    try {
      const res = await fetch("/api/order/pesanan", { cache: "no-store" });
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

  async function logout() {
    setKeluar(true);
    setGalat("");
    try {
      const res = await fetch("/api/order/auth/pelanggan/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.pesan ?? "Belum bisa keluar. Coba lagi.");
      router.refresh();
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Belum bisa keluar. Coba lagi.");
    } finally {
      setKeluar(false);
    }
  }

  return (
    <main className="min-h-dvh bg-cream-200 px-4 pb-24 pt-4 text-ink-900">
      <div className="mx-auto w-full max-w-2xl">
        <header className="flex items-center justify-between gap-3 rounded-2xl border border-ink-900/10 bg-cream-50 px-4 py-3 shadow-sm">
          <LogoNabawi ukuran={34} ringkas label="Nabawi Cafe & Resto" />
          <a href={hrefMenu} className="rounded-xl border border-ink-900/15 px-3 py-2 text-sm font-bold text-forest-900">
            Kembali ke menu
          </a>
        </header>

        <section className="mt-4 rounded-2xl border border-ink-900/10 bg-cream-50 p-5 shadow-sm sm:p-6">
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-forest-800">Akun pelanggan</p>
          <h1 className="mt-1 text-2xl font-extrabold">Profil saya</h1>
          <div className="mt-4 rounded-xl bg-cream-200/70 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-600">Nomor WhatsApp</p>
            <p className="mt-1 text-lg font-extrabold" dir="ltr">{whatsapp}</p>
          </div>
          <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-ink-800">
            Login pelanggan sementara belum memakai OTP. Nomor ini belum diverifikasi; orang lain yang mengetahui nomornya mungkin dapat mencoba melihat riwayatnya.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-forest-900/10 px-3 py-1.5 text-sm font-bold text-forest-900">{pesanan.length} pesanan terbaru</span>
            <span className="rounded-full bg-forest-900/10 px-3 py-1.5 text-sm font-bold text-forest-900">{aktif.length} sedang berjalan</span>
          </div>
        </section>

        {galat && <p role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">{galat}</p>}

        <section className="mt-4 rounded-2xl border border-ink-900/10 bg-cream-50 p-5 shadow-sm sm:p-6" aria-live="polite">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-forest-800">Pesanan</p>
              <h2 className="mt-1 text-xl font-extrabold">Sedang berjalan</h2>
            </div>
            <button type="button" onClick={() => void muatPesanan()} className="rounded-lg border border-ink-900/15 px-3 py-2 text-sm font-bold text-forest-900">Segarkan</button>
          </div>
          {memuat ? <p className="mt-4 text-sm text-ink-600">Memuat pesanan…</p> : aktif.length === 0 ? <p className="mt-4 rounded-xl bg-cream-200/70 p-4 text-sm text-ink-700">Tidak ada pesanan yang sedang berjalan.</p> : <div className="mt-4 space-y-3">{aktif.map((p) => <KartuPesanan key={p.id} pesanan={p} />)}</div>}
        </section>

        <section className="mt-4 rounded-2xl border border-ink-900/10 bg-cream-50 p-5 shadow-sm sm:p-6" id="riwayat">
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-forest-800">Arsip</p>
          <h2 className="mt-1 text-xl font-extrabold">Riwayat pesanan</h2>
          {memuat ? <p className="mt-4 text-sm text-ink-600">Memuat riwayat…</p> : riwayat.length === 0 ? <p className="mt-4 rounded-xl bg-cream-200/70 p-4 text-sm text-ink-700">Belum ada riwayat pesanan pada nomor ini.</p> : <div className="mt-4 space-y-3">{riwayat.map((p) => <KartuPesanan key={p.id} pesanan={p} />)}</div>}
          {!memuat && pesanan.length >= 40 && <p className="mt-3 text-xs text-ink-600">Yang ditampilkan adalah 40 pesanan terbaru.</p>}
        </section>

        <section className="mt-4 rounded-2xl border border-ink-900/10 bg-cream-50 p-5 shadow-sm">
          <h2 className="font-extrabold">Akses akun</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-700">Keluar akan menghapus sesi login dari browser ini. Pesanan tetap tersimpan dan dapat dilihat lagi dengan memasukkan nomor yang sama.</p>
          <button type="button" onClick={logout} disabled={keluar} className="mt-4 h-11 w-full rounded-xl border border-red-300 bg-red-50 px-4 font-extrabold text-red-900 disabled:opacity-60">{keluar ? "Keluar…" : "Keluar dari akun"}</button>
        </section>
      </div>
    </main>
  );
}

function KartuPesanan({ pesanan: p }: { pesanan: Pesanan }) {
  return (
    <article className="rounded-xl border border-ink-900/10 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-extrabold">{labelStatus(p)}</p>
          <p className="mt-1 text-xs text-ink-600">{tanggal(p.created_at)}</p>
        </div>
        <span className="rounded-lg bg-cream-200 px-2 py-1 font-mono text-xs text-ink-700">{p.nomor}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-700">
        <span>{p.total_item} item</span>
        {typeof p.total === "number" && <span className="font-bold">{rupiah(p.total)}</span>}
      </div>
      <a href={`/order/invoice/${p.id}?sesi=${encodeURIComponent(p.sesi_id)}`} className="mt-3 inline-flex min-h-10 items-center rounded-lg font-bold text-forest-800 underline underline-offset-2">
        Lihat invoice
      </a>
    </article>
  );
}
