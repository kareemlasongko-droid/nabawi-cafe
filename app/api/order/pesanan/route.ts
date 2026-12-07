/**
 * POST /api/order/pesanan — pelanggan mengirim pesanan.
 *
 * Yang diperiksa di sini (berurutan, karena urutannya bagian dari aturan):
 * 1. Jam buka (P-12). Ditolak sebelum menyentuh database.
 * 2. Bentuk data (validasiPesananMasuk) — termasuk batas jumlah item.
 * 3. Nomor meja harus ada di database.
 * 4. Baru disimpan; harga diambil dari database, bukan dari browser.
 *
 * Batas per menit per perangkat (PRD bagian 13) dijaga di memori proses:
 * 5 pesanan per menit per sesi. Ini bukan pengaman kuat (server bisa
 * di-restart), tetapi cukup menahan ketukan ganda dan iseng ringan tanpa
 * menambah tabel.
 */
import { NextResponse } from "next/server";
import { cekBuka, validasiPesananMasuk } from "@/app/lib/order/aturan";
import { buatPesanan } from "@/app/lib/order/data";
import { ambilBatasBayarMenit } from "@/app/lib/order/katalog";
import { ambilJamBuka } from "@/app/lib/order/jam-buka";
import { punyaKunciServer } from "@/app/lib/order/db";
import { cookieAman, normalisasiWhatsapp } from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";

const JENDELA_MS = 60_000;
const BATAS_PER_JENDELA = 5;

const g = globalThis as unknown as { __lajuPesanan?: Map<string, number[]>; __sapuLajuPesanan?: number };
const laju = (g.__lajuPesanan ??= new Map<string, number[]>());

function terlaluSering(identitasPelanggan: string): boolean {
  const kini = Date.now();
  if (kini >= (g.__sapuLajuPesanan ?? 0)) {
    for (const [kunci, waktu] of laju) {
      const aktif = waktu.filter((t) => kini - t < JENDELA_MS);
      if (aktif.length === 0) laju.delete(kunci);
      else laju.set(kunci, aktif);
    }
    g.__sapuLajuPesanan = kini + JENDELA_MS;
  }

  const daftar = laju.get(identitasPelanggan) ?? [];
  if (daftar.length >= BATAS_PER_JENDELA) return true;
  // Periksa identitas yang diverifikasi, bukan `sesi` kiriman browser yang
  // bebas diganti untuk melewati batas pesanan.
  laju.delete(identitasPelanggan);
  laju.set(identitasPelanggan, [...daftar, kini]);
  if (laju.size > 10_000) {
    for (const kunci of laju.keys()) {
      laju.delete(kunci);
      if (laju.size <= 8_000) break;
    }
  }
  return false;
}

export async function POST(req: Request) {
  if (!cookieAman(req)) return NextResponse.json({ pesan: "Asal permintaan tidak sah." }, { status: 403 });
  let badan: unknown;
  try {
    badan = await req.json();
  } catch {
    return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 });
  }

  /*
    1. Jam buka (P-12).

    `lewatiJamBuka` HANYA berlaku di mode demo dan hanya untuk pengujian.
    Tanpa ini, alat uji hanya bisa berjalan pada jam operasional cafe —
    dan kegagalan "pesanan terkirim" yang muncul di luar jam buka mudah
    disalahartikan sebagai bug. Di mode sungguhan (kunci server terpasang)
    flag ini diabaikan sepenuhnya, jadi tidak ada jalan memesan di luar jam.
  */
  const bolehLewati =
    !punyaKunciServer() &&
    badan !== null &&
    typeof badan === "object" &&
    (badan as { lewatiJamBuka?: boolean }).lewatiJamBuka === true;

  const jamAktif = await ambilJamBuka();
  const buka = cekBuka(new Date(), jamAktif.jam);
  if (!buka.buka && !bolehLewati) {
    return NextResponse.json({ pesan: buka.alasan, kode: "tutup" }, { status: 409 });
  }

  // 2. Validasi
  const v = validasiPesananMasuk(badan);
  if (!v.ok) return NextResponse.json({ pesan: v.pesan }, { status: 400 });
  const noWaBersih = normalisasiWhatsapp(v.bersih.no_wa);
  if (!noWaBersih) {
    return NextResponse.json({ pesan: "Format nomor WhatsApp tidak valid." }, { status: 400 });
  }

  // Batas laju per sesi perangkat
  if (terlaluSering(v.bersih.sesi)) {
    return NextResponse.json(
      { pesan: "Terlalu banyak pesanan dari perangkat ini. Tunggu sebentar." },
      { status: 429 }
    );
  }

  // 3-4. Simpan
  /*
    PESANAN PELANGGAN WAJIB MENDARAT DI DATABASE.

    Dulu, tanpa kunci server, pesanan "berhasil" dikirim ke store di
    memori: pelanggan melihat konfirmasi, nomor pesanan keluar, dan tidak
    ada satu pun yang sampai ke kasir atau dapur. Itu kegagalan yang paling
    mahal di sistem ini — tamu duduk menunggu makanan yang tidak pernah
    masuk pesanan.

    Karena itu tanpa kunci server pesanan DITOLAK, dengan pesan yang bisa
    dibaca tamu ("panggil pelayan"), bukan pesan teknis soal env.
  */
  if (!punyaKunciServer()) {
    return NextResponse.json(
      {
        pesan:
          "Pesanan belum bisa dikirim lewat aplikasi. Silakan panggil pelayan " +
          "untuk mencatat pesanan Anda.",
      },
      { status: 503 }
    );
  }

  const batasBayarMenit = await ambilBatasBayarMenit();
  const hasil = await buatPesanan({ ...v.bersih, no_wa: noWaBersih, batasBayarMenit });
  if (!hasil.ok) {
    const teknis = /database|supabase|postgrest|pgrst|sql|constraint|relation|schema|foreign key|permission denied|ECONN|fetch failed|timed? ?out/i.test(hasil.pesan);
    if (teknis) console.error("customer order write failed", hasil.pesan);
    return NextResponse.json(
      {
        pesan: teknis
          ? "Pesanan belum bisa diproses saat ini. Coba lagi sebentar atau panggil pelayan."
          : hasil.pesan,
      },
      { status: teknis ? 503 : 400 }
    );
  }

  return NextResponse.json(hasil.data);
}

