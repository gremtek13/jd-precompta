-- LE REFUS D'UN LOT SOUS UN IMPORT SANS REGISTRE, DIT JUSTE APRÈS LA PURGE DES EMPREINTES (RGPD5Q1-Q1 (A), tranchée par le
-- cabinet le 29/11/2026, à la recommandation) — PRÉPARÉE le 29/11/2026, PAS APPLIQUÉE. Après `factures_assurance_maladie`
-- (BOR3, en production depuis le 20/11/2026, 248, collée), dont elle remplace la fonction d'import, et elle seule. Le récit :
-- HISTORIQUE.md, « 29/11/2026 — RGPD5Q1-Q1 : LE MESSAGE DE L'IMPORT DU FACTURÉ APRÈS LA PURGE DES EMPREINTES » ; la purge :
-- supabase/preparees/20261129122000_purges_de_minimisation.sql (RGPD5-Q1 (A), préparée, à coller).
--
-- LE DÉFAUT, ÉTABLI À LA LECTURE ET CONSTATÉ SUR UNE RÉPLIQUE. La purge de minimisation retire les empreintes des lots d'un
-- import dont toutes les années sont validées depuis un an au moins ; l'import et ses totaux restent, et sa période aussi : la
-- fonction d'import refuse déjà tout lot créé dans la période d'un import qui n'a plus aucune empreinte au registre — un lot
-- purgé ne se réimporte donc pas en double. Mais ce refus a été écrit pour le seul import RESTAURÉ (BOR3-Q1 (A) : la sauvegarde
-- ne porte ni la clé ni le registre) : « Un import restauré, dont la sauvegarde ne porte pas le registre des lots, couvre le … :
-- le retirer d'abord, puis réimporter ses bordereaux. » Après une purge, il nomme une restauration qui n'a pas eu lieu, et il
-- propose un remède que la décision écarte : retirer l'import purgé et réimporter ses bordereaux rendrait au registre les
-- empreintes que la purge a retirées, alors qu'un lot de sa période ne se réimporte plus (RGPD5-Q1 (A), RGPD.md, §5).
--
-- CE QU'ELLE FAIT. La fonction d'import, au corps de production à l'octet près (vérifié par son empreinte, plus bas), moins le
-- texte de ce seul refus ; et son commentaire. Un seul message, juste dans les deux cas, car la base ne distingue pas un import
-- restauré d'un import purgé (ni la restauration ni la purge n'en gardent la trace) : il dit le fait — un lot de l'envoi, créé
-- tel jour, tombe dans la période d'un import sans registre de ses lots, et la base ne peut pas dire s'il y est déjà —, puis la
-- suite de chaque cas : restauré, l'import se retire et tous ses bordereaux se réimportent (le remède de BOR3-Q1 (A), que
-- l'écran de la restauration dit aussi, `FACTURE_HORS_PERIMETRE`) ; purgé, il garde sa période, qui n'accepte plus de lot. Ni
-- tutoiement ni vouvoiement : le cabinet et le client « Banque » le lisent tel quel. Rien d'autre ne bouge : le même ordre des
-- refus, le même code (22023), la même date (la plus ancienne des lots de l'envoi en cause), la même sécurité, le même chemin et
-- les mêmes droits (`create or replace` les garde ; la garde de fin les relit).
--
-- L'ORDRE. Indépendante de `purges_de_minimisation` : elle ne touche ni `garder_factures_assurance_maladie` ni
-- `admin_du_dossier`, dont la purge vérifie les corps en tête, et la purge ne touche pas la fonction d'import. Elle s'applique
-- seule sur la production du jour, avant ou après la purge — de préférence dans la même séance, son message nommant la purge :
-- appliquée avant elle, la seconde branche ne se rencontre pas encore, et la première reste juste.
--
-- ÉCARTÉS : deux messages, l'un par cas, devinés de l'âge des exercices validés (le critère de la purge) — un import restauré
-- d'années anciennes recevrait celui de la purge, et la fonction d'import lirait le critère d'une autre migration ; une trace de
-- la purge sur l'import (une colonne de plus, pour un message, dans une migration que le cabinet a approuvée telle quelle) ;
-- aucun remède (le cas restauré perdrait celui que BOR3-Q1 (A) a retenu).
--
-- SOURCES. Le règlement (UE) 2016/679, art. 5, paragraphe 1, points c) et e) (la minimisation des données, la limitation de leur
-- conservation), d'où RGPD5-Q1 (A) ; aucune règle comptable : le facturé ne compte dans aucun moteur.
--
-- PAR L'OUTIL (`apply_migration`) : rien ne se détruit ni ne se supprime — une fonction se remplace par `create or replace`, ses
-- droits gardés. Son retour : supabase/preparees/retour/20261129124100_retour_message_de_l_import_apres_la_purge.sql (le corps
-- de BOR3 et son commentaire). Ses essais : supabase/essais/facturesAssuranceMaladie.sql (l'étape 30 attend les mots du corps en
-- base, l'un ou l'autre) et supabase/essais/purgesDeMinimisationSuppression.sql (17 à 19, sur une réplique, avec la purge).
-- L'application la suit par `MESSAGE_DE_L_IMPORT_APRES_LA_PURGE_EN_BASE` (src/lib/importDuFactureAssuranceMaladie.ts),
-- baissé : l'écran montre le refus que la base rend, et le module ne redit que ses mots ; le drapeau se lève quand ce fichier
-- entre dans supabase/schema/, et PLAN_DE_REPRISE.md (§3, point 7), qui cite le message d'hier, se reprend alors. Ni barre
-- oblique inverse, ni retour chariot.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if to_regprocedure('public.importer_factures_assurance_maladie(uuid, jsonb)') is null
     or to_regclass('public.lots_teletransmission_importes') is null then
    raise exception 'Le facturé à l''assurance maladie (BOR3, factures_assurance_maladie) n''est pas en base : cette migration le suppose.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.importer_factures_assurance_maladie(uuid, jsonb)'::regprocedure) = '32882a0c7e7b34a069720f807e57de3d' then
    raise exception 'La fonction d''import du facturé dit déjà le refus d''un lot sous un import sans registre : la migration a déjà été appliquée.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.importer_factures_assurance_maladie(uuid, jsonb)'::regprocedure) is distinct from '7a4d62773ec7914e7cc9259b3de82db2' then
    raise exception 'importer_factures_assurance_maladie n''est pas le corps de BOR3 (factures_assurance_maladie) : refaire cette migration sur le corps en production.';
  end if;
