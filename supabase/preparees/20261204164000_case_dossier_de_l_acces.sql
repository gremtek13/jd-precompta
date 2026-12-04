-- LA CASE « DOSSIER » D'UN ACCÈS CLIENT (B6a, le premier des trois lots de B6 : ajouter, basculer, resserrer) — PRÉPARÉE,
-- PAS APPLIQUÉE. La conception : docs/conceptions/61-b6-resserrement-des-lectures-du-client.md (§ 3.1 ; ses réponses, B6-Q1
-- à B6-Q8, toutes (A), le 04/12/2026, au § 6) ; le récit : HISTORIQUE.md, « 04/12/2026 — B6A : LA CASE « DOSSIER »,
-- PRÉPARÉE » ; l'essai : supabase/essais/caseDossier.sql.
--
-- POURQUOI. Tout accès client d'un dossier, même réduit à « Notes de frais » (la case d'un salarié, B7), lit en base toutes
-- les pièces, leur texte lu, leurs fichiers, les documents, les cotisations et les repères (conception 61, § 1). La règle
-- retenue (B6-Q2) : une neuvième case, « Dossier » — la lecture d'aujourd'hui, nommée ; sans elle, un accès ne lira que ses
-- propres dépôts. B6a N'EN FERME RIEN : elle pose la case, sa garde, son prédicat de lecture, l'auteur d'un document et le
-- doublon au dépôt ; aucune policy ne change, la branche « membre » couvre encore tout. B6b basculera les écrans, B6c
-- resserrera (CLAUDE.md, « Un resserrement vient en dernier »).
--
-- CE QU'ELLE POSE.
--   1. `memberships.droit_dossier`, booléen non nul : VRAI sur chaque accès d'aujourd'hui (B6-Q8 : rien ne change pour
--      personne), FAUX par défaut ensuite (B6-Q3 : un accès neuf naît sans elle, l'onglet Accès demandant « le dirigeant ou un
--      salarié ? »). La colonne s'ajoute vraie puis son défaut passe à faux : aucune ligne réécrite, aucun déclencheur, donc
--      aucune ligne de trace — la case nomme ce qui était, personne ne l'a cochée.
--   2. `client_du_dossier` connaît le mot « dossier » ; `droits_sur_le_dossier` rend la clé `dossier` (le cabinet du
--      dossier, ou un accès qui porte la case : le patron de « comptes ») ; `lit_le_dossier(dossier_id)`, le prédicat que B6c
--      donnera aux policies de lecture — aucune ne le lit encore.
--   3. `changer_droits_acces` à NEUF paramètres (`p_dossier`, sans valeur par défaut), la seule écriture des droits, au corps
--      de la forme à huit de B1 plus la case ; les formes à huit, cinq, quatre et trois deviennent chacune un appel DIRECT de
--      la forme à neuf, « Dossier » nul donc inchangé — aucune forme n'est retirée (PostgREST les distingue par leurs noms
--      de paramètres ; l'onglet Accès appelle celle à huit jusqu'à B6b).
--   4. La trace des droits connaît la case : sa contrainte, la fonction de son déclencheur (le corps de B1 plus la case) et
--      la liste de ses colonnes.
--   5. La garde `garder_droit_dossier` (le patron de `garder_droit_caisse`) : « Banque », « Caisse » et « Achats » exigent
--      « Dossier » sur le même accès (B6-Q2 : leurs écrans lisent les pièces de tout le dossier), 23514 pour tout auteur ;
--      seule l'insertion du super-administrateur passe (la restauration). Seul ce qui ARRIVE se juge : une de ces trois cases
--      cochée sur un accès sans « Dossier », « Dossier » décochée sous l'une d'elles, ou un accès inséré ainsi. APRÈS
--      l'écriture, comme les deux gardes de `memberships` : la RLS juge avant elle, la porte n'a rien à garder ici.
--   6. `documents_divers.deposant` : le compte qui a déposé le document, NUL pour l'historique (et pour ce que dépose une
--      Edge Function sous la clé du service), `auth.uid()` par défaut ensuite ; un index (dossier_id, deposant). Sans clé
--      étrangère (comme `trace_des_droits.auteur_id`) : un compte retiré ne retire pas la ligne, et la restauration n'a pas
--      de prérequis de plus. B6c y lira les dépôts de l'appelant.
--   7. `doublon_au_depot(dossier, empreinte du fichier, texte lu)` : `security definer`, l'accès au dossier vérifié avant
--      toute lecture, il ne rend qu'un booléen — le doublon que l'accès sans « Dossier » ne verra plus en lisant. Le TEXTE
--      lu, pas son empreinte : la base la calcule par l'expression même de la colonne générée `piece_textes_ocr.texte_md5`
--      (vérifiée en tête), qu'un navigateur ne saurait refaire au caractère près (WebCrypto n'a pas de MD5, et le `trim` de
--      Postgres n'est pas celui de JavaScript). L'un des deux peut être nul, pas les deux.
--
-- LES REFUS DE LA FORME À NEUF, DANS L'ORDRE : ceux de la forme à huit — l'appelant qui n'est pas le cabinet du dossier de
-- l'accès, ou un accès qui n'existe pas (42501, les mêmes mots) ; aucun droit donné (22023, ses mots nommant les huit cases) ;
-- l'accès retiré entre la lecture et l'écriture (P0002) ; puis les gardes de `memberships`, dont celle-ci.
--
-- CE QU'ELLE NE CHANGE PAS : les policies (de `memberships` et de toute table) ; `gere_les_ventes`, `gere_la_banque`,
-- `gere_la_caisse` ; les gardes `garder_droit_ventes` et `garder_droit_caisse` ; les Edge Functions (`create-client-access`
-- insère un accès sans case : la garde le laisse passer) ; les écrans (`CASE_DOSSIER_PREVUE`, src/lib/caseDossier.ts,
-- baissé jusqu'à B6b).
--
-- CE QU'ELLE SUPPOSE, que sa garde de tête vérifie : B1 en base (sept cases, la forme à huit), au corps de production de
-- chaque fonction qu'elle remplace (l'empreinte md5, les retours chariot d'un collage écartés) ; la contrainte et le
-- déclencheur de la trace tels que B1 et P1T-Q2 les laissent ; l'expression de `texte_md5` ; aucun objet de cette
-- migration.
--
-- CE QUE LE TEXTE RETIRE : la contrainte du droit de la trace, aussitôt reposée avec un mot de plus (`drop constraint`
-- puis `add constraint` : PostgreSQL ne change pas l'expression d'un CHECK en place). Rien d'autre : ni donnée, ni objet ;
-- les `revoke` ne retirent que les droits que Postgres donne d'office. Ni barre oblique inverse, ni retour chariot. Le mot
-- `drop` retient l'outil : LE CABINET LA COLLE, dans une transaction, avec sa ligne d'historique. Son retour
-- (supabase/preparees/retour/20261204164100) retire la case, la forme à neuf, la garde, le prédicat, le doublon et la
-- colonne `deposant` : destructif, à accorder et à coller, et seulement après B6c défait.
--
-- RISQUES. Entre son collage et la levée de `CASE_DOSSIER_PREVUE` (B6b), l'onglet Accès d'aujourd'hui ne sait pas cocher
-- « Dossier » : un accès créé dans l'intervalle ne reçoit « Banque », « Caisse » ni « Achats » (23514, aux mots de la garde)
-- — d'où l'ordre ci-dessous. Une restauration d'une sauvegarde d'avant elle reposerait ses accès sans « Dossier » et ses
-- documents sous le super-administrateur : B6b l'enseigne à la restauration (la case vraie, `deposant` nul). Les essais qui
-- posent un accès « Banque », « Caisse » ou « Achats » le posent avec « Dossier » quand la colonne est là (rejoués sur la
-- copie avant et après elle).
--
-- L'ORDRE DE MISE EN PRODUCTION : collée le jour où B6b est prêt, puis `CASE_DOSSIER_PREVUE` levé dans le même commit que le
-- fichier rangé dans l'export ; l'essai caseDossier.sql, `supabase/essais/rls.sql` et les essais des droits rejoués ; les
-- trois contrôles de l'export. VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique.

-- ══ 0. La garde de tête ══════════
-- Elle refuse une seconde application ; une base sans B1 ; une case `droit_…` que cette migration ne connaît pas ; une
-- fonction remplacée qui ne serait plus celle de la production (son empreinte, et le nombre de ses formes) ; une contrainte,
-- un déclencheur de la trace ou une empreinte du texte lu qui ne seraient plus ceux qu'elle reprend.
do $garde$
declare
  v_attendue record;
  v_nombre integer;
  v_empreinte text;
  v_cases text;
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_dossier' and not a.attisdropped)
     or exists (select 1 from pg_attribute a where a.attrelid = 'public.documents_divers'::regclass and a.attname = 'deposant' and not a.attisdropped)
     or to_regprocedure('public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean)') is not null
     or to_regprocedure('public.lit_le_dossier(uuid)') is not null
     or to_regprocedure('public.doublon_au_depot(uuid, text, text)') is not null
     or to_regprocedure('public.garder_droit_dossier()') is not null then
    raise exception 'La migration case_dossier_de_l_acces est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_documents' and not a.attisdropped)
     or to_regprocedure('public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean)') is null then
    raise exception 'Les trois cases de B1 (migration trois_cases_de_l_acces) manquent : l''appliquer d''abord ; celle-ci reprend sa forme à huit de changer_droits_acces et sa trace.';
  end if;
  select string_agg(a.attname, ', ' order by a.attname) into v_cases from pg_attribute a
   where a.attrelid = 'public.memberships'::regclass and a.attnum > 0 and not a.attisdropped
     and left(a.attname, 6) = 'droit_'
     and a.attname not in ('droit_ventes', 'droit_banque', 'droit_caisse', 'droit_comptes', 'droit_achats', 'droit_frais', 'droit_documents');
  if v_cases is not null then
    raise exception 'memberships porte une case que cette migration ne connaît pas (%) : la reprendre pour la connaître (sa trace, changer_droits_acces) avant de l''appliquer.', v_cases;
  end if;
  for v_attendue in select * from (values
      ('is_super_admin', 'public.is_super_admin()', 1, 'a9159138778422a43ba8d8c21240c9bb'),
      ('admin_du_dossier', 'public.admin_du_dossier(uuid)', 1, '30e9b7246cb939741fe58f4ffc27adf4'),
      ('client_du_dossier', 'public.client_du_dossier(uuid,text)', 1, '2b6b1bab4ba86f9436001ece622d3bd0'),
      ('droits_sur_le_dossier', 'public.droits_sur_le_dossier(uuid)', 1, 'c10293ec56bcd08052c181d5b5394d9e'),
      ('changer_droits_acces', 'public.changer_droits_acces(uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean)', 4, 'd64571b37adc7f7417dcf6f24e96a67d'),
      ('changer_droits_acces', 'public.changer_droits_acces(uuid,boolean,boolean,boolean,boolean)', 4, 'e5b3fbd6e383e4c3eb8ea98e176714dc'),
      ('changer_droits_acces', 'public.changer_droits_acces(uuid,boolean,boolean,boolean)', 4, '60306b72769a1e99c495000a834a8d37'),
      ('changer_droits_acces', 'public.changer_droits_acces(uuid,boolean,boolean)', 4, '445fd8ef652f8671271cacaa51b3af30'),
      ('tracer_les_droits', 'public.tracer_les_droits()', 1, '2e86432a422c1d5d0371bb769e6053f1')
    ) as t(nom, signature, formes, empreinte) loop
    select count(*) into v_nombre from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v_attendue.nom;
    select md5(replace(p.prosrc, chr(13), '')) into v_empreinte from pg_proc p
     where p.oid = to_regprocedure(v_attendue.signature);
    if v_nombre <> v_attendue.formes or v_empreinte is distinct from v_attendue.empreinte then
      raise exception 'La fonction % n''est plus celle que la production porte (empreinte attendue %…) : la relire avant d''appliquer cette migration.',
        v_attendue.signature, left(v_attendue.empreinte, 8);
    end if;
  end loop;
  select pg_get_constraintdef(c.oid) into v_cases from pg_constraint c
   where c.conrelid = 'public.trace_des_droits'::regclass and c.conname = 'trace_des_droits_droit';
  if v_cases is distinct from 'CHECK ((droit = ANY (ARRAY[''ventes''::text, ''banque''::text, ''caisse''::text, ''comptes''::text, ''achats''::text, ''frais''::text, ''documents''::text, ''acces''::text])))' then
    raise exception 'La contrainte du droit de la trace (trace_des_droits_droit) n''est plus celle que B1 et P1T-Q2 laissent (%) : la relire avant d''appliquer cette migration, qui la repose avec un mot de plus.', v_cases;
  end if;
  select string_agg(a.attname, ', ' order by k.rang) into v_cases
    from pg_trigger t
    cross join lateral unnest(t.tgattr::int2[]) with ordinality as k(numero, rang)
    join pg_attribute a on a.attrelid = t.tgrelid and a.attnum = k.numero
   where t.tgrelid = 'public.memberships'::regclass and t.tgname = 'memberships_trace_des_droits'
     and t.tgfoid = 'public.tracer_les_droits()'::regprocedure;
  if v_cases is distinct from 'droit_ventes, droit_banque, droit_caisse, droit_comptes, droit_achats, droit_frais, droit_documents, dossier_id, user_id, id' then
    raise exception 'Le déclencheur memberships_trace_des_droits ne nomme plus les colonnes que B1 lui donne (%) : le relire avant d''appliquer cette migration.', coalesce(v_cases, 'absent');
  end if;
  select md5(pg_get_expr(d.adbin, d.adrelid)) into v_empreinte
    from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attrelid = 'public.piece_textes_ocr'::regclass and a.attname = 'texte_md5' and a.attgenerated = 's';
  if v_empreinte is distinct from '6acd2df98601e6a9482c6a2005f9b9b8' then
    raise exception 'L''empreinte du texte lu (piece_textes_ocr.texte_md5) n''est plus calculée comme doublon_au_depot la recalcule : la relire avant d''appliquer cette migration.';
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.pieces'::regclass and a.attname = 'storage_hash' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.documents_divers'::regclass and a.attname = 'storage_hash' and not a.attisdropped) then
    raise exception 'L''empreinte d''un fichier (storage_hash) manque sur pieces ou documents_divers : doublon_au_depot la lit.';
  end if;
