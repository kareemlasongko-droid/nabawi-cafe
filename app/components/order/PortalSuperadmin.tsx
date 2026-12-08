"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LogoNabawi } from "./LogoNabawi";
import { TombolKepala } from "./TombolKepala";
import { IkonCari, IkonMuatUlang, IkonSilang, IkonTambah } from "./Ikon";

type Peran = "superadmin" | "admin" | "kasir" | "dapur" | "pelayan";
type Staf = { id: number; nama: string; whatsapp: string; peran: Peran; aktif: boolean };
type Pelanggan = { whatsapp: string; nama: string | null; terakhir_pesan: string | null };
type FilterStatus = "semua" | "aktif" | "nonaktif";

const labelPeran: Record<Peran, string> = {
  superadmin: "Superadmin",
  admin: "Admin",
  kasir: "Kasir",
  dapur: "Dapur",
  pelayan: "Pelayan",
};

const peranUrut: Peran[] = ["kasir", "dapur", "pelayan", "admin", "superadmin"];

export function PortalSuperadmin({ namaAdmin }: { namaAdmin: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<"staf" | "pelanggan">("staf");
  const [staf, setStaf] = useState<Staf[]>([]);
  const [pelanggan, setPelanggan] = useState<Pelanggan[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [memuatUlang, setMemuatUlang] = useState(false);

  const [bukaTambah, setBukaTambah] = useState(false);
  const [nama, setNama] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [peran, setPeran] = useState<Peran>("kasir");
  const [password, setPassword] = useState("");
  const [lihatSandiTambah, setLihatSandiTambah] = useState(false);

  const [resetUntuk, setResetUntuk] = useState<number | null>(null);
  const [passwordBaru, setPasswordBaru] = useState("");
  const [lihatSandiReset, setLihatSandiReset] = useState(false);

  const [cari, setCari] = useState("");
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("semua");
  const [info, setInfo] = useState<{ jenis: "sukses" | "galat"; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [keluarSibuk, setKeluarSibuk] = useState(false);

  const muat = useCallback(async () => {
    const [s, p] = await Promise.all([
      fetch("/api/order/superadmin/staf", { cache: "no-store" }),
      fetch("/api/order/superadmin/pelanggan", { cache: "no-store" }),
    ]);
    if (s.status === 401 || s.status === 403) {
      router.replace("/order/masuk?tujuan=%2Fsuperadmin");
      return;
    }
    const sj = await s.json();
    const pj = await p.json();
    if (!s.ok) throw new Error(sj.pesan ?? "Daftar staf gagal dimuat.");
    if (!p.ok) throw new Error(pj.pesan ?? "Daftar pelanggan gagal dimuat.");
    setStaf(sj.staf ?? []);
    setPelanggan(pj.pelanggan ?? []);
  }, [router]);

  useEffect(() => {
    muat()
      .catch((e) => setInfo({ jenis: "galat", teks: e instanceof Error ? e.message : "Gagal memuat data." }))
      .finally(() => setMemuat(false));
  }, [muat]);

  async function muatUlangManual() {
    setMemuatUlang(true);
    try {
      await muat();
      setInfo(null);
    } catch (e) {
      setInfo({ jenis: "galat", teks: e instanceof Error ? e.message : "Gagal memuat ulang data." });
    } finally {
      setMemuatUlang(false);
    }
  }

  async function tambah(e: FormEvent) {
    e.preventDefault();
    setSibuk(true);
    setInfo(null);
    try {
      const res = await fetch("/api/order/superadmin/staf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nama, whatsapp, peran, password }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.pesan ?? "Akun staf gagal dibuat.");
      setNama("");
      setWhatsapp("");
      setPassword("");
      setLihatSandiTambah(false);
      setBukaTambah(false);
      setInfo({
        jenis: "sukses",
        teks: `Akun ${j.staf.nama} (${labelPeran[j.staf.peran as Peran] ?? j.staf.peran}) berhasil dibuat.`,
      });
      await muat();
    } catch (e) {
      setInfo({ jenis: "galat", teks: e instanceof Error ? e.message : "Gagal membuat akun staf." });
    } finally {
      setSibuk(false);
    }
  }

  async function simpanStaf(s: Staf, patch: Partial<Staf>) {
    setSibuk(true);
    setInfo(null);
    try {
      const res = await fetch(`/api/order/superadmin/staf/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.pesan ?? "Perubahan gagal disimpan.");
      const keterangan =
        patch.aktif !== undefined
          ? patch.aktif
            ? `Akun ${s.nama} diaktifkan kembali.`
            : `Akun ${s.nama} dinonaktifkan dan sesi aktifnya dicabut.`
          : `Peran ${s.nama} diperbarui ke ${labelPeran[(patch.peran ?? s.peran) as Peran]}.`;
      setInfo({ jenis: "sukses", teks: keterangan });
      await muat();
    } catch (e) {
      setInfo({ jenis: "galat", teks: e instanceof Error ? e.message : "Perubahan gagal disimpan." });
    } finally {
      setSibuk(false);
    }
  }

  async function resetSandi(s: Staf, e: FormEvent) {
    e.preventDefault();
    if (passwordBaru.length < 12) {
      setInfo({ jenis: "galat", teks: "Kata sandi baru minimal 12 karakter." });
      return;
    }
    setSibuk(true);
    setInfo(null);
    try {
      const res = await fetch(`/api/order/superadmin/staf/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: passwordBaru }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.pesan ?? "Kata sandi gagal diperbarui.");
      setPasswordBaru("");
      setLihatSandiReset(false);
      setResetUntuk(null);
      setInfo({
        jenis: "sukses",
        teks: `Kata sandi ${s.nama} berhasil diperbarui. Semua sesi lamanya telah dicabut.`,
      });
    } catch (e) {
      setInfo({ jenis: "galat", teks: e instanceof Error ? e.message : "Kata sandi gagal diperbarui." });
    } finally {
      setSibuk(false);
    }
  }

  async function keluar() {
    setKeluarSibuk(true);
    try {
      await fetch("/api/order/auth/logout", { method: "POST" });
      router.replace("/order/masuk");
      router.refresh();
    } finally {
      setKeluarSibuk(false);
    }
  }

  const cariNorm = cari.trim().toLocaleLowerCase("id-ID");

  const jumlahAktif = useMemo(() => staf.filter((s) => s.aktif).length, [staf]);
  const jumlahNonaktif = staf.length - jumlahAktif;

  const stafTampil = useMemo(
    () =>
      staf.filter((s) => {
        if (filterStatus === "aktif" && !s.aktif) return false;
        if (filterStatus === "nonaktif" && s.aktif) return false;
        if (!cariNorm) return true;
        return `${s.nama} ${s.whatsapp} ${labelPeran[s.peran]}`
          .toLocaleLowerCase("id-ID")
          .includes(cariNorm);
      }),
    [staf, filterStatus, cariNorm]
  );

  const pelangganTampil = useMemo(
    () =>
      pelanggan.filter(
        (p) =>
          !cariNorm ||
          `${p.nama ?? ""} ${p.whatsapp}`.toLocaleLowerCase("id-ID").includes(cariNorm)
      ),
    [pelanggan, cariNorm]
  );

  return (
    <div className="min-h-dvh bg-bersih-50 pb-12">
      <header className="sticky top-0 z-30 border-b border-bersih-200 bg-bersih-0/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center">
            <LogoNabawi ukuran={28} layar="Superadmin" keterangan={namaAdmin} keteranganPonsel={namaAdmin} />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <TombolKepala
              onClick={() => void muatUlangManual()}
              ikon={<IkonMuatUlang className={`size-4 ${memuatUlang ? "animate-spin" : ""}`} />}
              label="Muat ulang"
              judul="Muat ulang daftar akun"
            />
            <button
              type="button"
              disabled={keluarSibuk}
              onClick={() => void keluar()}
              className="tombol-tenang h-11 rounded-[0.625rem] px-3.5 text-[0.8125rem] font-bold"
            >
              {keluarSibuk ? "Keluar…" : "Keluar"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pt-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-tinta-900">
              Pengelolaan akses
            </h1>
            <p className="mt-1 text-sm text-tinta-500">
              Kelola akun staf, peran operasional, dan pantau daftar pelanggan terdaftar.
            </p>
          </div>

          {tab === "staf" && (
            <button
              type="button"
              onClick={() => {
                setBukaTambah((v) => !v);
                setInfo(null);
              }}
              aria-expanded={bukaTambah}
              className={`inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold transition-colors ${
                bukaTambah ? "tombol-tenang" : "tombol-utama"
              }`}
            >
              {bukaTambah ? (
                <>
                  <IkonSilang className="size-4" />
                  <span>Tutup formulir</span>
                </>
              ) : (
                <>
                  <IkonTambah className="size-4" />
                  <span>Tambah staf</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Tab navigasi */}
        <div className="mt-5 flex items-center gap-1 rounded-xl border border-bersih-200 bg-bersih-0 p-1 sm:inline-flex">
          <button
            type="button"
            onClick={() => {
              setTab("staf");
              setCari("");
            }}
            className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold transition-colors sm:flex-initial ${
              tab === "staf"
                ? "bg-forest-900 text-cream-50"
                : "text-tinta-600 hover:bg-bersih-100 hover:text-tinta-900"
            }`}
          >
            <span>Tim staf</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
                tab === "staf" ? "bg-forest-800 text-cream-100" : "bg-bersih-100 text-tinta-600"
              }`}
            >
              {staf.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("pelanggan");
              setCari("");
              setBukaTambah(false);
            }}
            className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold transition-colors sm:flex-initial ${
              tab === "pelanggan"
                ? "bg-forest-900 text-cream-50"
                : "text-tinta-600 hover:bg-bersih-100 hover:text-tinta-900"
            }`}
          >
            <span>Pelanggan</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
                tab === "pelanggan" ? "bg-forest-800 text-cream-100" : "bg-bersih-100 text-tinta-600"
              }`}
            >
              {pelanggan.length}
            </span>
          </button>
        </div>

        {/* Pesan status / galat */}
        {info && (
          <div
            role="status"
            className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-semibold ${
              info.jenis === "galat"
                ? "border-cabai-200 bg-cabai-50 text-cabai-800"
                : "border-daun-200 bg-daun-50 text-forest-900"
            }`}
          >
            <span>{info.teks}</span>
            <button
              type="button"
              onClick={() => setInfo(null)}
              aria-label="Tutup pemberitahuan"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <IkonSilang className="size-4" />
            </button>
          </div>
        )}

        {/* Form tambah staf (collapsible inline) */}
        {tab === "staf" && bukaTambah && (
          <form
            onSubmit={tambah}
            className="mt-4 rounded-2xl border border-bersih-200 bg-bersih-0 p-5 sm:p-6"
          >
            <div className="mb-4">
              <h2 className="text-lg font-extrabold tracking-[-0.01em] text-tinta-900">
                Tambah akun staf baru
              </h2>
              <p className="mt-0.5 text-sm text-tinta-500">
                Kata sandi langsung dienkripsi otomatis dan tidak ditampilkan ulang setelah disimpan.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-bold text-tinta-800">
                Nama lengkap <span className="text-cabai-700">*</span>
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: Siti Rahma"
                  className="mt-1.5 h-11 w-full rounded-xl border border-bersih-300 bg-bersih-0 px-3.5 text-sm font-medium text-tinta-900 outline-none focus:border-forest-700"
                />
              </label>

              <label className="block text-sm font-bold text-tinta-800">
                Nomor WhatsApp <span className="text-cabai-700">*</span>
                <input
                  required
                  inputMode="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="08xx atau +62..."
                  className="mt-1.5 h-11 w-full rounded-xl border border-bersih-300 bg-bersih-0 px-3.5 text-sm font-medium tabular-nums text-tinta-900 outline-none focus:border-forest-700"
                />
              </label>

              <label className="block text-sm font-bold text-tinta-800">
                Peran <span className="text-cabai-700">*</span>
                <select
                  value={peran}
                  onChange={(e) => setPeran(e.target.value as Peran)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-bersih-300 bg-bersih-0 pl-3.5 pr-9 text-sm font-semibold text-tinta-900 outline-none focus:border-forest-700"
                >
                  {peranUrut.map((k) => (
                    <option key={k} value={k}>
                      {labelPeran[k]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-bold text-tinta-800">
                Kata sandi awal <span className="text-cabai-700">*</span>
                <div className="relative mt-1.5">
                  <input
                    required
                    minLength={12}
                    maxLength={128}
                    type={lihatSandiTambah ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 12 karakter"
                    className="h-11 w-full rounded-xl border border-bersih-300 bg-bersih-0 pl-3.5 pr-24 text-sm font-medium text-tinta-900 outline-none focus:border-forest-700"
                  />
                  <button
                    type="button"
                    onClick={() => setLihatSandiTambah((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg px-2.5 py-1.5 text-xs font-bold text-tinta-600 hover:bg-bersih-100 hover:text-tinta-900"
                  >
                    {lihatSandiTambah ? "Sembunyi" : "Lihat"}
                  </button>
                </div>
                <span className="mt-1 block text-xs font-normal text-tinta-500">
                  Gunakan minimal 12 karakter agar akun staf aman.
                </span>
              </label>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-bersih-100 pt-4">
              <button
                type="button"
                disabled={sibuk}
                onClick={() => setBukaTambah(false)}
                className="tombol-tenang h-11 rounded-xl px-4 text-sm"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={sibuk}
                className="tombol-utama h-11 rounded-xl px-5 text-sm"
              >
                {sibuk ? "Menyimpan…" : "Buat akun staf"}
              </button>
            </div>
          </form>
        )}

        {/* Bar pencarian & filter */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <IkonCari className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-tinta-400" />
            <input
              type="search"
              aria-label={tab === "staf" ? "Cari staf" : "Cari pelanggan"}
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder={
                tab === "staf"
                  ? "Cari nama, WhatsApp, atau peran staf…"
                  : "Cari nama atau nomor WhatsApp pelanggan…"
              }
              className="h-11 w-full rounded-xl border border-bersih-200 bg-bersih-0 pl-10 pr-11 text-sm font-medium text-tinta-900 outline-none placeholder:text-tinta-400 focus:border-forest-700"
            />
            {cari && (
              <button
                type="button"
                onClick={() => setCari("")}
                aria-label="Bersihkan pencarian"
                className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-r-xl text-tinta-500 hover:text-tinta-900"
              >
                <IkonSilang className="size-4" />
              </button>
            )}
          </div>

          {tab === "staf" && (
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  { id: "semua", label: "Semua", jumlah: staf.length },
                  { id: "aktif", label: "Aktif", jumlah: jumlahAktif },
                  { id: "nonaktif", label: "Nonaktif", jumlah: jumlahNonaktif },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterStatus(f.id)}
                  className={`h-11 shrink-0 rounded-xl border px-3.5 text-xs font-bold tabular-nums transition-colors ${
                    filterStatus === f.id
                      ? "border-forest-800 bg-forest-900 text-cream-50"
                      : "border-bersih-200 bg-bersih-0 text-tinta-600 hover:bg-bersih-100 hover:text-tinta-900"
                  }`}
                >
                  {f.label} ({f.jumlah})
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Daftar konten */}
        {memuat ? (
          <div className="mt-4 space-y-2.5" aria-busy="true" aria-label="Memuat data">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-2xl border border-bersih-200 bg-bersih-0"
              />
            ))}
          </div>
        ) : tab === "staf" ? (
          <div className="mt-4 space-y-2.5">
            {stafTampil.map((s) => (
              <article
                key={s.id}
                className={`rounded-2xl border bg-bersih-0 p-4 transition-colors sm:px-5 ${
                  s.aktif ? "border-bersih-200" : "border-bersih-200 bg-bersih-50/70"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-base font-extrabold text-tinta-900">{s.nama}</p>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          s.aktif
                            ? "border-daun-200 bg-daun-50 text-forest-800"
                            : "border-bersih-200 bg-bersih-100 text-tinta-500"
                        }`}
                      >
                        {s.aktif ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm tabular-nums text-tinta-500">{s.whatsapp}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      disabled={sibuk}
                      aria-label={`Peran ${s.nama}`}
                      value={s.peran}
                      onChange={(e) => void simpanStaf(s, { peran: e.target.value as Peran })}
                      className="h-11 rounded-xl border border-bersih-200 bg-bersih-50 pl-3 pr-8 text-sm font-bold text-tinta-800 outline-none focus:border-forest-700"
                    >
                      {peranUrut.map((k) => (
                        <option key={k} value={k}>
                          {labelPeran[k]}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={sibuk}
                      onClick={() => {
                        setResetUntuk(resetUntuk === s.id ? null : s.id);
                        setPasswordBaru("");
                        setLihatSandiReset(false);
                      }}
                      className={`h-11 rounded-xl px-3.5 text-sm font-bold transition-colors ${
                        resetUntuk === s.id
                          ? "bg-forest-900 text-cream-50"
                          : "tombol-tenang"
                      }`}
                    >
                      Atur sandi
                    </button>

                    <button
                      type="button"
                      disabled={sibuk}
                      onClick={() => void simpanStaf(s, { aktif: !s.aktif })}
                      className={`h-11 rounded-xl px-3.5 text-sm font-bold transition-colors ${
                        s.aktif
                          ? "border border-sela-200 bg-sela-50 text-sela-800 hover:bg-sela-100"
                          : "tombol-utama"
                      }`}
                    >
                      {s.aktif ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  </div>
                </div>

                {resetUntuk === s.id && (
                  <form
                    onSubmit={(e) => void resetSandi(s, e)}
                    className="mt-3.5 border-t border-bersih-100 pt-3.5"
                  >
                    <p className="mb-2 text-xs text-tinta-500">
                      Atur ulang kata sandi untuk <strong className="text-tinta-800">{s.nama}</strong>. Sesi masuk aktif di perangkat lain akan otomatis keluar.
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <input
                          required
                          minLength={12}
                          maxLength={128}
                          type={lihatSandiReset ? "text" : "password"}
                          autoComplete="new-password"
                          aria-label={`Kata sandi baru ${s.nama}`}
                          placeholder="Kata sandi baru · minimal 12 karakter"
                          value={passwordBaru}
                          onChange={(e) => setPasswordBaru(e.target.value)}
                          className="h-11 w-full rounded-xl border border-bersih-300 bg-bersih-0 pl-3.5 pr-24 text-sm text-tinta-900 outline-none focus:border-forest-700"
                        />
                        <button
                          type="button"
                          onClick={() => setLihatSandiReset((v) => !v)}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg px-2.5 py-1.5 text-xs font-bold text-tinta-600 hover:bg-bersih-100 hover:text-tinta-900"
                        >
                          {lihatSandiReset ? "Sembunyi" : "Lihat"}
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={sibuk}
                        className="tombol-utama h-11 rounded-xl px-4 text-sm"
                      >
                        Simpan sandi
                      </button>
                      <button
                        type="button"
                        disabled={sibuk}
                        onClick={() => {
                          setResetUntuk(null);
                          setPasswordBaru("");
                        }}
                        className="tombol-tenang h-11 rounded-xl px-4 text-sm"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                )}
              </article>
            ))}

            {!stafTampil.length && (
              <div className="rounded-2xl border border-bersih-200 bg-bersih-0 p-8 text-center">
                <p className="text-sm font-bold text-tinta-800">
                  {cari || filterStatus !== "semua"
                    ? "Tidak ada staf yang sesuai pencarian atau filter."
                    : "Belum ada akun staf terdaftar."}
                </p>
                {(cari || filterStatus !== "semua") && (
                  <button
                    type="button"
                    onClick={() => {
                      setCari("");
                      setFilterStatus("semua");
                    }}
                    className="tombol-tenang mt-3 h-10 rounded-xl px-4 text-xs"
                  >
                    Reset pencarian & filter
                  </button>
                )}
              </div>
            )}
          </div>
        ) : pelangganTampil.length ? (
          <div className="mt-4 overflow-hidden rounded-2xl border border-bersih-200 bg-bersih-0 divide-y divide-bersih-100">
            {pelangganTampil.map((p) => (
              <article
                key={p.whatsapp}
                className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-tinta-900">
                    {p.nama || <span className="text-tinta-500">Pelanggan tanpa nama</span>}
                  </p>
                  <p className="mt-0.5 text-sm tabular-nums text-tinta-500">{p.whatsapp}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[0.6875rem] font-semibold text-tinta-400">Terakhir pesan</p>
                  <p className="text-xs font-bold tabular-nums text-tinta-700">
                    {p.terakhir_pesan
                      ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(
                          new Date(p.terakhir_pesan)
                        )
                      : "Belum ada pesanan"}
                  </p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-2xl border border-bersih-200 bg-bersih-0 p-8 text-center">
            <p className="text-sm font-bold text-tinta-800">
              {cari ? "Tidak ada pelanggan yang cocok dengan pencarian." : "Belum ada pelanggan terdaftar."}
            </p>
            {cari && (
              <button
                type="button"
                onClick={() => setCari("")}
                className="tombol-tenang mt-3 h-10 rounded-xl px-4 text-xs"
              >
                Bersihkan pencarian
              </button>
            )}
          </div>
        )}

        <p className="mt-6 rounded-xl border border-bersih-200 bg-cream-50 px-4 py-3 text-xs leading-relaxed text-tinta-600">
          Demi keamanan, kata sandi staf tidak pernah ditampilkan ulang. Menonaktifkan akun akan otomatis mengakhiri sesi masuk aktif staf tersebut.
        </p>
      </main>
    </div>
  );
}