end
$garde$;

-- ══ 1. Importer (BOR3), le refus d'un lot sous un import sans registre redit (RGPD5Q1-Q1) ══════════
create or replace function public.importer_factures_assurance_maladie(p_dossier_id uuid, p_import jsonb)
  returns public.imports_factures_assurance_maladie
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_refus text;
  v_cle bytea;
  v_rang integer;
  v_le date;
  v_restaure date;
  v_import public.imports_factures_assurance_maladie;
begin
  if p_dossier_id is null
     or not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'banque')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('factures_assurance_maladie:' || p_dossier_id::text, 0));
  v_refus := public.refus_de_l_import_des_factures_assurance_maladie(p_import, v_jour);
  if v_refus is not null then
    raise exception '%', v_refus using errcode = '22023';
  end if;

  -- La clé du dossier : lue, ou tirée au premier import.
  select c.cle into v_cle from public.cles_des_lots_teletransmission c where c.dossier_id = p_dossier_id;
  if v_cle is null then
    perform set_config('jd.cle_des_lots_teletransmission', p_dossier_id::text, true);
    insert into public.cles_des_lots_teletransmission (dossier_id, cle)
    values (p_dossier_id, extensions.gen_random_bytes(32))
    returning cle into v_cle;
    perform set_config('jd.cle_des_lots_teletransmission', '', true);
  end if;

  -- Un lot déjà au registre : le premier dans l'ordre de l'envoi, nommé par son rang et le jour (à Paris) de l'import qui
  -- l'a apporté.
  select e.rang, (i.importe_le at time zone 'Europe/Paris')::date into v_rang, v_le
    from (select x.rang::integer as rang,
                 extensions.hmac(convert_to('lot:' || ((x.lot ->> 'numero')::numeric)::bigint::text || ':'
                                            || to_char((x.lot ->> 'cree_le')::date, 'YYYY-MM-DD') || ':'
                                            || ((x.lot ->> 'caisse')::numeric)::integer::text, 'UTF8'), v_cle, 'sha256') as empreinte
            from jsonb_array_elements(p_import -> 'lots') with ordinality as x(lot, rang)) e
    join public.lots_teletransmission_importes r on r.dossier_id = p_dossier_id and r.empreinte = e.empreinte
    join public.imports_factures_assurance_maladie i on i.id = r.import_id
   order by e.rang
   limit 1;
  if v_rang is not null then
    raise exception 'Le bordereau % de l''envoi a déjà été importé le % : un lot ne s''importe pas deux fois.',
      v_rang, to_char(v_le, 'DD/MM/YYYY') using errcode = '22023';
  end if;

  -- Un import restauré n'a plus le registre de ses lots : tout lot créé dans sa période se refuse tant qu'il est là.
  select min((x ->> 'cree_le')::date) into v_restaure
    from jsonb_array_elements(p_import -> 'lots') x
   where exists (select 1 from public.imports_factures_assurance_maladie i
                  where i.dossier_id = p_dossier_id
                    and (x ->> 'cree_le')::date between i.premier_lot_le and i.dernier_lot_le
                    and not exists (select 1 from public.lots_teletransmission_importes r where r.import_id = i.id));
  if v_restaure is not null then
    raise exception 'Un lot de l''envoi, créé le %, tombe dans la période d''un import sans registre de ses lots : la base ne peut pas dire s''il y est déjà, et un lot ne s''importe pas deux fois. Si cet import a été restauré d''une sauvegarde, qui ne porte pas ce registre, il se retire, puis tous ses bordereaux se réimportent ; si ses empreintes ont été purgées, ses exercices validés depuis un an au moins, il garde sa période, qui n''accepte plus de lot.',
      to_char(v_restaure, 'DD/MM/YYYY') using errcode = '22023';
  end if;

  v_import.id := gen_random_uuid();
  perform set_config('jd.factures_assurance_maladie', v_import.id::text, true);
  insert into public.imports_factures_assurance_maladie (id, dossier_id, premier_lot_le, dernier_lot_le, nombre_de_lots,
                                                         nombre_de_factures, importe_par)
  select v_import.id, p_dossier_id, min((x ->> 'cree_le')::date), max((x ->> 'cree_le')::date), count(*),
         sum((x ->> 'nombre_de_factures')::numeric)::integer, auth.uid()
    from jsonb_array_elements(p_import -> 'lots') x
  returning * into v_import;

  insert into public.factures_assurance_maladie (dossier_id, import_id, date_creation_lot, part, regime, caisse,
                                                 organisme_complementaire, montant_centimes, nombre_de_lots, nombre_de_factures)
  select p_dossier_id, v_import.id, (t ->> 'date_creation_lot')::date, t ->> 'part', (t ->> 'regime')::numeric::smallint,
         (t ->> 'caisse')::numeric::smallint, (t ->> 'organisme_complementaire')::numeric::bigint,
         (t ->> 'montant_centimes')::numeric::bigint, (t ->> 'nombre_de_lots')::numeric::integer,
         (t ->> 'nombre_de_factures')::numeric::integer
    from jsonb_array_elements(p_import -> 'agregats') t;

  insert into public.lots_teletransmission_importes (dossier_id, import_id, empreinte)
  select p_dossier_id, v_import.id,
         extensions.hmac(convert_to('lot:' || ((x ->> 'numero')::numeric)::bigint::text || ':'
                                    || to_char((x ->> 'cree_le')::date, 'YYYY-MM-DD') || ':'
                                    || ((x ->> 'caisse')::numeric)::integer::text, 'UTF8'), v_cle, 'sha256')
    from jsonb_array_elements(p_import -> 'lots') x;
  perform set_config('jd.factures_assurance_maladie', '', true);
  return v_import;
