"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function LoginPelanggan({ meja }: { meja: string }) {
  const router = useRouter();
  const [whatsapp, setWhatsapp] = useState("");
  const [kode, setKode] = useState("");
  const [kodeTerkirim, setKodeTerkirim] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState("");

  async function kirimUlang() {
    setSibuk(true);
    setPesan("");
    try {
      const res = await fetch("/api/order/auth/pelanggan/kirim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsapp }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.pesan ?? "Kode belum dapat dikirim. Coba lagi nanti.");
      setPesan(j.pesan ?? "Kode verifikasi baru dikirim ke WhatsApp Anda.");
    } catch (e) {
      setPesan(e instanceof Error ? e.message : "Kode belum dapat dikirim. Coba lagi nanti.");
    } finally {
      setSibuk(false);
    }
  }

  async function lanjutkan(e: FormEvent) {
    e.preventDefault();
    setSibuk(true);
    setPesan("");
    try {
      const endpoint = kodeTerkirim
        ? "/api/order/auth/pelanggan/verifikasi"
        : "/api/order/auth/pelanggan/kirim";
      const body = kodeTerkirim ? { whatsapp, kode } : { whatsapp };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.pesan ?? "Verifikasi belum dapat dilakukan. Silakan coba lagi.");
      if (kodeTerkirim) {
        router.refresh();
      } else {
        setKodeTerkirim(true);
        setPesan(j.pesan ?? "Kode verifikasi dikirim ke WhatsApp Anda.");
      }
    } catch (e) {
      setPesan(e instanceof Error ? e.message : "Verifikasi belum dapat dilakukan. Silakan coba lagi.");
    } finally {
      setSibuk(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-cream-200 px-4 py-8">
      <section className="w-full max-w-md rounded-2xl border border-ink-900/10 bg-cream-50 p-5 shadow-sm sm:p-7">
        <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-forest-800">Nabawi Cafe &amp; Resto</p>
        <h1 className="mt-2 text-2xl font-extrabold text-ink-900">Verifikasi WhatsApp</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-700">
          {kodeTerkirim
            ? `Masukkan kode 6 digit yang kami kirim ke nomor ${whatsapp}. Kode berlaku 5 menit.`
            : `Masukkan nomor WhatsApp untuk membuka menu${meja ? ` meja ${meja}` : ""} dan riwayat pesanan milik Anda. Kami akan mengirim kode verifikasi.`}
        </p>
        <form onSubmit={lanjutkan} className="mt-5 space-y-4">
          {!kodeTerkirim ? (
            <label className="block text-sm font-bold text-ink-800" htmlFor="login-whatsapp">
              Nomor WhatsApp
              <input
                id="login-whatsapp"
                required
                autoComplete="tel"
                inputMode="tel"
                maxLength={20}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="08xx atau +62..."
                className="mt-1 h-12 w-full rounded-xl border border-ink-900/15 bg-white px-3 text-base outline-none focus:border-forest-700"
              />
            </label>
          ) : (
            <>
              <label className="block text-sm font-bold text-ink-800" htmlFor="login-kode">
                Kode verifikasi
                <input
                  id="login-kode"
                  required
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={kode}
                  onChange={(e) => setKode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="6 digit"
                  className="mt-1 h-12 w-full rounded-xl border border-ink-900/15 bg-white px-3 text-base tracking-[0.3em] outline-none focus:border-forest-700"
                />
              </label>
              <button
                type="button"
                onClick={() => { setKodeTerkirim(false); setKode(""); setPesan(""); }}
                className="text-sm font-bold text-forest-800 underline"
              >
                Ganti nomor WhatsApp
              </button>
            </>
          )}
          {pesan && <p role="status" className="rounded-lg bg-forest-900/5 px-3 py-2 text-sm text-ink-800">{pesan}</p>}
          {kodeTerkirim && (
            <button type="button" disabled={sibuk} onClick={() => void kirimUlang()} className="w-full py-1 text-sm font-bold text-forest-800 underline disabled:opacity-50">
              Kirim ulang kode
            </button>
          )}
          <button disabled={sibuk} className="h-12 w-full rounded-xl bg-forest-800 px-4 font-extrabold text-white disabled:opacity-60">
            {sibuk ? "Memproses…" : kodeTerkirim ? "Verifikasi & lanjutkan" : "Kirim kode WhatsApp"}
          </button>
        </form>
        <p className="mt-4 text-xs leading-relaxed text-ink-600">
          Kami memakai nomor ini untuk mengaitkan pesanan dan membantu kasir menghubungi Anda bila diperlukan.
        </p>
      </section>
    </main>
  );
}
