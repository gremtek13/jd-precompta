-- LE RETOUR de la migration `paiements_identiques_dans_un_exercice_valide` (NOEAM-Q1 (A) ; supabase/preparees/
-- 20261130160000_paiements_identiques_dans_un_exercice_valide.sql, préparée le 30/11/2026). Il remet les deux fonctions au
-- corps de production d'avant elle, à l'octet — `importer_paiements_assurance_maladie` à celui de NOE4R-Q1 (262, `a7ebd230…`),
-- `remplacer_journees_assurance_maladie` à celui de NOE4R-Q2 (266, `cb3ec980…`) — et leurs commentaires : l'exercice validé se
-- juge de nouveau sur tous les paiements du fichier. Rien ne se détruit, aucune donnée : deux fonctions se remplacent, leurs
-- droits gardés. À COLLER pourtant, comme la migration : le corps du remplacement porte son `delete`, que l'outil retient.
-- Aucun drapeau à baisser : l'écran ne dit rien que la règle de la base décide. Ce qu'il ne rend pas : un import fait sous la
-- migration, qui a passé un paiement identique d'une année validée, reste ce qu'il est (il n'a rien écrit dans cette année).
-- L'ORDRE : avant les retours de NOE4R-Q2 et de NOE4R-Q1, dont les gardes exigent les corps qu'il rend. Après lui : la signature
-- d'avant la migration (`signature.sql`), les étapes NOEAM-Q1 des deux essais sous la règle d'hier, les trois contrôles.
-- Ni barre oblique inverse, ni retour chariot.
do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.importer_paiements_assurance_maladie(uuid,jsonb)')) is distinct from 'd47f7690f455a0a504f1a1c1d8fc84d0'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.remplacer_journees_assurance_maladie(uuid,jsonb,uuid[])')) is distinct from 'b6a2f01c24c18c8a6ac70ffd262a8b2b' then
    raise exception 'La migration paiements_identiques_dans_un_exercice_valide n''est pas en base, ou ses fonctions ont changé depuis : rien à défaire ici.';
  end if;
end
$garde$;

create or replace function public.importer_paiements_assurance_maladie(p_dossier_id uuid, p_import jsonb)
  returns public.imports_assurance_maladie
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_refus text;
  v_conflit date;
  v_nouveaux integer;
  v_import public.imports_assurance_maladie;
