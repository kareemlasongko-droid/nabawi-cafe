import type { Metadata } from "next";
import { PortalKasir } from "../../components/order/PortalKasir";
import { pastikanPeranHalaman } from "../../lib/order/portal-page-auth";

export const metadata: Metadata = {
  title: "Kasir — Nabawi Cafe",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function HalamanKasir() {
  await pastikanPeranHalaman(["kasir", "superadmin"], "/order/kasir");
  return <PortalKasir />;
}
