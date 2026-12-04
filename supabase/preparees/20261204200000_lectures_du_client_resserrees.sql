-- LE RESSERREMENT DES LECTURES DU CLIENT (B6c, le dernier des trois lots de B6 : ajouter, basculer, resserrer) — PRÉPARÉE,
-- PAS APPLIQUÉE. La conception : docs/conceptions/61-b6-resserrement-des-lectures-du-client.md (§ 3.3 ; B6-Q1 à B6-Q8,
-- toutes (A), au § 6 ; ce que cette préparation a précisé, au § 7) ; le récit : HISTORIQUE.md, « 04/12/2026 — B6C : LE
-- RESSERREMENT DES LECTURES DU CLIENT, PRÉPARÉ » ; l'essai : supabase/essais/lecturesDuClientResserrees.sql, et le bloc LD
-- de supabase/essais/rls.sql.
--
-- POURQUOI. Aujourd'hui, tout accès client d'un dossier — même réduit à « Notes de frais », la case d'un salarié (B7) — lit
-- en base les pièces de chacun, leur texte lu, leurs fichiers, le fil des précisions, les documents administratifs, les
-- cotisations, les repères annuels, les informations du dossier et les demandes du cabinet (conception 61, § 1). B6a a posé
-- la case « Dossier » (vraie sur chaque accès d'aujourd'hui, B6-Q8), son prédicat `lit_le_dossier` et l'auteur d'un
-- document ; B6b a basculé les écrans. Celle-ci RESSERRE : sans « Dossier », un accès ne lit plus que ses propres dépôts, et
-- ce que ses autres cases lui ouvrent par leurs policies à elles (B6-Q2 (A)).
--
-- « Le dossier entier » est la règle de `lit_le_dossier` (le cabinet, super-administrateur compris, ou un accès « Dossier ») :
-- chaque policy la DÉPLIE — `admin_du_dossier(…) or client_du_dossier(…, 'dossier')` — au lieu d'appeler le prédicat, qui
-- ajoutait un appel `security definer` à chaque ligne lue (voir RISQUES) ; la garde de tête vérifie le corps de
-- `lit_le_dossier`, dont la règle est ainsi recopiée, et son commentaire le dit (point 8).
--
-- CE QU'ELLE CHANGE. Vingt et une policies, récrites EN PLACE (`alter policy`, sous leur nom d'hier), toutes `to
-- authenticated` (seize visaient `public`, sans effet pour l'anonyme : la règle des portes d'aujourd'hui). La branche « tout
-- accès » — `exists (… memberships m … m.user_id = auth.uid())`, ou `client_du_dossier(…, 'membre')` — y devient :
--   1. `pieces` — lecture : le dossier entier (le cabinet, un accès « Dossier »), sinon la pièce dont
--      l'accès est l'auteur (`uploaded_by`, l'accès au dossier toujours exigé). Dépôt du client : l'auteur EXIGÉ — une pièce
--      sans auteur, ou au nom d'un autre, se refuse (42501) — et le fichier qu'elle désigne, un fichier NEUF de l'appelant :
--      déposé par lui dans le seau, qu'aucune ligne ne désigne encore (`fichier_neuf_de_l_appelant`, neuve : son
--      propriétaire, que l'API du stockage pose ; relecture adverse du 04/12/2026, conception 61, § 7.5 : sans elle, une
--      ligne forgée qui désignait le fichier d'autrui le rendait par `fichier_de_ses_depots`) ; le reste du dépôt d'hier
--      inchangé.
--   2. `piece_textes_ocr`, `piece_commentaires` — lecture : le dossier entier, sinon le texte lu ou le fil d'une pièce ou
--      d'un document que l'accès a déposés ; écriture : la pièce ou le document cité, du dossier, sous la même règle ; la
--      règle de l'origine d'une précision (« cabinet » pour le seul cabinet) inchangée.
--   3. `documents_divers` — lecture : un accès « Dossier », ou le document que l'accès a déposé (`deposant`) ; dépôt du
--      client : `deposant` = l'appelant exigé (le défaut de la colonne, `auth.uid()`, que B6a a posé), et son fichier un
--      fichier neuf de l'appelant (`fichier_neuf_de_l_appelant`, comme au point 1).
--   4. `cotisations_declarees`, `references_annuelles`, `references_postes_annuels`, `informations_dossier` (lire, déposer,
--      modifier), `demandes_cabinet`, `demandes_reponses`, `relances_demandes` : un accès « Dossier » ; le cabinet garde ses
--      policies à lui, inchangées.
--   5. `tiers_categories`, `sous_dossiers`, `categories` (la branche des catégories du dossier ; les communes restent à tout
--      connecté) : le dossier entier.
--   6. Le seau `pieces` — lecture : le dossier entier, sinon le fichier d'une ligne de l'appelant, par
--      `fichier_de_ses_depots(name)` : neuve, `security definer`, sur le patron de `fichier_designe` — la forme du chemin,
--      un accès au dossier du chemin, puis une pièce de l'appelant qui le désigne (`storage_path` ou `lisible_path`) ou un
--      document qu'il a déposé (B6-Q6 (A) : par la LIGNE, jamais par `owner_id` ; un fichier remplacé par le cabinet suit sa
--      pièce). Les index de ces trois colonnes sont en base, la garde les vérifie. Et, le quart d'heure de son dépôt, son
--      propre fichier qu'aucune ligne ne désigne encore (`owner_id`, `created_at`, `fichier_designe` : la fenêtre même de
--      `pieces_storage_orphelin_du_deposant`) : la suppression de l'API du stockage relit l'objet sous cette policy, et un
--      accès sans « Dossier » ne retirerait plus son orphelin (DEPOT-CLIENT-Q1) ; une insertion qui relit sa ligne
--      (`returning`) serait refusée — éprouvé sur la copie. Un fichier désigné reste lu par sa ligne seule (B6-Q6 (A)) ; et
--      une ligne du client ne désigne, à son dépôt, qu'un fichier neuf qu'il a déposé (points 1 et 3) : sa ligne ne lui rend
--      que son fichier, ou celui que le cabinet a mis à sa place.
--   7. Quatre fonctions `security definer` passent de « tout accès » à « Dossier », leur corps d'hier au mot près :
--      `couverture_du_releve`, `pieces_jointes_ecartees_du_client`, `honoraires_deposes_au_dossier` (conception 61, § 3.3), et
--      `repondre_a_la_demande` (B6C-Q1 : « Mes demandes » se ferme sans « Dossier », B6-Q4 (A), et les demandes ne se lisent
--      plus sans elle : la réponse suit la lecture).
--   8. Les commentaires de `lit_le_dossier` (sa règle dépliée dans les policies : la changer, c'est les changer) et de
--      `fichier_designe` (ce qu'un accès sans « Dossier » en apprend).
--
-- CE QU'ELLE NE CHANGE PAS : la lecture et les écritures du cabinet (ses policies à lui ; celles-ci gardent
-- `admin_du_dossier` en tête) ; le corps de `lit_le_dossier` (les écrans le lisent ; son commentaire seul change, point 8) ;
-- `dossiers`, `cabinets`, `exercices_clotures`, `phase_des_exercices`, `modules_ouverts_du_dossier` (la coque, B6-Q7 (A)) ;
-- `droits_sur_le_dossier` ; les policies de chaque case (« Ventes », « Banque », « Caisse », « Comptes », « Achats »,
-- « Documents », « Notes de frais ») ; le dépôt dans le seau et le retrait de son orphelin (`pieces_storage_insert`,
-- `pieces_storage_orphelin_du_deposant` et `fichier_designe`, à tout accès : un salarié retire son orphelin, que la lecture
-- du seau lui rend le quart d'heure de son dépôt, point 6) ; `doublon_au_depot` (à tout accès : le dépôt) ;
-- `pieces_citees_de_la_simulation` (sous « Banque », qui suppose « Dossier ») et `reprise_de_la_facture` (sous « Ventes » :
-- les montants d'une reprise, jamais une pièce lue) ; les Edge Functions (`receive-email`, `plateforme-agreee` écrivent sous
-- la clé du service) ; aucune table, colonne, ligne, index ni déclencheur.
--
-- CE QU'ELLE SUPPOSE, que sa garde de tête vérifie : B6a en base (la case, `lit_le_dossier`, `client_du_dossier` qui connaît
-- « dossier », `documents_divers.deposant` au défaut `auth.uid()`), au corps de production de chaque fonction qu'elle remplace
-- ou dont elle dit la règle (l'empreinte md5, les retours chariot d'un collage écartés) ; chacune des vingt et une policies
-- telle que la production la porte (sa commande, sa nature, ses rôles, l'empreinte de chaque expression, relue sous un chemin
-- fixé) ; les trois index ; aucun objet de cette migration.
--
-- CE QUE LE TEXTE RETIRE : rien — des `alter policy`, deux fonctions neuves, quatre `create or replace` et des commentaires ;
-- les `revoke` ne retirent que les droits que Postgres donne d'office. Ni barre oblique inverse, ni retour chariot, ni mot
-- qui retienne l'outil : L'OUTIL L'APPLIQUE. Son retour (supabase/preparees/retour/20261204200100) rend les vingt et une
-- policies, les quatre fonctions et les commentaires d'hier, au mot près, et retire les deux fonctions neuves : un
-- ÉLARGISSEMENT, à accorder par le cabinet, et à coller.
--
-- RISQUES. Une lecture que la RLS refuse rend ZÉRO ligne sans erreur : un écran du client qui lirait le dossier entier sans
-- « Dossier » croirait le vide — d'où l'ordre ci-dessous (la seconde partie de B6b en ligne avant elle). Une pièce sans
-- auteur (reçue par e-mail, par la plateforme, ou déposée avant que l'auteur soit exigé) n'est plus lue que sous « Dossier »
-- (B6-Q5 (A)). Une policy se juge ligne par ligne, et chaque fonction `security definer` qu'elle appelle se paie à chaque
-- ligne : sur la copie (3 000 pièces, leur texte lu et leurs fichiers, lus en entier ; conception 61, § 7.2), l'appel de
-- `lit_le_dossier` portait les lectures du cabinet de 137–218 ms (hier) à 478–686 ms ; sa règle dépliée, le cabinet et un
-- accès « Dossier » lisent comme hier (124–223 ms) ; un accès sans elle lit ses pièces en 200–210 ms et leur texte lu en
-- 338–372 ms (hier, tout le dossier : 143–225 ms) ; seul un listage du seau par un accès sans « Dossier » coûte davantage
-- (607–660 ms, hier 158–238 ms : un appel de `fichier_de_ses_depots` par fichier), et aucun écran du client ne liste le
-- seau. Un essai qui lit ou écrit sous la session d'un accès sans « Dossier » voit désormais zéro ligne ou 42501 : rejoués
-- sur la copie avant et après elle (la liste dans le récit). Le dépôt d'un client exige son fichier dans le seau AVANT sa
-- ligne, à son nom, qu'aucune ligne ne désigne encore (l'ordre de `src/lib/depot.ts` : le fichier, puis la ligne) — quatre
-- recherches par index de plus à chaque dépôt ; une ligne posée avant son fichier, sur le fichier d'autrui, ou une seconde
-- ligne sur un fichier déjà désigné, se refuse (42501), pour tout accès client, « Dossier » compris (une ligne forgée sur le
-- fichier d'autrui le désignerait : son retrait par le cabinet pourrait emporter ce fichier). Le dépôt de `src/lib/depot.ts`
-- tire un chemin neuf à chaque essai : après une ligne écrite dont la réponse s'est perdue, le dépôt suivant du même fichier
-- se dit « doublon » par son empreinte, comme hier ; seul le rejeu d'une ligne sur le même chemin se refuserait (42501).
-- Rien ne sérialise deux dépôts : deux transactions concurrentes du même client sur son même fichier neuf passent toutes
-- deux (éprouvé sur la copie ; dans une même instruction ou une même transaction, la seconde se refuse) — deux lignes à
-- lui, sur son fichier, sans rien lire de plus ; les fermer est la question B6C-Q6 (conception 61, § 7.4).
--
-- L'ORDRE DE MISE EN PRODUCTION : B6a collée et `CASE_DOSSIER_PREVUE` levé (B6b, première partie) ; puis la seconde partie
-- de B6b (les écrans du client sans « Dossier », B6B-Q3 (A)), en ligne ; puis celle-ci, EN DERNIER (CLAUDE.md, « Un
-- resserrement vient en dernier »), avec, dans le commit qui range son fichier dans l'export, la phrase de l'onglet Accès
-- reprise (`CE_QUE_LIT_TOUT_ACCES`, `LECTURES_DE_TOUT_ACCES`, `ceQueDitLaCaseDossier`) et `LECTURES_DU_CLIENT_RESSERREES`
-- levé ; puis l'essai, `supabase/essais/rls.sql` et les essais des droits rejoués ; les trois contrôles de l'export. VERSION
-- PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique.

-- ══ 0. La garde de tête ══════════
-- Elle refuse une seconde application ; une base sans B6a ; une fonction remplacée ou lue qui ne serait plus celle de la
-- production (son empreinte, et le nombre de ses formes) ; une policy qui ne serait plus celle qu'elle récrit (sa commande, sa
-- nature, ses rôles, l'empreinte de chaque expression — relue sous le chemin `public`, puis le chemin de la session rendu) ;
-- un index absent.
do $garde$
declare
  v_attendue record;
  v_nombre integer;
  v_empreinte text;
  v_chemin text := current_setting('search_path');
begin
  if to_regprocedure('public.fichier_de_ses_depots(text)') is not null
     or to_regprocedure('public.fichier_neuf_de_l_appelant(text)') is not null then
    raise exception 'La migration lectures_du_client_resserrees est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_dossier' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.documents_divers'::regclass and a.attname = 'deposant' and not a.attisdropped)
     or to_regprocedure('public.lit_le_dossier(uuid)') is null then
    raise exception 'La case « Dossier » (migration case_dossier_de_l_acces, B6a) manque : l''appliquer d''abord, et lever CASE_DOSSIER_PREVUE ; celle-ci lit sa case, son prédicat et le déposant d''un document.';
  end if;
  select pg_get_expr(d.adbin, d.adrelid) into v_empreinte
    from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attrelid = 'public.documents_divers'::regclass and a.attname = 'deposant';
  if v_empreinte is distinct from 'auth.uid()' then
    raise exception 'Le déposant d''un document (documents_divers.deposant) n''a plus auth.uid() pour défaut (%) : le dépôt du client, qui ne le nomme pas, serait refusé.', coalesce(v_empreinte, 'aucun');
  end if;
  if to_regprocedure('auth.uid()') is null then
    raise exception 'La fonction auth.uid() manque : relire la base.';
  end if;
  for v_attendue in select * from (values
      ('admin_du_dossier', 'public.admin_du_dossier(uuid)', 1, '30e9b7246cb939741fe58f4ffc27adf4'),
      ('client_du_dossier', 'public.client_du_dossier(uuid,text)', 1, '7f8ce87cbead9e001d58ff19a2466506'),
      ('lit_le_dossier', 'public.lit_le_dossier(uuid)', 1, 'cf1120d2ee164d54903a5790c54bdd15'),
      ('couverture_du_releve', 'public.couverture_du_releve(uuid)', 1, '31448c136edc143091570bb674456444'),
      ('pieces_jointes_ecartees_du_client', 'public.pieces_jointes_ecartees_du_client(uuid)', 1, 'c2a7370636f25f71f5a99de41808140f'),
      ('honoraires_deposes_au_dossier', 'public.honoraires_deposes_au_dossier(uuid)', 1, 'eb52c881160bb61e62b2f392dc4aea20'),
      ('repondre_a_la_demande', 'public.repondre_a_la_demande(uuid,text,uuid,uuid)', 1, '1c1ecaeff6833fced88b17802cc7c382'),
      ('fichier_designe', 'public.fichier_designe(text)', 1, '37dd5e62dad0d8e4168e7f65203e3134')
    ) as t(nom, signature, formes, empreinte) loop
    select count(*) into v_nombre from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v_attendue.nom;
    select md5(replace(p.prosrc, chr(13), '')) into v_empreinte from pg_proc p
     where p.oid = to_regprocedure(v_attendue.signature);
    if v_nombre <> v_attendue.formes or v_empreinte is distinct from v_attendue.empreinte then
      raise exception 'La fonction % n''est plus celle que la production porte (empreinte attendue %…) : la relire avant d''appliquer cette migration.',
        v_attendue.signature, left(v_attendue.empreinte, 8);
    end if;
  end loop;
  -- Les vingt et une policies, sous le chemin `public` (le texte que rend pg_get_expr en dépend : un nom du chemin n'est pas
  -- qualifié) ; le chemin de la session rendu ensuite.
  perform set_config('search_path', 'public', true);
  for v_attendue in select * from (values
      ('public.pieces', 'pieces_select', 'r:p:public:0aedc20535a1a0fcb2f0db2680876de5:-'),
      ('public.pieces', 'pieces_insert', 'a:p:authenticated:-:b1c99110445e0dad9579b24f5d4755c6'),
      ('public.piece_textes_ocr', 'piece_textes_ocr_select', 'r:p:public:cdc86d2c7b13d05862f3499685a87aa7:-'),
      ('public.piece_textes_ocr', 'piece_textes_ocr_insert', 'a:p:public:-:dcd7883e115db3c8cd54070cf15f71ee'),
      ('public.piece_commentaires', 'piece_commentaires_select', 'r:p:public:91d2cd652f0c674b314b3b68078f0100:-'),
      ('public.piece_commentaires', 'piece_commentaires_insert', 'a:p:public:-:b6ec85dbb1e4b26d7411863e82571fda'),
      ('public.documents_divers', 'membres peuvent lire leurs documents', 'r:p:public:e2c36cc95e5638e97fb3edfcd9d4b907:-'),
      ('public.documents_divers', 'membres peuvent deposer des documents', 'a:p:public:-:e2c36cc95e5638e97fb3edfcd9d4b907'),
      ('public.cotisations_declarees', 'membres peuvent lire leurs cotisations', 'r:p:public:e9fddb3472d5aa5705927ede1c7e1b1c:-'),
      ('public.references_annuelles', 'membres peuvent lire leurs references annuelles', 'r:p:public:8e29e3e3eb241483a1a7b32e9efa0bca:-'),
      ('public.references_postes_annuels', 'membres peuvent lire leurs references postes', 'r:p:public:b998d57655504838220fa38d26447684:-'),
      ('public.informations_dossier', 'membres peuvent lire leurs informations', 'r:p:public:0577696bd997a1622649044054995851:-'),
      ('public.informations_dossier', 'membres peuvent deposer leurs informations', 'a:p:public:-:0577696bd997a1622649044054995851'),
      ('public.informations_dossier', 'membres peuvent modifier leurs informations', 'w:p:public:0577696bd997a1622649044054995851:0577696bd997a1622649044054995851'),
      ('public.tiers_categories', 'tiers_categories_select', 'r:p:public:c4947cf8a231218a3d9a1a2b4b11390b:-'),
      ('public.categories', 'categories_select', 'r:p:authenticated:77a8baa7a1d60a9141b18610dd3c8766:-'),
      ('public.sous_dossiers', 'sous_dossiers_select', 'r:p:public:4033fbe9d356604c36cef0f9c11afb69:-'),
      ('public.demandes_cabinet', 'demandes_cabinet_lecture_membre', 'r:p:authenticated:0597610c07ea5f771accc230f9e4b452:-'),
      ('public.demandes_reponses', 'demandes_reponses_lecture_membre', 'r:p:authenticated:0597610c07ea5f771accc230f9e4b452:-'),
      ('public.relances_demandes', 'relances_demandes_lecture_membre', 'r:p:authenticated:0597610c07ea5f771accc230f9e4b452:-'),
      ('storage.objects', 'pieces_storage_select', 'r:p:public:cf4e5c91b531165ee62673154d846f3a:-')
    ) as t(relation, nom, signature) loop
    select p.polcmd::text || ':' || case when p.polpermissive then 'p' else 'r' end || ':'
           || (select string_agg(case when o = 0 then 'public' else o::regrole::text end, ',' order by 1) from unnest(p.polroles) o) || ':'
           || coalesce(md5(pg_get_expr(p.polqual, p.polrelid)), '-') || ':' || coalesce(md5(pg_get_expr(p.polwithcheck, p.polrelid)), '-')
      into v_empreinte
      from pg_policy p
     where p.polrelid = v_attendue.relation::regclass and p.polname = v_attendue.nom;
    if v_empreinte is distinct from v_attendue.signature then
      raise exception 'La policy « % » de % n''est plus celle que cette migration récrit (% au lieu de %) : la relire avant de l''appliquer.',
        v_attendue.nom, v_attendue.relation, coalesce(v_empreinte, 'absente'), v_attendue.signature;
    end if;
  end loop;
  perform set_config('search_path', v_chemin, true);
  -- Les index de ce que fichier_de_ses_depots cherche, par la colonne qu'il lit.
  select count(*) into v_nombre
    from pg_index i
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
   where (i.indrelid, a.attname) in (('public.pieces'::regclass, 'storage_path'), ('public.pieces'::regclass, 'lisible_path'),
                                     ('public.documents_divers'::regclass, 'storage_path'));
  if v_nombre < 3 then
    raise exception 'Un index de pieces.storage_path, pieces.lisible_path ou documents_divers.storage_path manque : fichier_de_ses_depots les lit à chaque fichier ouvert.';
  end if;
end
$garde$;

-- ══ 1. Le fichier d'un de ses dépôts ══════════
-- Le patron de `fichier_designe` : la forme du chemin d'abord, puis le dossier qu'il nomme, dans cet ordre (`case` n'évalue
-- une branche qu'à son tour) — un chemin mal formé ne fait rien lever. Un accès au dossier du chemin (un accès retiré ne
-- lit plus ses dépôts), puis une ligne DE L'APPELANT qui désigne le chemin, dans le dossier du chemin. Faux sinon.
create function public.fichier_de_ses_depots(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_chemin is null then false
    when p_chemin !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' then false
    when not public.client_du_dossier(split_part(p_chemin, '/', 1)::uuid, 'membre') then false
    else exists (select 1 from public.pieces p
                  where p.storage_path = p_chemin and p.dossier_id = split_part(p_chemin, '/', 1)::uuid
                    and p.uploaded_by = auth.uid())
      or exists (select 1 from public.pieces p
                  where p.lisible_path = p_chemin and p.dossier_id = split_part(p_chemin, '/', 1)::uuid
                    and p.uploaded_by = auth.uid())
      or exists (select 1 from public.documents_divers d
                  where d.storage_path = p_chemin and d.dossier_id = split_part(p_chemin, '/', 1)::uuid
                    and d.deposant = auth.uid())
  end
$$;

revoke execute on function public.fichier_de_ses_depots(text) from public, anon;
grant execute on function public.fichier_de_ses_depots(text) to authenticated;

comment on function public.fichier_de_ses_depots(text) is
  'Vrai quand le chemin, dans le seau des pièces, est le fichier ou la version lisible d''une pièce dont l''appelant est l''auteur, ou le fichier d''un document qu''il a déposé, dans le dossier que le chemin nomme et auquel il a un accès client (étape B6c, B6-Q6 : le fichier se lit par sa ligne). Faux sinon, et pour un chemin qui ne commence pas par un dossier. Une ligne que le client dépose ne désigne qu''un fichier neuf qu''il a lui-même déposé (fichier_neuf_de_l_appelant, jugé à son dépôt) : sa ligne ne lui rend que son fichier, ou celui que le cabinet a mis à sa place. La lecture du seau par un accès sans « Dossier » (pieces_storage_select). N''écrit rien.';

-- ══ 1 bis. Le fichier que le client désigne : un fichier neuf, qu'il a déposé ══════════
-- Le dépôt du client (une pièce, un document) désigne le fichier qu'il vient de mettre dans le seau : l'API du stockage pose
-- son propriétaire (`owner_id`, l'identifiant de la session) et ne laisse ni le changer ni écrire par-dessus (aucune policy de
-- mise à jour du seau, aucun seau versionné), et aucune ligne ne le désigne encore (`src/lib/depot.ts` : le fichier, puis
-- la ligne). Sans ce contrôle, un accès sans « Dossier » posait une ligne à son nom qui désignait le fichier d'autrui — la
-- pièce du cabinet, celle reçue par e-mail, un document — et le lisait par sa ligne (`fichier_de_ses_depots`, B6-Q6 (A)) :
-- éprouvé sur la copie, relecture adverse du 04/12/2026. « Neuf » ferme aussi la seconde ligne sur un fichier déjà désigné
-- (le sien, sous une pièce sans auteur que B6-Q5 ne lui rend plus ; ou un fichier qu'une autre ligne cite) : la règle de
-- `fichier_designe`, ses trois colonnes et leurs index (deux dépôts concurrents exceptés : RISQUES, en tête). Il juge le
-- DÉPÔT, jamais la lecture : un fichier que le cabinet met à la place de celui d'une pièce du client suit la pièce, comme
-- B6-Q6 le veut. `security definer` : la lecture du seau par la session elle-même dépendrait de la fenêtre du quart
-- d'heure, et celle des lignes, de ce qu'elle lit.
create function public.fichier_neuf_de_l_appelant(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_chemin is not null
     and exists (select 1 from storage.objects o
                  where o.bucket_id = 'pieces' and o.name = p_chemin
                    and o.owner_id = (select auth.uid())::text)
     and not exists (select 1 from public.pieces p where p.storage_path = p_chemin)
     and not exists (select 1 from public.pieces p where p.lisible_path = p_chemin)
     and not exists (select 1 from public.documents_divers d where d.storage_path = p_chemin)
$$;

revoke execute on function public.fichier_neuf_de_l_appelant(text) from public, anon;
grant execute on function public.fichier_neuf_de_l_appelant(text) to authenticated;

comment on function public.fichier_neuf_de_l_appelant(text) is
  'Vrai quand le chemin, dans le seau des pièces, est un fichier que l''appelant a déposé (son propriétaire, que l''API du stockage pose) et qu''aucune ligne ne désigne encore (la règle de fichier_designe). Le dépôt d''une pièce ou d''un document par un accès client l''exige (pieces_insert, « membres peuvent deposer des documents », étape B6c) : une ligne du client ne désigne que son propre fichier, neuf, jamais celui du cabinet, d''un autre accès ou du service, ni un fichier qu''une ligne cite déjà. Faux sans session, et pour un chemin absent. N''écrit rien.';

-- ══ 2. Les pièces ══════════
-- Le dossier entier : la règle de `lit_le_dossier`, dépliée (le cabinet d'abord, puis un accès « Dossier ») ; sinon, la
-- pièce dont l'accès est l'auteur.
alter policy pieces_select on public.pieces to authenticated
  using (
    public.admin_du_dossier(dossier_id)
    or public.client_du_dossier(dossier_id, 'dossier')
    or (uploaded_by = (select auth.uid()) and public.client_du_dossier(dossier_id, 'membre')));

-- Le dépôt du client : celui d'hier (une pièce « à valider », sans catégorie, venue de son dépôt), l'auteur EXIGÉ, et le
-- fichier désigné, le sien, neuf (section 1 bis).
alter policy pieces_insert on public.pieces to authenticated
  with check (
    public.admin_du_dossier(dossier_id)
    or (public.client_du_dossier(dossier_id, 'membre')
        and source = 'upload' and statut = 'a_valider' and categorie_id is null
        and superpdp_invoice_id is null and lisible_path is null
        and uploaded_by = (select auth.uid())
        and public.fichier_neuf_de_l_appelant(storage_path)));

-- ══ 3. Le texte lu et le fil des précisions ══════════
-- Le dossier entier (la règle de `lit_le_dossier`, dépliée) : ce qui cite une pièce ou un document du dossier ; sinon, une
-- pièce dont l'accès est l'auteur ou un document qu'il a déposé, avec un accès au dossier — la ligne cherchée AVANT l'accès
-- en lecture : le texte ou le fil d'autrui ne coûte aucun appel de plus.
alter policy piece_textes_ocr_select on public.piece_textes_ocr to authenticated
  using (
    public.admin_du_dossier(dossier_id)
    or public.client_du_dossier(dossier_id, 'dossier')
    or (((piece_id is not null
          and exists (select 1 from public.pieces p
                       where p.id = piece_textes_ocr.piece_id and p.dossier_id = piece_textes_ocr.dossier_id
                         and p.uploaded_by = (select auth.uid())))
         or (document_id is not null
             and exists (select 1 from public.documents_divers d
                          where d.id = piece_textes_ocr.document_id and d.dossier_id = piece_textes_ocr.dossier_id
                            and d.deposant = (select auth.uid()))))
        and public.client_du_dossier(dossier_id, 'membre')));

alter policy piece_textes_ocr_insert on public.piece_textes_ocr to authenticated
  with check (
    ((public.admin_du_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'dossier'))
     and ((piece_id is not null
           and exists (select 1 from public.pieces p
                        where p.id = piece_textes_ocr.piece_id and p.dossier_id = piece_textes_ocr.dossier_id))
          or (document_id is not null
              and exists (select 1 from public.documents_divers d
                           where d.id = piece_textes_ocr.document_id and d.dossier_id = piece_textes_ocr.dossier_id))))
    or (public.client_du_dossier(dossier_id, 'membre')
        and ((piece_id is not null
              and exists (select 1 from public.pieces p
                           where p.id = piece_textes_ocr.piece_id and p.dossier_id = piece_textes_ocr.dossier_id
                             and p.uploaded_by = (select auth.uid())))
             or (document_id is not null
                 and exists (select 1 from public.documents_divers d
                              where d.id = piece_textes_ocr.document_id and d.dossier_id = piece_textes_ocr.dossier_id
                                and d.deposant = (select auth.uid()))))));

alter policy piece_commentaires_select on public.piece_commentaires to authenticated
  using (
    public.admin_du_dossier(dossier_id)
    or public.client_du_dossier(dossier_id, 'dossier')
    or (((piece_id is not null
          and exists (select 1 from public.pieces p
                       where p.id = piece_commentaires.piece_id and p.dossier_id = piece_commentaires.dossier_id
                         and p.uploaded_by = (select auth.uid())))
         or (document_id is not null
             and exists (select 1 from public.documents_divers d
                          where d.id = piece_commentaires.document_id and d.dossier_id = piece_commentaires.dossier_id
                            and d.deposant = (select auth.uid()))))
        and public.client_du_dossier(dossier_id, 'membre')));

alter policy piece_commentaires_insert on public.piece_commentaires to authenticated
  with check (
    auteur_id = auth.uid()
    and ((origine = 'cabinet') = public.admin_du_dossier(dossier_id))
    and (((public.admin_du_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'dossier'))
          and ((piece_id is not null
                and exists (select 1 from public.pieces p
                             where p.id = piece_commentaires.piece_id and p.dossier_id = piece_commentaires.dossier_id))
               or (document_id is not null
                   and exists (select 1 from public.documents_divers d
                                where d.id = piece_commentaires.document_id and d.dossier_id = piece_commentaires.dossier_id))))
         or (public.client_du_dossier(dossier_id, 'membre')
             and ((piece_id is not null
                   and exists (select 1 from public.pieces p
                                where p.id = piece_commentaires.piece_id and p.dossier_id = piece_commentaires.dossier_id
                                  and p.uploaded_by = (select auth.uid())))
                  or (document_id is not null
                      and exists (select 1 from public.documents_divers d
                                   where d.id = piece_commentaires.document_id and d.dossier_id = piece_commentaires.dossier_id
                                     and d.deposant = (select auth.uid())))))));

-- ══ 4. Les documents administratifs ══════════
alter policy "membres peuvent lire leurs documents" on public.documents_divers to authenticated
  using (
    public.client_du_dossier(dossier_id, 'dossier')
    or (deposant = (select auth.uid()) and public.client_du_dossier(dossier_id, 'membre')));

-- Le dépôt du client : son déposant, et son fichier, le sien, neuf (section 1 bis).
alter policy "membres peuvent deposer des documents" on public.documents_divers to authenticated
  with check (deposant = (select auth.uid()) and public.client_du_dossier(dossier_id, 'membre')
              and public.fichier_neuf_de_l_appelant(storage_path));

-- ══ 5. Ce que seul un accès « Dossier » lit (le cabinet a ses policies à lui) ══════════
alter policy "membres peuvent lire leurs cotisations" on public.cotisations_declarees to authenticated
  using (public.client_du_dossier(dossier_id, 'dossier'));

alter policy "membres peuvent lire leurs references annuelles" on public.references_annuelles to authenticated
  using (public.client_du_dossier(dossier_id, 'dossier'));

alter policy "membres peuvent lire leurs references postes" on public.references_postes_annuels to authenticated
  using (public.client_du_dossier(dossier_id, 'dossier'));

alter policy "membres peuvent lire leurs informations" on public.informations_dossier to authenticated
  using (public.client_du_dossier(dossier_id, 'dossier'));

alter policy "membres peuvent deposer leurs informations" on public.informations_dossier to authenticated
  with check (public.client_du_dossier(dossier_id, 'dossier'));

alter policy "membres peuvent modifier leurs informations" on public.informations_dossier to authenticated
  using (public.client_du_dossier(dossier_id, 'dossier'))
  with check (public.client_du_dossier(dossier_id, 'dossier'));

alter policy demandes_cabinet_lecture_membre on public.demandes_cabinet to authenticated
  using (public.client_du_dossier(dossier_id, 'dossier'));

alter policy demandes_reponses_lecture_membre on public.demandes_reponses to authenticated
  using (public.client_du_dossier(dossier_id, 'dossier'));

alter policy relances_demandes_lecture_membre on public.relances_demandes to authenticated
  using (public.client_du_dossier(dossier_id, 'dossier'));

-- ══ 6. Ce que le cabinet et un accès « Dossier » lisent, sous la même policy ══════════
alter policy tiers_categories_select on public.tiers_categories to authenticated
  using (public.admin_du_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'dossier'));

alter policy sous_dossiers_select on public.sous_dossiers to authenticated
  using (public.admin_du_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'dossier'));

alter policy categories_select on public.categories to authenticated
  using (dossier_id is null or public.admin_du_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'dossier'));

-- ══ 7. Le seau des pièces ══════════
-- Le premier segment du chemin EST le dossier (CLAUDE.md, « Stockage ») : sa conversion, comme hier, sous les branches du
-- dossier entier (la règle de `lit_le_dossier`, dépliée) et sous celle du dépôt du quart d'heure ; la branche de ses dépôts
-- juge la forme du chemin elle-même. La dernière branche est la fenêtre de `pieces_storage_orphelin_du_deposant` (son
-- propriétaire, quinze minutes, un accès au dossier, aucune ligne qui le désigne) : ce que la suppression de l'API relit, et
-- rien de plus.
alter policy pieces_storage_select on storage.objects to authenticated
  using (
    bucket_id = 'pieces'
    and (public.admin_du_dossier(((storage.foldername(name))[1])::uuid)
         or public.client_du_dossier(((storage.foldername(name))[1])::uuid, 'dossier')
         or public.fichier_de_ses_depots(name)
         or (owner_id = (select auth.uid()::text)
             and created_at > now() - interval '15 minutes'
             and public.client_du_dossier(((storage.foldername(name))[1])::uuid, 'membre')
             and not public.fichier_designe(name))));

-- ══ 8. Quatre fonctions passent à « Dossier » ══════════
-- Leur corps d'hier (la dernière définition de l'export), au mot près, le mot de l'accès changé : un accès sans « Dossier »
-- n'y lit plus les mois couverts du relevé, les pièces jointes écartées, les honoraires déposés, et ne répond plus à une
-- demande qu'il ne lit plus. Le cabinet, comme hier.
create or replace function public.couverture_du_releve(p_dossier_id uuid) returns date[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'dossier')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return coalesce((
    select array_agg(m.mois order by m.mois)
      from (select distinct date_trunc('month', l.date::timestamp)::date as mois
              from public.lignes_bancaires l where l.dossier_id = p_dossier_id) m
     where not exists (
       select 1
         from public.comptes_bancaires c
        where c.dossier_id = p_dossier_id
          -- le compte attend un relevé de ce mois : jusqu'à sa clôture,
          and (c.clos_le is null or date_trunc('month', c.clos_le::timestamp)::date >= m.mois)
          -- depuis son ouverture ; sans date, le principal toujours, un autre compte depuis son premier mouvement,
          and (case when c.ouvert_le is not null then date_trunc('month', c.ouvert_le::timestamp)::date <= m.mois
                    when c.principal then true
                    else (select date_trunc('month', min(p.date)::timestamp)::date
                            from public.lignes_bancaires p where p.compte_bancaire_id = c.id) <= m.mois end)
          -- et n'y porte aucun mouvement.
          and not exists (select 1 from public.lignes_bancaires a
                           where a.compte_bancaire_id = c.id
                             and a.date >= m.mois and a.date < (m.mois + interval '1 month')::date)
     )
  ), '{}'::date[]);
