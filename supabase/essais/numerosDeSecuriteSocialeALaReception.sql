-- ESSAI DE `pieces_jointes_ecartees_numero_de_securite_sociale` (PATIENT-DOC-Q1 (A) ; la préparée 71 :
-- supabase/preparees/20261224120000_pieces_jointes_ecartees_numero_de_securite_sociale.sql). À REJOUER après la migration, en
-- production comme sur une réplique : chaque écriture est annulée par sa sous-transaction, et rien ne se rend qui dépende d'une
-- ligne hors du dossier d'essai (`ac538d93…`, celui du client d'essai). Avant la migration, une ligne « EN ATTENTE ». Un verdict
-- nul est une faute.
--   1. Le catalogue : la contrainte des raisons nomme les six, et elles seules ; les deux contraintes du poids ne changent pas ;
--      les commentaires de la table et de la colonne nomment la raison.
--   2. Sous le rôle du service (la clé secrète de receive-email) : la raison s'écrit une fois au poids lu, le rejeu de la même
--      pièce jointe (`on conflict … do nothing`) n'ajoute rien ; pour elle, un poids de zéro se refuse
--      (`pieces_jointes_ecartees_octets`), un poids inconnu aussi (`pieces_jointes_ecartees_poids_connu`), et une raison voisine
--      se refuse encore (`pieces_jointes_ecartees_raison`), chacun en 23514.
--   3. La lecture du client (`pieces_jointes_ecartees_du_client`), au cabinet du dossier : la raison rendue telle quelle, avec son
--      jour et son poids, et rien d'autre. Seule la ligne de l'essai se juge : la liste lue avant elle, puis après, et leur
--      différence en multiensemble — une pièce jointe réelle du dossier d'essai, reçue dans les 90 jours sous la même raison, même
--      du même jour et du même poids, reste hors du verdict et n'est pas rendue (prep-71#2, 01/01/2027).
--   4. Rien n'est resté.
do $essai$
declare
  chef constant uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  dossier_du_client constant uuid := 'ac538d93-7da3-4403-bca6-2d7836810a6f';
  -- Des empreintes qu'aucune réception ne porte : 64 chiffres hexadécimaux, fixes.
  e1 constant text := repeat('5e', 32);
  e2 constant text := repeat('6e', 32);
  v_a text; v_b text; v_c text; v_d text; v_e text;
  v_avant jsonb; v_apres jsonb;
  verdicts jsonb := '[]'::jsonb;
