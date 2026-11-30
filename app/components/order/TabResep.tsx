"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { rupiah } from "@/app/lib/order/tipe";

type Bahan = { id: number; nama: string; kategori: string; satuan: string; harga_satuan: number };
type Baris = { bahan_id: number; jumlah: string };
type Resep = { id: number; nama: string; kategori: string; catatan: string; hpp: number; jumlah_bahan: number; jumlah_menu: number; bahan: { bahan_id: number; nama: string; kategori: string; satuan: string; jumlah: number; harga_satuan: number; subtotal: number }[] };

export function TabResep() {
  const [resep, setResep] = useState<Resep[]>([]);
  const [bahan, setBahan] = useState<Bahan[]>([]);
  const [pilih, setPilih] = useState<Resep | null>(null);
  const [baru, setBaru] = useState(false);
  const [pesan, setPesan] = useState("");
  const [cari, setCari] = useState("");
  const muat = useCallback(async () => {
    try {
      const [rr, br] = await Promise.all([fetch("/api/order/resep", { cache: "no-store" }), fetch("/api/order/stok?lihat=bahan", { cache: "no-store" })]);
      const [r, b] = await Promise.all([rr.json(), br.json()]);
      if (!rr.ok || !br.ok) { setPesan(r.pesan ?? b.pesan ?? "Data resep gagal dimuat."); return; }
      setResep(r.resep ?? []); setBahan(b.bahan ?? []); setPesan("");
    } catch { setPesan("Koneksi terputus. Data resep belum dimuat."); }
  }, []);
  useEffect(() => { void muat(); }, [muat]);
  const tersaring = useMemo(() => resep.filter((r) => r.nama.toLowerCase().includes(cari.trim().toLowerCase()) || r.kategori.toLowerCase().includes(cari.trim().toLowerCase())), [resep, cari]);
  const hapus = async (r: Resep) => {
    const relasi = r.jumlah_menu ? `Resep ini tertaut pada ${r.jumlah_menu} menu. Lepaskan tautan dahulu.\n\n` : "";
    if (!window.confirm(`${relasi}Hapus resep “${r.nama}”?`)) return;
    try {
      const res = await fetch("/api/order/resep", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aksi: "hapus", id: r.id }) });
      const j = await res.json();
      if (!res.ok) { setPesan(j.pesan ?? "Resep tidak dapat dihapus."); return; }
      await muat();
    } catch { setPesan("Koneksi terputus. Resep belum dihapus."); }
  };
  const salin = async (r: Resep) => {
    try {
      const res = await fetch("/api/order/resep", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aksi: "duplikat", nama: r.nama, kategori: r.kategori, catatan: r.catatan, bahan: r.bahan.map((x) => ({ bahan_id: x.bahan_id, jumlah: x.jumlah })) }) });
      const j = await res.json();
      if (!res.ok) { setPesan(j.pesan ?? "Resep gagal diduplikasi."); return; }
      await muat();
    } catch { setPesan("Koneksi terputus. Resep belum diduplikasi."); }
  };
  return (
    <div className="grid gap-3 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari resep atau kategori…" className="h-10 min-w-0 flex-1 rounded-lg border border-bersih-200 bg-white px-3 text-sm" />
        <button type="button" onClick={() => setBaru(true)} className="tombol-utama h-10 px-3 text-sm">+ Resep</button>
      </div>
      {pesan && <p role="alert" className="rounded-lg border border-sela-200 bg-sela-50 p-3 text-sm text-sela-800">{pesan}</p>}
      <div className="overflow-x-auto rounded-xl border border-bersih-200 bg-white">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-bersih-50 text-xs uppercase text-tinta-500"><tr><th className="p-3">Nama resep</th><th className="p-3">Kategori</th><th className="p-3">Bahan</th><th className="p-3">HPP/porsi</th><th className="p-3">Dipakai menu</th><th className="p-3">Aksi</th></tr></thead>
          <tbody className="divide-y divide-bersih-100">
            {tersaring.map((r) => <tr key={r.id}><td className="p-3 font-bold">{r.nama}</td><td className="p-3">{r.kategori}</td><td className="p-3">{r.jumlah_bahan}</td><td className="p-3 font-bold">{rupiah(r.hpp)}</td><td className="p-3">{r.jumlah_menu}</td><td className="p-3"><div className="flex gap-2"><button onClick={() => setPilih(r)} className="font-bold">Edit</button><button onClick={() => void salin(r)} className="font-bold">Duplikat</button><button onClick={() => void hapus(r)} className="font-bold text-sela-800">Hapus</button></div></td></tr>)}
            {!tersaring.length && <tr><td colSpan={6} className="p-6 text-center text-tinta-500">Belum ada resep. Buat resep dari Master Bahan Baku.</td></tr>}
          </tbody>
        </table>
      </div>
      {(baru || pilih) && <EditorResep resep={pilih} bahan={bahan} onTutup={() => { setBaru(false); setPilih(null); }} onSimpan={async (data) => {
        const res = await fetch("/api/order/resep", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aksi: pilih ? "ubah" : "buat", id: pilih?.id, ...data }) });
        const j = await res.json();
        if (!res.ok) throw new Error(j.pesan ?? "Resep gagal disimpan.");
        setBaru(false); setPilih(null); await muat();
      }} />}
    </div>
  );
}

