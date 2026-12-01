-- L'ABANDON D'UNE TRANSMISSION DONT L'ISSUE EST RESTÉE INCONNUE, ÉPROUVÉ EN BASE — à rejouer par `execute_sql` après
-- toute migration qui touche `abandonner_transmission`, `transmissions_factures` ou son déclencheur (ligne 28.5,
-- étape c, quatrième temps ; migration `abandon_d_une_transmission`).
--
-- Ce qui se prouve ici, et ne se relit pas :
--   - QUI PEUT ABANDONNER : un anonyme n'exécute pas la fonction ; un compte rattaché à rien et un client se font
--     refuser l'accès au dossier, nommément ; le chef du cabinet abandonne (le contrôle POSITIF), et la transmission
--     passe en échec avec son détail ;
--   - CE QUI NE S'ABANDONNE PAS : une transmission déposée, acceptée, rejetée ou déjà en échec ; un envoi de moins
--     d'un quart d'heure ; une transmission qui n'existe pas ;
--   - CE QUE L'ABANDON REND POSSIBLE : une nouvelle transmission de la même facture ;
--   - CE QUE LE CATALOGUE DIT : la fonction est `security definer` à `search_path` fixé, l'anonyme ne l'exécute pas,
--     le compte authentifié si ;
--   - et que RIEN ne reste en base après l'essai.
--
-- Chaque contrôle s'annule dans sa sous-transaction (`ANNULATION_ESSAI`, P0001), le verdict posé dans une VARIABLE
-- avant le `raise`, comme rls.sql et transmissionsFactures.sql. Un refus se juge à son code ET à son message. Les
-- transmissions d'essai s'insèrent sous le rôle des Edge Functions (`service_role`), seules à en écrire.
--
-- ÉPROUVÉ LE 08/10/2026 : 13 contrôles sur 13 en production, rien laissé en base.
-- 10/10/2026, SUR UNE RÉPLIQUE, PAS EN PRODUCTION (espace client, étape P2 : préparée, non appliquée). La migration
-- `ventes_du_client` fait accepter par la fonction le client qui porte le droit « Ventes » (`gere_les_ventes`), et son
-- détail dit désormais qui a abandonné — celui du cabinet, mot pour mot comme hier. Le client d'essai doit donc être
-- SANS ce droit : coché sur ce compte, l'essai se dit impossible plutôt que de virer au rouge à tort ; le client qui le
-- porte se joue dans `ventesClient.sql`. 13 sur 13 sur une réplique identique à la production (`signature.sql`), avant
-- comme après les deux migrations de l'étape.
--
-- 10/10/2026, EN PRODUCTION, après les deux migrations de l'étape P2 (116 migrations) : 13 sur 13. Le texte reçu est la
-- copie adaptée de la tête 0a711c7, ses lignes de commentaire retirées et une ligne qui rend le texte reçu ajoutée au
-- verdict (9 379 caractères, empreinte 4820f09c05968c14cbaf842e35ecd6ec) ; sur une réplique égale à la production, la
-- copie et ce fichier rendent les mêmes verdicts, à l'octet.
--
-- ADAPTÉ LE 01/12/2026 À ODA-Q1 (A) (migration `transmission_d_ailleurs_introuvable`, en production depuis le 01/12/2026, 277) : la
-- recherche de la transmission juge le droit, et une transmission d'un dossier que l'appelant ne gère pas se dit introuvable,
-- comme une transmission qui n'existe pas. Les contrôles 2 et 3 suivent la règle que la base porte, au marqueur `ODA-Q1` du
-- corps de la fonction : sans la migration, le refus d'accès (42501) ; avec elle, la réponse du contrôle 10 (P0002), mot
-- pour mot. 13 sur 13 dans les deux états, sur une copie de la réplique à 275 ; 13 sur 13 sur la réplique à 277 (2 et 3 :
-- « P0002 Transmission introuvable. »).
do $$
declare
  inconnu uuid := gen_random_uuid();
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  empreinte text := repeat('ab', 32);
  -- ODA-Q1 : la règle que la base porte (le marqueur du corps de la fonction).
  oda constant boolean := coalesce((select p.prosrc like '%ODA-Q1%' from pg_proc p
                                     where p.oid = to_regprocedure('public.abandonner_transmission(uuid)')), false);

  facture_v uuid; dossier_f uuid; ident uuid;
  accepte boolean; code_recu text; message_recu text; obs text; motif text; code_attendu text; etat_depart text;
  anciennete interval; transmissions_avant int;
  verdicts jsonb := '[]'::jsonb;
