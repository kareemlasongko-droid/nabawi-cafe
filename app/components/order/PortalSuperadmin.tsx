"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BilahStaf } from "./Kerangka";

type Peran = "superadmin" | "admin" | "kasir" | "dapur" | "pelayan";
type Staf = { id: number; nama: string; whatsapp: string; peran: Peran; aktif: boolean };
type Pelanggan = { whatsapp: string; nama: string | null; terakhir_pesan: string | null };
const labelPeran: Record<Peran, string> = { superadmin: "Superadmin", admin: "Admin", kasir: "Kasir", dapur: "Dapur", pelayan: "Pelayan" };

export function PortalSuperadmin({ namaAdmin }: { namaAdmin: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<"staf" | "pelanggan">("staf");
  const [staf, setStaf] = useState<Staf[]>([]);
  const [pelanggan, setPelanggan] = useState<Pelanggan[]>([]);
  const [nama, setNama] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [peran, setPeran] = useState<Peran>("kasir");
  const [password, setPassword] = useState("");
  const [resetUntuk, setResetUntuk] = useState<number | null>(null);
  const [passwordBaru, setPasswordBaru] = useState("");
  const [cari, setCari] = useState("");
  const [pesan, setPesan] = useState("");
  const [sibuk, setSibuk] = useState(false);

  async function muat() {
    const [s, p] = await Promise.all([
      fetch("/api/order/superadmin/staf", { cache: "no-store" }),
      fetch("/api/order/superadmin/pelanggan", { cache: "no-store" }),
    ]);
    if (s.status === 401 || s.status === 403) { router.replace("/order/masuk?tujuan=%2Fsuperadmin"); return; }
    const sj = await s.json(); const pj = await p.json();
    if (!s.ok) throw new Error(sj.pesan ?? "Daftar staf gagal dimuat.");
    if (!p.ok) throw new Error(pj.pesan ?? "Daftar pelanggan gagal dimuat.");
    setStaf(sj.staf ?? []); setPelanggan(pj.pelanggan ?? []);
  }
  useEffect(() => { muat().catch(e => setPesan(e.message)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function tambah(e: FormEvent) {
    e.preventDefault(); setSibuk(true); setPesan("");
    try {
      const res = await fetch("/api/order/superadmin/staf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nama, whatsapp, peran, password }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.pesan ?? "Staf gagal dibuat.");
      setNama(""); setWhatsapp(""); setPassword(""); setPesan(`Akun ${j.staf.nama} berhasil dibuat. Kata sandi tidak ditampilkan kembali.`); await muat();
    } catch (e) { setPesan(e instanceof Error ? e.message : "Gagal membuat akun."); }
    finally { setSibuk(false); }
  }

  async function simpanStaf(s: Staf, patch: Partial<Staf>) {
    setSibuk(true); setPesan("");
    try {
      const res = await fetch(`/api/order/superadmin/staf/${s.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      const j = await res.json(); if (!res.ok) throw new Error(j.pesan ?? "Perubahan gagal disimpan.");
      setPesan(`Perubahan untuk ${s.nama} tersimpan.`); await muat();
    } catch (e) { setPesan(e instanceof Error ? e.message : "Perubahan gagal disimpan."); }
    finally { setSibuk(false); }
  }

  async function resetSandi(s: Staf, e: FormEvent) {
    e.preventDefault();
    if (passwordBaru.length < 12) { setPesan("Password baru minimal 12 karakter."); return; }
    setSibuk(true); setPesan("");
    try {
      const res = await fetch(`/api/order/superadmin/staf/${s.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: passwordBaru }) });
      const j = await res.json(); if (!res.ok) throw new Error(j.pesan ?? "Password gagal diperbarui.");
      setPasswordBaru(""); setResetUntuk(null); setPesan(`Password ${s.nama} diperbarui; semua sesi lamanya dicabut.`);
    } catch (e) { setPesan(e instanceof Error ? e.message : "Password gagal diperbarui."); }
    finally { setSibuk(false); }
  }

  async function keluar() {
    await fetch("/api/order/auth/logout", { method: "POST" });
    router.replace("/order/masuk"); router.refresh();
  }

  const cariNorm = cari.trim().toLocaleLowerCase("id-ID");
  const stafTampil = staf.filter(s => !cariNorm || `${s.nama} ${s.whatsapp} ${labelPeran[s.peran]}`.toLocaleLowerCase("id-ID").includes(cariNorm));
  const pelangganTampil = pelanggan.filter(p => !cariNorm || `${p.nama ?? ""} ${p.whatsapp}`.toLocaleLowerCase("id-ID").includes(cariNorm));

  return <div className="min-h-dvh bg-bersih-50">
    <BilahStaf judul="Superadmin" keterangan={`Kelola akses dan pelanggan · ${namaAdmin}`} />
    <main className="mx-auto max-w-5xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-widest text-forest-800">Pengelolaan akun</p><h1 className="mt-1 text-2xl font-extrabold text-tinta-900">Superadmin</h1></div>
        <button onClick={keluar} className="h-10 rounded-xl border border-bersih-300 bg-white px-4 text-sm font-bold text-tinta-800">Keluar</button>
      </div>
      <div className="mt-5 flex gap-2 border-b border-bersih-200">
        {(["staf", "pelanggan"] as const).map(t => <button key={t} onClick={() => { setTab(t); setCari(""); }} className={`border-b-2 px-4 py-3 text-sm font-extrabold ${tab === t ? "border-forest-800 text-forest-900" : "border-transparent text-tinta-500"}`}>{t === "staf" ? `Staf (${staf.length})` : `Pelanggan (${pelanggan.length})`}</button>)}
      </div>
      {pesan && <p role="status" className="mt-4 rounded-xl border border-bersih-200 bg-white px-4 py-3 text-sm font-semibold text-tinta-800">{pesan}</p>}
      <label className="mt-4 block text-sm font-bold text-tinta-700">Cari {tab === "staf" ? "staf" : "pelanggan"}
        <input value={cari} onChange={e => setCari(e.target.value)} placeholder="Nama atau WhatsApp" className="mt-1 h-11 w-full rounded-xl border border-bersih-300 bg-white px-3 outline-none focus:border-forest-700" />
      </label>
      {tab === "staf" ? <>
        <form onSubmit={tambah} className="mt-5 grid gap-3 rounded-2xl border border-bersih-200 bg-white p-4 sm:grid-cols-2 sm:p-5">
          <div className="sm:col-span-2"><h2 className="text-lg font-extrabold text-tinta-900">Tambah staf</h2><p className="text-sm text-tinta-500">Password diproses Supabase Auth dan tidak disimpan sebagai teks biasa.</p></div>
          <label className="text-sm font-bold">Nama<input required minLength={2} maxLength={80} value={nama} onChange={e=>setNama(e.target.value)} className="mt-1 h-11 w-full rounded-lg border border-bersih-300 px-3" /></label>
          <label className="text-sm font-bold">WhatsApp<input required inputMode="tel" value={whatsapp} onChange={e=>setWhatsapp(e.target.value)} placeholder="08xx atau +62..." className="mt-1 h-11 w-full rounded-lg border border-bersih-300 px-3" /></label>
          <label className="text-sm font-bold">Role<select value={peran} onChange={e=>setPeran(e.target.value as Peran)} className="mt-1 h-11 w-full rounded-lg border border-bersih-300 bg-white px-3">{Object.entries(labelPeran).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
          <label className="text-sm font-bold">Password awal (minimal 12 karakter)<input required minLength={12} maxLength={128} type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 h-11 w-full rounded-lg border border-bersih-300 px-3" /></label>
          <button disabled={sibuk} className="h-11 rounded-xl bg-forest-800 px-4 font-extrabold text-white disabled:opacity-60 sm:col-span-2">{sibuk ? "Menyimpan…" : "Buat akun staf"}</button>
        </form>
        <div className="mt-5 space-y-2">{stafTampil.map(s=><article key={s.id} className="rounded-xl border border-bersih-200 bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center">
            <div className="min-w-0"><p className="truncate font-extrabold text-tinta-900">{s.nama}</p><p className="text-sm text-tinta-500">{s.whatsapp} · {s.aktif ? "Aktif" : "Nonaktif"}</p></div>
            <select disabled={sibuk} aria-label={`Role ${s.nama}`} value={s.peran} onChange={e=>void simpanStaf(s,{peran:e.target.value as Peran})} className="h-10 rounded-lg border border-bersih-300 bg-white px-2 text-sm font-bold">{Object.entries(labelPeran).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
            <button disabled={sibuk} onClick={()=>void simpanStaf(s,{aktif:!s.aktif})} className={`h-10 rounded-lg px-3 text-sm font-bold ${s.aktif?"border border-clay-300 text-clay-800":"bg-forest-800 text-white"}`}>{s.aktif?"Nonaktifkan":"Aktifkan"}</button>
            <button type="button" disabled={sibuk} onClick={()=>{setResetUntuk(resetUntuk===s.id?null:s.id);setPasswordBaru("");}} className="h-10 rounded-lg border border-bersih-300 px-3 text-sm font-bold text-tinta-800">Atur sandi</button>
          </div>
          {resetUntuk===s.id&&<form onSubmit={e=>void resetSandi(s,e)} className="mt-3 flex flex-col gap-2 border-t border-bersih-100 pt-3 sm:flex-row"><input required minLength={12} maxLength={128} type="password" autoComplete="new-password" aria-label={`Password baru ${s.nama}`} placeholder="Password baru · minimal 12 karakter" value={passwordBaru} onChange={e=>setPasswordBaru(e.target.value)} className="h-10 min-w-0 flex-1 rounded-lg border border-bersih-300 px-3 text-sm"/><button disabled={sibuk} className="h-10 rounded-lg bg-forest-800 px-4 text-sm font-bold text-white">Simpan sandi</button></form>}
        </article>)}{!stafTampil.length&&<p className="rounded-xl bg-white p-5 text-sm text-tinta-500">Tidak ada staf yang cocok.</p>}</div>
      </> : <div className="mt-5 space-y-2">{pelangganTampil.map(p=><article key={p.whatsapp} className="flex items-center justify-between gap-3 rounded-xl border border-bersih-200 bg-white p-4"><div><p className="font-extrabold text-tinta-900">{p.nama || "Pelanggan"}</p><p className="text-sm text-tinta-500">{p.whatsapp}</p></div><p className="text-right text-xs text-tinta-500">{p.terakhir_pesan ? new Intl.DateTimeFormat("id-ID",{dateStyle:"medium"}).format(new Date(p.terakhir_pesan)) : ""}</p></article>)}{!pelangganTampil.length&&<p className="rounded-xl bg-white p-5 text-sm text-tinta-500">Belum ada pelanggan yang cocok.</p>}</div>}
      <p className="mt-6 rounded-xl border border-bersih-200 bg-cream-50 p-3 text-xs leading-relaxed text-tinta-600">Akun staf dan password tidak ditampilkan di daftar. Nonaktifkan akun yang tidak lagi digunakan; sesi aktifnya akan dicabut.</p>
    </main>
  </div>;
}
