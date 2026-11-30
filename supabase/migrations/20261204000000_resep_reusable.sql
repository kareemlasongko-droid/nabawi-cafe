-- Resep reusable, pengaitan menu multi-resep, dan kategori bahan terkelola.
-- Data resep_menu lama sengaja TIDAK dikonversi otomatis. Alur stok lama
-- tetap dapat membaca tabel tersebut selama admin menautkan resep baru.

CREATE TABLE IF NOT EXISTS public.kategori_bahan (
  id bigserial PRIMARY KEY,
  nama text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.kategori_bahan (nama)
VALUES
  ('Daging & protein'), ('Sayuran'), ('Bumbu'), ('Karbohidrat'),
  ('Susu & telur'), ('Minyak & saus'), ('Minuman'), ('Lainnya')
ON CONFLICT (nama) DO NOTHING;

ALTER TABLE public.bahan DROP CONSTRAINT IF EXISTS bahan_kategori_check;
ALTER TABLE public.bahan ADD COLUMN IF NOT EXISTS kategori_id bigint;
UPDATE public.bahan b
SET kategori_id = kb.id
FROM public.kategori_bahan kb
WHERE b.kategori_id IS NULL AND kb.nama = COALESCE(b.kategori, 'Lainnya');
UPDATE public.bahan
SET kategori_id = (SELECT id FROM public.kategori_bahan WHERE nama = 'Lainnya')
WHERE kategori_id IS NULL;
ALTER TABLE public.bahan ALTER COLUMN kategori_id SET NOT NULL;
DO $$ BEGIN
  ALTER TABLE public.bahan ADD CONSTRAINT bahan_kategori_id_fk
    FOREIGN KEY (kategori_id) REFERENCES public.kategori_bahan(id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
CREATE INDEX IF NOT EXISTS bahan_kategori_id_idx ON public.bahan(kategori_id);

CREATE TABLE IF NOT EXISTS public.resep (
  id bigserial PRIMARY KEY,
  nama text NOT NULL,
  kategori text NOT NULL DEFAULT 'Lainnya',
  catatan text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS resep_nama_idx ON public.resep(lower(nama));

CREATE TABLE IF NOT EXISTS public.resep_bahan (
  id bigserial PRIMARY KEY,
  resep_id bigint NOT NULL REFERENCES public.resep(id) ON DELETE CASCADE,
  bahan_id bigint NOT NULL REFERENCES public.bahan(id) ON DELETE RESTRICT,
  jumlah numeric NOT NULL CHECK (jumlah > 0),
  perkiraan boolean NOT NULL DEFAULT false,
  UNIQUE (resep_id, bahan_id)
);
CREATE INDEX IF NOT EXISTS resep_bahan_bahan_idx ON public.resep_bahan(bahan_id);

CREATE TABLE IF NOT EXISTS public.menu_resep (
  id bigserial PRIMARY KEY,
  menu_id integer NOT NULL REFERENCES public.menu(id) ON DELETE CASCADE,
  resep_id bigint NOT NULL REFERENCES public.resep(id) ON DELETE RESTRICT,
  jumlah numeric NOT NULL DEFAULT 1 CHECK (jumlah > 0),
  UNIQUE (menu_id, resep_id)
);
CREATE INDEX IF NOT EXISTS menu_resep_resep_idx ON public.menu_resep(resep_id);

ALTER TABLE public.kategori_bahan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resep ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resep_bahan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_resep ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS resep_sentuh ON public.resep;
CREATE TRIGGER resep_sentuh BEFORE UPDATE ON public.resep
  FOR EACH ROW EXECUTE FUNCTION public.sentuh_updated_at();
