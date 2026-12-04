-- LE REFUS D'UNE NOTE DE FRAIS LIBÈRE SON JUSTIFICATIF (NDFREF-Q1 (A), 04/12/2026 ; la migration
-- supabase/schema/20261204203955_refus_libere_le_justificatif.sql, en production depuis le 04/12/2026, 295). Le récit : HISTORIQUE.md, « 04/12/2026 —
-- NDFREF-Q1 (A) : LE REFUS D'UNE NOTE DE FRAIS LIBÈRE SON JUSTIFICATIF (PRÉPARÉE, PAS APPLIQUÉE) ». À rejouer après toute
-- migration qui touche `notes_de_frais`, sa garde ou `refuser_note_de_frais` ; notesDeFrais.sql juge le reste des notes.
--
-- Ce qui se prouve ici, et ne se relit pas : l'accès « Achats » et le cabinet refusent une note soumise, et son justificatif est
-- libéré — la pièce reste au dossier, aucune note ne la cite plus, ce que la garde des pièces lit pour refuser une suppression —,
-- le motif, l'auteur et la date du refus gardés ; la pièce libérée justifie une autre note de son auteur ; l'approbation ne libère
-- rien ; la restauration (le super-administrateur) réinsère une note refusée qui cite sa pièce, l'état d'une sauvegarde d'avant ;
-- la garde refuse, même sous le réglage des fonctions, un refus qui garde le justificatif, une note refusée qui reprend une pièce
-- ou qui change autre chose que son justificatif, et laisse une note refusée libérer le sien ; le catalogue. Et quatre MUTATIONS,
-- qui doivent mordre. La SUPPRESSION de la pièce libérée ne se joue pas ici (un essai joué en production ne supprime rien) : elle
-- s'est jouée à la main sur une copie de réplique, le 04/12/2026.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `b7f00000-0000-4000-8000`) : DA, où l'accès du client d'essai
-- porte « Notes de frais » et « Achats » ; DN, où il ne porte que « Notes de frais ». Chaque étape se joue dans sa
-- sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) ; le jeu s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est
-- resté » le relit. Les verdicts voyagent dans un réglage LOCAL (`essai.refus_libere`) : le fichier se joue d'un seul appel, ne
-- crée ni table ni fonction, ne contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de ses
-- dossiers. Hors de l'outil d'exécution, en UNE transaction (`psql -1`). Sans la migration, une ligne dit qu'il attend (EN
-- ATTENTE) et rien ne s'écrit.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  da constant text := 'b7f00000-0000-4000-8000-0000000000d2';
  dn constant text := 'b7f00000-0000-4000-8000-0000000000d1';
  acces_a constant text := 'b7f00000-0000-4000-8000-0000000000a2';
  acces_n constant text := 'b7f00000-0000-4000-8000-0000000000a1';
  inconnu constant text := 'b7f00000-0000-4000-8000-0000000000f1';
  pa constant text := 'b7f00000-0000-4000-8000-0000000000e2';
  nx constant text := 'b7f00000-0000-4000-8000-0000000000c1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  e record; k record; v_code text; v_msg text; v_req text; v_pose text; v_pose_client text; v_obs text; v_ok boolean; v_ddl text; v_avant text;
  -- Les gabarits : le ticket du client dans DA ; sa note soumise avec ce ticket, version 2 ; la même, refusée par lui ; une note
  -- d'un AUTRE compte, réinsérée par la restauration : soumise avec le ticket, refusée avec lui (l'état d'avant), refusée sans.
  gabarits constant jsonb := jsonb_build_object(
    '{PJA}', $q$insert into pieces (id, dossier_id, uploaded_by, storage_path, nom_fichier, type_piece) values ('{PA}', '{DA}', '{CLIENT}', '{DA}/essai-ndfref-ticket.pdf', 'ticket.pdf', 'note_frais')$q$,
    '{NA}', $q$select 1 from soumettre_note_de_frais((select n.id from enregistrer_note_de_frais('{DA}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, '{PA}', null, null, null, null) n), 1)$q$,
    '{NA_REFUSEE}', $q$select 1 from refuser_note_de_frais((select n.id from soumettre_note_de_frais((select n.id from enregistrer_note_de_frais('{DA}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, '{PA}', null, null, null, null) n), 1) n), 2, 'Hors de la politique de frais')$q$,
    '{AUTRE_SOUMISE_PJ}', $q$insert into notes_de_frais (id, dossier_id, auteur, date_depense, nature, motif, montant_ttc, piece_id, etat, soumise_le) values ('{NX}', '{DA}', '{INCONNU}', '2026-11-02', 'repas', 'Déjeuner', 24.50, '{PA}', 'soumise', now())$q$,
    '{AUTRE_REFUSEE_PJ}', $q$insert into notes_de_frais (id, dossier_id, auteur, date_depense, nature, motif, montant_ttc, piece_id, etat, soumise_le, refusee_par, refusee_le, motif_refus) values ('{NX}', '{DA}', '{INCONNU}', '2026-11-02', 'repas', 'Déjeuner', 24.50, '{PA}', 'refusee', now(), '{CHEF}', now(), 'Hors de la politique de frais')$q$,
    '{AUTRE_REFUSEE}', $q$insert into notes_de_frais (id, dossier_id, auteur, date_depense, nature, motif, montant_ttc, etat, soumise_le, refusee_par, refusee_le, motif_refus) values ('{NX}', '{DA}', '{INCONNU}', '2026-11-02', 'repas', 'Déjeuner', 24.50, 'refusee', now(), '{CHEF}', now(), 'Hors de la politique de frais')$q$);
  valeurs constant jsonb := jsonb_build_object(
    '{DA}', da, '{DN}', dn, '{PA}', pa, '{NX}', nx, '{CHEF}', chef, '{CLIENT}', client, '{INCONNU}', inconnu);
  -- Ce qu'une note du client dans DA est devenue, et ce qui reste de son ticket : l'état, le justificatif libéré, la version,
  -- la pièce toujours au dossier, les notes qui la citent (ce que lit la garde des pièces pour refuser une suppression).
  sa_note constant text := $q$n.etat || ' ' || (n.piece_id is null) || ' ' || n.version || ' ' || (select count(*) from pieces p where p.id = '{PA}') || ' ' || (select count(*) from notes_de_frais x where x.piece_id = '{PA}')$q$;
  verdicts jsonb := '[]'::jsonb;
  mutations jsonb := '[]'::jsonb;
begin
  if to_regclass('public.notes_de_frais') is null
     or position('note de frais libère son justificatif.' in
                 coalesce((select p.prosrc from pg_proc p where p.oid = to_regprocedure('public.garder_note_de_frais()')), '')) = 0 then
    perform set_config('essai.refus_libere', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration refus_libere_le_justificatif', 'ok', true,
      'observe', 'absente : l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (da::uuid, 'ESSAI REFUS LIBÈRE DA', cabinet, 'tresorerie', '108000', 'exonere'),
      (dn::uuid, 'ESSAI REFUS LIBÈRE DN', cabinet, 'tresorerie', '108000', 'exonere');
    -- B6a (préparée, `case_dossier_de_l_acces`) : « Achats » suppose « Dossier » (23514, pour tout auteur) ; sous elle, les
    -- accès d'essai la portent aussi, ce qui ne change rien à ce que l'essai juge. Sans elle, le jeu d'hier.
    if exists (select from pg_attribute where attrelid = 'public.memberships'::regclass
               and attname = 'droit_dossier' and not attisdropped) then
      insert into memberships (id, user_id, dossier_id, role, email, droit_frais, droit_achats, droit_dossier) values
        (acces_a::uuid, client::uuid, da::uuid, 'client', 'essai-ndfref-a@example.test', true, true, true),
        (acces_n::uuid, client::uuid, dn::uuid, 'client', 'essai-ndfref-n@example.test', true, false, true);
    else
      insert into memberships (id, user_id, dossier_id, role, email, droit_frais, droit_achats) values
        (acces_a::uuid, client::uuid, da::uuid, 'client', 'essai-ndfref-a@example.test', true, true),
        (acces_n::uuid, client::uuid, dn::uuid, 'client', 'essai-ndfref-n@example.test', true, false);
    end if;

    -- Une étape : {rang, étape, ce que le CHEF pose d'abord (super-administrateur, sous sa session), ce que le CLIENT pose
    -- ensuite, le profil — `chef`, `client` ou `service` (le rôle des Edge Functions, sans RLS) —, sa requête, le code attendu
    -- (`OK` : acceptée) et ce qu'elle rend, ou les mots du refus}. Une mutation rejoue une étape après son instruction.
    for e in
      with etapes (rang, etape, pose, pose_client, profil, requete, code, attendu) as (values
        (1, '1. l''accès « Achats » refuse une note soumise : refusée, justificatif libéré, version 3 ; la pièce reste, aucune note ne la cite', '{PJA}', '{NA}', 'client',
          $q$select 1 from refuser_note_de_frais((select x.id from notes_de_frais x where x.dossier_id = '{DA}'), 2, 'Hors de la politique de frais')
           {ET_PUIS} select {SA_NOTE} || ' ' || n.motif_refus || ' ' || (n.refusee_par::text = '{CLIENT}') from notes_de_frais n where n.dossier_id = '{DA}'$q$, 'OK', 'refusee true 3 1 0 Hors de la politique de frais true'),
        (2, '2. le cabinet de même, le refus signé par lui', '{PJA}', '{NA}', 'chef',
          $q$select 1 from refuser_note_de_frais((select x.id from notes_de_frais x where x.dossier_id = '{DA}'), 2, 'Sans rapport avec l''activité')
           {ET_PUIS} select {SA_NOTE} || ' ' || (n.refusee_par::text = '{CHEF}') || ' ' || (n.refusee_le is not null) from notes_de_frais n where n.dossier_id = '{DA}'$q$, 'OK', 'refusee true 3 1 0 true true'),
        (3, '3. la pièce libérée justifie une autre note de son auteur', '{PJA}', '{NA_REFUSEE}', 'client',
          $q$select 1 from enregistrer_note_de_frais('{DA}', null, null, '2026-11-02', 'repas', 'Déjeuner, de nouveau', 24.50, null, null, '{PA}', null, null, null, null)
           {ET_PUIS} select string_agg(n.etat || ' ' || coalesce((n.piece_id::text = '{PA}')::text, 'sans'), ', ' order by n.etat) from notes_de_frais n where n.dossier_id = '{DA}'$q$, 'OK', 'brouillon true, refusee sans'),
        (4, '4. l''approbation ne libère rien : la note approuvée cite toujours son justificatif', '{PJA}', '{NA}', 'client',
          $q$select n.etat || ' ' || (n.piece_id::text = '{PA}') from approuver_note_de_frais((select x.id from notes_de_frais x where x.dossier_id = '{DA}'), 2) n$q$, 'OK', 'approuvee true'),
        (5, '5. le refus refuse toujours une note qui n''est pas soumise, sans rien libérer (22023)', '{PJA}', '{NA_REFUSEE}', 'client',
          $q$select 1 from refuser_note_de_frais((select x.id from notes_de_frais x where x.dossier_id = '{DA}'), 3, 'Encore')$q$, '22023', 'Seule une note soumise s''approuve ou se refuse.'),
        (6, '6. la restauration réinsère une note refusée qui cite sa pièce (une sauvegarde d''avant)', '{PJA}', null, 'chef',
          $q$with m as ({AUTRE_REFUSEE_PJ} returning 1) select count(*)::text from m$q$, 'OK', '1'),
        (7, '7. la garde : un refus qui garde le justificatif, même sous le réglage des fonctions (23514)', $q${PJA}; {AUTRE_SOUMISE_PJ}$q$, null, 'service',
          $q$with s as (select set_config('jd.notes_de_frais', '{NX}', true) as v) update notes_de_frais set etat = 'refusee', refusee_par = '{CHEF}', refusee_le = now(), motif_refus = 'Motif' from s where id = '{NX}' returning 1$q$, '23514', 'Le refus d''une note de frais libère son justificatif.'),
        (8, '8. la garde : une note refusée restaurée avec sa pièce la libère sous le réglage des fonctions', $q${PJA}; {AUTRE_REFUSEE_PJ}$q$, null, 'service',
          $q$with s as (select set_config('jd.notes_de_frais', '{NX}', true) as v) update notes_de_frais set piece_id = null, version = version + 1, modifiee_le = now() from s where id = '{NX}' returning (piece_id is null)::text || ' ' || version || ' ' || etat || ' ' || motif_refus$q$, 'OK', 'true 2 refusee Hors de la politique de frais'),
        (9, '9. la garde : une note refusée ne reprend pas de pièce (23514)', $q${PJA}; {AUTRE_REFUSEE}$q$, null, 'service',
          $q$with s as (select set_config('jd.notes_de_frais', '{NX}', true) as v) update notes_de_frais set piece_id = '{PA}' from s where id = '{NX}' returning 1$q$, '23514', 'Une note de frais passe d''un brouillon à soumise ou retirée, de soumise à approuvée ou refusée, d''approuvée à remboursée : rien d''autre.'),
        (10, '10. la garde : en libérant sa pièce, une note refusée ne change rien d''autre (23514)', $q${PJA}; {AUTRE_REFUSEE_PJ}$q$, null, 'service',
          $q$with s as (select set_config('jd.notes_de_frais', '{NX}', true) as v) update notes_de_frais set piece_id = null, motif_refus = 'Autre motif' from s where id = '{NX}' returning 1$q$, '23514', 'Une note de frais soumise ne se réécrit pas : seul son passage suivant s''y ajoute.'),
        (11, '11. la garde : sans le réglage des fonctions, rien ne se libère en direct (42501)', $q${PJA}; {AUTRE_REFUSEE_PJ}$q$, null, 'service',
          $q$update notes_de_frais set piece_id = null where id = '{NX}' returning 1$q$, '42501', 'Une note de frais ne s''écrit que par ses fonctions.')
      ),
      mutations (m, libelle, ddl, rang) as (values
        ('M1', 'M1 — le refus garde le justificatif', $m$FONCTION:refuser_note_de_frais(uuid,integer,text):piece_id = null, :$m$, 1),
        ('M2', 'M2 — la garde laisse une note refusée garder sa pièce', $m$FONCTION:garder_note_de_frais():if new.etat = 'refusee' and new.piece_id is not null then:if false then$m$, 7),
        ('M3', 'M3 — la garde laisse une note refusée changer de pièce', $m$FONCTION:garder_note_de_frais():and old.piece_id is not null and new.piece_id is null)) then:)) then$m$, 9),
        ('M4', 'M4 — la garde laisse une note refusée changer son motif', $m$FONCTION:garder_note_de_frais():when old.etat = 'refusee' then array['piece_id']:when old.etat = 'refusee' then array['piece_id', 'motif_refus']$m$, 10)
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
        -- Les gabarits d'abord, puis les valeurs : aucun gabarit n'en porte un autre.
        v_pose := e.pose; v_pose_client := e.pose_client; v_req := replace(e.requete, '{SA_NOTE}', sa_note);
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
          -- `{ET_PUIS}` coupe la requête en deux instructions : la seconde voit ce que la première a écrit (dans une même
          -- instruction, une lecture ne voit pas ce qu'une fonction appelée vient d'écrire).
          if position('{ET_PUIS}' in v_req) > 0 then
            execute split_part(v_req, '{ET_PUIS}', 1);
            execute split_part(v_req, '{ET_PUIS}', 2) into v_obs;
          else
            execute v_req into v_obs;
          end if;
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

    -- Le catalogue : le refus à authenticated, ni à l'anonyme ; la garde à personne, son déclencheur actif ; le commentaire de
    -- la colonne dit la libération.
    verdicts := verdicts || jsonb_build_object('rang', 90, 'etape', '90. le catalogue : le refus à authenticated seul, la garde à personne et son déclencheur, la colonne qui dit la libération',
      'ok', (select p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
               from pg_proc p where p.oid = 'public.refuser_note_de_frais(uuid, integer, text)'::regprocedure)
        and (select not p.prosecdef and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
               from pg_proc p where p.oid = 'public.garder_note_de_frais()'::regprocedure)
        and exists (select 1 from pg_trigger t where t.tgrelid = 'public.notes_de_frais'::regclass and t.tgname = 'notes_de_frais_garde'
                     and t.tgfoid = 'public.garder_note_de_frais()'::regprocedure and t.tgenabled = 'O')
        and col_description('public.notes_de_frais'::regclass,
              (select a.attnum from pg_attribute a where a.attrelid = 'public.notes_de_frais'::regclass and a.attname = 'piece_id'))
            like '%Libéré au retrait du brouillon et au refus de la note%',
      'observe', 'relu au catalogue');
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs accès, ni leurs pièces et notes',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, dn::uuid))
      and not exists (select 1 from memberships where id in (acces_a::uuid, acces_n::uuid))
      and not exists (select 1 from pieces where dossier_id in (da::uuid, dn::uuid))
      and not exists (select 1 from notes_de_frais where dossier_id in (da::uuid, dn::uuid)),
    'observe', 'relu');
  perform set_config('essai.refus_libere', (verdicts || mutations)::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.refus_libere')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
