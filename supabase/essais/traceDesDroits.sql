-- LA TRACE DES DROITS D'UN ACCÈS CLIENT (espace client, étape P1-trace ; la migration `trace_des_droits`, en production
-- depuis le 07/11/2026, supabase/schema/20261107163158_trace_des_droits.sql). Le récit : HISTORIQUE.md, « 05/11/2026 — LA TRACE DES DROITS D'UN ACCÈS, EN BASE
-- (P1-TRACE) (PRÉPARÉE, PAS APPLIQUÉE) ». À rejouer par `execute_sql` après toute migration qui touche `memberships`, ses
-- gardes, `changer_droits_acces`, `trace_des_droits` ou ses fonctions. Le retrait d'un accès et la suppression d'un dossier
-- se jouent à part, sur une réplique : `traceDesDroitsSuppression.sql`.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   - chaque case qui CHANGE écrit une ligne — par `changer_droits_acces` (le chef super-administrateur, un chef qui ne
--     l'est pas, le membre affecté), par le propriétaire sans session et par le rôle des Edge Functions (l'auteur nul) — ;
--     une case qui ne change pas, une autre colonne de l'accès, un refus (un membre d'ailleurs, le client lui-même, la garde
--     de la case « Caisse ») n'écrivent rien ; un accès qui arrive en portant des cases les écrit en « creation », un accès
--     emporté vers un autre dossier part de l'un en « retrait » et arrive dans l'autre en « creation » ;
--   - la restauration ne fabrique rien : l'accès réinséré par le super-administrateur n'écrit aucune ligne, et la trace
--     qu'il réinsère se relit à son instant ;
--   - personne n'écrit la trace en direct — ni le client, ni le membre, ni un chef qui n'est pas super-administrateur, ni
--     le rôle des Edge Functions, ni le propriétaire, ni l'anonyme : la garde, AVANT la RLS (qui ne juge la ligne qu'après
--     les déclencheurs d'avant), refuse sous ses mots — ; personne ne la réécrit (aucune policy ; la garde) ; le cabinet du dossier la lit, ni un membre d'ailleurs, ni le client, ni l'anonyme ;
--   - la migration `arrivee_et_depart_des_acces` (P1T-Q2, préparée) en base, l'arrivée et le départ de l'accès lui-même
--     (« acces ») s'écrivent, qu'il porte ou non des cases, à leur auteur — l'insertion d'un chef, du rôle des Edge Functions,
--     un accès emporté vers un autre dossier ou un autre compte —, jamais par la restauration, une case qui change, une autre
--     colonne ou un dossier réécrit à l'identique ; personne n'écrit le mot en direct ; le catalogue de sa fonction et de son
--     déclencheur (étapes 41 à 52 ; sans elle, une ligne dit qu'elles attendent, et les étapes 1 à 40 ne lisent que les cases) ;
--   - le catalogue : la table, ses contraintes, ses deux policies, ses deux fonctions et leurs déclencheurs, la trace
--     après les deux gardes de `memberships` ; toute case `droit_…` de `memberships` tracée — nommée par le déclencheur,
--     admise par la contrainte, lue par la fonction : une case de plus (la case « Comptes » de C4a), appliquée avant ou
--     après cette migration, y paraît en faute (la relecture de sécurité du 06/11/2026 ; la garde de tête refuse l'une, la
--     garde de C4a l'autre, ce contrôle voit l'état qu'elles protègent).
--
-- Quatre dossiers jetables du cabinet du dossier `test` (préfixe `b1d70000-0000-4000-8024`), exonérés et basculés : DT et
-- DU, chacun avec un accès sans droit du client d'essai (inséré comme `create-client-access` l'insère) ; DV et DW, où un
-- accès d'essai N arrive, part ou change de compte le temps d'une étape. Depuis la préparée 46 (ACCEQ,
-- `acces_client_hors_de_l_equipe`), le compte d'une équipe ne reçoit plus d'accès client — ni inséré, ni emporté vers un
-- autre dossier, ni passé à lui —, sauf par la restauration : N est l'accès du compte client d'essai à DV quand il arrive
-- par un auteur ou s'emporte vers DW (17, 18, 19, 44, 45), et celui du compte du chef quand le super-administrateur le
-- réinsère (14, 43) ou quand il passe au compte client (46). LE CHEF QUI N'EST PAS SUPER-ADMINISTRATEUR ET LES MEMBRES sont le
-- membre d'équipe d'essai (ESSAIS-Q1, `outils/membre-d-essai/` : comptable du cabinet de `test`, sans accès client), promu
-- chef par son seul rôle, ou affecté à DT (le membre) ou à DU seul (le membre d'ailleurs), le temps d'une étape ; la trace le
-- nomme « le membre d'essai ». Le compte client d'essai, qui porte les accès du jeu, n'entre jamais dans une équipe : la
-- préparée 48 (`acces_client_retires_a_l_entree_dans_l_equipe`, ACCEQ-Q1) lui retirerait ses accès à l'entrée, et l'essai
-- vaut avant comme après elle (un changement de rôle seul ne la déclenche pas). Chaque étape se joue dans sa
-- sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) : le verdict voyage dans des variables, l'état relu par le
-- propriétaire avant l'annulation ; le jeu lui-même s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est
-- resté » le relit. Les verdicts voyagent dans un réglage LOCAL à la transaction (`essai.trace_des_droits`), que la requête
-- finale lit : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune instruction de
-- suppression, et ne rend rien qui dépende d'une ligne hors de ses dossiers. Hors de l'outil d'exécution, il se joue en UNE
-- transaction (`psql -1`). Sans la migration, une ligne dit qu'il attend (EN ATTENTE) et rien ne s'écrit.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  dt constant text := 'b1d70000-0000-4000-8024-0000000000d1';
  du constant text := 'b1d70000-0000-4000-8024-0000000000d2';
  dv constant text := 'b1d70000-0000-4000-8024-0000000000d3';
  dw constant text := 'b1d70000-0000-4000-8024-0000000000d4';
  acces_a constant text := 'b1d70000-0000-4000-8024-0000000000a1';
  acces_b constant text := 'b1d70000-0000-4000-8024-0000000000b1';
  acces_n constant text := 'b1d70000-0000-4000-8024-0000000000c1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  verdicts jsonb := '[]'::jsonb;
  e record;
  v_obs text;
  v_code text;
  v_msg text;
  v_apres text;
  v_req text;
  -- Ce que la trace des quatre dossiers dit, relu par le propriétaire : le dossier, l'accès (« (chef) » quand c'est celui
  -- du compte du chef), le droit, la case, le geste, l'auteur, et le jour quand ce n'est pas l'instant de l'étape.
  resume constant text := $r$select coalesce(string_agg(
      case t.dossier_id::text when '{DT}' then 'DT' when '{DU}' then 'DU' when '{DV}' then 'DV' when '{DW}' then 'DW' else '?' end
      || ' ' || case t.acces_id::text when '{A}' then 'A' when '{B}' then 'B' when '{N}' then 'N' else '?' end
      || case t.client_id::text when '{CLIENT}' then '' when '{CHEF}' then '(chef)' else '(?)' end
      || ' ' || t.droit || ' ' || case when t.coche then 'cochée' else 'décochée' end || ' ' || t.geste || ' par '
      || case when t.auteur_id is null then 'sans session' when t.auteur_id::text = '{CHEF}' then 'le chef'
              when t.auteur_id::text = '{CLIENT}' then 'le compte d''essai'
              when t.auteur_id::text = '{MEMBRE}' then 'le membre d''essai' else 'un autre' end
      || case when t.fait_le = now() then '' else ' le ' || to_char(t.fait_le at time zone 'UTC', 'YYYY-MM-DD') end,
      ', ' order by t.dossier_id, t.acces_id, t.droit, t.geste, t.coche desc), 'rien')
    from trace_des_droits t where t.dossier_id in ('{DT}', '{DU}', '{DV}', '{DW}') and t.droit <> 'acces'
      and not (t.droit = 'dossier' and t.geste = 'creation' and t.acces_id in ('{A}', '{B}'))$r$;
  -- La même, des seules lignes de l'accès lui-même (« acces », P1T-Q2) : l'ordre ajoute le compte, deux créations d'un même
  -- accès (un accès emporté vers un autre compte) pouvant tomber au même instant.
  resume_acces constant text := $r$select coalesce(string_agg(
      case t.dossier_id::text when '{DT}' then 'DT' when '{DU}' then 'DU' when '{DV}' then 'DV' when '{DW}' then 'DW' else '?' end
      || ' ' || case t.acces_id::text when '{A}' then 'A' when '{B}' then 'B' when '{N}' then 'N' else '?' end
      || case t.client_id::text when '{CLIENT}' then '' when '{CHEF}' then '(chef)' else '(?)' end
      || ' ' || t.droit || ' ' || case when t.coche then 'cochée' else 'décochée' end || ' ' || t.geste || ' par '
      || case when t.auteur_id is null then 'sans session' when t.auteur_id::text = '{CHEF}' then 'le chef'
              when t.auteur_id::text = '{CLIENT}' then 'le compte d''essai'
              when t.auteur_id::text = '{MEMBRE}' then 'le membre d''essai' else 'un autre' end
      || case when t.fait_le = now() then '' else ' le ' || to_char(t.fait_le at time zone 'UTC', 'YYYY-MM-DD') end,
      ', ' order by t.dossier_id, t.acces_id, t.geste, t.client_id), 'rien')
    from trace_des_droits t where t.dossier_id in ('{DT}', '{DU}', '{DV}', '{DW}') and t.droit = 'acces'$r$;
  -- Ce que les deux accès du jeu laissent, la migration `arrivee_et_depart_des_acces` (P1T-Q2) en base.
  jeu_acces constant text := 'DT A acces cochée creation par sans session, DU B acces cochée creation par sans session';
  -- La migration de l'accès dans la trace (P1T-Q2, préparée) : ses étapes 41 à 52, EN ATTENTE sans elle.
  acces_en_base constant boolean := to_regprocedure('public.tracer_les_acces()') is not null;
  -- La migration `acces_ouverts_par_la_fonction_seule` (en production depuis le 04/12/2026, 293) : l'insertion directe d'un
  -- accès au seul super-administrateur. Sous elle, un chef qui ne l'est pas n'ouvre plus d'accès sous sa session (16 et 42 :
  -- 42501, rien de tracé) ; l'arrivée sans session et l'attestation restent (auteurDesOuvertures.sql).
  acces_par_la_fonction constant boolean := exists (select 1 from pg_policy p where p.polrelid = 'public.memberships'::regclass
    and p.polname = 'memberships_write' and pg_get_expr(p.polwithcheck, p.polrelid) = 'is_super_admin()');
  -- L'accès N du compte client d'essai à DV, réinséré par le super-administrateur (la porte de la restauration : rien de
  -- tracé), « Banque » cochée — le jeu des étapes 19 et 45, qui l'emportent vers DW. Au compte du chef, la préparée 46
  -- refuserait qu'il s'emporte (23514) : la 46 juge le compte qui reçoit l'accès, à l'insertion comme au changement de
  -- dossier.
  pose_n constant text := $p$select set_config('request.jwt.claims', json_build_object('sub', '{CHEF}', 'role', 'authenticated')::text, true);
    insert into memberships (id, user_id, dossier_id, role, email, droit_banque)
    values ('{N}', '{CLIENT}', '{DV}', 'client', 'essai-trace-n@example.test', true)$p$;
  -- Une case changée par le propriétaire, sans session : la ligne que les étapes 26 à 33 réécrivent ou lisent.
  une_ligne constant text := $p$update memberships set droit_banque = true where id = '{A}' and not droit_banque$p$;
  ecrire constant text := $q$insert into trace_des_droits (dossier_id, acces_id, client_id, droit, coche, geste)
    values ('{DT}', '{A}', '{CLIENT}', 'banque', true, 'changement') returning 'insérée'$q$;
  reecrire constant text := $q$with t as (update trace_des_droits set coche = false where dossier_id = '{DT}' returning 1)
    select count(*)::text from t$q$;
  -- Les lignes des cases (celle de l'arrivée de l'accès du jeu, P1T-Q2, se compte à part, étapes 41 et suivantes ; sous
  -- B6a, la case « Dossier » que les accès du jeu portent dès leur arrivée se tait, comme dans le résumé).
  lire constant text := $q$select count(*)::text from trace_des_droits where dossier_id = '{DT}' and droit <> 'acces'
    and not (droit = 'dossier' and geste = 'creation' and acces_id in ('{A}', '{B}'))$q$;
  ligne_lue constant text := 'DT A banque cochée changement par sans session';
  refus_garde constant text := 'La trace des droits ne s''écrit que par l''écriture des droits d''un accès.';
  refus_reecriture constant text := 'La trace des droits ne se réécrit pas : une ligne ne part qu''avec son dossier.';
  -- L'état des cases : P1-trace seule, puis C4a (« Comptes »), puis B1 (« Achats », « Notes de frais », « Documents »), puis
  -- B6a (« Dossier », préparée) — chacune étend la fonction et le déclencheur de la trace (rangs 38 à 40). Sous B6a,
  -- « Banque », « Caisse » et « Achats » supposent « Dossier » (23514) : les deux accès du jeu la portent dès leur arrivée,
  -- comme les accès d'avant la migration la reçoivent (B6-Q8), et le résumé tait leurs deux lignes « creation » de cette
  -- case comme JEU tait leur arrivée ; les accès que les rangs 17 et 18 insèrent la portent aussi, et leur ligne se lit.
  etat constant text := case
    when exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_dossier' and not a.attisdropped) then 'b6a'
    when exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_documents' and not a.attisdropped) then 'b1'
    when exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_comptes' and not a.attisdropped) then 'c4a'
    else 'p1' end;
  tracer_attendu constant text := case etat when 'b6a' then '4c575eefcc82628ed5f5bdd501fa4a10' when 'b1' then '2e86432a422c1d5d0371bb769e6053f1'
    when 'c4a' then '808b209e76b5ddaa079dc2cfac01e934' else '0ef7ead57a5829ec8fed54fd7e561371' end;
  colonnes_tracees constant text := case etat
    when 'b6a' then 'droit_ventes, droit_banque, droit_caisse, droit_comptes, droit_achats, droit_frais, droit_documents, droit_dossier'
    when 'b1' then 'droit_ventes, droit_banque, droit_caisse, droit_comptes, droit_achats, droit_frais, droit_documents'
    when 'c4a' then 'droit_ventes, droit_banque, droit_caisse, droit_comptes' else 'droit_ventes, droit_banque, droit_caisse' end;
  -- Les déclencheurs de memberships : les deux gardes, la trace, et, la migration `adresse_des_acces_retires` (P1T-E2) en
  -- base, le sien, rangé après celui de la trace.
  -- Et (13/11/2026) celui du dossier du cabinet (LM1, `memberships_dossier_du_cabinet`, que la liste ignorait depuis sa mise en
  -- base : le contrôle 39 était en faute sur toute base qui la porte), et celui de l'accès dans la trace (P1T-Q2), rangé entre
  -- la trace des cases et l'adresse. Et, migrations préparées : INAL5 (`depart_du_client`) pose `memberships_dossier_conserve`,
  -- présent avec sa garde ; la porte d'accès (`acces_avant_les_gardes`) se pose sur memberships quand cette garde y est, l'une
  -- ou l'autre la posant : présente avec les deux fonctions, rangée la première (le trait bas). Et (12/12/2026) la garde de la
  -- préparée 46 (ACCEQ, `memberships_hors_de_l_equipe`), présente avec sa fonction, rangée après celle de « Ventes ».
  declencheurs_memberships constant text := case when to_regprocedure('public.acces_avant_les_gardes()') is not null
                                                   and to_regprocedure('public.garder_dossier_conserve()') is not null
                                                 then '_acces_avant_les_gardes, ' else '' end
    || case when to_regprocedure('public.garder_dossier_conserve()') is not null then 'memberships_dossier_conserve, ' else '' end
    || case when to_regprocedure('public.garder_acces_au_dossier_du_cabinet()') is null then ''
      else 'memberships_dossier_du_cabinet, ' end
    || 'memberships_droit_caisse, ' || case when etat = 'b6a' then 'memberships_droit_dossier, ' else '' end
    || 'memberships_droit_ventes, '
    || case when to_regprocedure('public.garder_acces_hors_de_l_equipe()') is null then '' else 'memberships_hors_de_l_equipe, ' end
    || 'memberships_trace_des_droits'
    || case when to_regprocedure('public.tracer_les_acces()') is null then '' else ', memberships_trace_des_droits_acces' end
    || case when to_regclass('public.adresses_des_acces_retires') is null then '' else ', memberships_trace_des_droits_adresse' end;
  -- La contrainte du droit : les sept cases de P1-trace, « dossier » depuis B6a (préparée), et « acces » depuis P1T-Q2.
  contrainte_du_droit constant text := 'trace_des_droits_droit CHECK ((droit = ANY (ARRAY[''ventes''::text, ''banque''::text, ''caisse''::text, ''comptes''::text, ''achats''::text, ''frais''::text, ''documents''::text'
    || case when etat = 'b6a' then ', ''dossier''::text' else '' end
    || case when to_regprocedure('public.tracer_les_acces()') is null then '' else ', ''acces''::text' end || '])))';
  cases_lues constant text := case etat
    when 'b6a' then 'droit_achats, droit_banque, droit_caisse, droit_comptes, droit_documents, droit_dossier, droit_frais, droit_ventes'
    when 'b1' then 'droit_achats, droit_banque, droit_caisse, droit_comptes, droit_documents, droit_frais, droit_ventes'
    when 'c4a' then 'droit_banque, droit_caisse, droit_comptes, droit_ventes' else 'droit_banque, droit_caisse, droit_ventes' end;
