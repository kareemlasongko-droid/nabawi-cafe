import { NextResponse } from "next/server";
import {
  COOKIE_PELANGGAN,
  cookieAman,
  hapusCookieSesi,
  hapusSesiPelanggan,
} from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!cookieAman(req)) {
    return NextResponse.json({ pesan: "Asal permintaan tidak sah." }, { status: 403 });
  }

  await hapusSesiPelanggan(req);
  const res = NextResponse.json({ ok: true });
  hapusCookieSesi(res, COOKIE_PELANGGAN, req);
  return res;
}
