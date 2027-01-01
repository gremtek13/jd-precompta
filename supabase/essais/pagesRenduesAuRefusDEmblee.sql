-- ESSAI DE `pages_rendues_au_refus_d_emblee` (PAGES-Q3 (B) ; la préparée 67 :
-- supabase/preparees/20261220151700_pages_rendues_au_refus_d_emblee.sql). À REJOUER après la migration, en production comme sur une
-- réplique : chaque écriture est annulée par sa sous-transaction, et rien ne se rend qui dépende d'une ligne hors du dossier d'essai
-- (`ac538d93…`, celui du client d'essai). Avant la migration, une ligne « EN ATTENTE ». Un verdict nul est une faute.
-- Les jours passés gardent leur compteur (rien ne les purge : une pièce jointe lue un autre jour laisse le sien). L'essai ne touche
-- que la ligne du jour même, et ne sonde « un autre jour » que sur le premier jour passé d'abord vérifié libre et sur le lendemain,
-- qu'aucune ligne ne peut porter : la garde pose le jour de la base à la naissance d'une ligne et ne le laisse jamais changer
-- (prep-67#2, 01/01/2027 ; rejoué deux fois de suite, et sous l'horloge du lendemain, un compteur de la veille en base).
--   1. Le catalogue : la colonne `pages_rendues`, entière, jamais nulle, nulle à la naissance, sous sa contrainte ; aucun droit des
--      rôles de l'API ni de PUBLIC sur la table ; `rendre_des_pages` aux droits de l'appelant, son chemin fixé, au rôle du service
--      seul ; la garde, seule, avant les trois écritures.
--   2. L'anonyme, un compte rattaché à rien et le client n'exécutent pas `rendre_des_pages` (42501).
--   3. Sous le rôle du service, au plafond de 5 000 pages rendues : deux PDF réservés (la ligne née sans page rendue) ; le premier
--      rendu (vrai), le second gardé (faux : il passerait le plafond), une image rendue (vrai) ; rien à rendre un autre jour (un
--      jour passé libre, le lendemain) ni pour un autre dossier (faux) ; le compte et les pages rendues relus (2 999 et 3 001) ; un dossier, un jour, un réservé et un
--      plafond hors de leurs bornes refusés (22023) ; le règlement de 322 intact, les pages rendues inchangées.
--   4. Sa garde : une ligne qui naît avec une page rendue (23514) ; des pages rendues qui baissent, qui avancent de plus d'une
--      réservation, qui avancent sans que le compte baisse d'autant, ou qui deviennent nulles (42501) ; celles qui avancent d'une
--      page, le compte baissant d'une page, admises.
--   5. Rien n'est resté.
do $essai$
declare
  client constant uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  dossier_du_client constant uuid := 'ac538d93-7da3-4403-bca6-2d7836810a6f';
  inconnu constant uuid := gen_random_uuid();
  v_jour constant date := (now() at time zone 'Europe/Paris')::date;
  v_a text; v_b text; v_c text; v_d text; v_e text; v_f text; v_g text;
  v_libre date;
  verdicts jsonb := '[]'::jsonb;
begin
  if to_regprocedure('public.rendre_des_pages(uuid, date, integer, integer)') is null then
    perform set_config('essai.pages_rendues', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', 'PR. EN ATTENTE de la migration pages_rendues_au_refus_d_emblee', 'ok', true, 'observe', 'fonction absente'))::text, true);
    return;
  end if;
  if exists (select 1 from cabinet_admins where user_id = client)
     or not exists (select 1 from memberships m where m.user_id = client and m.dossier_id = dossier_du_client) then
    raise exception 'ESSAI_IMPOSSIBLE : le client d''essai est dans une équipe, ou n''a plus d''accès à son dossier';
  end if;
  if exists (select 1 from pages_du_jour p where p.dossier_id = dossier_du_client and p.jour = v_jour) then
    raise exception 'ESSAI_IMPOSSIBLE : le dossier d''essai a déjà un compteur des pages aujourd''hui (rejouer demain)';
  end if;
  if exists (select 1 from pages_du_jour p where p.dossier_id = dossier_du_client and p.jour > v_jour) then
    raise exception 'ESSAI_IMPOSSIBLE : le dossier d''essai porte un compteur des pages d''un jour à venir, qu''aucune réservation ne pose';
  end if;
  -- Le jour passé où l'étape 3 sonde « un autre jour » : le premier qui ne porte aucun compteur.
  v_libre := v_jour - 1;
  while exists (select 1 from pages_du_jour p where p.dossier_id = dossier_du_client and p.jour = v_libre) loop
    v_libre := v_libre - 1;
  end loop;

  -- 1. Le catalogue.
  verdicts := verdicts || jsonb_build_object('rang', 1, 'etape', '1. la colonne pages_rendues entière, jamais nulle, nulle à la naissance, sous sa contrainte ; aucun droit des rôles de l''API ni de PUBLIC sur la table ; rendre_des_pages aux droits de l''appelant, son chemin fixé, au rôle du service seul ; une seule garde',
    'ok', exists (select 1 from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                   where a.attrelid = 'public.pages_du_jour'::regclass and a.attname = 'pages_rendues' and not a.attisdropped
                     and a.atttypid = 'integer'::regtype and a.attnotnull and pg_get_expr(d.adbin, d.adrelid) = '0')
      and exists (select 1 from pg_constraint c where c.conrelid = 'public.pages_du_jour'::regclass
                   and c.conname = 'pages_du_jour_pages_rendues' and c.contype = 'c')
      and not exists (select 1 from (values ('anon'), ('authenticated'), ('public')) r(n)
                       cross join (select distinct d.privilege_type from aclexplode(acldefault('r', to_regrole('anon'))) d) p
                       where has_table_privilege(r.n, 'public.pages_du_jour', p.privilege_type)
                          or has_any_column_privilege(r.n, 'public.pages_du_jour', 'SELECT')
                          or has_any_column_privilege(r.n, 'public.pages_du_jour', 'UPDATE'))
      and (select not p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c = 'search_path=public')
                  and not has_function_privilege('anon', p.oid, 'execute')
                  and not has_function_privilege('authenticated', p.oid, 'execute')
                  and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
                  and has_function_privilege('service_role', p.oid, 'execute')
             from pg_proc p where p.oid = 'public.rendre_des_pages(uuid, date, integer, integer)'::regprocedure)
      and (select count(*) from pg_trigger t where t.tgrelid = 'public.pages_du_jour'::regclass and not t.tgisinternal) = 1
      and (select count(*) from pg_trigger t where t.tgrelid = 'public.pages_du_jour'::regclass and not t.tgisinternal
            and t.tgtype = 31 and t.tgfoid = 'public.garder_pages_du_jour()'::regprocedure) = 1,
    'observe', 'relu au catalogue');

  -- 2. Les rôles de l'API.
  v_a := ''; v_b := '';
  for v_c in select x from unnest(array['anon', 'inconnu', 'client']) x loop
    v_d := null;
    begin
      if v_c = 'anon' then
        set local role anon;
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      else
        set local role authenticated;
        perform set_config('request.jwt.claims', json_build_object('sub', case when v_c = 'client' then client else inconnu end,
          'role', 'authenticated')::text, true);
      end if;
      begin perform rendre_des_pages(dossier_du_client, v_jour, 1, 1000000); v_d := 'RENDU'; exception when others then v_d := sqlstate; end;
      reset role;
      raise exception 'ANNULATION_ETAPE';
    exception when others then
      if sqlerrm <> 'ANNULATION_ETAPE' then v_d := coalesce(v_d, sqlstate); end if;
    end;
    reset role;
    perform set_config('request.jwt.claims', '', true);
    v_a := v_a || v_c || ' ' || coalesce(v_d, 'nul') || ' ; ';
    v_b := v_b || case when v_d = '42501' then '' else 'x' end;
  end loop;
  verdicts := verdicts || jsonb_build_object('rang', 2, 'etape', '2. l''anonyme, un compte rattaché à rien et le client n''exécutent pas rendre_des_pages (42501)',
    'ok', v_b = '', 'observe', v_a);

  -- 3 et 4. Les pages rendues et la garde, sous le rôle du service.
  v_a := null; v_b := null; v_c := null; v_d := null; v_e := null; v_f := null; v_g := null;
  begin
    set local role service_role;
    v_g := coalesce((reserver_des_pages(dossier_du_client, 3000, 10000) = v_jour)::text, 'nul');
    v_g := v_g || ' ' || coalesce((select p.pages_rendues::text from pages_du_jour p where p.dossier_id = dossier_du_client and p.jour = v_jour), 'nul');
    v_a := concat_ws(',', coalesce((reserver_des_pages(dossier_du_client, 3000, 10000) = v_jour)::text, 'nul'),
                     rendre_des_pages(dossier_du_client, v_jour, 3000, 5000)::text,
                     rendre_des_pages(dossier_du_client, v_jour, 3000, 5000)::text,
                     rendre_des_pages(dossier_du_client, v_jour, 1, 5000)::text,
                     rendre_des_pages(dossier_du_client, v_libre, 1, 5000)::text,
                     rendre_des_pages(dossier_du_client, v_jour + 1, 1, 5000)::text,
                     rendre_des_pages(inconnu, v_jour, 1, 5000)::text);
    select p.pages::text || ' ' || p.pages_rendues::text into v_b
      from pages_du_jour p where p.dossier_id = dossier_du_client and p.jour = v_jour;
    begin perform rendre_des_pages(null, v_jour, 1, 5000); v_c := 'ACCEPTÉ'; exception when others then v_c := sqlstate; end;
    begin perform rendre_des_pages(dossier_du_client, null, 1, 5000); v_c := v_c || ' ACCEPTÉ'; exception when others then v_c := v_c || ' ' || sqlstate; end;
    begin perform rendre_des_pages(dossier_du_client, v_jour, 0, 5000); v_c := v_c || ' ACCEPTÉ'; exception when others then v_c := v_c || ' ' || sqlstate; end;
    begin perform rendre_des_pages(dossier_du_client, v_jour, 3001, 5000); v_c := v_c || ' ACCEPTÉ'; exception when others then v_c := v_c || ' ' || sqlstate; end;
    begin perform rendre_des_pages(dossier_du_client, v_jour, 1, 0); v_c := v_c || ' ACCEPTÉ'; exception when others then v_c := v_c || ' ' || sqlstate; end;
    begin perform rendre_des_pages(dossier_du_client, v_jour, 1, 1000001); v_c := v_c || ' ACCEPTÉ'; exception when others then v_c := v_c || ' ' || sqlstate; end;
    -- Le règlement de 322 : le réservé ramené aux pages lues, les pages rendues inchangées.
    v_f := regler_des_pages(dossier_du_client, v_jour, 3000, 2)::text;
    v_f := v_f || ' ' || (select p.pages::text || ' ' || p.pages_rendues::text from pages_du_jour p
                           where p.dossier_id = dossier_du_client and p.jour = v_jour);
    -- 4. La garde.
    begin
      insert into pages_du_jour (dossier_id, jour, pages, pages_rendues) values (inconnu, current_date, 1, 1);
      v_d := 'INSÉRÉ';
    exception when others then v_d := sqlstate;
    end;
    begin update pages_du_jour set pages_rendues = pages_rendues - 1 where dossier_id = dossier_du_client and jour = v_jour; v_d := v_d || ' BAISSÉ';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin update pages_du_jour set pages_rendues = pages_rendues + 3001, pages = greatest(pages - 3001, 0) where dossier_id = dossier_du_client and jour = v_jour;
      v_d := v_d || ' BONDI';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin update pages_du_jour set pages_rendues = pages_rendues + 1 where dossier_id = dossier_du_client and jour = v_jour; v_d := v_d || ' SANS RETRAIT';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin update pages_du_jour set pages_rendues = pages_rendues + 1, pages = pages + 1 where dossier_id = dossier_du_client and jour = v_jour;
      v_d := v_d || ' EN AVANÇANT';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin update pages_du_jour set pages_rendues = null where dossier_id = dossier_du_client and jour = v_jour; v_d := v_d || ' NULLES';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin update pages_du_jour set pages_rendues = pages_rendues + 1, pages = greatest(pages - 1, 0) where dossier_id = dossier_du_client and jour = v_jour;
      v_d := v_d || ' RENDU ' || (select p.pages::text || ' ' || p.pages_rendues::text from pages_du_jour p
                                   where p.dossier_id = dossier_du_client and p.jour = v_jour);
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    reset role;
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then v_e := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('rang', 3, 'etape', '3. au plafond de 5 000 pages rendues : la ligne née sans page rendue ; le premier PDF rendu, le second gardé, une image rendue ; rien à rendre un autre jour ni pour un autre dossier ; 2 999 pages au compte, 3 001 rendues ; un dossier, un jour, un réservé et un plafond hors bornes refusés (22023) ; le règlement de 322 intact',
    'ok', v_e is null and v_g = 'true 0' and v_a = 'true,true,false,true,false,false,false' and v_b = '2999 3001'
      and v_c = '22023 22023 22023 22023 22023 22023' and v_f = 'true 1 3001',
    'observe', concat_ws(' | ', coalesce(v_g, 'nul'), coalesce(v_a, 'nul'), coalesce(v_b, 'nul'), coalesce(v_c, 'nul'),
                         coalesce(v_f, 'nul'), coalesce(v_e, '-')));
  verdicts := verdicts || jsonb_build_object('rang', 4, 'etape', '4. sa garde : une ligne qui naît avec une page rendue (23514) ; des pages rendues qui baissent, qui bondissent de plus d''une réservation, qui avancent sans retrait ou en avançant le compte, ou qui deviennent nulles (42501) ; une page rendue, le compte baissant d''une page, admise',
    'ok', v_e is null and v_d = '23514 42501 42501 42501 42501 42501 RENDU 0 3002', 'observe', coalesce(v_d, 'nul'));

  -- 5. Rien n'est resté.
  verdicts := verdicts || jsonb_build_object('rang', 5, 'etape', '5. rien n''est resté des sous-transactions : ni compteur, ni garde suspendue',
    'ok', not exists (select 1 from pages_du_jour p
                       where (p.dossier_id = dossier_du_client and p.jour in (v_jour, v_libre)) or p.dossier_id = inconnu)
      and (select t.tgenabled from pg_trigger t where t.tgrelid = 'public.pages_du_jour'::regclass
            and t.tgname = 'pages_du_jour_garde') = 'O',
    'observe', 'relu');
  perform set_config('essai.pages_rendues', verdicts::text, true);
end
$essai$;

-- Un verdict nul est une faute : une comparaison à un nul ne passe jamais pour juste.
select v.rang, v.etape, coalesce(v.ok, false) as ok, coalesce(v.observe, 'nul') as observe
from jsonb_to_recordset(current_setting('essai.pages_rendues')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
