-- CE QUE TOUT ACCÈS DU DOSSIER LIT, AVEC OU SANS SES CASES (relecture adverse de 285 à 291, 04/12/2026). Le récit :
-- HISTORIQUE.md, « 04/12/2026 — RELECTURE ADVERSE DE 285 À 291 » ; la phrase de l'onglet Accès : `CE_QUE_LIT_TOUT_ACCES`
-- (src/lib/droitsAcces.ts), que droitsAcces.test.ts confronte aux policies de l'export. À rejouer après toute migration qui
-- touche la lecture des pièces, de leur texte, de leur fil, des documents administratifs, des cotisations, des repères
-- annuels ou du seau des pièces — B6c (`lectures_du_client_resserrees`, préparée le 04/12/2026) d'abord : l'essai juge
-- les deux états, sans elle et avec elle (docs/conceptions/61-…, § 3.4).
--
-- Ce qui se prouve ici, et ne se relit pas. JUSQU'À B6c (CONSTAT, l'état de la production au 04/12/2026) : un accès qui ne
-- porte que « Notes de frais » — la case qu'un salarié reçoit (B7) — lit, sous sa session, la pièce d'achat que le chef a
-- déposée (son montant et son fournisseur), son texte lu, un document administratif, une échéance de cotisation (son
-- montant appelé) et les repères annuels (le résultat, le chiffre d'affaires) ; un accès SANS aucune case lit exactement la
-- même chose (la lecture tient à l'accès, pas à la case). SOUS B6c : ces deux accès n'en lisent plus rien ; un accès
-- « Dossier » (le dirigeant, B6a) lit tout cela ; sans « Dossier », il lit sa pièce, son texte lu, son fil, son document et
-- leurs fichiers, eux seuls, et pas le fichier de la pièce du chef par son chemin. Dans les deux états, le client d'un autre
-- dossier n'en lit rien (le contrôle qui prouve que l'essai voit : un essai aveugle rendrait tout ou rien). Les lignes
-- CONSTAT sont VRAIES quand la lecture s'observe : l'essai dit l'état, il ne le cache pas.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `ac0e0000-0000-4000-8042`) ; l'accès d'essai au compte client
-- d'essai, posé sans session (le chemin de create-client-access) dans l'un ou dans l'autre selon l'étape. Chaque étape se joue
-- dans sa sous-transaction et s'y ANNULE, le jeu à la fin, et « rien n'est resté » le relit. Les verdicts voyagent dans un
-- réglage LOCAL (`essai.lectures_de_tout_acces`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne
-- contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de ses dossiers. Hors de l'outil
-- d'exécution, en UNE transaction (`psql -1`).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  dt constant text := 'ac0e0000-0000-4000-8042-0000000000d1';
  du constant text := 'ac0e0000-0000-4000-8042-0000000000d2';
  piece constant text := 'ac0e0000-0000-4000-8042-0000000000e1';
  document constant text := 'ac0e0000-0000-4000-8042-0000000000e2';
  piece_du_client constant text := 'ac0e0000-0000-4000-8042-0000000000e3';
  document_du_client constant text := 'ac0e0000-0000-4000-8042-0000000000e4';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  -- B6a (la case « Dossier », `case_dossier_de_l_acces`) et B6c (`lectures_du_client_resserrees`) : les deux états.
  b6a constant boolean := exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass
                                    and a.attname = 'droit_dossier' and not a.attisdropped);
  b6c constant boolean := to_regprocedure('public.fichier_de_ses_depots(text)') is not null;
  -- `documents_divers.deposant` naît avec B6a (le compte qui a déposé, `auth.uid()` par défaut) : nommé dès qu'il existe.
  deposant_en_base constant boolean := exists (select 1 from pg_attribute a where a.attrelid = 'public.documents_divers'::regclass
                                                 and a.attname = 'deposant' and not a.attisdropped);
  -- Ce que la session lit du dossier DT, table par table : le nombre de lignes, et les montants qu'elle en apprend.
  lecture constant text := $q$select (select count(*) from pieces where dossier_id = '{DT}') || ' pièce ('
      || coalesce((select montant_ttc::text || ' ' || tiers from pieces where dossier_id = '{DT}'), '-') || ') ; '
    || (select count(*) from piece_textes_ocr where dossier_id = '{DT}') || ' texte lu ; '
    || (select count(*) from documents_divers where dossier_id = '{DT}') || ' document ; '
    || (select count(*) from cotisations_declarees where dossier_id = '{DT}') || ' cotisation ('
      || coalesce((select montant_appele::text from cotisations_declarees where dossier_id = '{DT}'), '-') || ') ; '
    || (select count(*) from references_annuelles where dossier_id = '{DT}') || ' repère ('
      || coalesce((select resultat_net::text || ' ' || chiffre_affaires::text from references_annuelles where dossier_id = '{DT}'), '-') || ')'$q$;
  tout_lu constant text := '1 pièce (120.00 Fournisseur essai) ; 1 texte lu ; 1 document ; 1 cotisation (1234.56) ; 1 repère (61000 98000)';
  rien_lu constant text := '0 pièce (-) ; 0 texte lu ; 0 document ; 0 cotisation (-) ; 0 repère (-)';
  -- Le dépôt du client, sous sa session, comme ses écrans le font (src/lib/depot.ts : le fichier d'abord, puis sa ligne — B6c
  -- exige qu'une ligne du client désigne un fichier neuf qu'il a déposé, `fichier_neuf_de_l_appelant`) : les fichiers de sa
  -- pièce et de son document, déposés il y a une heure (au-delà du quart d'heure du dépôt : seule sa ligne désigne chacun),
  -- sa pièce (lui l'auteur), son texte lu, une précision dans son fil, un document administratif (lui le déposant).
  depot_du_client constant text := $q$insert into storage.objects (bucket_id, name, owner_id, created_at) values
      ('pieces', '{DT}/{PC}.pdf', '{CLIENT}', now() - interval '1 hour'), ('pieces', '{DT}/documents/{DC}.pdf', '{CLIENT}', now() - interval '1 hour');
    insert into pieces (id, dossier_id, uploaded_by, storage_path, nom_fichier, storage_hash)
      values ('{PC}', '{DT}', '{CLIENT}', '{DT}/{PC}.pdf', 'ticket.pdf', repeat('e3', 32));
    insert into piece_textes_ocr (piece_id, dossier_id, texte) values ('{PC}', '{DT}', 'TICKET 12,00');
    insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values ('{DT}', '{PC}', '{CLIENT}', 'client', 'Le ticket du parking.');
    insert into documents_divers (id, dossier_id, {DEPOSANT}storage_path, nom_fichier, categorie)
      values ('{DC}', '{DT}', {CLIENT_DEPOSANT}'{DT}/documents/{DC}.pdf', 'kbis.pdf', 'attestation')$q$;
  -- Ce que la session en lit : les pièces, les textes, le fil, les documents et les fichiers du seau de DT, par leur nom.
  lecture_des_siens constant text := $q$select 'pièces ' || coalesce((select string_agg(nom_fichier, ',' order by nom_fichier collate "C") from pieces where dossier_id = '{DT}'), '-')
    || ' ; textes ' || coalesce((select string_agg(texte, ',' order by texte collate "C") from piece_textes_ocr where dossier_id = '{DT}'), '-')
    || ' ; fil ' || coalesce((select string_agg(texte, ',' order by texte collate "C") from piece_commentaires where dossier_id = '{DT}'), '-')
    || ' ; documents ' || coalesce((select string_agg(nom_fichier, ',' order by nom_fichier collate "C") from documents_divers where dossier_id = '{DT}'), '-')
    || ' ; fichiers ' || (select count(*) from storage.objects where bucket_id = 'pieces' and name like '{DT}/%')$q$;
  siens_seuls constant text := 'pièces ticket.pdf ; textes TICKET 12,00 ; fil Le ticket du parking. ; documents kbis.pdf ; fichiers 2';
  siens_et_cabinet constant text := 'pièces facture.pdf,ticket.pdf ; textes FACTURE Fournisseur essai 120,00,TICKET 12,00 ; '
    || 'fil Le ticket du parking.,Une précision du cabinet. ; documents attestation.pdf,kbis.pdf ; fichiers 3';
  fichier_du_chef constant text := $q$select count(*)::text from storage.objects where bucket_id = 'pieces' and name = '{DT}/{PIECE}.pdf'$q$;
  verdicts jsonb := '[]'::jsonb;
  e record;
  v_obs text;
begin
  verdicts := verdicts || jsonb_build_object('rang', 0,
    'etape', '0. les profils : le chef super-administrateur et chef du cabinet, le compte d''essai ni membre ni super-administrateur',
    'ok', exists (select 1 from cabinet_admins where user_id::text = chef and cabinet_id = cabinet and role = 'comptable_en_chef')
      and exists (select 1 from super_admins where user_id::text = chef)
      and not exists (select 1 from cabinet_admins where user_id::text = client),
    'observe', 'lus');

  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (dt::uuid, 'ESSAI LECTURES DE TOUT ACCÈS DT', cabinet, 'tresorerie', '455000', 'exonere'),
      (du::uuid, 'ESSAI LECTURES DE TOUT ACCÈS DU', cabinet, 'tresorerie', '455000', 'exonere');
    -- Ce que le cabinet a posé dans DT : une pièce d'achat déposée par le chef, son texte lu et une précision dans son fil,
    -- un document administratif, une échéance de cotisation, les repères de 2025 ; et, sous la session du chef, le fichier
    -- de sa pièce.
    insert into pieces (id, dossier_id, uploaded_by, storage_path, nom_fichier, storage_hash, type_piece, montant_ttc, tiers)
      values (piece::uuid, dt::uuid, chef::uuid, dt || '/' || piece || '.pdf', 'facture.pdf', repeat('e1', 32), 'achat', 120, 'Fournisseur essai');
    insert into piece_textes_ocr (piece_id, dossier_id, texte) values (piece::uuid, dt::uuid, 'FACTURE Fournisseur essai 120,00');
    insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte)
      values (dt::uuid, piece::uuid, chef::uuid, 'cabinet', 'Une précision du cabinet.');
    insert into documents_divers (id, dossier_id, storage_path, nom_fichier, categorie)
      values (document::uuid, dt::uuid, dt || '/documents/' || document || '.pdf', 'attestation.pdf', 'attestation');
    insert into cotisations_declarees (dossier_id, echeance, montant_appele) values (dt::uuid, date '2026-02-05', 1234.56);
    insert into references_annuelles (dossier_id, annee, source, resultat_net, chiffre_affaires)
      values (dt::uuid, 2025, 'saisie_manuelle', 61000, 98000);
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into storage.objects (bucket_id, name, owner_id) values ('pieces', dt || '/' || piece || '.pdf', chef);
    reset role;
    perform set_config('request.jwt.claims', '', true);

    -- Une étape : {rang, étape, le dossier de l'accès, « Notes de frais », « Dossier » (dès que la base a la case), ce que le
    -- client dépose d'abord sous sa session, la lecture, ce qu'elle doit rendre}.
    for e in select * from (values
      (1, 'CONSTAT (jusqu''à B6c) 1. un accès « Notes de frais » seul — la case d''un salarié — lit tout cela ; sous B6c, plus rien',
        dt, true, false, null::text, lecture, case when b6c then rien_lu else tout_lu end),
      (2, 'CONSTAT (jusqu''à B6c) 2. un accès sans aucune case lit la même chose : la lecture tient à l''accès ; sous B6c, plus rien',
        dt, false, false, null::text, lecture, case when b6c then rien_lu else tout_lu end),
      (3, '3. le client d''un autre dossier n''en lit rien (le contrôle qui prouve que l''essai voit)',
        du, true, false, null::text, lecture, rien_lu),
      (4, '4. un accès « Dossier » (le dirigeant, B6a) lit tout cela, sous B6c comme avant',
        dt, false, true, null::text, lecture, tout_lu),
      (5, '5. sans « Dossier », il lit sa pièce, son texte lu, son fil, son document et leurs fichiers — sous B6c, eux seuls',
        dt, false, false, depot_du_client, lecture_des_siens, case when b6c then siens_seuls else siens_et_cabinet end),
      (6, '6. sans « Dossier », il ne lit pas le fichier de la pièce du chef par son chemin (sous B6c ; avant, il le lit)',
        dt, false, false, null::text, fichier_du_chef, case when b6c then '0' else '1' end)
    ) as t(rang, etape, dossier_de_l_acces, frais, dossier, depot, requete, attendu) order by rang loop
      v_obs := null;
      begin
        perform set_config('request.jwt.claims', '', true);
        insert into memberships (user_id, dossier_id, role, email, droit_frais)
          values (client::uuid, e.dossier_de_l_acces::uuid, 'client', 'essai-lectures@example.test', e.frais);
        if b6a then
          execute format('update memberships set droit_dossier = %L where user_id = %L and dossier_id = %L',
                         e.dossier, client, e.dossier_de_l_acces);
        end if;
        begin
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
          if e.depot is not null then
            execute replace(replace(replace(replace(replace(replace(e.depot,
              '{DEPOSANT}', case when deposant_en_base then 'deposant, ' else '' end),
              '{CLIENT_DEPOSANT}', case when deposant_en_base then '''{CLIENT}'', ' else '' end),
              '{DT}', dt), '{PC}', piece_du_client), '{DC}', document_du_client), '{CLIENT}', client);
          end if;
          execute replace(replace(e.requete, '{DT}', dt), '{PIECE}', piece) into v_obs;
          reset role;
        exception when others then
          reset role;
          v_obs := sqlstate || ' ' || sqlerrm;
        end;
        perform set_config('request.jwt.claims', '', true);
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_obs := 'ESSAI ' || sqlstate || ' ' || sqlerrm;
        end if;
      end;
      reset role;
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape, 'ok', v_obs = e.attendu, 'observe', coalesce(v_obs, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs accès, ni leurs lignes, ni leurs fichiers',
    'ok', not exists (select 1 from dossiers where id in (dt::uuid, du::uuid))
      and not exists (select 1 from memberships where dossier_id in (dt::uuid, du::uuid))
      and not exists (select 1 from pieces where id in (piece::uuid, piece_du_client::uuid))
      and not exists (select 1 from storage.objects where bucket_id = 'pieces' and name like dt || '/%')
      and not exists (select 1 from trace_des_droits where dossier_id in (dt::uuid, du::uuid)),
    'observe', 'relu');
  perform set_config('essai.lectures_de_tout_acces', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.lectures_de_tout_acces')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
