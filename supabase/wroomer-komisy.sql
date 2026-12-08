-- WROOMER.PL / zgody komisów na import ogłoszeń (strona /komis.html).
-- Uruchom raz w Supabase -> SQL Editor. Do tego czasu strona /komis.html pokazuje komunikat,
-- że rejestracja komisów jest chwilowo niedostępna.
-- UWAGA: baza testowa i produkcyjna są wspólne.

CREATE TABLE IF NOT EXISTS public.komisy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  nazwa text NOT NULL CHECK (char_length(nazwa) BETWEEN 2 AND 120),
  link text NOT NULL CHECK (char_length(link) BETWEEN 10 AND 500 AND link ~* '^https?://'),
  dodatkowe_linki text[] NOT NULL DEFAULT '{}' CHECK (cardinality(dodatkowe_linki) <= 5),
  telefon text CHECK (telefon IS NULL OR char_length(telefon) <= 40),
  miasto text CHECK (miasto IS NULL OR char_length(miasto) <= 80),
  zgoda boolean NOT NULL DEFAULT false,
  zgoda_at timestamptz,
  zgoda_tekst text,
  status text NOT NULL DEFAULT 'oczekuje'
    CHECK (status IN ('oczekuje', 'aktywny', 'wstrzymany', 'odrzucony')),
  ostatnia_synchronizacja timestamptz,
  uwagi_admin text
);

ALTER TABLE public.komisy ENABLE ROW LEVEL SECURITY;

-- Właściciel komisu nie może sam zmienić statusu, daty synchronizacji ani uwag administratora.
-- Może tylko wycofać zgodę: wtedy komis przechodzi w status „wstrzymany” i import się zatrzymuje.
CREATE OR REPLACE FUNCTION public.wroomer_komisy_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  is_admin boolean := public.is_wroomer_admin();
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    NEW.email := coalesce(auth.jwt() ->> 'email', NEW.email);
    IF NOT is_admin THEN
      NEW.status := 'oczekuje';
      NEW.ostatnia_synchronizacja := NULL;
      NEW.uwagi_admin := NULL;
    END IF;
  ELSE
    NEW.user_id := OLD.user_id;
    NEW.created_at := OLD.created_at;
    IF NOT is_admin THEN
      NEW.status := OLD.status;
      NEW.ostatnia_synchronizacja := OLD.ostatnia_synchronizacja;
      NEW.uwagi_admin := OLD.uwagi_admin;
      NEW.email := OLD.email;
      IF NOT NEW.zgoda THEN
        NEW.status := 'wstrzymany';
      ELSIF NOT OLD.zgoda AND OLD.status = 'wstrzymany' THEN
        -- ponowna zgoda wraca do kolejki administratora
        NEW.status := 'oczekuje';
      END IF;
    END IF;
  END IF;
  IF NEW.zgoda AND (TG_OP = 'INSERT' OR NOT OLD.zgoda) THEN
    NEW.zgoda_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS wroomer_komisy_guard ON public.komisy;
CREATE TRIGGER wroomer_komisy_guard
  BEFORE INSERT OR UPDATE ON public.komisy
  FOR EACH ROW EXECUTE FUNCTION public.wroomer_komisy_guard();

DROP POLICY IF EXISTS komisy_owner_select ON public.komisy;
CREATE POLICY komisy_owner_select ON public.komisy
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_wroomer_admin());

DROP POLICY IF EXISTS komisy_owner_insert ON public.komisy;
CREATE POLICY komisy_owner_insert ON public.komisy
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND zgoda);

DROP POLICY IF EXISTS komisy_owner_update ON public.komisy;
CREATE POLICY komisy_owner_update ON public.komisy
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_wroomer_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_wroomer_admin());

DROP POLICY IF EXISTS komisy_admin_delete ON public.komisy;
CREATE POLICY komisy_admin_delete ON public.komisy
  FOR DELETE TO authenticated USING (public.is_wroomer_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.komisy TO authenticated;

-- Oznaczenie daty ostatniej aktualizacji ogłoszeń komisu (wywołuje administrator po imporcie).
CREATE OR REPLACE FUNCTION public.wroomer_komis_zsynchronizowano(p_komis uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_wroomer_admin() THEN
    RAISE EXCEPTION 'Brak uprawnień';
  END IF;
  UPDATE public.komisy SET ostatnia_synchronizacja = now()
   WHERE id = p_komis AND status = 'aktywny' AND zgoda;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Komis nie ma aktywnej zgody na import';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.wroomer_komis_zsynchronizowano(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wroomer_komis_zsynchronizowano(uuid) TO authenticated;