end
$garde$;

-- ══ 1. La case « Dossier » d'un accès ══════════
-- Vraie sur chaque accès d'aujourd'hui (B6-Q8), fausse par défaut ensuite (B6-Q3) : la colonne s'ajoute VRAIE (sa valeur
-- d'ajout, que Postgres donne aux lignes existantes sans les réécrire), puis son défaut passe à FAUX pour les accès à venir.
alter table public.memberships add column droit_dossier boolean not null default true;
alter table public.memberships alter column droit_dossier set default false;

comment on column public.memberships.droit_dossier is
  'Le droit « Dossier » de cet accès : tout le dossier en lecture — les pièces de chacun, leurs fichiers et leur texte lu, le fil des précisions, les documents administratifs, les cotisations, les repères annuels, les informations du dossier (étape B6). Sans lui, ses propres dépôts seulement, une fois B6c appliquée ; « Banque », « Caisse » et « Achats » l''exigent (garder_droit_dossier). Posé par le cabinet par changer_droits_acces, faux par défaut ; vrai sur les accès ouverts avant lui (B6-Q8).';

-- ══ 2. Lire les droits de l'appelant : un mot, une clé, un prédicat ══════════
-- Le corps de B1 (trois_cases_de_l_acces), au caractère près, plus le mot « dossier ». Tout autre mot, ou aucun, rend
-- toujours faux.
create or replace function public.client_du_dossier(p_dossier_id uuid, p_droit text) returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1
    from public.memberships m
    where m.dossier_id = p_dossier_id
      and m.user_id = auth.uid()
      and case p_droit
            when 'membre' then true
            when 'ventes' then m.droit_ventes
            when 'banque' then m.droit_banque
            when 'caisse' then m.droit_caisse
            when 'comptes' then m.droit_comptes
            when 'achats' then m.droit_achats
            when 'frais' then m.droit_frais
            when 'documents' then m.droit_documents
            when 'dossier' then m.droit_dossier
            else false
          end
  )
