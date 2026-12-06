-- Harden public functions, RLS initplan, and missing FK indexes
-- Applied to remote Supabase project mvuqdakfzffhrnzxnmke

-- 1. Lock search_path on public functions
ALTER FUNCTION public.set_updated_at() SET search_path = '';
ALTER FUNCTION public.sentuh_updated_at() SET search_path = '';
ALTER FUNCTION public.hitung_tagihan(integer) SET search_path = '';

-- 2. Revoke public/anon/authenticated EXECUTE on SECURITY DEFINER functions
REVOKE EXECUTE ON FUNCTION public.hitung_tagihan(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hitung_tagihan(integer) TO service_role;

REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- 3. Optimize RLS initplan on public.pesanan (pesanan_baca_sesi)
DROP POLICY IF EXISTS pesanan_baca_sesi ON public.pesanan;
CREATE POLICY pesanan_baca_sesi ON public.pesanan
  FOR SELECT
  TO anon, authenticated
  USING (
    sesi_id IS NOT NULL
    AND sesi_id = ((SELECT current_setting('request.headers', true))::json ->> 'x-sesi-order')
  );

-- 4. Add covering indexes for unindexed foreign keys
CREATE INDEX IF NOT EXISTS item_pesanan_menu_id_idx ON public.item_pesanan (menu_id);
CREATE INDEX IF NOT EXISTS panggilan_meja_id_idx ON public.panggilan (meja_id);
CREATE INDEX IF NOT EXISTS pembayaran_tagihan_id_idx ON public.pembayaran (tagihan_id);
CREATE INDEX IF NOT EXISTS pembelian_item_bahan_id_idx ON public.pembelian_item (bahan_id);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON public.sessions (user_id);
CREATE INDEX IF NOT EXISTS units_scene_id_idx ON public.units (scene_id);
