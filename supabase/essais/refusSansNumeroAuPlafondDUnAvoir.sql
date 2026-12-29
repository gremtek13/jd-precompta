-- ESSAI DU REFUS DU PLAFOND D'UN AVOIR SANS LE NUMÉRO D'UNE FACTURE REPRISE (PATIENTSQL-Q7 (A) ; la préparée n° 218
-- `refus_sans_numero_au_plafond_d_un_avoir`, PAS APPLIQUÉE, collée après la n° 217 :
-- supabase/preparees/20261229218000_refus_sans_numero_au_plafond_d_un_avoir.sql ; son retour : supabase/preparees/retour/).
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier fictif basculé, une facture reprise dont le numéro porte un nom et son avoir repris,
-- une facture de l'application, y fait jouer le chef du cabinet sous la RLS, chaque avoir dans sa sous-transaction, et falsifie
-- `enregistrer_facture` pour ses mutations ; sa garde ESSAI_HORS_REPLIQUE le refuse là où le rôle `proprietaire` manque. Joué ENTIER,
-- en une transaction qui s'annule (`begin` … `rollback`), par psql sous le super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/refusSansNumeroAuPlafondDUnAvoir.sql
-- Sans la migration (le corps d'`enregistrer_facture` ne porte pas son nom), une ligne dit que l'essai attend, et une autre que le
-- défaut se reproduit : le refus d'hier nomme la facture reprise par son numéro, que l'ancien logiciel a écrit. À rejouer après toute
-- migration qui touche `enregistrer_facture`, ou les colonnes `statut`, `date_emission` et `montant_ttc` de `factures_emises`.
--
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `21800000-0000-4000-8000`), en trésorerie, redevable,
-- basculé ; sa date de reprise des factures, le premier jour du mois de Paris ; un import de l'ancien logiciel : la facture reprise
-- R1 « JETON218 DUPONT Jean 1 » (des services, 120 € TTC, émise le 01/02/2026) et son avoir repris « JETON218 DUPONT Jean AV »
-- (12 € TTC, le 10/02/2026), qui lui laisse 108 € à créditer ; puis, validée par le chef, une facture de l'application F (120 € TTC,
-- du jour), dans la série de son mandataire. Les gestes : un avoir de 120 € sur R1, un de 130 € sur F, puis un de 108 € sur R1 (le
-- contrôle positif : ce qui reste s'émet). Chaque refus attendu est écrit EN TOUTES LETTRES, l'année du jour exceptée (la série du
-- mandataire la porte), jamais recomposé comme la fonction le compose : l'essai ne recopie pas la règle qu'il juge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne prouve
-- plus rien.

begin;

create temp table rp_verdict (rang serial, controle text, observe text, ok boolean);
create temp table rp_mutation (rang serial, mutation text, observe text, mord boolean);
-- Chaque refus rendu, pour le contrôle qui les relit tous : aucun numéro de facture reprise.
create temp table rp_rendu (rendu text);

-- Un geste du chef du cabinet (le rôle de l'API, sous la RLS), dans une sous-transaction annulée : la requête jugée ; rend « OK » ou
-- « <sqlstate> <message> », « la pose : … » si la session elle-même échoue.
create function pg_temp.joue(p_requete text) returns text language plpgsql as $$
declare
  v_issue text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      execute p_requete;
      v_issue := 'OK';
    exception when others then
      v_issue := sqlstate || ' ' || sqlerrm;
    end;
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := 'la pose : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  if v_issue <> 'OK' then
    insert into rp_rendu values (v_issue);
  end if;
  return v_issue;
end $$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into rp_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une mutation : `enregistrer_facture` falsifiée (un remplacement dans son texte, l'ancre exigée), puis le geste rejoué, dans une
-- sous-transaction annulée.
create function pg_temp.mute(p_avant text, p_apres text, p_requete text) returns text language plpgsql as $$
declare
  v_def text := pg_get_functiondef(to_regprocedure('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)'));
  v_issue text;
begin
  begin
    if position(p_avant in v_def) = 0 then
      raise exception 'ANCRE_ABSENTE';
    end if;
    execute replace(v_def, p_avant, p_apres);
    v_issue := pg_temp.joue(p_requete);
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := 'la falsification : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  return v_issue;
end $$;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant text := '21800000-0000-4000-8000-0000000000d1';
  -- La date de reprise : le premier jour du mois de Paris (la bascule du dossier, posée à son insertion, maintenant, la précède) ;
  -- le jour de Paris, celui de la facture de l'application et des avoirs ; son année, celle de la série du mandataire.
  reprise constant date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
  jour constant date := (now() at time zone 'Europe/Paris')::date;
  annee constant text := extract(year from (now() at time zone 'Europe/Paris')::date)::integer::text;
  lot constant text := '[
    {"numero": "JETON218 DUPONT Jean 1", "type": "facture", "date_emission": "2026-02-01", "tiers_nom": "Client 218 A", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 100, "montant_tva": 20, "montant_ttc": 120,
     "lignes": [{"designation": "Prestation", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20}], "transmise_par": "pdf"},
    {"numero": "JETON218 DUPONT Jean AV", "type": "avoir", "origine_numero": "JETON218 DUPONT Jean 1", "date_emission": "2026-02-10",
     "tiers_nom": "Client 218 A", "type_client": "non_assujetti", "nature_operation": "services", "option_debits": false,
     "montant_ht": -10, "montant_tva": -2, "montant_ttc": -12,
     "lignes": [{"designation": "Geste", "quantite": -1, "prix_unitaire_ht": 10, "taux_tva": 20}], "transmise_par": "papier"}]';
  -- Les gestes, aux identifiants de l'essai.
  r1 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '21800000-0000-4000-8000-0000000000d1' and f.numero = 'JETON218 DUPONT Jean 1')$q$;
  f1 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '21800000-0000-4000-8000-0000000000d1' and f.type = 'facture' and f.statut = 'validee')$q$;
  avoir_de constant text := $q$select x.numero from enregistrer_facture(%L, null, jsonb_build_object('type', 'avoir', 'facture_origine_id', %s, 'date_emission', %L, 'montant_ht', %s, 'montant_tva', %s, 'montant_ttc', %s), jsonb_build_array(jsonb_build_object('designation', 'Retour', 'quantite', -1, 'prix_unitaire_ht', %s, 'taux_tva', 20)), true) x$q$;
  avoir_sur_r1 constant text := format(avoir_de, d, r1, jour, -100, -20, -120, 100);
  avoir_sur_f constant text := format(avoir_de, d, f1, jour, -108.33, -21.67, -130, 108.33);
  avoir_sur_r1_au_reste constant text := format(avoir_de, d, r1, jour, -90, -18, -108, 90);
  marquees integer := (select count(*) from pg_proc p where p.oid = to_regprocedure('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)')
    and position('refus_sans_numero_au_plafond_d_un_avoir' in p.prosrc) > 0);
  b1 text; b2 text; issue text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai crée un dossier, importe des factures reprises, valide une facture et falsifie enregistrer_facture ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;

  -- ══ Le jeu ══
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, ventes_par_les_factures, statut_tva, siret,
                        adresse, forme_juridique, denomination_imprimee)
    values (d::uuid, 'ESSAI REFUS SANS NUMERO AU PLAFOND D''UN AVOIR', cabinet, 'tresorerie', '455000', true, 'redevable', '12345678200010',
            'ESSAI 218 ADRESSE', '5710', 'ESSAI 218 SOCIÉTÉ');
  -- Sous la session du chef (le super-administrateur) : la reprise, son lot, et la facture de l'application, validée.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
  perform fixer_reprise_des_factures(d::uuid, reprise);
  perform importer_factures(d::uuid, '{"format": "csv"}'::jsonb, lot::jsonb);
  perform * from enregistrer_facture(d::uuid, null, jsonb_build_object('type', 'facture', 'tiers_nom', 'Client 218 F',
      'type_client', 'non_assujetti', 'nature_operation', 'services', 'date_emission', jour,
      'montant_ht', 100, 'montant_tva', 20, 'montant_ttc', 120,
      'emetteur_nom', 'ESSAI 218 SAS', 'emetteur_siret', '12345678200010', 'emetteur_adresse', '1 rue de l Essai, 75001 Paris'),
    '[{"designation": "Prestation", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20}]'::jsonb, true);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  if marquees = 0 then
    perform pg_temp.verdict('0. EN ATTENTE de la préparée n° 218 refus_sans_numero_au_plafond_d_un_avoir (PATIENTSQL-Q7)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    issue := pg_temp.joue(avoir_sur_r1);
    perform pg_temp.verdict('0b. sans elle, le défaut se reproduit : le refus d''hier nomme la facture reprise par son numéro', issue,
      issue = '22023 Cet avoir créditerait 120,00 € : la facture JETON218 DUPONT Jean 1 n''a plus que 108,00 € à créditer.');
    return;
  end if;

  -- ══ RP-A. Le catalogue et le jeu ══
  perform pg_temp.verdict('RP-A1. la fonction contourne la RLS, son chemin fixé, à l''empreinte de la n° 218, aux droits d''hier (authenticated l''exécute, anon non)',
    (select p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
            || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text
       from pg_proc p where p.oid = to_regprocedure('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)')),
    (select p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
            || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text
       from pg_proc p where p.oid = to_regprocedure('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)'))
    = 'enregistrer_facture:true:search_path=public:87c73055223cdfc1c9746e7262b2cd32:true:false');
  perform pg_temp.verdict('RP-A2. les numéros que l''ancien logiciel a donnés, gardés tels quels par l''import (le défaut qu''elle corrige)',
    (select string_agg(f.numero, ' | ' order by f.date_emission) from factures_emises f where f.dossier_id = d::uuid and f.statut = 'importee'),
    (select string_agg(f.numero, ' | ' order by f.date_emission) from factures_emises f where f.dossier_id = d::uuid and f.statut = 'importee')
      = 'JETON218 DUPONT Jean 1 | JETON218 DUPONT Jean AV');
  perform pg_temp.verdict('RP-A3. la facture de l''application, validée par le cabinet, dans la série de son mandataire',
    (select string_agg(f.numero || ' ' || to_char(f.montant_ttc, 'FM999999999990.00'), ' | ') from factures_emises f where f.dossier_id = d::uuid and f.statut = 'validee'),
    (select string_agg(f.numero || ' ' || to_char(f.montant_ttc, 'FM999999999990.00'), ' | ') from factures_emises f where f.dossier_id = d::uuid and f.statut = 'validee')
      = 'M' || annee || '-0001 120.00');

  -- ══ RP-B. Le plafond d'un avoir ══
  b1 := pg_temp.joue(avoir_sur_r1);
  perform pg_temp.verdict('RP-B1. l''avoir d''une facture reprise au-delà de ce qui lui reste, son avoir repris déduit : R1 par sa date d''émission et son montant TTC', b1,
    b1 = '22023 Cet avoir créditerait 120,00 € : la facture du 01/02/2026 (120,00 €) n''a plus que 108,00 € à créditer.');
  b2 := pg_temp.joue(avoir_sur_f);
  perform pg_temp.verdict('RP-B2. l''avoir d''une facture de l''application au-delà de son TTC : F garde son numéro, la série du dossier', b2,
    b2 = '22023 Cet avoir créditerait 130,00 € : la facture M' || annee || '-0001 n''a plus que 120,00 € à créditer.');
  issue := pg_temp.joue(avoir_sur_r1_au_reste);
  perform pg_temp.verdict('RP-B3. le contrôle positif : l''avoir de R1 de ce qui lui reste s''émet, dans la série des avoirs du mandataire', issue, issue = 'OK');

  -- ══ RP-C. Aucun refus rendu ne porte le numéro d'une facture reprise ══
  perform pg_temp.verdict('RP-C1. ni « JETON218 », ni « DUPONT », ni « Jean » dans les deux refus rendus',
    (select count(*) || ' refus rendus, ' || count(*) filter (where r.rendu ~ '(JETON218|DUPONT|Jean)') || ' qui en portent' from rp_rendu r),
    (select count(*) = 2 and count(*) filter (where r.rendu ~ '^22023 Cet avoir créditerait ') = 2
            and count(*) filter (where r.rendu ~ '(JETON218|DUPONT|Jean)') = 0 from rp_rendu r));

  -- ══ Les mutations ══
  issue := pg_temp.mute($a$case when v_origine.statut = 'importee'$a$, $a$case when v_origine.statut <> 'importee'$a$, avoir_sur_r1);
  insert into rp_mutation (mutation, observe, mord) values ('M1 — la condition renversée : la facture reprise de nouveau par son numéro (RP-B1)',
    issue, issue is distinct from b1 and issue = '22023 Cet avoir créditerait 120,00 € : la facture JETON218 DUPONT Jean 1 n''a plus que 108,00 € à créditer.');
  issue := pg_temp.mute($a$case when v_origine.statut = 'importee'$a$, $a$case when v_origine.statut in ('importee', 'validee')$a$, avoir_sur_f);
  insert into rp_mutation (mutation, observe, mord) values ('M2 — la règle étendue à une facture de l''application, qui perd son numéro (RP-B2)',
    issue, issue is distinct from b2 and issue = '22023 Cet avoir créditerait 130,00 € : la facture du ' || to_char(jour, 'DD/MM/YYYY') || ' (120,00 €) n''a plus que 120,00 € à créditer.');
  issue := pg_temp.mute('abs(v_origine.montant_ttc)', 'abs(v_origine.montant_ht)', avoir_sur_r1);
  insert into rp_mutation (mutation, observe, mord) values ('M3 — le montant hors taxe au lieu du TTC (RP-B1)',
    issue, issue is distinct from b1 and issue = '22023 Cet avoir créditerait 120,00 € : la facture du 01/02/2026 (100,00 €) n''a plus que 108,00 € à créditer.');
  issue := pg_temp.mute('abs(v_origine.montant_ttc)', 'abs(v_origine.montant_ttc - v_deja_credite)', avoir_sur_r1);
  insert into rp_mutation (mutation, observe, mord) values ('M4 — ce qui lui reste au lieu de son TTC (RP-B1 : l''avoir repris déduit, 108 €)',
    issue, issue is distinct from b1 and issue = '22023 Cet avoir créditerait 120,00 € : la facture du 01/02/2026 (108,00 €) n''a plus que 108,00 € à créditer.');
  issue := pg_temp.mute($a$replace(to_char(abs(v_origine.montant_ttc), 'FM999999999990.00'), '.', ',')$a$,
    $a$to_char(abs(v_origine.montant_ttc), 'FM999999999990.00')$a$, avoir_sur_r1);
  insert into rp_mutation (mutation, observe, mord) values ('M5 — le point décimal au lieu de la virgule (RP-B1)',
    issue, issue is distinct from b1 and issue = '22023 Cet avoir créditerait 120,00 € : la facture du 01/02/2026 (120.00 €) n''a plus que 108,00 € à créditer.');
  issue := pg_temp.mute($a$'du ' || to_char(v_origine.date_emission$a$, $a$'du ' || to_char(v_origine.date_echeance$a$, avoir_sur_r1);
  insert into rp_mutation (mutation, observe, mord) values ('M6 — l''échéance au lieu de la date d''émission (RP-B1 ; la reprise n''en a pas, le nom devient nul)',
    issue, issue is distinct from b1 and issue = '22023 Cet avoir créditerait 120,00 € : la facture <NULL> n''a plus que 108,00 € à créditer.');
  issue := pg_temp.mute('coalesce(v_origine.montant_ttc, 0) = 0', 'coalesce(v_origine.montant_ttc, 0) <> 0', avoir_sur_r1);
  insert into rp_mutation (mutation, observe, mord) values ('M7 — le montant tu quand il n''est pas zéro (RP-B1)',
    issue, issue is distinct from b1 and issue = '22023 Cet avoir créditerait 120,00 € : la facture du 01/02/2026 n''a plus que 108,00 € à créditer.');
  issue := pg_temp.mute($a$case when v_origine.montant_ttc < 0 then '−' else '' end$a$, $a$case when v_origine.montant_ttc > 0 then '−' else '' end$a$,
    avoir_sur_r1);
  insert into rp_mutation (mutation, observe, mord) values ('M8 — le signe d''un montant positif (RP-B1 : le moins ne se dit que d''un montant négatif)',
    issue, issue is distinct from b1 and issue = '22023 Cet avoir créditerait 120,00 € : la facture du 01/02/2026 (−120,00 €) n''a plus que 108,00 € à créditer.');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from rp_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from rp_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from rp_verdict) || ' en faute / ' || (select count(*) from rp_verdict) || ' ; '
  || (select count(*) filter (where mord) from rp_mutation) || ' mutations sur ' || (select count(*) from rp_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
