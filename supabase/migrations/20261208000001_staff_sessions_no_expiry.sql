-- Sesi staf tidak lagi kedaluwarsa otomatis; logout eksplisit mencabut sesi.
-- Sesi staf yang sudah kedaluwarsa dicabut saat migrasi agar tidak hidup kembali.
BEGIN;

ALTER TABLE public.sesi_staf_order
  ALTER COLUMN kedaluwarsa_at DROP NOT NULL;

DELETE FROM public.sesi_staf_order
WHERE kedaluwarsa_at IS NOT NULL
  AND kedaluwarsa_at <= now();

UPDATE public.sesi_staf_order
SET kedaluwarsa_at = NULL
WHERE kedaluwarsa_at IS NOT NULL;

COMMIT;
