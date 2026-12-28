-- ESSAI DES REFUS SANS NOM DE CONTACT (PATIENTSQL-Q2 (A) ; la n° 204 `refus_sans_nom_de_contact`, EN PRODUCTION depuis le 28/12/2026,
-- 342, par l'outil : supabase/schema/20261228190834_refus_sans_nom_de_contact.sql ; son retour : supabase/preparees/retour/). SUR UNE RÉPLIQUE
-- SEULEMENT : il crée trois dossiers fictifs, en désigne un dossier du cabinet, y range des contacts, y fait jouer le chef du
-- cabinet sous la RLS, chaque geste dans sa sous-transaction, et falsifie les deux fonctions pour ses mutations ; sa garde
-- ESSAI_HORS_REPLIQUE le refuse là où le rôle `proprietaire` manque. Joué ENTIER, en une transaction qui s'annule (`begin` …
-- `rollback`), par psql sous le super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/refusSansNomDeContact.sql
-- Sans la migration (aucun des deux corps ne porte son nom), une ligne dit que l'essai attend, et une autre que le défaut se
-- reproduit : le refus d'hier nomme l'autre contact par son nom. À rejouer après toute migration qui touche
-- `enregistrer_contact`, `delier_fiche_liee`, `importer_contacts`, ou la colonne `code_client` de `contacts`.
--
-- Le jeu, au cabinet du dossier `test` (préfixe `20400000-0000-4000-8000`) : D, un dossier où le chef range trois contacts par
-- `enregistrer_contact` — CA (« … DUPONT Jean », un SIRET, son code C00001), CB (« … MARTIN Paule », un autre SIRET, retiré,
-- C00002), CC (sans SIRET, C00003) — ; K, désigné dossier du cabinet, où le chef lie la fiche de C4 (C00001 de K) puis range
-- à la main H (C00002 de K) au SIRET de C4 ; C4, le dossier d'un client, son SIRET et sa dénomination. Chaque nom porte le jeton
-- `JETON204`, qu'aucun refus ne doit porter. Chaque refus attendu est écrit EN TOUTES LETTRES, jamais recomposé comme la fonction
-- le compose : l'essai ne recopie pas la règle qu'il juge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne prouve
-- plus rien.

begin;

create temp table rc_verdict (rang serial, controle text, observe text, ok boolean);
create temp table rc_mutation (rang serial, mutation text, observe text, mord boolean);
-- Chaque refus rendu, pour le contrôle qui les relit tous : aucun nom.
create temp table rc_rendu (rendu text);

