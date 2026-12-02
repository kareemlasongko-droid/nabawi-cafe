import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db, ambilAnonKey, ambilServiceKey, ambilSupabaseUrl } from "./db";

export type PeranStaf = "superadmin" | "admin" | "kasir" | "dapur" | "pelayan";
export type Staf = {
  id: number;
  auth_user_id: string;
  nama: string;
  whatsapp: string;
  peran: PeranStaf;
  aktif: boolean;
};
export type PelangganLogin = { whatsapp: string };

export const COOKIE_STAF = "nabawi-staf";
export const COOKIE_PELANGGAN = "nabawi-pelanggan";
const LAMA_SESI_PELANGGAN_DETIK = 30 * 24 * 60 * 60;

export function normalisasiWhatsapp(nilai: unknown): string | null {
  if (typeof nilai !== "string") return null;
  const mentah = nilai.trim();
  if (!mentah) return null;
  let angka = mentah.replace(/[^0-9]/g, "");
  if (mentah.startsWith("+")) {
    // Sudah E.164; pertahankan kode negara yang diketik.
  } else if (angka.startsWith("00")) {
    angka = angka.slice(2);
  } else if (angka.startsWith("0")) {
    angka = "62" + angka.slice(1);
  } else if (angka.startsWith("8")) {
    angka = "62" + angka;
  }
  if (angka.length < 8 || angka.length > 15 || angka.startsWith("0")) return null;
  return `+${angka}`;
}

export const emailAuthStaf = (whatsapp: string) =>
  `staf-${whatsapp.replace(/\D/g, "")}@akun.nabawi.invalid`;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const kodeOtpHash = (whatsapp: string, kode: string) => {
  const rahasia = process.env.WHATSAPP_OTP_SECRET?.trim();
  if (!rahasia) throw new Error("WHATSAPP_OTP_SECRET belum disetel.");
  return createHmac("sha256", rahasia).update(`${whatsapp}:${kode}`).digest("hex");
};

function cookieDariHeader(header: string | null, nama: string): string | null {
  if (!header) return null;
  for (const bagian of header.split(";")) {
    const [k, ...v] = bagian.trim().split("=");
    if (k === nama) {
      try {
        return decodeURIComponent(v.join("="));
      } catch {
        // Cookie rusak dari request luar tidak boleh menjatuhkan seluruh route.
        return null;
      }
    }
  }
  return null;
}

async function stafDariToken(token: string | null): Promise<Staf | null> {
  if (!token || !/^[A-Za-z0-9_-]{40,80}$/.test(token)) return null;
  const sesi = await db<{ staf_id: number; kedaluwarsa_at: string | null }[]>("sesi_staf_order", {
    q: `select=staf_id,kedaluwarsa_at&token_hash=eq.${hashToken(token)}&limit=1`,
  });
  if (!sesi.ok || !sesi.data[0]) return null;
  const kedaluwarsa = sesi.data[0].kedaluwarsa_at;
  if (kedaluwarsa && new Date(kedaluwarsa).getTime() <= Date.now()) return null;
  const staf = await db<Staf[]>("staf_order", {
    q: `select=id,auth_user_id,nama,whatsapp,peran,aktif&id=eq.${sesi.data[0].staf_id}&aktif=eq.true&limit=1`,
  });
  return staf.ok ? staf.data[0] ?? null : null;
}

export async function stafDariRequest(req: Request): Promise<Staf | null> {
  return stafDariToken(cookieDariHeader(req.headers.get("cookie"), COOKIE_STAF));
}

export async function stafDariServer(): Promise<Staf | null> {
  const jar = await cookies();
  return stafDariToken(jar.get(COOKIE_STAF)?.value ?? null);
}

export async function pelangganDariRequest(req: Request): Promise<PelangganLogin | null> {
  const token = cookieDariHeader(req.headers.get("cookie"), COOKIE_PELANGGAN);
  if (!token || !/^[A-Za-z0-9_-]{40,80}$/.test(token)) return null;
  const sesi = await db<{ whatsapp: string }[]>("sesi_pelanggan_order", {
    q: `select=whatsapp&token_hash=eq.${hashToken(token)}&kedaluwarsa_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`,
  });
  return sesi.ok && sesi.data[0] ? { whatsapp: sesi.data[0].whatsapp } : null;
}

export async function pelangganDariServer(): Promise<PelangganLogin | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE_PELANGGAN)?.value ?? null;
  if (!token || !/^[A-Za-z0-9_-]{40,80}$/.test(token)) return null;
  const sesi = await db<{ whatsapp: string }[]>("sesi_pelanggan_order", {
    q: `select=whatsapp&token_hash=eq.${hashToken(token)}&kedaluwarsa_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`,
  });
  return sesi.ok && sesi.data[0] ? { whatsapp: sesi.data[0].whatsapp } : null;
}

export type HasilAksesStaf = { ok: true; staf: Staf } | { ok: false; respons: NextResponse };
export async function wajibStaf(req: Request, peran: PeranStaf[] = []): Promise<HasilAksesStaf> {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase()) && !cookieAman(req)) {
    return { ok: false, respons: NextResponse.json({ pesan: "Asal permintaan tidak sah." }, { status: 403 }) };
  }
  const staf = await stafDariRequest(req);
  if (!staf) return { ok: false, respons: NextResponse.json({ pesan: "Silakan masuk sebagai staf." }, { status: 401 }) };
  if (peran.length && !peran.includes(staf.peran)) {
    return { ok: false, respons: NextResponse.json({ pesan: "Akun ini tidak memiliki akses untuk tindakan tersebut." }, { status: 403 }) };
  }
  return { ok: true, staf };
}