end;
$$;

comment on function public.couverture_du_releve(uuid) is
  'Les mois (premier jour) où le relevé du dossier porte au moins un mouvement, sans montant ni libellé. Lisible par le cabinet et par un accès client qui porte « Dossier » (étape B6c) ; refuse (42501) tout autre appelant.';

create or replace function public.pieces_jointes_ecartees_du_client(p_dossier_id uuid) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'dossier')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'jour', (e.recue_le at time zone 'Europe/Paris')::date,
             'raison', e.raison,
             'octets', e.octets)
           order by e.recue_le desc, e.id)
      from public.pieces_jointes_ecartees e
     where e.dossier_id = p_dossier_id
       and e.recue_le >= now() - interval '90 days'
  ), '[]'::jsonb);
end;
$$;

comment on function public.pieces_jointes_ecartees_du_client(uuid) is
  'Les pièces jointes écartées d''un dossier reçues depuis 90 jours, telles que le client les lit dans « Mes pièces » (ligne 22.9) : un tableau, du plus récent au plus ancien, de {jour (à Paris), raison, octets} — jamais l''identifiant, l''empreinte, la marque « vue » ni son auteur. Réservée au cabinet du dossier et à un accès client qui porte « Dossier » (étape B6c ; 42501 sinon) ; n''écrit rien.';

