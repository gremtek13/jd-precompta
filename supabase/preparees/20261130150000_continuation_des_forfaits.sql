-- L'AVENANT DIT CE QUE CHACUN DE SES FORFAITS CONTINUE (ligne 47, LM7 ; LM7RR-Q1 (A), sur la recommandation, en autonomie,
-- à la demande du cabinet du 30/11/2026) — PRÉPARÉE, PAS APPLIQUÉE. Après `honoraires_factures` (LM7, en production depuis
-- le 12/11/2026) et `un_jour_de_forfait_pour_toute_la_chaine` (LM7R-Q1, en production depuis le 29/11/2026, 268), dont elle
-- remplace la garde des liens. Le récit : HISTORIQUE.md, « 30/11/2026 — LM7RR-Q1 ».
--
-- LE DÉFAUT, ÉTABLI À LA RELECTURE ADVERSE DU 30/11/2026 ET CONSTATÉ SUR UNE RÉPLIQUE PORTÉE À 272. Depuis 268, d'une version
-- à l'autre d'une lettre, TOUT forfait actif qui couvre un jour bloque, quelle que soit la ligne : une ligne de forfait n'a
-- pas d'identité d'une version à l'autre. Un avenant qui AJOUTE une mission au forfait — la paie mensuelle à côté de la
-- tenue trimestrielle, déjà facturée à échoir pour le trimestre — ne peut donc pas la facturer sur la période que la tenue
-- couvre : la paie de mai se refuse, « déjà facturée ». L'écran fait de même (src/lib/honorairesAFacturer.ts).
--
-- CE QU'ELLE FAIT. L'avenant DÉCLARE, pour chacun de ses forfaits, ce qu'il continue : une clé de la ligne d'honoraires,
-- `continue` — le rang (1 pour la première) de la ligne de forfait de la version qu'il remplace, ou nulle : une mission
-- NEUVE, qui ne continue aucun de ses forfaits ; absente, rien n'est déclaré. La déclaration est une valeur de la lettre :
-- réécrite avec le brouillon, FIGÉE à la proposition comme le reste de ses honoraires, scellée par son empreinte (la
-- garde de LM4 et `empreinte_de_la_lettre`, inchangées). Puis, d'une version à l'autre d'une même lettre, deux forfaits
-- se comparent (un jour ne se facture qu'une fois pour eux deux) SAUF quand les déclarations PROUVENT qu'ils sont deux
-- missions différentes (`forfaits_relies`) :
--   1. de la plus récente, on remonte par les continuations déclarées jusqu'à la version de l'autre : on y arrive sur une
--      autre ligne que la sienne — deux lignes d'une même version restent indépendantes, comme hier ;
--   2. ou l'on rencontre une mission neuve, déclarée dans la version qui suit immédiatement celle de l'autre : elle n'est
--      aucune de ses missions ; déclarée plus bas, elle n'est pas non plus une mission qu'une ligne de la version qu'elle
--      remplace CONTINUE, de proche en proche, jusqu'à l'autre — une mission que cette version ne continue pas a pu être
--      reprise par la neuve : elles se comparent.
-- Rien de déclaré sur le chemin (une ligne d'avant cette migration, ou laissée telle quelle par le cabinet), ou deux
-- versions sur deux branches de la chaîne (une version résiliée puis remplacée de nouveau) : rien n'est prouvé, elles se
-- comparent comme depuis 268. AUCUNE double facturation ne s'ouvre donc rétroactivement : seul un avenant écrit après
-- elle, qui déclare, libère. La même ligne de la même lettre, la tâche et son livrable, l'avoir qui crédite en entier, le
-- verrou par client : inchangés.
--
-- La garde de la lettre (`garder_continuation_des_forfaits`, un déclencheur de plus, rangé APRÈS `lettres_de_mission_gardes`
-- qui juge d'abord la version, sa lettre remplacée, son gel) : une lettre qui ne remplace aucune version ne déclare rien ;
-- le rang continué est un FORFAIT de la lettre que la version remplace, dans son dossier. La forme de la clé (un entier de
-- 1 à 50, ou nul ; sur un forfait seulement) : `honoraires_valides`, la contrainte de la table, remplacée.
--
-- CE QUI A ÉTÉ CHOISI, ET POURQUOI :
--   - la clé dans la ligne d'honoraires plutôt qu'une colonne de la lettre : les honoraires se réécrivent avec le brouillon,
--     se figent à la proposition, entrent dans l'empreinte et dans la sauvegarde tels qu'ils sont — rien d'autre à changer
--     que leur forme ; une colonne demandait de remplacer la garde de LM4, la fonction du brouillon et l'empreinte. Le
--     client n'en apprend rien : les lettres du client (LM6, préparée) rendent leurs honoraires sans elle ;
--   - « prouvé différent, sinon comparé » plutôt que « relié, sinon libre » : une ligne sans déclaration, une mission
--     retirée par un avenant puis reprise par un autre, deux branches restent du côté qui refuse ;
--   - le rang de la version REMPLACÉE seulement (ce qu'une version déclare, elle le dit de celle qu'elle remplace) ;
--     plusieurs forfaits d'un avenant peuvent continuer la même ligne (une mission scindée) ; une mission qui en réunit
--     deux se laisse sans déclaration (comparée à tout, comme hier).
-- ÉCARTÉS : la règle de 268 gardée telle quelle (la mission ajoutée ne se facture pas sur une période déjà facturée) ; une
-- déclaration posée APRÈS la proposition (la version est figée : C. civ., art. 1193, un contrat ne se modifie que du
-- consentement des parties — LM7RR-Q2) ; une lecture des versions d'avant comme des missions neuves (elle ouvrirait la
-- double facturation qu'empêche 268) ; une continuation de plusieurs lignes (une mission réunie reste comparée à tout).
--
-- SOURCES. Décret n° 2012-432 du 30 mars 2012, art. 151 (le contrat écrit qui définit la mission, dont l'avenant est une
-- version) et art. 158 (les honoraires libres, que la lettre fige) ; C. civ., art. 1193 ; CGI, art. 289, et ann. II, art.
-- 242 nonies A (une prestation se facture une fois, sa facture dit sa période). Aucune norme AFNOR.
--
-- PAR L'OUTIL (`apply_migration`) : rien ne se détruit ni ne se retire — deux fonctions se remplacent (`create or replace`,
-- leurs droits gardés), deux fonctions et un déclencheur s'ajoutent. Son retour : supabase/preparees/retour/20261130150100_
-- retour_continuation_des_forfaits.sql (à coller ; il se refuse tant qu'une lettre déclare une continuation). Son essai :
-- supabase/essais/honorairesDeLaChaine.sql (réplique seulement), puis honorairesFactures.sql, honorairesRestaures.sql,
-- depotDesHonoraires.sql, lettresDeMission.sql, lettresDuClient.sql (avec LM6) et rls.sql. L'application la suit par
-- `CONTINUATION_DES_FORFAITS_PREVUE` (src/lib/lettresDeMission.ts), baissé : l'avenant n'offre le choix, et « À facturer »
-- ne compare selon lui, qu'une fois ce fichier dans supabase/schema/.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if to_regclass('public.honoraires_factures') is null or to_regclass('public.lettres_de_mission') is null
     or to_regprocedure('public.garder_honoraires_factures()') is null or to_regprocedure('public.honoraires_valides(jsonb)') is null
     or to_regprocedure('public.racine_de_la_lettre(uuid)') is null
     or to_regprocedure('public.facture_creditee_en_entier(uuid)') is null then
    raise exception 'Les lettres de mission (LM4) et les factures d''honoraires (LM7) ne sont pas en base : cette migration les suppose.';
  end if;
  if to_regprocedure('public.forfaits_relies(uuid, integer, uuid, integer)') is not null
     or to_regprocedure('public.garder_continuation_des_forfaits()') is not null then
    raise exception 'La continuation des forfaits est déjà en base : la migration a déjà été appliquée.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.garder_honoraires_factures()'::regprocedure) is distinct from '55c6c5f76b737f9d84d896043390b095' then
    raise exception 'garder_honoraires_factures n''est pas le corps de LM7R-Q1 (un_jour_de_forfait_pour_toute_la_chaine, 268) : refaire cette migration sur le corps en production.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.honoraires_valides(jsonb)'::regprocedure) is distinct from '01934c5a721fb0efd5e3fe701e32fa84' then
    raise exception 'honoraires_valides n''est pas le corps de LM4 (lettres_de_mission) : refaire cette migration sur le corps en production.';
  end if;
end
$garde$;

-- ══ 1. La forme d'une ligne d'honoraires : la clé `continue`, sur un forfait seulement ══════════
-- Le corps de LM4, et la clé de plus : un entier de 1 à 50 (le rang continué), ou nulle (une mission neuve) ; absente,
-- rien de déclaré. Plus permissive que le corps d'hier pour la seule clé neuve : une lettre déjà écrite y répond encore.
create or replace function public.honoraires_valides(p jsonb) returns boolean
language sql immutable set search_path = public
as $$ select case when jsonb_typeof(p) is distinct from 'array' then false
                  else jsonb_array_length(p) <= 50
                       and not exists (select 1 from jsonb_array_elements(p) e
                                        where case when jsonb_typeof(e) <> 'object' then true
                                                   when exists (select 1 from jsonb_object_keys(e) k
                                                                 where k not in ('forme', 'libelle', 'montant_ht', 'periodicite', 'livrable', 'continue')) then true
                                                   when jsonb_typeof(e -> 'libelle') is distinct from 'string'
                                                        or btrim(e ->> 'libelle', E' \t\n\r') = '' or length(e ->> 'libelle') > 300 then true
                                                   when jsonb_typeof(e -> 'montant_ht') is distinct from 'number' then true
                                                   when (e ->> 'montant_ht')::numeric <= 0 or (e ->> 'montant_ht')::numeric > 999999999.99
                                                        or (e ->> 'montant_ht')::numeric <> round((e ->> 'montant_ht')::numeric, 2) then true
                                                   when jsonb_typeof(e -> 'forme') is distinct from 'string' then true
                                                   when e ->> 'forme' = 'forfait' then
                                                        jsonb_typeof(e -> 'periodicite') is distinct from 'string'
                                                        or (e ->> 'periodicite') not in ('mois', 'trimestre', 'annee') or e ? 'livrable'
                                                        or case when not e ? 'continue' or jsonb_typeof(e -> 'continue') = 'null' then false
                                                                when jsonb_typeof(e -> 'continue') <> 'number'
                                                                     or (e ->> 'continue') !~ '^[1-9][0-9]?$' then true
                                                                else (e ->> 'continue')::integer > 50
                                                           end
                                                   when e ->> 'forme' = 'tache' then
                                                        jsonb_typeof(e -> 'livrable') is distinct from 'string'
                                                        or (e ->> 'livrable') not in ('declaration_2035', 'declaration_tva', 'bilan', 'autre')
                                                        or e ? 'periodicite' or e ? 'continue'
                                                   when e ->> 'forme' = 'temps' then e ? 'periodicite' or e ? 'livrable' or e ? 'continue'
                                                   else true
                                              end)
             end $$;

-- ══ 2. Ce qu'un forfait continue est un forfait de la version que sa lettre remplace ══════════
-- Aux droits de l'appelant, pour tout auteur (la fonction du brouillon, la restauration du super-administrateur, le
-- propriétaire). Rangée après `lettres_de_mission_gardes` (l'ordre des noms) : la version, sa lettre remplacée — une lettre
-- proposée de son dossier, pour le même client — et son gel sont jugés d'abord. La lettre remplacée est figée : ce qui
-- est jugé ici à l'écriture du brouillon le reste.
create function public.garder_continuation_des_forfaits() returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_remplacee jsonb;
  v_rang integer;
begin
  if not exists (select 1 from jsonb_array_elements(new.honoraires) e where jsonb_typeof(e) = 'object' and e ? 'continue') then
    return new;
  end if;
  if new.remplace_id is null then
    raise exception 'Seul le forfait d''une nouvelle version dit ce qu''il continue : cette lettre n''en remplace aucune.'
      using errcode = '23514';
  end if;
  select l.honoraires into v_remplacee from public.lettres_de_mission l
   where l.id = new.remplace_id and l.dossier_id = new.dossier_id;
  if not found then
    raise exception 'Un forfait continue un forfait de la lettre que sa version remplace, dans son dossier.' using errcode = '23514';
  end if;
  -- La forme de chaque valeur est celle de la contrainte, jugée après ce déclencheur : seules les valeurs qu'elle admet se
  -- lisent ici, les autres y seront refusées.
  for v_rang in select case when (e ->> 'continue') ~ '^[1-9][0-9]?$' then (e ->> 'continue')::integer end
                  from jsonb_array_elements(new.honoraires) e
                 where jsonb_typeof(e) = 'object' and jsonb_typeof(e -> 'continue') = 'number' loop
    if v_rang is not null and (v_remplacee -> (v_rang - 1)) ->> 'forme' is distinct from 'forfait' then
      raise exception 'Un forfait continue un forfait de la lettre que sa version remplace, dans son dossier.' using errcode = '23514';
    end if;
  end loop;
  return new;
end
$$;
create trigger lettres_de_mission_suite_des_forfaits
  before insert or update of honoraires on public.lettres_de_mission
  for each row execute function public.garder_continuation_des_forfaits();

-- ══ 3. Deux forfaits de deux versions d'une même lettre : rien ne prouve-t-il qu'ils sont deux missions ? ══════════
-- Vrai : ils se comparent (un jour ne se facture qu'une fois pour eux deux) ; faux : les déclarations prouvent deux
-- missions différentes (l'en-tête, points 1 et 2). Aux droits de l'appelant, comme `racine_de_la_lettre` : la garde des
-- liens l'appelle, sous la fonction qui facture ou la restauration du super-administrateur ; ce qu'une session ne lit pas,
-- elle ne le voit pas (vrai, le côté qui refuse). Deux lettres dont aucune ne remplace l'autre de proche en proche (deux
-- branches, une même lettre, deux chaînes) : vrai, comme depuis 268 — la garde ne l'appelle que dans une même chaîne.
create function public.forfaits_relies(p_lettre uuid, p_ligne integer, p_autre_lettre uuid, p_autre_ligne integer)
returns boolean
language plpgsql
stable
set search_path = public
as $$
declare
  v_haut uuid;
  v_ligne_haut integer;
  v_version uuid;
  v_ligne integer;
  v_remplace uuid;
  v_suite jsonb;
  v_rang integer;
  v_pas integer := 0;
  w_version uuid;
  w_ligne integer;
  w_remplace uuid;
  w_suite jsonb;
  w_pas integer;
begin
  -- 1. Laquelle des deux versions remplace l'autre, de proche en proche ?
  if exists (with recursive haut(id, remplace_id, n) as (
               select l.id, l.remplace_id, 0 from public.lettres_de_mission l where l.id = p_autre_lettre
               union all
               select l.id, l.remplace_id, h.n + 1 from public.lettres_de_mission l join haut h on l.id = h.remplace_id where h.n < 1000)
             select 1 from haut where haut.id = p_lettre and haut.n > 0) then
    v_haut := p_lettre; v_ligne_haut := p_ligne; v_version := p_autre_lettre; v_ligne := p_autre_ligne;
  elsif exists (with recursive haut(id, remplace_id, n) as (
                  select l.id, l.remplace_id, 0 from public.lettres_de_mission l where l.id = p_lettre
                  union all
                  select l.id, l.remplace_id, h.n + 1 from public.lettres_de_mission l join haut h on l.id = h.remplace_id where h.n < 1000)
                select 1 from haut where haut.id = p_autre_lettre and haut.n > 0) then
    v_haut := p_autre_lettre; v_ligne_haut := p_autre_ligne; v_version := p_lettre; v_ligne := p_ligne;
  else
    return true;
  end if;
  -- 2. De la plus récente, remonter par les continuations déclarées jusqu'à la plus ancienne.
  loop
    if v_version = v_haut then
      return v_ligne = v_ligne_haut;
    end if;
    select l.remplace_id, l.honoraires -> (v_ligne - 1) into v_remplace, v_suite
      from public.lettres_de_mission l where l.id = v_version;
    -- Rien de déclaré : rien ne se prouve, elle se compare à tout (comme depuis 268).
    if v_remplace is null or v_suite is null or v_suite ->> 'forme' is distinct from 'forfait' or not v_suite ? 'continue' then
      return true;
    end if;
    if jsonb_typeof(v_suite -> 'continue') = 'null' then
      -- Une mission NEUVE n'est aucune des missions de la version qu'elle remplace.
      if v_remplace = v_haut then
        return false;
      end if;
      -- Plus haut, elle n'est pas une mission qu'une ligne de cette version continue, déclarée de proche en proche jusqu'à
      -- la plus ancienne ; une autre a pu être reprise par elle : elles se comparent.
      for v_rang in select q.rang::integer
                      from public.lettres_de_mission l, jsonb_array_elements(l.honoraires) with ordinality q(e, rang)
                     where l.id = v_remplace and q.e ->> 'forme' = 'forfait' loop
        w_version := v_remplace;
        w_ligne := v_rang;
        w_pas := 0;
        loop
          exit when w_version = v_haut or w_pas > 1000;
          select l.remplace_id, l.honoraires -> (w_ligne - 1) into w_remplace, w_suite
            from public.lettres_de_mission l where l.id = w_version;
          exit when w_remplace is null or w_suite is null or w_suite ->> 'forme' is distinct from 'forfait'
                 or jsonb_typeof(w_suite -> 'continue') is distinct from 'number';
          w_ligne := (w_suite ->> 'continue')::integer;
          w_version := w_remplace;
          w_pas := w_pas + 1;
        end loop;
        if w_version = v_haut and w_ligne = v_ligne_haut then
          return false;
        end if;
      end loop;
      return true;
    end if;
    v_ligne := (v_suite ->> 'continue')::integer;
    v_version := v_remplace;
    v_pas := v_pas + 1;
    if v_pas > 1000 then
      return true;
    end if;
  end loop;
end
$$;

-- ══ 4. La garde des liens d'honoraires (LM7, HR-Q1, LM7R-Q1, LM7RR-Q1) ══════════
-- Le corps de 268 à l'octet près, moins une condition : d'une autre version de la même lettre, un forfait se compare quand
-- rien ne prouve qu'il est une autre mission (`forfaits_relies`), au lieu de toujours.
create or replace function public.garder_honoraires_factures() returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_lettre public.lettres_de_mission;
  v_ligne jsonb;
  v_facture public.factures_emises;
  v_racine uuid;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.dossiers d where d.id = old.dossier_id)
       or not exists (select 1 from public.factures_emises f where f.id = old.facture_id) then
      return old;
    end if;
    raise exception 'Le lien d''une facture d''honoraires ne se retire pas : il part avec son brouillon, et un avoir qui crédite la facture en entier rend sa période à facturer.'
      using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'Le lien d''une facture d''honoraires ne se modifie pas.' using errcode = '23514';
  end if;

  select l.* into v_lettre from public.lettres_de_mission l where l.id = new.lettre_id;
  if not found or v_lettre.dossier_id <> new.dossier_id
     or (not exists (select 1 from public.cabinets c where c.dossier_du_cabinet = new.dossier_id)
         -- HR-Q1 : la restauration du super-administrateur réinsère les liens d'un dossier du cabinet que la base d'arrivée
         -- ne désigne pas encore (la désignation n'est d'aucune sauvegarde : le chef la pose après) ; tout autre auteur, non.
         and not public.is_super_admin()) then
    raise exception 'Une facture d''honoraires se lie, dans le dossier du cabinet, à une lettre de mission de ce dossier.'
      using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('jd.honoraires_factures:' || new.dossier_id::text || ':'
                                                 || coalesce(v_lettre.dossier_client_id::text, '-'), 0));
  if v_lettre.acceptee_le is null then
    raise exception 'Une lettre de mission se facture une fois acceptée.' using errcode = '23514';
  end if;
  v_ligne := v_lettre.honoraires -> (new.ligne - 1);
  if v_ligne is null or coalesce(v_ligne ->> 'forme', '') not in ('forfait', 'tache') then
    raise exception 'La ligne d''honoraires est introuvable dans la lettre, ou se facture au temps passé (LM9).' using errcode = '23514';
  end if;
  if v_ligne ->> 'forme' = 'forfait'
     and not public.periode_de_forfait_valide(v_ligne ->> 'periodicite', new.periode_debut, new.periode_fin) then
    raise exception 'Une période de forfait tient dans un mois, un trimestre ou une année civils, selon sa périodicité.' using errcode = '23514';
  end if;
  select f.* into v_facture from public.factures_emises f where f.id = new.facture_id for share;
  if not found or v_facture.dossier_id <> new.dossier_id or v_facture.type <> 'facture' or v_facture.acompte
     or v_facture.statut not in ('brouillon', 'validee', 'importee') then
    raise exception 'Une facture d''honoraires est une facture du dossier du cabinet, ni un avoir ni un acompte.' using errcode = '23514';
  end if;
  if exists (select 1 from public.honoraires_factures h join public.lettres_de_mission l on l.id = h.lettre_id
              where h.facture_id = new.facture_id and l.dossier_client_id is distinct from v_lettre.dossier_client_id) then
    raise exception 'Une facture d''honoraires s''adresse à un seul client.' using errcode = '23514';
  end if;
  if not public.facture_creditee_en_entier(new.facture_id) then
    v_racine := public.racine_de_la_lettre(new.lettre_id);
    if exists (select 1 from public.honoraires_factures h
                 join public.lettres_de_mission l on l.id = h.lettre_id
                where h.dossier_id = new.dossier_id and h.id is distinct from new.id
                  -- Un forfait : un jour ne se facture qu'une fois (deux périodes qui se recouvrent) ; une tâche : sa période.
                  and case when v_ligne ->> 'forme' = 'forfait'
                           then h.periode_debut <= new.periode_fin and new.periode_debut <= h.periode_fin
                           else h.periode_debut = new.periode_debut and h.periode_fin = new.periode_fin end
                  and l.dossier_client_id is not distinct from v_lettre.dossier_client_id
                  and ((h.lettre_id = new.lettre_id and h.ligne = new.ligne)
                       or (h.lettre_id <> new.lettre_id and public.racine_de_la_lettre(h.lettre_id) = v_racine
                           and (l.honoraires -> (h.ligne - 1)) ->> 'forme' = v_ligne ->> 'forme'
                           -- Un forfait : tout forfait d'une autre version que les continuations déclarées ne prouvent pas
                           -- être une autre mission (LM7RR-Q1 (A)) ; sans déclaration, tout forfait (LM7R-Q1 (A)).
                           and case v_ligne ->> 'forme'
                                 when 'forfait' then public.forfaits_relies(new.lettre_id, new.ligne, h.lettre_id, h.ligne)
                                 else (l.honoraires -> (h.ligne - 1)) ->> 'livrable' = v_ligne ->> 'livrable'
                                      and v_ligne ->> 'livrable' <> 'autre'
                               end))
                  and not public.facture_creditee_en_entier(h.facture_id)) then
      raise exception 'Cette période est déjà facturée : une facture qui n''est pas créditée en entier la couvre.' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;