begin
  if p_dossier_id is null
     or not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'banque')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('paiements_assurance_maladie:' || p_dossier_id::text, 0));
  v_refus := public.refus_de_l_import_assurance_maladie(p_import, v_jour);
  if v_refus is not null then
    raise exception '%', v_refus using errcode = '22023';
  end if;

  if exists (select 1 from jsonb_array_elements(p_import -> 'paiements') e
              join public.exercices_valides x
                on x.dossier_id = p_dossier_id
               and x.annee = extract(year from (e ->> 'date_journee_comptable')::date)::integer) then
    raise exception 'Un paiement de l''import tombe dans un exercice que le cabinet a validé : il ne s''importe plus.'
      using errcode = '22023';
  end if;

  select min((e ->> 'date_journee_comptable')::date) into v_conflit
    from jsonb_array_elements(p_import -> 'paiements') e
    join public.paiements_assurance_maladie p
      on p.dossier_id = p_dossier_id
     and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
     and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
     and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
     and p.part = e ->> 'part'
     and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint
   where p.montant_centimes <> (e ->> 'montant_centimes')::numeric::bigint
      or p.regularisations_centimes <> (e ->> 'regularisations_centimes')::numeric::bigint
      or p.nombre_de_factures <> (e ->> 'nombre_de_factures')::numeric::integer;
  if v_conflit is not null then
    raise exception 'Un paiement de l''import est déjà en base avec d''autres chiffres (la journée comptable du %) : retirer d''abord l''import qui le porte.',
      to_char(v_conflit, 'DD/MM/YYYY') using errcode = '22023';
  end if;

  select count(*) into v_nouveaux
    from jsonb_array_elements(p_import -> 'paiements') e
   where not exists (
      select 1 from public.paiements_assurance_maladie p
       where p.dossier_id = p_dossier_id
         and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
         and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
         and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
         and p.part = e ->> 'part'
         and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint);
  if v_nouveaux = 0 then
    raise exception 'Ces paiements sont déjà tous importés : rien de neuf.' using errcode = '22023';
  end if;

  -- La période (NOE4R-Q1) : la plus ancienne et la plus récente journée des seuls paiements que l'import insère — ceux qu'aucun
  -- paiement en base ne porte encore sous leur clé, lus AVANT leur insertion ; le refus qui précède en garantit au moins un.
  -- Les rejets sont ceux du fichier.
  v_import.id := gen_random_uuid();
  perform set_config('jd.paiements_assurance_maladie', v_import.id::text, true);
  insert into public.imports_assurance_maladie (id, dossier_id, periode_du, periode_au, nombre_de_rejets, montant_rejete_centimes, importe_par)
  select v_import.id, p_dossier_id, min((e ->> 'date_journee_comptable')::date), max((e ->> 'date_journee_comptable')::date),
         (p_import #>> '{rejets,nombre}')::numeric::integer, (p_import #>> '{rejets,montant_centimes}')::numeric::bigint, auth.uid()
    from jsonb_array_elements(p_import -> 'paiements') e
   where not exists (
      select 1 from public.paiements_assurance_maladie p
       where p.dossier_id = p_dossier_id
         and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
         and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
         and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
         and p.part = e ->> 'part'
         and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint)
  returning * into v_import;

  insert into public.paiements_assurance_maladie (dossier_id, import_id, date_journee_comptable, regime, caisse,
                                                  organisme_complementaire, part, montant_centimes, regularisations_centimes,
                                                  nombre_de_factures)
  select p_dossier_id, v_import.id, (e ->> 'date_journee_comptable')::date, (e ->> 'regime')::numeric::smallint, (e ->> 'caisse')::numeric::smallint,
         (e ->> 'organisme_complementaire')::numeric::bigint, e ->> 'part', (e ->> 'montant_centimes')::numeric::bigint,
         (e ->> 'regularisations_centimes')::numeric::bigint, (e ->> 'nombre_de_factures')::numeric::integer
    from jsonb_array_elements(p_import -> 'paiements') e
   where not exists (
      select 1 from public.paiements_assurance_maladie p
       where p.dossier_id = p_dossier_id
         and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
         and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
         and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
         and p.part = e ->> 'part'
         and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint);
  perform set_config('jd.paiements_assurance_maladie', '', true);
  return v_import;
end;
$$;

comment on function public.importer_paiements_assurance_maladie(uuid, jsonb) is
  'Importe les paiements de l''assurance maladie d''un dossier (NOE3), tout ou rien : des agrégats sans patient (version 1), le jour de Paris, hors des exercices validés ; un paiement déjà en base aux mêmes chiffres est passé, à d''autres chiffres l''import se refuse, et un import qui n''insère rien aussi. La période de l''import est celle des seuls paiements qu''il insère, ses rejets ceux du fichier (NOE4R-Q1). Au cabinet du dossier ou à un accès « Banque » de ce dossier (42501) ; rend l''import écrit.';

create or replace function public.remplacer_journees_assurance_maladie(p_dossier_id uuid, p_import jsonb, p_paiements_lus uuid[])
  returns public.imports_assurance_maladie
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  c_forme constant text := 'Le remplacement est mal formé : les paiements en base des journées à remplacer, chacun une fois, de 1 à 5 000.';
  c_rien constant text := 'Aucune journée de l''import ne porte d''autres chiffres que la base : rien à remplacer.';
  c_change constant text := 'Les journées à remplacer ont changé depuis leur lecture : rien n''est remplacé.';
  c_trace constant text := 'Un paiement remplacé ne se retrouve pas dans l''import qui le remplace : rien n''est remplacé.';
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_refus text;
  v_differents uuid[];
  v_journees date[];
  v_lus uuid[];
  v_associee date;
  v_anciens jsonb;
  v_imports uuid[];
  v_ancien uuid;
  v_traces integer;
  v_import public.imports_assurance_maladie;
begin
  if p_dossier_id is null
     or not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'banque')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('paiements_assurance_maladie:' || p_dossier_id::text, 0));

  -- 1. La forme de l'import, sous les mots de la base.
  v_refus := public.refus_de_l_import_assurance_maladie(p_import, v_jour);
  if v_refus is not null then
    raise exception '%', v_refus using errcode = '22023';
  end if;

  -- 2. La forme des paiements lus : une liste à une dimension, de 1 à 5 000 identifiants, sans vide, chacun une fois.
  if p_paiements_lus is null or array_ndims(p_paiements_lus) is distinct from 1 then
    raise exception '%', c_forme using errcode = '22023';
  end if;
  if cardinality(p_paiements_lus) not between 1 and 5000 or array_position(p_paiements_lus, null) is not null then
    raise exception '%', c_forme using errcode = '22023';
  end if;
  if (select count(distinct x) from unnest(p_paiements_lus) x) <> cardinality(p_paiements_lus) then
    raise exception '%', c_forme using errcode = '22023';
  end if;

  -- 3. Un exercice validé : les mots de l'import.
  if exists (select 1 from jsonb_array_elements(p_import -> 'paiements') e
              join public.exercices_valides x
                on x.dossier_id = p_dossier_id
               and x.annee = extract(year from (e ->> 'date_journee_comptable')::date)::integer) then
    raise exception 'Un paiement de l''import tombe dans un exercice que le cabinet a validé : il ne s''importe plus.'
      using errcode = '22023';
  end if;

  -- 4. Les paiements en base qu'un paiement du fichier porte sous la même clé avec d'autres chiffres, et leurs journées.
  select array_agg(p.id order by p.id), array_agg(distinct p.date_journee_comptable order by p.date_journee_comptable)
    into v_differents, v_journees
    from jsonb_array_elements(p_import -> 'paiements') e
    join public.paiements_assurance_maladie p
      on p.dossier_id = p_dossier_id
     and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
     and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
     and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
     and p.part = e ->> 'part'
     and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint
   where p.montant_centimes <> (e ->> 'montant_centimes')::numeric::bigint
      or p.regularisations_centimes <> (e ->> 'regularisations_centimes')::numeric::bigint
      or p.nombre_de_factures <> (e ->> 'nombre_de_factures')::numeric::integer;
  if v_differents is null then
    raise exception '%', c_rien using errcode = '22023';
  end if;

  -- 5. La version : TOUS les paiements en base de ces journées, tels que l'écran les a lus, ni plus ni moins.
  select array_agg(p.id order by p.id) into v_lus
    from public.paiements_assurance_maladie p
   where p.dossier_id = p_dossier_id and p.date_journee_comptable = any (v_journees);
  if v_lus is distinct from (select array_agg(x order by x) from unnest(p_paiements_lus) x) then
    raise exception '%', c_change using errcode = '22023';
  end if;

  -- 6. Une journée dont un paiement est associé à un crédit du relevé ne se remplace pas : la plus ancienne, nommée.
  select min(p.date_journee_comptable) into v_associee
    from public.paiements_assurance_maladie p
    join public.paiements_assurance_maladie_mouvements a on a.paiement_id = p.id
   where p.dossier_id = p_dossier_id and p.date_journee_comptable = any (v_journees);
  if v_associee is not null then
    raise exception 'La journée comptable du % porte un paiement associé à un crédit du relevé : elle ne se remplace pas tant que cette association n''est pas défaite.',
      to_char(v_associee, 'DD/MM/YYYY') using errcode = '22023';
  end if;

  -- 7. Les paiements qui diffèrent : relus pour la trace, puis retirés de l'import qui les avait apportés, import par import
  -- (la garde de NOE3 n'en laisse partir un que sous le réglage de son import).
  select jsonb_agg(jsonb_build_object('import_id', p.import_id, 'date_journee_comptable', p.date_journee_comptable,
           'regime', p.regime, 'caisse', p.caisse, 'organisme_complementaire', p.organisme_complementaire, 'part', p.part,
           'montant_centimes', p.montant_centimes, 'regularisations_centimes', p.regularisations_centimes,
           'nombre_de_factures', p.nombre_de_factures) order by p.id)
    into v_anciens
    from public.paiements_assurance_maladie p
   where p.id = any (v_differents);
  select array_agg(distinct p.import_id) into v_imports from public.paiements_assurance_maladie p where p.id = any (v_differents);
  foreach v_ancien in array v_imports loop
    perform set_config('jd.paiements_assurance_maladie', v_ancien::text, true);
    delete from public.paiements_assurance_maladie p where p.import_id = v_ancien and p.id = any (v_differents);
  end loop;
  perform set_config('jd.paiements_assurance_maladie', '', true);

  -- 8. L'import, par sa fonction : plus aucun paiement du fichier ne diffère de la base ; ceux qui remplacent, ceux qui entrent,
  -- sous la période de ses seuls paiements insérés (NOE4R-Q1) et les rejets du fichier ; ses refus, sous ses mots.
  select i.* into v_import from public.importer_paiements_assurance_maladie(p_dossier_id, p_import) i;

  -- 9. La trace : chaque paiement remplacé, ses chiffres d'avant, ceux du paiement de même clé que l'import vient d'écrire.
  perform set_config('jd.remplacements_assurance_maladie', p_dossier_id::text, true);
  insert into public.remplacements_assurance_maladie (dossier_id, import_id, ancien_import_id, date_journee_comptable, regime, caisse,
                                                      organisme_complementaire, part, ancien_montant_centimes,
                                                      ancien_regularisations_centimes, ancien_nombre_de_factures,
                                                      nouveau_montant_centimes, nouveau_regularisations_centimes,
                                                      nouveau_nombre_de_factures, remplace_par)
  select p_dossier_id, v_import.id, a.import_id, a.date_journee_comptable, a.regime, a.caisse, a.organisme_complementaire, a.part,
         a.montant_centimes, a.regularisations_centimes, a.nombre_de_factures,
         n.montant_centimes, n.regularisations_centimes, n.nombre_de_factures, auth.uid()
    from jsonb_to_recordset(v_anciens) as a(import_id uuid, date_journee_comptable date, regime smallint, caisse smallint,
                                            organisme_complementaire bigint, part text, montant_centimes bigint,
                                            regularisations_centimes bigint, nombre_de_factures integer)
    join public.paiements_assurance_maladie n
      on n.import_id = v_import.id
     and n.date_journee_comptable = a.date_journee_comptable
     and n.regime is not distinct from a.regime
     and n.caisse is not distinct from a.caisse
     and n.part = a.part
     and n.organisme_complementaire is not distinct from a.organisme_complementaire;
  get diagnostics v_traces = row_count;
  perform set_config('jd.remplacements_assurance_maladie', '', true);
  if v_traces <> cardinality(v_differents) then
    raise exception '%', c_trace;
  end if;
  return v_import;
end;
$$;

comment on function public.remplacer_journees_assurance_maladie(uuid, jsonb, uuid[]) is
  'Remplace, d''un nouvel export, les paiements de l''assurance maladie qui en diffèrent dans les journées comptables qu''il porte (NOE4R-Q2), tout ou rien : la journée telle que l''export la porte (ce qui diffère est remplacé, ce qui est neuf entre, ce qui est égal est passé, ce qu''il ne porte pas reste), sur la version que l''écran a lue (tous les paiements en base de ces journées), jamais une journée dont un paiement est associé à un crédit du relevé, hors des exercices validés ; l''import se fait par importer_paiements_assurance_maladie, la trace par remplacements_assurance_maladie. Au cabinet du dossier ou à un accès « Banque » de ce dossier (42501) ; rend l''import écrit.';

do $fin$
declare
  v_attendue record;
begin
  for v_attendue in select * from (values
      ('public.importer_paiements_assurance_maladie(uuid,jsonb)', 'a7ebd230d249095bf4d247e0a6468f2f'),
      ('public.remplacer_journees_assurance_maladie(uuid,jsonb,uuid[])', 'cb3ec9804830793cd321070f213e3617')
    ) as t(signature, empreinte) loop
    if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(v_attendue.signature))
         is distinct from v_attendue.empreinte then
      raise exception 'Le corps rendu de % n''est pas celui de la production d''avant la migration.', v_attendue.signature;
    end if;
    if (select count(*) from pg_proc p
         where p.oid = to_regprocedure(v_attendue.signature)
           and p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
           and not has_function_privilege('anon', p.oid, 'execute')
           and has_function_privilege('authenticated', p.oid, 'execute')
           and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)) <> 1 then
      raise exception 'La fonction % n''a plus la sécurité, le chemin ni les droits que NOE3 et NOE4R-Q2 ont posés.', v_attendue.signature;
    end if;
  end loop;
end
$fin$;