/**
 * GET /api/order/pesanan?sesi=... — pesanan pelanggan berdasarkan sesi perangkat.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const sesi = (url.searchParams.get("sesi") ?? "").trim();
  if (!sesi) return NextResponse.json({ pesanan: [] });

  if (!punyaKunciServer()) {
    /*
      Tidak ada pesanan karangan. Tamu yang pesanannya ditolak memang tidak
      punya pesanan, dan daftar kosong adalah jawaban yang benar.
    */
    return NextResponse.json({ pesanan: [], demo: true });
  }

  const { db } = await import("@/app/lib/order/db");
  const { dokuSiap, sinkronStatusDokuPesanan } = await import("@/app/lib/order/doku");
  type BarisPesananPelanggan = {
    id: number;
    sesi_id: string;
    nomor: string;
    status: string;
    created_at: string;
    total_item: number;
    status_bayar: string;
    metode_bayar: string | null;
    kedaluwarsa_at: string | null;
    tagihan_id: number | null;
  };
  const qPesanan = `select=id,sesi_id,nomor,status,created_at,total_item,status_bayar,metode_bayar,kedaluwarsa_at,tagihan_id&sesi_id=eq.${encodeURIComponent(sesi)}&order=created_at.desc&limit=40`;
  let res = await db<BarisPesananPelanggan[]>("pesanan", { q: qPesanan });

  if (!res.ok) {
    console.error("customer order list failed", res.pesan);
    return NextResponse.json({ pesan: "Riwayat pesanan sementara tidak dapat dimuat.", pesanan: [] }, { status: 503 });
  }

  if (dokuSiap()) {
    const menungguOnline = res.data.filter(
      (p) => p.status_bayar === "menunggu" && (p.metode_bayar === "online" || p.metode_bayar === "doku"),
    );
    if (menungguOnline.length > 0) {
      const hasilSinkron = await Promise.all(
        menungguOnline.map((p) => sinkronStatusDokuPesanan(p.id)),
      );
      if (hasilSinkron.some(Boolean)) {
        const ulang = await db<BarisPesananPelanggan[]>("pesanan", { q: qPesanan });
        if (ulang.ok) res = ulang;
      }
    }
  }
  /*
    Total tagihan ikut dikirim untuk pesanan yang menunggu bayar: portal
    menampilkannya di layar pembayaran, dan mengambilnya satu per satu
    lewat request terpisah akan memperlambat checkout di jaringan kafe.

    Tagihan diambil lewat `tagihan_id` milik pesanan — bukan lewat meja.
    Semenjak tagihan per-pesanan, satu meja bisa punya beberapa tagihan,
    dan mengambil yang salah berarti tamu melihat nominal orang lain.
  */
  const perluTotal = res.data
    .filter((p) => p.status_bayar === "menunggu")
    .map((p) => (p as { tagihan_id?: number | null }).tagihan_id)
    .filter((x): x is number => typeof x === "number");

  const petaTotal = new Map<number, number>();
  if (perluTotal.length > 0) {
    const tag = await db<{ id: number; total: number }[]>("tagihan", {
      q: `select=id,total&id=in.(${perluTotal.join(",")})`,
    });
    if (tag.ok) for (const t of tag.data) petaTotal.set(t.id, t.total);
  }

  return NextResponse.json({
    pesanan: res.data.map((p) => ({
      ...p,
      total: petaTotal.get((p as { tagihan_id?: number | null }).tagihan_id ?? -1) ?? null,
    })),
  });
}
