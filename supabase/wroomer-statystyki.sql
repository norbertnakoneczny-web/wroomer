-- WROOMER.PL / Statystyki na żywo dla panelu administratora.
-- Strona zapisuje anonimowe odsłony: ścieżkę, domenę, z której przyszedł odwiedzający, i typ urządzenia.
-- Bez ciasteczek, adresów IP i identyfikatorów osób. Odczyt tylko przez funkcję dla administratora.

CREATE TABLE IF NOT EXISTS public.odwiedziny (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  path text NOT NULL CHECK (char_length(path) BETWEEN 1 AND 300),
  ref text CHECK (ref IS NULL OR char_length(ref) <= 100),
  device text CHECK (device IS NULL OR device IN ('mobile', 'tablet', 'desktop')),
  utm text CHECK (utm IS NULL OR char_length(utm) <= 60)
);
CREATE INDEX IF NOT EXISTS odwiedziny_at_idx ON public.odwiedziny (at);

ALTER TABLE public.odwiedziny ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS odwiedziny_insert ON public.odwiedziny;
CREATE POLICY odwiedziny_insert ON public.odwiedziny
  FOR INSERT TO anon, authenticated
  WITH CHECK (at > now() - interval '1 minute' AND at < now() + interval '1 minute');
REVOKE ALL ON public.odwiedziny FROM anon, authenticated;
GRANT INSERT (path, ref, device, utm) ON public.odwiedziny TO anon, authenticated;
GRANT USAGE ON SEQUENCE public.odwiedziny_id_seq TO anon, authenticated;

-- Zbiorcze statystyki za okres: p_hours = 24, 168 (7 dni) albo 720 (30 dni).
CREATE OR REPLACE FUNCTION public.wroomer_statystyki(p_hours integer DEFAULT 168)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  since timestamptz := now() - make_interval(hours => greatest(1, least(p_hours, 2160)));
  hourly boolean := p_hours <= 48;
  r jsonb;
BEGIN
  IF NOT public.is_wroomer_admin() THEN
    RAISE EXCEPTION 'Brak uprawnień';
  END IF;
  WITH v AS (
    SELECT * FROM public.odwiedziny WHERE at >= since
  ), ext AS (
    SELECT * FROM v WHERE ref IS NULL OR ref NOT LIKE '%wroomer.pl'
  )
  SELECT jsonb_build_object(
    'since', since,
    'hourly', hourly,
    'odslony', (SELECT count(*) FROM v),
    'wejscia', (SELECT count(*) FROM ext),
    'online', (SELECT count(*) FROM public.odwiedziny WHERE at >= now() - interval '5 minutes'),
    'odslony_ogloszen', (SELECT count(*) FROM public.ogloszenie_wyswietlenia WHERE viewed_at >= since),
    'os_czasu', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('t', t, 'n', n) ORDER BY t)
      FROM (
        SELECT date_trunc(CASE WHEN hourly THEN 'hour' ELSE 'day' END, at AT TIME ZONE 'Europe/Warsaw') AS t, count(*) AS n
        FROM v GROUP BY 1
      ) s), '[]'::jsonb),
    'strony', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('k', path, 'n', n) ORDER BY n DESC)
      FROM (SELECT path, count(*) AS n FROM v GROUP BY path ORDER BY n DESC LIMIT 12) s), '[]'::jsonb),
    'zrodla', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('k', k, 'n', n) ORDER BY n DESC)
      FROM (
        SELECT CASE
                 WHEN ref IS NULL THEN 'Bezpośrednio'
                 WHEN ref ~ '(^|\.)google\.' THEN 'Google'
                 WHEN ref ~ '(^|\.)(facebook\.com|fb\.me|fb\.com)$' THEN 'Facebook'
                 WHEN ref ~ '(^|\.)(bing\.com|duckduckgo\.com|yahoo\.com)$' THEN 'Inne wyszukiwarki'
                 ELSE ref END AS k,
               count(*) AS n
        FROM ext GROUP BY 1 ORDER BY n DESC LIMIT 10) s), '[]'::jsonb),
    'kampanie', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('k', utm, 'n', n) ORDER BY n DESC)
      FROM (SELECT utm, count(*) AS n FROM v WHERE utm IS NOT NULL GROUP BY utm ORDER BY n DESC LIMIT 8) s), '[]'::jsonb),
    'urzadzenia', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('k', coalesce(device, 'inne'), 'n', n) ORDER BY n DESC)
      FROM (SELECT device, count(*) AS n FROM v GROUP BY device) s), '[]'::jsonb),
    'ogloszenia', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', s.id, 'k', o.title, 'n', s.n, 'cena', o.price) ORDER BY s.n DESC)
      FROM (SELECT ogloszenie_id AS id, count(*) AS n FROM public.ogloszenie_wyswietlenia
            WHERE viewed_at >= since GROUP BY ogloszenie_id ORDER BY n DESC LIMIT 10) s
      JOIN public.ogloszenia o ON o.id = s.id), '[]'::jsonb),
    'komisy', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('k', k.nazwa, 'status', k.status,
               'aktywne', (SELECT count(*) FROM public.ogloszenia o WHERE o.user_id = k.user_id AND o.status = 'active'),
               'odslony', (SELECT count(*) FROM public.ogloszenie_wyswietlenia w JOIN public.ogloszenia o ON o.id = w.ogloszenie_id
                           WHERE o.user_id = k.user_id AND w.viewed_at >= since)) ORDER BY k.created_at)
      FROM public.komisy k), '[]'::jsonb),
    'nowe_ogloszenia', (SELECT count(*) FROM public.ogloszenia WHERE created_at >= since),
    'aktywne_ogloszenia', (SELECT count(*) FROM public.ogloszenia WHERE status = 'active')
  ) INTO r;
  RETURN r;
END;
$$;

REVOKE ALL ON FUNCTION public.wroomer_statystyki(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wroomer_statystyki(integer) TO authenticated;
