-- Replace a menu recipe atomically: any invalid row rolls back the delete.
CREATE OR REPLACE FUNCTION public.simpan_resep_menu(
  p_menu_id integer,
  p_baris jsonb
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

  DELETE FROM public.resep_menu WHERE menu_id = p_menu_id;

  INSERT INTO public.resep_menu (menu_id, bahan_id, jumlah, perkiraan)
  SELECT p_menu_id, b.bahan_id, b.jumlah, COALESCE(b.perkiraan, false)
  FROM jsonb_to_recordset(p_baris) AS b(bahan_id bigint, jumlah numeric, perkiraan boolean);

  GET DIAGNOSTICS jumlah_baris = ROW_COUNT;
  RETURN jumlah_baris;
END;
$$;

REVOKE ALL ON FUNCTION public.simpan_resep_menu(integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.simpan_resep_menu(integer, jsonb) TO service_role;
