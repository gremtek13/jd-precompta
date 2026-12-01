-- RETOUR DE `orphelin_du_depot_du_client` (DEPOT-CLIENT-Q1 (A)) : la policy du déposant et sa fonction retirées, le seau des
-- pièces rendu à la seule policy de suppression du cabinet (`pieces_storage_delete`, inchangée). À COLLER : il retire une policy
-- et une fonction (« drop »), que l'outil d'application retient ; dans une transaction, sur l'accord du cabinet. Aucune donnée :
-- un fichier que le client a retiré entre-temps ne revient pas (il n'était désigné par aucune ligne). Il se joue AVANT les
-- retours d'INAL1 (`piece_figee_dans_le_stockage`) et de 254 (`fichier_cite_par_une_ecriture_libre`). La migration se
-- réapplique ensuite telle quelle (sa garde de tête retrouve l'état de production).

-- La garde de tête : ne retirer que ce que la migration a posé, tel qu'elle l'a posé.
do $garde$
declare
  v_chemin constant text := current_setting('search_path');
  v_orphelin constant text := '((bucket_id = ''pieces''::text) AND CASE WHEN (name ~ ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{1,20}-[A-Za-z0-9._]*$''::text) THEN ((owner_id = ( SELECT (auth.uid())::text AS uid)) AND (created_at > (now() - ''00:15:00''::interval)) AND (EXISTS ( SELECT 1 FROM public.memberships m WHERE ((m.dossier_id = (split_part(objects.name, ''/''::text, 1))::uuid) AND (m.user_id = ( SELECT auth.uid() AS uid))))) AND (NOT public.fichier_designe(name))) ELSE false END)';
  v_rendu text;
begin
  if to_regprocedure('public.fichier_designe(text)') is null then
    raise exception 'La fonction fichier_designe manque : la migration orphelin_du_depot_du_client n''est pas en base, rien à retirer.';
  end if;
  if md5(replace((select p.prosrc from pg_proc p where p.oid = 'public.fichier_designe(text)'::regprocedure), chr(13), ''))
       is distinct from '37dd5e62dad0d8e4168e7f65203e3134' then
    raise exception 'La fonction fichier_designe n''est plus celle que la migration a posée : relire la base avant de la retirer.';
  end if;
  perform set_config('search_path', '', true);
  select regexp_replace(pg_get_expr(p.polqual, p.polrelid), '[[:space:]]+', ' ', 'g') into v_rendu
    from pg_policy p
   where p.polrelid = 'storage.objects'::regclass and p.polname = 'pieces_storage_orphelin_du_deposant' and p.polcmd = 'd'
     and p.polpermissive and p.polroles = array['authenticated'::regrole]::oid[] and p.polwithcheck is null;
  perform set_config('search_path', v_chemin, true);
  if v_rendu is distinct from v_orphelin then
    raise exception 'La policy pieces_storage_orphelin_du_deposant n''est pas celle que la migration a posée : relire la base avant de la retirer.';
  end if;
  -- Aucune autre policy n'appelle la fonction : elle part seule, avec la policy.
  if exists (select 1 from pg_depend d join pg_policy p on p.oid = d.objid
              where d.classid = 'pg_policy'::regclass and d.refclassid = 'pg_proc'::regclass
                and d.refobjid = 'public.fichier_designe(text)'::regprocedure
                and p.polname <> 'pieces_storage_orphelin_du_deposant') then
    raise exception 'Une autre policy appelle fichier_designe : la relire avant de retirer la fonction.';
  end if;
end
$garde$;

drop policy pieces_storage_orphelin_du_deposant on storage.objects;
drop function public.fichier_designe(text);

-- La garde de fin : ni la policy ni la fonction ; la surface de suppression du seau pieces rendue à celle d'INAL1.
do $fin$
declare
  v_chemin constant text := current_setting('search_path');
  v_suppression constant text := '((bucket_id = ''pieces''::text) AND public.admin_du_dossier(((storage.foldername(name))[1])::uuid) AND (NOT public.fichier_fige(name)))';
  v_surface text;
begin
  if to_regprocedure('public.fichier_designe(text)') is not null
     or exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass
                 and p.polname = 'pieces_storage_orphelin_du_deposant') then
    raise exception 'Garde de fin : la policy du déposant ou sa fonction est encore là.';
  end if;
  perform set_config('search_path', '', true);
  select string_agg(p.polname || ':' || p.polcmd::text || ':' || p.polroles::regrole[]::text || ':'
                    || coalesce(pg_get_expr(p.polqual, p.polrelid), '-'), ' ; ' order by p.polname collate "C")
    into v_surface
    from pg_policy p
   where p.polrelid = 'storage.objects'::regclass and p.polpermissive and p.polcmd in ('d', '*')
     and (coalesce(pg_get_expr(p.polqual, p.polrelid), '') like '%''pieces''%'
          or coalesce(pg_get_expr(p.polqual, p.polrelid), '') not like '%bucket_id%');
  perform set_config('search_path', v_chemin, true);
  if v_surface is distinct from 'pieces_storage_delete:d:{authenticated}:' || v_suppression then
    raise exception 'Garde de fin : la surface de suppression du seau pieces n''est pas celle d''avant la migration.';
  end if;
end
$fin$;
