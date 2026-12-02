import { NextResponse } from "next/server";
import { cookieAman } from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";

/**
 * Endpoint lama yang pernah menerbitkan sesi hanya berdasarkan nomor telepon.
 * Ditutup agar klien lama tidak dapat melewati OTP; login pelanggan wajib
 * menggunakan /kirim lalu /verifikasi.
 */
export async function POST(req: Request) {
  if (!cookieAman(req)) {
    return NextResponse.json({ pesan: "Asal permintaan tidak sah." }, { status: 403 });
  }
  return NextResponse.json(
    { pesan: "Verifikasi WhatsApp diperlukan. Minta kode baru untuk melanjutkan." },
    { status: 410 }
  );
}
