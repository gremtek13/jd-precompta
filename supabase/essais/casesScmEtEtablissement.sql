-- QUATRE CASES DE LA 2035-B OUVERTES À LA SAISIE DU CABINET (conception 66 ; la migration préparée `cases_scm_et_etablissement`,
-- supabase/preparees/20261204235500_cases_scm_et_etablissement.sql). À rejouer sur une réplique, dans une transaction, après
-- elle, puis après toute migration qui touche `saisies_2035`, ses contraintes, `garder_saisie_2035_validee` ou
-- `enregistrer_saisies_2035`. Ce qui se prouve ici, et ne se relit pas :
--   - le catalogue : la liste fermée des codes au texte près (CD, CG, BE et CM dans l'ordre du formulaire), les deux autres
--     contraintes qui nomment des codes inchangées (la note annexe à CC et CL, DE et DB depuis 2025), le commentaire ;
--   - l'écriture : les quatre cases d'un coup par `enregistrer_saisies_2035`, relues ; une note annexe sur CD se refuse ; CB et
--     CK, que la sortie d'une immobilisation calcule, restent refusées ;
--   - les droits : le client d'essai, qui n'a pas ce dossier, n'écrit pas CD ;
--   - le gel : 2025 validé, CD ne change plus ; 2026 s'écrit encore.
-- Tout se joue dans un dossier jetable, et tout s'annule à la fin. Sans la migration, une ligne le dit, et rien ne s'écrit.

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  verdicts jsonb := '[]'::jsonb;
  e record;
  v_obs text;
  v_code text;
  v_msg text;
begin
  if not exists (select 1 from pg_constraint c where c.conrelid = 'public.saisies_2035'::regclass
                   and c.conname = 'saisies_2035_code' and pg_get_constraintdef(c.oid) like '%''CD''::text%') then
    perform set_config('essai.casesScmEtEtablissement', jsonb_build_array(jsonb_build_object('rang', 1,
      'etape', '0. EN ATTENTE de la migration cases_scm_et_etablissement', 'ok', true,
      'observe', 'CD hors de la liste des codes : rien ne s''écrit'))::text, true);
    return;
  end if;

  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      ('5e203566-0000-4000-8126-000000000001', 'ESSAI CASES SCM', cabinet, 'tresorerie', '455000');

    for e in select * from (values
      (1, 'proprietaire', '1. la liste fermée des codes, au texte près, dans l''ordre du formulaire', $q$select pg_get_constraintdef(c.oid) = 'CHECK ((code = ANY (ARRAY[''CC''::text, ''CD''::text, ''CG''::text, ''BE''::text, ''CL''::text, ''CS''::text, ''CT''::text, ''AW''::text, ''CO''::text, ''CU''::text, ''CQ''::text, ''DF''::text, ''DG''::text, ''CI''::text, ''CJ''::text, ''AX''::text, ''DH''::text, ''CM''::text, ''DE''::text, ''DB''::text])))'
  from pg_constraint c where c.conrelid = 'public.saisies_2035'::regclass and c.conname = 'saisies_2035_code'$q$, 'OK', 'true'),
      (2, 'proprietaire', '1b. … la note annexe reste à CC et CL, DE et DB depuis 2025 : les deux contraintes d''hier, intactes', $q$select string_agg(c.conname || '=' || md5(pg_get_constraintdef(c.oid)), ',' order by c.conname collate "C")
  from pg_constraint c where c.conrelid = 'public.saisies_2035'::regclass and c.conname in ('saisies_2035_note_annexe', 'saisies_2035_cadre_8_depuis_2025')$q$,
        'OK', 'saisies_2035_cadre_8_depuis_2025=' || md5('CHECK (((code <> ALL (ARRAY[''DE''::text, ''DB''::text])) OR (annee >= 2025)))')
          || ',saisies_2035_note_annexe=' || md5('CHECK (((note_annexe IS NULL) OR ((code = ANY (ARRAY[''CC''::text, ''CL''::text])) AND (centimes > 0) AND ((char_length(note_annexe) >= 1) AND (char_length(note_annexe) <= 2000)) AND (note_annexe = btrim(note_annexe)))))')),
      (3, 'proprietaire', '1c. … et le commentaire de la table les nomme', $q$select obj_description('public.saisies_2035'::regclass, 'pg_class') like '%CD et CM (la quote-part de la société civile de moyens%'$q$, 'OK', 'true'),
      (4, 'chef', '2. les quatre cases de 2025 d''un coup : CD, CG, BE, CM', $q$select enregistrer_saisies_2035('5e203566-0000-4000-8126-000000000001', 2025,
  '{"CD": {"centimes": 0, "note_annexe": null}, "CG": {"centimes": 0, "note_annexe": null}, "BE": {"centimes": 0, "note_annexe": null}, "CM": {"centimes": 0, "note_annexe": null}}',
  '{"CD": {"centimes": 30000, "note_annexe": null}, "CG": {"centimes": 100000, "note_annexe": null}, "BE": {"centimes": 50000, "note_annexe": null}, "CM": {"centimes": 20000, "note_annexe": null}}')$q$,
        'OK', '4'),
      (5, 'chef', '2b. … relues', $q$select string_agg(code || ':' || centimes || ':' || coalesce(note_annexe, '-'), ',' order by code collate "C")
  from saisies_2035 where dossier_id = '5e203566-0000-4000-8126-000000000001'$q$, 'OK', 'BE:50000:-,CD:30000:-,CG:100000:-,CM:20000:-'),
      (6, 'chef', '3. une note annexe sur CD se refuse : la notice n''en demande pas', $q$select enregistrer_saisies_2035('5e203566-0000-4000-8126-000000000001', 2026,
  '{"CD": {"centimes": 0, "note_annexe": null}}', '{"CD": {"centimes": 100, "note_annexe": "SCM du cabinet de groupe"}}')$q$, '23514', '%saisies_2035_note_annexe%'),
      (7, 'chef', '4. CB reste hors de la liste : la sortie d''une immobilisation la calcule', $q$select enregistrer_saisies_2035('5e203566-0000-4000-8126-000000000001', 2026,
  '{"CB": {"centimes": 0, "note_annexe": null}}', '{"CB": {"centimes": 100, "note_annexe": null}}')$q$, '23514', '%saisies_2035_code%'),
      (8, 'chef', '4b. … CK aussi', $q$select enregistrer_saisies_2035('5e203566-0000-4000-8126-000000000001', 2026,
  '{"CK": {"centimes": 0, "note_annexe": null}}', '{"CK": {"centimes": 100, "note_annexe": null}}')$q$, '23514', '%saisies_2035_code%'),
      (9, 'client', '5. le client d''essai, qui n''a pas ce dossier, n''écrit pas CD', $q$select enregistrer_saisies_2035('5e203566-0000-4000-8126-000000000001', 2026,
  '{"CD": {"centimes": 0, "note_annexe": null}}', '{"CD": {"centimes": 100, "note_annexe": null}}')$q$,
        '42501', 'Les saisies de la 2035 ne s''écrivent que par le cabinet du dossier.'),
      (10, 'chef', '6. l''exercice 2025 se valide', $q$select valider_exercice('5e203566-0000-4000-8126-000000000001', 2025, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb) is not null$q$, 'OK', ''),
      (11, 'chef', '6b. CD de 2025 ne change plus', $q$select enregistrer_saisies_2035('5e203566-0000-4000-8126-000000000001', 2025,
  '{"CD": {"centimes": 30000, "note_annexe": null}}', '{"CD": {"centimes": 31000, "note_annexe": null}}')$q$,
        '23514', 'L''exercice 2025 est validé : ses saisies de la 2035 ne changent plus.'),
      (12, 'chef', '6c. 2026 s''écrit encore : CM, puis CD vidée à zéro sans être retirée', $q$select enregistrer_saisies_2035('5e203566-0000-4000-8126-000000000001', 2026,
  '{"CM": {"centimes": 0, "note_annexe": null}, "CD": {"centimes": 0, "note_annexe": null}}', '{"CM": {"centimes": 1170000, "note_annexe": null}, "CD": {"centimes": 0, "note_annexe": null}}')$q$, 'OK', '2'),
      (13, 'chef', '6d. … et 2025 est restée telle qu''elle a été validée', $q$select string_agg(annee || code || ':' || centimes, ',' order by annee, code collate "C")
  from saisies_2035 where dossier_id = '5e203566-0000-4000-8126-000000000001'$q$, 'OK', '2025BE:50000,2025CD:30000,2025CG:100000,2025CM:20000,2026CD:0,2026CM:1170000')
    ) as t(rang, profil, etape, requete, code, attendu) order by rang loop
      v_obs := null;
      v_code := 'OK';
      v_msg := '';
      begin
        if e.profil <> 'proprietaire' then
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims',
            json_build_object('sub', case e.profil when 'chef' then chef else client end, 'role', 'authenticated')::text, true);
        end if;
        execute e.requete into v_obs;
        set constraints all immediate;
        set constraints all deferred;
        reset role;
        v_msg := coalesce(v_obs, '');
      exception when others then
        reset role;
        v_code := sqlstate;
        v_msg := sqlerrm;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape,
        'ok', v_code = e.code and (e.attendu = '' or v_msg like e.attendu), 'observe', v_code || ' ' || v_msg);
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;
  perform set_config('essai.casesScmEtEtablissement', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.casesScmEtEtablissement')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
