-- NEUF-Q1 (A) — LE SEAU PUBLIC DES LOGOS NE SE LISTE PLUS QUE PAR SON CABINET (la relecture adverse du premier jour d'un cabinet
-- neuf, 02/12/2026 ; PRÉPARÉE le 02/12/2026, PAS APPLIQUÉE). À COLLER dans l'éditeur SQL de Supabase, dans une transaction,
-- avec sa ligne d'historique : elle retire une policy (« drop policy »), que l'outil retiendrait. Le récit : HISTORIQUE.md,
-- « 02/12/2026 — NEUF-Q1 (A) : LE SEAU DES LOGOS NE SE LISTE PLUS (PRÉPARÉE, PAS APPLIQUÉE) » ; le retour :
-- supabase/preparees/retour/20261202170100_retour_logos_des_cabinets_sans_listage.sql ; les essais : les étapes 2b à 2f de
-- supabase/essais/cabinetNeuf.sql, S1bis, SM et le bloc LG de supabase/essais/rls.sql ; le garde de source :
-- src/lib/logosDesCabinetsSansListage.test.ts.
--
-- SOURCES. PostgreSQL 17, « CREATE POLICY » : sans policy permissive pour une commande, la RLS la refuse ; une policy sans
-- clause TO vise PUBLIC, donc `anon` ; un DELETE ou un INSERT qui lit ses lignes (WHERE, RETURNING) leur applique aussi
-- l'USING des policies de SELECT (le tableau « Policies Applied by Command Type ») ; « DROP POLICY ». Supabase, « Storage
-- Buckets » (supabase.com/docs/guides/storage/buckets/fundamentals) : « When a bucket is set to Public, it bypasses access
-- controls for both retrieving and serving files within the bucket » ; « Storage Access Control »
-- (supabase.com/docs/guides/storage/security/access-control) : « Policies on storage.objects control every file operation:
-- upload, download, list, move, copy, update, delete », « This works the same way in private and public buckets », et la
-- policy n'est sautée que pour « a download through the public URL of a public bucket ».
--
-- LE CONSTAT. `cabinet_logos_lecture_publique` (charte_graphique_cabinet, 08/09/2026) : lecture, sans clause TO, au seul
-- prédicat du seau. Tout rôle, sans session, LISTE le seau ; le nom de chaque objet commence par l'identifiant de son cabinet :
-- la liste rend les identifiants de tous les cabinets et le nombre de logos de chacun (essai cabinetNeuf, étape 2c, EN ATTENTE
-- DE NEUF-Q1 depuis le 02/12/2026). Le cabinet a tranché (A) : la liste se ferme, l'image reste publique.
--
-- CE QUE L'APPLICATION LIT. Le logo s'affiche par son adresse publique (`getPublicUrl` : src/lib/branding.ts, la barre latérale,
-- l'icône et le manifeste ; src/pages/CabinetBrandingPage.tsx, l'aperçu), que la RLS ne voit pas. La page de la charte dépose
-- (INSERT) et retire (`retirerFichiers`, un DELETE qui rend les lignes retirées : il les LIT) sous la session du chef ;
-- `delete-cabinet` liste et retire sous la clé secrète, hors de la RLS. Aucun écran ne liste ni ne télécharge un logo par l'API,
-- et l'écran de connexion n'en montre aucun ; le client voit celui de son cabinet par l'adresse publique : il n'a aucune
-- lecture à garder.
--
-- CE QU'ELLE POSE. `cabinet_logos_lecture_du_cabinet` : lecture, `to authenticated`, sur le seul seau des logos, quand le
-- premier segment du chemin est un identifiant en minuscules — la forme d'abord, dans un `case` dont l'ordre est garanti, comme
-- le seau des ventes : un chemin d'une autre forme ne se lit par personne et ne fait lever le cast pour personne —, au prédicat
-- `admin_du_cabinet` de ce cabinet : son chef, son équipe, le super-administrateur. Elle est PERMISSIVE : C7
-- (`deux_facteurs_exiges`) refuse toute policy restrictive d'avant la sienne. Puis `cabinet_logos_lecture_publique` part.
-- Sa garde de tête refuse aussi un logo déjà déposé sous un chemin d'une autre forme, que la lecture du cabinet ne lirait
-- plus et que le chef ne pourrait plus retirer.
--
-- CE QU'ELLE NE CHANGE PAS. L'adresse publique d'un logo, qui le sert toujours à tout appelant ; le dépôt et le retrait par le
-- chef (`cabinet_logos_ecriture_chef`, `cabinet_logos_suppression_chef`, inchangées ; le retrait garde sa lecture, le chef étant
-- de son cabinet) ; le seau, public, et ses bornes ; aucun fichier, aucune donnée, aucune table de public : ni le socle ni
-- l'inventaire des tables ne lisent le stockage (l'inventaire compte les policies : une part, une vient). Le retour rend la
-- lecture publique d'hier ; le retour de SECU3-Q1 (`stockage_sans_mise_a_jour`), qui l'attend à sa garde de fin, refuse tant
-- que celle-ci est en place : le retour de celle-ci d'abord.

