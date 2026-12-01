import { NextResponse } from "next/server";
import { db } from "@/app/lib/order/db";
import {
  buatPenggunaAuthStaf,
  hapusPenggunaAuthStaf,
  normalisasiWhatsapp,
  wajibStaf,
  type PeranStaf,
  type Staf,
} from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";
const PERAN: PeranStaf[] = ["superadmin", "admin", "kasir", "dapur", "pelayan"];
const kolomPublik = "id,nama,whatsapp,peran,aktif,dibuat_at";

export async function GET(req: Request) {
  const akses = await wajibStaf(req, ["superadmin"]);
  if (!akses.ok) return akses.respons;
  const hasil = await db<Pick<Staf, "id" | "nama" | "whatsapp" | "peran" | "aktif">[]>("staf_order", {
    q: `select=${kolomPublik}&order=nama.asc&limit=500`,
  });
  if (!hasil.ok) return NextResponse.json({ pesan: "Daftar staf tidak dapat dimuat." }, { status: 503 });
  return NextResponse.json({ staf: hasil.data });
}

export async function POST(req: Request) {
  const akses = await wajibStaf(req, ["superadmin"]);
  if (!akses.ok) return akses.respons;
  let body: { nama?: unknown; whatsapp?: unknown; peran?: unknown; password?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 }); }
  const nama = typeof body.nama === "string" ? body.nama.trim() : "";
  const whatsapp = normalisasiWhatsapp(body.whatsapp);
  const peran = body.peran as PeranStaf;
  const password = typeof body.password === "string" ? body.password : "";
  if (nama.length < 2 || nama.length > 80) return NextResponse.json({ pesan: "Nama wajib 2–80 karakter." }, { status: 400 });
  if (!whatsapp) return NextResponse.json({ pesan: "Nomor WhatsApp tidak valid." }, { status: 400 });
  if (!PERAN.includes(peran)) return NextResponse.json({ pesan: "Role staf tidak dikenal." }, { status: 400 });
  if (password.length < 12 || password.length > 128) return NextResponse.json({ pesan: "Kata sandi harus 12–128 karakter. Frasa sandi panjang lebih disarankan." }, { status: 400 });
  const sudahAda = await db<{ id: number }[]>("staf_order", { q: `select=id&whatsapp=eq.${encodeURIComponent(whatsapp)}&limit=1` });
  if (!sudahAda.ok) return NextResponse.json({ pesan: "Database staf tidak dapat diperiksa." }, { status: 503 });
  if (sudahAda.data.length) return NextResponse.json({ pesan: "Nomor WhatsApp sudah terdaftar." }, { status: 409 });
  let authId: string;
  try { authId = await buatPenggunaAuthStaf(whatsapp, password); }
  catch { return NextResponse.json({ pesan: "Akun tidak dapat dibuat. Pastikan Supabase Auth aktif dan nomor WhatsApp belum terpakai." }, { status: 502 }); }
  // Password hanya dikirim ke GoTrue untuk diproses; hash dibuat dan disimpan Supabase Auth.
  const simpan = await db<Staf[]>("staf_order", {
    method: "POST",
    prefer: "return=representation",
    body: { auth_user_id: authId, nama, whatsapp, peran, aktif: true },
  });
  if (!simpan.ok || !simpan.data?.[0]) {
    await hapusPenggunaAuthStaf(authId).catch(() => undefined);
    return NextResponse.json({ pesan: "Data staf tidak tersimpan. Akun Auth yang baru dibuat dibatalkan." }, { status: 503 });
  }
  const { id, nama: namaSimpan, whatsapp: waSimpan, peran: peranSimpan, aktif } = simpan.data[0];
  return NextResponse.json({ ok: true, staf: { id, nama: namaSimpan, whatsapp: waSimpan, peran: peranSimpan, aktif } }, { status: 201 });
}
