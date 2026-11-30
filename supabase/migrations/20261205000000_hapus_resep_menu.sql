-- Remove a menu recipe atomically and take that menu off the customer catalog.
CREATE OR REPLACE FUNCTION public.hapus_resep_menu(p_menu_id integer)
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

  UPDATE public.menu
  SET tersedia = false, draf = true
  WHERE id = p_menu_id;

  DELETE FROM public.resep_menu WHERE menu_id = p_menu_id;
  GET DIAGNOSTICS jumlah_baris = ROW_COUNT;
  RETURN jumlah_baris;
END;
$$;

REVOKE ALL ON FUNCTION public.hapus_resep_menu(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hapus_resep_menu(integer) TO service_role;
