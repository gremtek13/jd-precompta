-- CE QUE TOUT ACCÈS DU DOSSIER LIT, AVEC OU SANS SES CASES (relecture adverse de 285 à 291, 04/12/2026). Le récit :
-- HISTORIQUE.md, « 04/12/2026 — RELECTURE ADVERSE DE 285 À 291 » ; la phrase de l'onglet Accès : `CE_QUE_LIT_TOUT_ACCES`
-- (src/lib/droitsAcces.ts), que droitsAcces.test.ts confronte aux policies de l'export. À rejouer après toute migration qui
-- touche la lecture des pièces, de leur texte, des documents administratifs, des cotisations ou des repères annuels — le
-- resserrement des pièces (B6) d'abord : ce jour-là, les lignes CONSTAT se reprennent avec lui.
--
-- Ce qui se prouve ici, et ne se relit pas (CONSTAT, l'état de la production au 04/12/2026) : un accès qui ne porte que
-- « Notes de frais » — la case qu'un salarié reçoit (B7) — lit, sous sa session, la pièce d'achat que le chef a déposée (son
-- montant et son fournisseur), son texte lu, un document administratif, une échéance de cotisation (son montant appelé) et
-- les repères annuels (le résultat, le chiffre d'affaires) ; un accès SANS aucune case lit exactement la même chose (la
-- lecture tient à l'accès, pas à la case) ; le client d'un autre dossier n'en lit rien (le contrôle qui prouve que l'essai
-- voit : un essai aveugle rendrait tout ou rien). Les lignes CONSTAT sont VRAIES quand la lecture s'observe : l'essai dit
-- l'état, il ne le cache pas.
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
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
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
    -- Ce que le cabinet a posé dans DT : une pièce d'achat déposée par le chef et son texte lu, un document administratif, une
    -- échéance de cotisation, les repères de 2025.
    insert into pieces (id, dossier_id, uploaded_by, storage_path, nom_fichier, storage_hash, type_piece, montant_ttc, tiers)
      values (piece::uuid, dt::uuid, chef::uuid, dt || '/' || piece || '.pdf', 'facture.pdf', repeat('e1', 32), 'achat', 120, 'Fournisseur essai');
    insert into piece_textes_ocr (piece_id, dossier_id, texte) values (piece::uuid, dt::uuid, 'FACTURE Fournisseur essai 120,00');
    insert into documents_divers (id, dossier_id, storage_path, nom_fichier, categorie)
      values (document::uuid, dt::uuid, dt || '/documents/' || document || '.pdf', 'attestation.pdf', 'attestation');
    insert into cotisations_declarees (dossier_id, echeance, montant_appele) values (dt::uuid, date '2026-02-05', 1234.56);
    insert into references_annuelles (dossier_id, annee, source, resultat_net, chiffre_affaires)
      values (dt::uuid, 2025, 'saisie_manuelle', 61000, 98000);

    for e in select * from (values
      (1, 'CONSTAT (jusqu''à B6) 1. un accès « Notes de frais » seul — la case d''un salarié — lit tout cela', dt, true, tout_lu),
      (2, 'CONSTAT (jusqu''à B6) 2. un accès sans aucune case lit la même chose : la lecture tient à l''accès, pas à la case', dt, false, tout_lu),
      (3, '3. le client d''un autre dossier n''en lit rien (le contrôle qui prouve que l''essai voit)', du, true, rien_lu)
    ) as t(rang, etape, dossier_de_l_acces, frais, attendu) order by rang loop
      v_obs := null;
      begin
        perform set_config('request.jwt.claims', '', true);
        insert into memberships (user_id, dossier_id, role, email, droit_frais)
          values (client::uuid, e.dossier_de_l_acces::uuid, 'client', 'essai-lectures@example.test', e.frais);
        begin
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
          execute replace(lecture, '{DT}', dt) into v_obs;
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

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs accès, ni leurs lignes',
    'ok', not exists (select 1 from dossiers where id in (dt::uuid, du::uuid))
      and not exists (select 1 from memberships where dossier_id in (dt::uuid, du::uuid))
      and not exists (select 1 from pieces where id = piece::uuid)
      and not exists (select 1 from trace_des_droits where dossier_id in (dt::uuid, du::uuid)),
    'observe', 'relu');
  perform set_config('essai.lectures_de_tout_acces', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.lectures_de_tout_acces')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
