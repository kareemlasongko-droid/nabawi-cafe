import type { Metadata } from "next";
import { LoginStaf } from "@/app/components/order/LoginStaf";

export const metadata: Metadata = { title: "Masuk staf — Nabawi Cafe", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function HalamanMasuk({ searchParams }: { searchParams: Promise<{ tujuan?: string }> }) {
  const { tujuan } = await searchParams;
  const boleh = new Set(["/superadmin", "/order/admin", "/order/kasir", "/order/dapur", "/order/pelayan"]);
  return <LoginStaf tujuan={tujuan && boleh.has(tujuan) ? tujuan : "/order/kasir"} />;
}
