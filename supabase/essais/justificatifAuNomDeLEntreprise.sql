-- LE JUSTIFICATIF D'UNE NOTE DE FRAIS DIT AU NOM DE L'ENTREPRISE OU DE SON BÉNÉFICIAIRE (MANQ2-Q2 (A), 08/12/2026 ; la migration
-- n° 41, en production depuis le 09/12/2026, 309 : supabase/schema/20261209124216_justificatif_au_nom_de_l_entreprise.sql). Le récit : HISTORIQUE.md,
-- « 08/12/2026 — MANQ2-Q2 (A) : LE JUSTIFICATIF D'UNE NOTE DE FRAIS AU NOM DE L'ENTREPRISE (PRÉPARÉE, PAS APPLIQUÉE) ». À rejouer
-- après toute migration qui touche `notes_de_frais`, sa garde ou `enregistrer_note_de_frais` ; notesDeFrais.sql et
-- refusLibereLeJustificatif.sql jugent le reste des notes.
--
-- Ce qui se prouve ici, et ne se relit pas : la forme à quinze paramètres écrit ce que la note dit (« entreprise »,
-- « beneficiaire », ou rien), à la création comme à la modification d'un brouillon, avec ou sans pièce, pour soi ou pour un
-- salarié ; elle refuse une autre valeur, et des kilomètres qui en disent quelque chose ; la forme d'hier, à quatorze
-- paramètres, laisse à un brouillon ce qu'il en disait et crée une note qui n'en dit rien ; une note soumise ne se modifie plus,
-- garde ce qu'elle dit à l'approbation, et la garde la fige même sous le réglage des fonctions ; les deux contraintes refusent,
-- même à la restauration, une valeur hors de la liste et des kilomètres qui en disent quelque chose ; la restauration réinsère
-- une note qui en dit quelque chose ; le cabinet et un accès sans « Notes de frais » ne l'écrivent pas ; l'auteur et le cabinet
-- la lisent ; le catalogue. Et cinq MUTATIONS, qui doivent mordre.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `b7f20000-0000-4000-8000`) : DF, où l'accès du client d'essai
-- porte « Notes de frais » et « Achats » ; DS, où il ne porte ni l'une ni l'autre. Chaque étape se joue dans sa sous-transaction
-- et s'y ANNULE (`ANNULATION_ETAPE`) ; le jeu s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit.
-- Les verdicts voyagent dans un réglage LOCAL (`essai.justificatif_au_nom_de`) : le fichier se joue d'un seul appel, ne crée ni
-- table ni fonction, ne contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de ses
-- dossiers. Hors de l'outil d'exécution, en UNE transaction (`psql -1`). Sans la migration, une ligne dit qu'il attend (EN
-- ATTENTE) et rien ne s'écrit.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  df constant text := 'b7f20000-0000-4000-8000-0000000000d1';
  ds constant text := 'b7f20000-0000-4000-8000-0000000000d2';
  acces_f constant text := 'b7f20000-0000-4000-8000-0000000000a1';
  acces_s constant text := 'b7f20000-0000-4000-8000-0000000000a2';
  inconnu constant text := 'b7f20000-0000-4000-8000-0000000000f1';
  pa constant text := 'b7f20000-0000-4000-8000-0000000000e1';
  nx constant text := 'b7f20000-0000-4000-8000-0000000000c1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  e record; k record; v_code text; v_msg text; v_req text; v_pose text; v_pose_client text; v_obs text; v_ok boolean; v_ddl text; v_avant text;
  -- Les gabarits : la facture du client dans DF ; son brouillon qui la dit au nom de l'entreprise, sans elle ; sa note soumise
  -- avec elle (une note se soumet avec son justificatif), qui la dit au nom de l'entreprise ; la note soumise d'un AUTRE compte,
  -- qui le dit aussi, réinsérée par la restauration.
  gabarits constant jsonb := jsonb_build_object(
    '{PJ}', $q$insert into pieces (id, dossier_id, uploaded_by, storage_path, nom_fichier, type_piece) values ('{PA}', '{DF}', '{CLIENT}', '{DF}/essai-manq2-facture.pdf', 'facture.pdf', 'note_frais')$q$,
    '{BROUILLON_E}', $q$select 1 from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, null, null, null, null, null, 'entreprise')$q$,
    '{SOUMISE_E}', $q$select 1 from soumettre_note_de_frais((select n.id from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, '{PA}', null, null, null, null, 'entreprise') n), 1)$q$,
    '{AUTRE_SOUMISE_E}', $q$insert into notes_de_frais (id, dossier_id, auteur, date_depense, nature, motif, montant_ttc, etat, soumise_le, justificatif_au_nom_de) values ('{NX}', '{DF}', '{INCONNU}', '2026-11-02', 'repas', 'Déjeuner', 24.50, 'soumise', now(), 'entreprise')$q$,
    '{SA_NOTE}', $q$(select x.id from notes_de_frais x where x.dossier_id = '{DF}')$q$);
  valeurs constant jsonb := jsonb_build_object(
    '{DF}', df, '{DS}', ds, '{PA}', pa, '{NX}', nx, '{CHEF}', chef, '{CLIENT}', client, '{INCONNU}', inconnu);
  verdicts jsonb := '[]'::jsonb;
  mutations jsonb := '[]'::jsonb;
