-- ESSAI DES REFUS SANS TIERS DU VIREMENT GROUPÉ (PATIENT-SQL-Q1 (A) ; la n° 140 `refus_sans_tiers`, EN PRODUCTION depuis le
-- 29/12/2026, 343, collée : supabase/schema/20261226140000_refus_sans_tiers.sql ; son retour : supabase/preparees/retour/). SUR UNE RÉPLIQUE SEULEMENT :
-- il crée un dossier fictif, ses pièces et un mouvement, y fait régler le chef du cabinet sous la RLS, chaque appel dans sa
-- sous-transaction, et falsifie `regler_pieces_par_mouvement` pour ses mutations. Joué ENTIER, en une transaction qui s'annule
-- (`begin` … `rollback`), par psql sous le super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/refusSansTiers.sql
-- Sans la migration (le corps ne porte pas son nom), une ligne dit que l'essai attend, et une autre que le défaut se reproduit : le
-- refus d'hier nomme la pièce par son tiers. À rejouer après toute migration qui touche `regler_pieces_par_mouvement`, ou les
-- colonnes `date_piece`, `montant_ttc`, `type_piece` de `pieces`.
--
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `14000000-0000-4000-8000`), en trésorerie : un débit de
-- 1 100 € ; six pièces au même tiers fictif et à des fichiers fictifs — PA (achat, 1 200 €, le 20/02/2026), PB (achat sans montant,
-- le 05/03/2026), PC (achat sans montant ni date), PD (un avoir d'achat, −100 €, le 10/03/2026), PE (une vente de 300 €, sans date),
-- PF (un achat de 1 234 567,89 €, le 31/01/2026). Chaque refus attendu est écrit EN TOUTES LETTRES, jamais recomposé comme la
-- fonction le compose : l'essai ne recopie pas la règle qu'il juge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne prouve
-- plus rien.

begin;

create temp table rt_verdict (rang serial, controle text, observe text, ok boolean);
create temp table rt_mutation (rang serial, mutation text, observe text, mord boolean);
-- Chaque refus rendu, pour le contrôle qui les relit tous : ni le tiers, ni un fichier, ni le libellé du mouvement.
create temp table rt_rendu (rendu text);

-- Règle des pièces par le mouvement sous le chef du cabinet (le rôle de l'API, sous la RLS), dans une sous-transaction annulée ;
-- rend « OK <parts> » ou « <sqlstate> <message> ».
create function pg_temp.regle(p_parts jsonb) returns text language plpgsql as $$
declare
  v_issue text;
  v_n integer;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_n := public.regler_pieces_par_mouvement('14000000-0000-4000-8000-0000000000a1', p_parts);
    v_issue := 'OK ' || v_n;
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  insert into rt_rendu values (v_issue);
  return v_issue;
end $$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into rt_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une part : la pièce de l'essai (son suffixe) et son montant signé comme le relevé.
create function pg_temp.part(p_suffixe text, p_montant numeric) returns jsonb language sql as $$
  select jsonb_build_object('piece_id', '14000000-0000-4000-8000-0000000000' || p_suffixe, 'montant', p_montant)
$$;

-- Une mutation : la fonction falsifiée (un remplacement dans son texte, l'ancre exigée), puis l'appel rejoué, dans une
-- sous-transaction annulée.
create function pg_temp.mute(p_avant text, p_apres text, p_parts jsonb) returns text language plpgsql as $$
declare
  v_def text := pg_get_functiondef('public.regler_pieces_par_mouvement(uuid, jsonb)'::regprocedure);
  v_issue text;
begin
  begin
    if position(p_avant in v_def) = 0 then
      raise exception 'ANCRE_ABSENTE';
    end if;
    execute replace(v_def, p_avant, p_apres);
    v_issue := pg_temp.regle(p_parts);
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := 'la falsification : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  return v_issue;
end $$;

do $essai$
declare
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant uuid := '14000000-0000-4000-8000-0000000000d1';
  sens constant text := ' va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.';
  sans_montant constant text := ' n''a pas de montant lu : saisis-le avant de la régler avec d''autres.';
  marquee boolean := exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.regler_pieces_par_mouvement(uuid, jsonb)')
                              and position('refus_sans_tiers' in p.prosrc) > 0);
  b1 text; c1 text; c2 text; c3 text; c4a text; issue text;
begin
  -- ══ Le jeu ══
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais)
    values (d, 'ESSAI REFUS SANS TIERS', cabinet, 'tresorerie', '455000');
  insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece, montant_ht, montant_tva,
                      montant_ttc, tiers) values
    ('14000000-0000-4000-8000-0000000000b1', d, d || '/essai-140-a.pdf', 'essai-140-a.pdf', repeat('a', 64), 'achat', 'a_valider', '2026-02-20', 1200, 0, 1200, '  TIERS   FICTIF 140 '),
    ('14000000-0000-4000-8000-0000000000b2', d, d || '/essai-140-b.pdf', 'essai-140-b.pdf', repeat('b', 64), 'achat', 'a_valider', '2026-03-05', null, null, null, 'TIERS FICTIF 140'),
    ('14000000-0000-4000-8000-0000000000b3', d, d || '/essai-140-c.pdf', 'essai-140-c.pdf', repeat('c', 64), 'achat', 'a_valider', null, null, null, null, null),
    ('14000000-0000-4000-8000-0000000000b4', d, d || '/essai-140-d.pdf', 'essai-140-d.pdf', repeat('d', 64), 'achat', 'a_valider', '2026-03-10', -100, 0, -100, 'TIERS FICTIF 140'),
    ('14000000-0000-4000-8000-0000000000b5', d, d || '/essai-140-e.pdf', 'essai-140-e.pdf', repeat('e', 64), 'vente', 'a_valider', null, 300, 0, 300, '   '),
    ('14000000-0000-4000-8000-0000000000b6', d, d || '/essai-140-f.pdf', 'essai-140-f.pdf', repeat('f', 64), 'achat', 'a_valider', '2026-01-31', 1234567.89, 0, 1234567.89, 'TIERS FICTIF 140');
  insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut)
    values ('14000000-0000-4000-8000-0000000000a1', d, '2026-03-15', 'LIBELLE FICTIF 140', -1100, 'non_rapprochee');

  if not marquee then
    perform pg_temp.verdict('0. EN ATTENTE de la préparée n° 140 refus_sans_tiers (PATIENT-SQL-Q1)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    issue := pg_temp.regle(jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('b2', -100)));
    perform pg_temp.verdict('0b. sans elle, le défaut se reproduit : le refus d''hier nomme la pièce sans montant par son tiers', issue,
      issue = '22023 La pièce « TIERS FICTIF 140 »' || sans_montant);
    return;
  end if;

  -- ══ RT-A. Le catalogue ══
  perform pg_temp.verdict('RT-A1. le virement groupé sous les droits de l''appelant, son chemin fixé, à l''empreinte du corps de la n° 140, exécutable par authenticated, pas par anon',
    (select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') || ' ' || md5(replace(p.prosrc, chr(13), '')) from pg_proc p
      where p.oid = 'public.regler_pieces_par_mouvement(uuid, jsonb)'::regprocedure)
      || ' ' || has_function_privilege('authenticated', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute')
      || ' ' || has_function_privilege('anon', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute'),
    (select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') || ' ' || md5(replace(p.prosrc, chr(13), '')) from pg_proc p
      where p.oid = 'public.regler_pieces_par_mouvement(uuid, jsonb)'::regprocedure)
      || ' ' || has_function_privilege('authenticated', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute')
      || ' ' || has_function_privilege('anon', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute')
      = 'false search_path=public 0e7ee186f9f2dc3fa0d989d6bbaf28ea true false');

  -- ══ RT-B. La pièce sans montant lu : sa date seule ══
  b1 := pg_temp.regle(jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('b2', -100)));
  perform pg_temp.verdict('RT-B1. une pièce sans montant lu, datée : « du 05/03/2026 »', b1,
    b1 = '22023 La pièce du 05/03/2026 n''a pas de montant lu : saisis-le avant de la régler avec d''autres.');
  issue := pg_temp.regle(jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('b3', -100)));
  perform pg_temp.verdict('RT-B2. une pièce sans montant lu ni date : « sans date », ni son fichier ni son tiers nul', issue,
    issue = '22023 La pièce sans date n''a pas de montant lu : saisis-le avant de la régler avec d''autres.');
  issue := pg_temp.regle(jsonb_build_array(pg_temp.part('b3', -100), pg_temp.part('b2', -1000)));
  perform pg_temp.verdict('RT-B3a. deux pièces sans montant : la première dans l''ordre des parts (PC, puis PB)', issue,
    issue = '22023 La pièce sans date n''a pas de montant lu : saisis-le avant de la régler avec d''autres.');
  issue := pg_temp.regle(jsonb_build_array(pg_temp.part('b2', -1000), pg_temp.part('b3', -100)));
  perform pg_temp.verdict('RT-B3b. … et dans l''autre ordre (PB, puis PC)', issue,
    issue = '22023 La pièce du 05/03/2026 n''a pas de montant lu : saisis-le avant de la régler avec d''autres.');

  -- ══ RT-C. La part à contre-sens : sa date et son montant TTC ══
  c1 := pg_temp.regle(jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('b4', -100)));
  perform pg_temp.verdict('RT-C1. l''avoir payé par une sortie : sa date, son montant précédé du moins typographique', c1,
    c1 = '22023 La part de la pièce du 10/03/2026 (−100,00 €) va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.');
  c2 := pg_temp.regle(jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('b5', -100)));
  perform pg_temp.verdict('RT-C2. la vente sans date réglée par une sortie : « sans date (300,00 €) », ni son fichier ni son tiers blanc', c2,
    c2 = '22023 La part de la pièce sans date (300,00 €) va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.');
  c3 := pg_temp.regle(jsonb_build_array(pg_temp.part('b1', -1200), pg_temp.part('b6', 100)));
  perform pg_temp.verdict('RT-C3. un grand montant, sans séparateur ni point : « (1234567,89 €) »', c3,
    c3 = '22023 La part de la pièce du 31/01/2026 (1234567,89 €) va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.');
  c4a := pg_temp.regle(jsonb_build_array(pg_temp.part('b6', 100), pg_temp.part('b4', -100), pg_temp.part('b1', -1100)));
  perform pg_temp.verdict('RT-C4a. deux parts à contre-sens : la première dans l''ordre des parts (PF, puis PD)', c4a,
    c4a = '22023 La part de la pièce du 31/01/2026 (1234567,89 €) va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.');
  issue := pg_temp.regle(jsonb_build_array(pg_temp.part('b4', -100), pg_temp.part('b6', 100), pg_temp.part('b1', -1100)));
  perform pg_temp.verdict('RT-C4b. … et dans l''autre ordre (PD, puis PF)', issue,
    issue = '22023 La part de la pièce du 10/03/2026 (−100,00 €) va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.');
  issue := pg_temp.regle(jsonb_build_array(pg_temp.part('b2', -1000), pg_temp.part('b4', -100)));
  perform pg_temp.verdict('RT-C5. une pièce sans montant et une part à contre-sens : le montant d''abord, comme hier', issue,
    issue = '22023 La pièce du 05/03/2026 n''a pas de montant lu : saisis-le avant de la régler avec d''autres.');

  -- ══ RT-D. Le reste, comme hier ══
  issue := pg_temp.regle(jsonb_build_array(pg_temp.part('b1', -1200), pg_temp.part('b4', 100)));
  perform pg_temp.verdict('RT-D1. le contrôle positif : la facture et son avoir déduit, accepté', issue, issue = 'OK 2');
  issue := pg_temp.regle(jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('b4', 50)));
  perform pg_temp.verdict('RT-D2. des parts qui ne font pas le mouvement : les mots d''hier', issue,
    issue = '22023 Les parts font 950,00 € au lieu des 1100,00 € du mouvement.');
  issue := pg_temp.regle(jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('bf', -100)));
  perform pg_temp.verdict('RT-D3. une pièce qui n''existe pas : les mots d''hier', issue,
    issue = '22023 Cette pièce n''existe pas pour ce dossier.');

  -- ══ RT-E. Aucun refus rendu ne porte le tiers, un fichier ni le libellé du mouvement ══
  perform pg_temp.verdict('RT-E1. ni « TIERS », ni « FICTIF », ni « essai-140 », ni « LIBELLE » dans les refus rendus',
    (select count(*) || ' refus rendus, ' || count(*) filter (where r.rendu ~ '(TIERS|FICTIF|essai-140|LIBELLE)') || ' qui en portent'
       from rt_rendu r where r.rendu like '22023 %'),
    (select count(*) = 12 and count(*) filter (where r.rendu ~ '(TIERS|FICTIF|essai-140|LIBELLE)') = 0 from rt_rendu r where r.rendu like '22023 %'));

  -- ══ Les mutations ══
  issue := pg_temp.mute($a$select case when p.date_piece is null then 'sans date' else 'du ' || to_char(p.date_piece, 'DD/MM/YYYY') end into v_nom$a$,
    'select p.tiers into v_nom', jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('b2', -100)));
  insert into rt_mutation (mutation, observe, mord) values ('M1 — le tiers de nouveau dans le refus de la pièce sans montant (RT-B1)',
    issue, issue is distinct from b1 and issue = '22023 La pièce TIERS FICTIF 140' || sans_montant);
  issue := pg_temp.mute($a$then 'sans date' else 'du ' || to_char(p.date_piece, 'DD/MM/YYYY') end
         || ' ('$a$, $a$then p.nom_fichier else 'du ' || to_char(p.date_piece, 'DD/MM/YYYY') end
         || ' ('$a$, jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('b5', -100)));
  insert into rt_mutation (mutation, observe, mord) values ('M2 — le fichier de la pièce sans date dans le refus du contre-sens (RT-C2)',
    issue, issue is distinct from c2 and issue = '22023 La part de la pièce essai-140-e.pdf (300,00 €)' || sens);
  issue := pg_temp.mute($a$case when p.montant_ttc < 0 then '−' else '' end$a$, $a$''$a$,
    jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('b4', -100)));
  insert into rt_mutation (mutation, observe, mord) values ('M3 — le signe de l''avoir perdu (RT-C1)',
    issue, issue is distinct from c1 and issue = '22023 La part de la pièce du 10/03/2026 (100,00 €)' || sens);
  issue := pg_temp.mute($a$'DD/MM/YYYY') end into v_nom$a$, $a$'YYYY-MM-DD') end into v_nom$a$,
    jsonb_build_array(pg_temp.part('b1', -1000), pg_temp.part('b2', -100)));
  insert into rt_mutation (mutation, observe, mord) values ('M4 — la date à l''envers (RT-B1)',
    issue, issue is distinct from b1 and issue = '22023 La pièce du 2026-03-05' || sans_montant);
  issue := pg_temp.mute($a$   where p.montant_ttc is null or p.montant_ttc = 0
   order by e.rang$a$, $a$   where p.montant_ttc is null or p.montant_ttc = 0
   order by e.rang desc$a$, jsonb_build_array(pg_temp.part('b3', -100), pg_temp.part('b2', -1000)));
  insert into rt_mutation (mutation, observe, mord) values ('M5 — la dernière pièce sans montant au lieu de la première (RT-B3a)',
    issue, issue = '22023 La pièce du 05/03/2026' || sans_montant);
  issue := pg_temp.mute($a$else -sign(p.montant_ttc) end
   order by e.rang$a$, $a$else -sign(p.montant_ttc) end
   order by e.rang desc$a$, jsonb_build_array(pg_temp.part('b6', 100), pg_temp.part('b4', -100), pg_temp.part('b1', -1100)));
  insert into rt_mutation (mutation, observe, mord) values ('M6 — la dernière part à contre-sens au lieu de la première (RT-C4a)',
    issue, issue is distinct from c4a and issue = '22023 La part de la pièce du 10/03/2026 (−100,00 €)' || sens);
  issue := pg_temp.mute($a$replace(to_char(abs(p.montant_ttc), 'FM999999999990.00'), '.', ',')$a$,
    $a$to_char(abs(p.montant_ttc), 'FM999999999990.00')$a$, jsonb_build_array(pg_temp.part('b1', -1200), pg_temp.part('b6', 100)));
  insert into rt_mutation (mutation, observe, mord) values ('M7 — le point décimal au lieu de la virgule (RT-C3)',
    issue, issue is distinct from c3 and issue = '22023 La part de la pièce du 31/01/2026 (1234567.89 €)' || sens);
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from rt_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from rt_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from rt_verdict) || ' en faute / ' || (select count(*) from rt_verdict) || ' ; '
  || (select count(*) filter (where mord) from rt_mutation) || ' mutations sur ' || (select count(*) from rt_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