end;
$$;

comment on function public.importer_factures_assurance_maladie(uuid, jsonb) is
  'Importe le facturé à l''assurance maladie d''un dossier (BOR3), tout ou rien : des totaux sans patient et les lots qui les portent (version 1), le jour de Paris ; chaque lot gardé par son empreinte HMAC sous la clé du dossier, jamais par son numéro ; un lot déjà importé, ou créé dans la période d''un import sans registre de ses lots (restauré d''une sauvegarde, ou purgé de ses empreintes, RGPD5Q1-Q1), refuse l''import. Au cabinet du dossier ou à un accès « Banque » de ce dossier (42501) ; rend l''import écrit.';

-- ══ 2. La garde de fin : le corps posé est celui de cette migration, sous la sécurité et les droits de BOR3 ══════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.importer_factures_assurance_maladie(uuid, jsonb)'::regprocedure) is distinct from '32882a0c7e7b34a069720f807e57de3d' then
    raise exception 'La fonction d''import du facturé posée n''est pas celle de cette migration.';
  end if;
  if (select count(*) from pg_proc p
       where p.oid = 'public.importer_factures_assurance_maladie(uuid, jsonb)'::regprocedure
         and p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
         and not has_function_privilege('anon', p.oid, 'execute')
         and has_function_privilege('authenticated', p.oid, 'execute')
         and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)) <> 1 then
    raise exception 'La fonction d''import du facturé n''a plus la sécurité, le chemin ni les droits que BOR3 a posés.';
  end if;
end
$fin$;