begin
  -- EN ATTENTE sur la seule liste des cinq raisons de 249 : toute autre liste (une raison mal écrite, une de plus) se juge, et faute.
  if (select pg_get_constraintdef(k.oid) from pg_constraint k where k.conrelid = 'public.pieces_jointes_ecartees'::regclass
       and k.conname = 'pieces_jointes_ecartees_raison')
     = 'CHECK ((raison = ANY (ARRAY[''format''::text, ''taille''::text, ''depot''::text, ''vide''::text, ''bordereau''::text])))' then
    perform set_config('essai.numeros_de_securite_sociale', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', 'NSS. EN ATTENTE de la migration pieces_jointes_ecartees_numero_de_securite_sociale', 'ok', true,
      'observe', 'la liste des cinq raisons de 249'))::text, true);
    return;
  end if;
  if exists (select 1 from pieces_jointes_ecartees p where p.dossier_id = dossier_du_client and p.empreinte in (e1, e2)) then
    raise exception 'ESSAI_IMPOSSIBLE : une pièce jointe écartée du dossier d''essai porte déjà une empreinte de l''essai';
  end if;

  -- 1. Le catalogue.
  verdicts := verdicts || jsonb_build_object('rang', 1, 'etape', '1. la contrainte des raisons nomme les six, et elles seules ; les deux contraintes du poids inchangées ; les commentaires nomment la raison',
    'ok', (select pg_get_constraintdef(k.oid) from pg_constraint k where k.conrelid = 'public.pieces_jointes_ecartees'::regclass
            and k.conname = 'pieces_jointes_ecartees_raison')
          = 'CHECK ((raison = ANY (ARRAY[''format''::text, ''taille''::text, ''depot''::text, ''vide''::text, ''bordereau''::text, ''numero_de_securite_sociale''::text])))'
      and (select regexp_replace(pg_get_constraintdef(k.oid), '\s+', ' ', 'g') from pg_constraint k
            where k.conrelid = 'public.pieces_jointes_ecartees'::regclass and k.conname = 'pieces_jointes_ecartees_octets')
          = 'CHECK ( CASE WHEN (raison = ''vide''::text) THEN (octets = 0) ELSE (octets > 0) END)'
      and (select pg_get_constraintdef(k.oid) from pg_constraint k where k.conrelid = 'public.pieces_jointes_ecartees'::regclass
            and k.conname = 'pieces_jointes_ecartees_poids_connu')
          = 'CHECK (((octets IS NOT NULL) OR (raison = ''depot''::text)))'
      and obj_description('public.pieces_jointes_ecartees'::regclass, 'pg_class') like '%numéro de sécurité sociale (PATIENT-DOC-Q1)%'
      and col_description('public.pieces_jointes_ecartees'::regclass, (select a.attnum from pg_attribute a
            where a.attrelid = 'public.pieces_jointes_ecartees'::regclass and a.attname = 'raison')) like '%; numero_de_securite_sociale : %',
    'observe', 'relu au catalogue');

  -- 2. Sous le rôle du service, comme receive-email : une fois, au poids lu ; zéro, inconnu et une raison voisine refusés.
  begin
    set local role service_role;
    insert into pieces_jointes_ecartees (dossier_id, raison, octets, empreinte)
      values (dossier_du_client, 'numero_de_securite_sociale', 4120, e1) on conflict (dossier_id, empreinte) do nothing;
    insert into pieces_jointes_ecartees (dossier_id, raison, octets, empreinte)
      values (dossier_du_client, 'numero_de_securite_sociale', 4120, e1) on conflict (dossier_id, empreinte) do nothing;
    select count(*)::text || ' ' || string_agg(p.raison || ':' || p.octets, ',') into v_a
      from pieces_jointes_ecartees p where p.dossier_id = dossier_du_client and p.empreinte = e1;
    begin
      insert into pieces_jointes_ecartees (dossier_id, raison, octets, empreinte)
        values (dossier_du_client, 'numero_de_securite_sociale', 0, e2);
      v_b := 'zéro admis';
    exception when others then
      v_b := sqlstate || ':' || (case when sqlerrm like '%pieces_jointes_ecartees_octets%' then 'octets' else sqlerrm end);
    end;
    begin
      insert into pieces_jointes_ecartees (dossier_id, raison, octets, empreinte)
        values (dossier_du_client, 'numero_de_securite_sociale', null, e2);
      v_b := v_b || ' inconnu admis';
    exception when others then
      v_b := v_b || ' ' || sqlstate || ':' || (case when sqlerrm like '%pieces_jointes_ecartees_poids_connu%' then 'poids_connu' else sqlerrm end);
    end;
    begin
      insert into pieces_jointes_ecartees (dossier_id, raison, octets, empreinte)
        values (dossier_du_client, 'numero_de_securite_sociale_bis', 4120, e2);
      v_b := v_b || ' voisine admise';
    exception when others then
      v_b := v_b || ' ' || sqlstate || ':' || (case when sqlerrm like '%pieces_jointes_ecartees_raison%' then 'raison' else sqlerrm end);
    end;
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then v_e := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('rang', 2, 'etape', '2. sous le rôle du service : écrite une fois au poids lu, le rejeu n''ajoute rien ; un poids de zéro, un poids inconnu et une raison voisine refusés (23514), chacun par sa contrainte',
    'ok', v_e is null and v_a = '1 numero_de_securite_sociale:4120' and v_b = '23514:octets 23514:poids_connu 23514:raison',
    'observe', concat_ws(' | ', coalesce(v_a, 'nul'), coalesce(v_b, 'nul'), coalesce(v_e, '-')));

  -- 3. La lecture du client, au cabinet du dossier : la raison telle quelle. La liste lue avant la ligne de l'essai, puis après : ce
  -- qui s'y ajoute (en multiensemble) est cette ligne seule, et rien ne s'y perd.
  v_e := null;
  begin
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    v_avant := public.pieces_jointes_ecartees_du_client(dossier_du_client);
    reset role;
    insert into pieces_jointes_ecartees (dossier_id, raison, octets, empreinte)
      values (dossier_du_client, 'numero_de_securite_sociale', 4120, e1);
    set local role authenticated;
    v_apres := public.pieces_jointes_ecartees_du_client(dossier_du_client);
    select string_agg((select string_agg(k, ',' order by k) from jsonb_object_keys(d.x) k) || ' ' || coalesce(d.x ->> 'raison', 'nul')
                      || ' ' || coalesce(d.x ->> 'octets', 'nul') || ' '
                      || coalesce(((d.x ->> 'jour') = ((now() at time zone 'Europe/Paris')::date)::text)::text, 'nul'), ';')
      into v_c
      from (select x from jsonb_array_elements(v_apres) x
            except all
            select x from jsonb_array_elements(v_avant) x) d;
    select count(*)::text into v_d
      from (select x from jsonb_array_elements(v_avant) x
            except all
            select x from jsonb_array_elements(v_apres) x) d;
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then v_e := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('rang', 3, 'etape', '3. la lecture du client, au cabinet du dossier : la raison rendue telle quelle, son jour de Paris et son poids, et rien d''autre',
    'ok', v_e is null and v_c = 'jour,octets,raison numero_de_securite_sociale 4120 true' and v_d = '0',
    'observe', concat_ws(' | ', coalesce(v_c, 'nul'), coalesce(v_d, 'nul'), coalesce(v_e, '-')));

  -- 4. Rien n'est resté.
  verdicts := verdicts || jsonb_build_object('rang', 4, 'etape', '4. rien n''est resté des sous-transactions',
    'ok', not exists (select 1 from pieces_jointes_ecartees p where p.dossier_id = dossier_du_client and p.empreinte in (e1, e2)),
    'observe', 'relu');
  perform set_config('essai.numeros_de_securite_sociale', verdicts::text, true);
end
$essai$;

-- Un verdict nul est une faute : une comparaison à un nul ne passe jamais pour juste.
select v.rang, v.etape, coalesce(v.ok, false) as ok, coalesce(v.observe, 'nul') as observe
from jsonb_to_recordset(current_setting('essai.numeros_de_securite_sociale')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
