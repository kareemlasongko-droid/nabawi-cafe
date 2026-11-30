import { db } from "./db";
import type { Hasil } from "./data";
import { rp } from "./hpp";

export type ResepBarisAdmin = { bahan_id: number; nama: string; kategori: string; satuan: string; jumlah: number; harga_satuan: number; subtotal: number };
export type ResepAdmin = { id: number; nama: string; kategori: string; catatan: string; hpp: number; jumlah_bahan: number; jumlah_menu: number; bahan: ResepBarisAdmin[] };

async function detailResepRow(r: { id: number; nama: string; kategori: string; catatan: string }): Promise<Hasil<ResepAdmin>> {
  const [rows, ingredients, links] = await Promise.all([
    db<{ bahan_id: number; jumlah: number }[]>("resep_bahan", { q: `select=bahan_id,jumlah&resep_id=eq.${r.id}` }),
    db<{ id: number; nama: string; kategori: string; satuan: string; harga_satuan: number }[]>("bahan", { q: "select=id,nama,kategori,satuan,harga_satuan&order=nama.asc" }),
    db<{ menu_id: number }[]>("menu_resep", { q: `select=menu_id&resep_id=eq.${r.id}` }),
  ]);
  if (!rows.ok) return { ok: false, pesan: rows.pesan };
  if (!ingredients.ok) return { ok: false, pesan: ingredients.pesan };
  if (!links.ok) return { ok: false, pesan: links.pesan };
  const byId = new Map(ingredients.data.map((b) => [b.id, b]));
  const bahan = rows.data.map((x) => {
    const b = byId.get(x.bahan_id);
    const harga = Number(b?.harga_satuan ?? 0);
    return { bahan_id: x.bahan_id, nama: b?.nama ?? `Bahan #${x.bahan_id}`, kategori: b?.kategori ?? "", satuan: b?.satuan ?? "", jumlah: Number(x.jumlah), harga_satuan: harga, subtotal: rp(Number(x.jumlah) * harga) };
  });
  return { ok: true, data: { ...r, bahan, hpp: bahan.reduce((sum, x) => sum + x.subtotal, 0), jumlah_bahan: bahan.length, jumlah_menu: links.data.length } };
}

export async function daftarResepAdmin(): Promise<Hasil<ResepAdmin[]>> {
  const r = await db<{ id: number; nama: string; kategori: string; catatan: string }[]>("resep", { q: "select=id,nama,kategori,catatan&order=nama.asc" });
  if (!r.ok) return { ok: false, pesan: r.pesan };
  const data = await Promise.all(r.data.map(detailResepRow));
  const failed = data.find((x) => !x.ok);
  return failed && !failed.ok ? failed : { ok: true, data: data.map((x) => (x as { ok: true; data: ResepAdmin }).data) };
}

export async function simpanResepAdmin(input: { id?: number; nama: string; kategori: string; catatan?: string; bahan: { bahan_id: number; jumlah: number }[] }): Promise<Hasil<ResepAdmin>> {
  const nama = input.nama.trim().slice(0, 100);
  const kategori = input.kategori.trim().slice(0, 60);
  if (!nama || !kategori) return { ok: false, pesan: "Nama dan kategori resep wajib diisi." };
  const bahan = input.bahan.filter((x) => Number(x.jumlah) > 0);
  if (!bahan.length) return { ok: false, pesan: "Resep harus memiliki minimal satu bahan." };
  if (bahan.some((x) => !Number.isInteger(x.bahan_id) || !Number.isFinite(Number(x.jumlah)) || Number(x.jumlah) <= 0)) return { ok: false, pesan: "Bahan dan takaran resep tidak sah." };
  if (new Set(bahan.map((x) => x.bahan_id)).size !== bahan.length) return { ok: false, pesan: "Bahan yang sama tidak boleh dipilih dua kali dalam satu resep." };
  let id = input.id;
  if (id) {
    const updated = await db<{ id: number; nama: string; kategori: string; catatan: string }[]>("resep", { method: "PATCH", prefer: "return=representation", q: `id=eq.${id}&select=id,nama,kategori,catatan`, body: { nama, kategori, catatan: input.catatan ?? "" } });
    if (!updated.ok) return { ok: false, pesan: updated.pesan };
    if (!updated.data[0]) return { ok: false, pesan: "Resep tidak ditemukan." };
  } else {
    const inserted = await db<{ id: number }[]>("resep", { method: "POST", prefer: "return=representation", q: "select=id", body: { nama, kategori, catatan: input.catatan ?? "" } });
    if (!inserted.ok) return { ok: false, pesan: inserted.pesan };
    id = inserted.data[0]?.id;
  }
  if (!id) return { ok: false, pesan: "Resep tersimpan tanpa id." };
  const del = await db("resep_bahan", { method: "DELETE", q: `resep_id=eq.${id}` });
  if (!del.ok) return { ok: false, pesan: `Info resep tersimpan, tetapi komposisi lama gagal dibersihkan: ${del.pesan}` };
  const ins = await db("resep_bahan", { method: "POST", body: bahan.map((x) => ({ resep_id: id, bahan_id: x.bahan_id, jumlah: Number(x.jumlah), perkiraan: false })) });
  if (!ins.ok) return { ok: false, pesan: `Komposisi resep gagal disimpan (${ins.pesan}). Buka kembali editor untuk menyelesaikan komposisi.` };
  const saved = await db<{ id: number; nama: string; kategori: string; catatan: string }[]>("resep", { q: `select=id,nama,kategori,catatan&id=eq.${id}` });
  if (!saved.ok || !saved.data[0]) return { ok: false, pesan: saved.ok ? "Resep tidak ditemukan." : saved.pesan };
  return detailResepRow(saved.data[0]);
}

