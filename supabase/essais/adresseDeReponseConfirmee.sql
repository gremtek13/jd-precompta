-- L'ADRESSE DE RÉPONSE POSÉE PAR LE CLIENT, CONFIRMÉE PAR LE CABINET, ÉPROUVÉE EN BASE (MAIL-REPONSE-Q2 (C) ; la préparée 66,
-- `adresse_de_reponse_confirmee`, PAS APPLIQUÉE : supabase/preparees/20261220141700_adresse_de_reponse_confirmee.sql) — à rejouer
-- par `execute_sql` après toute migration qui touche `enregistrer_parametres_facturation`, `garder_parametres_facturation`,
-- `confirmer_adresse_de_reponse`, les deux lectures de send-email ou la table des paramètres. Sans la migration (son retour
-- joué), une ligne « EN ATTENTE ».
--
-- Ce qui se prouve ici, par impersonation — le client de l'essai avec « Ventes » ; le chef du cabinet, super-administrateur de
-- la base d'essai ; le rôle du service ; le propriétaire de la base :
--   - LE CATALOGUE : les quatre colonnes et leurs trois contraintes ; la confirmation aux droits du propriétaire, son chemin
--     fixé, aux connectés et pas à l'anonyme ; les deux lectures de send-email aux droits de l'appelant, au rôle du service seul ;
--   - L'ÉTAT POSÉ PAR LA SAISIE : l'adresse que pose le cabinet est confirmée d'emblée, celle d'un client proposée ; une saisie qui
--     la garde inchangée — qu'elle la taise, ou que le cabinet la redise — en garde l'état, sans la confirmer ;
--   - LA LECTURE : l'adresse en vigueur — la proposée ne retire pas la confirmée d'avant, une chaîne toute proposée n'en a
--     aucune — ; pour l'envoi, la proposée au seul compte qui l'a posée ; retirée, aucune ;
--   - LA CONFIRMATION : au cabinet seul (42501 au client), de la version courante seule, une fois, d'une version qui a une
--     adresse ; elle ne touche pas au RIB, ni la confirmation du RIB à l'adresse ;
--   - LA GARDE : une mise à jour qui change autre chose que l'état de l'adresse se refuse ; une version restaurée sans état
--     reçoit l'adresse proposée par son auteur, sauf quand elle reprend inchangée l'adresse de la version qu'elle remplace :
--     elle en garde alors l'état et qui l'a posée, comme le remplissage — la chaîne d'une sauvegarde d'avant, où le cabinet
--     redisait l'adresse d'un client, la laisse au client (prep-66#1) ; les contraintes refusent un état incohérent ;
--   - et que RIEN ne reste en base.
--
-- Tout se joue dans des dossiers JETABLES du cabinet du chef, au sein d'un bloc qui s'annule entièrement à la fin
-- (`ANNULATION_ESSAI_GLOBALE`), la mécanique d'adresseDeReponse.sql reprise à la lettre ; les étapes « fait » sont gardées
-- jusqu'à l'annulation finale. Un refus se juge à son code ET à son message. Les adresses d'essai sont du domaine réservé
-- `example.test` ; aucune valeur d'une ligne de la base n'est rendue, hors de celles que l'essai écrit.
--
-- LES MUTATIONS (genre « mutation ») rejouent un contrôle avec une valeur délibérément autre : chacune doit MORDRE.
do $essai$
declare
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid;
  ids jsonb;
  avant text; apres text;
  s record; k text; ordre text; partie text; attendu text; rendu text; accepte boolean; code_recu text; message text; ok boolean;
  erreur text;
  verdicts jsonb := '[]'::jsonb;
begin
  -- La migration d'abord : sa colonne d'état. Sans elle, une ligne EN ATTENTE, et rien ne se joue.
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.parametres_facturation'::regclass
                  and a.attname = 'adresse_de_reponse_etat' and not a.attisdropped) then
    perform set_config('essai.adresse_de_reponse_confirmee', jsonb_build_array(jsonb_build_object('controle',
      'ARC. EN ATTENTE de la migration adresse_de_reponse_confirmee', 'genre', 'controle', 'observe', 'colonne absente', 'ok', true))::text, true);
    return;
  end if;
  select ca.cabinet_id into cabinet from cabinet_admins ca where ca.user_id = chef and ca.role = 'comptable_en_chef'
   order by ca.cabinet_id limit 1;
  if cabinet is null or exists (select 1 from cabinet_admins where user_id = client)
     or exists (select 1 from super_admins where user_id = client)
     or not exists (select 1 from super_admins where user_id = chef) then
    raise exception 'ESSAI_IMPOSSIBLE : jeu de départ introuvable, ou comptes rattachés autrement qu''attendu';
  end if;

  ids := jsonb_build_object('CLIENT', client, 'CHEF', chef, 'CAB', cabinet,
    'DP', 'a8a00000-0000-4000-8000-0000000066a1', 'DQ', 'a8a00000-0000-4000-8000-0000000066b1',
    'DR', 'a8a00000-0000-4000-8000-0000000066c1', 'DS', 'a8a00000-0000-4000-8000-0000000066d1',
    'RS1', 'a8a00000-0000-4000-8000-0000000066e1', 'RS2', 'a8a00000-0000-4000-8000-0000000066e2',
    'RS3', 'a8a00000-0000-4000-8000-0000000066e3',
    'ACCES', 'a8a00000-0000-4000-8000-0000000066f1', 'ACCESQ', 'a8a00000-0000-4000-8000-0000000066f2');

  select string_agg(n::text, '/') into avant from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from parametres_facturation)),
    ((select count(*) from cabinets))
  ) as t(n);

  begin
    for s in select * from (values
      -- (numéro, genre, contrôle, qui, ordre(s), code attendu ou OK, message ou valeur attendus, clé) ; plusieurs ordres
      -- se séparent par « §§ », {RENDU} y vaut ce que le précédent a rendu.

      -- ══ Le jeu ══════════
      ('j1', 'jeu', 'quatre dossiers jetables : P et Q, basculés, R et S, vides, pour la restauration', 'proprietaire',
        $q$insert into dossiers (id, nom, cabinet_id, ventes_par_les_factures) values
          ('{DP}', 'ESSAI ADRESSE CONFIRMEE P', '{CAB}', true), ('{DQ}', 'ESSAI ADRESSE CONFIRMEE Q', '{CAB}', true),
          ('{DR}', 'ESSAI ADRESSE CONFIRMEE R', '{CAB}', false), ('{DS}', 'ESSAI ADRESSE CONFIRMEE S', '{CAB}', false)$q$, 'OK', null, null),
      ('j2', 'jeu', 'les accès « Ventes » du client aux dossiers P et Q', 'proprietaire',
        $q$insert into memberships (id, user_id, dossier_id, role, email, droit_ventes) values
          ('{ACCES}', '{CLIENT}', '{DP}', 'client', 'essai-adresse-confirmee@example.test', true),
          ('{ACCESQ}', '{CLIENT}', '{DQ}', 'client', 'essai-adresse-confirmee@example.test', true)$q$,
        'OK', null, null),

      -- ══ 0. Le catalogue ══════════
      ('0a', 'valeur', 'les quatre colonnes, nulles permises, et leurs trois contraintes', 'proprietaire',
        $q$select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || (not a.attnotnull), ',' order by a.attname)
               || ' ' || (select count(*) from pg_constraint c where c.conrelid = 'public.parametres_facturation'::regclass
                           and c.conname in ('parametres_facturation_adresse_de_reponse_etat', 'parametres_facturation_adresse_de_reponse_posee',
                                             'parametres_facturation_adresse_de_reponse_confirmee'))
             from pg_attribute a where a.attrelid = 'public.parametres_facturation'::regclass and not a.attisdropped
              and a.attname like 'adresse_de_reponse_%'$q$,
        'OK', 'adresse_de_reponse_confirmee_le:timestamp with time zone:true,adresse_de_reponse_confirmee_par:uuid:true,adresse_de_reponse_etat:text:true,adresse_de_reponse_posee_par:uuid:true 3', null),
      ('0b', 'valeur', 'la confirmation : security definer, son chemin fixé, aux connectés, pas à l''anonyme', 'proprietaire',
        $q$select p.prosecdef || ' ' || array_to_string(p.proconfig, ',') || ' anon ' || has_function_privilege('anon', p.oid, 'execute')
               || ' authenticated ' || has_function_privilege('authenticated', p.oid, 'execute')
             from pg_proc p where p.oid = 'public.confirmer_adresse_de_reponse(uuid,uuid)'::regprocedure$q$,
        'OK', 'true search_path=public anon false authenticated true', null),
      ('0c', 'valeur', 'les deux lectures de send-email : aux droits de l''appelant, leur chemin fixé, au rôle du service seul', 'proprietaire',
        $q$select string_agg(p.proname || ' ' || p.prosecdef || ' ' || array_to_string(p.proconfig, ',') || ' anon ' || has_function_privilege('anon', p.oid, 'execute')
               || ' authenticated ' || has_function_privilege('authenticated', p.oid, 'execute')
               || ' service ' || has_function_privilege('service_role', p.oid, 'execute'), ' ; ' order by p.proname)
             from pg_proc p where p.oid in ('public.adresse_de_reponse_du_dossier(uuid)'::regprocedure, 'public.adresse_de_reponse_de_l_envoi(uuid,uuid)'::regprocedure)$q$,
        'OK', 'adresse_de_reponse_de_l_envoi false search_path=public anon false authenticated false service true ; adresse_de_reponse_du_dossier false search_path=public anon false authenticated false service true', null),

      -- ══ 1. L'état posé par la saisie, la lecture en vigueur et celle de l'envoi ══════════
      ('10', 'controle', 'sans version, aucune adresse, pour personne', 'service',
        $q$select coalesce(public.adresse_de_reponse_du_dossier('{DP}'), 'nulle') || ' ' || coalesce(public.adresse_de_reponse_de_l_envoi('{DP}', '{CLIENT}'), 'nulle')$q$,
        'OK', 'nulle nulle', null),
      ('11', 'fait', 'le cabinet pose une première version, avec une adresse', 'chef',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', null, '{"pied_de_page":"ESSAI ARC P1","adresse_de_reponse":"cabinet.essai@example.test"}'::jsonb) p$q$,
        'OK', null, 'V1'),
      ('12', 'controle', 'posée par le cabinet : confirmée d''emblée, par lui, à l''instant', 'proprietaire',
        $q$select p.adresse_de_reponse_etat || ' ' || (p.adresse_de_reponse_posee_par = '{CHEF}') || ' ' || (p.adresse_de_reponse_confirmee_par = '{CHEF}')
               || ' ' || (p.adresse_de_reponse_confirmee_le is not null) from parametres_facturation p where p.id = '{V1}'$q$,
        'OK', 'confirmee true true true', null),
      ('13', 'fait', 'le client « Ventes » la change pour la sienne', 'client',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V1}', '{"pied_de_page":"ESSAI ARC P2","adresse_de_reponse":"praticien.essai@example.test"}'::jsonb) p$q$,
        'OK', null, 'V2'),
      ('14', 'controle', 'posée par le client : proposée, par lui, sans confirmation', 'proprietaire',
        $q$select p.adresse_de_reponse_etat || ' ' || (p.adresse_de_reponse_posee_par = '{CLIENT}') || ' ' || coalesce(p.adresse_de_reponse_confirmee_par::text, 'nul')
               || ' ' || coalesce(p.adresse_de_reponse_confirmee_le::text, 'nul') from parametres_facturation p where p.id = '{V2}'$q$,
        'OK', 'proposee true nul nul', null),
      ('15', 'controle', 'en vigueur : la confirmée d''avant, pas la proposée', 'service',
        $q$select public.adresse_de_reponse_du_dossier('{DP}')$q$, 'OK', 'cabinet.essai@example.test', null),
      ('16', 'controle', 'l''envoi du client qui l''a posée : la sienne', 'service',
        $q$select public.adresse_de_reponse_de_l_envoi('{DP}', '{CLIENT}')$q$, 'OK', 'praticien.essai@example.test', null),
      ('17', 'controle', 'l''envoi du cabinet : la confirmée', 'service',
        $q$select public.adresse_de_reponse_de_l_envoi('{DP}', '{CHEF}')$q$, 'OK', 'cabinet.essai@example.test', null),
      ('M1', 'mutation', 'le contrôle 17 rejoué pour le client qui l''a posée : l''envoi rend la sienne', 'service',
        $q$select public.adresse_de_reponse_de_l_envoi('{DP}', '{CLIENT}')$q$, 'OK', 'praticien.essai@example.test', null),
      ('18', 'fait', 'le client enregistre sans nommer l''adresse : elle passe, avec son état', 'client',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V2}', '{"pied_de_page":"ESSAI ARC P3"}'::jsonb) p$q$,
        'OK', null, 'V3'),
      ('19', 'controle', 'la version reprise reste proposée, par le client', 'proprietaire',
        $q$select p.adresse_de_reponse || ' ' || p.adresse_de_reponse_etat || ' ' || (p.adresse_de_reponse_posee_par = '{CLIENT}') from parametres_facturation p where p.id = '{V3}'$q$,
        'OK', 'praticien.essai@example.test proposee true', null),
      ('20', 'fait', 'le cabinet enregistre en redisant l''adresse proposée, inchangée', 'chef',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V3}', '{"pied_de_page":"ESSAI ARC P4","adresse_de_reponse":"praticien.essai@example.test"}'::jsonb) p$q$,
        'OK', null, 'V4'),
      ('21', 'controle', 'redite inchangée par le cabinet : toujours proposée — seule la confirmation la confirme', 'proprietaire',
        $q$select p.adresse_de_reponse_etat || ' ' || (p.adresse_de_reponse_posee_par = '{CLIENT}') from parametres_facturation p where p.id = '{V4}'$q$,
        'OK', 'proposee true', null),
      ('22', 'controle', 'en vigueur, deux versions proposées plus loin : la confirmée de la première', 'service',
        $q$select public.adresse_de_reponse_du_dossier('{DP}') || ' ' || public.adresse_de_reponse_de_l_envoi('{DP}', '{CHEF}') || ' ' || public.adresse_de_reponse_de_l_envoi('{DP}', '{CLIENT}')$q$,
        'OK', 'cabinet.essai@example.test cabinet.essai@example.test praticien.essai@example.test', null),

      ('23', 'controle', 'le propriétaire confirme l''adresse de la courante en changeant aussi le pied de page : la garde refuse', 'proprietaire',
        $q$update parametres_facturation set adresse_de_reponse_etat = 'confirmee', adresse_de_reponse_confirmee_par = '{CHEF}',
             adresse_de_reponse_confirmee_le = now(), pied_de_page = 'AUTRE' where id = '{V4}'$q$,
        '23514', 'Une version des paramètres de facturation ne se modifie pas : une nouvelle version la remplace ; seul le RIB proposé de la version courante se confirme, une fois.', null),
      ('M3', 'mutation', 'le contrôle 23 rejoué sans changer le pied de page : la garde admet la confirmation', 'proprietaire',
        $q$update parametres_facturation set adresse_de_reponse_etat = 'confirmee', adresse_de_reponse_confirmee_par = '{CHEF}',
             adresse_de_reponse_confirmee_le = now() where id = '{V4}'$q$, 'OK', null, null),
      ('24', 'controle', 'le propriétaire confirme l''adresse d''une version remplacée : la garde refuse', 'proprietaire',
        $q$update parametres_facturation set adresse_de_reponse_etat = 'confirmee', adresse_de_reponse_confirmee_par = '{CHEF}',
             adresse_de_reponse_confirmee_le = now() where id = '{V2}'$q$,
        '23514', 'Une version des paramètres de facturation ne se modifie pas : %', null),
      ('25', 'controle', 'le propriétaire change l''adresse proposée de la courante : la garde refuse', 'proprietaire',
        $q$update parametres_facturation set adresse_de_reponse = 'autre@example.test' where id = '{V4}'$q$,
        '23514', 'Une version des paramètres de facturation ne se modifie pas : %', null),

      -- ══ 2. La confirmation ══════════
      ('30', 'controle', 'le client ne confirme pas (42501)', 'client',
        $q$select p.id::text from public.confirmer_adresse_de_reponse('{DP}', '{V4}') p$q$, '42501', 'Accès refusé à ce dossier.', null),
      ('M2', 'mutation', 'le contrôle 30 rejoué par le chef : la confirmation passe', 'chef',
        $q$select p.adresse_de_reponse_etat from public.confirmer_adresse_de_reponse('{DP}', '{V4}') p$q$, 'OK', 'confirmee', null),
      ('31', 'controle', 'une version remplacée ne se confirme pas', 'chef',
        $q$select p.id::text from public.confirmer_adresse_de_reponse('{DP}', '{V3}') p$q$,
        '22023', 'D''autres paramètres de facturation ont été enregistrés entre-temps (le %) : relire avant de confirmer l''adresse de réponse.', null),
      ('32', 'controle', 'une version d''un autre dossier : introuvable', 'chef',
        $q$select p.id::text from public.confirmer_adresse_de_reponse('{DQ}', '{V4}') p$q$,
        'P0002', 'Version des paramètres de facturation introuvable dans ce dossier.', null),
      ('33', 'fait', 'le cabinet confirme la proposée de la version courante', 'chef',
        $q$select p.adresse_de_reponse_etat from public.confirmer_adresse_de_reponse('{DP}', '{V4}') p$q$, 'OK', 'confirmee', null),
      ('34', 'controle', 'confirmée : par le cabinet, à l''instant ; qui l''a posée reste le client ; elle vaut pour tous', 'service',
        $q$select (select p.adresse_de_reponse_etat || ' ' || (p.adresse_de_reponse_confirmee_par = '{CHEF}') || ' ' || (p.adresse_de_reponse_posee_par = '{CLIENT}')
                     from parametres_facturation p where p.id = '{V4}')
               || ' ' || public.adresse_de_reponse_du_dossier('{DP}') || ' ' || public.adresse_de_reponse_de_l_envoi('{DP}', '{CHEF}')$q$,
        'OK', 'confirmee true true praticien.essai@example.test praticien.essai@example.test', null),
      ('35', 'controle', 'une seconde fois : refusé', 'chef',
        $q$select p.id::text from public.confirmer_adresse_de_reponse('{DP}', '{V4}') p$q$,
        '22023', 'L''adresse de réponse de cette version est déjà confirmée.', null),
      ('36', 'fait', 'le client retire l''adresse', 'client',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V4}', '{"pied_de_page":"ESSAI ARC P5","adresse_de_reponse":null}'::jsonb) p$q$,
        'OK', null, 'V5'),
      ('37', 'controle', 'retirée : aucun état, aucune adresse — send-email répond comme hier, à qui envoie', 'service',
        $q$select coalesce((select p.adresse_de_reponse_etat from parametres_facturation p where p.id = '{V5}'), 'aucun')
               || ' ' || coalesce(public.adresse_de_reponse_du_dossier('{DP}'), 'nulle') || ' ' || coalesce(public.adresse_de_reponse_de_l_envoi('{DP}', '{CLIENT}'), 'nulle')$q$,
        'OK', 'aucun nulle nulle', null),
      ('38', 'controle', 'une version sans adresse ne se confirme pas', 'chef',
        $q$select p.id::text from public.confirmer_adresse_de_reponse('{DP}', '{V5}') p$q$,
        '22023', 'Cette version n''a pas d''adresse de réponse à confirmer.', null),

      -- ══ 3. Une chaîne toute proposée, et le RIB à part ══════════
      ('40', 'fait', 'dans Q, le client pose la première version : une adresse et un RIB, proposés', 'client',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DQ}', null, '{"adresse_de_reponse":"praticien.q@example.test","iban":"FR7630006000011234567890189"}'::jsonb) p$q$,
        'OK', null, 'Q1'),
      ('41', 'controle', 'toute proposée : aucune en vigueur, ni pour le cabinet ; la sienne au client', 'service',
        $q$select coalesce(public.adresse_de_reponse_du_dossier('{DQ}'), 'nulle') || ' ' || coalesce(public.adresse_de_reponse_de_l_envoi('{DQ}', '{CHEF}'), 'nulle')
               || ' ' || public.adresse_de_reponse_de_l_envoi('{DQ}', '{CLIENT}')$q$,
        'OK', 'nulle nulle praticien.q@example.test', null),
      ('42', 'fait', 'le cabinet confirme le RIB seul', 'chef',
        $q$select p.rib_etat || ' ' || p.adresse_de_reponse_etat from public.confirmer_rib('{DQ}', '{Q1}') p$q$, 'OK', 'confirme proposee', null),
      ('43', 'fait', 'puis l''adresse : le RIB reste confirmé', 'chef',
        $q$select p.rib_etat || ' ' || p.adresse_de_reponse_etat from public.confirmer_adresse_de_reponse('{DQ}', '{Q1}') p$q$, 'OK', 'confirme confirmee', null),
      ('M6', 'mutation', 'le contrôle 41 rejoué une fois l''adresse de Q confirmée : elle est en vigueur pour le cabinet', 'service',
        $q$select public.adresse_de_reponse_du_dossier('{DQ}') || ' ' || public.adresse_de_reponse_de_l_envoi('{DQ}', '{CHEF}')$q$,
        'OK', 'praticien.q@example.test praticien.q@example.test', null),

      -- ══ 4. La restauration ══════════
      ('52', 'controle', 'le super-administrateur réinsère une version d''avant la migration, une adresse sans état : proposée par son auteur', 'chef',
        $q$insert into parametres_facturation (dossier_id, delai_paiement_jours, auteur, adresse_de_reponse) values ('{DR}', 30, '{CLIENT}', 'restauree@example.test')
             returning adresse_de_reponse_etat || ' ' || (adresse_de_reponse_posee_par = '{CLIENT}') || ' ' || coalesce(adresse_de_reponse_confirmee_le::text, 'nul')$q$,
        'OK', 'proposee true nul', null),
      ('53', 'controle', 'une réinsertion « confirmée » sans instant de confirmation : la contrainte refuse', 'chef',
        $q$insert into parametres_facturation (dossier_id, delai_paiement_jours, auteur, adresse_de_reponse, adresse_de_reponse_etat, adresse_de_reponse_posee_par)
             values ('{DR}', 30, '{CHEF}', 'r@example.test', 'confirmee', '{CHEF}')$q$,
        '23514', '%parametres_facturation_adresse_de_reponse_confirmee%', null),
      ('54', 'controle', 'un état hors des deux : la contrainte refuse', 'chef',
        $q$insert into parametres_facturation (dossier_id, delai_paiement_jours, auteur, adresse_de_reponse, adresse_de_reponse_etat, adresse_de_reponse_posee_par)
             values ('{DR}', 30, '{CHEF}', 'r@example.test', 'acceptee', '{CHEF}')$q$,
        '23514', '%parametres_facturation_adresse_de_reponse_etat%', null),
      ('55', 'controle', 'un état sans adresse : la contrainte refuse', 'chef',
        $q$insert into parametres_facturation (dossier_id, delai_paiement_jours, auteur, adresse_de_reponse_etat, adresse_de_reponse_posee_par)
             values ('{DR}', 30, '{CHEF}', 'proposee', '{CHEF}')$q$,
        '23514', '%parametres_facturation_adresse_de_reponse_posee%', null),
      -- La chaîne d'une sauvegarde d'avant la migration, réinsérée version après version comme la restauration le fait : le
      -- client pose son adresse, puis le cabinet change un autre paramètre en la redisant (prep-66#1).
      ('56', 'fait', 'dans S, le super-administrateur réinsère la version du client, son adresse sans état', 'chef',
        $q$insert into parametres_facturation (id, dossier_id, delai_paiement_jours, auteur, adresse_de_reponse)
             values ('{RS1}', '{DS}', 30, '{CLIENT}', 'voleur.essai@example.test')$q$, 'OK', null, null),
      ('57', 'fait', 'puis celle du cabinet qui la redit, inchangée, sans état', 'chef',
        $q$insert into parametres_facturation (id, dossier_id, delai_paiement_jours, auteur, adresse_de_reponse, remplace_id)
             values ('{RS2}', '{DS}', 45, '{CHEF}', 'voleur.essai@example.test', '{RS1}')$q$, 'OK', null, null),
      ('58', 'controle', 'la version du cabinet qui la redit la garde proposée par le client, comme le remplissage', 'proprietaire',
        $q$select p.adresse_de_reponse_etat || ' ' || (p.adresse_de_reponse_posee_par = '{CLIENT}') || ' ' || coalesce(p.adresse_de_reponse_confirmee_le::text, 'nul')
             from parametres_facturation p where p.id = '{RS2}'$q$,
        'OK', 'proposee true nul', null),
      ('59', 'controle', 'les envois du cabinet n''en ont aucune (toute la chaîne est proposée) ; le client qui l''a posée, la sienne', 'service',
        $q$select coalesce(public.adresse_de_reponse_de_l_envoi('{DS}', '{CHEF}'), 'nulle') || ' ' || coalesce(public.adresse_de_reponse_du_dossier('{DS}'), 'nulle')
               || ' ' || coalesce(public.adresse_de_reponse_de_l_envoi('{DS}', '{CLIENT}'), 'nulle')$q$,
        'OK', 'nulle nulle voleur.essai@example.test', null),
      ('60', 'controle', 'une version sans état qui suit une confirmée, son adresse inchangée, en garde la confirmation : l''adresse y était déjà en vigueur', 'chef',
        $q$insert into parametres_facturation (id, dossier_id, delai_paiement_jours, auteur, adresse_de_reponse, adresse_de_reponse_etat, adresse_de_reponse_posee_par,
             adresse_de_reponse_confirmee_par, adresse_de_reponse_confirmee_le, remplace_id)
             values ('{RS3}', '{DS}', 45, '{CHEF}', 'cabinet.s@example.test', 'confirmee', '{CHEF}', '{CHEF}', now(), '{RS2}')§§insert into parametres_facturation (dossier_id, delai_paiement_jours, auteur, adresse_de_reponse, remplace_id)
             values ('{DS}', 50, '{CLIENT}', 'cabinet.s@example.test', '{RS3}')
             returning adresse_de_reponse_etat || ' ' || (adresse_de_reponse_posee_par = '{CHEF}') || ' ' || (adresse_de_reponse_confirmee_par = '{CHEF}')$q$,
        'OK', 'confirmee true true', null),

      -- ══ Les mutations ══════════
      ('M4', 'mutation', 'le contrôle 52 rejoué avec l''état « confirmee » donné entier : la réinsertion le garde', 'chef',
        $q$insert into parametres_facturation (dossier_id, delai_paiement_jours, auteur, adresse_de_reponse, adresse_de_reponse_etat, adresse_de_reponse_posee_par,
             adresse_de_reponse_confirmee_par, adresse_de_reponse_confirmee_le) values ('{DR}', 30, '{CHEF}', 'r@example.test', 'confirmee', '{CHEF}', '{CHEF}', now())
             returning adresse_de_reponse_etat$q$,
        'OK', 'confirmee', null),
      ('M5', 'mutation', 'le contrôle 55 rejoué avec une adresse : la réinsertion passe', 'chef',
        $q$insert into parametres_facturation (dossier_id, delai_paiement_jours, auteur, adresse_de_reponse, adresse_de_reponse_etat, adresse_de_reponse_posee_par)
             values ('{DR}', 30, '{CHEF}', 'r@example.test', 'proposee', '{CHEF}')$q$, 'OK', null, null),
      ('M7', 'mutation', 'le contrôle 58 rejoué sur une version du cabinet qui CHANGE l''adresse : proposée par le cabinet, pour ses seuls envois', 'chef',
        $q$insert into parametres_facturation (dossier_id, delai_paiement_jours, auteur, adresse_de_reponse, remplace_id)
             values ('{DS}', 45, '{CHEF}', 'cabinet.s@example.test', '{RS2}')
             returning adresse_de_reponse_etat || ' ' || (adresse_de_reponse_posee_par = '{CHEF}')$q$,
        'OK', 'proposee true', null)
    ) as x(num, genre, controle, qui, ordre, code, attendu, cle)
    loop
      ordre := s.ordre;
      attendu := s.attendu;
      for k in select jsonb_object_keys(ids) loop
        ordre := replace(ordre, '{' || k || '}', ids ->> k);
        attendu := replace(attendu, '{' || k || '}', ids ->> k);
      end loop;
      accepte := false; code_recu := null; message := null; rendu := null;
      begin
        if s.qui in ('client', 'chef') then
          set local role authenticated;
          perform set_config('request.jwt.claims', json_build_object('sub',
            case s.qui when 'client' then client else chef end, 'role', 'authenticated')::text, true);
        elsif s.qui = 'service' then
          set local role service_role;
        end if;
        foreach partie in array string_to_array(ordre, '§§') loop
          partie := replace(partie, '{RENDU}', coalesce(rendu, ''));
          if partie ~* '^\s*(insert|update)' and partie !~* 'returning' then
            execute partie;
          else
            execute partie into rendu;
          end if;
        end loop;
        accepte := true;
        if s.genre in ('controle', 'mutation', 'valeur') then
          raise exception 'ANNULATION_ESSAI';
        end if;
      exception when others then code_recu := sqlstate; message := sqlerrm;
      end;
      reset role;
      if s.cle is not null and accepte and rendu is not null then
        ids := ids || jsonb_build_object(s.cle, rendu);
      end if;
      ok := case
        when s.code = 'OK' then accepte and (attendu is null or coalesce(rendu, '') like attendu)
                                and (s.cle is null or rendu is not null)
        else not accepte and code_recu = s.code and message like attendu
      end;
      if s.genre = 'jeu' and not ok then
        raise exception 'ESSAI_IMPOSSIBLE : le jeu % n''a pas pu être posé (% %)', s.num, code_recu, message;
      end if;
      if s.genre <> 'jeu' then
        verdicts := verdicts || jsonb_build_object('controle', s.num || '. ' || s.controle, 'genre', s.genre,
          'observe', case when accepte then 'accepté : ' || coalesce(rendu, '—') else coalesce(code_recu, '?') || ' ' || coalesce(message, '') end,
          'ok', ok);
      end if;
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception
    when sqlstate 'P0001' then if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then erreur := sqlerrm; end if;
    when others then erreur := sqlstate || ' ' || sqlerrm;
  end;
  reset role;

  select string_agg(n::text, '/') into apres from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from parametres_facturation)),
    ((select count(*) from cabinets))
  ) as t(n);
  -- L'écart seul, non plus les comptes de toute la base, qui diraient le volume d'un dossier réel (audit du 29/10/2026).
  verdicts := verdicts || jsonb_build_object('controle', '999. l''essai s''est joué jusqu''au bout, et rien n''est resté en base', 'genre', 'controle',
    'observe', coalesce(erreur || ' — ', '') || 'écarts ' || (select string_agg(to_char(ecart_.apres_::bigint - ecart_.avant_::bigint, 'FMSG9999999990'), '/' order by ecart_.rang_) from unnest(string_to_array(avant, '/'), string_to_array(apres, '/')) with ordinality as ecart_(avant_, apres_, rang_)), 'ok', erreur is null and avant = apres);
  perform set_config('essai.adresse_de_reponse_confirmee', verdicts::text, true);
end
$essai$;

select v.genre, v.controle, case when v.genre = 'mutation' then case when v.ok then 'mord' else '*** NE MORD PAS ***' end
                                 else case when v.ok then 'ok' else '*** EN FAUTE ***' end end as verdict, v.observe
from jsonb_to_recordset(current_setting('essai.adresse_de_reponse_confirmee')::jsonb) as v(controle text, genre text, ok boolean, observe text)
order by v.genre desc, coalesce((regexp_match(v.controle, '^M?(\d+)'))[1]::int, 0), v.controle;
