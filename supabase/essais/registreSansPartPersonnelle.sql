-- UNE PIÈCE QUI PORTE UNE PART PERSONNELLE N'ENTRE PAS AU REGISTRE DES IMMOBILISATIONS, EN BASE (conception 64, § 8, point 6 ;
-- PARTNDR-Q1 (A) ; la migration n° 40 `registre_sans_part_personnelle`, en production depuis le 09/12/2026, 308 :
-- supabase/schema/20261209124107_registre_sans_part_personnelle.sql). Le récit : HISTORIQUE.md, « 08/12/2026 — PARTNDR : LE
-- REGISTRE SANS PART PERSONNELLE, EN BASE (PRÉPARÉE 40) ». À rejouer après toute migration qui touche ses deux gardes, la porte
-- d'accès devant les gardes, la garde des citations du registre, la garde de la part ou ses fonctions de pose, ou la RLS de
-- `pieces` et d'`immobilisations`. SANS LA MIGRATION (sa garde `garder_piece_du_registre_sans_part` absente du catalogue), il se
-- dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : deux fonctions security definer (search_path public), qu'aucun rôle de l'API n'exécute ; deux déclencheurs
--      à leur définition, chacun à son rang (après la garde des citations du registre, après la garde de la part ; les derniers
--      restent ceux qui jugent le dossier) ; la garde du registre lit la pièce sous son verrou partagé (`for share`), relu dans
--      son instruction (filet de la base, lot B02, 01/01/2027 : sans lui, aucun contrôle ne tombait) ;
--   2. L'INSCRIPTION (le côté du registre) : une pièce sans part s'inscrit ; une pièce qui porte une part ne s'inscrit pas, pour
--      tout auteur — un chef du cabinet qui n'est pas super-administrateur (le compte du client d'essai, rattaché au cabinet le
--      temps de l'étape), le super-administrateur qui restaure (la pièce avec sa part, puis son bien), le propriétaire hors de la
--      RLS — ni par une mise à jour (un bien repris qui prend une pièce, un bien qui change de pièce) ; un bien qui garde sa pièce
--      sans part change librement ; le remède que l'écran dit (la part retirée, la pièce s'inscrit) ;
--   3. LA POSE (le côté de la pièce) : l'écriture des fonctions de pose (leur réglage, leur mise à jour) sur une pièce que le
--      registre cite, comme une course la ferait passer après leur lecture, se refuse au chef et au propriétaire ; la fonction
--      refuse d'abord, par sa lecture inchangée, sous les mêmes mots ; une pièce qui porte une part, hors du registre, et une pièce
--      du registre sans part, reçoivent leurs autres écritures ;
--   4. L'ORDRE : une pièce d'un autre dossier est refusée par la garde des citations, sous ses mots, avant que la garde du registre
--      ne la lise ; un compte sans droit sur le dossier est arrêté par la porte (42501), avant toute garde.
-- La course elle-même (deux sessions) ne se joue pas dans une transaction : son épreuve, sur une réplique, est dans le récit.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c0e65000-0000-4000-8000`), huit pièces. Chaque étape se joue dans
-- sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts voyagent dans un
-- réglage LOCAL à la transaction (`essai.registre_sans_part_personnelle`) : le fichier se joue d'un seul appel, ne crée ni table
-- ni fonction, ne contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de ses dossiers. Hors
-- de l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  da constant text := 'c0e65000-0000-4000-8000-0000000000d1';
  db constant text := 'c0e65000-0000-4000-8000-0000000000d2';
  pfx constant text := 'c0e65000-0000-4000-8000-00000000010';
  bfx constant text := 'c0e65000-0000-4000-8000-0000000002b';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regprocedure('public.garder_piece_du_registre_sans_part()') is not null;
  motif_du_registre constant text :=
    'Cette pièce porte une part personnelle : retirez-la dans la fiche de la pièce (« Part non déductible ») avant de l’inscrire au registre.';
  motif_de_la_piece constant text :=
    'Cette pièce est au registre des immobilisations : elle ne compte pas en charge, aucune part personnelle ne s''y pose.';
  -- La part d'un repas de 25 € en 2026 (9,10 € personnels), posée comme les fonctions la posent : leur réglage, leur mise à jour.
  pose_repas constant text := $q$select set_config('jd.part_personnelle', '{PIECE}', true);
    update pieces set part_personnelle_raison = 'repas', part_personnelle_centimes = 910, repas_nombre = 1,
      repas_valeur_domicile_centimes = 550, repas_limite_centimes = 2140, part_personnelle_posee_par = '{CHEF}',
      part_personnelle_posee_le = now() where id = '{PIECE}';
    select set_config('jd.part_personnelle', '', true);$q$;
  inscrire constant text := $q$insert into immobilisations (dossier_id, libelle, valeur, date_acquisition, duree_annees, piece_id)
      values ('{DA}', 'ESSAI REGISTRE SANS PART', 1000, '2026-03-01', 5, '{PIECE}');$q$;
  bien_b1 constant text := $q$insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition, duree_annees, piece_id)
      values ('{B1}', '{DA}', 'ESSAI REGISTRE SANS PART B1', 1000, '2026-03-01', 5, {PIECE});$q$;
  rattacher_le_second constant text := $q$insert into cabinet_admins (user_id, cabinet_id, role)
      values ('{CLIENT}', '{CABINET}', 'comptable_en_chef');$q$;
  compte_du_registre constant text := $q$(select count(*)::text from immobilisations where piece_id = '{PIECE}')$q$;
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.registre_sans_part_personnelle', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration registre_sans_part_personnelle (PARTNDR-Q1, préparée 40)', 'ok', true,
      'observe', 'absente : seul l''écran retient l''inscription d''une pièce qui porte une part ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI REGISTRE SANS PART DA', cabinet, 'tresorerie', '455000'),
      (db::uuid, 'ESSAI REGISTRE SANS PART DB', cabinet, 'tresorerie', '455000');
    insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece, montant_ttc) values
      ((pfx || '1')::uuid, da::uuid, da || '/partndr-1.pdf', 'p1.pdf', 'achat', 'a_valider', '2026-03-01', 1000.00),
      ((pfx || '2')::uuid, da::uuid, da || '/partndr-2.pdf', 'p2.pdf', 'achat', 'a_valider', '2026-03-02', 25.00),
      ((pfx || '3')::uuid, da::uuid, da || '/partndr-3.pdf', 'p3.pdf', 'achat', 'a_valider', '2026-03-03', 25.00),
      ((pfx || '8')::uuid, db::uuid, db || '/partndr-8.pdf', 'p8.pdf', 'achat', 'a_valider', '2026-03-08', 25.00);

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef`, `client` ou `super` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}. `{PIECE}` se remplace avant les autres marques.
    -- L'étape 1 relit aussi l'instruction par laquelle la garde du registre lit la part : sous le verrou PARTAGÉ de la ligne de
    -- la pièce (la course de 299 fermée), commentaires retirés et blancs ramenés à un seul. Une transaction seule ne le voit
    -- pas (la clé étrangère du bien verrouille déjà la même ligne, en partage de clé) ; la course à deux sessions est dans le
    -- récit.
    for e in select * from (values
      (1, '1. le catalogue : deux gardes security definer (search_path public) qu''aucun rôle de l''API n''exécute, deux déclencheurs à leur définition et à leur rang, la pièce lue sous son verrou partagé',
        null, 'proprio', null,
        $q$(select string_agg(p.proname || ' ' || p.prosecdef::text || ' ' || array_to_string(p.proconfig, ';') || ' '
                              || has_function_privilege('anon', p.oid, 'execute')::text || ' '
                              || has_function_privilege('authenticated', p.oid, 'execute')::text || ' '
                              || has_function_privilege('service_role', p.oid, 'execute')::text, ', ' order by p.proname collate "C")
              from pg_proc p where p.pronamespace = 'public'::regnamespace
               and p.proname in ('garder_piece_du_registre_sans_part', 'garder_part_hors_du_registre'))
           || ' | ' || (select string_agg(pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text, ' ; ' order by t.tgname collate "C")
                          from pg_trigger t where t.tgname in ('immobilisations_tient_sa_piece_sans_part', 'pieces_part_personnelle_hors_du_registre'))
           || ' | ' || ((select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
                          where t.tgrelid = 'public.immobilisations'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
                        ~ '^_acces_avant_les_gardes,(.*,)?immobilisations_tient_sa_citation_piece,immobilisations_tient_sa_piece_sans_part,(.*,)?immobilisations_vers_un_autre_dossier$')::text
           || ' ' || ((select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
                        where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
                      ~ '^_acces_avant_les_gardes,(.*,)?pieces_part_personnelle,pieces_part_personnelle_hors_du_registre,(.*,)?pieces_vers_un_autre_dossier$')::text
           || ' | ' || (select (regexp_replace(regexp_replace(p.prosrc, '[-][-][^\n]*', '', 'g'), '\s+', ' ', 'g')
                                ~ 'select p\.part_personnelle_raison into v_raison from public\.pieces p where p\.id = new\.piece_id for share;')::text
                          from pg_proc p where p.oid = 'public.garder_piece_du_registre_sans_part()'::regprocedure)$q$,
        'OK', 'garder_part_hors_du_registre true search_path=public false false false, garder_piece_du_registre_sans_part true search_path=public false false false'
          || ' | CREATE TRIGGER immobilisations_tient_sa_piece_sans_part BEFORE INSERT OR UPDATE OF piece_id ON public.immobilisations FOR EACH ROW WHEN ((new.piece_id IS NOT NULL)) EXECUTE FUNCTION garder_piece_du_registre_sans_part() O'
          || ' ; CREATE TRIGGER pieces_part_personnelle_hors_du_registre BEFORE UPDATE ON public.pieces FOR EACH ROW WHEN ((new.part_personnelle_raison IS NOT NULL)) EXECUTE FUNCTION garder_part_hors_du_registre() O'
          || ' | true true | true'),
      (2, '2. une pièce sans part s''inscrit au registre, par le chef du cabinet (le geste de l''écran)',
        null, 'chef', replace(inscrire, '{PIECE}', '{P1}'),
        replace(compte_du_registre, '{PIECE}', '{P1}'), 'OK', '1'),
      (3, '3. une pièce qui porte une part ne s''inscrit pas : le refus de l''écran, mot pour mot (un chef du cabinet qui n''est pas super-administrateur)',
        rattacher_le_second || replace(pose_repas, '{PIECE}', '{P2}'), 'client', replace(inscrire, '{PIECE}', '{P2}'),
        null, '23514', motif_du_registre),
      (4, '4. ni par la restauration : le super-administrateur réinsère une pièce avec sa part, puis son bien',
        null, 'super', $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece, montant_ttc,
            part_personnelle_raison, part_personnelle_centimes, repas_nombre, repas_valeur_domicile_centimes, repas_limite_centimes,
            part_personnelle_posee_par, part_personnelle_posee_le)
          values ('{P9}', '{DA}', '{DA}/partndr-9.pdf', 'p9.pdf', 'achat', 'a_valider', '2026-05-05', 25, 'repas', 910, 1, 550, 2140,
                  '{CHEF}', now());$q$ || replace(inscrire, '{PIECE}', '{P9}'),
        null, '23514', motif_du_registre),
      (5, '5. ni hors de la RLS : le propriétaire',
        replace(pose_repas, '{PIECE}', '{P2}'), 'proprio', replace(inscrire, '{PIECE}', '{P2}'),
        null, '23514', motif_du_registre),
      (6, '6. un bien repris sans pièce ne prend pas ensuite une pièce qui porte une part (mise à jour)',
        replace(bien_b1, '{PIECE}', 'null') || replace(pose_repas, '{PIECE}', '{P2}'), 'chef',
        $q$update immobilisations set piece_id = '{P2}' where id = '{B1}';$q$,
        null, '23514', motif_du_registre),
      (7, '7. un bien ne quitte pas sa pièce sans part pour une pièce qui porte une part',
        replace(bien_b1, '{PIECE}', $p$'{P1}'$p$) || replace(pose_repas, '{PIECE}', '{P2}'), 'chef',
        $q$update immobilisations set piece_id = '{P2}' where id = '{B1}';$q$,
        null, '23514', motif_du_registre),
      (8, '8. un bien qui garde sa pièce sans part change de libellé, sa pièce réécrite telle quelle : rien ne le retient',
        replace(bien_b1, '{PIECE}', $p$'{P1}'$p$), 'chef',
        $q$update immobilisations set libelle = 'ESSAI REGISTRE SANS PART AUTRE', piece_id = '{P1}' where id = '{B1}';$q$,
        $q$(select libelle || ' ' || (piece_id = '{P1}')::text from immobilisations where id = '{B1}')$q$,
        'OK', 'ESSAI REGISTRE SANS PART AUTRE true'),
      (9, '9. la course, côté pièce : l''écriture des fonctions de pose (leur réglage, leur mise à jour) sur une pièce que le registre cite déjà se refuse (le chef du cabinet)',
        replace(bien_b1, '{PIECE}', $p$'{P2}'$p$), 'chef', replace(pose_repas, '{PIECE}', '{P2}'),
        null, '23514', motif_de_la_piece),
      (10, '10. et hors de la RLS (le propriétaire, sous le réglage des fonctions)',
        replace(bien_b1, '{PIECE}', $p$'{P2}'$p$), 'proprio', replace(pose_repas, '{PIECE}', '{P2}'),
        null, '23514', motif_de_la_piece),
      (11, '11. la fonction de pose refuse d''abord, par sa lecture inchangée, sous les mêmes mots',
        replace(bien_b1, '{PIECE}', $p$'{P1}'$p$), 'chef', $q$select poser_part_d_usage_mixte('{P1}', 173, 441, 60771);$q$,
        null, '23514', motif_de_la_piece),
      (12, '12. une pièce qui porte une part, hors du registre, change de tiers : rien ne la retient',
        replace(pose_repas, '{PIECE}', '{P2}'), 'chef', $q$update pieces set tiers = 'ESSAI TIERS' where id = '{P2}';$q$,
        $q$(select tiers || ' ' || part_personnelle_centimes::text from pieces where id = '{P2}')$q$, 'OK', 'ESSAI TIERS 910'),
      (13, '13. une pièce du registre, sans part, change de tiers : la garde de la pièce ne tire pas',
        replace(bien_b1, '{PIECE}', $p$'{P1}'$p$), 'chef', $q$update pieces set tiers = 'ESSAI TIERS' where id = '{P1}';$q$,
        $q$(select tiers || ' ' || coalesce(part_personnelle_raison, '-') from pieces where id = '{P1}')$q$, 'OK', 'ESSAI TIERS -'),
      (14, '14. le remède que l''écran dit : la part retirée dans la fiche de la pièce, la pièce s''inscrit',
        replace(pose_repas, '{PIECE}', '{P3}'), 'chef', $q$select retirer_part_personnelle('{P3}');$q$ || replace(inscrire, '{PIECE}', '{P3}'),
        replace(compte_du_registre, '{PIECE}', '{P3}') || $q$ || ' ' || (select coalesce(part_personnelle_raison, '-') from pieces where id = '{P3}')$q$,
        'OK', '1 -'),
      (15, '15. une pièce d''un autre dossier qui porte une part : la garde des citations refuse d''abord, sous ses mots (la garde du registre ne la lit ni ne la verrouille)',
        replace(pose_repas, '{PIECE}', '{P8}'), 'chef', replace(inscrire, '{PIECE}', '{P8}'),
        null, '23514', 'La pièce d''un bien est une pièce de son dossier.'),
      (16, '16. un compte sans droit sur le dossier est arrêté par la porte, avant toute garde (42501)',
        replace(pose_repas, '{PIECE}', '{P2}'), 'client', replace(inscrire, '{PIECE}', '{P2}'),
        null, '42501', 'new row violates row-level security policy for table "immobilisations"')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(replace(v_textes[i], '{DA}', da), '{DB}', db), '{CHEF}', chef),
                                 '{CLIENT}', client), '{CABINET}', cabinet::text);
          v_textes[i] := regexp_replace(regexp_replace(v_textes[i], '[{]P([0-9])[}]', pfx || '\1', 'g'), '[{]B([0-9])[}]', bfx || '\1', 'g');
        end loop;
        if v_textes[1] is not null then
          execute v_textes[1];
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui in ('chef', 'client', 'super') then
              execute 'set local role authenticated';
              -- `super` est le chef d'essai, qui est aussi le super-administrateur : aucune ligne d'une autre table n'est prise
              -- « la première ».
              perform set_config('request.jwt.claims', json_build_object('sub',
                case e.qui when 'client' then client else chef end, 'role', 'authenticated')::text, true);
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
        'ok', v_code = e.code and (case when e.code = 'OK' then v_msg = coalesce(v_textes[4], '') else v_msg like v_textes[4] end),
        'observe', v_code || ' ' || coalesce(v_msg, ''));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs pièces ou leurs biens, ni le rattachement du second compte',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, db::uuid))
      and not exists (select 1 from cabinet_admins where user_id = client::uuid)
      and not exists (select 1 from pieces where dossier_id in (da::uuid, db::uuid) or id::text like pfx || '%')
      and not exists (select 1 from immobilisations where dossier_id in (da::uuid, db::uuid) or id::text like bfx || '%'),
    'observe', 'relu');
  perform set_config('essai.registre_sans_part_personnelle', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.registre_sans_part_personnelle')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
