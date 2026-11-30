-- Pastikan kategori bahan tersedia di database produksi dan tetapkan
-- klasifikasi awal untuk bahan yang sudah ada. Daftar kategori sejalan
-- dengan pilihan di app/components/order/TabStok.tsx.
ALTER TABLE public.bahan
  ADD COLUMN IF NOT EXISTS kategori text NOT NULL DEFAULT 'Lainnya';

ALTER TABLE public.bahan
  DROP CONSTRAINT IF EXISTS bahan_kategori_check;
ALTER TABLE public.bahan
  ADD CONSTRAINT bahan_kategori_check CHECK (kategori IN (
    'Daging & protein', 'Sayuran', 'Bumbu', 'Karbohidrat',
    'Susu & telur', 'Minyak & saus', 'Minuman', 'Lainnya'
  ));

UPDATE public.bahan
SET kategori = CASE
  WHEN nama IN (
    'Ayam Fillet', 'Ayam Potong', 'Daging Sapi', 'Gurame', 'Iga Sapi',
    'Ikan Tuna', 'Sosis', 'Tahu', 'Tempe', 'Udang', 'Wagyu Meltique'
  ) THEN 'Daging & protein'
  WHEN nama IN (
    'Es Krim', 'Keju Cheddar', 'Keju Cream', 'Keju Mozarella', 'Krim Kental',
    'Margarin', 'Mentega', 'Susu Kental Manis', 'Susu UHT', 'Telur'
  ) THEN 'Susu & telur'
  WHEN nama IN (
    'Jagung', 'Kacang Panjang', 'Kangkung', 'Kentang', 'Kol', 'Selada',
    'Timun', 'Tomat', 'Wortel'
  ) THEN 'Sayuran'
  WHEN nama IN (
    'Bawang Bombay', 'Bawang Goreng', 'Bawang Merah', 'Bawang Putih',
    'Bumbu Balado', 'Bumbu Kacang', 'Cabai Merah', 'Cabai Rawit',
    'Daun Bawang', 'Daun Jeruk', 'Garam', 'Gula Pasir', 'Jahe',
    'Kaldu Bubuk', 'Kacang Tanah', 'Kecap Manis', 'Kunyit', 'Lengkuas',
    'Saus Sambal', 'Saus Teriyaki', 'Saus Tiram', 'Saus Tomat', 'Serai'
  ) THEN 'Bumbu'
  WHEN nama IN ('Minyak Goreng', 'Santan') THEN 'Minyak & saus'
  WHEN nama IN (
    'Air Mineral', 'Alpukat', 'Buah Naga', 'Bubuk Coklat', 'Bubuk Kopi',
    'Bubuk Matcha', 'Bubuk Red Velvet', 'Bubuk Taro', 'Espresso Shot',
    'Es Batu', 'Jeruk', 'Jeruk Lemon', 'Mangga', 'Pisang', 'Sirsak',
    'Sirup Gula Aren', 'Sirup Hazelnut', 'Sirup Karamel', 'Sirup Leci',
    'Sirup Lychee', 'Sirup Stroberi', 'Sirup Vanila', 'Stroberi',
    'Teh Bubuk', 'Teh Celup'
  ) THEN 'Minuman'
  WHEN nama IN (
    'Beras', 'Beras Ketan', 'Bihun', 'Brownies', 'Cinnamon Roll', 'Cireng',
    'Cookies', 'Croffle', 'Keripik Kentang', 'Kerupuk', 'Mie Spaghetti',
    'Mie Telur', 'Onion Ring', 'Roti Burger', 'Roti Croissant', 'Singkong',
    'Tepung Bumbu', 'Tepung Bumbu Instan', 'Tepung Roti', 'Tepung Terigu'
  ) THEN 'Karbohidrat'
  ELSE 'Lainnya'
END;