export async function simpanTautanMenu(menuId: number, input: { resep_id: number; jumlah: number }[]): Promise<Hasil<{ jumlah: number }>> {
  const rows = input.filter((x) => Number(x.jumlah) > 0);
  if (rows.some((x) => !Number.isInteger(x.resep_id) || !Number.isFinite(x.jumlah) || x.jumlah <= 0)) return { ok: false, pesan: "Tautan resep menu tidak sah." };
  if (new Set(rows.map((x) => x.resep_id)).size !== rows.length) return { ok: false, pesan: "Resep yang sama tidak boleh ditautkan dua kali." };
  const del = await db("menu_resep", { method: "DELETE", q: `menu_id=eq.${menuId}` });
  if (!del.ok) return { ok: false, pesan: del.pesan };
  if (!rows.length) return { ok: true, data: { jumlah: 0 } };
  const ins = await db("menu_resep", { method: "POST", body: rows.map((x) => ({ menu_id: menuId, resep_id: x.resep_id, jumlah: x.jumlah })) });
  return ins.ok ? { ok: true, data: { jumlah: rows.length } } : { ok: false, pesan: `Menu tersimpan, tetapi tautan resep gagal disimpan: ${ins.pesan}` };
}

export async function tautanResepMenu(menuId: number): Promise<Hasil<{ resep_id: number; jumlah: number }[]>> {
  const r = await db<{ resep_id: number; jumlah: number }[]>("menu_resep", { q: `select=resep_id,jumlah&menu_id=eq.${menuId}` });
  return r.ok ? { ok: true, data: r.data.map((x) => ({ ...x, jumlah: Number(x.jumlah) })) } : { ok: false, pesan: r.pesan };
}

export async function hapusResepAdmin(id: number): Promise<Hasil<{ terhapus: true }>> {
  const [links, menus] = await Promise.all([
    db<{ menu_id: number }[]>("menu_resep", { q: `select=menu_id&resep_id=eq.${id}` }),
    db<{ id: number; nama: string }[]>("menu", { q: "select=id,nama&order=nama.asc" }),
  ]);
  if (!links.ok) return { ok: false, pesan: links.pesan };
  if (!menus.ok) return { ok: false, pesan: menus.pesan };
  const names = new Map(menus.data.map((m) => [m.id, m.nama]));
  const relasi = links.data.map((x) => names.get(x.menu_id) ?? `Menu #${x.menu_id}`);
  if (relasi.length) return { ok: false, pesan: `Resep masih digunakan oleh menu: ${relasi.join(", ")}. Lepaskan tautan menu sebelum menghapus resep.` };
  const r = await db("resep", { method: "DELETE", q: `id=eq.${id}` });
  return r.ok ? { ok: true, data: { terhapus: true } } : { ok: false, pesan: r.pesan };
}
