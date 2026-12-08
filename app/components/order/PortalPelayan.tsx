"use client";

/**
 * Portal pelayan — HP atau tablet kecil, dipakai sambil bergerak.
 *
 * KEPUTUSAN DESAIN
 *
 * 1. Satu kolom, dua tab. Tidak ada tabel dan tidak ada input teks (PRD
 *    bagian 10). Pelayan berdiri, sering satu tangan memegang nampan.
 *
 * 2. Baris terpenting ada di atas dan berukuran besar: nomor meja. Nama
 *    pemesan di bawahnya, karena kadang tidak diisi.
 *
 * 3. Tombol "Sudah diantar" mengisi seluruh lebar baris. Baris adalah
 *    tombolnya — tidak perlu membidik kotak kecil.
 *
 * 4. Yang paling lama menunggu diberi tanda di kiri (garis tebal) dan
 *    disebut waktunya. Tanpa itu, pelayan mengantar yang paling baru
 *    karena berada paling atas.
 *
 * 5. Getar + bunyi untuk pesanan yang baru siap (W-05). Getar
 *    dipakai lebih dulu karena pelayan sering menyimpan HP di saku.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { sejak } from "@/app/lib/order/tipe";
import { IkonCentang, IkonSegar } from "./IkonDapur";
import { IkonMeja } from "./Ikon";
import { LogoNabawi } from "./LogoNabawi";
import { TombolKepala } from "./TombolKepala";
import { IkonSuara, IkonMatikanSuara } from "./Ikon";
import { BilahKoneksi } from "./BilahKoneksi";

type Siap = {
  id: number;
  nomor: string;
  meja_nomor: string;
  nama_pemesan: string | null;
  created_at: string;
  siap_at: string | null;
  items: { id: number; nama_saat_pesan: string; jumlah: number }[];
};

export function PortalPelayan() {
  const router = useRouter();
  const [keluarSibuk, setKeluarSibuk] = useState(false);
  const [siap, setSiap] = useState<Siap[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [berhasilPada, setBerhasilPada] = useState<number | null>(null);
  const [memuatUlang, setMemuatUlang] = useState(false);
  const [sekarang, setSekarang] = useState(() => Date.now());
  const [suara, setSuara] = useState(true);
  const jumlahLalu = useRef(0);

  const muat = useCallback(async () => {
    try {
      const res = await fetch("/api/order/pelayan", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) {
        setGalat(j.pesan ?? "Gagal memuat daftar.");
        return;
      }
      setGalat("");
      setBerhasilPada(Date.now());
      setSiap(j.siap ?? []);
    } catch {
      setGalat("Koneksi terputus. Daftar tidak diperbarui.");
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    muat();
    /*
      Melambat 4 dtk → 12 dtk saat galat. Pelayan berjalan keliling
      restoran dengan sinyal naik-turun; menembak server 15 kali per menit
      dari setiap ponsel pelayan saat jaringan bermasalah tidak membuat
      daftar lebih cepat pulih. Bilah peringatan memberi tombol "Muat
      ulang" untuk pemulihan seketika.
    */
    const t = setInterval(muat, galat ? 12000 : 4000);
    const jam = setInterval(() => setSekarang(Date.now()), 15000);
    return () => {
      clearInterval(t);
      clearInterval(jam);
    };
  }, [muat, galat]);

  // Notifikasi: getar dulu (HP di saku), lalu bunyi.
  useEffect(() => {
    if (jumlahLalu.current > 0 && siap.length > jumlahLalu.current) {
      navigator.vibrate?.([120, 60, 120]);
      if (suara) {
        bunyi(980, 0.14);
        setTimeout(() => bunyi(980, 0.14), 170);
      }
    }
    jumlahLalu.current = siap.length;
  }, [siap, suara]);

  /** Umur data terakhir, dihitung ulang tiap `sekarang` berdetak. */
  const umurData =
    berhasilPada === null ? null : Math.max(0, Math.floor((sekarang - berhasilPada) / 1000));

  async function muatUlangManual() {
    setMemuatUlang(true);
    try {
      await muat();
    } finally {
      setMemuatUlang(false);
    }
  }

  async function keluar() {
    setKeluarSibuk(true);
    try {
      const res = await fetch("/api/order/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!res.ok) throw new Error("Logout belum berhasil. Coba lagi.");
      router.replace("/order/masuk");
      router.refresh();
    } catch {
      setGalat("Logout belum berhasil. Coba lagi.");
    } finally {
      setKeluarSibuk(false);
    }
  }

  async function sudahDiantar(id: number) {
    // Optimistis: baris langsung hilang, lalu disinkronkan. Pelayan sedang
    // berjalan; menunggu jaringan sebelum menghilangkan baris membuatnya
    // menekan dua kali.
    setSiap((s) => s.filter((x) => x.id !== id));
    await fetch("/api/order/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ke: "diantar", oleh: "pelayan" }),
    }).catch(() => {});
    muat();
  }

  const urutSiap = useMemo(
    () =>
      [...siap].sort(
        (a, b) =>
          new Date(a.siap_at ?? a.created_at).getTime() -
          new Date(b.siap_at ?? b.created_at).getTime()
      ),
    [siap]
  );

  return (
    <div className="min-h-dvh bg-bersih-50 pb-6">
      <header className="sticky top-0 z-30 border-b border-bersih-200 bg-bersih-0/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[34rem] items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex min-w-0 items-center">
            <LogoNabawi
              ukuran={28}
              layar="Pelayan"
              keterangan={galat || `${urutSiap.length} siap diantar`}
              keteranganPonsel={galat ? "!" : `${urutSiap.length} siap`}
            />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <TombolKepala
              onClick={() => void muatUlangManual()}
              ikon={<IkonSegar className={`size-4 ${memuatUlang ? "animate-spin" : ""}`} />}
              label="Segarkan"
              judul="Muat ulang daftar pesanan"
              hanyaIkon
              className="size-11 justify-center px-0"
            />
            <TombolKepala
              onClick={() => setSuara((s) => !s)}
              aktif={suara}
              ikon={suara ? <IkonSuara className="size-4" /> : <IkonMatikanSuara className="size-4" />}
              label="Bunyi"
              judul={suara ? "Matikan notifikasi bunyi" : "Nyalakan notifikasi bunyi"}
              hanyaIkon
              className="size-11 justify-center px-0"
            />
            <button
              type="button"
              onClick={keluar}
              disabled={keluarSibuk}
              title="Keluar dari akun"
              aria-label="Keluar dari akun pelayan"
              className="flex h-11 items-center gap-1.5 rounded-[0.625rem] border border-bersih-200 bg-bersih-0 px-3 text-xs font-bold text-tinta-700 transition hover:bg-bersih-100 disabled:opacity-50"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
                <path d="M10 17l5-5-5-5M15 12H3" />
                <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
              </svg>
              <span>{keluarSibuk ? "Keluar…" : "Keluar"}</span>
            </button>
          </div>
        </div>
      </header>

      <BilahKoneksi
        galat={galat}
        tema="terang"
        sejakBerhasil={umurData}
        onMuatUlang={muatUlangManual}
        sibuk={memuatUlang}
      />

      <main className="mx-auto max-w-[34rem] px-4 pt-5">
        {memuat ? (
          <div className="space-y-3" aria-busy="true" aria-label="Memuat antrean antar">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-40 animate-pulse rounded-2xl border border-bersih-200 bg-bersih-0"
              />
            ))}
          </div>
        ) : urutSiap.length === 0 ? (
        <Kosong
          judul="Belum ada pesanan siap antar"
          isi="Pesanan yang sudah selesai disiapkan dapur akan muncul otomatis di sini."
        />
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h1 className="flex items-center gap-2 text-base font-extrabold tracking-[-0.01em] text-tinta-900">
              Antrean antar
              <span className="rounded-full bg-forest-900 px-2.5 py-0.5 text-xs font-bold tabular-nums text-cream-50">
                {urutSiap.length}
              </span>
            </h1>
            <p className="text-xs font-medium text-tinta-500">Paling lama di atas</p>
          </div>

          <ul className="space-y-3">
            {urutSiap.map((p, i) => {
              const menit = Math.floor(
                (sekarang - new Date(p.siap_at ?? p.created_at).getTime()) / 60000
              );
              const terlama = i === 0 && menit >= 5;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => sudahDiantar(p.id)}
                    className={[
                      "group flex w-full flex-col gap-3 rounded-2xl border p-4 text-left transition active:scale-[0.99]",
                      terlama
                        ? "border-sela-300 bg-sela-50/40"
                        : "border-bersih-200 bg-bersih-0 hover:border-bersih-300",
                    ].join(" ")}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 text-lg font-extrabold tracking-[-0.02em] text-forest-950">
                            <IkonMeja className="size-4 text-forest-700" />
                            Meja {p.meja_nomor}
                          </span>
                          <span className="font-mono text-xs font-semibold text-tinta-400">
                            #{p.nomor}
                          </span>
                        </span>
                        {p.nama_pemesan && (
                          <span className="mt-0.5 block truncate text-xs font-semibold text-tinta-600">
                            Atas nama {p.nama_pemesan}
                          </span>
                        )}
                      </span>

                      <span
                        className={[
                          "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums",
                          terlama
                            ? "bg-sela-700 text-white"
                            : "bg-bersih-100 text-tinta-700",
                        ].join(" ")}
                      >
                        {terlama && <span className="size-1.5 rounded-full bg-white" aria-hidden="true" />}
                        {terlama ? `Prioritas · ${sejak(p.siap_at ?? p.created_at, sekarang)}` : sejak(p.siap_at ?? p.created_at, sekarang)}
                      </span>
                    </span>

                    <span className="block space-y-1 border-t border-bersih-100 pt-2.5">
                      {p.items.length > 0 ? (
                        p.items.map((x) => (
                          <span key={x.id} className="flex items-baseline gap-2 text-sm text-tinta-800">
                            <span className="shrink-0 font-bold tabular-nums text-forest-800">
                              {x.jumlah}×
                            </span>
                            <span className="font-medium">{x.nama_saat_pesan}</span>
                          </span>
                        ))
                      ) : (
                        <span className="text-sm font-medium text-tinta-600">Pesanan #{p.nomor}</span>
                      )}
                    </span>

                    <span className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-forest-900 px-3 py-2 text-sm font-extrabold text-cream-50 transition-colors group-hover:bg-forest-800">
                      <IkonCentang className="size-[1.125rem]" />
                      Sudah diantar
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      </main>

      <p className="mx-auto mt-6 max-w-[34rem] px-4 text-center text-xs leading-relaxed text-tinta-500">
        Ketuk kartu pesanan setelah seluruh hidangan diserahkan ke meja tamu.
      </p>
    </div>
  );
}

function Kosong({ judul, isi }: { judul: string; isi: string }) {
  return (
    <div className="rounded-[0.875rem] border border-dashed border-bersih-300 bg-bersih-0 px-4 py-12 text-center">
      <p className="text-[0.9375rem] font-extrabold text-tinta-900">{judul}</p>
      <p className="mx-auto mt-1.5 max-w-[18rem] text-[0.8125rem] leading-relaxed text-tinta-500">{isi}</p>
    </div>
  );
}

function bunyi(frek: number, durasi: number) {
  try {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = frek;
    o.type = "sine";
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durasi);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + durasi + 0.02);
  } catch {
    /* abaikan */
  }
}