create or replace function public.honoraires_deposes_au_dossier(p_dossier_id uuid)
returns table (piece_id uuid, nature text, depose_le timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'dossier')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return query
    select h.piece_id, f.type, h.depose_le
      from public.honoraires_deposes h
      join public.factures_emises f on f.id = h.facture_id
      join public.pieces p on p.id = h.piece_id and p.dossier_id = p_dossier_id
     where h.dossier_client_id = p_dossier_id
     order by h.depose_le, h.piece_id;
end
$$;

comment on function public.honoraires_deposes_au_dossier(uuid) is
  'Les pièces présentes d''un dossier client qui sont des honoraires de son cabinet : la pièce, sa nature (facture ou avoir) et le jour du dépôt, rien d''autre — ni la facture, ni le dossier du cabinet, ni un autre client. Réservée au cabinet du dossier et à un accès client qui porte « Dossier » (étape B6c ; 42501 sinon) ; n''écrit rien.';

create or replace function public.repondre_a_la_demande(p_demande_id uuid, p_texte text, p_piece_id uuid, p_document_id uuid)
  returns public.demandes_reponses
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_demande public.demandes_cabinet;
  v_id uuid := gen_random_uuid();
  v_empreinte text;
  v_trouve boolean := false;
  v_ligne public.demandes_reponses;