$$;

comment on function public.client_du_dossier(uuid, text) is
  'Vrai si l''appelant a un accès à ce dossier qui porte ce droit (« ventes », « banque », « caisse », « comptes », « achats », « frais », « documents », « dossier », ou « membre » pour un accès quelconque) ; tout autre mot rend faux. Ne lit que memberships.';

-- Le corps de B1, au caractère près, plus une clé : le cabinet du dossier, ou un accès qui porte la case (le patron de
-- « comptes »).
create or replace function public.droits_sur_le_dossier(p_dossier_id uuid) returns jsonb
  language sql
  stable
  security definer
  set search_path = public
as $$
  select jsonb_build_object(
    'cabinet', public.admin_du_dossier(p_dossier_id),
    'membre', public.client_du_dossier(p_dossier_id, 'membre'),
    'ventes', public.gere_les_ventes(p_dossier_id),
    'banque', public.gere_la_banque(p_dossier_id),
    'caisse', public.gere_la_caisse(p_dossier_id),
    'comptes', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'comptes'),
    'achats', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'achats'),
    'frais', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'frais'),
    'documents', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'documents'),
    'dossier', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'dossier')
  )
$$;

comment on function public.droits_sur_le_dossier(uuid) is
  'Les droits de l''appelant sur ce dossier : {cabinet, membre, ventes, banque, caisse, comptes, achats, frais, documents, dossier}. N''écrit rien.';

