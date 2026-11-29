-- Kategori tetap melekat pada bahan agar daftar stok dapat dikelompokkan
-- secara konsisten dan pencarian dapat mencakup nama maupun kategori.
ALTER TABLE public.bahan
  ADD COLUMN IF NOT EXISTS kategori text NOT NULL DEFAULT 'Lainnya';

ALTER TABLE public.bahan
  DROP CONSTRAINT IF EXISTS bahan_kategori_check;

ALTER TABLE public.bahan
  ADD CONSTRAINT bahan_kategori_check CHECK (
    kategori IN (
      'Daging & protein',
      'Sayuran',
      'Bumbu',
      'Karbohidrat',
      'Susu & telur',
      'Minyak & saus',
      'Minuman',
      'Lainnya'
    )
  );