-- ══ 5. Les droits d'exécution ══════════
-- La comparaison, aux droits de l'appelant, comme les contrôles de LM7 (la restauration du super-administrateur insère sous
-- `authenticated`), jamais par l'anonyme ; la garde neuve ne sert qu'à la base. Les deux corps remplacés gardent les leurs.
revoke execute on function public.forfaits_relies(uuid, integer, uuid, integer) from public, anon;
grant execute on function public.forfaits_relies(uuid, integer, uuid, integer) to authenticated;
revoke execute on function public.garder_continuation_des_forfaits() from public, anon, authenticated;

-- ══ 6. La garde de fin : les corps posés sont ceux de cette migration ══════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.garder_honoraires_factures()'::regprocedure) is distinct from '346c5b3d7990e9f14a1f601587745046' then
    raise exception 'La garde des honoraires posée n''est pas celle de cette migration.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.honoraires_valides(jsonb)'::regprocedure) is distinct from 'c6b85fdfe375466c80b3aa7af03ce84a' then
    raise exception 'La forme des honoraires posée n''est pas celle de cette migration.';
  end if;
  -- Les déclencheurs d'une même table se suivent dans l'ordre de leurs noms : la garde de la lettre (LM4), puis celle-ci.
  if (select count(*) from pg_trigger t where t.tgrelid = 'public.lettres_de_mission'::regclass and not t.tgisinternal
         and t.tgname in ('lettres_de_mission_gardes', 'lettres_de_mission_suite_des_forfaits')) <> 2 then
    raise exception 'La garde de la continuation n''est pas posée après celle de la lettre.';
  end if;
end
$fin$;
