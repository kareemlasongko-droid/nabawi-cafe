import type { Metadata } from "next";
import { ProfilPelanggan } from "@/app/components/order/ProfilPelanggan";

export const metadata: Metadata = {
  title: "Riwayat pesanan — Nabawi Cafe & Resto",
  description: "Riwayat pesanan pelanggan Nabawi Cafe & Resto pada perangkat ini.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function HalamanProfilPelanggan({
  searchParams,
}: {
  searchParams: Promise<{ meja?: string }>;
}) {
  const { meja = "" } = await searchParams;
  return <ProfilPelanggan meja={meja} />;
}
