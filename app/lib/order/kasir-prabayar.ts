/**
 * Modul prabayar kasir, hitung ulang tagihan, dan penyapu kedaluwarsa.
 *
 * Dipisahkan dari `data.ts` agar alur kasir/prabayar dan pembersihan
 * pesanan kedaluwarsa terisolasi dalam satu berkas yang mudah dirawat.
 * Semua ekspor tetap diekspor ulang oleh `data.ts` untuk kompatibilitas.
 */
import { db } from "./db";
import { potongStokPesanan } from "./stok";
import { hitungTagihan, pembayaranCukup } from "./aturan";
import { ambilAturan, type Hasil } from "./katalog";
import type { Pesanan, Tagihan } from "./tipe";

// ─────────────────────────────────────────────────────────────
// Hitung ulang tagihan
// ─────────────────────────────────────────────────────────────

export async function hitungTagihanPesanan(
  pesananId: number,
  tagihanId: number
): Promise<Hasil<Tagihan>> {
  const pesananRes = await db<{ status: string }[]>("pesanan", {
    q: `select=status&id=eq.${pesananId}&limit=1`,
  });
  if (!pesananRes.ok) return { ok: false, pesan: pesananRes.pesan };

  const statusPesananIni = pesananRes.data[0]?.status ?? "";
  const batal = statusPesananIni === "dibatalkan" || statusPesananIni === "ditolak";

  const itemRes = await db<{ jumlah: number; harga_satuan: number }[]>("item_pesanan", {
    q: `select=jumlah,harga_satuan&pesanan_id=eq.${pesananId}`,
  });
  if (!itemRes.ok) return { ok: false, pesan: itemRes.pesan };

  const subtotal = batal
    ? 0
    : itemRes.data.reduce((n, i) => n + i.jumlah * i.harga_satuan, 0);

  const aturan = await ambilAturan();
  const r = hitungTagihan(subtotal, aturan);
  const kosong = subtotal === 0;

  const upd = await db<Tagihan[]>("tagihan", {
    method: "PATCH",
    prefer: "return=representation",
    q: `id=eq.${tagihanId}&select=*`,
    body: {
      subtotal: r.subtotal,
      layanan: kosong ? 0 : r.layanan,
      pajak: kosong ? 0 : r.pajak,
      pembulatan: kosong ? 0 : r.pembulatan,
      total: kosong ? 0 : r.total,
    },
  });
  if (!upd.ok) return { ok: false, pesan: upd.pesan };
  return { ok: true, data: upd.data[0] };
}

// ─────────────────────────────────────────────────────────────
// Bayar tunai di kasir
// ─────────────────────────────────────────────────────────────

async function pulihkanTagihan(p: Pesanan): Promise<Hasil<Tagihan>> {
  const baru = await db<Tagihan[]>("tagihan", {
    method: "POST",
    prefer: "return=representation",
    q: "select=*",
    body: { meja_id: p.meja_id, status: "terbuka" },
  });
  if (!baru.ok) return { ok: false, pesan: baru.pesan };

  const tagihan = baru.data[0];

  const taut = await db("pesanan", {
    method: "PATCH",
    q: `id=eq.${p.id}`,
    body: { tagihan_id: tagihan.id },
  });

  const hitung = await hitungTagihanPesanan(p.id, tagihan.id);
  if (!hitung.ok) return { ok: false, pesan: hitung.pesan };

  await db("log_perubahan", {
    method: "POST",
    body: {
      siapa: "kasir",
      aksi: "pulihkan_tagihan",
      entitas: "pesanan",
      entitas_id: String(p.id),
      sebelum: { tagihan_id: p.tagihan_id },
      sesudah: { tagihan_id: tagihan.id, total: hitung.data.total, taut_ok: taut.ok },
    },
  });

  return { ok: true, data: hitung.data };
}

