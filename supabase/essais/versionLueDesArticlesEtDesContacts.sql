-- L'ENREGISTREMENT D'UN ARTICLE OU D'UN CONTACT REFUSÉ QUAND LA FICHE A CHANGÉ DEPUIS SA LECTURE, ÉPROUVÉ EN BASE (VERSART-Q1 (A),
-- 14/12/2026) — à rejouer par `execute_sql` après toute migration qui touche `enregistrer_article` ou `enregistrer_contact`. La
-- migration, appliquée par l'outil le 14/12/2026, en production depuis (320) :
-- supabase/schema/20261214153014_version_lue_des_articles_et_des_contacts.sql (n° 47 ; son retour : supabase/preparees/retour/) ;
-- ses deux refus sont ceux du module src/lib/versionLueDesFiches.ts, confrontés par src/lib/versionLueDesFiches.test.ts.
--
-- Ce qui se prouve ici :
--   - LE CATALOGUE : les deux fonctions restent DEFINER, au chemin fixé, que l'anonyme n'exécute pas et qu'un connecté exécute,
--     leur commentaire gardé ;
--   - LA VERSION LUE D'UNE MODIFICATION : celle de la ligne passe (nulle pour une fiche jamais modifiée ; une même date sous une
--     autre écriture) ; une autre se refuse (22023, aux mots du module), une microseconde d'écart comprise ; deux écritures de la
--     même lecture, la seconde se refuse (l'écrasement en silence que la migration ferme) ; une reprise change la version ;
--   - LA VERSION ILLISIBLE (une chaîne qui n'est pas une date, un nombre) : son refus 22023 ;
--   - CE QUI NE CHANGE PAS : sans la clé, l'enregistrement s'écrit comme hier ; une création ne la lit pas ; l'accès, la fiche
--     introuvable, retirée ou effacée se refusent avant elle, sous leurs mots d'hier ; l'import refuse la clé comme tout champ
--     qu'il ne connaît pas ;
--   - LE CLIENT « VENTES » : la même règle, pour ses articles et ses contacts ;
--   - et que RIEN ne reste en base.
-- Tout se joue dans deux dossiers JETABLES du cabinet du chef (R, redevable ; V, redevable, basculé, où le client de l'essai a un
-- accès « Ventes »), au sein d'un bloc qui s'annule entièrement à la fin (`ANNULATION_ESSAI_GLOBALE`) ; chaque contrôle dans sa
-- sous-transaction, annulée elle aussi (`ANNULATION_ESSAI`) ; les étapes « jeu » et « fait » restent jusqu'à l'annulation finale,
-- et une étape peut rendre une valeur que les suivantes citent (`{CLE}`). Une version passée se pose par le propriétaire (« fait ») :
-- dans la transaction de l'essai, toute modification date la ligne du même `now()`. Un refus se juge à son code ET à son message
-- (au mot près pour ceux du module). Le fichier se joue d'un seul appel, ne crée aucun objet et ne porte AUCUNE instruction de
-- retrait de ligne ; il ne rend rien qui dépende d'une ligne hors de ses dossiers (l'écart seul). SANS LA MIGRATION, une ligne dit
-- qu'il attend (EN ATTENTE) et rien ne s'écrit. Données FICTIVES.

do $essai$
declare
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  change_article constant text := 'Cet article a changé depuis sa lecture : le relire avant de l''enregistrer.';
  change_contact constant text := 'Ce contact a changé depuis sa lecture : le relire avant de l''enregistrer.';
  illisible_article constant text := 'La version lue d''un article se donne par la date de sa dernière modification.';
  illisible_contact constant text := 'La version lue d''un contact se donne par la date de sa dernière modification.';
  cabinet uuid;
  ids jsonb;
  verdicts jsonb := '[]'::jsonb;
  en_base boolean;
  s record;
  k text;
  ordre text;
  attendu text;
  rendu text;
  code_recu text;
  message text;
  ok boolean;
  erreur text;
  avant text;
  apres text;
begin
  en_base := (select count(*) from pg_proc p
               where p.oid in (to_regprocedure('public.enregistrer_article(uuid, uuid, jsonb)'),
                               to_regprocedure('public.enregistrer_contact(uuid, uuid, jsonb)'))
                 and strpos(p.prosrc, 'version_lue') > 0) = 2;
  if not en_base then
    perform set_config('essai.version_lue_des_fiches', jsonb_build_array(jsonb_build_object('controle',
      '00. la migration version_lue_des_articles_et_des_contacts est en base (son témoin : la clé version_lue dans les deux fonctions)',
      'genre', 'attente', 'observe', 'absente : rien ne s''est joué ni écrit', 'ok', false))::text, true);
    return;
  end if;
  select ca.cabinet_id into cabinet from cabinet_admins ca where ca.user_id = chef and ca.role = 'comptable_en_chef'
   order by ca.cabinet_id limit 1;
  if cabinet is null or exists (select 1 from cabinet_admins where user_id = client)
     or exists (select 1 from super_admins where user_id = client) then
    raise exception 'ESSAI_IMPOSSIBLE : le chef de l''essai ou le client d''essai (sans cabinet) manque';
  end if;

  ids := jsonb_build_object('CLIENT', client, 'CHEF', chef, 'CAB', cabinet,
    'DR', 'dea47000-0000-4000-8000-0000000000a1', 'DV', 'dea47000-0000-4000-8000-0000000000a2',
    'ACCES', 'dea47000-0000-4000-8000-0000000000c1', 'INCONNU', 'dea47000-0000-4000-8000-0000000000f1',
    'CHANGE_ARTICLE', change_article, 'CHANGE_CONTACT', change_contact,
    'ILLISIBLE_ARTICLE', illisible_article, 'ILLISIBLE_CONTACT', illisible_contact,
    'ART', '{"designation":"ESSAI VERSART ARTICLE","prix_unitaire_ht":10,"taux_tva":20,"nature":"services"}',
    'ART2', '{"designation":"ESSAI VERSART ARTICLE","prix_unitaire_ht":12,"taux_tva":20,"nature":"services"}',
    'CON', '{"nom":"ESSAI VERSART CONTACT","type_client":"assujetti","adresse":"Adresse fictive"}',
    'CON2', '{"nom":"ESSAI VERSART CONTACT","type_client":"assujetti","adresse":"Autre adresse fictive"}',
    -- Une version passée, la même sous une autre écriture (une heure plus loin, à une heure de décalage), et une microseconde plus tôt.
    'V1', '2026-01-02 03:04:05.678901+00', 'V1B', '2026-01-02T04:04:05.678901+01:00', 'V1C', '2026-01-02T03:04:05.6789+00:00',
    'PRIX', 'select a.prix_unitaire_ht::text from public.articles a where a.id = ',
    'ADRESSE', 'select c.adresse from public.contacts c where c.id = ');

  select string_agg(n::text, '/') into avant from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from articles)),
    ((select count(*) from contacts)), ((select count(*) from contacts_numerotation))
  ) as x(n);

  verdicts := verdicts || jsonb_build_object('controle', '00. la migration version_lue_des_articles_et_des_contacts est en base',
    'genre', 'controle', 'observe', 'présente', 'ok', true);

  begin
    for s in select * from (values
      -- (numéro, genre, contrôle, qui, ordre, code attendu ou OK, message ou valeur attendus, clé)

      -- ══ Le jeu ══════════
      ('j1', 'jeu', 'dossiers jetables R (redevable) et V (redevable, basculé)', 'proprietaire',
        $q$insert into dossiers (id, nom, cabinet_id, statut_tva, assujetti_tva, article_exoneration, ventes_par_les_factures) values
          ('{DR}', 'ESSAI VERSART R', '{CAB}', 'redevable', true, null, false),
          ('{DV}', 'ESSAI VERSART V', '{CAB}', 'redevable', true, null, true)
          returning id::text$q$, 'OK', null, null),
      ('j2', 'jeu', 'l''accès « Ventes » du client d''essai au dossier V', 'proprietaire',
        $q$insert into memberships (id, user_id, dossier_id, role, email, droit_ventes) values ('{ACCES}', '{CLIENT}', '{DV}', 'client', 'essai-versart@example.test', true) returning id::text$q$, 'OK', null, null),
      ('j3', 'jeu', 'l''article A de R, jamais modifié', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', null, '{ART}'::jsonb) a$q$, 'OK', null, 'A'),
      ('j4', 'jeu', 'l''article B de R', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', null, '{ART}'::jsonb) a$q$, 'OK', null, 'B'),
      ('j5', 'fait', 'B modifié en dernier à la version V1', 'proprietaire',
        $q$update public.articles set modifie_le = '{V1}', modifie_par = '{CHEF}' where id = '{B}' returning id::text$q$, 'OK', null, null),
      ('j6', 'jeu', 'l''article RE de R, modifié en dernier à V1, puis retiré et repris (la reprise date sa ligne)', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', null, '{ART}'::jsonb) a$q$, 'OK', null, 'RE'),
      ('j7', 'fait', 'RE à V1', 'proprietaire',
        $q$update public.articles set modifie_le = '{V1}', modifie_par = '{CHEF}' where id = '{RE}' returning id::text$q$, 'OK', null, null),
      ('j8', 'fait', 'RE retiré', 'chef', $q$select a.id::text from public.retirer_article('{DR}', '{RE}') a$q$, 'OK', null, null),
      ('j9', 'fait', 'RE repris', 'chef', $q$select a.id::text from public.reprendre_article('{DR}', '{RE}') a$q$, 'OK', null, null),
      ('j10', 'jeu', 'l''article AR de R, retiré', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', null, '{ART}'::jsonb) a$q$, 'OK', null, 'AR'),
      ('j11', 'fait', 'AR retiré', 'chef', $q$select a.id::text from public.retirer_article('{DR}', '{AR}') a$q$, 'OK', null, null),
      ('j12', 'jeu', 'l''article AV de V', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DV}', null, '{ART}'::jsonb) a$q$, 'OK', null, 'AV'),
      ('j13', 'fait', 'AV à V1', 'proprietaire',
        $q$update public.articles set modifie_le = '{V1}', modifie_par = '{CHEF}' where id = '{AV}' returning id::text$q$, 'OK', null, null),
      ('j14', 'jeu', 'le contact K de R, jamais modifié', 'chef',
        $q$select c.id::text from public.enregistrer_contact('{DR}', null, '{CON}'::jsonb) c$q$, 'OK', null, 'K'),
      ('j15', 'jeu', 'le contact C de R', 'chef',
        $q$select c.id::text from public.enregistrer_contact('{DR}', null, '{CON}'::jsonb) c$q$, 'OK', null, 'C'),
      ('j16', 'fait', 'C à V1', 'proprietaire',
        $q$update public.contacts set modifie_le = '{V1}', modifie_par = '{CHEF}' where id = '{C}' returning id::text$q$, 'OK', null, null),
      ('j17', 'jeu', 'le contact CR de R, à V1, puis retiré', 'chef',
        $q$select c.id::text from public.enregistrer_contact('{DR}', null, '{CON}'::jsonb) c$q$, 'OK', null, 'CR'),
      ('j18', 'fait', 'CR à V1', 'proprietaire',
        $q$update public.contacts set modifie_le = '{V1}', modifie_par = '{CHEF}' where id = '{CR}' returning id::text$q$, 'OK', null, null),
      ('j19', 'fait', 'CR retiré', 'chef', $q$select c.id::text from public.retirer_contact('{DR}', '{CR}') c$q$, 'OK', null, null),
      ('j20', 'jeu', 'le contact CE de R, effacé', 'chef',
        $q$select c.id::text from public.enregistrer_contact('{DR}', null, '{CON}'::jsonb) c$q$, 'OK', null, 'CE'),
      ('j21', 'fait', 'CE effacé', 'chef', $q$select c.id::text from public.effacer_contact('{DR}', '{CE}') c$q$, 'OK', null, null),
      ('j22', 'jeu', 'le contact CV de V', 'chef',
        $q$select c.id::text from public.enregistrer_contact('{DV}', null, '{CON}'::jsonb) c$q$, 'OK', null, 'CV'),
      ('j23', 'fait', 'CV à V1', 'proprietaire',
        $q$update public.contacts set modifie_le = '{V1}', modifie_par = '{CHEF}' where id = '{CV}' returning id::text$q$, 'OK', null, null),

      -- ══ 0. Le catalogue ══════════
      ('01', 'controle', 'les deux fonctions : DEFINER, au chemin fixé, que l''anonyme n''exécute pas et qu''un connecté exécute ; commentées', 'proprietaire',
        $q$select string_agg(p.proname || '=' || p.prosecdef::text || '|' || array_to_string(p.proconfig, ',')
              || '|' || has_function_privilege('anon', p.oid, 'execute')::text || '|' || has_function_privilege('authenticated', p.oid, 'execute')::text
              || '|' || (obj_description(p.oid, 'pg_proc') is not null)::text, ',' order by p.proname)
            from pg_proc p where p.oid in ('public.enregistrer_article(uuid, uuid, jsonb)'::regprocedure, 'public.enregistrer_contact(uuid, uuid, jsonb)'::regprocedure)$q$,
        'OK', 'enregistrer_article=true|search_path=public|false|true|true,enregistrer_contact=true|search_path=public|false|true|true', null),

      -- ══ 1. La version lue d'un article ══════════
      ('10', 'controle', 'A, jamais modifié, sous une version nulle : enregistré', 'chef',
        $q$select a.prix_unitaire_ht::text || '|' || (a.modifie_le is not null)::text from public.enregistrer_article('{DR}', '{A}', '{ART2}'::jsonb || '{"version_lue":null}'::jsonb) a$q$,
        'OK', '12|true', null),
      ('M10', 'mutation', 'le contrôle 10 sous la version V1, que A n''a jamais eue : refusé', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{A}', '{ART2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) a$q$,
        '22023', '{CHANGE_ARTICLE}', null),
      ('11', 'controle', 'B sous sa version V1 : enregistré', 'chef',
        $q$select a.prix_unitaire_ht::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) a$q$,
        'OK', '12', null),
      ('M11', 'mutation', 'le contrôle 11 sous une version d''une microseconde plus tôt : refusé, rien d''écrit', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":"{V1C}"}'::jsonb) a$q$,
        '22023', '{CHANGE_ARTICLE}', null),
      ('12', 'controle', 'B sous la même date écrite autrement (une heure de décalage) : enregistré', 'chef',
        $q$select a.prix_unitaire_ht::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":"{V1B}"}'::jsonb) a$q$,
        'OK', '12', null),
      ('M12', 'mutation', 'le contrôle 12 sous une version nulle, alors que B a été modifié : refusé', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":null}'::jsonb) a$q$,
        '22023', '{CHANGE_ARTICLE}', null),
      ('13', 'controle', 'deux écritures de la même lecture (V1) : la seconde se refuse, la première reste', 'chef',
        $q$select a.modifie_le::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) a ;; select a.prix_unitaire_ht::text from public.enregistrer_article('{DR}', '{B}', '{ART}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) a$q$,
        '22023', '{CHANGE_ARTICLE}', null),
      ('M13', 'mutation', 'le contrôle 13, la seconde sous la version que la première a rendue : enregistrée', 'chef',
        $q$select a.modifie_le::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) a ;; select a.prix_unitaire_ht::text from public.enregistrer_article('{DR}', '{B}', '{ART}'::jsonb || jsonb_build_object('version_lue', '{RENDU}')) a$q$,
        'OK', '10', null),
      ('14', 'controle', 'RE, retiré puis repris depuis sa version V1 : la reprise l''a changée, V1 se refuse', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{RE}', '{ART2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) a$q$,
        '22023', '{CHANGE_ARTICLE}', null),
      ('M14', 'mutation', 'le contrôle 14 sous la version que la reprise a posée : enregistré', 'chef',
        $q$select a.prix_unitaire_ht::text from public.enregistrer_article('{DR}', '{RE}', '{ART2}'::jsonb || jsonb_build_object('version_lue', (select x.modifie_le from public.articles x where x.id = '{RE}'))) a$q$,
        'OK', '12', null),
      ('15', 'controle', 'B sans la clé : enregistré comme hier, quelle que soit sa version', 'chef',
        $q$select a.prix_unitaire_ht::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb) a$q$,
        'OK', '12', null),
      ('M15', 'mutation', 'le contrôle 15 sous une version d''une microseconde plus tôt : refusé', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":"{V1C}"}'::jsonb) a$q$,
        '22023', '{CHANGE_ARTICLE}', null),

      -- ══ 2. La version illisible, et ce qui passe avant elle ══════════
      ('20', 'controle', 'une version qui n''est pas une date : refusée, aux mots du module', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":"pas une date"}'::jsonb) a$q$,
        '22023', '{ILLISIBLE_ARTICLE}', null),
      ('M20', 'mutation', 'le contrôle 20 sous la version de B : enregistré', 'chef',
        $q$select a.prix_unitaire_ht::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) a$q$,
        'OK', '12', null),
      ('21', 'controle', 'une version donnée par un nombre : refusée de même', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":5}'::jsonb) a$q$,
        '22023', '{ILLISIBLE_ARTICLE}', null),
      ('22', 'controle', 'une création ne lit pas la clé, même illisible', 'chef',
        $q$select (a.modifie_le is null)::text || '|' || a.prix_unitaire_ht::text from public.enregistrer_article('{DR}', null, '{ART2}'::jsonb || '{"version_lue":"pas une date"}'::jsonb) a$q$,
        'OK', 'true|12', null),
      ('M22', 'mutation', 'le contrôle 22 sur une modification (A) : refusé', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{A}', '{ART2}'::jsonb || '{"version_lue":"pas une date"}'::jsonb) a$q$,
        '22023', '{ILLISIBLE_ARTICLE}', null),
      ('23', 'controle', 'un article retiré, sous une version fausse : refusé comme retiré, avant la version', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{AR}', '{ART2}'::jsonb || '{"version_lue":"pas une date"}'::jsonb) a$q$,
        '22023', 'Cet article est retiré : le reprendre avant de le modifier.', null),
      ('24', 'controle', 'un article introuvable, sous une version fausse : introuvable, avant la version', 'chef',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{INCONNU}', '{ART2}'::jsonb || '{"version_lue":"pas une date"}'::jsonb) a$q$,
        'P0002', 'Article introuvable dans ce dossier.', null),
      ('25', 'controle', 'le client sur un dossier qu''il ne gère pas, sous une version fausse : l''accès d''abord', 'client',
        $q$select a.id::text from public.enregistrer_article('{DR}', '{B}', '{ART2}'::jsonb || '{"version_lue":"pas une date"}'::jsonb) a$q$,
        '42501', 'Accès refusé à ce dossier.', null),

      -- ══ 3. Le client « Ventes » ══════════
      ('30', 'controle', 'le client « Ventes » modifie AV sous sa version V1 : enregistré', 'client',
        $q$select a.prix_unitaire_ht::text from public.enregistrer_article('{DV}', '{AV}', '{ART2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) a$q$,
        'OK', '12', null),
      ('M30', 'mutation', 'le contrôle 30 sous une version d''une microseconde plus tôt : refusé', 'client',
        $q$select a.id::text from public.enregistrer_article('{DV}', '{AV}', '{ART2}'::jsonb || '{"version_lue":"{V1C}"}'::jsonb) a$q$,
        '22023', '{CHANGE_ARTICLE}', null),
      ('31', 'controle', 'le client « Ventes » modifie CV sous une version d''une microseconde plus tôt : refusé', 'client',
        $q$select c.id::text from public.enregistrer_contact('{DV}', '{CV}', '{CON2}'::jsonb || '{"version_lue":"{V1C}"}'::jsonb) c$q$,
        '22023', '{CHANGE_CONTACT}', null),
      ('M31', 'mutation', 'le contrôle 31 sous la version de CV : enregistré', 'client',
        $q$select c.adresse from public.enregistrer_contact('{DV}', '{CV}', '{CON2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) c$q$,
        'OK', 'Autre adresse fictive', null),

      -- ══ 4. La version lue d'un contact ══════════
      ('40', 'controle', 'C sous sa version V1 : enregistré', 'chef',
        $q$select c.adresse from public.enregistrer_contact('{DR}', '{C}', '{CON2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) c$q$,
        'OK', 'Autre adresse fictive', null),
      ('M40', 'mutation', 'le contrôle 40 sous une version d''une microseconde plus tôt : refusé', 'chef',
        $q$select c.id::text from public.enregistrer_contact('{DR}', '{C}', '{CON2}'::jsonb || '{"version_lue":"{V1C}"}'::jsonb) c$q$,
        '22023', '{CHANGE_CONTACT}', null),
      ('41', 'controle', 'K, jamais modifié, sous une version nulle : enregistré', 'chef',
        $q$select c.adresse from public.enregistrer_contact('{DR}', '{K}', '{CON2}'::jsonb || '{"version_lue":null}'::jsonb) c$q$,
        'OK', 'Autre adresse fictive', null),
      ('M41', 'mutation', 'le contrôle 41 sous la version V1, que K n''a jamais eue : refusé', 'chef',
        $q$select c.id::text from public.enregistrer_contact('{DR}', '{K}', '{CON2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) c$q$,
        '22023', '{CHANGE_CONTACT}', null),
      ('42', 'controle', 'deux écritures de la même lecture (V1) : la seconde se refuse', 'chef',
        $q$select c.modifie_le::text from public.enregistrer_contact('{DR}', '{C}', '{CON2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) c ;; select c.adresse from public.enregistrer_contact('{DR}', '{C}', '{CON}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) c$q$,
        '22023', '{CHANGE_CONTACT}', null),
      ('M42', 'mutation', 'le contrôle 42, la seconde sous la version que la première a rendue : enregistrée', 'chef',
        $q$select c.modifie_le::text from public.enregistrer_contact('{DR}', '{C}', '{CON2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) c ;; select c.adresse from public.enregistrer_contact('{DR}', '{C}', '{CON}'::jsonb || jsonb_build_object('version_lue', '{RENDU}')) c$q$,
        'OK', 'Adresse fictive', null),
      ('43', 'controle', 'C sans la clé : enregistré comme hier', 'chef',
        $q$select c.adresse from public.enregistrer_contact('{DR}', '{C}', '{CON2}'::jsonb) c$q$,
        'OK', 'Autre adresse fictive', null),
      ('44', 'controle', 'une version qui n''est pas une date : refusée, aux mots du module', 'chef',
        $q$select c.id::text from public.enregistrer_contact('{DR}', '{C}', '{CON2}'::jsonb || '{"version_lue":"pas une date"}'::jsonb) c$q$,
        '22023', '{ILLISIBLE_CONTACT}', null),
      ('M44', 'mutation', 'le contrôle 44 sous la version de C : enregistré', 'chef',
        $q$select c.adresse from public.enregistrer_contact('{DR}', '{C}', '{CON2}'::jsonb || '{"version_lue":"{V1}"}'::jsonb) c$q$,
        'OK', 'Autre adresse fictive', null),
      ('45', 'controle', 'une création ne lit pas la clé, même illisible', 'chef',
        $q$select (c.modifie_le is null)::text || '|' || c.adresse from public.enregistrer_contact('{DR}', null, '{CON2}'::jsonb || '{"version_lue":"pas une date"}'::jsonb) c$q$,
        'OK', 'true|Autre adresse fictive', null),
      ('46', 'controle', 'un contact retiré, sous une version fausse : refusé comme retiré, avant la version', 'chef',
        $q$select c.id::text from public.enregistrer_contact('{DR}', '{CR}', '{CON2}'::jsonb || '{"version_lue":"pas une date"}'::jsonb) c$q$,
        '22023', 'Ce contact est retiré : le reprendre avant de le modifier.', null),
      ('47', 'controle', 'un contact effacé, sous une version fausse : refusé comme effacé, avant la version', 'chef',
        $q$select c.id::text from public.enregistrer_contact('{DR}', '{CE}', '{CON2}'::jsonb || '{"version_lue":"pas une date"}'::jsonb) c$q$,
        '22023', 'Ce contact est effacé : il ne se modifie plus.', null),
      ('48', 'controle', 'l''import refuse la clé, comme tout champ qu''il ne connaît pas', 'chef',
        $q$select count(*)::text from public.importer_contacts('{DR}', jsonb_build_array('{CON}'::jsonb || '{"version_lue":null}'::jsonb))$q$,
        '22023', 'Ligne 1 : « version_lue » n''est pas un champ d''un contact.', null),
      ('M48', 'mutation', 'le contrôle 48 sans la clé : la ligne importée', 'chef',
        $q$select count(*)::text from public.importer_contacts('{DR}', jsonb_build_array('{CON}'::jsonb))$q$,
        'OK', '1', null)
    ) as v(num, genre, controle, qui, ordre, code, attendu, cle)
    loop
      ordre := s.ordre;
      attendu := s.attendu;
      for k in select jsonb_object_keys(ids) order by 1 desc loop
        ordre := replace(ordre, '{' || k || '}', ids ->> k);
        attendu := replace(attendu, '{' || k || '}', ids ->> k);
      end loop;
      code_recu := null; message := null; rendu := null;
      begin
        if s.qui in ('client', 'chef') then
          set local role authenticated;
          perform set_config('request.jwt.claims', json_build_object('sub',
            case s.qui when 'chef' then chef else client end, 'role', 'authenticated')::text, true);
        else
          perform set_config('request.jwt.claims', '', true);
        end if;
        -- « A ;; B » : B lit ce que A vient d'écrire, dans une seconde instruction qui le voit ({RENDU}, ce que A a rendu).
        if position(' ;; ' in ordre) > 0 then
          execute split_part(ordre, ' ;; ', 1) into rendu;
          execute replace(split_part(ordre, ' ;; ', 2), '{RENDU}', coalesce(rendu, '')) into rendu;
        else
          execute ordre into rendu;
        end if;
        code_recu := 'OK';
        if s.genre in ('controle', 'mutation') then
          raise exception 'ANNULATION_ESSAI';
        end if;
      exception when others then
        if sqlerrm <> 'ANNULATION_ESSAI' then code_recu := sqlstate; message := sqlerrm; end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      if s.cle is not null and code_recu = 'OK' then
        ids := ids || jsonb_build_object(s.cle, rendu);
      end if;
      -- Un refus attendu se compare au mot près (`=`), non par `like` : ses mots portent des caractères qu'un motif lirait autrement.
      ok := code_recu = s.code and (attendu is null
        or (s.code = 'OK' and rendu is not distinct from attendu)
        or (s.code <> 'OK' and message = attendu));
      if s.genre in ('jeu', 'fait') and not ok then
        erreur := s.num || ' : ' || coalesce(code_recu || ' ' || message, code_recu);
        raise exception 'ANNULATION_ESSAI_GLOBALE';
      end if;
      if s.genre in ('controle', 'mutation') then
        verdicts := verdicts || jsonb_build_object('controle', s.num || '. ' || s.controle, 'genre', s.genre,
          'observe', case when ok then case when code_recu = 'OK' then rendu else code_recu end else coalesce(code_recu || ' ' || message, 'rendu « ' || coalesce(rendu, '—') || ' »') end, 'ok', ok);
      end if;
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception
    when sqlstate 'P0001' then if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then erreur := sqlerrm; end if;
    when others then erreur := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  select string_agg(n::text, '/') into apres from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from articles)),
    ((select count(*) from contacts)), ((select count(*) from contacts_numerotation))
  ) as x(n);
  -- L'écart seul, non les comptes de toute la base, qui diraient le volume d'un dossier réel.
  verdicts := verdicts || jsonb_build_object('controle', '999. l''essai s''est joué jusqu''au bout, et rien n''est resté en base', 'genre', 'controle',
    'observe', coalesce(erreur || ' — ', '') || 'écarts ' || (select string_agg((a.n::bigint - b.n::bigint)::text, '/' order by a.r)
      from unnest(string_to_array(apres, '/')) with ordinality as a(n, r) join unnest(string_to_array(avant, '/')) with ordinality as b(n, r) using (r)),
    'ok', erreur is null and apres = avant);
  perform set_config('essai.version_lue_des_fiches', verdicts::text, true);
end
$essai$;
select v.genre, v.controle, case when v.genre = 'attente' then '*** EN ATTENTE ***'
                                 when v.genre = 'mutation' then case when v.ok then 'mord' else '*** NE MORD PAS ***' end
                                 else case when v.ok then 'ok' else '*** EN FAUTE ***' end end as verdict, v.observe
from jsonb_to_recordset(current_setting('essai.version_lue_des_fiches')::jsonb) as v(controle text, genre text, ok boolean, observe text)
order by v.genre desc, v.controle collate "C";
