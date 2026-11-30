-- Permanently delete a menu only when it is not part of an unpaid order.
-- Recipes cascade from menu_id; historical item_pesanan.menu_id uses SET NULL
-- and retains nama_saat_pesan / harga_satuan snapshots.
CREATE OR REPLACE FUNCTION public.hapus_menu(p_menu_id integer)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  menu_dihapus integer;
BEGIN
  IF p_menu_id IS NULL OR p_menu_id <= 0 THEN
    RAISE EXCEPTION 'ID menu tidak sah';
  END IF;

  PERFORM 1 FROM public.menu WHERE id = p_menu_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Menu tidak ditemukan';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.item_pesanan i
    JOIN public.pesanan p ON p.id = i.pesanan_id
    WHERE i.menu_id = p_menu_id
      AND p.status_bayar = 'menunggu'
      AND p.status NOT IN ('ditolak', 'dibatalkan')
  ) THEN
    RAISE EXCEPTION 'Menu masih ada dalam pesanan yang menunggu pembayaran. Selesaikan atau batalkan pesanan terlebih dahulu.';
  END IF;

  DELETE FROM public.menu WHERE id = p_menu_id RETURNING id INTO menu_dihapus;
  RETURN menu_dihapus;
END;
$$;

REVOKE ALL ON FUNCTION public.hapus_menu(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hapus_menu(integer) TO service_role;
