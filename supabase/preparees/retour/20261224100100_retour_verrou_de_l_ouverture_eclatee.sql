-- LE RETOUR DE LA MIGRATION n° 70, `verrou_de_l_ouverture_eclatee` (préparée le 24/12/2026 sous `20261224100000`, PAS APPLIQUÉE :
-- supabase/preparees/20261224100000_verrou_de_l_ouverture_eclatee.sql). À COLLER, dans une transaction, sur l'accord du cabinet
-- (le corps rendu retire des lignes, et le mot retient l'outil) : il rend à `ecrire_ouverture_eclatee` son corps de production
-- d'avant elle (9d9a87ab…, celui d'`ouverture_eclatee_par_compte`, 258, à l'octet) — ni table, ni colonne, ni donnée, ni policy,
-- ni droit. C'est un RELÂCHEMENT : la course se rouvre (deux clics concurrents sur l'éclatement d'un même dossier l'écrivent deux
-- fois, la carte le disant « à réécrire » et la validation le refusant jusqu'à un clic de plus). Aucun drapeau à baisser.
-- Il se refuse si le corps n'est plus celui que la migration a posé : une migration d'après qui l'aurait repris verrait sa reprise
-- écrasée par le corps d'hier (src/lib/retoursQuiRemplacentUneFonction.test.ts) ; le retour de celle-ci se joue d'abord.

do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.ecrire_ouverture_eclatee(uuid, integer, jsonb)')) = '9d9a87ab4176dc1cfeaee66d2fe33164' then
    raise exception 'retour_verrou_de_l_ouverture_eclatee : la migration n''est pas en base (ou ce retour est déjà fait) : rien à défaire.';
  end if;
  -- Le corps que la migration a posé pour la fonction que ce retour remplace, à son empreinte (les retours chariot écartés).
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.ecrire_ouverture_eclatee(uuid, integer, jsonb)')) is distinct from 'f839c9f55d87459b4ff6ee07ed4546e1' then
    raise exception 'Retour de verrou_de_l_ouverture_eclatee : public.ecrire_ouverture_eclatee(uuid, integer, jsonb) n''a plus le corps que la migration a posé — une migration d''après l''a reprise, et ce retour l''écraserait. Rien n''est défait : jouer d''abord le retour de cette migration.';
  end if;
end
$garde$;

-- Le corps de production d'avant la migration (supabase/schema/20261127055700_ouverture_eclatee_par_compte.sql), à l'octet ; ses
-- droits, son propriétaire et son commentaire sont restés.
create or replace function public.ecrire_ouverture_eclatee(p_dossier_id uuid, p_annee integer, p_ecritures jsonb) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_frontiere date;
  v_attendues jsonb;
  v_conforme boolean;
  v_nb integer;
begin
  if not public.admin_du_dossier(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if p_annee is null or p_annee < 2001 or p_annee > 2100 then
    raise exception 'Exercice invalide.' using errcode = '22023';
  end if;
  -- Le verrou partagé du dossier, celui des déclencheurs : une validation en cours finit d'abord, et la frontière lue ici
  -- est celle qu'ils liront.
  perform pg_advisory_xact_lock_shared(public.cle_validation(p_dossier_id));
  v_frontiere := public.frontiere_validation(p_dossier_id);
  if v_frontiere is not null and make_date(p_annee, 1, 1) <= v_frontiere then
    raise exception '% : son ouverture ne change plus.', public.exercice_fige(p_dossier_id, p_annee) using errcode = '23514';
  end if;
  if jsonb_typeof(p_ecritures) is distinct from 'array'
     or exists (select 1 from jsonb_array_elements(p_ecritures) e(valeur)
                 where jsonb_typeof(e.valeur) is distinct from 'object'
                    or jsonb_typeof(e.valeur -> 'compte_bancaire_id') is distinct from 'string'
                    or jsonb_typeof(e.valeur -> 'compte') is distinct from 'string'
                    or jsonb_typeof(e.valeur -> 'sens') is distinct from 'string'
                    or jsonb_typeof(e.valeur -> 'montant') is distinct from 'number'
                    or jsonb_typeof(e.valeur -> 'libelle') is distinct from 'string') then
    raise exception 'L''éclatement proposé est incomplet.' using errcode = '22023';
  end if;
  -- L'écriture attendue, recomposée ici une fois (ses refus partent d'ici), puis comparée en MULTIENSEMBLE à la proposée :
  -- autant de lignes, chacune présente à l'égalité exacte des centimes — un montant qui n'est pas au centime n'égale aucun
  -- nombre entier de centimes.
  select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) into v_attendues
    from public.ouverture_eclatee_attendue(p_dossier_id, p_annee) a;
  with attendues as (
    select a ->> 'compte_bancaire_id' as cb, a ->> 'compte' as compte, a ->> 'sens' as sens,
           (a ->> 'centimes')::numeric as centimes, a ->> 'libelle' as libelle
      from jsonb_array_elements(v_attendues) a
  ), recues as (
    select e.valeur ->> 'compte_bancaire_id' as cb, e.valeur ->> 'compte' as compte, e.valeur ->> 'sens' as sens,
           (e.valeur ->> 'montant')::numeric * 100 as centimes, e.valeur ->> 'libelle' as libelle
      from jsonb_array_elements(p_ecritures) e(valeur)
  )
  select (select count(*) from recues) = (select count(*) from attendues)
     and not exists (select cb, compte, sens, centimes, libelle from attendues
                     except all select cb, compte, sens, centimes, libelle from recues)
    into v_conforme;
  if not coalesce(v_conforme, false) then
    raise exception 'L''éclatement proposé n''est pas celui que les relevés du % commandent : le recomposer.',
      to_char(make_date(p_annee - 1, 12, 31), 'DD/MM/YYYY') using errcode = '22023';
  end if;

  -- Le déclencheur ne laisse écrire et retirer ces lignes qu'à cette fonction, pour ce dossier.
  perform set_config('jd.ouverture_eclatee', p_dossier_id::text, true);
  delete from public.ecritures_brouillon
   where dossier_id = p_dossier_id and date = make_date(p_annee, 1, 1) and ouverture_compte_bancaire_id is not null;
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, ouverture_compte_bancaire_id)
  select p_dossier_id, make_date(p_annee, 1, 1), a ->> 'compte', a ->> 'libelle', round((a ->> 'centimes')::numeric / 100, 2),
         a ->> 'sens', 'proposee', (a ->> 'compte_bancaire_id')::uuid
    from jsonb_array_elements(v_attendues) a;
  get diagnostics v_nb = row_count;
  perform set_config('jd.ouverture_eclatee', '', true);
  return v_nb;
end
$$;

do $fin$
begin
  if not exists (select 1 from pg_proc p
                  where p.oid = 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)'::regprocedure
                    and p.prosecdef and p.proconfig @> array['search_path=public']
                    and md5(replace(p.prosrc, chr(13), '')) = '9d9a87ab4176dc1cfeaee66d2fe33164')
     or not has_function_privilege('authenticated', 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)', 'execute')
     or has_function_privilege('anon', 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)', 'execute') then
    raise exception 'Garde de fin du retour : ecrire_ouverture_eclatee n''a pas retrouvé son corps d''avant la migration.';
  end if;
end
$fin$;
