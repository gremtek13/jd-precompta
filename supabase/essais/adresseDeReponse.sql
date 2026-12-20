-- L'ADRESSE DE RÉPONSE DES E-MAILS D'UN DOSSIER, ÉPROUVÉE EN BASE (MAIL-REPONSE-Q1 (A) ; la préparée 52, `adresse_de_reponse`,
-- appliquée par l'outil le 14/12/2026, en production depuis, 323 : supabase/schema/20261214173518_adresse_de_reponse.sql) — à
-- rejouer par `execute_sql` après toute migration qui touche `enregistrer_parametres_facturation`, `adresse_de_reponse_du_dossier`
-- ou la table des paramètres. Sans la migration (son retour joué), une ligne « EN ATTENTE ».
--
-- Ce qui se prouve ici, par impersonation — le client de l'essai avec « Ventes » ; le chef du cabinet, super-administrateur
-- de la base d'essai ; le rôle du service ; le propriétaire de la base :
--   - LE CATALOGUE : la colonne et sa contrainte ; la saisie toujours aux droits du propriétaire, aux connectés, pas à
--     l'anonyme ; la lecture de send-email aux droits de l'appelant, au rôle du service seul ;
--   - LA SAISIE : le cabinet pose une adresse ; une saisie qui ne la nomme pas la garde (une version d'un écran d'avant) ; une
--     nulle la retire ; le client « Ventes » la saisit aussi ;
--   - LE DIXIÈME RANG : deux adresses, une espace, un chevron, un nombre, plus de 254 caractères se refusent, pour le cabinet comme
--     pour le client ; les refus d'hier passent d'abord (un texte trop long, un IBAN dans un texte libre) ;
--   - LA LECTURE : l'adresse de la version COURANTE, ou nulle ; refusée à un connecté (42501) ;
--   - LA RESTAURATION, seule autre porte : la contrainte de la table refuse une adresse mal formée (23514) ;
--   - et que RIEN ne reste en base.
--
-- Tout se joue dans des dossiers JETABLES du cabinet du chef, au sein d'un bloc qui s'annule entièrement à la fin
-- (`ANNULATION_ESSAI_GLOBALE`), comme l'essai de l'IBAN hors des paramètres (ibanHorsDesParametres.sql), dont la mécanique est
-- reprise à la lettre ; les étapes « fait » sont gardées jusqu'à l'annulation finale. Un refus se juge à son code ET à son
-- message. Les adresses d'essai sont du domaine réservé `example.test` ; aucune valeur d'une ligne de la base n'est rendue,
-- hors de celles que l'essai écrit.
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
  -- La migration d'abord : sa colonne. Sans elle, une ligne EN ATTENTE, et rien ne se joue.
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.parametres_facturation'::regclass
                  and a.attname = 'adresse_de_reponse' and not a.attisdropped) then
    perform set_config('essai.adresse_de_reponse', jsonb_build_array(jsonb_build_object('controle',
      'AR. EN ATTENTE de la migration adresse_de_reponse', 'genre', 'controle', 'observe', 'colonne absente', 'ok', true))::text, true);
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
    'DP', 'a8a00000-0000-4000-8000-0000000048a1', 'DR', 'a8a00000-0000-4000-8000-0000000048b1',
    'ACCES', 'a8a00000-0000-4000-8000-0000000048f1');

  select string_agg(n::text, '/') into avant from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from parametres_facturation)),
    ((select count(*) from cabinets))
  ) as t(n);

  begin
    for s in select * from (values
      -- (numéro, genre, contrôle, qui, ordre(s), code attendu ou OK, message ou valeur attendus, clé) ; plusieurs ordres
      -- se séparent par « §§ », {RENDU} y vaut ce que le précédent a rendu.

      -- ══ Le jeu ══════════
      ('j1', 'jeu', 'deux dossiers jetables : P, basculé, et R, vide, pour la restauration', 'proprietaire',
        $q$insert into dossiers (id, nom, cabinet_id, ventes_par_les_factures) values
          ('{DP}', 'ESSAI ADRESSE P', '{CAB}', true), ('{DR}', 'ESSAI ADRESSE R', '{CAB}', false)$q$, 'OK', null, null),
      ('j2', 'jeu', 'l''accès « Ventes » du client au dossier P', 'proprietaire',
        $q$insert into memberships (id, user_id, dossier_id, role, email, droit_ventes) values ('{ACCES}', '{CLIENT}', '{DP}', 'client', 'essai-adresse@example.test', true)$q$,
        'OK', null, null),

      -- ══ 0. Le catalogue ══════════
      ('0a', 'valeur', 'la colonne, texte, nulle permise, sous sa contrainte de forme', 'proprietaire',
        $q$select format_type(a.atttypid, a.atttypmod) || ' ' || (not a.attnotnull) || ' '
               || exists (select 1 from pg_constraint c where c.conrelid = a.attrelid and c.conname = 'parametres_facturation_adresse_de_reponse_forme')
             from pg_attribute a where a.attrelid = 'public.parametres_facturation'::regclass and a.attname = 'adresse_de_reponse'$q$,
        'OK', 'text true true', null),
      ('0b', 'valeur', 'la saisie : security definer, son chemin fixé, aux connectés, pas à l''anonyme ; elle admet la clé', 'proprietaire',
        $q$select p.prosecdef || ' ' || array_to_string(p.proconfig, ',') || ' anon ' || has_function_privilege('anon', p.oid, 'execute')
               || ' authenticated ' || has_function_privilege('authenticated', p.oid, 'execute') || ' ' || (strpos(p.prosrc, '''logo_sha256'', ''adresse_de_reponse'')') > 0)
             from pg_proc p where p.oid = 'public.enregistrer_parametres_facturation(uuid,uuid,jsonb)'::regprocedure$q$,
        'OK', 'true search_path=public anon false authenticated true true', null),
      ('0c', 'valeur', 'la lecture de send-email : aux droits de l''appelant, son chemin fixé, au rôle du service seul', 'proprietaire',
        $q$select p.prosecdef || ' ' || array_to_string(p.proconfig, ',') || ' anon ' || has_function_privilege('anon', p.oid, 'execute')
               || ' authenticated ' || has_function_privilege('authenticated', p.oid, 'execute')
               || ' service ' || has_function_privilege('service_role', p.oid, 'execute')
             from pg_proc p where p.oid = 'public.adresse_de_reponse_du_dossier(uuid)'::regprocedure$q$,
        'OK', 'false search_path=public anon false authenticated false service true', null),

      -- ══ 1. La saisie, la version courante et la lecture ══════════
      ('10', 'controle', 'sans version, la lecture rend nul', 'service',
        $q$select coalesce(public.adresse_de_reponse_du_dossier('{DP}'), 'nulle')$q$, 'OK', 'nulle', null),
      ('11', 'fait', 'le cabinet pose une première version, avec une adresse de réponse', 'chef',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', null, '{"pied_de_page":"ESSAI ADRESSE P","adresse_de_reponse":"Cabinet.Essai+factures@example.test"}'::jsonb) p$q$,
        'OK', null, 'V1'),
      ('12', 'controle', 'la version porte l''adresse saisie, telle quelle', 'proprietaire',
        $q$select p.adresse_de_reponse from parametres_facturation p where p.id = '{V1}'$q$, 'OK', 'Cabinet.Essai+factures@example.test', null),
      ('13', 'fait', 'le client « Ventes » la remplace sans nommer l''adresse : elle passe à la nouvelle version', 'client',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V1}', '{"pied_de_page":"ESSAI ADRESSE P2"}'::jsonb) p$q$,
        'OK', null, 'V2'),
      ('14', 'controle', 'la version du client garde l''adresse de la version remplacée', 'proprietaire',
        $q$select p.adresse_de_reponse from parametres_facturation p where p.id = '{V2}'$q$, 'OK', 'Cabinet.Essai+factures@example.test', null),
      ('15', 'controle', 'la lecture de send-email rend l''adresse de la version courante', 'service',
        $q$select public.adresse_de_reponse_du_dossier('{DP}')$q$, 'OK', 'Cabinet.Essai+factures@example.test', null),
      ('16', 'controle', 'un connecté ne lit pas l''adresse par la fonction (42501)', 'chef',
        $q$select public.adresse_de_reponse_du_dossier('{DP}')$q$, '42501', 'permission denied for function adresse_de_reponse_du_dossier', null),
      ('17', 'fait', 'le client la change pour la sienne', 'client',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V2}', '{"pied_de_page":"ESSAI ADRESSE P3","adresse_de_reponse":"praticien.essai@example.test"}'::jsonb) p$q$,
        'OK', null, 'V3'),
      -- La préparée 66 (`adresse_de_reponse_confirmee`, MAIL-REPONSE-Q2 (C)) en base, l'adresse que le client vient de poser n'est
      -- que proposée : la lecture rend celle qui reste en vigueur, la dernière que le cabinet a posée (son essai :
      -- adresseDeReponseConfirmee.sql). Sans elle, celle de la version courante, comme 323 l'a posée.
      ('18', 'controle', 'la lecture suit la version courante (la préparée 66 en base : l''adresse en vigueur, que le cabinet a posée)', 'service',
        $q$select public.adresse_de_reponse_du_dossier('{DP}')$q$, 'OK',
        (select case when exists (select 1 from pg_attribute a where a.attrelid = 'public.parametres_facturation'::regclass
                                   and a.attname = 'adresse_de_reponse_etat' and not a.attisdropped)
                     then 'Cabinet.Essai+factures@example.test' else 'praticien.essai@example.test' end), null),
      ('19', 'fait', 'le cabinet la retire par une adresse nulle', 'chef',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V3}', '{"pied_de_page":"ESSAI ADRESSE P4","adresse_de_reponse":null}'::jsonb) p$q$,
        'OK', null, 'V4'),
      ('20', 'controle', 'retirée, la lecture rend nul : send-email répond comme hier', 'service',
        $q$select coalesce(public.adresse_de_reponse_du_dossier('{DP}'), 'nulle')$q$, 'OK', 'nulle', null),

      -- ══ 2. Le dixième rang ══════════
      ('30', 'controle', 'deux adresses séparées d''une virgule : refusé au cabinet', 'chef',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V4}', '{"adresse_de_reponse":"a@example.test, b@example.test"}'::jsonb) p$q$,
        '22023', 'L''adresse de réponse des e-mails est une seule adresse électronique, sans espace, de deux cent cinquante-quatre caractères au plus : « nom@domaine.fr ».', null),
      ('31', 'controle', 'une adresse entre chevrons, sous un nom : refusé au client', 'client',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V4}', '{"adresse_de_reponse":"Nom <a@example.test>"}'::jsonb) p$q$,
        '22023', 'L''adresse de réponse des e-mails est une seule adresse électronique%', null),
      ('32', 'controle', 'une espace : refusé', 'client',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V4}', '{"adresse_de_reponse":"a @example.test"}'::jsonb) p$q$,
        '22023', 'L''adresse de réponse des e-mails est une seule adresse électronique%', null),
      ('33', 'controle', 'un nombre au lieu d''un texte : refusé', 'chef',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V4}', '{"adresse_de_reponse":42}'::jsonb) p$q$,
        '22023', 'L''adresse de réponse des e-mails est une seule adresse électronique%', null),
      ('34', 'controle', 'deux cent cinquante-cinq caractères : refusé', 'chef',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V4}', jsonb_build_object('adresse_de_reponse', repeat('a', 242) || '@example.test')) p$q$,
        '22023', 'L''adresse de réponse des e-mails est une seule adresse électronique%', null),
      ('35', 'controle', 'deux cent cinquante-quatre caractères : admis', 'chef',
        $q$select char_length(p.adresse_de_reponse)::text from public.enregistrer_parametres_facturation('{DP}', '{V4}', jsonb_build_object('adresse_de_reponse', repeat('a', 241) || '@example.test')) p$q$,
        'OK', '254', null),
      ('36', 'controle', 'l''ordre : un texte trop long passe d''abord (quatrième rang)', 'chef',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V4}', jsonb_build_object('escompte', repeat('é', 301), 'adresse_de_reponse', 'a, b')) p$q$,
        '22023', 'Les conditions d''escompte sont un texte de trois cents caractères au plus, qui ne soit pas vide.', null),
      ('37', 'controle', 'l''ordre : un IBAN dans un texte libre passe d''abord (neuvième rang)', 'client',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V4}', '{"pied_de_page":"FR1399999000020000000001234","adresse_de_reponse":"a, b"}'::jsonb) p$q$,
        '22023', 'Un IBAN figure dans le pied de page : %', null),
      ('M1', 'mutation', 'le contrôle 30 rejoué avec une seule adresse : la version s''enregistre', 'chef',
        $q$select p.id::text from public.enregistrer_parametres_facturation('{DP}', '{V4}', '{"adresse_de_reponse":"a@example.test"}'::jsonb) p$q$,
        'OK', null, null),
      ('M2', 'mutation', 'le contrôle 14 rejoué, la remplaçante nommant l''adresse nulle : elle ne passe plus', 'client',
        $q$select coalesce(p.adresse_de_reponse, 'nulle') from public.enregistrer_parametres_facturation('{DP}', '{V4}', '{"pied_de_page":"ESSAI ADRESSE P5","adresse_de_reponse":null}'::jsonb) p$q$,
        'OK', 'nulle', null),
      ('M3', 'mutation', 'le contrôle 16 rejoué sous le rôle du service : la lecture répond', 'service',
        $q$select coalesce(public.adresse_de_reponse_du_dossier('{DP}'), 'nulle')$q$, 'OK', 'nulle', null),

      -- ══ 3. La restauration : la contrainte de la table ══════════
      ('40', 'controle', 'le super-administrateur réinsère une version dont l''adresse porte deux adresses : la contrainte refuse', 'chef',
        $q$insert into parametres_facturation (dossier_id, delai_paiement_jours, auteur, adresse_de_reponse) values ('{DR}', 30, '{CHEF}', 'a@example.test,b@example.test')$q$,
        '23514', '%parametres_facturation_adresse_de_reponse_forme%', null),
      ('M4', 'mutation', 'le contrôle 40 rejoué avec une seule adresse : la version se réinsère', 'chef',
        $q$insert into parametres_facturation (dossier_id, delai_paiement_jours, auteur, adresse_de_reponse) values ('{DR}', 30, '{CHEF}', 'a@example.test')$q$,
        'OK', null, null)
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
  perform set_config('essai.adresse_de_reponse', verdicts::text, true);
end
$essai$;

select v.genre, v.controle, case when v.genre = 'mutation' then case when v.ok then 'mord' else '*** NE MORD PAS ***' end
                                 else case when v.ok then 'ok' else '*** EN FAUTE ***' end end as verdict, v.observe
from jsonb_to_recordset(current_setting('essai.adresse_de_reponse')::jsonb) as v(controle text, genre text, ok boolean, observe text)
order by v.genre desc, coalesce((regexp_match(v.controle, '^M?(\d+)'))[1]::int, 0), v.controle;
