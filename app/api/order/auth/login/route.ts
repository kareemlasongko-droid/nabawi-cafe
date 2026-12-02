import { NextResponse } from "next/server";
import { ambilServiceKey, punyaKunciServer } from "@/app/lib/order/db";
import {
  COOKIE_STAF,
  cookieAman,
  loginPasswordStaf,
  normalisasiWhatsapp,
  setCookieSesi,
  terbitkanSesiStaf,
  type Staf,
} from "@/app/lib/order/portal-auth";
import { db } from "@/app/lib/order/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!cookieAman(req)) return NextResponse.json({ pesan: "Asal permintaan tidak sah." }, { status: 403 });
  if (!punyaKunciServer() || !ambilServiceKey()) {
    return NextResponse.json({ pesan: "Login staf belum dikonfigurasi." }, { status: 503 });
  }
  let body: { whatsapp?: unknown; password?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 }); }
  const whatsapp = normalisasiWhatsapp(body.whatsapp);
  const password = typeof body.password === "string" ? body.password : "";
  if (!whatsapp || password.length < 1 || password.length > 256) {
    return NextResponse.json({ pesan: "Nomor WhatsApp atau kata sandi tidak benar." }, { status: 401 });
  }
  // Supabase Auth memverifikasi password; password tidak pernah disimpan atau dicatat aplikasi.
  const hasilLogin = await loginPasswordStaf(whatsapp, password);
  if (!hasilLogin) return NextResponse.json({ pesan: "Nomor WhatsApp atau kata sandi tidak benar." }, { status: 401 });
  const staf = await db<Staf[]>("staf_order", {
    q: `select=id,auth_user_id,nama,whatsapp,peran,aktif&whatsapp=eq.${encodeURIComponent(whatsapp)}&limit=1`,
  });
  if (!staf.ok || !staf.data[0] || !staf.data[0].aktif || staf.data[0].auth_user_id !== hasilLogin.userId) {
    return NextResponse.json({ pesan: "Akun staf tidak aktif atau tidak memiliki akses." }, { status: 403 });
  }
  try {
    const token = await terbitkanSesiStaf(staf.data[0].id);
    const res = NextResponse.json({ ok: true, staf: { nama: staf.data[0].nama, peran: staf.data[0].peran } });
    // Cookie sesi tanpa Max-Age: tetap berlaku selama sesi browser, tanpa batas 12 jam.
    setCookieSesi(res, COOKIE_STAF, token, undefined, req);
    return res;
  } catch {
    return NextResponse.json({ pesan: "Sesi tidak dapat dibuat. Coba lagi." }, { status: 503 });
  }
}
