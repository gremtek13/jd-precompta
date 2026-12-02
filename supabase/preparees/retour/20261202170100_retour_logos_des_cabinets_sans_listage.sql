-- LE RETOUR DE NEUF-Q1 (A) (`logos_des_cabinets_sans_listage`, supabase/preparees/20261202170000_logos_des_cabinets_sans_listage.sql) :
-- il rend à storage.objects la lecture d'hier — `cabinet_logos_lecture_publique`, lecture, sans clause TO, au seul prédicat du
-- seau — et retire la lecture du cabinet que la migration a posée, et rien d'autre. C'est un ÉLARGISSEMENT : la liste du seau
-- des logos, et avec elle l'identifiant de chaque cabinet, se rouvre à tout rôle, sans session (CLAUDE.md : une policy élargie
-- demande l'accord explicite du cabinet). Il se COLLE dans l'éditeur SQL de Supabase, dans une transaction, avec sa ligne
-- d'historique : il retire une policy, que l'outil retiendrait. Aucune donnée n'est touchée ; l'adresse publique d'un logo le
-- sert avant comme après. Il se joue AVANT le retour de SECU3-Q1 (`stockage_sans_mise_a_jour`), qui attend cette lecture
-- publique à sa garde de fin.

-- La garde de tête : l'état que la migration a posé, lu sous un chemin vide.
do $garde$
declare
  v_chemin constant text := current_setting('search_path');
  v_lecture constant text := '((bucket_id = ''cabinet-logos''::text) AND CASE WHEN (name ~ ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/''::text) THEN public.admin_du_cabinet(((storage.foldername(name))[1])::uuid) ELSE false END)';
begin
  perform set_config('search_path', '', true);
  if not exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'cabinet_logos_lecture_du_cabinet'
                   and p.polcmd = 'r' and p.polpermissive and p.polroles = array['authenticated'::regrole]::oid[]
                   and regexp_replace(pg_get_expr(p.polqual, p.polrelid), '[[:space:]]+', ' ', 'g') = v_lecture
                   and p.polwithcheck is null) then
    raise exception 'Retour de NEUF-Q1 : la policy cabinet_logos_lecture_du_cabinet n''est pas celle que la migration a posée : rien n''est rendu sans la relire.';
  end if;
  if exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'cabinet_logos_lecture_publique') then
    raise exception 'Retour de NEUF-Q1 : la policy cabinet_logos_lecture_publique est déjà là : rien à rendre.';
  end if;
  perform set_config('search_path', v_chemin, true);
end
$garde$;

create policy "cabinet_logos_lecture_publique" on storage.objects
  for select
  using (bucket_id = 'cabinet-logos');

drop policy cabinet_logos_lecture_du_cabinet on storage.objects;

-- La garde de fin : la lecture d'hier, mot pour mot, et la seule permissive de lecture qui atteigne le seau des logos.
do $fin$
declare
  v_chemin constant text := current_setting('search_path');
  v_lecteurs text;
begin
  perform set_config('search_path', '', true);
  if not exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'cabinet_logos_lecture_publique'
                   and p.polcmd = 'r' and p.polpermissive and p.polroles = array[0]::oid[]
                   and pg_get_expr(p.polqual, p.polrelid) = '(bucket_id = ''cabinet-logos''::text)' and p.polwithcheck is null) then
    raise exception 'Garde de fin du retour : la policy cabinet_logos_lecture_publique n''est pas revenue à son texte d''hier.';
  end if;
  select string_agg(p.polname, ',' order by p.polname collate "C") into v_lecteurs
    from pg_policy p
   where p.polrelid = 'storage.objects'::regclass and p.polpermissive and p.polcmd in ('r', '*')
     and coalesce(substring(regexp_replace(coalesce(pg_get_expr(p.polqual, p.polrelid), ''), '[[:space:]]+', ' ', 'g')
                            from '^[(][(]bucket_id = ''([^'']+)''::text[)] AND '), 'cabinet-logos') = 'cabinet-logos';
  if v_lecteurs is distinct from 'cabinet_logos_lecture_publique' then
    raise exception 'Garde de fin du retour : les policies permissives de lecture qui atteignent le seau des logos sont « % », non la seule lecture d''hier.', v_lecteurs;
  end if;
  perform set_config('search_path', v_chemin, true);
end
$fin$;