begin
  select d.* into v_demande from public.demandes_cabinet d where d.id = p_demande_id;
  if v_demande.id is null or not public.client_du_dossier(v_demande.dossier_id, 'dossier') then
    raise exception 'Accès refusé à cette demande.' using errcode = '42501';
  end if;
  if p_texte is null and p_piece_id is null and p_document_id is null then
    raise exception 'Une réponse porte un texte, un fichier, ou les deux.' using errcode = '22023';
  end if;
  if p_texte is not null and (btrim(p_texte) = '' or char_length(p_texte) > 4000) then
    raise exception 'Le texte d''une réponse est un texte de quatre mille caractères au plus, qui ne soit pas vide.' using errcode = '22023';
  end if;
  if p_piece_id is not null and p_document_id is not null then
    raise exception 'Une réponse joint une pièce ou un document, pas les deux.' using errcode = '22023';
  end if;
  if v_demande.close_le is not null then
    raise exception 'Cette demande est close : ton cabinet n''attend plus de réponse.' using errcode = '22023';
  end if;
  if p_piece_id is not null then
    select true, p.storage_hash into v_trouve, v_empreinte from public.pieces p
     where p.id = p_piece_id and p.dossier_id = v_demande.dossier_id and p.uploaded_by = auth.uid()
       and p.created_at >= v_demande.ouverte_le
       and not exists (select 1 from public.demandes_reponses r where r.piece_id = p_piece_id);
  elsif p_document_id is not null then
    select true, d.storage_hash into v_trouve, v_empreinte from public.documents_divers d
     where d.id = p_document_id and d.dossier_id = v_demande.dossier_id and d.created_at >= v_demande.ouverte_le
       and not exists (select 1 from public.demandes_reponses r where r.document_id = p_document_id);
  end if;
  if (p_piece_id is not null or p_document_id is not null) and not coalesce(v_trouve, false) then
    raise exception 'Ce fichier n''est pas un dépôt que tu as fait pour cette demande.' using errcode = '22023';
  end if;
  perform set_config('jd.demandes_reponses', v_id::text, true);
  insert into public.demandes_reponses (id, dossier_id, demande_id, auteur, texte, fichier, piece_id, document_id, fichier_sha256)
  values (v_id, v_demande.dossier_id, p_demande_id, auth.uid(), p_texte,
          case when p_piece_id is not null then 'piece' when p_document_id is not null then 'document' end,
          p_piece_id, p_document_id, v_empreinte)
  returning * into v_ligne;
  perform set_config('jd.demandes_reponses', '', true);
  return v_ligne;