export async function bayarTunaiKasir(masuk: {
  pesanan_id: number;
  diterima: number;
  uang_pas?: boolean;
  kasir: string;
}): Promise<Hasil<{ pesanan: Pesanan; kembalian: number }>> {
  const ada = await db<Pesanan[]>("pesanan", {
    q: `select=*&id=eq.${masuk.pesanan_id}&limit=1`,
  });
  if (!ada.ok) return { ok: false, pesan: ada.pesan };
  if (ada.data.length === 0) return { ok: false, pesan: "Pesanan tidak ditemukan." };

  const p = ada.data[0];
  if (p.status_bayar === "lunas") return { ok: false, pesan: "Pesanan ini sudah lunas." };
  if (p.status === "dibatalkan" || p.status === "ditolak") {
    return { ok: false, pesan: "Pesanan ini sudah dibatalkan dan tidak bisa dibayar." };
  }

  let tagihan: Tagihan;

  if (!p.tagihan_id) {
    const pulih = await pulihkanTagihan(p);
    if (!pulih.ok) return { ok: false, pesan: pulih.pesan };
    tagihan = pulih.data;
  } else {
    const t = await db<Tagihan[]>("tagihan", {
      q: `select=*&id=eq.${p.tagihan_id}&limit=1`,
    });
    if (!t.ok) return { ok: false, pesan: t.pesan };
    if (t.data.length === 0) {
      const pulih = await pulihkanTagihan(p);
      if (!pulih.ok) return { ok: false, pesan: pulih.pesan };
      tagihan = pulih.data;
    } else {
      tagihan = t.data[0];
    }
  }

  const diterima = masuk.uang_pas ? tagihan.total : Math.round(Number(masuk.diterima));

  if (!pembayaranCukup("tunai", tagihan.total, diterima)) {
    return {
      ok: false,
      pesan: `Uang diterima kurang dari total ${tagihan.total.toLocaleString("id-ID")}.`,
    };
  }

  const kembalian = Math.max(0, diterima - tagihan.total);
  const kini = new Date().toISOString();

  const bayar = await db("pembayaran", {
    method: "POST",
    body: {
      tagihan_id: tagihan.id,
      metode: "tunai",
      diterima,
      kembalian,
      gerbang: "kasir",
      status: "settlement",
      kasir: masuk.kasir,
    },
  });
  if (!bayar.ok) return { ok: false, pesan: bayar.pesan };

  const upd = await db<Pesanan[]>("pesanan", {
    method: "PATCH",
    prefer: "return=representation",
    q: `id=eq.${p.id}&select=*`,
    body: {
      status_bayar: "lunas",
      dibayar_at: kini,
      metode_bayar: "tunai",
    },
  });
  if (!upd.ok) return { ok: false, pesan: upd.pesan };

  await db("tagihan", {
    method: "PATCH",
    q: `id=eq.${tagihan.id}`,
    body: { status: "lunas", ditutup_at: kini, kasir: masuk.kasir },
  });

  const potong = await potongStokPesanan(p.id, masuk.kasir);
  if (!potong.ok) {
    console.error("stok gagal dipotong setelah bayar tunai", p.id, potong.pesan);
  }

  await db("log_perubahan", {
    method: "POST",
    body: {
      siapa: masuk.kasir,
      aksi: "lunas_tunai",
      entitas: "pesanan",
      entitas_id: String(p.id),
      sebelum: { status_bayar: p.status_bayar },
      sesudah: { status_bayar: "lunas", total: tagihan.total, diterima, kembalian },
    },
  });

  return { ok: true, data: { pesanan: upd.data[0], kembalian } };
}

// ─────────────────────────────────────────────────────────────
// Penyapu kedaluwarsa
// ─────────────────────────────────────────────────────────────

export async function sapuKedaluwarsa(sekarang: Date = new Date()): Promise<number> {
  const batas = sekarang.toISOString();

  const r = await db<Pesanan[]>("pesanan", {
    q:
      "select=*&status_bayar=eq.menunggu" +
      `&kedaluwarsa_at=lt.${encodeURIComponent(batas)}&limit=50`,
  });
  if (!r.ok) return 0;

  let dibatalkan = 0;
  for (const p of r.data) {
    const kedaluwarsa = p.kedaluwarsa_at ? new Date(p.kedaluwarsa_at) : null;
    if (!kedaluwarsa || Number.isNaN(kedaluwarsa.getTime())) continue;
    if (kedaluwarsa >= sekarang) continue;

    const bayar = await db<Pesanan[]>("pesanan", {
      q: `select=status_bayar&id=eq.${p.id}&limit=1`,
    });
    if (!bayar.ok || bayar.data[0]?.status_bayar !== "menunggu") continue;

    const upd = await db("pesanan", {
      method: "PATCH",
      q: `id=eq.${p.id}`,
      body: {
        status: "dibatalkan",
        status_bayar: "kedaluwarsa",
        alasan_batal: "Tidak dibayar sampai batas waktu.",
        dibatalkan_oleh: "sistem",
      },
    });
    if (!upd.ok) continue;

    if (p.tagihan_id) {
      await db("tagihan", {
        method: "PATCH",
        q: `id=eq.${p.tagihan_id}`,
        body: { status: "terbuka", ditutup_at: batas },
      });
    }

    const lain = await db<Pesanan[]>("pesanan", {
      q:
        `select=id&meja_id=eq.${p.meja_id}&id=neq.${p.id}` +
        "&status=in.(menunggu_konfirmasi,diterima,diproses,siap,diantar)&limit=1",
    });
    if (lain.ok && lain.data.length === 0) {
      await db("meja", { method: "PATCH", q: `id=eq.${p.meja_id}`, body: { status: "kosong" } });
    }

    dibatalkan++;
  }

  return dibatalkan;
}
