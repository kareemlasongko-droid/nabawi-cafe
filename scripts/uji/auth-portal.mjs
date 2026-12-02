/**
 * Regresi keamanan portal. WAJIB hanya diarahkan ke app lokal + PostgREST tiruan.
 * Menulis staff/session dummy di mock; tidak pernah menyentuh production.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";

const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const SUPA = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const loopback = (h) => h === "localhost" || h === "127.0.0.1" || h === "[::1]";
if (!loopback(new URL(BASE).hostname) || !SUPA || !loopback(new URL(SUPA).hostname) || !KEY) {
  throw new Error("Demi keselamatan, uji auth hanya berjalan pada BASE dan SUPABASE_URL loopback dengan service key tiruan.");
}
let lulus = 0, gagal = 0;
const cek = (nama, ok, detail = "") => { if (ok) { lulus++; console.log(`  LULUS  ${nama}${detail ? ` — ${detail}` : ""}`); } else { gagal++; console.log(`  GAGAL  ${nama}${detail ? ` — ${detail}` : ""}`); } };
const headersDb = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Prefer: "return=representation" };
async function insert(table, body) {
  const r = await fetch(`${SUPA}/rest/v1/${table}`, { method: "POST", headers: headersDb, body: JSON.stringify(body) });
  const j = await r.json().catch(() => []);
  if (!r.ok) throw new Error(`seed mock ${table}: ${r.status} ${JSON.stringify(j)}`);
  return Array.isArray(j) ? j[0] : j;
}
async function req(path, { method = "GET", body, cookie = "", origin, extraHeaders = {} } = {}) {
  const headers = { ...extraHeaders, ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  return { status: r.status, location: r.headers.get("location"), data: await r.json().catch(() => null) };
}
async function session(peran, suffix, tanpaKedaluwarsa = false) {
  const staf = await insert("staf_order", { auth_user_id: randomUUID(), nama: `Uji ${peran}`, whatsapp: `+628${String(Date.now()).slice(-8)}${suffix}`, peran, aktif: true });
  const token = randomBytes(32).toString("base64url");
  await insert("sesi_staf_order", { token_hash: createHash("sha256").update(token).digest("hex"), staf_id: staf.id, kedaluwarsa_at: tanpaKedaluwarsa ? null : new Date(Date.now() + 3600_000).toISOString() });
  return { staf, cookie: `nabawi-staf=${token}` };
}

console.log("\n── Tanpa login: API staf/admin harus tertutup ──");
for (const p of ["/api/order/kasir", "/api/order/dapur", "/api/order/pelayan", "/api/order/riwayat", "/api/order/stok?lihat=bahan", "/api/order/jam-buka", "/api/order/superadmin/staf"]) {
  const r = await req(p); cek(`${p} tanpa cookie → 401`, r.status === 401, `HTTP ${r.status}`);
}
const cookieRusak = await req("/api/order/kasir", { cookie: "nabawi-staf=%E0%A4%A" });
cek("cookie berkode rusak menghasilkan 401, bukan 500", cookieRusak.status === 401, `HTTP ${cookieRusak.status}`);
const write = await req("/api/order/kasir", { method: "POST", body: { aksi: "set_tersedia", menu_id: 1, tersedia: false } });
cek("aksi ubah menu tanpa cookie ditolak", write.status === 401, `HTTP ${write.status}`);
const loginTanpaOtp = await req("/api/order/auth/pelanggan/masuk", { method: "POST", body: { whatsapp: "081234567890" } });
cek("endpoint login nomor saja ditutup", loginTanpaOtp.status === 410, `HTTP ${loginTanpaOtp.status}`);
const otpTanpaKonfigurasi = await req("/api/order/auth/pelanggan/kirim", { method: "POST", body: { whatsapp: "081234567890" } });
cek("OTP tanpa konfigurasi gagal tertutup", otpTanpaKonfigurasi.status === 503, `HTTP ${otpTanpaKonfigurasi.status}`);
cek("pesan OTP tidak membocorkan nama env/penyedia", !/WHATSAPP_OTP_SECRET|TWILIO_|secret|token|supabase/i.test(JSON.stringify(otpTanpaKonfigurasi.data)));
const customerOrder = await req("/api/order/pesanan", { method: "POST", body: { meja: "1", sesi: "uji", nama: "Uji", no_wa: "081234567890", metode_bayar: "kasir", items: [{ menu_id: 1, jumlah: 1, pilihan: [] }] } });
cek("pelanggan tanpa OTP tidak dapat mengirim pesanan", customerOrder.status === 401, `HTTP ${customerOrder.status}`);

console.log("\n── Login staf: sesi dan role ──");
const kasir = await session("kasir", "11", true);
const kasirOk = await req("/api/order/kasir", { cookie: kasir.cookie });
cek("sesi staf tanpa kedaluwarsa tetap dapat membuka API kasir", kasirOk.status === 200, `HTTP ${kasirOk.status}`);
for (const p of ["/api/order/dapur", "/api/order/jam-buka", "/api/order/superadmin/staf", "/api/order/stok?lihat=bahan"]) {
  const r = await req(p, { cookie: kasir.cookie }); cek(`role kasir tidak dapat membuka ${p}`, r.status === 403, `HTTP ${r.status}`);
}
const csrf = await req("/api/order/kasir", { method: "POST", cookie: kasir.cookie, origin: "https://attacker.invalid", body: { aksi: "bayar_tunai", pesanan_id: 9001, uang_pas: true } });
cek("mutasi dengan Origin asing ditolak", csrf.status === 403, `HTTP ${csrf.status}`);
const csrfHeaderPalsu = await req("/api/order/auth/pelanggan/kirim", {
  method: "POST",
  origin: "https://attacker.invalid",
  extraHeaders: { "x-forwarded-host": "attacker.invalid" },
  body: { whatsapp: "bad" },
});
cek("Origin asing tidak lolos dengan x-forwarded-host palsu", csrfHeaderPalsu.status === 403, `HTTP ${csrfHeaderPalsu.status}`);
const halamanKasir = await req("/order/kasir", { cookie: kasir.cookie });
cek("kasir boleh membuka portal kasir", halamanKasir.status === 200, `HTTP ${halamanKasir.status}`);
const halamanAdmin = await req("/order/admin", { cookie: kasir.cookie });
cek("kasir diarahkan dari portal admin", halamanAdmin.status === 307 && halamanAdmin.location?.includes("/order/kasir"), `HTTP ${halamanAdmin.status}`);

console.log("\n── Superadmin: daftar staf dan pelanggan ──");
const superadmin = await session("superadmin", "22");
const staf = await req("/api/order/superadmin/staf", { cookie: superadmin.cookie });
cek("superadmin dapat membaca daftar staf", staf.status === 200 && Array.isArray(staf.data?.staf), `HTTP ${staf.status}`);
cek("respons daftar tidak mengandung kolom password", !JSON.stringify(staf.data).toLowerCase().includes("password"));
const pelanggan = await req("/api/order/superadmin/pelanggan", { cookie: superadmin.cookie });
cek("superadmin dapat membaca daftar pelanggan", pelanggan.status === 200 && Array.isArray(pelanggan.data?.pelanggan), `HTTP ${pelanggan.status}`);
const halamanSuper = await req("/superadmin", { cookie: superadmin.cookie });
cek("halaman /superadmin terbuka untuk role superadmin", halamanSuper.status === 200, `HTTP ${halamanSuper.status}`);

console.log("\n── Logout: sesi server dicabut ──");
const logoutCsrf = await req("/api/order/auth/logout", { method: "POST", cookie: kasir.cookie, origin: "https://attacker.invalid" });
cek("logout lintas-origin ditolak", logoutCsrf.status === 403, `HTTP ${logoutCsrf.status}`);
const logout = await req("/api/order/auth/logout", { method: "POST", cookie: kasir.cookie });
cek("endpoint logout berhasil", logout.status === 200, `HTTP ${logout.status}`);
const setelahLogout = await req("/api/order/kasir", { cookie: kasir.cookie });
cek("cookie lama ditolak setelah logout", setelahLogout.status === 401, `HTTP ${setelahLogout.status}`);

console.log(`\n═══ ${lulus} lulus, ${gagal} gagal ═══`);
if (gagal) process.exit(1);