begin
  if to_regprocedure('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)') is null then
    perform set_config('essai.justificatif_au_nom_de', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration justificatif_au_nom_de_l_entreprise', 'ok', true,
      'observe', 'absente : l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (df::uuid, 'ESSAI JUSTIFICATIF DF', cabinet, 'tresorerie', '108000', 'exonere'),
      (ds::uuid, 'ESSAI JUSTIFICATIF DS', cabinet, 'tresorerie', '108000', 'exonere');
    -- B6a (`case_dossier_de_l_acces`, 296) : « Achats » suppose « Dossier » (23514, pour tout auteur) ; les accès d'essai la
    -- portent, ce qui ne change rien à ce que l'essai juge. Sans elle, le jeu d'hier.
    if exists (select from pg_attribute where attrelid = 'public.memberships'::regclass
               and attname = 'droit_dossier' and not attisdropped) then
      insert into memberships (id, user_id, dossier_id, role, email, droit_frais, droit_achats, droit_dossier) values
        (acces_f::uuid, client::uuid, df::uuid, 'client', 'essai-manq2-f@example.test', true, true, true),
        (acces_s::uuid, client::uuid, ds::uuid, 'client', 'essai-manq2-s@example.test', false, false, true);
    else
      insert into memberships (id, user_id, dossier_id, role, email, droit_frais, droit_achats) values
        (acces_f::uuid, client::uuid, df::uuid, 'client', 'essai-manq2-f@example.test', true, true),
        (acces_s::uuid, client::uuid, ds::uuid, 'client', 'essai-manq2-s@example.test', false, false);
    end if;

    -- Une étape : {rang, étape, ce que le CHEF pose d'abord (super-administrateur, sous sa session), ce que le CLIENT pose
    -- ensuite, le profil — `chef`, `client` ou `service` (le rôle des Edge Functions, sans RLS) —, sa requête, le code attendu
    -- (`OK` : acceptée) et ce qu'elle rend, ou les mots du refus}. Une mutation rejoue une étape après son instruction.
    for e in
      with etapes (rang, etape, pose, pose_client, profil, requete, code, attendu) as (values
        (1, '1. la création dit « entreprise » : la note la garde, brouillon, version 1', null, null, 'client',
          $q$select n.justificatif_au_nom_de || ' ' || n.version || ' ' || n.etat from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, null, null, null, null, null, 'entreprise') n$q$, 'OK', 'entreprise 1 brouillon'),
        (2, '2. la création dit « beneficiaire » avec la pièce qui la justifie', '{PJ}', null, 'client',
          $q$select n.justificatif_au_nom_de || ' ' || (n.piece_id::text = '{PA}') from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, 4.08, null, '{PA}', null, null, null, null, 'beneficiaire') n$q$, 'OK', 'beneficiaire true'),
        (3, '3. la création ne dit rien : nul', null, null, 'client',
          $q$select coalesce(n.justificatif_au_nom_de, 'nul') from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, null, null, null, null, null, null) n$q$, 'OK', 'nul'),
        (4, '4. une autre valeur se refuse (22023)', null, null, 'client',
          $q$select 1 from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, null, null, null, null, null, 'salarie')$q$, '22023', 'Le justificatif se dit au nom de l''entreprise ou au nom du bénéficiaire de la note, ou ne se dit pas.'),
        (5, '5. des kilomètres qui en disent quelque chose se refusent (22023)', null, null, 'client',
          $q$select 1 from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'kilometres', 'Visite', 6.36, null, null, null, 10, 'voiture', 5, false, 'beneficiaire')$q$, '22023', 'Des kilomètres ne citent pas de justificatif : la date, la distance et le motif les justifient.'),
        (6, '6. des kilomètres qui n''en disent rien s''écrivent, au barème', null, null, 'client',
          $q$select coalesce(n.justificatif_au_nom_de, 'nul') || ' ' || n.montant_ttc from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'kilometres', 'Visite', 6.36, null, null, null, 10, 'voiture', 5, false, null) n$q$, 'OK', 'nul 6.36'),
        (7, '7. un brouillon change ce qu''il dit, version 2', null, '{BROUILLON_E}', 'client',
          $q$select n.justificatif_au_nom_de || ' ' || n.version from enregistrer_note_de_frais('{DF}', {SA_NOTE}, 1, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, null, null, null, null, null, 'beneficiaire') n$q$, 'OK', 'beneficiaire 2'),
        (8, '8. un brouillon cesse d''en dire quelque chose', null, '{BROUILLON_E}', 'client',
          $q$select coalesce(n.justificatif_au_nom_de, 'nul') || ' ' || n.version from enregistrer_note_de_frais('{DF}', {SA_NOTE}, 1, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, null, null, null, null, null, null) n$q$, 'OK', 'nul 2'),
        (9, '9. la forme d''hier modifie un brouillon et lui laisse ce qu''il disait', null, '{BROUILLON_E}', 'client',
          $q$select n.justificatif_au_nom_de || ' ' || n.version || ' ' || n.motif from enregistrer_note_de_frais('{DF}', {SA_NOTE}, 1, '2026-11-02', 'repas', 'Déjeuner avec un confrère', 24.50, null, null, null, null, null, null, null) n$q$, 'OK', 'entreprise 2 Déjeuner avec un confrère'),
        (10, '10. la forme d''hier crée une note qui n''en dit rien', null, null, 'client',
          $q$select coalesce(n.justificatif_au_nom_de, 'nul') from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, null, null, null, null, null) n$q$, 'OK', 'nul'),
        (11, '11. la note d''un salarié, saisie par l''accès « Achats », dit « beneficiaire »', null, null, 'client',
          $q$select n.justificatif_au_nom_de || ' ' || n.beneficiaire_salarie from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, 'Paul Martin', null, null, null, null, null, 'beneficiaire') n$q$, 'OK', 'beneficiaire Paul Martin'),
        (12, '12. une note soumise garde ce qu''elle dit, et ne se modifie plus (22023)', '{PJ}', '{SOUMISE_E}', 'client',
          $q$select 1 from enregistrer_note_de_frais('{DF}', {SA_NOTE}, 2, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, null, null, null, null, null, 'beneficiaire')$q$, '22023', 'Cette note de frais n''est plus un brouillon : elle ne se modifie plus.'),
        (13, '13. l''auteur lit ce que dit sa note soumise', '{PJ}', '{SOUMISE_E}', 'client',
          $q$select n.etat || ' ' || n.justificatif_au_nom_de from notes_de_frais n where n.dossier_id = '{DF}'$q$, 'OK', 'soumise entreprise'),
        (14, '14. le cabinet le lit aussi', '{PJ}', '{SOUMISE_E}', 'chef',
          $q$select n.etat || ' ' || n.justificatif_au_nom_de from notes_de_frais n where n.dossier_id = '{DF}'$q$, 'OK', 'soumise entreprise'),
        (15, '15. l''approbation par l''accès « Achats » garde ce que la note dit', '{AUTRE_SOUMISE_E}', null, 'client',
          $q$select n.etat || ' ' || n.justificatif_au_nom_de from approuver_note_de_frais('{NX}', 1) n$q$, 'OK', 'approuvee entreprise'),
        (16, '16. la garde : un passage ne change pas ce qu''une note soumise dit, même sous le réglage des fonctions (23514)', '{AUTRE_SOUMISE_E}', null, 'service',
          $q$with s as (select set_config('jd.notes_de_frais', '{NX}', true) as v) update notes_de_frais set etat = 'approuvee', approuvee_par = '{CHEF}', approuvee_le = now(), justificatif_au_nom_de = 'beneficiaire' from s where id = '{NX}' returning 1$q$, '23514', 'Une note de frais soumise ne se réécrit pas : seul son passage suivant s''y ajoute.'),
        (17, '17. la restauration réinsère une note qui en dit quelque chose', null, null, 'chef',
          $q$with m as ({AUTRE_SOUMISE_E} returning justificatif_au_nom_de) select string_agg(justificatif_au_nom_de, ',') from m$q$, 'OK', 'entreprise'),
        (18, '18. la contrainte : une autre valeur se refuse, même à la restauration (23514)', null, null, 'chef',
          $q$with m as (insert into notes_de_frais (id, dossier_id, auteur, date_depense, nature, motif, montant_ttc, justificatif_au_nom_de) values ('{NX}', '{DF}', '{INCONNU}', '2026-11-02', 'repas', 'Déjeuner', 24.50, 'salarie') returning 1) select count(*)::text from m$q$, '23514', 'new row for relation "notes_de_frais" violates check constraint "notes_de_frais_justificatif_au_nom_de"'),
        (19, '19. la contrainte : des kilomètres qui en disent quelque chose se refusent, même à la restauration (23514)', null, null, 'chef',
          $q$with m as (insert into notes_de_frais (id, dossier_id, auteur, date_depense, nature, motif, montant_ttc, distance_km, vehicule_type, puissance_fiscale, electrique, justificatif_au_nom_de) values ('{NX}', '{DF}', '{INCONNU}', '2026-11-02', 'kilometres', 'Visite', 6.36, 10, 'voiture', 5, false, 'beneficiaire') returning 1) select count(*)::text from m$q$, '23514', 'new row for relation "notes_de_frais" violates check constraint "notes_de_frais_justificatif_des_kilometres"'),
        (20, '20. le cabinet ne saisit pas à la place du client (42501)', null, null, 'chef',
          $q$select 1 from enregistrer_note_de_frais('{DF}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, null, null, null, null, null, 'entreprise')$q$, '42501', 'Accès refusé à ce dossier.'),
        (21, '21. un accès sans « Notes de frais » non plus (42501)', null, null, 'client',
          $q$select 1 from enregistrer_note_de_frais('{DS}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, null, null, null, null, null, 'entreprise')$q$, '42501', 'Accès refusé à ce dossier.')
      ),
      mutations (m, libelle, ddl, rang) as (values
        ('M1', 'M1 — la création n''écrit pas ce que la note dit', $m$FONCTION:enregistrer_note_de_frais(uuid,uuid,integer,date,text,text,numeric,numeric,text,uuid,integer,text,integer,boolean,text):p_justificatif_au_nom_de):null)$m$, 1),
        ('M2', 'M2 — la modification n''écrit pas ce que la note dit', $m$FONCTION:enregistrer_note_de_frais(uuid,uuid,integer,date,text,text,numeric,numeric,text,uuid,integer,text,integer,boolean,text):piece_id = p_piece_id, justificatif_au_nom_de = p_justificatif_au_nom_de, version:piece_id = p_piece_id, version$m$, 7),
        ('M3', 'M3 — la fonction laisse passer une autre valeur', $m$FONCTION:enregistrer_note_de_frais(uuid,uuid,integer,date,text,text,numeric,numeric,text,uuid,integer,text,integer,boolean,text):p_justificatif_au_nom_de not in ('entreprise', 'beneficiaire'):false$m$, 4),
        ('M4', 'M4 — la fonction laisse des kilomètres en dire quelque chose', $m$FONCTION:enregistrer_note_de_frais(uuid,uuid,integer,date,text,text,numeric,numeric,text,uuid,integer,text,integer,boolean,text):if p_piece_id is not null or p_justificatif_au_nom_de is not null then:if p_piece_id is not null then$m$, 5),
        ('M5', 'M5 — la garde laisse une note soumise changer ce qu''elle dit', $m$FONCTION:garder_note_de_frais():when new.etat = 'approuvee' then array['approuvee_par', 'approuvee_le']:when new.etat = 'approuvee' then array['approuvee_par', 'approuvee_le', 'justificatif_au_nom_de']$m$, 16)
      )
      select null::text as m, null::text as libelle, null::text as ddl, t.* from etapes t
      union all
      select mu.m, mu.libelle, mu.ddl, t.* from mutations mu join etapes t on t.rang = mu.rang
      order by 1 nulls first, rang
    loop
      v_code := 'OK'; v_msg := null; v_obs := null;
      begin
        -- Une mutation : le remplacement d'un fragment dans le corps d'une fonction (`FONCTION:signature:fragment:remplacement`) ;
        -- un fragment introuvable ne s'applique pas, et la mutation le dit au lieu de mordre.
        if e.ddl is not null then
          v_avant := pg_get_functiondef(('public.' || split_part(e.ddl, ':', 2))::regprocedure);
          v_ddl := replace(v_avant, split_part(e.ddl, ':', 3), split_part(e.ddl, ':', 4));
          if v_ddl = v_avant then
            raise exception 'MUTATION_SANS_EFFET';
          end if;
          execute v_ddl;
        end if;
        -- Les gabarits d'abord, puis les valeurs : un gabarit n'en porte pas un autre, et ses valeurs se posent ensuite.
        v_pose := e.pose; v_pose_client := e.pose_client; v_req := e.requete;
        for k in select g.key, g.value from jsonb_each_text(gabarits) g loop
          v_pose := replace(v_pose, k.key, k.value); v_pose_client := replace(v_pose_client, k.key, k.value); v_req := replace(v_req, k.key, k.value);
        end loop;
        for k in select g.key, g.value from jsonb_each_text(valeurs) g loop
          v_pose := replace(v_pose, k.key, k.value); v_pose_client := replace(v_pose_client, k.key, k.value); v_req := replace(v_req, k.key, k.value);
        end loop;
        if v_pose is not null then
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
          execute v_pose;
          reset role;
          perform set_config('request.jwt.claims', '', true);
        end if;
        if v_pose_client is not null then
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
          execute v_pose_client;
          reset role;
          perform set_config('request.jwt.claims', '', true);
        end if;
        begin
          if e.profil = 'service' then
            execute 'set local role service_role';
            perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
          else
            execute 'set local role authenticated';
            perform set_config('request.jwt.claims',
              json_build_object('sub', case e.profil when 'chef' then chef else client end, 'role', 'authenticated')::text, true);
          end if;
          execute v_req into v_obs;
          reset role;
          v_msg := coalesce(v_obs, '');
        exception when others then
          reset role;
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
      v_ok := v_code = e.code and v_msg = e.attendu;
      if e.m is null then
        verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape, 'ok', v_ok, 'observe', v_code || ' ' || coalesce(v_msg, '-'));
      else
        mutations := mutations || jsonb_build_object('rang', 100 + substr(e.m, 2)::int, 'etape', e.libelle || ' (l''étape ' || e.rang || ')',
          'ok', not v_ok and v_code <> 'ESSAI', 'observe', case when v_ok then '*** NE MORD PAS *** ' else 'le contrôle mord : ' end || v_code || ' ' || coalesce(v_msg, '-'));
      end if;
    end loop;

    -- Le catalogue : la colonne nullable, sans défaut, ses deux contraintes, son commentaire, lisible par authenticated ; la forme
    -- à quinze paramètres en `security definer`, sans défaut, à authenticated seul ; la forme d'hier au corps de B7.
    verdicts := verdicts || jsonb_build_object('rang', 90, 'etape', '90. le catalogue : la colonne, ses deux contraintes et son commentaire ; la forme à quinze paramètres à authenticated seul ; la forme d''hier inchangée',
      'ok', (select format_type(a.atttypid, a.atttypmod) = 'text' and not a.attnotnull and not a.atthasdef
               from pg_attribute a where a.attrelid = 'public.notes_de_frais'::regclass and a.attname = 'justificatif_au_nom_de' and not a.attisdropped)
        and (select pg_get_constraintdef(c.oid) from pg_constraint c
              where c.conrelid = 'public.notes_de_frais'::regclass and c.conname = 'notes_de_frais_justificatif_au_nom_de')
            = 'CHECK ((justificatif_au_nom_de = ANY (ARRAY[''entreprise''::text, ''beneficiaire''::text])))'
        and (select pg_get_constraintdef(c.oid) from pg_constraint c
              where c.conrelid = 'public.notes_de_frais'::regclass and c.conname = 'notes_de_frais_justificatif_des_kilometres')
            = 'CHECK (((nature <> ''kilometres''::text) OR (justificatif_au_nom_de IS NULL)))'
        and col_description('public.notes_de_frais'::regclass,
              (select a.attnum from pg_attribute a where a.attrelid = 'public.notes_de_frais'::regclass and a.attname = 'justificatif_au_nom_de'))
            like 'MANQ2-Q2 (A) : au nom de qui est le justificatif%'
        and has_column_privilege('authenticated', 'public.notes_de_frais', 'justificatif_au_nom_de', 'select')
        and (select p.prosecdef and p.pronargdefaults = 0 and has_function_privilege('authenticated', p.oid, 'execute')
                    and not has_function_privilege('anon', p.oid, 'execute')
               from pg_proc p where p.oid = 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)'::regprocedure)
        -- La forme d'hier, à son corps de production ; sous la préparée n° 60 (KM2027-Q1), à celui qu'elle pose.
        and (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
              where p.oid = 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)'::regprocedure)
            = case when to_regprocedure('public.millesime_du_bareme_des_notes(integer)') is null
                   then 'd4cbde011d0ee3057438f39ef39be72c' else '146112a57bbf885d81bf2f7421aaf098' end,
      'observe', 'relu au catalogue');
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs accès, ni leurs pièces et notes',
    'ok', not exists (select 1 from dossiers where id in (df::uuid, ds::uuid))
      and not exists (select 1 from memberships where id in (acces_f::uuid, acces_s::uuid))
      and not exists (select 1 from pieces where dossier_id in (df::uuid, ds::uuid))
      and not exists (select 1 from notes_de_frais where dossier_id in (df::uuid, ds::uuid)),
    'observe', 'relu');
  perform set_config('essai.justificatif_au_nom_de', (verdicts || mutations)::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.justificatif_au_nom_de')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
