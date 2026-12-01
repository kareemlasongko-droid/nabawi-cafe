import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalSuperadmin } from "@/app/components/order/PortalSuperadmin";
import { stafDariServer } from "@/app/lib/order/portal-auth";

export const metadata: Metadata = { title: "Superadmin — Nabawi Cafe", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function HalamanSuperadmin() {
  const staf = await stafDariServer();
  if (!staf) redirect("/order/masuk?tujuan=%2Fsuperadmin");
  if (staf.peran !== "superadmin") redirect("/order/masuk");
  return <PortalSuperadmin namaAdmin={staf.nama} />;
}