end;
$$;

comment on function public.repondre_a_la_demande(uuid, text, uuid, uuid) is
  'Répond à une demande ouverte du cabinet (étape B2) : un texte, un dépôt fait depuis l''ouverture de la demande (une pièce de l''appelant, ou un document du dossier), ou les deux. Réservée aux accès du dossier qui portent « Dossier » (étape B6c : sans elle, les demandes ne se lisent plus, B6-Q4 ; 42501, aussi pour une demande inconnue) ; ses refus en 22023 ; rend la réponse.';

-- ══ 9. Ce que disent le prédicat et le fichier désigné ══════════
comment on function public.lit_le_dossier(uuid) is
  'Vrai si l''appelant lit tout ce dossier : son cabinet (super-administrateur compris), ou un accès client qui porte « Dossier » (étape B6). Les policies que B6c a resserrées en DÉPLIENT la règle (admin_du_dossier, puis client_du_dossier « dossier ») au lieu de l''appeler, un appel de moins à chaque ligne lue : les pièces de chacun, leur texte lu, leur fil de précisions, les catégories du dossier, la catégorie de chaque fournisseur, les sous-dossiers et les fichiers du seau des pièces. Changer cette règle, c''est changer aussi ces policies. N''écrit rien.';

comment on function public.fichier_designe(text) is
  'Vrai quand une ligne désigne le chemin dans le seau des pièces — le fichier ou la version lisible d''une pièce, le fichier d''un document divers —, cherchée dans toutes les lignes ; nul pour qui n''est ni le cabinet ni un accès client du dossier du chemin, et pour un chemin qui ne commence pas par un dossier. Un accès sans « Dossier » n''en apprend, depuis B6c, que ce booléen, sur un chemin qu''il connaît déjà : il ne lit ni les lignes ni les fichiers des autres (une ligne qu''il dépose ne désigne que son propre fichier, neuf : fichier_neuf_de_l_appelant). Un fichier figé (fichier_fige) est toujours désigné. La policy pieces_storage_orphelin_du_deposant ne laisse le client retirer que ce qu''aucune ligne ne désigne (DEPOT-CLIENT-Q1), et pieces_storage_select ne lui rend, sans « Dossier », que ce même fichier, le quart d''heure de son dépôt.';

