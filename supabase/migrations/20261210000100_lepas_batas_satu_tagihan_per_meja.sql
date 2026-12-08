-- Lepas batas lama "satu tagihan terbuka per meja".
-- Semenjak sistem beralih ke tagihan per-pesanan, satu meja dapat memiliki
-- beberapa tagihan sekaligus (atau tagihan lama yang sudah kedaluwarsa).
DROP INDEX IF EXISTS public.tagihan_satu_terbuka_per_meja;
