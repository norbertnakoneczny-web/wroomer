-- WROOMER.PL / Storage: zapis, podmiana i usuwanie plików w koszykach images i listing-images tylko dla administratora.
-- Wcześniej reguły dla roli public pozwalały każdemu (także niezalogowanemu) wgrywać i podmieniać zdjęcia,
-- a w listing-images także je usuwać. Strona wgrywa zdjęcia użytkowników tylko do koszyka ogloszenia
-- (każdy do własnego folderu), a do images i listing-images zapisuje wyłącznie administrator przy imporcie.
-- Publiczne wyświetlanie zdjęć (adresy /object/public/...) działa bez zmian.

DROP POLICY IF EXISTS "auth upload images" ON storage.objects;
DROP POLICY IF EXISTS "auth update images" ON storage.objects;
DROP POLICY IF EXISTS "auth delete images" ON storage.objects;
DROP POLICY IF EXISTS "storage insert" ON storage.objects;
DROP POLICY IF EXISTS "storage delete" ON storage.objects;

DROP POLICY IF EXISTS wroomer_admin_insert_import ON storage.objects;
CREATE POLICY wroomer_admin_insert_import ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('images', 'listing-images') AND public.is_wroomer_admin());

DROP POLICY IF EXISTS wroomer_admin_update_import ON storage.objects;
CREATE POLICY wroomer_admin_update_import ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id IN ('images', 'listing-images') AND public.is_wroomer_admin())
  WITH CHECK (bucket_id IN ('images', 'listing-images') AND public.is_wroomer_admin());

DROP POLICY IF EXISTS wroomer_admin_delete_import ON storage.objects;
CREATE POLICY wroomer_admin_delete_import ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id IN ('images', 'listing-images') AND public.is_wroomer_admin());

-- Odczyt listy plików w images tylko dla administratora (dodane 2026-12-09 przy porządkach w Storage).
DROP POLICY IF EXISTS wroomer_admin_select_images ON storage.objects;
CREATE POLICY wroomer_admin_select_images ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'images' AND public.is_wroomer_admin());
