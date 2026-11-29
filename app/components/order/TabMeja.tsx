"use client";

/** Kelola label meja dan QR yang mengarah ke label tersebut. */
import { useEffect, useState } from "react";
import type { Meja } from "@/app/lib/order/tipe";
import { GambarQr } from "./GambarQr";

export function TabMeja({ meja }: { meja: Meja[] }) {
  const [dasar, setDasar] = useState<string | null>(null);
  const [daftarMeja, setDaftarMeja] = useState(meja);
  const [drafNama, setDrafNama] = useState<Record<number, string>>({});
  const [sibukId, setSibukId] = useState<number | null>(null);
  const [pesan, setPesan] = useState("");

  useEffect(() => {
    setDasar(window.location.origin);
  }, []);

  useEffect(() => {
    setDaftarMeja(meja);
  }, [meja]);

  async function simpanNama(m: Meja) {
    const nomor = (drafNama[m.id] ?? m.nomor).trim();
    if (!nomor || nomor.length > 40) {
      setPesan("Nama meja wajib diisi dan maksimal 40 karakter.");
      return;
    }
    if (daftarMeja.some((x) => x.id !== m.id && x.nomor.toLocaleLowerCase("id-ID") === nomor.toLocaleLowerCase("id-ID"))) {
      setPesan("Nama meja itu sudah dipakai meja lain.");
      return;
    }
    if (nomor === m.nomor) return;

    setSibukId(m.id);
    setPesan("");
    try {
      const res = await fetch("/api/order/meja", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: m.id, nomor }),
      });
      const j = await res.json();
      if (!res.ok) {
        setPesan(j.pesan ?? "Nama meja gagal disimpan.");
        return;
      }
      setDaftarMeja((daftar) => daftar.map((x) => (x.id === m.id ? { ...x, nomor } : x)));
      setDrafNama((draf) => ({ ...draf, [m.id]: nomor }));
      setPesan(`Nama meja disimpan. QR untuk ${nomor} sudah diperbarui; cetak ulang label QR.`);
    } catch {
      setPesan("Koneksi terputus. Nama meja belum tersimpan.");
    } finally {
      setSibukId(null);
    }
  }

  const jumlah = daftarMeja.length;

  return (
    <section className="mx-auto max-w-[64rem] px-4 py-4 sm:px-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[1.0625rem] font-extrabold text-tinta-900">Meja &amp; QR</h2>
          <p className="mt-0.5 text-[0.8125rem] leading-snug text-tinta-500">
            {jumlah} meja. Ubah nama meja lalu simpan; QR akan mengikuti nama baru.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          disabled={!dasar}
          className="tombol-utama h-10 px-4 text-[0.8125rem] disabled:opacity-40 print:hidden"
        >
          Cetak semua QR
        </button>
      </div>

      <p className="mb-4 rounded-[0.625rem] border border-bersih-200 bg-cream-50 px-3 py-2 text-[0.6875rem] leading-snug text-tinta-500 print:hidden">
        Setiap kartu berisi QR untuk satu meja. Setelah nama meja diubah, cetak ulang QR dan ganti label yang lama.
      </p>

      {pesan && (
        <p role="status" className="mb-3 rounded-[0.625rem] bg-daun-100 px-3 py-2 text-[0.75rem] font-semibold text-forest-900 print:hidden">
          {pesan}
        </p>
      )}

      {jumlah === 0 ? (
        <div className="rounded-[0.875rem] border border-dashed border-bersih-300 bg-cream-100/60 px-4 py-10 text-center">
          <p className="text-[0.9375rem] font-semibold text-tinta-500">Belum ada meja.</p>
          <p className="mt-1 text-[0.8125rem] text-tinta-500">Tambahkan meja di database, lalu muat ulang halaman ini.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {daftarMeja.map((m) => {
            const nama = drafNama[m.id] ?? m.nomor;
            const teks = dasar ? `${dasar}/order?meja=${encodeURIComponent(m.nomor)}` : "";
            return (
              <li
                key={m.id}
                className="flex min-w-0 flex-col items-center rounded-[0.875rem] border border-bersih-200 bg-bersih-0 px-3 py-3 text-center shadow-[0_1px_2px_rgb(22_19_15/0.04)] break-inside-avoid print:border-bersih-300 print:shadow-none"
              >
                <label className="w-full text-left text-[0.6875rem] font-bold text-tinta-500 print:hidden">
                  Nama meja
                  <input
                    type="text"
                    value={nama}
                    maxLength={40}
                    onChange={(e) => setDrafNama((draf) => ({ ...draf, [m.id]: e.target.value }))}
                    disabled={sibukId === m.id}
                    className="mt-1 h-10 w-full rounded-[0.5rem] border border-bersih-200 bg-cream-50 px-2 text-[0.875rem] font-bold text-tinta-900 outline-none focus:border-forest-700 disabled:opacity-50"
                  />
                </label>
                <p className="hidden text-[1.0625rem] font-extrabold leading-none text-forest-900 print:block">
                  Meja {m.nomor}
                </p>
                <button
                  type="button"
                  onClick={() => void simpanNama(m)}
                  disabled={sibukId === m.id || nama.trim() === m.nomor}
                  className="mt-2 h-9 w-full rounded-[0.5rem] border border-bersih-200 text-[0.6875rem] font-bold text-tinta-700 hover:bg-bersih-100 disabled:opacity-40 print:hidden"
                >
                  {sibukId === m.id ? "Menyimpan…" : "Simpan nama"}
                </button>

                <div className="my-2">
                  {dasar ? (
                    <GambarQr teks={teks} ukuran={132} label={`QR untuk meja ${m.nomor}`} />
                  ) : (
                    <div className="size-[132px] rounded-[0.5rem] bg-bersih-100" />
                  )}
                </div>
                <p className="text-[0.625rem] leading-tight text-tinta-500">Pindai untuk memesan</p>
                <p className="mt-1 text-[0.625rem] text-tinta-500">
                  {m.kapasitas} kursi · {m.aktif ? "aktif" : "nonaktif"}
                </p>
                {teks && (
                  <p className="mt-1 w-full break-all font-mono text-[0.5625rem] leading-tight text-tinta-500/80 print:hidden">
                    {teks}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
