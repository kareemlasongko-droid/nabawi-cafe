import { NextResponse } from "next/server";
import { db } from "@/app/lib/order/db";
import {
  COOKIE_PELANGGAN,
  cookieAman,
  hashKodeOtp,
  kodeOtpCocok,
  normalisasiWhatsapp,
  setCookieSesi,
  terbitkanSesiPelanggan,
} from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!cookieAman(req)) return NextResponse.json({ pesan: "Asal permintaan tidak sah." }, { status: 403 });
  let body: { whatsapp?: unknown; kode?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 }); }
  const whatsapp = normalisasiWhatsapp(body.whatsapp);
  const kode = typeof body.kode === "string" ? body.kode.trim() : "";
  if (!whatsapp || !/^\d{6}$/.test(kode)) return NextResponse.json({ pesan: "Nomor WhatsApp atau kode tidak benar." }, { status: 400 });
  let tersimpan: string;
  try { tersimpan = hashKodeOtp(whatsapp, kode); } catch { return NextResponse.json({ pesan: "Verifikasi WhatsApp sementara tidak tersedia. Silakan minta bantuan pelayan." }, { status: 503 }); }
  const daftar = await db<{ id: number; kode_hash: string; percobaan: number }[]>("otp_pelanggan", {
    q: `select=id,kode_hash,percobaan&whatsapp=eq.${encodeURIComponent(whatsapp)}&dipakai_at=is.null&kedaluwarsa_at=gt.${encodeURIComponent(new Date().toISOString())}&order=dibuat_at.desc&limit=1`,
  });
  if (!daftar.ok || !daftar.data[0]) return NextResponse.json({ pesan: "Kode tidak berlaku atau sudah kedaluwarsa. Minta kode baru." }, { status: 400 });
  const otp = daftar.data[0];
  if (otp.percobaan >= 5) return NextResponse.json({ pesan: "Batas percobaan tercapai. Minta kode baru." }, { status: 429 });
  if (!kodeOtpCocok(otp.kode_hash, tersimpan)) {
    // Compare-and-swap: dua percobaan paralel tidak boleh sama-sama memakai
    // nilai counter lama dan melampaui batas lima kali.
    const naik = await db<{ id: number }[]>("otp_pelanggan", {
      method: "PATCH",
      q: `id=eq.${otp.id}&percobaan=eq.${otp.percobaan}&dipakai_at=is.null`,
      body: { percobaan: otp.percobaan + 1 },
      prefer: "return=representation",
    });
    if (!naik.ok) return NextResponse.json({ pesan: "Verifikasi sementara tidak tersedia. Coba lagi nanti." }, { status: 503 });
    if (naik.data.length === 0) return NextResponse.json({ pesan: "Batas percobaan tercapai atau kode sudah digunakan. Minta kode baru." }, { status: 429 });
    return NextResponse.json({ pesan: "Kode tidak benar." }, { status: 401 });
  }
  const tandai = await db<{ id: number }[]>("otp_pelanggan", {
    method: "PATCH",
    q: `id=eq.${otp.id}&dipakai_at=is.null&percobaan=eq.${otp.percobaan}`,
    body: { dipakai_at: new Date().toISOString() },
    prefer: "return=representation",
  });
  if (!tandai.ok) return NextResponse.json({ pesan: "Verifikasi sementara tidak tersedia. Coba lagi nanti." }, { status: 503 });
  if (tandai.data.length === 0) return NextResponse.json({ pesan: "Kode sudah digunakan. Minta kode baru." }, { status: 409 });
  try {
    const token = await terbitkanSesiPelanggan(whatsapp);
    const res = NextResponse.json({ ok: true, whatsapp });
    setCookieSesi(res, COOKIE_PELANGGAN, token, 30 * 24 * 60 * 60, req);
    return res;
  } catch {
    return NextResponse.json({ pesan: "Sesi pelanggan tidak bisa dibuat. Coba lagi." }, { status: 503 });
  }
}