-- ══ 0. La garde de tête : l'état d'hier, mot pour mot, lu sous un chemin vide (qui nomme le schéma de chaque fonction) ══════════
do $garde$
declare
  v_chemin constant text := current_setting('search_path');
  v_hors_forme bigint;
begin
  perform set_config('search_path', '', true);
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null
     or to_regprocedure('storage.foldername(text)') is null or to_regprocedure('public.admin_du_cabinet(uuid)') is null then
    raise exception 'NEUF-Q1 : storage.objects, storage.buckets, storage.foldername ou public.admin_du_cabinet manque : relire la base.';
  end if;
  if not exists (select 1 from storage.buckets b where b.id = 'cabinet-logos' and b.public) then
    raise exception 'NEUF-Q1 : le seau cabinet-logos est absent ou n''est plus public ; la migration suppose que son adresse publique sert l''image : rien n''est changé.';
  end if;
  if not exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'cabinet_logos_lecture_publique'
                   and p.polcmd = 'r' and p.polpermissive and p.polroles = array[0]::oid[]
                   and pg_get_expr(p.polqual, p.polrelid) = '(bucket_id = ''cabinet-logos''::text)' and p.polwithcheck is null) then
    raise exception 'NEUF-Q1 : la policy cabinet_logos_lecture_publique n''est pas celle d''hier (lecture, sans clause TO, au seul prédicat du seau) : rien n''est changé sans la relire.';
  end if;
  if exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'cabinet_logos_lecture_du_cabinet') then
    raise exception 'NEUF-Q1 : la policy cabinet_logos_lecture_du_cabinet existe déjà : la migration n''a rien à faire ici.';
  end if;
  -- Chaque logo déjà déposé a la forme que la page de la charte écrit (`<cabinet>/logo-<horodatage>.<ext>`, l'identifiant
  -- du cabinet lu en base, donc en minuscules : src/pages/CabinetBrandingPage.tsx). La lecture du cabinet ne lit que
  -- celle-là, et le retrait par le chef, qui lit ce qu'il retire, n'atteindrait plus un logo d'une autre forme : la
  -- migration ne laisse pas un tel logo derrière elle sans qu'on l'ait vu.
  select count(*) into v_hors_forme from storage.objects o
   where o.bucket_id = 'cabinet-logos' and o.name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/';
  if v_hors_forme > 0 then
    raise exception 'NEUF-Q1 : % logo(s) du seau cabinet-logos ont un chemin d''une autre forme que celle de la page de la charte (le cabinet en minuscules, puis le fichier) : la lecture du cabinet ne les lirait plus, ni leur retrait par le chef ; rien n''est changé.', v_hors_forme;
  end if;
  perform set_config('search_path', v_chemin, true);
end
$garde$;

-- ══ 1. La lecture du seau, au cabinet du logo ══════════
create policy cabinet_logos_lecture_du_cabinet on storage.objects
  for select to authenticated
  using (bucket_id = 'cabinet-logos'
         and case when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
                  then public.admin_du_cabinet(((storage.foldername(name))[1])::uuid)
                  else false end);

-- ══ 2. La lecture publique d'hier part ══════════
drop policy cabinet_logos_lecture_publique on storage.objects;

-- ══ 3. La garde de fin : la lecture posée, mot pour mot ; plus aucune policy permissive de lecture n'atteint le seau des
-- logos qu'elle — une policy dont le prédicat ne commence pas par le seau d'un AUTRE seau compte comme l'atteignant ══════════
do $fin$
declare
  v_chemin constant text := current_setting('search_path');
  v_lecture constant text := '((bucket_id = ''cabinet-logos''::text) AND CASE WHEN (name ~ ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/''::text) THEN public.admin_du_cabinet(((storage.foldername(name))[1])::uuid) ELSE false END)';
  v_lecteurs text;
begin
  perform set_config('search_path', '', true);
  if not exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'cabinet_logos_lecture_du_cabinet'
                   and p.polcmd = 'r' and p.polpermissive and p.polroles = array['authenticated'::regrole]::oid[]
                   and regexp_replace(pg_get_expr(p.polqual, p.polrelid), '[[:space:]]+', ' ', 'g') = v_lecture
                   and p.polwithcheck is null) then
    raise exception 'Garde de fin : la policy cabinet_logos_lecture_du_cabinet n''est pas celle que la migration pose.';
  end if;
  select string_agg(p.polname, ',' order by p.polname collate "C") into v_lecteurs
    from pg_policy p
   where p.polrelid = 'storage.objects'::regclass and p.polpermissive and p.polcmd in ('r', '*')
     and coalesce(substring(regexp_replace(coalesce(pg_get_expr(p.polqual, p.polrelid), ''), '[[:space:]]+', ' ', 'g')
                            from '^[(][(]bucket_id = ''([^'']+)''::text[)] AND '), 'cabinet-logos') = 'cabinet-logos';
  if v_lecteurs is distinct from 'cabinet_logos_lecture_du_cabinet' then
    raise exception 'Garde de fin : les policies permissives de lecture qui atteignent le seau des logos sont « % », non la seule lecture du cabinet.', v_lecteurs;
  end if;
  perform set_config('search_path', v_chemin, true);
end
$fin$;
