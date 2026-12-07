/** GET & PATCH /api/order/biaya — baca riwayat & simpan pajak, layanan, dan pembulatan. */
import { NextResponse } from "next/server";
import { wajibStaf } from "@/app/lib/order/portal-auth";
import { db, punyaKunciServer } from "@/app/lib/order/db";
import { ambilAturan } from "@/app/lib/order/katalog";
import type { AturanBiaya } from "@/app/lib/order/aturan";

export const dynamic = "force-dynamic";

const KEYS = ["pajak_persen", "layanan_persen", "layanan_rp", "pembulatan"] as const;

export async function GET(req: Request) {
  const akses = await wajibStaf(req, ["admin", "superadmin", "kasir"]);
  if (!akses.ok) return akses.respons;
  if (!punyaKunciServer()) {
    return NextResponse.json({ aturan: await ambilAturan(), riwayat: [] });
  }

  const [aturan, log] = await Promise.all([
    ambilAturan(),
    db<
      {
        id: number;
        siapa: string;
        sebelum: AturanBiaya | null;
        sesudah: AturanBiaya | null;
        created_at: string;
      }[]
    >("log_perubahan", {
      q: "select=id,siapa,sebelum,sesudah,created_at&aksi=eq.ubah_biaya&entitas=eq.pengaturan&order=id.desc&limit=30",
    }),
  ]);

  return NextResponse.json({
    aturan,
    riwayat: log.ok ? log.data : [],
  });
}

export async function PATCH(req: Request) {
  const akses = await wajibStaf(req, ["admin", "superadmin"]);
  if (!akses.ok) return akses.respons;
  if (!punyaKunciServer()) {
    return NextResponse.json({ pesan: "Kunci server database belum dipasang, jadi biaya tidak bisa diubah." }, { status: 503 });
  }

  let badan: Partial<AturanBiaya>;
  try {
    badan = await req.json();
  } catch {
    return NextResponse.json({ pesan: "Isi permintaan tidak terbaca." }, { status: 400 });
  }

  const { pajakPersen, layananPersen, layananRp, pembulatan } = badan;
  const persenSah = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
  const rupiahSah = (n: unknown): n is number =>
    typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 100_000_000;

  if (!persenSah(pajakPersen) || !persenSah(layananPersen)) {
    return NextResponse.json({ pesan: "Persentase pajak dan layanan harus di antara 0–100%." }, { status: 400 });
  }
  if (!rupiahSah(layananRp)) {
    return NextResponse.json({ pesan: "Biaya layanan tetap harus berupa rupiah bulat yang tidak negatif." }, { status: 400 });
  }
  if (typeof pembulatan !== "number" || !Number.isSafeInteger(pembulatan) || pembulatan < 1 || pembulatan > 1_000_000) {
    return NextResponse.json({ pesan: "Pembulatan harus berupa bilangan bulat antara Rp1 dan Rp1.000.000." }, { status: 400 });
  }

  const sebelum = await ambilAturan();
  const nilai: AturanBiaya = { pajakPersen, layananPersen, layananRp, pembulatan };
  const baris = [
    { kunci: KEYS[0], nilai: String(pajakPersen), keterangan: "Persentase pajak" },
    { kunci: KEYS[1], nilai: String(layananPersen), keterangan: "Persentase biaya layanan" },
    { kunci: KEYS[2], nilai: String(layananRp), keterangan: "Biaya layanan tetap" },
    { kunci: KEYS[3], nilai: String(pembulatan), keterangan: "Pembulatan tagihan" },
  ];

  const simpan = await db("pengaturan", {
    method: "POST",
    q: "on_conflict=kunci",
    body: baris,
    prefer: "resolution=merge-duplicates,return=representation",
  });
  if (!simpan.ok) return NextResponse.json({ pesan: simpan.pesan }, { status: 502 });

  const cek = await db<{ kunci: string; nilai: string }[]>("pengaturan", {
    q: `select=kunci,nilai&kunci=in.(${KEYS.join(",")})`,
  });
  if (!cek.ok) return NextResponse.json({ pesan: cek.pesan }, { status: 502 });
  const nilaiPerKunci: Record<(typeof KEYS)[number], number> = {
    pajak_persen: pajakPersen,
    layanan_persen: layananPersen,
    layanan_rp: layananRp,
    pembulatan,
  };
  const tidakTersimpan = KEYS.some((kunci) => {
    const baris = cek.data.find((item) => item.kunci === kunci);
    return !baris || Number(baris.nilai) !== nilaiPerKunci[kunci];
  });
  if (tidakTersimpan) {
    return NextResponse.json({ pesan: "Biaya tidak tersimpan. Periksa izin tulis kunci server." }, { status: 502 });
  }

  await db("log_perubahan", {
    method: "POST",
    body: {
      siapa: akses.staf.nama,
      aksi: "ubah_biaya",
      entitas: "pengaturan",
      entitas_id: "aturan_biaya",
      sebelum,
      sesudah: nilai,
    },
  });

  return NextResponse.json({ ok: true, aturan: nilai });
}
