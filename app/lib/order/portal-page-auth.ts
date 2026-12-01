import { redirect } from "next/navigation";
import { stafDariServer, type PeranStaf, type Staf } from "./portal-auth";

const LOGIN = "/order/masuk?tujuan=";
const DESTINASI: Record<PeranStaf, string> = {
  superadmin: "/superadmin",
  admin: "/order/admin",
  kasir: "/order/kasir",
  dapur: "/order/dapur",
  pelayan: "/order/pelayan",
};

export async function pastikanPeranHalaman(peranDiizinkan: PeranStaf[], tujuan: string): Promise<Staf> {
  const staf = await stafDariServer();
  if (!staf) redirect(`${LOGIN}${encodeURIComponent(tujuan)}`);
  if (!peranDiizinkan.includes(staf.peran)) redirect(DESTINASI[staf.peran]);
  return staf;
}
