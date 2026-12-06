-- WROOMER.PL / zgłoszenia ogłoszeń (DSA) zapisywane bezpośrednio ze strony.
-- Uruchom raz w Supabase -> SQL Editor. Do tego czasu formularz używa e-maila (mailto) jako zapasu.
CREATE TABLE IF NOT EXISTS public.zgloszenia (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  ogloszenie_id text,
  ogloszenie_url text,
  ogloszenie_tytul text,
  powod text NOT NULL CHECK (char_length(powod) BETWEEN 1 AND 200),
  uzasadnienie text NOT NULL CHECK (char_length(uzasadnienie) BETWEEN 15 AND 4000),
  zglaszajacy text NOT NULL CHECK (char_length(zglaszajacy) BETWEEN 1 AND 120),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254 AND email LIKE '%@%'),
  dobra_wiara boolean NOT NULL CHECK (dobra_wiara),
  status text NOT NULL DEFAULT 'nowe' CHECK (status IN ('nowe', 'w_toku', 'zamkniete'))
);

ALTER TABLE public.zgloszenia ENABLE ROW LEVEL SECURITY;

-- Każdy (także niezalogowany) może TYLKO dodać zgłoszenie; nie może go odczytać ani zmienić.
DROP POLICY IF EXISTS zgloszenia_insert_public ON public.zgloszenia;
CREATE POLICY zgloszenia_insert_public ON public.zgloszenia
  FOR INSERT TO anon, authenticated
  WITH CHECK (status = 'nowe');

-- Odczyt i obsługa tylko dla administratora.
DROP POLICY IF EXISTS zgloszenia_admin_select ON public.zgloszenia;
CREATE POLICY zgloszenia_admin_select ON public.zgloszenia
  FOR SELECT TO authenticated USING (public.is_wroomer_admin());
DROP POLICY IF EXISTS zgloszenia_admin_update ON public.zgloszenia;
CREATE POLICY zgloszenia_admin_update ON public.zgloszenia
  FOR UPDATE TO authenticated USING (public.is_wroomer_admin()) WITH CHECK (public.is_wroomer_admin());

GRANT INSERT ON public.zgloszenia TO anon, authenticated;
GRANT SELECT, UPDATE ON public.zgloszenia TO authenticated;