-- Le prédicat de lecture du dossier entier, que B6c donnera aux policies de lecture à la place de la branche « membre ».
create function public.lit_le_dossier(p_dossier_id uuid) returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'dossier')
$$;

comment on function public.lit_le_dossier(uuid) is
  'Vrai si l''appelant lit tout ce dossier : son cabinet (super-administrateur compris), ou un accès client qui porte « Dossier » (étape B6). Préparé pour B6c : aucune policy ne le lit encore. N''écrit rien.';

-- ══ 3. Changer les droits d'un accès : la forme à neuf ══════════
-- Le corps de la forme à huit (B1), plus la case : les mêmes refus dans le même ordre, les mots de 22023 nommant les huit
-- cases. UN DROIT NUL EST UN DROIT INCHANGÉ. Elle n'écrit que les huit colonnes, et rend l'accès tel que l'écriture l'a
-- laissé ; les gardes parlent après elle. Écrite AVANT les formes à huit, cinq, quatre et trois, qui l'appellent.
create function public.changer_droits_acces(p_membership_id uuid, p_ventes boolean, p_banque boolean, p_caisse boolean,
  p_comptes boolean, p_achats boolean, p_frais boolean, p_documents boolean, p_dossier boolean)
  returns public.memberships
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_dossier uuid;
  v_acces public.memberships;
