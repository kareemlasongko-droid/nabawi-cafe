-- Costing fields with backward-compatible defaults for all existing records.
ALTER TABLE public.bahan
  ADD COLUMN IF NOT EXISTS yield_persen numeric(5,2) NOT NULL DEFAULT 100;
ALTER TABLE public.menu
  ADD COLUMN IF NOT EXISTS q_factor_persen numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS biaya_kemasan integer NOT NULL DEFAULT 0;
ALTER TABLE public.hpp_pesanan
  ADD COLUMN IF NOT EXISTS hpp_bahan_satuan integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS q_factor_persen numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS hpp_q_factor_satuan integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS biaya_kemasan_satuan integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rincian_bahan jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$ BEGIN
  ALTER TABLE public.bahan ADD CONSTRAINT bahan_yield_persen_sah CHECK (yield_persen >= 1 AND yield_persen <= 100);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE public.menu ADD CONSTRAINT menu_q_factor_persen_sah CHECK (q_factor_persen >= 0 AND q_factor_persen <= 100);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE public.menu ADD CONSTRAINT menu_biaya_kemasan_nonnegatif CHECK (biaya_kemasan >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Saving ingredient rows and the recipe's Q-factor is one atomic operation.
DROP FUNCTION IF EXISTS public.simpan_resep_menu(integer, jsonb);
CREATE FUNCTION public.simpan_resep_menu(
  p_menu_id integer,
  p_baris jsonb,
  p_q_factor_persen numeric
)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  jumlah_baris integer;
BEGIN
  IF p_menu_id IS NULL OR p_menu_id <= 0 THEN
    RAISE EXCEPTION 'ID menu tidak sah';
  END IF;
  IF p_q_factor_persen IS NULL OR p_q_factor_persen < 0 OR p_q_factor_persen > 100 THEN
    RAISE EXCEPTION 'Q-Factor harus antara 0 dan 100 persen';
  END IF;
  PERFORM 1 FROM public.menu WHERE id = p_menu_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Menu tidak ditemukan';
  END IF;
  IF p_baris IS NULL OR jsonb_typeof(p_baris) <> 'array' OR jsonb_array_length(p_baris) = 0 THEN
    RAISE EXCEPTION 'Resep harus berisi minimal satu bahan';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_baris) AS b(bahan_id bigint, jumlah numeric, perkiraan boolean)
    WHERE b.bahan_id IS NULL OR b.bahan_id <= 0 OR b.jumlah IS NULL OR b.jumlah <= 0
  ) THEN
    RAISE EXCEPTION 'Bahan atau jumlah resep tidak sah';
  END IF;
  IF (
    SELECT count(*) <> count(DISTINCT b.bahan_id)
    FROM jsonb_to_recordset(p_baris) AS b(bahan_id bigint, jumlah numeric, perkiraan boolean)
  ) THEN
    RAISE EXCEPTION 'Bahan yang sama tidak boleh ditambahkan dua kali';
  END IF;

  UPDATE public.menu SET q_factor_persen = p_q_factor_persen WHERE id = p_menu_id;
  DELETE FROM public.resep_menu WHERE menu_id = p_menu_id;
  INSERT INTO public.resep_menu (menu_id, bahan_id, jumlah, perkiraan)
  SELECT p_menu_id, b.bahan_id, b.jumlah, COALESCE(b.perkiraan, false)
  FROM jsonb_to_recordset(p_baris) AS b(bahan_id bigint, jumlah numeric, perkiraan boolean);
  GET DIAGNOSTICS jumlah_baris = ROW_COUNT;
  RETURN jumlah_baris;
END;
$$;
REVOKE ALL ON FUNCTION public.simpan_resep_menu(integer, jsonb, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.simpan_resep_menu(integer, jsonb, numeric) TO service_role;
