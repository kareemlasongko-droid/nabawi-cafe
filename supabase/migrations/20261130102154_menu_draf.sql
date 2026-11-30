-- Menu dapat disimpan sebagai draf saat admin mengisi resep.
-- Draf tidak tampil di katalog publik dan hanya bisa dijual setelah diterbitkan.
ALTER TABLE public.menu
  ADD COLUMN IF NOT EXISTS draf boolean NOT NULL DEFAULT false;
