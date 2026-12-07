-- Izinkan kolom pembayaran.metode menyimpan nama kanal pembayaran DOKU
-- (mis. VIRTUAL_ACCOUNT_BCA, QRIS, EMONEY_OVO, dll.) selain metode kasir.
ALTER TABLE public.pembayaran
  DROP CONSTRAINT IF EXISTS pembayaran_metode_check;

ALTER TABLE public.pembayaran
  ADD CONSTRAINT pembayaran_metode_check
  CHECK (char_length(btrim(metode)) > 0);
