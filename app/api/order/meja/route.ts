/**
 * /api/order/meja — daftar meja yang aktif, untuk tombol "Pesan" di /menu.
 *
 * ── KENAPA RUTE INI ADA ───────────────────────────────────────────────
 *
 * Tombol pesan di /menu sebelumnya menulis `/order?meja=&menu=<id>` —
 * nomor meja kosong. Portal pelanggan menolak nomor kosong dengan layar
 * "Scan QR di meja Anda", jadi tombol yang dimaksudkan MEMUDAHKAN
 * pemesanan justru mendaratkan tamu di jalan buntu. Ditemukan saat
 * memeriksa hasil deploy ke produksi, bukan di uji lokal — uji lokal hanya
 * memeriksa bahwa tautannya ada, bukan bahwa tautannya bisa dipakai.
 *
 * Rute ini hanya MEMBACA: tanpa kunci server tetap menjawab, karena
 * daftar meja bukan data rahasia (nomornya tertempel di meja). Yang
 * dikembalikan hanya nomor dan area — bukan id internal.
 */
import { NextResponse } from "next/server";
import { wajibStaf } from "@/app/lib/order/portal-auth";
import { ambilMeja } from "@/app/lib/order/katalog";
import { db, punyaKunciServer } from "@/app/lib/order/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const hasil = await ambilMeja();

  if (!hasil.ok) {
    /*
      200 dengan daftar kosong, BUKAN 500.

      Pemanggilnya adalah tombol di halaman katalog, dan kegagalan di sini
      tidak boleh membuat seluruh halaman menu gagal dimuat. Halaman akan
      menyembunyikan pemilih meja dan menampilkan petunjuk scan QR — dua
      jalan yang tetap benar tanpa daftar ini.
    */
    console.error("public table list failed", hasil.pesan);
    return NextResponse.json({ meja: [], pesan: "Daftar meja sementara tidak dapat dimuat." }, { status: 200 });
  }

  /*
    Buang kolom yang tidak dipakai layar. `select=*` mengembalikan id,
    status, kapasitas, dan kolom lain yang tidak ada gunanya di browser
    tamu — dan status meja ("terisi") bukan informasi yang perlu
    dibagikan ke halaman katalog publik.
  */
  const meja = (hasil.data as { nomor: string; area: string }[]).map((m) => ({
    nomor: m.nomor,
    area: m.area,
  }));

  return NextResponse.json({ meja });
}

/** Ubah nama/nomor meja; QR pelanggan memakai nilai yang sama. */
export async function PATCH(req: Request) {
  const akses = await wajibStaf(req, ["admin", "superadmin"]);
  if (!akses.ok) return akses.respons;
  if (!punyaKunciServer()) {
    return NextResponse.json({ pesan: "Kunci server database belum dipasang, jadi meja tidak bisa diubah." }, { status: 503 });
  }

  let badan: { id?: unknown; nomor?: unknown };
  try {
    badan = await req.json();
  } catch {
    return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 });
  }

  const id = Number(badan.id);
  const nomor = typeof badan.nomor === "string" ? badan.nomor.trim() : "";
  if (!Number.isSafeInteger(id) || id <= 0 || !nomor || nomor.length > 40) {
    return NextResponse.json({ pesan: "ID atau nama meja tidak sah. Nama wajib diisi (maksimal 40 karakter)." }, { status: 400 });
  }

  const duplikat = await db<{ id: number }[]>("meja", {
    q: `select=id&nomor=eq.${encodeURIComponent(nomor)}&id=neq.${id}`,
  });
  if (!duplikat.ok) return NextResponse.json({ pesan: duplikat.pesan }, { status: 502 });
  if (duplikat.data.length > 0) {
    return NextResponse.json({ pesan: "Nama meja itu sudah dipakai meja lain." }, { status: 409 });
  }

  const sebelum = await db<{ nomor: string }[]>("meja", {
    q: `select=nomor&id=eq.${id}&limit=1`,
  });
  if (!sebelum.ok) return NextResponse.json({ pesan: sebelum.pesan }, { status: 502 });
  if (sebelum.data.length === 0) return NextResponse.json({ pesan: "Meja tidak ditemukan." }, { status: 404 });

  const simpan = await db<{ id: number; nomor: string }[]>("meja", {
    method: "PATCH",
    q: `id=eq.${id}&select=id,nomor`,
    body: { nomor },
    prefer: "return=representation",
  });
  if (!simpan.ok) return NextResponse.json({ pesan: simpan.pesan }, { status: 502 });
  if (simpan.data.length === 0) return NextResponse.json({ pesan: "Nama meja tidak tersimpan." }, { status: 502 });

  await db("log_perubahan", {
    method: "POST",
    body: {
      siapa: akses.staf.nama,
      aksi: "ubah_nama_meja",
      entitas: "meja",
      entitas_id: String(id),
      sebelum: { nomor: sebelum.data[0].nomor },
      sesudah: { nomor },
    },
  });

  return NextResponse.json({ ok: true, meja: simpan.data[0] });
}