-- ══ 10. La garde de fin : ce que la base porte désormais ══════════
-- Les vingt et une policies sous une session (`authenticated` seul) ; aucune ne lit plus `memberships`, ni n'appelle
-- `lit_le_dossier` (sa règle dépliée) ; « membre » ne
-- reste que dans les huit qui jugent un dépôt de l'appelant (son auteur ou son déposant) et, une fois, dans la fenêtre du
-- dépôt de la lecture du seau ; les deux dépôts du client exigent son propre fichier, neuf ; chacune des douze autres lit
-- « Dossier » ; les deux fonctions neuves à leur chemin fixé, ni à anon ni à PUBLIC ; les quatre fonctions sur « Dossier ».
do $fin$
declare
  v_fautes text;
  v_nombre integer;
begin
  select count(*), string_agg(r.nom, ', ' order by r.nom)
           filter (where r.polroles <> array['authenticated'::regrole::oid]
                      or r.expr ~ 'memberships' or r.expr ~ 'lit_le_dossier'
                      or (r.de_ses_depots and r.expr !~ '(uploaded_by|deposant) = [(] SELECT auth[.]uid[(][)]')
                      or (r.nom in ('pieces_insert', 'membres peuvent deposer des documents')
                          and r.expr !~ 'fichier_neuf_de_l_appelant[(]storage_path[)]')
                      or (not r.de_ses_depots and not r.seau and (r.expr ~ '''membre''' or r.expr !~ '''dossier'''))
                      or (r.seau and (regexp_count(r.expr, '''membre''') <> 1 or regexp_count(r.expr, '''dossier''') <> 1
                                      or r.expr !~ 'admin_du_dossier[(]'
                                      or r.expr !~ 'fichier_de_ses_depots[(]name[)]' or r.expr !~ 'NOT (public[.])?fichier_designe[(]name[)]'
                                      or r.expr !~ 'owner_id = [(] SELECT [(]auth[.]uid[(][)][)]::text' or r.expr !~ '''00:15:00''::interval')))
    into v_nombre, v_fautes
    from (select p.polname as nom, p.polroles,
                 coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ' ' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') as expr,
                 p.polname in ('pieces_select', 'pieces_insert', 'piece_textes_ocr_select', 'piece_textes_ocr_insert',
                               'piece_commentaires_select', 'piece_commentaires_insert', 'membres peuvent lire leurs documents',
                               'membres peuvent deposer des documents') as de_ses_depots,
                 p.polrelid = 'storage.objects'::regclass as seau
            from pg_policy p
           where (p.polrelid, p.polname) in (
             ('public.pieces'::regclass, 'pieces_select'), ('public.pieces'::regclass, 'pieces_insert'),
             ('public.piece_textes_ocr'::regclass, 'piece_textes_ocr_select'), ('public.piece_textes_ocr'::regclass, 'piece_textes_ocr_insert'),
             ('public.piece_commentaires'::regclass, 'piece_commentaires_select'), ('public.piece_commentaires'::regclass, 'piece_commentaires_insert'),
             ('public.documents_divers'::regclass, 'membres peuvent lire leurs documents'), ('public.documents_divers'::regclass, 'membres peuvent deposer des documents'),
             ('public.cotisations_declarees'::regclass, 'membres peuvent lire leurs cotisations'),
             ('public.references_annuelles'::regclass, 'membres peuvent lire leurs references annuelles'),
             ('public.references_postes_annuels'::regclass, 'membres peuvent lire leurs references postes'),
             ('public.informations_dossier'::regclass, 'membres peuvent lire leurs informations'),
             ('public.informations_dossier'::regclass, 'membres peuvent deposer leurs informations'),
             ('public.informations_dossier'::regclass, 'membres peuvent modifier leurs informations'),
             ('public.tiers_categories'::regclass, 'tiers_categories_select'), ('public.categories'::regclass, 'categories_select'),
             ('public.sous_dossiers'::regclass, 'sous_dossiers_select'),
             ('public.demandes_cabinet'::regclass, 'demandes_cabinet_lecture_membre'), ('public.demandes_reponses'::regclass, 'demandes_reponses_lecture_membre'),
             ('public.relances_demandes'::regclass, 'relances_demandes_lecture_membre'), ('storage.objects'::regclass, 'pieces_storage_select'))) r;
  if v_nombre <> 21 or v_fautes is not null then
    raise exception 'Garde de fin : des policies ne portent pas la règle attendue (% ; % sur 21).', coalesce(v_fautes, 'aucune en faute'), v_nombre;
  end if;
  select string_agg(f.signature, ', ' order by f.signature) into v_fautes
    from unnest(array['public.fichier_de_ses_depots(text)', 'public.fichier_neuf_de_l_appelant(text)']) as f(signature)
   where not (select p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=public']
                from pg_proc p where p.oid = f.signature::regprocedure)
      or has_function_privilege('anon', f.signature, 'execute')
      or not has_function_privilege('authenticated', f.signature, 'execute')
      or exists (select 1 from pg_proc p cross join lateral aclexplode(p.proacl) a
                  where p.oid = f.signature::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE');
  if v_fautes is not null then
    raise exception 'Garde de fin : % n''a pas la forme ou les droits attendus.', v_fautes;
  end if;
  select string_agg(p.proname, ', ' order by p.proname) into v_fautes
    from pg_proc p
   where p.oid in ('public.couverture_du_releve(uuid)'::regprocedure, 'public.pieces_jointes_ecartees_du_client(uuid)'::regprocedure,
                   'public.honoraires_deposes_au_dossier(uuid)'::regprocedure, 'public.repondre_a_la_demande(uuid,text,uuid,uuid)'::regprocedure)
     and (p.prosrc ~ '''membre''' or strpos(p.prosrc, '''dossier'')') = 0);
  if v_fautes is not null then
    raise exception 'Garde de fin : % ne lit pas « Dossier ».', v_fautes;
  end if;
end
$fin$;
