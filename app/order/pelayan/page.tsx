import type { Metadata } from "next";
import { PortalPelayan } from "../../components/order/PortalPelayan";
import { pastikanPeranHalaman } from "../../lib/order/portal-page-auth";

export const metadata: Metadata = {
  title: "Pelayan — Nabawi Cafe",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function HalamanPelayan() {
  await pastikanPeranHalaman(["pelayan", "superadmin"], "/order/pelayan");
  return <PortalPelayan />;
}
