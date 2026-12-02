/**
 * Preload sesi superadmin sementara untuk suite HTTP yang hanya boleh
 * diarahkan ke Next lokal + PostgREST tiruan. Ini bukan bypass di aplikasi:
 * cookie dan sesi tetap melewati pemeriksaan produksi yang sama.
 *
 * Pakai: NODE_OPTIONS='--import ./scripts/uji/auth-lokal.mjs' BASE=http://127.0.0.1:3100 ...
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";

const base = process.env.BASE ?? "http://127.0.0.1:3000";
const supa = process.env.SUPABASE_URL ?? "";
let host;
try { host = new URL(base).hostname; } catch { throw new Error("BASE untuk auth-lokal tidak valid."); }
if (!/(^127\.|^localhost$|^\[::1\]$)/.test(host) || !/(^http:\/\/127\.|^http:\/\/localhost|^http:\/\/\[::1\])/.test(supa)) {
  throw new Error("auth-lokal hanya boleh dipakai dengan BASE dan SUPABASE_URL loopback lokal.");
}
const serviceKey = process.env.SUPABASE_SERVICE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
if (!serviceKey) throw new Error("auth-lokal membutuhkan SUPABASE_SERVICE_KEY dummy untuk PostgREST tiruan.");
const baseOrigin = new URL(base).origin;
const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json", Prefer: "return=representation" };
async function insert(tabel, body) {
  const res = await fetch(`${supa.replace(/\/$/, "")}/rest/v1/${tabel}`, { method: "POST", headers, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`auth-lokal gagal menyiapkan ${tabel}: ${res.status} ${text.slice(0,160)}`);
  const rows = JSON.parse(text || "[]");
  return rows[0];
}
const wa = `+628${String(Date.now()).slice(-9)}`;
const staff = await insert("staf_order", { auth_user_id: randomUUID(), nama: "Staf Uji Lokal", whatsapp: wa, peran: "superadmin", aktif: true });
const raw = randomBytes(32).toString("base64url");
const tokenHash = createHash("sha256").update(raw).digest("hex");
await insert("sesi_staf_order", { token_hash: tokenHash, staf_id: staff.id, kedaluwarsa_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() });
const cookie = `nabawi-staf=${raw}`;
const customerPhone = `+628${String(Date.now()).slice(-9)}`;
const customerRaw = randomBytes(32).toString("base64url");
await insert("sesi_pelanggan_order", {
  token_hash: createHash("sha256").update(customerRaw).digest("hex"),
  whatsapp: customerPhone,
  kedaluwarsa_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
});
const asli = globalThis.fetch.bind(globalThis);
let cookiePelanggan = `nabawi-pelanggan=${customerRaw}`;
function normalisasiWa(v) {
  if (typeof v !== "string") return null;
  let angka = v.replace(/[^0-9]/g, "");
  if (v.startsWith("+")) { /* E.164 */ }
  else if (angka.startsWith("00")) angka = angka.slice(2);
  else if (angka.startsWith("0")) angka = "62" + angka.slice(1);
  else if (angka.startsWith("8")) angka = "62" + angka;
  return angka.length >= 8 && angka.length <= 15 && !angka.startsWith("0") ? `+${angka}` : null;
}
globalThis.fetch = async (input, init = {}) => {
  const u = typeof input === "string" || input instanceof URL ? new URL(input.toString()) : new URL(input.url);
  if (u.origin !== baseOrigin) return asli(input, init);
  if (u.pathname === "/api/order/pesanan" && (init.method ?? "GET").toUpperCase() === "POST" && typeof init.body === "string") {
    try {
      const wa = normalisasiWa(JSON.parse(init.body).no_wa);
      if (wa) {
        const customerToken = randomBytes(32).toString("base64url");
        await insert("sesi_pelanggan_order", { token_hash: createHash("sha256").update(customerToken).digest("hex"), whatsapp: wa, kedaluwarsa_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() });
        cookiePelanggan = `nabawi-pelanggan=${customerToken}`;
      }
    } catch { /* request invalid: let application validate it */ }
  }
  const h = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
  h.set("cookie", [cookie, cookiePelanggan].filter(Boolean).join("; "));
  return asli(input, { ...init, headers: h });
};
