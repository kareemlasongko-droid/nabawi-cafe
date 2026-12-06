"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BilahStaf } from "./Kerangka";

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
    <div className="min-h-dvh bg-bersih-50">
      <BilahStaf judul="Masuk staf" keterangan="Portal internal Nabawi Cafe" />
      <main className="mx-auto max-w-md p-4 pt-8 sm:p-6 sm:pt-12">
        <form onSubmit={masuk} className="rounded-2xl border border-bersih-200 bg-bersih-0 p-5 shadow-sm sm:p-6">
          <p className="text-xs font-bold uppercase tracking-widest text-forest-800">Akses staf</p>
          <h1 className="mt-1 text-2xl font-extrabold text-tinta-900">Masuk ke portal</h1>
          <label className="mt-5 block text-sm font-bold text-tinta-800">Nomor WhatsApp
            <input autoComplete="username" inputMode="tel" required value={whatsapp} onChange={e=>setWhatsapp(e.target.value)} placeholder="08xx atau +62..." className="mt-1 h-12 w-full rounded-xl border border-bersih-300 bg-cream-50 px-3 text-base outline-none focus:border-forest-700" />
          </label>
          <label className="mt-4 block text-sm font-bold text-tinta-800">
            Kata sandi
            <div className="relative mt-1 flex items-center">
              <input
                autoComplete="current-password"
                type={tampilSandi ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-12 w-full rounded-xl border border-bersih-300 bg-cream-50 pl-3 pr-24 text-base outline-none focus:border-forest-700"
              />
              <button
                type="button"
                onClick={() => setTampilSandi((v) => !v)}
                aria-pressed={tampilSandi}
                className="absolute right-1.5 inline-flex h-9 items-center rounded-lg px-2.5 text-xs font-bold text-tinta-700 transition hover:bg-bersih-200/70"
              >
                {tampilSandi ? "Sembunyikan" : "Tampilkan"}
              </button>
            </div>
          </label>
          {pesan && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-sela-200 bg-sela-50 px-3 py-2 text-sm font-semibold text-sela-800"
            >
              {pesan}
            </p>
          )}
          <button disabled={sibuk} className="tombol-utama mt-5 h-12 w-full rounded-xl px-4">
            {sibuk ? "Memeriksa…" : "Masuk"}
          </button>
          <p className="mt-4 text-xs leading-relaxed text-tinta-500">Akses dibatasi sesuai role akun staf. Jika lupa sandi, hubungi superadmin.</p>
        </form>
      </main>
    </div>
  );
}
