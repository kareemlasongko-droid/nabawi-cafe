import { NextResponse } from "next/server";
import { db } from "@/app/lib/order/db";
import { buatKodeOtp, cookieAman, hashIp, hashKodeOtp, normalisasiWhatsapp } from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";

async function kirimWhatsApp(whatsapp: string, kode: string): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim() ?? "";
  const token = process.env.TWILIO_AUTH_TOKEN?.trim() ?? "";
  const from = process.env.TWILIO_WHATSAPP_FROM?.trim() ?? "";
  const template = process.env.TWILIO_OTP_CONTENT_SID?.trim() ?? "";
  if (!sid || !token || !from || !template) return false;
  const tujuan = `whatsapp:${whatsapp}`;
  const asal = from.startsWith("whatsapp:") ? from : `whatsapp:${from}`;
  const form = new URLSearchParams({
    To: tujuan,
    From: asal,
    ContentSid: template,
    ContentVariables: JSON.stringify({ "1": kode }),
  });
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form,
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (!cookieAman(req)) return NextResponse.json({ pesan: "Asal permintaan tidak sah." }, { status: 403 });
  let body: { whatsapp?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 }); }
  const whatsapp = normalisasiWhatsapp(body.whatsapp);
  if (!whatsapp) return NextResponse.json({ pesan: "Masukkan nomor WhatsApp yang valid." }, { status: 400 });
  if (!process.env.WHATSAPP_OTP_SECRET?.trim()) {
    return NextResponse.json({ pesan: "Verifikasi WhatsApp sementara tidak tersedia. Silakan minta bantuan pelayan." }, { status: 503 });
  }
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_WHATSAPP_FROM || !process.env.TWILIO_OTP_CONTENT_SID) {
    return NextResponse.json({ pesan: "Pengiriman kode sementara tidak tersedia. Silakan minta bantuan pelayan." }, { status: 503 });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  const sejak = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const [nomorBaru, ipBaru] = await Promise.all([
    db<{ id: number; dibuat_at: string }[]>("otp_pelanggan", { q: `select=id,dibuat_at&whatsapp=eq.${encodeURIComponent(whatsapp)}&dibuat_at=gte.${encodeURIComponent(sejak)}&order=dibuat_at.desc&limit=6` }),
    db<{ id: number }[]>("otp_pelanggan", { q: `select=id&ip_hash=eq.${hashIp(ip)}&dibuat_at=gte.${encodeURIComponent(sejak)}&limit=11` }),
  ]);
  if (!nomorBaru.ok || !ipBaru.ok) return NextResponse.json({ pesan: "Layanan login sementara tidak tersedia." }, { status: 503 });
  if (nomorBaru.data.length >= 5 || ipBaru.data.length >= 10 || (nomorBaru.data[0] && Date.now() - new Date(nomorBaru.data[0].dibuat_at).getTime() < 60_000)) {
    return NextResponse.json({ pesan: "Terlalu banyak permintaan kode. Tunggu sebentar sebelum mencoba lagi." }, { status: 429 });
  }
  const kode = buatKodeOtp();
  const insert = await db("otp_pelanggan", {
    method: "POST",
    body: {
      whatsapp,
      kode_hash: hashKodeOtp(whatsapp, kode),
      ip_hash: hashIp(ip),
      kedaluwarsa_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    },
  });
  if (!insert.ok) return NextResponse.json({ pesan: "Kode tidak bisa dibuat. Coba lagi." }, { status: 503 });
  if (!(await kirimWhatsApp(whatsapp, kode))) {
    // Hapus challenge yang belum terkirim agar tidak menghambat percobaan ulang.
    await db("otp_pelanggan", { method: "DELETE", q: `whatsapp=eq.${encodeURIComponent(whatsapp)}&kode_hash=eq.${hashKodeOtp(whatsapp, kode)}` });
    console.error("customer OTP delivery failed");
    return NextResponse.json({ pesan: "Kode verifikasi belum dapat dikirim. Periksa nomor atau coba lagi nanti." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, pesan: "Kode verifikasi dikirim ke WhatsApp Anda. Kode berlaku 5 menit." });
}