function EditorResep({ resep, bahan, onTutup, onSimpan }: { resep: Resep | null; bahan: Bahan[]; onTutup: () => void; onSimpan: (data: { nama: string; kategori: string; catatan: string; bahan: { bahan_id: number; jumlah: number }[] }) => Promise<void> }) {
  const [nama, setNama] = useState(resep?.nama ?? "");
  const [kategori, setKategori] = useState(resep?.kategori ?? "Utama");
  const [catatan, setCatatan] = useState(resep?.catatan ?? "");
  const [baris, setBaris] = useState<Baris[]>(() => resep?.bahan.map((b) => ({ bahan_id: b.bahan_id, jumlah: String(b.jumlah) })) ?? [{ bahan_id: bahan[0]?.id ?? 0, jumlah: "" }]);
  const [sibuk, setSibuk] = useState(false);
  const jumlah = baris.map((x) => ({ ...x, qty: Number(x.jumlah) || 0, source: bahan.find((b) => b.id === x.bahan_id) })).filter((x) => x.qty > 0);
  const hpp = jumlah.reduce((sum, x) => sum + x.qty * (x.source?.harga_satuan ?? 0), 0);
  const ganda = new Set(baris.map((x) => x.bahan_id)).size !== baris.length;
  const simpan = async () => {
    if (!nama.trim() || !kategori.trim() || !jumlah.length || ganda) return;
    setSibuk(true);
    try { await onSimpan({ nama, kategori, catatan, bahan: jumlah.map((x) => ({ bahan_id: x.bahan_id, jumlah: x.qty })) }); }
    catch (e) { window.alert(e instanceof Error ? e.message : "Resep gagal disimpan."); }
    finally { setSibuk(false); }
  };
  return <div className="fixed inset-0 z-50 grid place-items-center bg-tinta-900/50 p-3"><section role="dialog" aria-modal="true" aria-label="Editor resep" className="max-h-[92dvh] w-full max-w-2xl overflow-auto rounded-xl bg-white p-4 shadow-2xl">
    <div className="flex justify-between"><h2 className="text-lg font-extrabold">{resep ? "Edit resep" : "Resep baru"}</h2><button onClick={onTutup} aria-label="Tutup">✕</button></div>
    <div className="mt-3 grid grid-cols-2 gap-2"><label className="text-xs font-bold">Nama resep<input value={nama} onChange={(e) => setNama(e.target.value)} className="mt-1 h-10 w-full rounded border px-2 text-sm" /></label><label className="text-xs font-bold">Kategori<input value={kategori} onChange={(e) => setKategori(e.target.value)} className="mt-1 h-10 w-full rounded border px-2 text-sm" /></label></div>
    <label className="mt-2 block text-xs font-bold">Catatan penyajian (opsional)<textarea value={catatan} onChange={(e) => setCatatan(e.target.value)} className="mt-1 w-full rounded border p-2 text-sm" rows={2} /></label>
    <h3 className="mt-4 text-sm font-extrabold">Komposisi bahan per porsi</h3>
    <div className="mt-2 grid gap-2">{baris.map((x, i) => { const b = bahan.find((y) => y.id === x.bahan_id); return <div key={i} className="grid grid-cols-[1fr_7rem_8rem_auto] items-center gap-2"><select value={x.bahan_id} onChange={(e) => setBaris((v) => v.map((z, j) => j === i ? { ...z, bahan_id: Number(e.target.value) } : z))} className="h-10 min-w-0 rounded border px-2 text-xs"><option value={0}>Pilih bahan</option>{bahan.filter((item) => !baris.some((z, j) => z.bahan_id === item.id && j !== i)).map((item) => <option key={item.id} value={item.id}>{item.nama} · {item.kategori} · {item.satuan} · {rupiah(item.harga_satuan)}</option>)}</select><input type="number" min="0" step="0.001" value={x.jumlah} onChange={(e) => setBaris((v) => v.map((z, j) => j === i ? { ...z, jumlah: e.target.value } : z))} placeholder="Takaran" className="h-10 rounded border px-2 text-xs" /><output className="text-right text-xs">{rupiah((Number(x.jumlah) || 0) * (b?.harga_satuan ?? 0))}</output><button onClick={() => setBaris((v) => v.filter((_, j) => j !== i))} aria-label="Hapus bahan" className="text-sela-800">Hapus</button></div>; })}</div>
    <button type="button" onClick={() => setBaris((v) => [...v, { bahan_id: bahan.find((b) => !v.some((x) => x.bahan_id === b.id))?.id ?? 0, jumlah: "" }])} disabled={baris.length >= bahan.length} className="mt-2 rounded border border-dashed px-3 py-2 text-xs font-bold">+ Tambah bahan</button>
    {ganda && <p className="mt-2 text-xs font-bold text-sela-800">Bahan yang sama tidak boleh dipilih dua kali.</p>}
    <div className="mt-4 flex items-center justify-between border-t pt-3"><p className="font-extrabold">Total HPP/porsi <span className="ml-2">{rupiah(hpp)}</span></p><button type="button" disabled={sibuk || !jumlah.length || ganda || !nama.trim() || !kategori.trim()} onClick={() => void simpan()} className="tombol-utama h-10 px-4 disabled:opacity-50">{sibuk ? "Menyimpan…" : "Simpan resep"}</button></div>
  </section></div>;
}
