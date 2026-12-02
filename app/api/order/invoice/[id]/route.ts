/**
 * GET /api/order/invoice/:id — invoice satu pesanan.
 *
 * ── DUA PENGGUNA, DUA CARA MASUK ──────────────────────────────────────
 *
 *   · PELANGGAN  → wajib menyertakan `?sesi=<sesi perangkat>`.
 *                  Tanpa itu, siapa pun yang menebak nomor pesanan bisa
 *                  membaca nomor WhatsApp tamu lain — dan invoice memuat
 *                  nomor itu.
 *
 *   · KASIR      → menyertakan `?kunci=1` dan memakai kunci server.
 *                  Kasir tidak punya `sesi` milik tamu; ia bekerja dari
 *                  nomor pesanan yang dibacakan tamu di depan meja.
 *
 * Kunci server TIDAK pernah dikirim ke browser: route ini yang memutuskan
 * boleh atau tidak, dan `db()` memakai kunci server di sisi Worker saja.
 */
import { NextResponse } from "next/server";
import { normalisasiWhatsapp, pelangganDariRequest, wajibStaf } from "@/app/lib/order/portal-auth";
import { ambilInvoice } from "@/app/lib/order/invoice";
import { punyaEnvBaca, punyaKunciServer } from "@/app/lib/order/db";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!punyaEnvBaca()) {
    return NextResponse.json({ pesan: "Invoice sementara tidak dapat dimuat." }, { status: 503 });
  }

  const { id: idMentah } = await params;
  const id = Number(idMentah);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ pesan: "Nomor pesanan tidak sah." }, { status: 400 });
  }

  const url = new URL(req.url);
  const sesi = url.searchParams.get("sesi");
  const modKasir = url.searchParams.get("kunci") === "1";

  /*
    Jalur kasir hanya berguna bila kunci server benar-benar terpasang.
    Tanpa itu, `?kunci=1` akan menjadi pintu terbuka: siapa pun bisa
    menambahkan satu parameter dan membaca invoice orang lain.
  */
  if (modKasir) {
    const akses = await wajibStaf(req, ["kasir", "superadmin"]);
    if (!akses.ok) return akses.respons;
    if (!punyaKunciServer()) {
      return NextResponse.json(
        { pesan: "Kunci server belum dipasang, invoice kasir tidak bisa dibuka." },
        { status: 503 },
      );
    }
    const hasil = await ambilInvoice(id);
    if (!hasil.ok) {
      if (hasil.status >= 500) console.error("staff invoice read failed", hasil.pesan);
      return NextResponse.json(
        { pesan: hasil.status >= 500 ? "Invoice sementara tidak dapat dimuat." : hasil.pesan },
        { status: hasil.status }
      );
    }

    /*
      ── JENDELA WAKTU, BUKAN ALASAN KECANTIKAN ──────────────────────

      Route ini mewajibkan sesi staf dengan role kasir/superadmin sebelum
      membaca invoice. Batas waktu 24 jam tetap membatasi paparan data
      pelanggan lewat sesi staf aktif: kasir dapat melihat pesanan belum lunas
      atau mencetak ulang invoice yang baru dibayar hari ini. Arsip lama
      hanya tersedia lewat laporan yang juga terlindungi role staf.
    */
    const baruSaja = (() => {
      if (hasil.data.status_bayar !== "lunas") return true;
      if (!hasil.data.dibayar_at) return false;
      const t = new Date(hasil.data.dibayar_at).getTime();
      if (!Number.isFinite(t)) return false;
      return Date.now() - t <= 24 * 60 * 60 * 1000;
    })();

    if (!baruSaja) {
      return NextResponse.json(
        {
          pesan:
            "Invoice ini lebih dari 24 jam lalu. Buka lewat laporan penjualan, " +
            "bukan dari halaman kasir.",
        },
        { status: 403 },
      );
    }

    return NextResponse.json({ invoice: hasil.data });
  }

  if (!sesi) {
    return NextResponse.json(
      { pesan: "Sesi perangkat tidak dikenali. Buka invoice dari halaman pesanan Anda." },
      { status: 400 },
    );
  }
  const pelanggan = await pelangganDariRequest(req);
  if (!pelanggan) return NextResponse.json({ pesan: "Verifikasi WhatsApp diperlukan." }, { status: 401 });

  const hasil = await ambilInvoice(id, { sesi });
  if (!hasil.ok) {
    if (hasil.status >= 500) console.error("customer invoice read failed", hasil.pesan);
    return NextResponse.json(
      { pesan: hasil.status >= 500 ? "Invoice sementara tidak dapat dimuat." : hasil.pesan },
      { status: hasil.status }
    );
  }
  if (normalisasiWhatsapp(hasil.data.no_wa) !== pelanggan.whatsapp) {
    return NextResponse.json({ pesan: "Invoice ini bukan milik nomor WhatsApp Anda." }, { status: 403 });
  }

  return NextResponse.json({ invoice: hasil.data });
}
