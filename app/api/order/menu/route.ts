/**
 * /api/order/menu — kelola menu (admin).
 *
 * POST  : tambah menu
 * PATCH : ubah nama/harga/ketersediaan/kategori/pilihan
 *
 * Catatan penting: perubahan harga TIDAK mengubah tagihan yang sudah
 * terbuka, karena item_pesanan menyimpan harga_satuan saat dipesan
 * (PRD bagian 11: "harga satuan dicatat ulang pada setiap item").
 *
 * Endpoint ini menolak semua penulisan kalau kunci server belum dipasang.
 * Halaman admin tetap terbuka untuk dilihat, tetapi tidak bisa menyimpan.
 */
import { NextResponse } from "next/server";
import { punyaKunciServer } from "@/app/lib/order/db";
import { hapusMenu, simpanMenu, tambahMenu } from "@/app/lib/order/menu-admin";
import { simpanTautanMenu } from "@/app/lib/order/resep";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!punyaKunciServer()) {
    return NextResponse.json(
      { pesan: "Kunci server database belum dipasang, jadi menu tidak bisa disimpan." },
      { status: 503 }
    );
  }
  let b: unknown;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 });
  }
  const hasil = await tambahMenu(b);
  if (!hasil.ok) return NextResponse.json({ pesan: hasil.pesan }, { status: 400 });
  const x = b as Record<string, unknown>;
  const dibuat = Array.isArray(hasil.data) ? hasil.data[0] as Record<string, unknown> | undefined : hasil.data as Record<string, unknown>;
  if (Array.isArray(x.resep) && typeof dibuat?.id === "number") {
    const linked = await simpanTautanMenu(dibuat.id, bacaTautan(x.resep));
    if (!linked.ok) return NextResponse.json({ pesan: linked.pesan, data: hasil.data }, { status: 400 });
  }
  return NextResponse.json({ ok: true, data: hasil.data });
}

export async function DELETE(req: Request) {
  if (!punyaKunciServer()) return NextResponse.json({ pesan: "Kunci server database belum dipasang." }, { status: 503 });
  let body: { id?: unknown };
  try { body = await req.json() as { id?: unknown }; }
  catch { return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 }); }
  const r = await hapusMenu(Number(body.id));
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ pesan: r.pesan }, { status: 409 });
}

function bacaTautan(input: unknown[]): { resep_id: number; jumlah: number }[] {
  return input.map((item) => {
    const x = item as Record<string, unknown>;
    return { resep_id: Number(x.resep_id), jumlah: Number(x.jumlah) };
  });
}

export async function PATCH(req: Request) {
  if (!punyaKunciServer()) {
    return NextResponse.json(
      { pesan: "Kunci server database belum dipasang, jadi menu tidak bisa diubah." },
      { status: 503 }
    );
  }
  let b: unknown;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 });
  }
  const id = Number((b as { id?: unknown })?.id);
  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ pesan: "Menu tidak sah." }, { status: 400 });
  }
  const hasil = await simpanMenu(id, b);
  if (!hasil.ok) return NextResponse.json({ pesan: hasil.pesan }, { status: 400 });
  const x = b as Record<string, unknown>;
  if (Array.isArray(x.resep)) {
    const linked = await simpanTautanMenu(id, bacaTautan(x.resep));
    if (!linked.ok) return NextResponse.json({ pesan: linked.pesan, data: hasil.data }, { status: 400 });
  }
  return NextResponse.json({ ok: true, data: hasil.data });
}