export function cookieAman(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // navigasi/klien non-browser; mutasi JSON tetap sama-origin di browser
  try {
    const target = new URL(req.url);
    const asal = new URL(origin);
    // Jangan percaya `x-forwarded-host` dari request: header itu bisa
    // dipalsukan klien dan membuat Origin asing tampak same-origin.
    const host = (req.headers.get("host") || target.host).toLowerCase();
    return (
      asal.host.toLowerCase() === host &&
      asal.host.toLowerCase() === target.host.toLowerCase() &&
      ["https:", "http:"].includes(asal.protocol)
    );
  } catch {
    return false;
  }
}

export function setCookieSesi(res: NextResponse, nama: string, token: string, maxAge: number | undefined, req: Request) {
  const secure = process.env.NODE_ENV === "production" || new URL(req.url).protocol === "https:";
  res.cookies.set(nama, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    ...(maxAge === undefined ? {} : { maxAge }),
  });
}

export function hapusCookieSesi(res: NextResponse, nama: string, req: Request) {
  const secure = process.env.NODE_ENV === "production" || new URL(req.url).protocol === "https:";
  res.cookies.set(nama, "", { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 0 });
}

async function supabaseAuth(path: string, method: string, body: unknown, admin = false) {
  const url = ambilSupabaseUrl();
  const key = admin ? ambilServiceKey() : ambilAnonKey();
  if (!url || !key) throw new Error("Konfigurasi Supabase Auth belum lengkap.");
  const res = await fetch(`${url}/auth/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      ...(admin ? { Authorization: `Bearer ${key}` } : {}),
      "Content-Type": "application/json",
    },
    ...(method === "DELETE" ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  const teks = await res.text();
  let data: Record<string, unknown> = {};
  try { data = teks ? JSON.parse(teks) : {}; } catch { /* handled below */ }
  if (!res.ok) throw new Error(typeof data.msg === "string" ? data.msg : typeof data.message === "string" ? data.message : `Supabase Auth menolak permintaan (${res.status}).`);
  return data;
}

export async function loginPasswordStaf(whatsapp: string, password: string): Promise<{ userId: string } | null> {
  try {
    const hasil = await supabaseAuth("token?grant_type=password", "POST", {
      email: emailAuthStaf(whatsapp),
      password,
    });
    const user = hasil.user as { id?: string } | undefined;
    return typeof user?.id === "string" ? { userId: user.id } : null;
  } catch {
    return null;
  }
}

export async function buatPenggunaAuthStaf(whatsapp: string, password: string): Promise<string> {
  const hasil = await supabaseAuth("admin/users", "POST", {
    email: emailAuthStaf(whatsapp),
    password,
    email_confirm: true,
    user_metadata: { jenis: "staf_nabawi" },
  }, true);
  const id = hasil.id;
  if (typeof id !== "string") throw new Error("Supabase Auth tidak mengembalikan id pengguna.");
  return id;
}

export async function perbaruiPasswordAuthStaf(userId: string, password: string): Promise<void> {
  await supabaseAuth(`admin/users/${encodeURIComponent(userId)}`, "PUT", { password }, true);
}

export async function hapusPenggunaAuthStaf(userId: string): Promise<void> {
  await supabaseAuth(`admin/users/${encodeURIComponent(userId)}`, "DELETE", {}, true);
}

export async function terbitkanSesiStaf(stafId: number): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const simpan = await db("sesi_staf_order", {
    method: "POST",
    body: {
      token_hash: hashToken(token),
      staf_id: stafId,
      kedaluwarsa_at: null,
    },
  });
  if (!simpan.ok) throw new Error(simpan.pesan);
  return token;
}

export async function hapusSesiStaf(req: Request): Promise<boolean> {
  const token = cookieDariHeader(req.headers.get("cookie"), COOKIE_STAF);
  if (!token) return true;
  const hasil = await db("sesi_staf_order", { method: "DELETE", q: `token_hash=eq.${hashToken(token)}` });
  return hasil.ok;
}

export async function terbitkanSesiPelanggan(whatsapp: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const simpan = await db("sesi_pelanggan_order", {
    method: "POST",
    body: {
      token_hash: hashToken(token),
      whatsapp,
      kedaluwarsa_at: new Date(Date.now() + LAMA_SESI_PELANGGAN_DETIK * 1000).toISOString(),
    },
  });
  if (!simpan.ok) throw new Error(simpan.pesan);
  return token;
}

export async function hapusSesiPelanggan(req: Request): Promise<boolean> {
  const token = cookieDariHeader(req.headers.get("cookie"), COOKIE_PELANGGAN);
  if (!token) return true;
  const hasil = await db("sesi_pelanggan_order", { method: "DELETE", q: `token_hash=eq.${hashToken(token)}` });
  return hasil.ok;
}

export function hashKodeOtp(whatsapp: string, kode: string) {
  return kodeOtpHash(whatsapp, kode);
}
export function kodeOtpCocok(disimpan: string, aktual: string) {
  const a = Buffer.from(disimpan, "hex");
  const b = Buffer.from(aktual, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
export function buatKodeOtp() {
  const b = randomBytes(4).readUInt32BE(0) % 1_000_000;
  return String(b).padStart(6, "0");
}
export function hashIp(ip: string) {
  return createHash("sha256").update(ip).digest("hex");
}
export { LAMA_SESI_PELANGGAN_DETIK };
