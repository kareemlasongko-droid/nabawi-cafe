import { NextResponse } from "next/server";
import { db } from "@/app/lib/order/db";
import {
  perbaruiPasswordAuthStaf,
  wajibStaf,
  type PeranStaf,
  type Staf,
} from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";
const PERAN: PeranStaf[] = ["superadmin", "admin", "kasir", "dapur", "pelayan"];

type Param = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Param) {
  const akses = await wajibStaf(req, ["superadmin"]);
  if (!akses.ok) return akses.respons;
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ pesan: "ID staf tidak valid." }, { status: 400 });
  let body: { nama?: unknown; peran?: unknown; aktif?: unknown; password?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 }); }
  const sebelumnya = await db<Staf[]>("staf_order", { q: `select=id,auth_user_id,nama,whatsapp,peran,aktif&id=eq.${id}&limit=1` });
  if (!sebelumnya.ok || !sebelumnya.data[0]) return NextResponse.json({ pesan: "Staf tidak ditemukan." }, { status: 404 });
  const staf = sebelumnya.data[0];
  const peranBaru = body.peran === undefined ? staf.peran : body.peran as PeranStaf;
  const aktifBaru = body.aktif === undefined ? staf.aktif : body.aktif;
  if (!PERAN.includes(peranBaru)) return NextResponse.json({ pesan: "Role staf tidak dikenal." }, { status: 400 });
  if (typeof aktifBaru !== "boolean") return NextResponse.json({ pesan: "Status aktif harus boolean." }, { status: 400 });
  const nama = body.nama === undefined ? staf.nama : typeof body.nama === "string" ? body.nama.trim() : "";
  if (nama.length < 2 || nama.length > 80) return NextResponse.json({ pesan: "Nama wajib 2–80 karakter." }, { status: 400 });
  const password = body.password === undefined ? "" : typeof body.password === "string" ? body.password : "!invalid";
  if (password && (password.length < 12 || password.length > 128)) return NextResponse.json({ pesan: "Kata sandi harus 12–128 karakter." }, { status: 400 });
  if (staf.peran === "superadmin" && staf.aktif && (!aktifBaru || peranBaru !== "superadmin")) {
    const admins = await db<{ id: number }[]>("staf_order", { q: "select=id&peran=eq.superadmin&aktif=eq.true&limit=2" });
    if (!admins.ok) return NextResponse.json({ pesan: "Jumlah superadmin aktif tidak bisa diperiksa." }, { status: 503 });
    if (admins.data.length <= 1) return NextResponse.json({ pesan: "Superadmin aktif terakhir tidak boleh dinonaktifkan atau diturunkan rolenya." }, { status: 409 });
  }
  if (password) {
    try { await perbaruiPasswordAuthStaf(staf.auth_user_id, password); }
    catch { return NextResponse.json({ pesan: "Kata sandi tidak dapat diperbarui di Supabase Auth." }, { status: 502 }); }
  }
  if (!aktifBaru || password) {
    const hapusSesi = await db("sesi_staf_order", { method: "DELETE", q: `staf_id=eq.${id}` });
    if (!hapusSesi.ok) return NextResponse.json({ pesan: "Perubahan disimpan, tetapi sesi lama gagal dicabut. Coba lagi." }, { status: 503 });
  }
  const simpan = await db<Staf[]>("staf_order", {
    method: "PATCH",
    q: `id=eq.${id}&select=id,nama,whatsapp,peran,aktif`,
    prefer: "return=representation",
    body: { nama, peran: peranBaru, aktif: aktifBaru },
  });
  if (!simpan.ok || !simpan.data[0]) return NextResponse.json({ pesan: simpan.ok ? "Staf tidak tersimpan." : simpan.pesan }, { status: 503 });
  const { id: staffId, nama: staffNama, whatsapp, peran, aktif } = simpan.data[0];
  return NextResponse.json({ ok: true, staf: { id: staffId, nama: staffNama, whatsapp, peran, aktif }, passwordDiperbarui: Boolean(password) });
}

export async function DELETE(req: Request, { params }: Param) {
  const akses = await wajibStaf(req, ["superadmin"]);
  if (!akses.ok) return akses.respons;
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ pesan: "ID staf tidak valid." }, { status: 400 });
  const daftar = await db<Staf[]>("staf_order", { q: `select=id,auth_user_id,nama,whatsapp,peran,aktif&id=eq.${id}&limit=1` });
  if (!daftar.ok || !daftar.data[0]) return NextResponse.json({ pesan: "Staf tidak ditemukan." }, { status: 404 });
  const target = daftar.data[0];
  if (target.peran === "superadmin" && target.aktif) {
    const admins = await db<{ id: number }[]>("staf_order", { q: "select=id&peran=eq.superadmin&aktif=eq.true&limit=2" });
    if (!admins.ok) return NextResponse.json({ pesan: "Jumlah superadmin aktif tidak bisa diperiksa." }, { status: 503 });
    if (admins.data.length <= 1) return NextResponse.json({ pesan: "Superadmin aktif terakhir tidak boleh dinonaktifkan." }, { status: 409 });
  }
  const update = await db("staf_order", { method: "PATCH", q: `id=eq.${id}`, body: { aktif: false } });
  const cabut = await db("sesi_staf_order", { method: "DELETE", q: `staf_id=eq.${id}` });
  if (!update.ok || !cabut.ok) return NextResponse.json({ pesan: "Akun tidak berhasil dinonaktifkan sepenuhnya." }, { status: 503 });
  // Akun Auth tetap ada untuk menjaga jejak audit; `aktif=false` memblokir login aplikasi.
  return NextResponse.json({ ok: true, dinonaktifkan: true });
}
