"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function LoginPelanggan({ meja }: { meja: string }) {
  const router = useRouter();
  const [whatsapp, setWhatsapp] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState("");

  async function masuk(e: FormEvent) {
    e.preventDefault();
    setSibuk(true);
    setPesan("");
    try {
      const res = await fetch("/api/order/auth/pelanggan/masuk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsapp }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.pesan ?? "Login belum dapat dilakukan.");
      router.refresh();
    } catch (e) {
      setPesan(e instanceof Error ? e.message : "Login belum dapat dilakukan.");
    } finally {
      setSibuk(false);
    }
  }

  return <main className="grid min-h-dvh place-items-center bg-cream-200 px-4 py-8">
    <section className="w-full max-w-md rounded-2xl border border-ink-900/10 bg-cream-50 p-5 shadow-sm sm:p-7">
      <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-forest-800">Nabawi Cafe &amp; Resto</p>
      <h1 className="mt-2 text-2xl font-extrabold text-ink-900">Masuk dengan WhatsApp</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-700">Masukkan nomor WhatsApp Anda untuk membuka menu{meja ? ` meja ${meja}` : ""} dan melihat riwayat pesanan pada nomor tersebut.</p>
      <form onSubmit={masuk} className="mt-5 space-y-4">
        <label className="block text-sm font-bold text-ink-800">Nomor WhatsApp
          <input required autoComplete="tel" inputMode="tel" value={whatsapp} onChange={e=>setWhatsapp(e.target.value)} placeholder="08xx atau +62..." className="mt-1 h-12 w-full rounded-xl border border-ink-900/15 bg-white px-3 text-base outline-none focus:border-forest-700" />
        </label>
        {pesan && <p role="status" className="rounded-lg bg-forest-900/5 px-3 py-2 text-sm text-ink-800">{pesan}</p>}
        <button disabled={sibuk} className="h-12 w-full rounded-xl bg-forest-800 px-4 font-extrabold text-white disabled:opacity-60">{sibuk ? "Memproses…" : "Lanjutkan"}</button>
      </form>
      <p className="mt-4 rounded-lg bg-amber-100 px-3 py-2 text-xs leading-relaxed text-ink-800">Login sementara belum memakai OTP. Siapa pun yang mengetahui suatu nomor dapat mencoba membuka riwayat pesanan nomor itu. Jangan gunakan untuk data sensitif sampai verifikasi WhatsApp aktif.</p>
    </section>
  </main>;
}
