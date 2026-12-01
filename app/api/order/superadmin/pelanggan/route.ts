import { NextResponse } from "next/server";
import { db } from "@/app/lib/order/db";
import { wajibStaf } from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const akses = await wajibStaf(req, ["superadmin"]);
  if (!akses.ok) return akses.respons;
  const hasil = await db<{ whatsapp: string; nama: string | null; terakhir_pesan: string | null }[]>("pelanggan_superadmin", {
    q: "select=whatsapp,nama,terakhir_pesan&order=terakhir_pesan.desc.nullslast&limit=1000",
  });
  if (!hasil.ok) return NextResponse.json({ pesan: "Daftar pelanggan tidak dapat dimuat." }, { status: 503 });
  return NextResponse.json({ pelanggan: hasil.data });
}
