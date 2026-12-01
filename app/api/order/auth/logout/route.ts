import { NextResponse } from "next/server";
import { COOKIE_PELANGGAN, COOKIE_STAF, hapusCookieSesi, hapusSesiPelanggan, hapusSesiStaf } from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await Promise.all([hapusSesiStaf(req), hapusSesiPelanggan(req)]);
  const res = NextResponse.json({ ok: true });
  hapusCookieSesi(res, COOKIE_STAF, req);
  hapusCookieSesi(res, COOKIE_PELANGGAN, req);
  return res;
}