begin
  select m.dossier_id into v_dossier from public.memberships m where m.id = p_membership_id;
  if v_dossier is null or not public.admin_du_dossier(v_dossier) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if p_ventes is null and p_banque is null and p_caisse is null and p_comptes is null
     and p_achats is null and p_frais is null and p_documents is null and p_dossier is null then
    raise exception 'Aucun droit à changer : précise « Ventes », « Banque », « Caisse », « Comptes », « Achats », « Notes de frais », « Documents » ou « Dossier ».' using errcode = '22023';
  end if;
  update public.memberships m
     set droit_ventes = coalesce(p_ventes, m.droit_ventes),
         droit_banque = coalesce(p_banque, m.droit_banque),
         droit_caisse = coalesce(p_caisse, m.droit_caisse),
         droit_comptes = coalesce(p_comptes, m.droit_comptes),
         droit_achats = coalesce(p_achats, m.droit_achats),
         droit_frais = coalesce(p_frais, m.droit_frais),
         droit_documents = coalesce(p_documents, m.droit_documents),
         droit_dossier = coalesce(p_dossier, m.droit_dossier)
   where m.id = p_membership_id and m.dossier_id = v_dossier
  returning m.* into v_acces;
  if not found then
    raise exception 'Cet accès vient d''être retiré : il n''a plus de droits à changer.' using errcode = 'P0002';
  end if;
  return v_acces;
end;
$$;

comment on function public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) is
  'Change les droits « Ventes », « Banque », « Caisse », « Comptes », « Achats », « Notes de frais », « Documents » et « Dossier » d''un accès client — un droit nul reste tel quel. Réservée au cabinet du dossier de l''accès (42501, aussi pour un accès qui n''existe pas) ; n''écrit que ces huit colonnes ; rend l''accès tel que l''écriture l''a laissé ; « Banque », « Caisse » ou « Achats » sans « Dossier » se refuse (garder_droit_dossier, 23514) (espace client, étape B6a).';

-- Les formes à huit, cinq, quatre et trois : un appel direct de la forme à neuf, les cases qu'elles ne nomment pas nulles
-- donc inchangées ; leurs refus sont ceux de la forme à neuf.
create or replace function public.changer_droits_acces(p_membership_id uuid, p_ventes boolean, p_banque boolean, p_caisse boolean,
  p_comptes boolean, p_achats boolean, p_frais boolean, p_documents boolean)
  returns public.memberships
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  return public.changer_droits_acces(p_membership_id, p_ventes, p_banque, p_caisse, p_comptes, p_achats, p_frais, p_documents,
    null::boolean);
