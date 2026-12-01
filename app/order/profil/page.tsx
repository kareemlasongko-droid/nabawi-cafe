import type { Metadata } from "next";
import { LoginPelanggan } from "@/app/components/order/LoginPelanggan";
import { ProfilPelanggan } from "@/app/components/order/ProfilPelanggan";
import { pelangganDariServer } from "@/app/lib/order/portal-auth";

export const metadata: Metadata = {
  title: "Akun pelanggan — Nabawi Cafe & Resto",
  description: "Profil dan riwayat pesanan pelanggan Nabawi Cafe & Resto.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function HalamanProfilPelanggan({
  searchParams,
}: {
  searchParams: Promise<{ meja?: string }>;
}) {
  const { meja = "" } = await searchParams;
  const pelanggan = await pelangganDariServer();
  if (!pelanggan) return <LoginPelanggan meja={meja} />;

  return <ProfilPelanggan whatsapp={pelanggan.whatsapp} meja={meja} />;
}
