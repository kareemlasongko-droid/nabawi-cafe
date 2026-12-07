"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogoNabawi } from "./LogoNabawi";

const TUJUAN_ROLE: Record<string, string> = {
  superadmin: "/superadmin",
  admin: "/order/admin",
  kasir: "/order/kasir",
  dapur: "/order/dapur",
  pelayan: "/order/pelayan",
};

export function LoginStaf({ tujuan }: { tujuan: string }) {
  const router = useRouter();
  const [whatsapp, setWhatsapp] = useState("");
  const [password, setPassword] = useState("");
  const [tampilSandi, setTampilSandi] = useState(false);
  const [pesan, setPesan] = useState("");
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    let aktif = true;
    fetch("/api/order/auth/me", { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, data: await r.json() }))
      .then(({ ok, data }) => {
        if (aktif && ok) router.replace(tujuan === "/superadmin" ? TUJUAN_ROLE[data.staf?.peran] ?? "/order/masuk" : TUJUAN_ROLE[data.staf?.peran] ?? tujuan);
      })
      .catch(() => undefined);
    return () => { aktif = false; };
  }, [router, tujuan]);

  async function masuk(e: FormEvent) {
    e.preventDefault(); setSibuk(true); setPesan("");
    try {
      const res = await fetch("/api/order/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsapp, password }),
      });
      const data = await res.json();
      if (!res.ok) { setPesan(data.pesan ?? "Login gagal."); return; }
      const tujuanAman = tujuan === "/superadmin" ? TUJUAN_ROLE[data.staf?.peran] : tujuan;
      const sesuaiRole = TUJUAN_ROLE[data.staf?.peran] ?? "/order/masuk";
      router.replace(tujuanAman === sesuaiRole ? tujuanAman : sesuaiRole);
      router.refresh();
    } catch { setPesan("Tidak dapat menghubungi server. Periksa koneksi lalu coba lagi."); }
    finally { setSibuk(false); }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-forest-950 bg-[radial-gradient(ellipse_at_top,_rgba(47,90,60,0.42)_0%,_rgba(20,35,26,0)_68%)] text-cream-50">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
        <LogoNabawi tema="gelap" ukuran={36} keterangan="Portal internal staf" />
        <Link
          href="/"
          className="inline-flex min-h-11 items-center rounded-[0.625rem] px-3 text-[0.8125rem] font-bold text-cream-200 transition hover:bg-cream-50/10 hover:text-cream-50"
        >
          ← Beranda
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-[27.5rem] flex-1 items-center px-4 pb-10 pt-2 sm:px-6">
        <form
          onSubmit={masuk}
          className="w-full rounded-[1.25rem] border border-cream-200/60 bg-cream-50 p-6 text-tinta-900 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.55)] sm:p-8"
        >
          <h1 className="text-[1.375rem] font-extrabold leading-[1.2] tracking-[-0.02em] text-tinta-900">
            Masuk ke portal staf
          </h1>
          <p className="mt-1.5 text-[0.875rem] leading-relaxed text-tinta-700">
            Gunakan nomor WhatsApp dan kata sandi akun yang terdaftar.
          </p>

          <label className="mt-6 block text-[0.8125rem] font-bold text-tinta-900">
            Nomor WhatsApp
            <input
              autoComplete="username"
              inputMode="tel"
              required
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="08xx atau +62..."
              className="mt-1.5 h-12 w-full rounded-[0.625rem] border border-bersih-300 bg-bersih-0 px-3.5 text-[0.9375rem] text-tinta-900 outline-none transition placeholder:text-tinta-500 focus:border-forest-800 focus:ring-2 focus:ring-forest-800/15"
            />
          </label>

          <label className="mt-4 block text-[0.8125rem] font-bold text-tinta-900">
            Kata sandi
            <div className="relative mt-1.5 flex items-center">
              <input
                autoComplete="current-password"
                type={tampilSandi ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan kata sandi"
                className="h-12 w-full rounded-[0.625rem] border border-bersih-300 bg-bersih-0 pl-3.5 pr-28 text-[0.9375rem] text-tinta-900 outline-none transition placeholder:text-tinta-500 focus:border-forest-800 focus:ring-2 focus:ring-forest-800/15"
              />
              <button
                type="button"
                onClick={() => setTampilSandi((v) => !v)}
                aria-pressed={tampilSandi}
                className="absolute right-1.5 inline-flex h-9 items-center rounded-[0.5rem] px-3 text-[0.75rem] font-bold text-tinta-700 transition hover:bg-bersih-100"
              >
                {tampilSandi ? "Sembunyikan" : "Tampilkan"}
              </button>
            </div>
          </label>

          {pesan && (
            <p
              role="alert"
              className="mt-4 rounded-[0.625rem] border border-sela-200 bg-sela-50 px-3.5 py-2.5 text-[0.8125rem] font-semibold text-sela-800"
            >
              {pesan}
            </p>
          )}

          <button
            disabled={sibuk}
            className="tombol-utama mt-6 h-12 w-full rounded-[0.625rem] px-4 text-[0.9375rem] font-extrabold disabled:opacity-50"
          >
            {sibuk ? "Memeriksa…" : "Masuk"}
          </button>

          <p className="mt-5 border-t border-bersih-200 pt-4 text-[0.75rem] leading-relaxed text-tinta-500">
            Akses otomatis diarahkan sesuai role akun (Kasir, Dapur, Pelayan, Admin, atau Superadmin). Jika lupa sandi, hubungi superadmin.
          </p>
        </form>
      </main>
    </div>
  );
}