end;
$$;

comment on function public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean) is
  'La forme à huit paramètres de changer_droits_acces : « Dossier » inchangé — un appel de la forme à neuf, qui seule écrit memberships (étape B6a).';

create or replace function public.changer_droits_acces(p_membership_id uuid, p_ventes boolean, p_banque boolean, p_caisse boolean,
  p_comptes boolean)
  returns public.memberships
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  return public.changer_droits_acces(p_membership_id, p_ventes, p_banque, p_caisse, p_comptes, null::boolean, null::boolean,
    null::boolean, null::boolean);
end;
$$;

comment on function public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean) is
  'La forme à cinq paramètres de changer_droits_acces : « Achats », « Notes de frais », « Documents » et « Dossier » inchangés — un appel de la forme à neuf, qui seule écrit memberships (étape B6a).';

create or replace function public.changer_droits_acces(p_membership_id uuid, p_ventes boolean, p_banque boolean, p_caisse boolean)
  returns public.memberships
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  return public.changer_droits_acces(p_membership_id, p_ventes, p_banque, p_caisse, null::boolean,
    null::boolean, null::boolean, null::boolean, null::boolean);
end;
$$;

comment on function public.changer_droits_acces(uuid, boolean, boolean, boolean) is
  'La forme à quatre paramètres de changer_droits_acces : « Comptes », « Achats », « Notes de frais », « Documents » et « Dossier » inchangés — un appel de la forme à neuf, qui seule écrit memberships (étape B6a).';

create or replace function public.changer_droits_acces(p_membership_id uuid, p_ventes boolean, p_banque boolean)
  returns public.memberships
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  return public.changer_droits_acces(p_membership_id, p_ventes, p_banque, null::boolean, null::boolean,
    null::boolean, null::boolean, null::boolean, null::boolean);
end;
$$;

comment on function public.changer_droits_acces(uuid, boolean, boolean) is
  'La forme à trois paramètres de changer_droits_acces : « Caisse », « Comptes », « Achats », « Notes de frais », « Documents » et « Dossier » inchangés — un appel de la forme à neuf, qui seule écrit memberships (étape B6a).';

