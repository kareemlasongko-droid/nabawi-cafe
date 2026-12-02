import { NextResponse } from "next/server";
import { COOKIE_PELANGGAN, COOKIE_STAF, cookieAman, hapusCookieSesi, hapusSesiPelanggan, hapusSesiStaf } from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!cookieAman(req)) {
    return NextResponse.json({ pesan: "Asal permintaan tidak sah." }, { status: 403 });
  }
  const [stafDicabut, pelangganDicabut] = await Promise.all([
    hapusSesiStaf(req),
    hapusSesiPelanggan(req),
  ]);
  if (!stafDicabut || !pelangganDicabut) {
    // Jangan menyatakan logout berhasil bila pencabutan di server gagal;
    // pertahankan cookie supaya pengguna dapat mencoba kembali.
    return NextResponse.json({ pesan: "Sesi belum berhasil dicabut. Coba lagi." }, { status: 503 });
  }
  const res = NextResponse.json({ ok: true });
  hapusCookieSesi(res, COOKIE_STAF, req);
  hapusCookieSesi(res, COOKIE_PELANGGAN, req);
  return res;
}
