import type { Metadata } from "next";
import { PortalDapur } from "../../components/order/PortalDapur";
import { pastikanPeranHalaman } from "../../lib/order/portal-page-auth";

export const metadata: Metadata = {
  title: "Dapur & Bar — Nabawi Cafe",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function HalamanDapur({
  searchParams,
}: {
  searchParams: Promise<{ layar?: string | string[] }>;
}) {
  await pastikanPeranHalaman(["dapur", "superadmin"], "/order/dapur");
  const params = await searchParams;
  return <PortalDapur layarAwal={params.layar === "menu" ? "menu" : "antrean"} />;
}
