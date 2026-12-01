import { NextResponse } from "next/server";
import {
  COOKIE_PELANGGAN,
  cookieAman,
  normalisasiWhatsapp,
  setCookieSesi,
  terbitkanSesiPelanggan,
} from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";

// Best-effort process-local throttle. This is not identity verification;
// phone-only access is intentionally temporary until WhatsApp OTP is ready.
const g = globalThis as unknown as { __lajuLoginPelanggan?: Map<string, number[]> };
const laju = (g.__lajuLoginPelanggan ??= new Map<string, number[]>());

function terlaluSering(ip: string): boolean {
  const now = Date.now();
  const daftar = (laju.get(ip) ?? []).filter((time) => now - time < 60_000);
  if (daftar.length >= 20) return true;
  daftar.push(now);
  laju.set(ip, daftar);
  return false;
}

export async function POST(req: Request) {
  if (!cookieAman(req)) {
    return NextResponse.json({ pesan: "Asal permintaan tidak sah." }, { status: 403 });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || req.headers.get("x-real-ip")
    || "unknown";
  if (terlaluSering(ip)) {
    return NextResponse.json({ pesan: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi." }, { status: 429 });
  }

  let body: { whatsapp?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 });
  }

  const whatsapp = normalisasiWhatsapp(body.whatsapp);
  if (!whatsapp) {
    return NextResponse.json({ pesan: "Masukkan nomor WhatsApp yang valid." }, { status: 400 });
  }

  try {
    const token = await terbitkanSesiPelanggan(whatsapp);
    const res = NextResponse.json({ ok: true, whatsapp });
    setCookieSesi(res, COOKIE_PELANGGAN, token, 30 * 24 * 60 * 60, req);
    return res;
  } catch {
    return NextResponse.json({ pesan: "Login sementara belum tersedia. Coba lagi nanti." }, { status: 503 });
  }
}