-- Un geste du chef du cabinet (le rôle de l'API, sous la RLS), dans une sous-transaction annulée : ce qu'il pose d'abord, puis la
-- requête jugée ; rend « OK » ou « <sqlstate> <message> », « la pose : … » si la pose elle-même échoue.
create function pg_temp.joue(p_pose text, p_requete text) returns text language plpgsql as $$
declare
  v_issue text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
    set local role authenticated;
    if p_pose is not null then
      execute p_pose;
    end if;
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
    insert into rc_rendu values (v_issue);
  end if;
  return v_issue;
end $$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into rc_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une mutation : une des deux fonctions falsifiée (un remplacement dans son texte, l'ancre exigée), puis le geste rejoué, dans une
-- sous-transaction annulée.
create function pg_temp.mute(p_fonction text, p_avant text, p_apres text, p_pose text, p_requete text) returns text language plpgsql as $$
declare
  v_def text := pg_get_functiondef(to_regprocedure(p_fonction));
  v_issue text;
begin
  begin
    if position(p_avant in v_def) = 0 then
      raise exception 'ANCRE_ABSENTE';
    end if;
    execute replace(v_def, p_avant, p_apres);
    v_issue := pg_temp.joue(p_pose, p_requete);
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
  d constant text := '20400000-0000-4000-8000-0000000000d1';
  k constant text := '20400000-0000-4000-8000-0000000000d2';
  c4 constant text := '20400000-0000-4000-8000-0000000000d3';
  ca uuid; cb uuid; cc uuid; f4 uuid; h uuid;
  -- Les gestes, aux identifiants de l'essai.
  nouveau_s1 constant text := format('select enregistrer_contact(%L, null, %L::jsonb)', '20400000-0000-4000-8000-0000000000d1',
    '{"nom": "Essai deux cent quatre", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "123456782", "siret": "12345678200010"}');
  nouveau_s2 constant text := format('select enregistrer_contact(%L, null, %L::jsonb)', '20400000-0000-4000-8000-0000000000d1',
    '{"nom": "Essai deux cent quatre", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "100000207", "siret": "10000020700017"}');
  delier constant text := 'select delier_fiche_liee(''20400000-0000-4000-8000-0000000000d2'', %L, (select c.modifie_le from contacts c where c.id = %L))';
  marquees integer := (select count(*) from pg_proc p where p.oid in (
      to_regprocedure('public.enregistrer_contact(uuid, uuid, jsonb)'), to_regprocedure('public.delier_fiche_liee(uuid, uuid, timestamptz)'))
    and position('refus_sans_nom_de_contact' in p.prosrc) > 0);
  b1 text; b2 text; b3 text; c1 text; issue text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai désigne un dossier du cabinet et ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;

  -- ══ Le jeu ══
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva, siret, adresse, denomination_imprimee)
    values (d::uuid, 'ESSAI REFUS SANS NOM DE CONTACT', cabinet, 'tresorerie', '455000', 'redevable', null, null, null),
           (k::uuid, 'ESSAI 204 CABINET', cabinet, 'tresorerie', '455000', 'redevable', '12345678200028', 'ESSAI 204 ADRESSE DU CABINET', null),
           (c4::uuid, 'ESSAI 204 CLIENT', cabinet, 'tresorerie', '455000', null, '73282932000017', 'ESSAI 204 RUE DU CLIENT', 'ESSAI 204 JETON204 CLIENT SAS');
  -- Sous la session du chef (le super-administrateur) : les contacts de D, le dossier du cabinet, sa fiche liée et la fiche à la main.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
  ca := (enregistrer_contact(d::uuid, null, '{"nom": "ESSAI 204 JETON204 DUPONT Jean", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "123456782", "siret": "12345678200010"}'::jsonb)).id;
  cb := (enregistrer_contact(d::uuid, null, '{"nom": "ESSAI 204 JETON204 MARTIN Paule", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "100000207", "siret": "10000020700017"}'::jsonb)).id;
  perform retirer_contact(d::uuid, cb);
  cc := (enregistrer_contact(d::uuid, null, '{"nom": "ESSAI 204 JETON204 SANS SIRET", "type_client": "assujetti", "adresse": "Adresse fictive"}'::jsonb)).id;
  perform designer_dossier_du_cabinet(cabinet, k::uuid);
  f4 := (enregistrer_contact(k::uuid, null, jsonb_build_object('dossier_client_id', c4))).id;
  h := (enregistrer_contact(k::uuid, null, '{"nom": "ESSAI 204 JETON204 À LA MAIN", "type_client": "assujetti", "adresse": "Rue fictive", "siren": "732829320", "siret": "73282932000017"}'::jsonb)).id;
  reset role;
  perform set_config('request.jwt.claims', '', true);

  if marquees = 0 then
    perform pg_temp.verdict('0. EN ATTENTE de la préparée n° 204 refus_sans_nom_de_contact (PATIENTSQL-Q2)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    issue := pg_temp.joue(null, nouveau_s1);
    perform pg_temp.verdict('0b. sans elle, le défaut se reproduit : le refus d''hier nomme le contact', issue,
      issue = '23505 Le SIRET « 12345678200010 » est déjà celui du contact « ESSAI 204 JETON204 DUPONT Jean » : un établissement ne se range qu''une fois par dossier.');
    return;
  end if;
  if marquees <> 2 then
    perform pg_temp.verdict('0. la préparée n° 204 en partie seulement : ' || marquees || ' des deux fonctions portent son nom', 'en partie', false);
    return;
  end if;

  -- ══ RC-A. Le catalogue et le jeu ══
  perform pg_temp.verdict('RC-A1. les deux fonctions contournent la RLS, leur chemin fixé, aux empreintes de la n° 204, aux droits d''hier (aux connectés ; anon à aucune)',
    (select string_agg(p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
                       || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text,
                       ' ' order by p.proname collate "C")
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('enregistrer_contact', 'delier_fiche_liee')),
    (select string_agg(p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
                       || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text,
                       ' ' order by p.proname collate "C")
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('enregistrer_contact', 'delier_fiche_liee'))
    = 'delier_fiche_liee:true:search_path=public:196433f185e5116e0d2541153e8946e1:true:false'
      || ' enregistrer_contact:true:search_path=public:873e2d310b172961b5585d8dbe91fa53:true:false');
  perform pg_temp.verdict('RC-A2. les codes que la base a posés : C00001 à C00003 dans D, C00001 et C00002 dans K',
    (select string_agg(c.code_client, ' ' order by c.dossier_id, c.code_client) from contacts c where c.id in (ca, cb, cc, f4, h)),
    (select string_agg(c.code_client, ' ' order by c.dossier_id, c.code_client) from contacts c where c.id in (ca, cb, cc, f4, h))
      = 'C00001 C00002 C00003 C00001 C00002'
      and (select code_client from contacts where id = ca) = 'C00001' and (select code_client from contacts where id = cb) = 'C00002'
      and (select code_client from contacts where id = h) = 'C00002');

  -- ══ RC-B. L'enregistrement d'un contact ══
  b1 := pg_temp.joue(null, nouveau_s1);
  perform pg_temp.verdict('RC-B1. un contact neuf au SIRET de CA : CA nommé par son code', b1,
    b1 = '23505 Le SIRET « 12345678200010 » est déjà celui du contact C00001 : un établissement ne se range qu''une fois par dossier.');
  b2 := pg_temp.joue(null, nouveau_s2);
  perform pg_temp.verdict('RC-B2. au SIRET de CB, retiré : son code, dit retiré', b2,
    b2 = '23505 Le SIRET « 10000020700017 » est déjà celui du contact C00002 (retiré) : un établissement ne se range qu''une fois par dossier.');
  b3 := pg_temp.joue(null, format('select enregistrer_contact(%L, %L, %L::jsonb)', d, cc,
    '{"nom": "ESSAI 204 JETON204 SANS SIRET", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "123456782", "siret": "12345678200010"}'));
  perform pg_temp.verdict('RC-B3. CC prend le SIRET de CA en se modifiant : l''AUTRE contact nommé (C00001), pas celui qui s''écrit', b3,
    b3 = '23505 Le SIRET « 12345678200010 » est déjà celui du contact C00001 : un établissement ne se range qu''une fois par dossier.');
  issue := pg_temp.joue(null, format('select importer_contacts(%L, %L::jsonb)', d,
    '[{"nom": "Essai import un", "type_client": "etranger", "adresse": "Adresse fictive"}, {"nom": "Essai import deux", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "123456782", "siret": "12345678200010"}]'));
  perform pg_temp.verdict('RC-B4. l''import relaie le refus : « Ligne 2 : », CA nommé par son code', issue,
    issue = '23505 Ligne 2 : Le SIRET « 12345678200010 » est déjà celui du contact C00001 : un établissement ne se range qu''une fois par dossier.');
  issue := pg_temp.joue(null, format('select importer_contacts(%L, %L::jsonb)', d,
    '[{"nom": "ESSAI 204 JETON204 ÉTABLISSEMENT", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "987654324", "siret": "98765432400027"}, {"nom": "Essai import deux", "type_client": "etranger", "adresse": "Adresse fictive"}, {"nom": "Essai import trois", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "987654324", "siret": "98765432400027"}]'));
  perform pg_temp.verdict('RC-B5. la ligne 3 reprend le SIRET de la ligne 1 : le contact de la ligne 1 nommé par le code qu''il vient de recevoir', issue,
    issue = '23505 Ligne 3 : Le SIRET « 98765432400027 » est déjà celui du contact C00004 : un établissement ne se range qu''une fois par dossier.');
  issue := pg_temp.joue(format('select enregistrer_contact(%L, null, %L::jsonb)', d,
      jsonb_build_object('nom', 'ESSAI 204 JETON204 ' || repeat('é', 100), 'type_client', 'assujetti', 'adresse', 'Adresse fictive', 'siren', '443061841', 'siret', '44306184100013')),
    format('select enregistrer_contact(%L, null, %L::jsonb)', d,
      '{"nom": "Essai deux cent quatre", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "443061841", "siret": "44306184100013"}'));
  perform pg_temp.verdict('RC-B6. un nom de plus de quatre-vingts caractères : ni le nom ni sa coupe, le code seul', issue,
    issue = '23505 Le SIRET « 44306184100013 » est déjà celui du contact C00004 : un établissement ne se range qu''une fois par dossier.');
  issue := pg_temp.joue(null, format('select enregistrer_contact(%L, null, %L::jsonb)', d,
    '{"nom": "Essai deux cent quatre", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "732829320", "siret": "73282932000017"}'));
  perform pg_temp.verdict('RC-B7. le contrôle positif : un SIRET que nul autre contact de D ne porte se range (celui de H, dans K)', issue, issue = 'OK');

  -- ══ RC-C. Le déliement d'une fiche ══
  c1 := pg_temp.joue(null, format(delier, f4, f4));
  perform pg_temp.verdict('RC-C1. le SIRET du dossier de C4, déjà rangé à la main dans le dossier du cabinet : H nommé par son code', c1,
    c1 = '23505 Le SIRET « 73282932000017 » est déjà celui du contact C00002 : un établissement ne se range qu''une fois par dossier.');
  issue := pg_temp.joue(format('select retirer_contact(%L, %L)', k, h), format(delier, f4, f4));
  perform pg_temp.verdict('RC-C2. H retiré : son code, dit retiré', issue,
    issue = '23505 Le SIRET « 73282932000017 » est déjà celui du contact C00002 (retiré) : un établissement ne se range qu''une fois par dossier.');
  issue := pg_temp.joue(format('select effacer_contact(%L, %L)', k, h), format(delier, f4, f4));
  perform pg_temp.verdict('RC-C3. le contrôle positif : H effacé (son SIRET vidé), la fiche se délie', issue, issue = 'OK');

  -- ══ RC-D. Aucun refus rendu ne porte un nom ══
  perform pg_temp.verdict('RC-D1. ni « JETON204 », ni un nom, ni une coupe, ni un code entre guillemets dans les huit refus rendus',
    (select count(*) || ' refus rendus, ' || count(*) filter (where r.rendu ~ '(JETON204|DUPONT|MARTIN|ÉTABLISSEMENT|À LA MAIN|…|« C[0-9])') || ' qui en portent' from rc_rendu r),
    (select count(*) = 8 and count(*) filter (where r.rendu like '23505 %') = 8
            and count(*) filter (where r.rendu ~ '(JETON204|DUPONT|MARTIN|ÉTABLISSEMENT|À LA MAIN|…|« C[0-9])') = 0 from rc_rendu r));

  -- ══ Les mutations ══
  issue := pg_temp.mute('public.enregistrer_contact(uuid, uuid, jsonb)', 'v_autre.code_client || case', 'v_autre.nom || case', null, nouveau_s1);
  insert into rc_mutation (mutation, observe, mord) values ('M1 — l''enregistrement : le nom de nouveau à la place du code (RC-B1)',
    issue, issue is distinct from b1 and issue = '23505 Le SIRET « 12345678200010 » est déjà celui du contact ESSAI 204 JETON204 DUPONT Jean : un établissement ne se range qu''une fois par dossier.');
  issue := pg_temp.mute('public.enregistrer_contact(uuid, uuid, jsonb)',
    $a$v_autre.code_client || case when v_autre.retire_le is not null then ' (retiré)' else '' end$a$, 'v_autre.code_client', null, nouveau_s2);
  insert into rc_mutation (mutation, observe, mord) values ('M2 — l''enregistrement : un contact retiré qui ne se dit plus retiré (RC-B2)',
    issue, issue is distinct from b2 and issue = '23505 Le SIRET « 10000020700017 » est déjà celui du contact C00002 : un établissement ne se range qu''une fois par dossier.');
  issue := pg_temp.mute('public.enregistrer_contact(uuid, uuid, jsonb)', 'v_autre.code_client || case', 'v_existant.code_client || case', null,
    format('select enregistrer_contact(%L, %L, %L::jsonb)', d, cc,
      '{"nom": "ESSAI 204 JETON204 SANS SIRET", "type_client": "assujetti", "adresse": "Adresse fictive", "siren": "123456782", "siret": "12345678200010"}'));
  insert into rc_mutation (mutation, observe, mord) values ('M3 — l''enregistrement : le code du contact qui s''écrit à la place de l''autre (RC-B3)',
    issue, issue is distinct from b3 and issue = '23505 Le SIRET « 12345678200010 » est déjà celui du contact C00003 : un établissement ne se range qu''une fois par dossier.');
  issue := pg_temp.mute('public.delier_fiche_liee(uuid, uuid, timestamptz)', 'v_autre.code_client || case', 'v_autre.nom || case', null, format(delier, f4, f4));
  insert into rc_mutation (mutation, observe, mord) values ('M4 — le déliement : le nom de nouveau à la place du code (RC-C1)',
    issue, issue is distinct from c1 and issue = '23505 Le SIRET « 73282932000017 » est déjà celui du contact ESSAI 204 JETON204 À LA MAIN : un établissement ne se range qu''une fois par dossier.');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from rc_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from rc_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from rc_verdict) || ' en faute / ' || (select count(*) from rc_verdict) || ' ; '
  || (select count(*) filter (where mord) from rc_mutation) || ' mutations sur ' || (select count(*) from rc_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
