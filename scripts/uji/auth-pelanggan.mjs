/**
 * Uji sesi OTP pelanggan. WAJIB hanya ke aplikasi lokal + PostgREST tiruan.
 * Seed OTP dilakukan langsung ke database tiruan dan tidak pernah menyentuh
 * data produksi.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";

const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const SUPA = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const SECRET = process.env.WHATSAPP_OTP_SECRET ?? "";
const loopback = (host) => host === "localhost" || host === "127.0.0.1" || host === "[::1]";
if (!loopback(new URL(BASE).hostname) || !SUPA || !loopback(new URL(SUPA).hostname) || !KEY || !SECRET) {
  throw new Error("Uji OTP hanya berjalan dengan BASE/SUPABASE_URL loopback, kunci tiruan, dan WHATSAPP_OTP_SECRET uji.");
}

let lulus = 0;
let gagal = 0;
function cek(nama, ok, detail = "") {
  if (ok) { lulus++; console.log(`  LULUS  ${nama}${detail ? ` — ${detail}` : ""}`); }
  else { gagal++; console.log(`  GAGAL  ${nama}${detail ? ` — ${detail}` : ""}`); }
}
const headersDb = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Prefer: "return=representation" };
async function insert(table, body) {
  const r = await fetch(`${SUPA}/rest/v1/${table}`, { method: "POST", headers: headersDb, body: JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) throw new Error(`seed lokal ${table}: HTTP ${r.status} ${text}`);
  return JSON.parse(text)[0];
}
async function kirim(whatsapp, kode) {
  const r = await fetch(`${BASE}/api/order/auth/pelanggan/verifikasi`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ whatsapp, kode }),
  });
  return { status: r.status, data: await r.json(), cookie: r.headers.get("set-cookie") ?? "" };
}
async function seed(whatsapp, kode) {
  const now = Date.now();
  await insert("otp_pelanggan", {
    whatsapp,
    kode_hash: createHmac("sha256", SECRET).update(`${whatsapp}:${kode}`).digest("hex"),
    ip_hash: createHash("sha256").update("uji-lokal").digest("hex"),
    dibuat_at: new Date(now).toISOString(),
    kedaluwarsa_at: new Date(now + 5 * 60_000).toISOString(),
    percobaan: 0,
    dipakai_at: null,
  });
}

const nomorSah = `+628${String(Date.now()).slice(-9)}`;
await seed(nomorSah, "123456");
const sah = await kirim(nomorSah, "123456");
cek("kode benar membuat sesi pelanggan", sah.status === 200 && sah.data?.ok === true, `HTTP ${sah.status}`);
cek("respons menetapkan cookie HttpOnly", /HttpOnly/i.test(sah.cookie));
cek("respons tidak mengembalikan token sesi", !JSON.stringify(sah.data).includes("nabawi-pelanggan"));
const token = /nabawi-pelanggan=([^;]+)/.exec(sah.cookie)?.[1];
if (token) {
  const hash = createHash("sha256").update(decodeURIComponent(token)).digest("hex");
  const sesi = await fetch(`${SUPA}/rest/v1/sesi_pelanggan_order?select=whatsapp,kedaluwarsa_at&token_hash=eq.${hash}`, { headers: headersDb }).then((r) => r.json());
  cek("token tersimpan sebagai hash dan masa sesi sekitar 30 hari", sesi[0]?.whatsapp === nomorSah && new Date(sesi[0].kedaluwarsa_at).getTime() > Date.now() + 29 * 24 * 60 * 60_000);
}
const replay = await kirim(nomorSah, "123456");
cek("kode OTP sekali pakai ditolak saat dipakai ulang", replay.status === 400, `HTTP ${replay.status}`);

const nomorSalah = `+628${String(Date.now() - 17).slice(-9)}`;
await seed(nomorSalah, "654321");
const paralel = await Promise.all(Array.from({ length: 8 }, () => kirim(nomorSalah, "000000")));
const percobaan = await fetch(`${SUPA}/rest/v1/otp_pelanggan?select=percobaan&whatsapp=eq.${encodeURIComponent(nomorSalah)}&dipakai_at=is.null`, { headers: headersDb }).then((r) => r.json());
cek("percobaan OTP paralel tetap memakai compare-and-swap", (percobaan[0]?.percobaan ?? 99) <= 5, `counter ${percobaan[0]?.percobaan}; status ${paralel.map((r) => r.status).join(",")}`);
for (let i = percobaan[0]?.percobaan ?? 0; i < 5; i++) await kirim(nomorSalah, "000000");
const terakhir = await kirim(nomorSalah, "000000");
cek("enam percobaan salah tidak melewati batas lima", terakhir.status === 429, `HTTP ${terakhir.status}`);

console.log(`\n═══ ${lulus} lulus, ${gagal} gagal ═══`);
if (gagal) process.exit(1);