begin
  if to_regclass('public.trace_des_droits') is null then
    perform set_config('essai.trace_des_droits', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration trace_des_droits', 'ok', true,
      'observe', 'la table trace_des_droits absente : rien ne s''écrit'))::text, true);
    return;
  end if;

  -- Ce que les profils supposent : le chef, super-administrateur et chef du cabinet ; le compte d'essai, ni l'un ni l'autre ;
  -- le membre d'équipe d'essai, comptable du cabinet, ni super-administrateur ni client.
  verdicts := verdicts || jsonb_build_object('rang', 0, 'etape', '0. les profils : le chef super-administrateur et chef du cabinet, le compte d''essai ni membre ni super-administrateur, le membre d''équipe d''essai comptable du cabinet, ni super-administrateur ni client',
    'ok', exists (select 1 from cabinet_admins where user_id::text = chef and cabinet_id = cabinet and role = 'comptable_en_chef')
      and exists (select 1 from super_admins where user_id::text = chef)
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and not exists (select 1 from super_admins where user_id::text = client)
      and exists (select 1 from cabinet_admins where user_id::text = membre and cabinet_id = cabinet and role = 'comptable')
      and not exists (select 1 from super_admins where user_id::text = membre)
      and not exists (select 1 from memberships where user_id::text = membre),
    'observe', 'lus');

  begin
    -- Le jeu : quatre dossiers jetables, exonérés et basculés (les gardes des cases « Ventes » et « Caisse » les admettent) ;
    -- un accès sans droit du client d'essai à DT et à DU, inséré par le propriétaire comme `create-client-access` l'insère
    -- (DV et DW n'en ont pas : l'accès N du client y arrive le temps d'une étape).
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva, ventes_par_les_factures) values
      (dt::uuid, 'ESSAI TRACE DES DROITS DT', cabinet, 'tresorerie', '455000', 'exonere', true),
      (du::uuid, 'ESSAI TRACE DES DROITS DU', cabinet, 'tresorerie', '455000', 'exonere', true),
      (dv::uuid, 'ESSAI TRACE DES DROITS DV', cabinet, 'tresorerie', '455000', 'exonere', true),
      (dw::uuid, 'ESSAI TRACE DES DROITS DW', cabinet, 'tresorerie', '455000', 'exonere', true);
    if etat = 'b6a' then
      insert into memberships (id, user_id, dossier_id, role, email, droit_dossier) values
        (acces_a::uuid, client::uuid, dt::uuid, 'client', 'essai-trace-a@example.test', true),
        (acces_b::uuid, client::uuid, du::uuid, 'client', 'essai-trace-b@example.test', true);
    else
      insert into memberships (id, user_id, dossier_id, role, email) values
        (acces_a::uuid, client::uuid, dt::uuid, 'client', 'essai-trace-a@example.test'),
        (acces_b::uuid, client::uuid, du::uuid, 'client', 'essai-trace-b@example.test');
    end if;

    -- Une étape : {rang, profil — `chef` (super-administrateur), `chef_simple` (un chef qui ne l'est pas), `membre` (affecté
    -- à DT), `membre_ailleurs` (affecté à DU seul), `client`, `service` (le rôle des Edge Functions), `anon`, ou
    -- `proprietaire` (sans session) —, étape, ce que le propriétaire pose d'abord, la requête du profil, ce que le
    -- propriétaire relit après (`R` : la trace des quatre dossiers), le code attendu (`OK` : acceptée), ce qui est attendu :
    -- « la valeur rendue | ce qui est relu »}.
    for e in select * from (values
      (1, 'proprietaire', '1. le jeu posé : deux accès sans droit, comme create-client-access les insère — aucune case tracée', null, $q$select 'posé'$q$, 'R', 'OK', 'posé | rien'),
      (2, 'chef', '2. le chef (super-administrateur) coche « Banque » par changer_droits_acces : une ligne, à lui, à cet instant', null,
        $q$select (changer_droits_acces('{A}', null, true, null)).droit_banque::text$q$, 'R', 'OK', 'true | DT A banque cochée changement par le chef'),
      (3, 'chef', '3. la même case cochée deux fois : une seule ligne — une case qui ne change pas n''écrit rien', null,
        $q$select (changer_droits_acces('{A}', null, true, null)).droit_banque::text || (changer_droits_acces('{A}', null, true, null)).droit_banque::text$q$,
        'R', 'OK', 'truetrue | DT A banque cochée changement par le chef'),
      (4, 'chef', '4. « Banque » cochée, puis « Ventes » cochée et « Banque » décochée d''un seul appel : une ligne par case qui change', null,
        $q$select (changer_droits_acces('{A}', null, true, null)).droit_banque::text || '/' || (changer_droits_acces('{A}', true, false, null)).droit_ventes::text$q$,
        'R', 'OK', 'true/true | DT A banque cochée changement par le chef, DT A banque décochée changement par le chef, DT A ventes cochée changement par le chef'),
      (5, 'membre', '5. le membre affecté au dossier coche « Caisse » : une ligne, à lui', null,
        $q$select (changer_droits_acces('{A}', null, null, true)).droit_caisse::text$q$, 'R', 'OK', 'true | DT A caisse cochée changement par le membre d''essai'),
      (6, 'chef_simple', '6. un chef du cabinet qui n''est pas super-administrateur coche « Banque » : une ligne, à lui', null,
        $q$select (changer_droits_acces('{A}', null, true, null)).droit_banque::text$q$, 'R', 'OK', 'true | DT A banque cochée changement par le membre d''essai'),
      (7, 'membre_ailleurs', '7. un membre affecté à un AUTRE dossier : refusé (42501), rien de tracé', null,
        $q$select (changer_droits_acces('{A}', null, true, null)).droit_banque::text$q$, 'R', '42501', 'Accès refusé à ce dossier. | rien'),
      (8, 'client', '8. le client de l''accès coche sa propre case : refusé (42501), rien de tracé', null,
        $q$select (changer_droits_acces('{A}', null, true, null)).droit_banque::text$q$, 'R', '42501', 'Accès refusé à ce dossier. | rien'),
      (9, 'client', '9. … ni par une mise à jour directe : aucune policy, aucune ligne touchée, rien de tracé', null,
        $q$with m as (update memberships set droit_banque = true where id = '{A}' returning 1) select count(*)::text from m$q$, 'R', 'OK', '0 | rien'),
      (10, 'proprietaire', '10. le propriétaire, sans session (l''éditeur SQL) : tracé, sans auteur', null,
        $q$with m as (update memberships set droit_banque = true where id = '{A}' returning 1) select count(*)::text from m$q$, 'R', 'OK',
        '1 | DT A banque cochée changement par sans session'),
      (11, 'service', '11. le rôle des Edge Functions, sous la clé secrète : tracé, sans auteur', null,
        $q$with m as (update memberships set droit_banque = true where id = '{A}' returning 1) select count(*)::text from m$q$, 'R', 'OK',
        '1 | DT A banque cochée changement par sans session'),
      (12, 'proprietaire', '12. une autre colonne de l''accès (son adresse) : rien de tracé', null,
        $q$with m as (update memberships set email = 'essai-trace-autre@example.test' where id = '{A}' returning 1) select count(*)::text from m$q$,
        'R', 'OK', '1 | rien'),
      (13, 'proprietaire', '13. une case que la garde de « Caisse » refuse (le dossier passé redevable) : refusée (23514), rien de tracé',
        $p$update dossiers set statut_tva = 'redevable' where id = '{DT}'$p$,
        $q$with m as (update memberships set droit_caisse = true where id = '{A}' returning 1) select count(*)::text from m$q$, 'R', '23514',
        'Le droit « Caisse » suppose un dossier exonéré de TVA ou en franchise en base, ce que le statut de ce dossier ne dit pas : sa caisse reste tenue par le cabinet. | rien'),
      (14, 'chef', '14. la restauration : le super-administrateur réinsère un accès qui porte les trois cases — rien de tracé', null,
        $q$with m as (insert into memberships (id, user_id, dossier_id, role, email, droit_ventes, droit_banque, droit_caisse)
  values ('{N}', '{CHEF}', '{DT}', 'client', 'essai-trace-n@example.test', true, true, true) returning 1) select count(*)::text from m$q$, 'R', 'OK', '1 | rien'),
      (15, 'chef', '15. … puis la trace elle-même, telle que la sauvegarde la porte : acceptée, relue à son instant', null,
        $q$with t as (insert into trace_des_droits (id, dossier_id, acces_id, client_id, droit, coche, geste, auteur_id, fait_le)
  values ('b1d70000-0000-4000-8024-0000000000e1', '{DT}', '{A}', '{CLIENT}', 'ventes', true, 'changement', '{CHEF}', '2026-10-01 10:00:00+00')
  returning 1) select count(*)::text from t$q$, 'R', 'OK', '1 | DT A ventes cochée changement par le chef le 2026-10-01'),
      (16, 'chef_simple', '16. un chef qui n''est pas super-administrateur insère un accès qui porte « Banque » : tracé en création, à lui', null,
        $q$with m as (insert into memberships (id, user_id, dossier_id, role, email, droit_banque)
  values ('{N}', '{CHEF}', '{DT}', 'client', 'essai-trace-n@example.test', true) returning 1) select count(*)::text from m$q$, 'R', 'OK',
        '1 | DT N(chef) banque cochée creation par le membre d''essai'),
      (17, 'proprietaire', '17. le propriétaire insère un accès qui porte « Caisse » : tracé en création, sans auteur', null,
        case when etat = 'b6a' then $q$with m as (insert into memberships (id, user_id, dossier_id, role, email, droit_caisse, droit_dossier)
  values ('{N}', '{CLIENT}', '{DV}', 'client', 'essai-trace-n@example.test', true, true) returning 1) select count(*)::text from m$q$
          else $q$with m as (insert into memberships (id, user_id, dossier_id, role, email, droit_caisse)
  values ('{N}', '{CLIENT}', '{DV}', 'client', 'essai-trace-n@example.test', true) returning 1) select count(*)::text from m$q$ end, 'R', 'OK',
        '1 | DV N caisse cochée creation par sans session'
          || case when etat = 'b6a' then ', DV N dossier cochée creation par sans session' else '' end),
      (18, 'service', '18. le rôle des Edge Functions insère un accès qui porte « Ventes » et « Banque » : deux lignes, sans auteur', null,
        case when etat = 'b6a' then $q$with m as (insert into memberships (id, user_id, dossier_id, role, email, droit_ventes, droit_banque, droit_dossier)
  values ('{N}', '{CLIENT}', '{DV}', 'client', 'essai-trace-n@example.test', true, true, true) returning 1) select count(*)::text from m$q$
          else $q$with m as (insert into memberships (id, user_id, dossier_id, role, email, droit_ventes, droit_banque)
  values ('{N}', '{CLIENT}', '{DV}', 'client', 'essai-trace-n@example.test', true, true) returning 1) select count(*)::text from m$q$ end, 'R', 'OK',
        '1 | DV N banque cochée creation par sans session, '
          || case when etat = 'b6a' then 'DV N dossier cochée creation par sans session, ' else '' end
          || 'DV N ventes cochée creation par sans session'),
      (19, 'proprietaire', '19. un accès qui porte « Banque » emporté vers un autre dossier : « retrait » de l''un, « creation » dans l''autre', 'POSE_N',
        $q$with m as (update memberships set dossier_id = '{DW}' where id = '{N}' returning 1) select count(*)::text from m$q$, 'R', 'OK',
        '1 | DV N banque décochée retrait par sans session, DW N banque cochée creation par sans session'),
      (20, 'chef', '20. le réglage que la garde de la trace lit est remis à vide après l''écriture', null,
        $q$select changer_droits_acces('{A}', null, true, null); select coalesce(nullif(current_setting('jd.trace_des_droits', true), ''), 'vide')$q$,
        'R', 'OK', 'vide | DT A banque cochée changement par le chef'),
      (21, 'client', '21. le client n''écrit pas la trace (la garde, avant la RLS)', null, 'ECRIRE', 'R', '42501', 'GARDE'),
      (22, 'membre', '22. le membre affecté non plus', null, 'ECRIRE', 'R', '42501', 'GARDE'),
      (23, 'chef_simple', '23. un chef qui n''est pas super-administrateur non plus', null, 'ECRIRE', 'R', '42501', 'GARDE'),
      (24, 'service', '24. le rôle des Edge Functions non plus', null, 'ECRIRE', 'R', '42501', 'GARDE'),
      (25, 'proprietaire', '25. le propriétaire non plus', null, 'ECRIRE', 'R', '42501', 'GARDE'),
      (26, 'anon', '26. l''anonyme non plus', null, 'ECRIRE', 'R', '42501', 'GARDE'),
      (27, 'chef', '27. personne ne réécrit la trace : le chef super-administrateur (aucune policy, aucune ligne touchée)', 'UNE_LIGNE', 'REECRIRE', 'R', 'OK', '0 | LIGNE'),
      (28, 'service', '28. … le rôle des Edge Functions (la garde, 23514)', 'UNE_LIGNE', 'REECRIRE', 'R', '23514', 'REECRITURE'),
      (29, 'proprietaire', '29. … le propriétaire (la garde, 23514)', 'UNE_LIGNE', 'REECRIRE', 'R', '23514', 'REECRITURE'),
      (30, 'chef', '30. le chef lit la trace de son dossier', 'UNE_LIGNE', 'LIRE', 'R', 'OK', '1 | LIGNE'),
      (31, 'membre', '31. le membre affecté au dossier la lit', 'UNE_LIGNE', 'LIRE', 'R', 'OK', '1 | LIGNE'),
      (32, 'membre_ailleurs', '32. un membre affecté à un autre dossier n''en lit rien', 'UNE_LIGNE', 'LIRE', 'R', 'OK', '0 | LIGNE'),
      (33, 'client', '33. le client n''en lit rien, pas même de son dossier — il lit son accès', 'UNE_LIGNE',
        $q$select (select count(*) from trace_des_droits where dossier_id = '{DT}')::text || ' ' || (select count(*) from memberships where id = '{A}')::text$q$,
        'R', 'OK', '0 1 | LIGNE'),
      (34, 'anon', '34. l''anonyme n''en lit rien', 'UNE_LIGNE', 'LIRE', 'R', 'OK', '0 | LIGNE'),
      (35, 'proprietaire', '35. le catalogue : la table, la RLS active et non forcée, ses colonnes', null,
        $q$select c.relrowsecurity || ' ' || c.relforcerowsecurity || ' | ' || (select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
  || case when a.attnotnull then ' not null' else '' end || coalesce(' = ' || pg_get_expr(d.adbin, d.adrelid), ''), ', ' order by a.attnum)
  from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) from pg_class c where c.oid = 'public.trace_des_droits'::regclass$q$, null, 'OK',
        'true false | id uuid not null = gen_random_uuid(), dossier_id uuid not null, acces_id uuid not null, client_id uuid not null, droit text not null, coche boolean not null, geste text not null, auteur_id uuid, fait_le timestamp with time zone not null = now() | -'),
      (36, 'proprietaire', '36. … ses contraintes : le dossier en cascade, aucune clé vers l''accès ni vers un compte', null,
        $q$select string_agg(c.conname || ' ' || pg_get_constraintdef(c.oid), ' ; ' order by c.conname) from pg_constraint c
  where c.conrelid = 'public.trace_des_droits'::regclass$q$, null, 'OK',
        'trace_des_droits_coche CHECK ((((geste <> ''creation''::text) OR coche) AND ((geste <> ''retrait''::text) OR (NOT coche)))) ; trace_des_droits_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE ; '
        || contrainte_du_droit || ' ; trace_des_droits_geste CHECK ((geste = ANY (ARRAY[''changement''::text, ''creation''::text, ''retrait''::text]))) ; trace_des_droits_pkey PRIMARY KEY (id) | -'),
      (37, 'proprietaire', '37. … ses deux policies, à authenticated seul : la lecture du cabinet du dossier, l''insertion du super-administrateur', null,
        $q$select string_agg(p.policyname || ' ' || p.cmd || ' ' || array_to_string(p.roles, ',') || ' ' || coalesce(p.qual, '-') || ' '
  || coalesce(p.with_check, '-') || ' ' || p.permissive, ' ; ' order by p.policyname) from pg_policies p
  where p.schemaname = 'public' and p.tablename = 'trace_des_droits'
    and not (p.policyname = 'deux_facteurs' and p.permissive = 'RESTRICTIVE')$q$, null, 'OK',
        'trace_des_droits_lecture SELECT authenticated admin_du_dossier(dossier_id) - PERMISSIVE ; trace_des_droits_restauration INSERT authenticated - is_super_admin() PERMISSIVE | -'),
      (38, 'proprietaire', '38. … ses deux fonctions : la garde aux droits de l''appelant, le déclencheur aux droits du propriétaire, leur chemin fixé, aucun rôle de l''API, leurs corps à leur empreinte', null,
        $q$select string_agg(p.proname || ' ' || p.prosecdef || ' ' || coalesce(array_to_string(p.proconfig, ','), '-') || ' '
  || has_function_privilege('anon', p.oid, 'execute') || ' ' || has_function_privilege('authenticated', p.oid, 'execute') || ' '
  || exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
  || ' ' || md5(replace(p.prosrc, chr(13), '')), ' ; ' order by p.proname) from pg_proc p
  where p.oid in (to_regprocedure('public.garder_trace_des_droits()'), to_regprocedure('public.tracer_les_droits()'))$q$, null, 'OK',
        'garder_trace_des_droits false search_path=public false false false a63a4b732282845e7cb30e3ce2dd763d ; tracer_les_droits true search_path=public false false false ' || tracer_attendu || ' | -'),
      (39, 'proprietaire', '39. … leurs déclencheurs, actifs ; celui de la trace après les deux gardes de memberships', null,
        $q$select string_agg(pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text, ' ; ' order by t.tgname) || ' | '
  || (select string_agg(m.tgname, ', ' order by m.tgname) from pg_trigger m where m.tgrelid = 'public.memberships'::regclass and not m.tgisinternal)
  from pg_trigger t where t.tgname in ('memberships_trace_des_droits', 'trace_des_droits_garde') and not t.tgisinternal$q$, null, 'OK',
        'CREATE TRIGGER memberships_trace_des_droits AFTER INSERT OR DELETE OR UPDATE OF ' || colonnes_tracees || ', dossier_id, user_id, id ON public.memberships FOR EACH ROW EXECUTE FUNCTION tracer_les_droits() O ; CREATE TRIGGER trace_des_droits_garde BEFORE INSERT OR DELETE OR UPDATE ON public.trace_des_droits FOR EACH ROW EXECUTE FUNCTION garder_trace_des_droits() O | ' || declencheurs_memberships || ' | -'),
      (40, 'proprietaire', '40. … toute case droit_… de memberships est tracée : nommée par le déclencheur, admise par la contrainte, lue par la fonction (sinon, en faute)', null,
        $q$select string_agg(a.attname, ', ' order by a.attname) || ' | non tracée : ' || coalesce(string_agg(a.attname, ', ' order by a.attname) filter (where not (
    a.attnum = any ((select t.tgattr from pg_trigger t where t.tgname = 'memberships_trace_des_droits' and not t.tgisinternal)::int2[])
    and strpos((select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.trace_des_droits'::regclass and c.conname = 'trace_des_droits_droit'), '''' || substr(a.attname, 7) || '''') > 0
    and strpos((select p.prosrc from pg_proc p where p.oid = to_regprocedure('public.tracer_les_droits()')), 'new.' || a.attname) > 0)), 'aucune')
  from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attnum > 0 and not a.attisdropped and left(a.attname, 6) = 'droit_'$q$, null, 'OK',
        cases_lues || ' | non tracée : aucune | -'),
      -- L'ACCÈS LUI-MÊME DANS LA TRACE (P1T-Q2, migration `arrivee_et_depart_des_acces`, préparée) : relu par `RA`, les
      -- seules lignes « acces » ; `JEU`, les deux créations des accès du jeu. Le retrait d'un accès se joue sur une réplique
      -- (traceDesDroitsSuppression.sql).
      (41, 'proprietaire', '41. les deux accès du jeu, insérés sans case comme create-client-access les insère : chacun tracé à son arrivée, sans auteur', null,
        $q$select 'posé'$q$, 'RA', 'OK', 'posé | JEU'),
      (42, 'chef_simple', '42. un chef qui n''est pas super-administrateur ouvre un accès SANS case : son arrivée tracée, à lui', null,
        $q$with m as (insert into memberships (id, user_id, dossier_id, role, email)
  values ('{N}', '{CHEF}', '{DT}', 'client', 'essai-trace-n@example.test') returning 1) select count(*)::text from m$q$, 'RA', 'OK',
        '1 | DT A acces cochée creation par sans session, DT N(chef) acces cochée creation par le membre d''essai, DU B acces cochée creation par sans session'),
      (43, 'chef', '43. la restauration : le super-administrateur réinsère un accès — rien de tracé', null,
        $q$with m as (insert into memberships (id, user_id, dossier_id, role, email)
  values ('{N}', '{CHEF}', '{DT}', 'client', 'essai-trace-n@example.test') returning 1) select count(*)::text from m$q$, 'RA', 'OK', '1 | JEU'),
      (44, 'service', '44. le rôle des Edge Functions ouvre un accès qui porte « Ventes » : son arrivée tracée, sans auteur (les cases, à part)', null,
        $q$with m as (insert into memberships (id, user_id, dossier_id, role, email, droit_ventes)
  values ('{N}', '{CLIENT}', '{DV}', 'client', 'essai-trace-n@example.test', true) returning 1) select count(*)::text from m$q$, 'RA', 'OK',
        '1 | DT A acces cochée creation par sans session, DU B acces cochée creation par sans session, DV N acces cochée creation par sans session'),
      (45, 'proprietaire', '45. un accès emporté vers un autre dossier : son départ de l''un, son arrivée dans l''autre', 'POSE_N',
        $q$with m as (update memberships set dossier_id = '{DW}' where id = '{N}' returning 1) select count(*)::text from m$q$, 'RA', 'OK',
        '1 | DT A acces cochée creation par sans session, DU B acces cochée creation par sans session, DV N acces décochée retrait par sans session, DW N acces cochée creation par sans session'),
      -- L'accès du compte du chef, réinséré par la restauration (rien de tracé), passé au compte client d'essai : la 46 refuse
      -- le sens inverse, qu'accesClientHorsDeLEquipe.sql joue.
      (46, 'proprietaire', '46. un accès passé à un autre compte : le départ de l''un, l''arrivée de l''autre',
        $p$select set_config('request.jwt.claims', json_build_object('sub', '{CHEF}', 'role', 'authenticated')::text, true);
    insert into memberships (id, user_id, dossier_id, role, email) values ('{N}', '{CHEF}', '{DV}', 'client', 'essai-trace-n@example.test')$p$,
        $q$with m as (update memberships set user_id = '{CLIENT}' where id = '{N}' returning 1) select count(*)::text from m$q$, 'RA', 'OK',
        '1 | DT A acces cochée creation par sans session, DU B acces cochée creation par sans session, DV N acces cochée creation par sans session, DV N(chef) acces décochée retrait par sans session'),
      (47, 'chef', '47. une case cochée sur un accès qui reste : rien de plus pour l''accès', null,
        $q$select (changer_droits_acces('{A}', null, true, null)).droit_banque::text$q$, 'RA', 'OK', 'true | JEU'),
      (48, 'proprietaire', '48. une autre colonne de l''accès (son adresse) : rien', null,
        $q$with m as (update memberships set email = 'essai-trace-autre@example.test' where id = '{A}' returning 1) select count(*)::text from m$q$,
        'RA', 'OK', '1 | JEU'),
      (49, 'client', '49. personne n''écrit une ligne « acces » en direct (la garde, avant la RLS)', null,
        $q$insert into trace_des_droits (dossier_id, acces_id, client_id, droit, coche, geste)
    values ('{DT}', '{A}', '{CLIENT}', 'acces', true, 'creation') returning 'insérée'$q$, 'RA', '42501', 'GARDE_ACCES'),
      (50, 'proprietaire', '50. le catalogue : tracer_les_acces aux droits du propriétaire, son chemin fixé, aucun rôle de l''API, son corps à son empreinte', null,
        $q$select p.prosecdef || ' ' || coalesce(array_to_string(p.proconfig, ','), '-') || ' '
  || has_function_privilege('anon', p.oid, 'execute') || ' ' || has_function_privilege('authenticated', p.oid, 'execute') || ' '
  || exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
  || ' ' || md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.tracer_les_acces()')$q$, null, 'OK',
        'true search_path=public false false false 2eaff09f051b7323a6166c0ae73e88f1 | -'),
      (51, 'proprietaire', '51. … son déclencheur, actif, après celui des cases et avant celui de l''adresse', null,
        $q$select pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text from pg_trigger t
  where t.tgrelid = 'public.memberships'::regclass and t.tgname = 'memberships_trace_des_droits_acces'$q$, null, 'OK',
        'CREATE TRIGGER memberships_trace_des_droits_acces AFTER INSERT OR DELETE OR UPDATE OF dossier_id, user_id, id ON public.memberships FOR EACH ROW EXECUTE FUNCTION tracer_les_acces() O | -'),
      (52, 'proprietaire', '52. le dossier et le compte d''un accès réécrits à l''identique : il ne part ni n''arrive', null,
        $q$with m as (update memberships set dossier_id = dossier_id, user_id = user_id where id = '{A}' returning 1) select count(*)::text from m$q$,
        'RA', 'OK', '1 | JEU')
    ) as t(rang, profil, etape, avant, requete, apres, code, attendu) where t.rang <= 40 or acces_en_base order by rang loop
      v_obs := null;
      v_code := 'OK';
      v_msg := '';
      v_apres := null;
      begin
        -- La place du profil dans le cabinet, posée par le propriétaire le temps de l'étape : le membre d'équipe d'essai promu
        -- par son seul rôle (la mise à jour ne touche pas `user_id`), ou affecté à DT, ou à DU seul.
        perform set_config('request.jwt.claims', '', true);
        if e.profil = 'chef_simple' then
          update cabinet_admins set role = 'comptable_en_chef' where user_id = membre::uuid and cabinet_id = cabinet;
        elsif e.profil in ('membre', 'membre_ailleurs') then
          insert into dossier_assignations (dossier_id, user_id)
            values (case when e.profil = 'membre' then dt else du end::uuid, membre::uuid);
        end if;
        if e.avant is not null then
          v_req := case e.avant when 'POSE_N' then pose_n when 'UNE_LIGNE' then une_ligne else e.avant end;
          execute replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(v_req, '{DT}', dt), '{DU}', du), '{DV}', dv), '{DW}', dw), '{A}', acces_a), '{B}', acces_b),
            '{N}', acces_n), '{CHEF}', chef), '{CLIENT}', client), '{MEMBRE}', membre);
          perform set_config('request.jwt.claims', '', true);
        end if;
        v_req := case e.requete when 'ECRIRE' then ecrire when 'REECRIRE' then reecrire when 'LIRE' then lire else e.requete end;
        v_req := replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(v_req, '{DT}', dt), '{DU}', du), '{DV}', dv), '{DW}', dw), '{A}', acces_a), '{B}', acces_b),
          '{N}', acces_n), '{CHEF}', chef), '{CLIENT}', client), '{MEMBRE}', membre);
        begin
          if e.profil = 'anon' then
            execute 'set local role anon';
            perform set_config('request.jwt.claims', '{"role":"anon"}', true);
          elsif e.profil = 'service' then
            execute 'set local role service_role';
            perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
          elsif e.profil <> 'proprietaire' then
            execute 'set local role authenticated';
            perform set_config('request.jwt.claims',
              json_build_object('sub', case e.profil when 'chef' then chef when 'client' then client else membre end, 'role', 'authenticated')::text, true);
          end if;
          execute v_req into v_obs;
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
        if e.apres in ('R', 'RA') then
          execute replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(case e.apres when 'RA' then resume_acces else resume end,
            '{DT}', dt), '{DU}', du), '{DV}', dv), '{DW}', dw), '{A}', acces_a), '{B}', acces_b), '{N}', acces_n), '{CHEF}', chef), '{CLIENT}', client),
            '{MEMBRE}', membre) into v_apres;
        end if;
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'ESSAI';
          v_msg := sqlstate || ' ' || sqlerrm;
        end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      verdicts := verdicts || jsonb_build_object('rang', e.rang,
        'etape', e.etape || case when acces_par_la_fonction and e.rang in (16, 42)
                                 then ' — sous acces_ouverts_par_la_fonction_seule : refusé (42501), rien de tracé' else '' end,
        'ok', case when acces_par_la_fonction and e.rang in (16, 42)
                   then v_code = '42501' and v_msg || ' | ' || coalesce(v_apres, '-')
                     = 'new row violates row-level security policy for table "memberships" | ' || case e.rang when 16 then 'rien' else jeu_acces end
                   else v_code = e.code and v_msg || ' | ' || coalesce(v_apres, '-')
          = case e.attendu when 'GARDE' then refus_garde || ' | rien'
                           when 'GARDE_ACCES' then refus_garde || ' | ' || jeu_acces
                           when 'REECRITURE' then refus_reecriture || ' | ' || ligne_lue
                           else replace(replace(e.attendu, 'LIGNE', ligne_lue), 'JEU', jeu_acces) end end,
        'observe', v_code || ' ' || v_msg || ' | ' || coalesce(v_apres, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  if not acces_en_base then
    verdicts := verdicts || jsonb_build_object('rang', 41, 'etape', '41. EN ATTENTE de la migration arrivee_et_depart_des_acces (P1T-Q2) : les étapes 41 à 52',
      'ok', true, 'observe', 'tracer_les_acces absente : l''arrivée et le départ d''un accès ne s''écrivent pas');
  end if;

  -- Rien n'est resté : ni les quatre dossiers, ni leurs accès, ni leur trace, ni le compte d'essai dans le cabinet ; le membre
  -- d'équipe d'essai garde son rôle.
  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs accès, ni leur trace, ni le compte d''essai dans le cabinet, ni le membre d''essai promu',
    'ok', not exists (select 1 from dossiers where id in (dt::uuid, du::uuid, dv::uuid, dw::uuid))
      and not exists (select 1 from memberships where id in (acces_a::uuid, acces_b::uuid, acces_n::uuid))
      and not exists (select 1 from trace_des_droits where dossier_id in (dt::uuid, du::uuid, dv::uuid, dw::uuid))
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and not exists (select 1 from dossier_assignations where user_id::text = client)
      and exists (select 1 from cabinet_admins where user_id::text = membre and cabinet_id = cabinet and role = 'comptable'),
    'observe', 'relu');
  perform set_config('essai.trace_des_droits', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.trace_des_droits')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
