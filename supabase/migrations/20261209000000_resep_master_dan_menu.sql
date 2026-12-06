-- Resep master: entitas resep berdiri sendiri dengan komposisi bahan baku,
-- Q-Factor, biaya kemasan, serta target harga jual sebelum ditautkan ke menu.

CREATE TABLE IF NOT EXISTS public.resep (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama text NOT NULL,
  q_factor_persen numeric(5,2) NOT NULL DEFAULT 0 CHECK (q_factor_persen >= 0 AND q_factor_persen <= 100),
  biaya_kemasan integer NOT NULL DEFAULT 0 CHECK (biaya_kemasan >= 0),
  harga_jual integer NOT NULL DEFAULT 0 CHECK (harga_jual >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.resep_bahan (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  resep_id bigint NOT NULL REFERENCES public.resep(id) ON DELETE CASCADE,
  bahan_id bigint NOT NULL REFERENCES public.bahan(id) ON DELETE RESTRICT,
  jumlah numeric(12,3) NOT NULL CHECK (jumlah > 0),
  UNIQUE (resep_id, bahan_id)
);

CREATE INDEX IF NOT EXISTS resep_bahan_resep_idx ON public.resep_bahan (resep_id);
CREATE INDEX IF NOT EXISTS resep_bahan_bahan_idx ON public.resep_bahan (bahan_id);

ALTER TABLE public.menu
  ADD COLUMN IF NOT EXISTS resep_id bigint REFERENCES public.resep(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS menu_resep_idx ON public.menu (resep_id);

ALTER TABLE public.resep ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resep_bahan ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.resep, public.resep_bahan FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.resep, public.resep_bahan TO service_role;

-- Backfill: setiap menu lama yang sudah memiliki baris di `resep_menu` dan belum
-- memiliki `resep_id` dibuatkan resep masternya secara idempoten.
DO $$
DECLARE
  m record;
  v_resep_id bigint;
BEGIN
  FOR m IN
    SELECT DISTINCT mu.id, mu.nama, mu.q_factor_persen, mu.biaya_kemasan, mu.harga
    FROM public.menu mu
    WHERE mu.resep_id IS NULL
      AND EXISTS (
        SELECT 1 FROM public.resep_menu rm
        WHERE rm.menu_id = mu.id AND rm.jumlah > 0
      )
    ORDER BY mu.id
  LOOP
    INSERT INTO public.resep (nama, q_factor_persen, biaya_kemasan, harga_jual)
    VALUES (
      m.nama,
      COALESCE(m.q_factor_persen, 0),
      GREATEST(0, COALESCE(m.biaya_kemasan, 0)),
      GREATEST(0, COALESCE(m.harga, 0))
    )
    RETURNING id INTO v_resep_id;

    INSERT INTO public.resep_bahan (resep_id, bahan_id, jumlah)
    SELECT v_resep_id, rm.bahan_id, rm.jumlah
    FROM public.resep_menu rm
    WHERE rm.menu_id = m.id AND rm.jumlah > 0
    ON CONFLICT (resep_id, bahan_id) DO NOTHING;

    UPDATE public.menu SET resep_id = v_resep_id WHERE id = m.id;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.simpan_resep_master(
  p_resep_id bigint,
  p_nama text,
  p_baris jsonb,
  p_q_factor_persen numeric,
  p_biaya_kemasan integer,
  p_harga_jual integer
)
RETURNS bigint
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_nama text := btrim(COALESCE(p_nama, ''));
  v_resep_id bigint;
BEGIN
  IF v_nama = '' THEN
    RAISE EXCEPTION 'Nama resep wajib diisi';
  END IF;
  IF p_q_factor_persen IS NULL OR p_q_factor_persen < 0 OR p_q_factor_persen > 100 THEN
    RAISE EXCEPTION 'Q-Factor harus antara 0 dan 100 persen';
  END IF;
  IF p_biaya_kemasan IS NULL OR p_biaya_kemasan < 0 THEN
    RAISE EXCEPTION 'Biaya kemasan tidak boleh negatif';
  END IF;
  IF p_harga_jual IS NULL OR p_harga_jual < 0 THEN
    RAISE EXCEPTION 'Harga jual tidak boleh negatif';
  END IF;
  IF p_baris IS NULL OR jsonb_typeof(p_baris) <> 'array' OR jsonb_array_length(p_baris) = 0 THEN
    RAISE EXCEPTION 'Resep harus berisi minimal satu bahan';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_baris) AS b(bahan_id bigint, jumlah numeric)
    WHERE b.bahan_id IS NULL OR b.bahan_id <= 0 OR b.jumlah IS NULL OR b.jumlah <= 0
  ) THEN
    RAISE EXCEPTION 'Bahan atau jumlah resep tidak sah';
  END IF;
  IF (
    SELECT count(*) <> count(DISTINCT b.bahan_id)
    FROM jsonb_to_recordset(p_baris) AS b(bahan_id bigint, jumlah numeric)
  ) THEN
    RAISE EXCEPTION 'Bahan yang sama tidak boleh ditambahkan dua kali';
  END IF;

  IF p_resep_id IS NULL OR p_resep_id <= 0 THEN
    INSERT INTO public.resep (nama, q_factor_persen, biaya_kemasan, harga_jual)
    VALUES (left(v_nama, 80), p_q_factor_persen, p_biaya_kemasan, p_harga_jual)
    RETURNING id INTO v_resep_id;
  ELSE
    SELECT id INTO v_resep_id FROM public.resep WHERE id = p_resep_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Resep tidak ditemukan';
    END IF;
    UPDATE public.resep
    SET nama = left(v_nama, 80),
        q_factor_persen = p_q_factor_persen,
        biaya_kemasan = p_biaya_kemasan,
        harga_jual = p_harga_jual,
        updated_at = now()
    WHERE id = v_resep_id;
  END IF;

  DELETE FROM public.resep_bahan WHERE resep_id = v_resep_id;
  INSERT INTO public.resep_bahan (resep_id, bahan_id, jumlah)
  SELECT v_resep_id, b.bahan_id, b.jumlah
  FROM jsonb_to_recordset(p_baris) AS b(bahan_id bigint, jumlah numeric);

  -- Sinkronkan menu yang terhubung ke resep master ini secara atomik.
  UPDATE public.menu
  SET q_factor_persen = p_q_factor_persen,
      biaya_kemasan = p_biaya_kemasan,
      updated_at = now()
  WHERE resep_id = v_resep_id;

  DELETE FROM public.resep_menu
  WHERE menu_id IN (SELECT id FROM public.menu WHERE resep_id = v_resep_id);

  INSERT INTO public.resep_menu (menu_id, bahan_id, jumlah, perkiraan)
  SELECT m.id, rb.bahan_id, rb.jumlah, false
  FROM public.menu m
  JOIN public.resep_bahan rb ON rb.resep_id = v_resep_id
  WHERE m.resep_id = v_resep_id;

  RETURN v_resep_id;
END;
$$;

REVOKE ALL ON FUNCTION public.simpan_resep_master(bigint, text, jsonb, numeric, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.simpan_resep_master(bigint, text, jsonb, numeric, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.buat_menu_dari_resep(
  p_resep_id bigint,
  p_nama text,
  p_deskripsi text,
  p_harga integer,
  p_kategori_id integer,
  p_foto_url text,
  p_pilihan jsonb,
  p_rekomendasi boolean
)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_nama text := btrim(COALESCE(p_nama, ''));
  v_q_factor numeric(5,2);
  v_kemasan integer;
  v_menu_id integer;
BEGIN
  IF p_resep_id IS NULL OR p_resep_id <= 0 THEN
    RAISE EXCEPTION 'Resep wajib dipilih terlebih dahulu';
  END IF;
  IF v_nama = '' THEN
    RAISE EXCEPTION 'Nama menu wajib diisi';
  END IF;
  IF p_harga IS NULL OR p_harga < 0 THEN
    RAISE EXCEPTION 'Harga menu tidak sah';
  END IF;

  SELECT q_factor_persen, biaya_kemasan
  INTO v_q_factor, v_kemasan
  FROM public.resep
  WHERE id = p_resep_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Resep tidak ditemukan';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.resep_bahan WHERE resep_id = p_resep_id) THEN
    RAISE EXCEPTION 'Resep belum memiliki komposisi bahan';
  END IF;

  INSERT INTO public.menu (
    nama,
    deskripsi,
    harga,
    kategori_id,
    foto_url,
    pilihan,
    rekomendasi,
    tersedia,
    draf,
    urutan,
    resep_id,
    q_factor_persen,
    biaya_kemasan
  )
  VALUES (
    left(v_nama, 80),
    left(COALESCE(btrim(p_deskripsi), ''), 240),
    p_harga,
    p_kategori_id,
    NULLIF(btrim(COALESCE(p_foto_url, '')), ''),
    COALESCE(p_pilihan, '[]'::jsonb),
    COALESCE(p_rekomendasi, false),
    true,
    false,
    99,
    p_resep_id,
    v_q_factor,
    v_kemasan
  )
  RETURNING id INTO v_menu_id;

  INSERT INTO public.resep_menu (menu_id, bahan_id, jumlah, perkiraan)
  SELECT v_menu_id, rb.bahan_id, rb.jumlah, false
  FROM public.resep_bahan rb
  WHERE rb.resep_id = p_resep_id;

  RETURN v_menu_id;
END;
$$;

REVOKE ALL ON FUNCTION public.buat_menu_dari_resep(bigint, text, text, integer, integer, text, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.buat_menu_dari_resep(bigint, text, text, integer, integer, text, jsonb, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.hapus_resep_master(p_resep_id bigint)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_resep_id IS NULL OR p_resep_id <= 0 THEN
    RAISE EXCEPTION 'ID resep tidak sah';
  END IF;
  PERFORM 1 FROM public.resep WHERE id = p_resep_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Resep tidak ditemukan';
  END IF;
  IF EXISTS (SELECT 1 FROM public.menu WHERE resep_id = p_resep_id) THEN
    RAISE EXCEPTION 'Resep masih dipakai oleh menu; hapus menunya terlebih dahulu';
  END IF;

  DELETE FROM public.resep WHERE id = p_resep_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.hapus_resep_master(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hapus_resep_master(bigint) TO service_role;
