-- DEPOT-CLIENT-Q1 (A) : LE CLIENT RETIRE LE FICHIER QU'IL VIENT DE DÉPOSER QUAND LA BASE REFUSE SA LIGNE (relecture adverse de
-- l'espace du praticien, 30/11/2026 ; l'option (A) tranchée par le cabinet le 01/12/2026 ; PRÉPARÉE le 01/12/2026, PAS
-- APPLIQUÉE). Elle ÉLARGIT un droit du client sur le seau `pieces` : la fiche « DEPOT-CLIENT-migration » la présente au cabinet,
-- et rien ne s'applique sans son accord. Le récit : HISTORIQUE.md, « 01/12/2026 — DEPOT-CLIENT-Q1 : LE CLIENT RETIRE SON
-- ORPHELIN (PRÉPARÉE, PAS APPLIQUÉE) ». L'essai : supabase/essais/depotOrphelinDuClient.sql (sur une réplique seulement : il
-- retire des lignes de `storage.objects`) et le bloc OD de supabase/essais/rls.sql (en production aussi, sans rien retirer). Le
-- retour : supabase/preparees/retour/20261201143100_retour_orphelin_du_depot_du_client.sql. Le test qui confronte ce texte au
-- dépôt du client et à l'export : src/lib/orphelinDuDepotDuClient.test.ts.
--
-- LE DÉFAUT, CONSTATÉ SUR UNE COPIE DE LA RÉPLIQUE 272 (30/11/2026). `src/lib/depot.ts`, le dépôt des écrans du client (« Mes
-- pièces », la photo de l'accueil, « Ma banque »), dépose le fichier dans le seau `pieces`, puis insère la ligne qui le désigne
-- (`pieces`, ou `documents_divers` pour un relevé) ; quand la base refuse cette ligne, il retire le fichier. Mais aucune policy de
-- suppression du seau ne s'ouvre au client : `pieces_storage_delete` exige `admin_du_dossier`. Sous la session du client, le
-- stockage ne retire rien et ne rend aucune erreur — sa suppression nomme ses lignes et les rend, et une ligne que la policy
-- écarte n'est simplement pas supprimée. Le fichier reste, qu'aucune ligne ne désigne, invisible de tous, jusqu'à la
-- suppression du dossier.
--
-- LES SOURCES.
--   - Supabase, « Ownership » (supabase.com/docs/guides/storage/security/ownership, lue le 01/12/2026) : le propriétaire d'un
--     objet est rangé dans `owner_id`, tiré de la revendication `sub` du jeton de l'appelant ; la colonne `owner` est dite
--     dépréciée (« Use owner_id instead ») ; un objet déposé sous la clé de service n'a pas de propriétaire. Son exemple de
--     policy de suppression : `owner_id = (select auth.uid()::text)`.
--   - Le serveur du stockage (github.com/supabase/storage, `src/storage/database/pg.ts`, lu le 01/12/2026) : à la création d'un
--     objet, `owner_id` reçoit le `sub` de l'appelant, toujours, et `owner` seulement quand ce `sub` a la forme d'un UUID ; dans
--     un seau sans versions, la suppression est un `DELETE FROM storage.objects … RETURNING`, sous la session de l'appelant.
--   - Supabase, « Storage Access Control » : un retrait demande la suppression ET la lecture (`pieces_storage_select` ouvre déjà
--     la lecture au membre du dossier) ; PostgreSQL 17, « CREATE POLICY » : les policies permissives d'une même commande se
--     joignent par OU, les restrictives par ET.
--   - Ce qu'aucune policy ne doit laisser retirer : le fichier qu'une ligne désigne est une pièce justificative, sa version
--     lisible ou un document du dossier (LPF, art. L102 B, relevé par INAL1 : la conservation des documents sur lesquels les
--     contrôles s'exercent, sous la forme où ils ont été reçus).
--
-- CE QUI CHANGE.
--   1. `fichier_designe(p_chemin)`, une lecture `security definer` : vrai quand une ligne désigne le chemin — le fichier
--      (`storage_path`) ou la version lisible (`lisible_path`) d'une pièce, le fichier (`storage_path`) d'un document divers —,
--      cherchée dans TOUTES les lignes, pas seulement celles du dossier que le chemin nomme (les index d'INAL1 la servent).
--      Elle ne répond qu'à qui lit les fichiers du dossier du chemin — son cabinet (`admin_du_dossier`) ou un membre
--      (`memberships`), le prédicat de `pieces_storage_select` — : à tout autre, et pour un chemin qui ne commence pas par un
--      identifiant de dossier, elle rend NUL sans rien lever ; appelée en RPC, elle n'apprend rien que l'appelant ne lise déjà.
--      Un fichier « figé » (`fichier_fige`, INAL1 et 254) est toujours désigné : chacune de ses conditions part d'une ligne de
--      `pieces` ou de `documents_divers` qui porte le chemin. « Désigné par aucune ligne » emporte donc « non figé » — et
--      `fichier_fige`, qui rend NUL à qui n'administre pas le dossier, ne pouvait pas servir au client.
--   2. `pieces_storage_orphelin_du_deposant`, une policy PERMISSIVE de suppression, `to authenticated`, sur le seau `pieces`
--      seul. La FORME du chemin se juge d'abord, dans un `case` : celle que le dépôt du client écrit et elle seule,
--      `<dossier>/<horodatage>-<nom du fichier passé par slugify>` (le dossier en UUID minuscule, l'horodatage en chiffres, le
--      nom en lettres ASCII, chiffres, points et soulignés) — un chemin d'une autre forme, un sous-dossier, un premier segment
--      qui n'est pas un UUID rendent faux sans rien lever (un cast qui lèverait casserait la suppression du seau pour tous).
--      Puis, sur cette forme seulement : le compte en est le propriétaire (`owner_id`), il est membre du dossier du chemin (le
--      prédicat de `pieces_storage_insert`, sur l'UUID que la forme garantit), l'objet a été créé depuis moins d'un quart
--      d'heure, et aucune ligne ne le désigne.
--
-- LES CHOIX, ET CEUX QU'ELLE ÉCARTE.
--   - `owner_id`, et non `owner` : la colonne que la documentation désigne et que le serveur remplit toujours ; `owner`,
--     dépréciée, pourrait cesser d'être remplie, et la policy se fermerait en silence. Un objet déposé sous la clé de service
--     (la réception par e-mail, la synchronisation Super PDP, la plateforme agréée) n'a pas de propriétaire : jamais celui d'un
--     client. Un fichier déposé par le cabinet (le procès-verbal d'une affectation, la facture d'honoraires déposée chez le
--     client, la fiche d'une pièce, un avis de cotisation) a pour propriétaire un membre du cabinet : jamais celui d'un client.
--   - LE QUART D'HEURE. Le dépôt du client retire son fichier sitôt la ligne refusée : entre le dépôt et le retrait, l'appel de
--     l'insertion et, pour une pièce en devise, la conversion au taux de la BCE (`taux-change-bce`, dont le mur est à 150 s) —
--     au plus quelques minutes. La borne ne gêne donc pas le dépôt, et elle ferme ce que le reste du prédicat laisserait :
--     l'ancien fichier d'une pièce dont le cabinet a remplacé le fichier (PIECE-Q2 (A) : il reste au stockage, sans ligne,
--     jusqu'au départ du dossier), un fichier dont la ligne a été retirée par le cabinet sans que son fichier parte, les fichiers
--     d'une restauration dont les lignes ne sont pas encore réinsérées — tous déposés il y a plus d'un quart d'heure, hors de
--     portée du client. Une heure aurait laissé quatre fois plus large la fenêtre de l'ancien fichier d'une pièce remplacée,
--     pour un retrait qui n'en a pas besoin ; un retrait tardif (une requête bloquée plus d'un quart d'heure) est refusé, et
--     l'écran le dit (`lib/depot.ts`).
--   - LA FORME EXACTE, comme le seau des ventes juge celle d'un logo : seule la forme du dépôt du client s'ouvre ; un chemin
--     d'une autre forme — dont celui du procès-verbal d'une affectation (`<dossier>/affectations/<décision>.pdf`, AFF2,
--     préparée, que `fichier_designe` ne lit pas) et celui d'un avis de cotisation (`<dossier>/documents/…`) — reste fermé.
--   - ÉCARTÉS : un nettoyage confié au cabinet (il ne voit pas l'orphelin : aucune ligne ne le montre) ; une fonction `security
--     definer` qui retirerait l'objet (une fonction SQL retire la ligne de `storage.objects`, jamais le fichier : seule l'API le
--     fait) ; laisser l'orphelin et le dire seulement (l'écran le dit désormais, mais le fichier, qui peut porter des données
--     personnelles, resterait sans raison) ; une policy sans la borne de temps, ou sans la forme (plus large que le besoin) ;
--     `client_du_dossier(…, 'membre')` (la même règle, mais B1, préparée, en récrit le corps : la sous-requête sur `memberships`,
--     celle des deux policies d'aujourd'hui, ne dépend d'aucun corps).
--
-- CE QU'ELLE NE CHANGE PAS : aucune donnée, aucune autre policy, aucune fonction d'hier, aucun déclencheur. `pieces_storage_delete`
-- (le cabinet, hors des fichiers figés) est intacte : pour tout compte qu'elle admet déjà, la nouvelle policy n'ouvre rien de plus
-- (un fichier que rien ne désigne n'est pas figé). Le refus des suppressions SQL directes (`storage.protect_delete`, hors du
-- réglage que l'API pose) s'applique avant toute policy, au client comme à tous. Le dépôt et la lecture ne changent pas. Les Edge
-- Functions sous la clé secrète ne passent pas par la RLS.
--
-- L'ORDRE. La restrictive `deux_facteurs` de `deux_facteurs_exiges` (préparée) vaut sur `storage.objects` pour toutes les
-- commandes : appliquée avant ou après celle-ci, elle la restreint aussi (la garde de fin le vérifie si elle est là). Aucune
-- autre préparée ne touche `pieces_storage_delete` ni ne pose de policy de suppression sur ce seau ; B2 (`documents_et_demandes`)
-- pose celles du sien, sans effet ici. Le bloc PF de `rls.sql` (INAL1) admet désormais cette policy, à son prédicat mot pour mot.
-- Son retour ne lit que ce qu'il défait. Celui d'INAL1, qui retire les trois index des chemins que `fichier_designe` emploie, la
-- laisserait juste mais plus lente : le sien se joue d'abord.
--
-- LA VOIE : À COLLER. Le texte porte le mot « delete » (la commande de la policy, `for delete`, que rien ne remplace), que l'outil
-- d'application retient ; le cabinet le colle dans l'éditeur SQL de Supabase, dans une transaction, avec sa ligne d'historique, sous
-- la version de son nom de fichier, sur son accord. Aucune instruction n'y retire un objet ou une ligne. Ni barre oblique inverse,
-- ni retour chariot. Le fichier entre dans `supabase/schema/` le jour de son collage, texte inchangé.

-- ══ 0. La garde de tête : l'état de production, entier, ou rien ══════════
do $garde$
declare
  v record;
  v_chemin constant text := current_setting('search_path');
  v_suppression constant text := '((bucket_id = ''pieces''::text) AND public.admin_du_dossier(((storage.foldername(name))[1])::uuid) AND (NOT public.fichier_fige(name)))';
  v_surface text;
  v_versions text;
begin
  if to_regprocedure('public.fichier_designe(text)') is not null
     or exists (select 1 from pg_policy p where p.polrelid = to_regclass('storage.objects')
                 and p.polname = 'pieces_storage_orphelin_du_deposant') then
    raise exception 'La migration orphelin_du_depot_du_client est déjà en base : elle ne se rejoue pas.';
  end if;
  -- Le stockage que la policy suppose : la table sous RLS, le seau, les quatre colonnes que la policy lit, à leur type.
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null
     or not exists (select 1 from storage.buckets where id = 'pieces')
     or not (select c.relrowsecurity from pg_class c where c.oid = 'storage.objects'::regclass) then
    raise exception 'Le stockage n''est pas celui que la migration suppose (storage.objects sous RLS, storage.buckets, le seau pieces) : relire la base.';
  end if;
  for v in select * from (values ('bucket_id', 'text'), ('name', 'text'), ('owner_id', 'text'),
                                 ('created_at', 'timestamp with time zone')) x(colonne, genre) loop
    if not exists (select 1 from pg_attribute a where a.attrelid = 'storage.objects'::regclass and a.attname = v.colonne
                     and not a.attisdropped and format_type(a.atttypid, a.atttypmod) = v.genre) then
      raise exception 'La colonne storage.objects.% (%) manque : relire la base.', v.colonne, v.genre;
    end if;
  end loop;
  -- Un seau à versions ne supprime pas : il pose une marque. La policy ne vaut que pour un seau sans versions, comme aujourd'hui.
  if exists (select 1 from pg_attribute a where a.attrelid = 'storage.buckets'::regclass and a.attname = 'versioning_status'
               and not a.attisdropped) then
    execute 'select string_agg(coalesce(versioning_status::text, ''nul''), '','') from storage.buckets where id = ''pieces'''
      into v_versions;
    if v_versions not in ('nul', 'DISABLED') then
      raise exception 'Le seau pieces garde des versions (%) : une suppression n''y retire plus l''objet, relire la migration.', v_versions;
    end if;
  end if;
  -- Les colonnes que la fonction et la policy lisent, et les index d'INAL1 qui servent la fonction.
  for v in select * from (values
      ('public.pieces', 'storage_path'), ('public.pieces', 'lisible_path'), ('public.documents_divers', 'storage_path'),
      ('public.memberships', 'dossier_id'), ('public.memberships', 'user_id')) x(rel, col) loop
    if to_regclass(v.rel) is null or not exists (select 1 from pg_attribute a where a.attrelid = to_regclass(v.rel)
                                                   and a.attname = v.col and not a.attisdropped) then
      raise exception 'La colonne %.% manque : relire la base.', v.rel, v.col;
    end if;
  end loop;
  if to_regclass('public.pieces_storage_path_idx') is null or to_regclass('public.pieces_lisible_path_idx') is null
     or to_regclass('public.documents_divers_storage_path_idx') is null then
    raise exception 'Les index des chemins (INAL1) manquent : relire la base.';
  end if;
  -- Les fonctions qu'elle appelle, à l'empreinte de leur corps (les retours chariot d'un collage écartés).
  for v in select * from (values
      ('public.admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('public.is_super_admin()', 'a9159138778422a43ba8d8c21240c9bb')) x(fonction, empreinte) loop
    if to_regprocedure(v.fonction) is null
       or md5(replace((select p.prosrc from pg_proc p where p.oid = to_regprocedure(v.fonction)), chr(13), ''))
          is distinct from v.empreinte then
      raise exception 'La fonction % n''est pas celle que cette migration suppose : relire la base.', v.fonction;
    end if;
  end loop;
  if to_regprocedure('auth.uid()') is null then
    raise exception 'La fonction auth.uid() manque : relire la base.';
  end if;
  -- La surface de suppression du seau pieces, lue sous un chemin vide (qui nomme le schéma de chaque fonction) : les policies
  -- permissives de suppression ou « pour tout » qui nomment le seau, ou qui ne bornent aucun seau, sont exactement
  -- `pieces_storage_delete` à son prédicat de production (INAL1). Une autre, jointe par OU, changerait ce que cette migration
  -- ouvre : rien ne s'applique sans la relire. Une restrictive ne fait que restreindre (`deux_facteurs`) : hors de la comparaison.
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
    raise exception 'La surface de suppression du seau pieces n''est pas celle d''aujourd''hui (« % ») : relire la migration contre la base avant de l''appliquer.', coalesce(v_surface, 'aucune');
  end if;
end
$garde$;

-- ══ 1. Le fichier que désigne une ligne ══════════
create function public.fichier_designe(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- La forme du chemin d'abord, puis le dossier qu'il nomme, dans cet ordre (`case` n'évalue une branche qu'à son tour) : un
  -- chemin mal formé ne fait rien lever. Nul pour qui ne lit pas les fichiers du dossier du chemin.
  select case
    when p_chemin is null then null
    when p_chemin !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' then null
    when not (public.admin_du_dossier(split_part(p_chemin, '/', 1)::uuid)
              or exists (select 1 from public.memberships m
                          where m.dossier_id = split_part(p_chemin, '/', 1)::uuid and m.user_id = auth.uid())) then null
    else exists (select 1 from public.pieces p where p.storage_path = p_chemin)
      or exists (select 1 from public.pieces p where p.lisible_path = p_chemin)
      or exists (select 1 from public.documents_divers d where d.storage_path = p_chemin)
  end
$$;

revoke execute on function public.fichier_designe(text) from public, anon;
grant execute on function public.fichier_designe(text) to authenticated;

comment on function public.fichier_designe(text) is
  'Vrai quand une ligne désigne le chemin dans le seau des pièces — le fichier ou la version lisible d''une pièce, le fichier d''un document divers —, cherchée dans toutes les lignes ; nul pour qui ne lit pas les fichiers du dossier du chemin (son cabinet, un membre), et pour un chemin qui ne commence pas par un dossier. Un fichier figé (fichier_fige) est toujours désigné. La policy pieces_storage_orphelin_du_deposant ne laisse le client retirer que ce qu''aucune ligne ne désigne (DEPOT-CLIENT-Q1).';

-- ══ 2. Le retrait de son orphelin par le déposant ══════════
create policy pieces_storage_orphelin_du_deposant on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'pieces'
    and case
      when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{1,20}-[A-Za-z0-9._]*$'
        then owner_id = (select auth.uid()::text)
             and created_at > now() - interval '15 minutes'
             and exists (select 1 from public.memberships m
                          where m.dossier_id = split_part(name, '/', 1)::uuid and m.user_id = (select auth.uid()))
             and not public.fichier_designe(name)
      else false
    end
  );

-- ══ 3. La garde de fin : ce que la base porte désormais ══════════
do $fin$
declare
  v_chemin constant text := current_setting('search_path');
  v_suppression constant text := '((bucket_id = ''pieces''::text) AND public.admin_du_dossier(((storage.foldername(name))[1])::uuid) AND (NOT public.fichier_fige(name)))';
  v_orphelin constant text := '((bucket_id = ''pieces''::text) AND CASE WHEN (name ~ ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{1,20}-[A-Za-z0-9._]*$''::text) THEN ((owner_id = ( SELECT (auth.uid())::text AS uid)) AND (created_at > (now() - ''00:15:00''::interval)) AND (EXISTS ( SELECT 1 FROM public.memberships m WHERE ((m.dossier_id = (split_part(objects.name, ''/''::text, 1))::uuid) AND (m.user_id = ( SELECT auth.uid() AS uid))))) AND (NOT public.fichier_designe(name))) ELSE false END)';
  v_surface text;
begin
  perform set_config('search_path', '', true);
  select string_agg(p.polname || ':' || p.polcmd::text || ':' || p.polroles::regrole[]::text || ':'
                    || coalesce(regexp_replace(pg_get_expr(p.polqual, p.polrelid), '[[:space:]]+', ' ', 'g'), '-') || ':'
                    || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'), ' ; ' order by p.polname collate "C")
    into v_surface
    from pg_policy p
   where p.polrelid = 'storage.objects'::regclass and p.polpermissive and p.polcmd in ('d', '*')
     and (coalesce(pg_get_expr(p.polqual, p.polrelid), '') like '%''pieces''%'
          or coalesce(pg_get_expr(p.polqual, p.polrelid), '') not like '%bucket_id%');
  perform set_config('search_path', v_chemin, true);
  if v_surface is distinct from 'pieces_storage_delete:d:{authenticated}:' || v_suppression || ':-'
                                || ' ; pieces_storage_orphelin_du_deposant:d:{authenticated}:' || v_orphelin || ':-' then
    raise exception 'Garde de fin : la surface de suppression du seau pieces n''est pas celle que la migration pose.';
  end if;
  if not exists (select 1 from pg_depend d join pg_policy p on p.oid = d.objid
                  where d.classid = 'pg_policy'::regclass and p.polrelid = 'storage.objects'::regclass
                    and p.polname = 'pieces_storage_orphelin_du_deposant'
                    and d.refclassid = 'pg_proc'::regclass and d.refobjid = 'public.fichier_designe(text)'::regprocedure) then
    raise exception 'Garde de fin : la policy du déposant n''appelle pas fichier_designe.';
  end if;
  if not (select p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=public']
            from pg_proc p where p.oid = 'public.fichier_designe(text)'::regprocedure)
     or has_function_privilege('anon', 'public.fichier_designe(text)', 'execute')
     or not has_function_privilege('authenticated', 'public.fichier_designe(text)', 'execute')
     or exists (select 1 from pg_proc p cross join lateral aclexplode(p.proacl) a
                 where p.oid = 'public.fichier_designe(text)'::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE') then
    raise exception 'Garde de fin : la fonction fichier_designe n''a pas la forme ou les droits attendus.';
  end if;
  -- La double authentification, si elle est déjà en base : sa restrictive sur le stockage vaut pour toutes les commandes, la
  -- suppression comprise.
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null
     and not exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'deux_facteurs'
                       and not p.polpermissive and p.polcmd = '*') then
    raise exception 'Garde de fin : la double authentification est en base, mais sa restrictive ne couvre pas la suppression du stockage.';
  end if;
end
$fin$;
