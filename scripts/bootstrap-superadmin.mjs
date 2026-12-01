#!/usr/bin/env node
/**
 * Membuat superadmin PERTAMA secara offline/terkendali setelah migrasi dijalankan.
 * Jangan menaruh kredensial di command line history atau Git; gunakan env vars.
 */
const url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/$/, "");
const key = (process.env.SUPABASE_SERVICE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
const nama = (process.env.SUPERADMIN_NAMA ?? "").trim();
const password = process.env.SUPERADMIN_PASSWORD ?? "";
let waRaw = (process.env.SUPERADMIN_WHATSAPP ?? "").trim();
if (!url || !key || !nama || !password || !waRaw) {
  console.error("Isi SUPABASE_URL, SUPABASE_SERVICE_KEY, SUPERADMIN_NAMA, SUPERADMIN_WHATSAPP, dan SUPERADMIN_PASSWORD di environment.");
  process.exit(2);
}
let angka = waRaw.replace(/[^0-9]/g, "");
if (waRaw.startsWith("+")) { /* kode negara sudah ditulis */ }
else if (angka.startsWith("00")) angka = angka.slice(2);
else if (angka.startsWith("0")) angka = "62" + angka.slice(1);
else if (angka.startsWith("8")) angka = "62" + angka;
const whatsapp = `+${angka}`;
if (!/^\+[1-9][0-9]{7,14}$/.test(whatsapp) || nama.length < 2 || nama.length > 80 || password.length < 12 || password.length > 128) {
  console.error("Nomor WhatsApp/nama tidak valid atau password di luar batas (12–128 karakter).");
  process.exit(2);
}
const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
async function response(path, method = "GET", body) {
  const r = await fetch(`${url}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
  const text = await r.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* handled */ }
  if (!r.ok) throw new Error(data.message || data.msg || `HTTP ${r.status}: ${text.slice(0, 160)}`);
  return data;
}
const email = `staf-${whatsapp.replace(/\D/g, "")}@akun.nabawi.invalid`;
let userId;
try {
  const existing = await response(`/rest/v1/staf_order?select=id&peran=eq.superadmin&limit=1`);
  if (existing.length) throw new Error("Superadmin sudah ada; bootstrap pertama ditolak.");
  const user = await response("/auth/v1/admin/users", "POST", { email, password, email_confirm: true, user_metadata: { jenis: "staf_nabawi" } });
  userId = user.id;
  if (!userId) throw new Error("Supabase Auth tidak mengembalikan user id.");
  await response("/rest/v1/staf_order", "POST", { auth_user_id: userId, nama, whatsapp, peran: "superadmin", aktif: true });
  console.log(`Superadmin dibuat: ${nama} (${whatsapp}). Masuk melalui /superadmin.`);
  console.log("Password dikelola dan di-hash oleh Supabase Auth; script tidak menampilkannya kembali.");
} catch (e) {
  if (userId) await response(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, "DELETE").catch(() => undefined);
  console.error(`Bootstrap gagal: ${e instanceof Error ? e.message : "kesalahan tidak diketahui"}`);
  process.exit(1);
}
