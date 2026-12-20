-- LE VÉHICULE DE TOURISME AUX FRAIS RÉELS, EN BASE (conception 65 ; la migration `vehicules_au_reel`, préparée puis appliquée avec
-- le refus inverse de la 35 le jour de la levée, supabase/schema/…_vehicules_au_reel.sql). Le récit : HISTORIQUE.md,
-- « 04/12/2026 — LE VÉHICULE AUX FRAIS RÉELS, EN BASE (PRÉPARÉE 28) ». À rejouer après toute migration qui touche
-- `vehicules_au_reel`, sa garde, `immobilisations`, `vehicules` (le cadre 7), `frontiere_validation`, `exercice_fige` ou la porte
-- d'accès. SANS LA MIGRATION (la table absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : les colonnes (type, nullité, défaut), les contraintes, la policy du cabinet (`to authenticated`), les
--      déclencheurs — la porte d'abord, la garde security definer sur toute écriture —, la garde qu'aucun rôle de session
--      n'exécute ;
--   2. LE CABINET pose la ligne d'un bien et celle d'une location, la change et la retire ; `modifiee_le` tenue par la base ; le
--      client ne la pose pas (la porte, 42501), ne la voit ni ne la change ;
--   3. LES REFUS DE LA GARDE : un bien d'un autre dossier, une année avant l'acquisition, une année au barème kilométrique (une
--      ligne du cadre 7 sans kilomètres, ou celle d'un autre dossier, n'y tient pas l'année), un bien ou un dossier qui change ;
--   4. LES CONTRAINTES DE LIGNE, chacune sous son nom : une seconde ligne du même bien ou de la même location dans l'année, la part
--      professionnelle hors de ses bornes, le CO2 sans sa norme ou hors de 0 à 999, la norme que la première immatriculation
--      contredit (aux deux bords du 1er mars 2020), un genre ou une norme inconnus, un bien qui porte un libellé, une location sans
--      libellé ni début, un libellé sur deux lignes, trop long ou non rogné, un loyer hors du plafond ou négatif, une location qui
--      finit avant de commencer ou ne touche pas l'année, une année hors de 2000 à 2100 ;
--   5. LE FIGEMENT : un exercice 2025 validé — une ligne de 2025 ne se pose, ne change ni ne se retire plus, au chef comme au
--      propriétaire hors de la RLS, ni par le retrait de son bien (la cascade) ; 2024, figée par la validation de 2025, non plus ;
--      une ligne de 2026 change encore, sans passer en 2025 ; la suppression du dossier emporte tout ;
--   6. LES LOYERS DE L'ANNÉE (VEHLOC-Q1 (B), l'amendement du 07/12/2026 ; au montant que leurs pièces retiennent en charge,
--      VEHLOC2-Q1 (B), que la base ne convertit pas) : une location les porte, hors du plafond aussi ; négatifs ou sur un bien du
--      registre, refusés sous leur contrainte ;
--   7. MEDS2-Q4 (B) : l'auteur, la création et `modifiee_le` tenus par la base — le membre d'équipe des essais
--      (outils/membre-d-essai/, pas super-administrateur, assigné à DA dans la transaction) les dit, la base les remplace ; le chef,
--      super-administrateur (la restauration), les redit à l'insertion, gardés ; une modification, du chef comme du membre, ne
--      déplace ni l'auteur ni la création ;
--   8. LE VERROU de l'année du dossier, exclusif, que la garde prend avant de lire le cadre 7 (relu dans `pg_locks`) ;
--   9. LE REFUS INVERSE (la préparée 35, `bareme_hors_des_vehicules_au_reel`, VEHPLAF-Q7 (A)), dans ses DEUX états : sans elle, des
--      kilomètres au cadre 7 se posent encore sur une année au réel (la limite connue de la 28 seule) ; avec elle, refusés — à
--      l'insertion, par la mise à jour des kilomètres ou de l'année, pour le chef comme pour le propriétaire hors de la RLS —, une
--      ligne sans kilomètres, une autre année ou un autre dossier acceptés ; son déclencheur à sa place et le même verrou.
--  10. LA PRÉPARÉE 65 (`part_professionnelle_des_biens`, conception 71) : sa garde inverse sur cette table se compte au catalogue
--      quand elle est en base, dans ses deux états (partProfessionnelleDesBiens.sql l'éprouve).
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c0e28000-0000-4000-8000`) : DA, ses biens BV (une voiture de
-- 30 000 € acquise le 15 mars 2024) et BW (acquise le 10 janvier 2025) ; DS, son bien BS. Chaque étape se joue dans sa
-- sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts voyagent dans un
-- réglage LOCAL à la transaction (`essai.vehicules_au_reel`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction,
-- ne contient aucune instruction de suppression hors des gestes éprouvés (annulés), et ne rend rien qui dépende d'une ligne hors
-- de ses dossiers. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  -- Le membre d'équipe des essais (ESSAIS-Q1), qui n'est pas super-administrateur : la base impose ce qu'il dit des traces.
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := 'c0e28000-0000-4000-8000-0000000000d1';
  ds constant text := 'c0e28000-0000-4000-8000-0000000000d2';
  bv constant text := 'c0e28000-0000-4000-8000-0000000000b1';
  bw constant text := 'c0e28000-0000-4000-8000-0000000000b2';
  bs constant text := 'c0e28000-0000-4000-8000-0000000000b4';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regclass('public.vehicules_au_reel') is not null;
  -- La préparée 35 (le refus inverse) : ses étapes attendent le refus avec elle, l'acceptation sans elle.
  inverse constant boolean := to_regprocedure('public.garder_bareme_hors_des_vehicules_au_reel()') is not null;
  -- La préparée 65 (`part_professionnelle_des_biens`, conception 71) pose sur cette table sa garde inverse : un déclencheur de plus.
  parts_des_biens constant boolean := to_regprocedure('public.garder_vehicules_au_reel_hors_des_parts_des_biens()') is not null;
  valide_2025 constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration) values ('{DA}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0,
    repeat('0', 64), '{}'::jsonb);$q$;
  -- La ligne du bien BV pour l'année {A} : une voiture particulière, 120 g en WLTP, 12 000 km professionnels sur 20 000.
  bien constant text := $q$insert into vehicules_au_reel (dossier_id, annee, immobilisation_id, genre, norme_co2, co2,
    premiere_mise_en_circulation, part_pro_numerateur, part_pro_denominateur) values ('{DA}', {A}, '{BV}', 'voiture_particuliere',
    'wltp', 120, '2024-03-01', 12000, 20000);$q$;
  -- Une location de l'année 2026 ; {X} se remplace par ce qui varie : le libellé, le genre, le loyer, les dates (dans cet ordre).
  location constant text := $q$insert into vehicules_au_reel (dossier_id, annee, libelle, genre, part_pro_numerateur,
    part_pro_denominateur, loyer_non_deductible, location_debut, location_fin) values ('{DA}', 2026, {X}, 7, 10, {LOYER});$q$;
  loue constant text := $q$'ESSAI LLD', 'voiture_particuliere'$q$;
  -- Une location à usage mixte de 2026 et ses loyers de l'année ; {G} le genre, {L} les loyers (VEHLOC-Q1 (B)).
  loyers constant text := $q$insert into vehicules_au_reel (dossier_id, annee, libelle, genre, part_pro_numerateur, part_pro_denominateur,
    loyers_de_l_annee, location_debut) values ('{DA}', 2026, 'ESSAI LLD', '{G}', 7, 10, {L}, '2026-01-01');$q$;
  -- La ligne du bien BV pour 2026 avec ses traces dites : l'auteur {P}, la création et la modification au 3 février 2001.
  tracee constant text := $q$insert into vehicules_au_reel (dossier_id, annee, immobilisation_id, genre, part_pro_numerateur,
    part_pro_denominateur, cree_par, cree_le, modifiee_le) values ('{DA}', 2026, '{BV}', 'voiture_particuliere', 12000, 20000, '{P}',
    '2001-02-03 04:05:06+00', '2001-02-03 04:05:06+00');$q$;
  -- La même, posée sous la session du super-administrateur (le chef) : la forme d'une restauration, qui garde les traces dites.
  restauree constant text := $q$select set_config('request.jwt.claims', '{"sub": "{CHEF}", "role": "authenticated"}', true);$q$
    || replace(tracee, '{P}', '{MEMBRE}') || $q$ select set_config('request.jwt.claims', '', true);$q$;
  -- Les traces relues : l'auteur {P} et la création du 3 février 2001 gardés, la modification à l'instant.
  traces_gardees constant text := $q$(select (cree_par = '{P}')::text || ' ' || (cree_le = '2001-02-03 04:05:06+00')::text || ' '
    || (modifiee_le = now())::text from vehicules_au_reel where immobilisation_id = '{BV}')$q$;
  -- Le verrou exclusif de l'année {A} du dossier DA, pris dans cette transaction (la clé à deux entiers des deux gardes).
  verrou constant text := $q$(select count(*)::text from pg_locks l where l.locktype = 'advisory' and l.pid = pg_backend_pid()
    and l.mode = 'ExclusiveLock' and l.objsubid = 2 and l.classid = (hashtext('vehicules_au_reel_et_bareme')::bigint & 4294967295)::oid
    and l.objid = (hashtext('{DA}/{A}')::bigint & 4294967295)::oid)$q$;
  refus_inverse constant text := 'Le dossier tient cette année un véhicule aux frais réels, ce qui exclut le barème kilométrique pour '
    || 'tous ses véhicules (cadre 7 de la 2035) : retirez-le des frais réels avant d''y saisir des kilomètres.';
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.vehicules_au_reel', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration vehicules_au_reel (conception 65)', 'ok', true,
      'observe', 'absente : un véhicule ne se tient pas encore aux frais réels ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI VEHICULE DA', cabinet, 'tresorerie', '455000'),
      (ds::uuid, 'ESSAI VEHICULE DS', cabinet, 'tresorerie', '455000');
    insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition, duree_annees) values
      (bv::uuid, da::uuid, 'ESSAI VEHICULE BV', 30000, '2024-03-15', 5),
      (bw::uuid, da::uuid, 'ESSAI VEHICULE BW', 20000, '2025-01-10', 5),
      (bs::uuid, ds::uuid, 'ESSAI VEHICULE BS', 30000, '2024-03-15', 5);
    insert into dossier_assignations (dossier_id, user_id) values (da::uuid, membre::uuid);

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef` ou `client` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : colonnes, contraintes, policy du cabinet, déclencheurs (la porte d''abord), la garde qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text, ', ' order by a.attnum)
             from pg_attribute a where a.attrelid = 'public.vehicules_au_reel'::regclass and a.attnum > 0 and not a.attisdropped)
           || ' | ' || (select string_agg(c.conname, ',' order by c.conname collate "C") from pg_constraint c
                         where c.conrelid = 'public.vehicules_au_reel'::regclass)
           || ' | ' || (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' || pg_get_expr(p.polqual, p.polrelid)
                                          || ' ' || (select string_agg(r::regrole::text, ',') from unnest(p.polroles) r), ' ; ' order by p.polname)
                         from pg_policy p where p.polrelid = 'public.vehicules_au_reel'::regclass and not (p.polname = 'deux_facteurs' and not p.polpermissive))
           || ' | ' || (select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text, ' ; ' order by t.tgname collate "C")
                         from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                        where t.tgrelid = 'public.vehicules_au_reel'::regclass and not t.tgisinternal)
           || ' | ' || (has_function_privilege('authenticated', 'public.garder_vehicules_au_reel()', 'execute')
                        or has_function_privilege('anon', 'public.garder_vehicules_au_reel()', 'execute'))::text$q$,
        'OK', 'id uuid true true, dossier_id uuid true false, annee integer true false, immobilisation_id uuid false false, libelle text false false, '
          || 'genre text true false, norme_co2 text false false, co2 integer false false, premiere_mise_en_circulation date false false, '
          || 'part_pro_numerateur integer true false, part_pro_denominateur integer true false, loyer_non_deductible numeric(14,2) false false, '
          || 'loyers_de_l_annee numeric(14,2) false false, location_debut date false false, location_fin date false false, cree_par uuid false true, cree_le timestamp with time zone true true, '
          || 'modifiee_le timestamp with time zone true true'
          || ' | vehicules_au_reel_annee,vehicules_au_reel_bien_ou_location,vehicules_au_reel_co2,vehicules_au_reel_dossier_id_fkey,vehicules_au_reel_genre,'
          || 'vehicules_au_reel_immobilisation_id_fkey,vehicules_au_reel_libelle,vehicules_au_reel_location,vehicules_au_reel_location_dans_l_annee,'
          || 'vehicules_au_reel_loyer,vehicules_au_reel_loyers,vehicules_au_reel_norme,vehicules_au_reel_norme_et_immatriculation,vehicules_au_reel_part_pro,vehicules_au_reel_pkey,'
          || 'vehicules_au_reel_un_bien_par_annee,vehicules_au_reel_une_location_par_annee'
          || ' | vehicules_au_reel_cabinet * true admin_du_dossier(dossier_id) authenticated'
          || ' | _acces_avant_les_gardes 23 acces_avant_les_gardes false ; vehicules_au_reel_garde 31 garder_vehicules_au_reel true'
          || case when parts_des_biens then ' ; vehicules_au_reel_hors_des_parts_des_biens 23 garder_vehicules_au_reel_hors_des_parts_des_biens true' else '' end
          || ' | false'),
      (2, '2. le chef pose la ligne 2026 du bien BV : acceptée, telle qu''il la dit',
        null, 'chef', replace(bien, '{A}', '2026'),
        $q$(select genre || ' ' || norme_co2 || ' ' || co2 || ' ' || premiere_mise_en_circulation::text || ' ' || part_pro_numerateur || '/' || part_pro_denominateur
             from vehicules_au_reel where immobilisation_id = '{BV}' and annee = 2026)$q$, 'OK', 'voiture_particuliere wltp 120 2024-03-01 12000/20000'),
      (3, '2b. l''année de l''acquisition (2024) : acceptée',
        null, 'chef', replace(bien, '{A}', '2024'),
        $q$(select count(*)::text from vehicules_au_reel where immobilisation_id = '{BV}' and annee = 2024)$q$, 'OK', '1'),
      (4, '2c. le chef pose une location de 2026, sans CO2 ni norme : acceptée',
        null, 'chef', replace(replace(location, '{X}', loue), '{LOYER}', $q$1234.56, '2026-06-01', null$q$),
        $q$(select libelle || ' ' || loyer_non_deductible::text || ' ' || location_debut::text || ' ' || coalesce(co2::text, 'sans CO2')
             from vehicules_au_reel where dossier_id = '{DA}' and libelle is not null)$q$, 'OK', 'ESSAI LLD 1234.56 2026-06-01 sans CO2'),
      (5, '2d. le chef la change : modifiee_le avance (tenue par la base)',
        replace(bien, '{A}', '2026') || $q$ update vehicules_au_reel set modifiee_le = '2000-01-01' where immobilisation_id = '{BV}';$q$,
        'chef', $q$update vehicules_au_reel set part_pro_numerateur = 15000 where immobilisation_id = '{BV}';$q$,
        $q$(select part_pro_numerateur || ' ' || (modifiee_le > '2000-01-02')::text from vehicules_au_reel where immobilisation_id = '{BV}')$q$, 'OK', '15000 true'),
      (6, '2e. le chef la retire',
        replace(bien, '{A}', '2026'), 'chef', $q$delete from vehicules_au_reel where immobilisation_id = '{BV}';$q$,
        $q$(select count(*)::text from vehicules_au_reel where dossier_id = '{DA}')$q$, 'OK', '0'),
      (7, '2f. le client ne la pose pas : la porte refuse',
        null, 'client', replace(bien, '{A}', '2026'),
        null, '42501', 'new row violates row-level security policy for table "vehicules_au_reel"'),
      (8, '2g. le client ne la voit ni ne la change',
        replace(bien, '{A}', '2026'), 'client', $q$update vehicules_au_reel set part_pro_numerateur = 1 where true;$q$,
        $q$(select part_pro_numerateur::text from vehicules_au_reel where immobilisation_id = '{BV}')$q$, 'OK', '12000'),
      (9, '3. le bien d''un autre dossier : refusé',
        null, 'chef', replace(replace(bien, '{A}', '2026'), '{BV}', '{BS}'),
        null, '23514', 'Ce bien n''est pas au registre de ce dossier.'),
      (10, '3b. une année avant l''acquisition : refusée',
        null, 'chef', replace(bien, '{A}', '2023'),
        null, '23514', 'L''année précède l''acquisition du véhicule.'),
      (11, '3c. une année au barème kilométrique : refusée',
        $q$insert into vehicules (dossier_id, annee, km_professionnel) values ('{DA}', 2026, 1000);$q$, 'chef', replace(bien, '{A}', '2026'),
        null, '23514', 'Le dossier tient cette année au barème kilométrique (cadre 7 de la 2035), qui vaut pour tous ses véhicules : aucun n''y est aux frais réels.'),
      (12, '3d. une ligne du cadre 7 sans kilomètres ne tient pas l''année au barème : acceptée',
        $q$insert into vehicules (dossier_id, annee, km_professionnel) values ('{DA}', 2026, 0);$q$, 'chef', replace(bien, '{A}', '2026'),
        $q$(select count(*)::text from vehicules_au_reel where dossier_id = '{DA}')$q$, 'OK', '1'),
      (13, '3e. le barème d''un autre dossier ne compte pas : acceptée',
        $q$insert into vehicules (dossier_id, annee, km_professionnel) values ('{DS}', 2026, 1000);$q$, 'chef', replace(bien, '{A}', '2026'),
        $q$(select count(*)::text from vehicules_au_reel where dossier_id = '{DA}')$q$, 'OK', '1'),
      (14, '3f. le bien d''une ligne qui change : refusé',
        replace(bien, '{A}', '2026'), 'chef', $q$update vehicules_au_reel set immobilisation_id = '{BW}' where immobilisation_id = '{BV}';$q$,
        null, '23514', 'Une ligne ne change ni de dossier ni de véhicule%'),
      (15, '3g. le dossier d''une location qui change : refusé',
        replace(replace(location, '{X}', loue), '{LOYER}', $q$null, '2026-06-01', null$q$), 'chef',
        $q$update vehicules_au_reel set dossier_id = '{DS}' where dossier_id = '{DA}';$q$,
        null, '23514', 'Une ligne ne change ni de dossier ni de véhicule%'),
      (16, '4. une seconde ligne du même bien la même année : refusée',
        replace(bien, '{A}', '2026'), 'chef', replace(bien, '{A}', '2026'),
        null, '23505', 'duplicate key value violates unique constraint "vehicules_au_reel_un_bien_par_annee"%'),
      (17, '4b. deux locations sous le même libellé la même année : refusées',
        replace(replace(location, '{X}', loue), '{LOYER}', $q$null, '2026-06-01', null$q$), 'chef',
        replace(replace(location, '{X}', loue), '{LOYER}', $q$null, '2026-09-01', null$q$),
        null, '23505', 'duplicate key value violates unique constraint "vehicules_au_reel_une_location_par_annee"%'),
      (18, '4c. une part professionnelle au-delà du tout : refusée',
        null, 'chef', replace(replace(bien, '{A}', '2026'), '12000, 20000', '3, 2'),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_part_pro"%'),
      (19, '4d. un total de la part au-delà de 1 000 000 : refusé',
        null, 'chef', replace(replace(bien, '{A}', '2026'), '12000, 20000', '1000001, 1000001'),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_part_pro"%'),
      (20, '4e. une part nulle : refusée',
        null, 'chef', replace(replace(bien, '{A}', '2026'), '12000, 20000', '0, 10'),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_part_pro"%'),
      (21, '4f. un taux de CO2 sans sa norme : refusé',
        null, 'chef', replace(replace(bien, '{A}', '2026'), $q$'wltp', 120$q$, 'null, 120'),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_co2"%'),
      (22, '4g. un taux de CO2 au-delà de 999 : refusé',
        null, 'chef', replace(replace(bien, '{A}', '2026'), $q$'wltp', 120$q$, $q$'wltp', 1000$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_co2"%'),
      (23, '4h. la norme WLTP pour une première immatriculation de 2019 : refusée',
        null, 'chef', replace(replace(bien, '{A}', '2026'), '2024-03-01', '2019-06-01'),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_norme_et_immatriculation"%'),
      (24, '4i. l''ancienne norme pour une première immatriculation du 1er mars 2020 : refusée',
        null, 'chef', replace(replace(replace(bien, '{A}', '2026'), '2024-03-01', '2020-03-01'), $q$'wltp'$q$, $q$'nedc'$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_norme_et_immatriculation"%'),
      (25, '4j. un genre inconnu : refusé',
        null, 'chef', replace(replace(bien, '{A}', '2026'), $q$'voiture_particuliere'$q$, $q$'utilitaire'$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_genre"%'),
      (26, '4k. une norme inconnue : refusée',
        null, 'chef', replace(replace(bien, '{A}', '2026'), $q$'wltp'$q$, $q$'wltq'$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_norme"%'),
      (27, '4l. un bien qui porte un libellé : refusé',
        null, 'chef', replace(replace(replace(bien, '{A}', '2026'), 'immobilisation_id,', 'immobilisation_id, libelle,'), $q$'{BV}',$q$, $q$'{BV}', 'ESSAI',$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_bien_ou_location"%'),
      (28, '4m. une location sans libellé : refusée',
        null, 'chef', replace(replace(location, '{X}', $q$null, 'voiture_particuliere'$q$), '{LOYER}', $q$null, '2026-06-01', null$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_bien_ou_location"%'),
      (29, '4n. une location sans date de début : refusée',
        null, 'chef', replace(replace(location, '{X}', loue), '{LOYER}', 'null, null, null'),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_bien_ou_location"%'),
      (30, '4o. un libellé sur deux lignes : refusé',
        null, 'chef', replace(replace(location, '{X}', $q$'ESSAI' || chr(10) || 'LLD', 'voiture_particuliere'$q$), '{LOYER}', $q$null, '2026-06-01', null$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_libelle"%'),
      (31, '4p. un libellé de 81 caractères : refusé',
        null, 'chef', replace(replace(location, '{X}', $q$repeat('A', 81), 'voiture_particuliere'$q$), '{LOYER}', $q$null, '2026-06-01', null$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_libelle"%'),
      (32, '4q. un libellé non rogné : refusé',
        null, 'chef', replace(replace(location, '{X}', $q$' ESSAI LLD', 'voiture_particuliere'$q$), '{LOYER}', $q$null, '2026-06-01', null$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_libelle"%'),
      (33, '4r. un loyer non déductible hors du plafond : refusé',
        null, 'chef', replace(replace(location, '{X}', $q$'ESSAI LLD', 'hors_du_plafond'$q$), '{LOYER}', $q$100, '2026-06-01', null$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_loyer"%'),
      (34, '4s. un loyer non déductible négatif : refusé',
        null, 'chef', replace(replace(location, '{X}', loue), '{LOYER}', $q$-0.01, '2026-06-01', null$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_loyer"%'),
      (35, '4t. une location qui finit avant de commencer : refusée',
        null, 'chef', replace(replace(location, '{X}', loue), '{LOYER}', $q$null, '2026-06-01', '2026-05-31'$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_location"%'),
      (36, '4u. une location qui commence après l''année : refusée',
        null, 'chef', replace(replace(location, '{X}', loue), '{LOYER}', $q$null, '2027-01-01', null$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_location_dans_l_annee"%'),
      (37, '4v. une location finie avant l''année : refusée',
        null, 'chef', replace(replace(location, '{X}', loue), '{LOYER}', $q$null, '2025-01-01', '2025-12-31'$q$),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_location_dans_l_annee"%'),
      (38, '4w. une année hors de 2000 à 2100 : refusée',
        null, 'chef', replace(replace(replace(location, '{X}', loue), '{LOYER}', $q$null, '1999-01-01', null$q$), '2026,', '1999,'),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_annee"%'),
      (39, '5. un exercice 2025 validé : une ligne de 2025 ne se pose plus',
        valide_2025, 'chef', replace(bien, '{A}', '2025'),
        null, '23514', 'L''exercice 2025 est validé : un véhicule n''y passe plus aux frais réels.'),
      (40, '5b. … une ligne de 2025 ne change plus',
        replace(bien, '{A}', '2025') || valide_2025, 'chef', $q$update vehicules_au_reel set part_pro_numerateur = 1 where immobilisation_id = '{BV}';$q$,
        null, '23514', 'L''exercice 2025 est validé : le véhicule aux frais réels de cette année ne change plus.'),
      (41, '5c. … ni ne se porte en 2026',
        replace(bien, '{A}', '2025') || valide_2025, 'chef', $q$update vehicules_au_reel set annee = 2026 where immobilisation_id = '{BV}';$q$,
        null, '23514', 'L''exercice 2025 est validé : le véhicule aux frais réels de cette année ne change plus.'),
      (42, '5d. … ne se retire plus, ni pour le propriétaire hors de la RLS',
        replace(bien, '{A}', '2025') || valide_2025, 'proprio', $q$delete from vehicules_au_reel where immobilisation_id = '{BV}';$q$,
        null, '23514', 'L''exercice 2025 est validé : le véhicule aux frais réels de cette année ne se retire plus.'),
      (43, '5e. … ni par le retrait de son bien (la cascade)',
        replace(bien, '{A}', '2025') || valide_2025, 'proprio', $q$delete from immobilisations where id = '{BV}';$q$,
        null, '23514', 'L''exercice 2025 est validé : le véhicule aux frais réels de cette année ne se retire plus.'),
      (44, '5f. 2024, figée par la validation de 2025 : ne se pose plus',
        valide_2025, 'chef', replace(bien, '{A}', '2024'),
        null, '23514', 'L''exercice 2024 est figé par la validation de l''exercice 2025 : un véhicule n''y passe plus aux frais réels.'),
      (45, '5g. une ligne de 2026 change encore',
        replace(bien, '{A}', '2026') || valide_2025, 'chef', $q$update vehicules_au_reel set part_pro_numerateur = 1 where immobilisation_id = '{BV}';$q$,
        $q$(select part_pro_numerateur::text from vehicules_au_reel where immobilisation_id = '{BV}')$q$, 'OK', '1'),
      (46, '5h. … sans passer en 2025',
        replace(bien, '{A}', '2026') || valide_2025, 'chef', $q$update vehicules_au_reel set annee = 2025 where immobilisation_id = '{BV}';$q$,
        null, '23514', 'L''exercice 2025 est validé : un véhicule n''y passe plus aux frais réels.'),
      -- La migration `depart_du_client` (INAL5) appliquée, un dossier qui porte un exercice validé ne se supprime qu'après le
      -- téléchargement de son paquet d'archive : on l'enregistre d'abord, à l'empreinte de l'exercice (EXECUTE : la table
      -- n'existe pas avant la migration).
      (47, '5i. la suppression du dossier emporte tout',
        replace(bien, '{A}', '2025') || valide_2025
          || $q$do $p$ begin if to_regclass('public.paquets_d_archive_telecharges') is not null then
               execute 'insert into paquets_d_archive_telecharges (dossier_id, annee, empreinte_exercice, empreinte_du_manifeste, nb_fichiers, '
                 || 'nb_non_verifiees, telecharge_par) select dossier_id, annee, empreinte, repeat(''0'', 64), 2, 0, ''{CHEF}''::uuid '
                 || 'from exercices_valides where dossier_id = ''{DA}''';
             end if; end $p$;$q$,
        'proprio', $q$delete from dossiers where id = '{DA}';$q$,
        $q$(select count(*)::text from vehicules_au_reel where dossier_id = '{DA}')$q$, 'OK', '0'),
      (48, '6. une location à usage mixte porte ses loyers de l''année, au montant retenu en charge (VEHLOC-Q1 (B), VEHLOC2-Q1 (B)) : acceptée',
        null, 'chef', replace(replace(loyers, '{G}', 'voiture_particuliere'), '{L}', '6000'),
        $q$(select loyers_de_l_annee::text from vehicules_au_reel where dossier_id = '{DA}')$q$, 'OK', '6000.00'),
      (49, '6b. … hors du plafond aussi (la part personnelle d''un usage mixte)',
        null, 'chef', replace(replace(loyers, '{G}', 'hors_du_plafond'), '{L}', '0'),
        $q$(select loyers_de_l_annee::text from vehicules_au_reel where dossier_id = '{DA}')$q$, 'OK', '0.00'),
      (50, '6c. des loyers négatifs : refusés',
        null, 'chef', replace(replace(loyers, '{G}', 'voiture_particuliere'), '{L}', '-0.01'),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_loyers"%'),
      (51, '6d. un bien du registre qui porte des loyers : refusé',
        null, 'chef', replace(replace(replace(bien, '{A}', '2026'), 'part_pro_denominateur)', 'part_pro_denominateur, loyers_de_l_annee)'), '20000)', '20000, 100)'),
        null, '23514', 'new row for relation "vehicules_au_reel" violates check constraint "vehicules_au_reel_bien_ou_location"%'),
      (52, '7. le membre de l''équipe (pas super-administrateur) dit l''auteur, la création et la modification : la base les remplace',
        null, 'membre', replace(tracee, '{P}', '{CHEF}'),
        $q$(select (cree_par = '{MEMBRE}')::text || ' ' || (cree_le = now())::text || ' ' || (modifiee_le = now())::text
             from vehicules_au_reel where immobilisation_id = '{BV}')$q$, 'OK', 'true true true'),
      (53, '7b. le super-administrateur (le chef : la restauration) les redit : gardés',
        null, 'chef', replace(tracee, '{P}', '{MEMBRE}'),
        $q$(select (cree_par = '{MEMBRE}')::text || ' ' || (cree_le = '2001-02-03 04:05:06+00')::text || ' '
             || (modifiee_le = '2001-02-03 04:05:06+00')::text from vehicules_au_reel where immobilisation_id = '{BV}')$q$, 'OK', 'true true true'),
      (54, '7c. le super-administrateur modifie la ligne restaurée : ni l''auteur ni la création ne bougent, la modification avance',
        restauree, 'chef',
        $q$update vehicules_au_reel set cree_par = '{CHEF}', cree_le = '2000-01-01', modifiee_le = '2000-01-01', part_pro_numerateur = 15000
           where immobilisation_id = '{BV}';$q$,
        replace(traces_gardees, '{P}', '{MEMBRE}'), 'OK', 'true true true'),
      (55, '7d. le membre de l''équipe la modifie : de même',
        restauree, 'membre',
        $q$update vehicules_au_reel set cree_par = '{CHEF}', cree_le = '2000-01-01', modifiee_le = '2000-01-01', part_pro_numerateur = 15000
           where immobilisation_id = '{BV}';$q$,
        replace(traces_gardees, '{P}', '{MEMBRE}'), 'OK', 'true true true'),
      (56, '8. la garde prend le verrou exclusif de l''année du dossier, celui que la garde du cadre 7 de la 35 prend aussi',
        null, 'chef', replace(bien, '{A}', '2026'), replace(verrou, '{A}', '2026'), 'OK', '1'),
      (57, '9. des kilomètres au cadre 7 sur une année au réel : ' || case when inverse then 'refusés (la préparée 35)'
          else 'acceptés sans la préparée 35 (la limite connue)' end,
        replace(bien, '{A}', '2026'), 'chef', $q$insert into vehicules (dossier_id, annee, km_professionnel) values ('{DA}', 2026, 1000);$q$,
        $q$(select count(*)::text from vehicules where dossier_id = '{DA}' and annee = 2026)$q$,
        case when inverse then '23514' else 'OK' end, case when inverse then refus_inverse else '1' end),
      (58, '9b. … une ligne du cadre 7 sans kilomètres : acceptée',
        replace(bien, '{A}', '2026'), 'chef', $q$insert into vehicules (dossier_id, annee, km_professionnel) values ('{DA}', 2026, 0);$q$,
        $q$(select count(*)::text from vehicules where dossier_id = '{DA}' and annee = 2026)$q$, 'OK', '1'),
      (59, '9c. … puis ses kilomètres : ' || case when inverse then 'refusés' else 'acceptés sans la 35' end,
        replace(bien, '{A}', '2026') || $q$ insert into vehicules (dossier_id, annee, km_professionnel) values ('{DA}', 2026, 0);$q$, 'chef',
        $q$update vehicules set km_professionnel = 1000 where dossier_id = '{DA}' and annee = 2026;$q$,
        $q$(select km_professionnel::text from vehicules where dossier_id = '{DA}' and annee = 2026)$q$,
        case when inverse then '23514' else 'OK' end, case when inverse then refus_inverse else '1000' end),
      (60, '9d. … une ligne du cadre 7 portée vers l''année au réel : ' || case when inverse then 'refusée' else 'acceptée sans la 35' end,
        replace(bien, '{A}', '2026') || $q$ insert into vehicules (dossier_id, annee, km_professionnel) values ('{DA}', 2025, 1000);$q$, 'chef',
        $q$update vehicules set annee = 2026 where dossier_id = '{DA}';$q$,
        $q$(select annee::text from vehicules where dossier_id = '{DA}')$q$,
        case when inverse then '23514' else 'OK' end, case when inverse then refus_inverse else '2026' end),
      (61, '9e. … ni pour le propriétaire hors de la RLS : ' || case when inverse then 'refusés' else 'acceptés sans la 35' end,
        replace(bien, '{A}', '2026'), 'proprio', $q$insert into vehicules (dossier_id, annee, km_professionnel) values ('{DA}', 2026, 1000);$q$,
        $q$(select count(*)::text from vehicules where dossier_id = '{DA}' and annee = 2026)$q$,
        case when inverse then '23514' else 'OK' end, case when inverse then refus_inverse else '1' end),
      (62, '9f. des kilomètres sur une autre année du dossier : acceptés',
        replace(bien, '{A}', '2026'), 'chef', $q$insert into vehicules (dossier_id, annee, km_professionnel) values ('{DA}', 2025, 1000);$q$,
        $q$(select count(*)::text from vehicules where dossier_id = '{DA}')$q$, 'OK', '1'),
      (63, '9g. … ou sur la même année d''un autre dossier : acceptés',
        replace(bien, '{A}', '2026'), 'chef', $q$insert into vehicules (dossier_id, annee, km_professionnel) values ('{DS}', 2026, 1000);$q$,
        $q$(select count(*)::text from vehicules where dossier_id = '{DS}')$q$, 'OK', '1'),
      (64, '9h. des kilomètres au cadre 7 prennent le verrou de leur année ' || case when inverse then '(la garde de la 35)'
          else ': aucun sans la 35' end,
        null, 'chef', $q$insert into vehicules (dossier_id, annee, km_professionnel) values ('{DA}', 2027, 500);$q$,
        replace(verrou, '{A}', '2027'), 'OK', case when inverse then '1' else '0' end),
      (65, '9i. les déclencheurs du cadre 7 dans leur ordre, la garde de la 35 qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
             where t.tgrelid = 'public.vehicules'::regclass and not t.tgisinternal)
           || ' | ' || case when to_regprocedure('public.garder_bareme_hors_des_vehicules_au_reel()') is null then 'absente'
                else (has_function_privilege('authenticated', 'public.garder_bareme_hors_des_vehicules_au_reel()', 'execute')
                      or has_function_privilege('anon', 'public.garder_bareme_hors_des_vehicules_au_reel()', 'execute'))::text end$q$,
        'OK', '_acces_avant_les_gardes,_version_tenue_par_la_base,vehicules_figes_par_la_validation,'
          || case when inverse then 'vehicules_hors_des_frais_reels,' else '' end || 'vehicules_vers_un_autre_dossier | '
          || case when inverse then 'false' else 'absente' end)
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(replace(v_textes[i], '{DA}', da), '{DS}', ds), '{BV}', bv), '{BW}', bw), '{BS}', bs);
          v_textes[i] := replace(replace(v_textes[i], '{CHEF}', chef), '{MEMBRE}', membre);
        end loop;
        if v_textes[1] is not null then
          execute v_textes[1];
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui in ('chef', 'client', 'membre') then
              execute 'set local role authenticated';
              perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'chef' then chef when 'membre' then membre else client end,
                'role', 'authenticated')::text, true);
            end if;
            execute v_textes[2];
            reset role;
            perform set_config('request.jwt.claims', '', true);
          end if;
          set constraints all immediate;
          set constraints all deferred;
          if v_textes[3] is not null then
            execute 'select (' || v_textes[3] || ')::text' into v_obs;
          end if;
          v_msg := coalesce(v_obs, '');
        exception when others then
          v_code := sqlstate;
          v_msg := sqlerrm;
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'ESSAI';
          v_msg := sqlstate || ' ' || sqlerrm;
        end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape,
        'ok', v_code = e.code and v_msg like v_textes[4], 'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs biens, leurs véhicules ou leurs exercices validés',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, ds::uuid))
      and not exists (select 1 from immobilisations where id in (bv::uuid, bw::uuid, bs::uuid) or libelle like 'ESSAI VEHICULE%')
      and not exists (select 1 from vehicules_au_reel where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from vehicules where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from exercices_valides where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from dossier_assignations where dossier_id in (da::uuid, ds::uuid)),
    'observe', 'relu');
  perform set_config('essai.vehicules_au_reel', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.vehicules_au_reel')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
