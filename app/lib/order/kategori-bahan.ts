import { db } from "./db";
import type { Hasil } from "./data";

export type KategoriBahan = { id: number; nama: string; jumlah_bahan: number };

export async function daftarKategoriBahan(): Promise<Hasil<KategoriBahan[]>> {
  const [kategoriRes, bahanRes] = await Promise.all([
    db<{ id: number; nama: string }[]>("kategori_bahan", { q: "select=id,nama&order=nama.asc" }),
    db<{ kategori_id: number }[]>("bahan", { q: "select=kategori_id" }),
  ]);
  if (!kategoriRes.ok) return { ok: false, pesan: kategoriRes.pesan };
  if (!bahanRes.ok) return { ok: false, pesan: bahanRes.pesan };
  const jumlah = new Map<number, number>();
  for (const b of bahanRes.data) jumlah.set(b.kategori_id, (jumlah.get(b.kategori_id) ?? 0) + 1);
  return {
    ok: true,
    data: kategoriRes.data.map((k) => ({ ...k, jumlah_bahan: jumlah.get(k.id) ?? 0 })),
  };
}

export async function buatKategoriBahan(namaMentah: string): Promise<Hasil<KategoriBahan>> {
  const nama = namaMentah.trim().slice(0, 60);
  if (!nama) return { ok: false, pesan: "Nama kategori wajib diisi." };
  const r = await db<{ id: number; nama: string }[]>("kategori_bahan", {
    method: "POST", prefer: "return=representation", q: "select=id,nama", body: { nama },
  });
  if (!r.ok) return { ok: false, pesan: r.pesan };
  return { ok: true, data: { ...r.data[0], jumlah_bahan: 0 } };
}

export async function ubahKategoriBahan(id: number, namaMentah: string): Promise<Hasil<{ id: number; nama: string }>> {
  const nama = namaMentah.trim().slice(0, 60);
  if (!Number.isInteger(id) || id <= 0 || !nama) return { ok: false, pesan: "Kategori tidak sah." };
  const r = await db<{ id: number; nama: string }[]>("kategori_bahan", {
    method: "PATCH", prefer: "return=representation", q: `id=eq.${id}&select=id,nama`, body: { nama },
  });
  if (!r.ok) return { ok: false, pesan: r.pesan };
  if (!r.data[0]) return { ok: false, pesan: "Kategori tidak ditemukan." };
  // Keep the legacy text column aligned; new reads use kategori_id.
  const sinkron = await db("bahan", {
    method: "PATCH", q: `kategori_id=eq.${id}`, body: { kategori: nama },
  });
  if (!sinkron.ok) return { ok: false, pesan: `Nama kategori berubah, tetapi salinan lama bahan gagal diperbarui: ${sinkron.pesan}` };
  return { ok: true, data: r.data[0] };
}

export async function hapusKategoriBahan(id: number): Promise<Hasil<{ terhapus: true }>> {
  if (!Number.isInteger(id) || id <= 0) return { ok: false, pesan: "Kategori tidak sah." };
  const bahan = await db<{ id: number; nama: string }[]>("bahan", {
    q: `select=id,nama&kategori_id=eq.${id}&order=nama.asc`,
  });
  if (!bahan.ok) return { ok: false, pesan: bahan.pesan };
  if (bahan.data.length) {
    return {
      ok: false,
      pesan: `Kategori belum bisa dihapus. Masih digunakan oleh bahan: ${bahan.data.map((b) => b.nama).join(", ")}. Pindahkan bahan tersebut ke kategori lain terlebih dahulu.`,
    };
  }
  const r = await db("kategori_bahan", { method: "DELETE", q: `id=eq.${id}` });
  return r.ok ? { ok: true, data: { terhapus: true } } : { ok: false, pesan: r.pesan };
}
