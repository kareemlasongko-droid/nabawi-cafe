"use client";

import { useEffect, useState } from "react";
import type { KategoriMenu } from "@/app/lib/order/tipe";

type Props = { kategori: KategoriMenu[] };
type Aktif = number | "semua";

/** Filter kategori vertikal, ditampilkan sebagai sidebar pada katalog produk. */
export function SaringanKategori({ kategori }: Props) {
  const [aktif, setAktif] = useState<Aktif>("semua");

  useEffect(() => {
    if (aktif === "semua") {
      document.body.removeAttribute("data-saring");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      document.body.setAttribute("data-saring", String(aktif));
      window.requestAnimationFrame(() => {
        document.getElementById(`kategori-${aktif}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
      });
    }
    return () => document.body.removeAttribute("data-saring");
  }, [aktif]);

  return (
    <nav aria-label="Saring menu menurut kategori" className="sticky top-[8.25rem] max-h-[calc(100dvh-9rem)] overflow-y-auto overscroll-contain border-r border-cream-50/20 pr-1 [scrollbar-width:thin]">
      <div className="space-y-1">
        <Pil aktif={aktif === "semua"} onClick={() => setAktif("semua")}>Semua</Pil>
        {kategori.map((item) => (
          <Pil key={item.id} aktif={aktif === item.id} onClick={() => setAktif(item.id)}>{item.nama}</Pil>
        ))}
      </div>
    </nav>
  );
}

function Pil({ aktif, onClick, children }: { aktif: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={aktif}
      className={[
        "flex min-h-10 w-full items-center rounded-md px-1.5 py-2 text-left text-[0.625rem] font-bold leading-tight transition sm:px-2.5 sm:text-xs",
        aktif ? "bg-cream-50 text-clay-700 shadow-sm" : "text-cream-50/85 hover:bg-cream-50/10",
      ].join(" ")}
    >
      {children}
    </button>
  );
}