-- ══ 4. La trace des droits connaît la case ══════════
-- La contrainte du droit, reposée avec « dossier » (après « documents », « acces » restant le mot de P1T-Q2) ; la fonction du
-- déclencheur de B1 au caractère près, plus la case ; son déclencheur nomme la colonne. Les droits d'exécution de la
-- fonction restent ceux de P1-trace (aucun rôle de l'API) : `create or replace` les garde. Les accès d'aujourd'hui, dont la
-- case est déjà vraie, n'ont aucune ligne de trace : personne ne l'a cochée.
alter table public.trace_des_droits drop constraint trace_des_droits_droit;
alter table public.trace_des_droits add constraint trace_des_droits_droit
  check (droit = any (array['ventes', 'banque', 'caisse', 'comptes', 'achats', 'frais', 'documents', 'dossier', 'acces']));

create or replace function public.tracer_les_droits() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auteur uuid := auth.uid();
  v_droits constant text[] := array['ventes', 'banque', 'caisse', 'comptes', 'achats', 'frais', 'documents', 'dossier'];
  v_avant boolean[];
  v_apres boolean[];
  i integer;
begin
  -- La restauration : le super-administrateur réinsère un accès tel qu'il a été, puis sa trace. Sa mise à jour et son
  -- retrait d'un accès, si.
  if tg_op = 'INSERT' and public.is_super_admin() then
    return null;
  end if;
  -- Le retrait d'un accès par la suppression de son dossier : le dossier n'est déjà plus là, sa trace part avec lui.
  if tg_op = 'DELETE' and not exists (select 1 from public.dossiers d where d.id = old.dossier_id) then
    return null;
  end if;
  if tg_op <> 'INSERT' then
    v_avant := array[old.droit_ventes, old.droit_banque, old.droit_caisse, old.droit_comptes,
      old.droit_achats, old.droit_frais, old.droit_documents, old.droit_dossier];
  end if;
  if tg_op <> 'DELETE' then
    v_apres := array[new.droit_ventes, new.droit_banque, new.droit_caisse, new.droit_comptes,
      new.droit_achats, new.droit_frais, new.droit_documents, new.droit_dossier];
  end if;
  if tg_op = 'UPDATE' and new.id = old.id and new.dossier_id = old.dossier_id and new.user_id = old.user_id then
    -- Le même accès : une ligne par case qui change.
    perform set_config('jd.trace_des_droits', new.id::text, true);
    for i in 1 .. 8 loop
      if v_avant[i] is distinct from v_apres[i] then
        insert into public.trace_des_droits (dossier_id, acces_id, client_id, droit, coche, geste, auteur_id)
        values (new.dossier_id, new.id, new.user_id, v_droits[i], v_apres[i], 'changement', v_auteur);
      end if;
    end loop;
  else
    -- Un accès qui part (retiré, ou emporté vers un autre dossier ou un autre compte) : ses cases cochées, en « retrait ».
    if tg_op <> 'INSERT' then
      perform set_config('jd.trace_des_droits', old.id::text, true);
      for i in 1 .. 8 loop
        if v_avant[i] then
          insert into public.trace_des_droits (dossier_id, acces_id, client_id, droit, coche, geste, auteur_id)
          values (old.dossier_id, old.id, old.user_id, v_droits[i], false, 'retrait', v_auteur);
        end if;
      end loop;
    end if;
    -- Un accès qui arrive (inséré, ou emporté depuis un autre dossier ou un autre compte) : ses cases cochées, en « creation ».
    if tg_op <> 'DELETE' then
      perform set_config('jd.trace_des_droits', new.id::text, true);
      for i in 1 .. 8 loop
        if v_apres[i] then
          insert into public.trace_des_droits (dossier_id, acces_id, client_id, droit, coche, geste, auteur_id)
          values (new.dossier_id, new.id, new.user_id, v_droits[i], true, 'creation', v_auteur);
        end if;
      end loop;
    end if;
  end if;
  perform set_config('jd.trace_des_droits', '', true);
  return null;
end
$$;

create or replace trigger memberships_trace_des_droits
  after insert or update of droit_ventes, droit_banque, droit_caisse, droit_comptes,
    droit_achats, droit_frais, droit_documents, droit_dossier,
    dossier_id, user_id, id or delete on public.memberships
  for each row execute function public.tracer_les_droits();

comment on table public.trace_des_droits is
  'La trace des droits « Ventes », « Banque », « Caisse », « Comptes », « Achats », « Notes de frais », « Documents » et « Dossier » des accès client d''un dossier : qui a coché ou décoché quelle case, et quand (étape P1-trace). Écrite par le déclencheur tracer_les_droits seul, réinsérée par la restauration du super-administrateur ; ne se modifie ni ne se supprime hors de la cascade de son dossier. Lue par le cabinet du dossier ; le client n''en voit rien.';

-- ══ 5. La garde de la case ══════════
-- APRÈS l'insertion et la mise à jour des quatre cases qu'elle met en rapport : « Banque », « Caisse » et « Achats »
-- exigent « Dossier » sur le même accès (B6-Q2). Seul ce qui ARRIVE se juge — le patron de garder_droit_caisse : décocher
-- l'une des trois, ou écrire un accès qui porte « Dossier », passe ; un accès sans « Dossier » qui porte déjà l'une d'elles
-- (la restauration d'une sauvegarde d'avant cette migration) peut encore les perdre.
create function public.garder_droit_dossier() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.droit_dossier or not (new.droit_banque or new.droit_caisse or new.droit_achats) then
    return null;
  end if;
  -- Une mise à jour d'un accès qui ne portait déjà pas « Dossier », sans qu'aucune des trois cases n'y arrive : rien n'arrive.
  if tg_op = 'UPDATE' and not old.droit_dossier
     and (old.droit_banque or not new.droit_banque)
     and (old.droit_caisse or not new.droit_caisse)
     and (old.droit_achats or not new.droit_achats) then
    return null;
  end if;
  -- La restauration : le super-administrateur réinsère un accès tel qu'il a été, ses cases comprises. Sa mise à jour, non.
  if tg_op = 'INSERT' and public.is_super_admin() then
    return null;
  end if;
  raise exception 'Les droits « Banque », « Caisse » et « Achats » supposent le droit « Dossier » sur le même accès : leurs écrans lisent les pièces de tout le dossier.'
    using errcode = '23514';
end
$$;

comment on function public.garder_droit_dossier() is
  'Les droits « Banque », « Caisse » et « Achats » ne se portent que sur un accès qui porte « Dossier » (étape B6a ; B6-Q2) : l''un d''eux coché ou porté à l''insertion sans « Dossier », ou « Dossier » décoché sous l''un d''eux, se refuse (23514), pour tout auteur ; seule l''insertion du super-administrateur passe (la restauration). Après la RLS, aux droits du propriétaire ; aucun rôle de l''API ne l''exécute.';

create trigger memberships_droit_dossier
  after insert or update of droit_dossier, droit_banque, droit_caisse, droit_achats on public.memberships
  for each row execute function public.garder_droit_dossier();

-- ══ 6. Le déposant d'un document ══════════
-- Nul pour l'historique (la colonne s'ajoute sans valeur), le compte de la session ensuite (nul sous la clé du service).
alter table public.documents_divers add column deposant uuid;
alter table public.documents_divers alter column deposant set default auth.uid();

