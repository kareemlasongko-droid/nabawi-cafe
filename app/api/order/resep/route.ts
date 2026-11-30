import { NextResponse } from "next/server";
import { punyaKunciServer } from "@/app/lib/order/db";
import { daftarResepAdmin, hapusResepAdmin, simpanResepAdmin, tautanResepMenu } from "@/app/lib/order/resep";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!punyaKunciServer()) return NextResponse.json({ pesan: "Kunci server database belum dipasang." }, { status: 503 });
  const menuId = Number(new URL(req.url).searchParams.get("menu_id"));
  const [r, t] = await Promise.all([daftarResepAdmin(), Number.isInteger(menuId) && menuId > 0 ? tautanResepMenu(menuId) : Promise.resolve({ ok: true as const, data: [] })]);
  if (!r.ok) return NextResponse.json({ pesan: r.pesan }, { status: 503 });
  if (!t.ok) return NextResponse.json({ pesan: t.pesan }, { status: 503 });
  return NextResponse.json({ resep: r.data, tertaut: t.data });
}

export async function POST(req: Request) {
  if (!punyaKunciServer()) return NextResponse.json({ pesan: "Kunci server database belum dipasang." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await req.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 }); }
  if (body.aksi === "hapus") {
    const r = await hapusResepAdmin(Number(body.id));
    return r.ok ? NextResponse.json({ ok: true, data: r.data }) : NextResponse.json({ pesan: r.pesan }, { status: 409 });
  }
  const rows = Array.isArray(body.bahan) ? body.bahan.map((row) => {
    const x = row as Record<string, unknown>;
    return { bahan_id: Number(x.bahan_id), jumlah: Number(x.jumlah) };
  }) : [];
  const duplikat = body.aksi === "duplikat";
  const r = await simpanResepAdmin({
    id: body.aksi === "ubah" ? Number(body.id) || undefined : undefined,
    nama: `${String(body.nama ?? "")}${duplikat ? " (Salinan)" : ""}`,
    kategori: String(body.kategori ?? ""),
    catatan: String(body.catatan ?? ""),
    bahan: rows,
  });
  return r.ok ? NextResponse.json({ ok: true, data: r.data }) : NextResponse.json({ pesan: r.pesan }, { status: 400 });
}
