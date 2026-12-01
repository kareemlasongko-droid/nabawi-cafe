import { NextResponse } from "next/server";
import { stafDariRequest } from "@/app/lib/order/portal-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const staf = await stafDariRequest(req);
  if (!staf) return NextResponse.json({ staf: null }, { status: 401 });
  return NextResponse.json({ staf: { id: staf.id, nama: staf.nama, whatsapp: staf.whatsapp, peran: staf.peran } });
}