begin
  -- La facture d'essai et l'autre dossier se prennent dans les dossiers d'essai (`test` et ceux du client d'essai) :
  -- « la première facture validée de la base » serait une facture réelle dès qu'une précéderait les leurs, et l'essai y
  -- écrirait (audit du 29/10/2026).
  select f.id, f.dossier_id into facture_v, dossier_f from factures_emises f where f.statut = 'validee'
   and (f.dossier_id = '001c7ed7-c23b-4590-901e-693489f8af24' or f.dossier_id in (select m.dossier_id from memberships m where m.user_id = client)) order by f.id limit 1;
  if facture_v is null then
    raise exception 'ESSAI_IMPOSSIBLE : il faut une facture validée';
  end if;
  if exists (select 1 from transmissions_factures where facture_id = facture_v) then
    raise exception 'ESSAI_IMPOSSIBLE : la facture d''essai porte déjà une transmission';
  end if;
  -- Le client d'essai est SANS le droit « Ventes » (espace client, étape P2) : avec lui, il abandonne une transmission
  -- de son dossier, légitimement, et c'est `ventesClient.sql` qui le joue.
  if exists (select 1 from memberships m where m.user_id = client and m.droit_ventes) then
    raise exception 'ESSAI_IMPOSSIBLE : le client d''essai porte le droit « Ventes » sur un de ses dossiers (voir ventesClient.sql)';
  end if;
  select count(*) into transmissions_avant from transmissions_factures;

  -- ══ 1 à 3. L'anonyme n'exécute pas la fonction ; le compte rattaché à rien et le client n'atteignent pas le dossier ═
  -- Sous ODA-Q1, ils n'apprennent même pas que la transmission existe : la réponse d'une transmission inexistante (10).
  for obs, code_attendu, motif in
    select * from (values
      ('1. anonyme', '42501', 'permission denied for function abandonner_transmission'),
      ('2. rattaché à rien', case when oda then 'P0002' else '42501' end,
        case when oda then 'Transmission introuvable.' else 'Accès refusé à ce dossier.' end),
      ('3. client', case when oda then 'P0002' else '42501' end,
        case when oda then 'Transmission introuvable.' else 'Accès refusé à ce dossier.' end)
    ) t(o, c, m)
  loop
    accepte := false; code_recu := null; message_recu := null;
    begin
      set local role service_role;
      insert into transmissions_factures (dossier_id, facture_id, canal, hote, sha256, cree_le)
        values (dossier_f, facture_v, 'superpdp', 'api.superpdp.tech', empreinte, now() - interval '20 minutes')
        returning id into ident;
      if obs like '1.%' then
        set local role anon;
        perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
      else
        set local role authenticated;
        perform set_config('request.jwt.claims', json_build_object('sub',
          case when obs like '2.%' then inconnu else client end, 'role', 'authenticated')::text, true);
      end if;
      perform abandonner_transmission(ident);
      accepte := true;
      raise exception 'ANNULATION_ESSAI';
    exception when others then code_recu := sqlstate; message_recu := sqlerrm;
    end;
    reset role;
    verdicts := verdicts || jsonb_build_object('controle', obs || ' : n''abandonne pas',
      'observe', coalesce(code_recu, '?') || ' ' || coalesce(message_recu, ''),
      'ok', not accepte and code_recu = code_attendu and message_recu = motif);
  end loop;

  -- ══ 4. Le chef abandonne un envoi de plus d'un quart d'heure : il passe en échec, avec son détail ═══════════════
  accepte := false; code_recu := null; message_recu := null; obs := null;
  begin
    set local role service_role;
    insert into transmissions_factures (dossier_id, facture_id, canal, hote, sha256, cree_le)
      values (dossier_f, facture_v, 'superpdp', 'api.superpdp.tech', empreinte, now() - interval '20 minutes')
      returning id into ident;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    select a.etat || ' : ' || a.detail into obs from abandonner_transmission(ident) a;
    reset role;
    select obs || ' | relu : ' || t.etat into obs from transmissions_factures t where t.id = ident;
    accepte := true;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate; message_recu := sqlerrm;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '4. le chef abandonne un envoi de plus d''un quart d''heure',
    'observe', coalesce(obs, '?') || ' — ' || coalesce(code_recu, '?') || ' ' || coalesce(message_recu, ''),
    'ok', accepte and code_recu = 'P0001'
      and obs = 'echec : Abandonnée par le cabinet, qui a vérifié que la plateforme ne l''a pas reçue : la facture peut repartir. | relu : echec');

  -- ══ 5 à 9. Ce qui ne s'abandonne pas ═════════════════════════════════════════════════════════════════════════
  for obs, etat_depart, anciennete, code_attendu, motif in
    select * from (values
      ('5. un envoi de cinq minutes', 'envoi', interval '5 minutes', '22023', 'Une transmission ne s''abandonne qu''un quart d''heure après son départ%'),
      ('6. une transmission déposée', 'depose', interval '1 hour', '22023', 'Seule une transmission dont l''issue est inconnue s''abandonne (celle-ci est « depose »)%'),
      ('7. une transmission acceptée', 'accepte', interval '1 hour', '22023', 'Seule une transmission dont l''issue est inconnue s''abandonne (celle-ci est « accepte »)%'),
      ('8. une transmission rejetée', 'rejete', interval '1 hour', '22023', 'Seule une transmission dont l''issue est inconnue s''abandonne (celle-ci est « rejete »)%'),
      ('9. une transmission déjà en échec', 'echec', interval '1 hour', '22023', 'Seule une transmission dont l''issue est inconnue s''abandonne (celle-ci est « echec »)%')
    ) t(o, e, a, c, m)
  loop
    accepte := false; code_recu := null; message_recu := null;
    begin
      set local role service_role;
      insert into transmissions_factures (dossier_id, facture_id, canal, hote, sha256, etat, flux_id, cree_le)
        values (dossier_f, facture_v, 'plateforme', 'pa.exemple.fr', empreinte, etat_depart,
                case when etat_depart in ('depose', 'accepte', 'rejete') then 'flux-1' end, now() - anciennete)
        returning id into ident;
      set local role authenticated;
      perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
      perform abandonner_transmission(ident);
      accepte := true;
      raise exception 'ANNULATION_ESSAI';
    exception when others then code_recu := sqlstate; message_recu := sqlerrm;
    end;
    reset role;
    verdicts := verdicts || jsonb_build_object('controle', obs || ' : ne s''abandonne pas',
      'observe', coalesce(code_recu, '?') || ' ' || coalesce(message_recu, ''),
      'ok', not accepte and code_recu = code_attendu and message_recu like motif);
  end loop;

  -- ══ 10. Une transmission qui n'existe pas ══════════════════════════════════════════════════════════════════════
  accepte := false; code_recu := null; message_recu := null;
  begin
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    perform abandonner_transmission(gen_random_uuid());
    accepte := true;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate; message_recu := sqlerrm;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '10. une transmission qui n''existe pas',
    'observe', coalesce(code_recu, '?') || ' ' || coalesce(message_recu, ''),
    'ok', not accepte and code_recu = 'P0002' and message_recu = 'Transmission introuvable.');

  -- ══ 11. Abandonnée, la facture peut repartir ═══════════════════════════════════════════════════════════════════
  accepte := false; code_recu := null; message_recu := null;
  begin
    set local role service_role;
    insert into transmissions_factures (dossier_id, facture_id, canal, hote, sha256, cree_le)
      values (dossier_f, facture_v, 'superpdp', 'api.superpdp.tech', empreinte, now() - interval '20 minutes')
      returning id into ident;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    perform abandonner_transmission(ident);
    set local role service_role;
    insert into transmissions_factures (dossier_id, facture_id, canal, hote, sha256)
      values (dossier_f, facture_v, 'plateforme', 'pa.exemple.fr', empreinte);
    accepte := true;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate; message_recu := sqlerrm;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '11. abandonnée, la facture peut repartir',
    'observe', coalesce(code_recu, '?') || ' ' || coalesce(message_recu, ''),
    'ok', accepte and code_recu = 'P0001');

  -- ══ 12. Ce que le catalogue dit ════════════════════════════════════════════════════════════════════════════════
  select p.prosecdef::text || ' ' || coalesce(array_to_string(p.proconfig, ','), '-') || ' '
      || has_function_privilege('anon', p.oid, 'execute')::text || ' '
      || has_function_privilege('authenticated', p.oid, 'execute')::text into obs
    from pg_proc p where p.oid = 'public.abandonner_transmission(uuid)'::regprocedure;
  verdicts := verdicts || jsonb_build_object('controle', '12. catalogue : security definer, search_path fixé, anonyme exclu',
    'observe', obs, 'ok', obs = 'true search_path=public false true');

  -- ══ 13. Rien n'est resté ══════════════════════════════════════════════════════════════════════════════════════
  -- L'écart seul, non plus les comptes de toute la base, qui diraient le volume d'un dossier réel (audit du 29/10/2026).
  verdicts := verdicts || jsonb_build_object('controle', '13. rien n''est resté en base',
    'observe', 'transmissions ' || to_char((select count(*) from transmissions_factures) - transmissions_avant, 'FMSG9999999990'),
    'ok', transmissions_avant = (select count(*) from transmissions_factures));

  perform set_config('essai.abandon', verdicts::text, true);
end $$;

select v.controle, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.abandon')::jsonb) as v(controle text, ok boolean, observe text)
order by (regexp_match(v.controle, '^(\d+)'))[1]::int, v.controle;