comment on column public.documents_divers.deposant is
  'Le compte qui a déposé ce document : celui de la session à l''insertion (auth.uid()), nul pour les documents d''avant l''étape B6a et pour ceux qu''une Edge Function dépose sous la clé du service. Sans clé étrangère. B6c y lira les dépôts d''un accès sans « Dossier ».';

create index documents_divers_dossier_deposant_idx on public.documents_divers (dossier_id, deposant);

-- ══ 7. Le doublon au dépôt ══════════
-- Un booléen et rien d'autre : le fichier (son SHA-256 en hexadécimal minuscule, celui de hashFichier) est-il déjà une pièce
-- ou un document du dossier, ou le texte lu celui d'une pièce ou d'un document du dossier ? L'accès vérifié avant toute
-- lecture (le cabinet du dossier, ou tout accès client) ; l'empreinte du texte refaite par l'expression même de la colonne
-- générée (la classe `[[:space:]]` est celle des blancs que son expression écrit en abrégé) ; un texte sans caractère
-- visible ne se compare à rien.
create function public.doublon_au_depot(p_dossier_id uuid, p_empreinte_fichier text, p_texte_lu text) returns boolean
  language plpgsql
  stable
  security definer
  set search_path = public
as $$
declare
  v_empreinte_texte text;
begin
  if p_dossier_id is null or not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'membre')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if p_empreinte_fichier is not null and p_empreinte_fichier !~ '^[0-9a-f]{64}$' then
    raise exception 'L''empreinte du fichier n''est pas un SHA-256 en hexadécimal minuscule.' using errcode = '22023';
  end if;
  if p_texte_lu ~ '[^[:space:]]' then
    v_empreinte_texte := md5(regexp_replace(trim(p_texte_lu), '[[:space:]]+', ' ', 'g'));
  end if;
  if p_empreinte_fichier is null and v_empreinte_texte is null then
    raise exception 'Rien à comparer : ni l''empreinte du fichier, ni un texte lu.' using errcode = '22023';
  end if;
  return exists (select 1 from public.pieces p where p.dossier_id = p_dossier_id and p.storage_hash = p_empreinte_fichier)
      or exists (select 1 from public.documents_divers d where d.dossier_id = p_dossier_id and d.storage_hash = p_empreinte_fichier)
      or exists (select 1 from public.piece_textes_ocr t where t.dossier_id = p_dossier_id and t.texte_md5 = v_empreinte_texte);
end;
$$;

comment on function public.doublon_au_depot(uuid, text, text) is
  'Vrai si ce fichier (son SHA-256) est déjà une pièce ou un document de ce dossier, ou si ce texte lu est celui d''une pièce ou d''un document du dossier (l''empreinte de piece_textes_ocr.texte_md5, refaite en base) ; l''un des deux peut être nul, pas les deux (22023). Réservée au cabinet du dossier et à ses accès client (42501). Ne rend qu''un booléen : le doublon qu''un accès sans « Dossier » ne voit plus en lisant (étape B6a). N''écrit rien.';

-- ══ 8. Les droits d'exécution ══════════
revoke execute on function public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;
revoke execute on function public.lit_le_dossier(uuid) from public, anon;
grant execute on function public.lit_le_dossier(uuid) to authenticated;
revoke execute on function public.doublon_au_depot(uuid, text, text) from public, anon;
grant execute on function public.doublon_au_depot(uuid, text, text) to authenticated;
revoke execute on function public.garder_droit_dossier() from public, anon, authenticated;
