-- LE RETOUR de la migration `transmission_d_ailleurs_introuvable` (ODA-Q1 (A) ; supabase/preparees/
-- 20261201110000_transmission_d_ailleurs_introuvable.sql, préparée le 01/12/2026). Il remet `abandonner_transmission` au
-- corps de production d'avant elle, à l'octet — celui de `ventes_du_client` (10/10/2026, `ef3d14ae…`) — et son commentaire
-- d'avant (celui d'`abandon_d_une_transmission`, 08/10/2026) : la transmission se lit et se verrouille de nouveau avant le
-- droit, et une transmission d'un dossier que l'appelant ne gère pas répond « Accès refusé à ce dossier. » (42501). Rien ne
-- se détruit, aucune donnée : une fonction se remplace, ses droits gardés. PAR L'OUTIL, comme la migration. Aucun drapeau à
-- baisser : l'écran ne dit rien que la règle de la base décide. Après lui : la signature d'avant la migration
-- (`signature.sql`), les essais sous la règle d'hier (objetsDAilleurs.sql compte de nouveau la faute connue ODA-Q1 ;
-- abandonTransmission.sql 2 et 3, ventesClient.sql 33 et 34, le refus d'accès), les trois contrôles.
-- Ni barre oblique inverse, ni retour chariot.
do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.abandonner_transmission(uuid)')) is distinct from '490a58e297560205a2167cac30343c1e' then
    raise exception 'La migration transmission_d_ailleurs_introuvable n''est pas en base, ou la fonction a changé depuis : rien à défaire ici.';
  end if;
end
$garde$;

create or replace function public.abandonner_transmission(p_transmission_id uuid)
returns public.transmissions_factures
language plpgsql
security definer
set search_path = public
as $$
declare
  v_transmission public.transmissions_factures;
begin
  select * into v_transmission from public.transmissions_factures t where t.id = p_transmission_id for update;
  if not found then
    raise exception 'Transmission introuvable.' using errcode = 'P0002';
  end if;
  if not public.gere_les_ventes(v_transmission.dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if v_transmission.etat <> 'envoi' then
    raise exception 'Seule une transmission dont l''issue est inconnue s''abandonne (celle-ci est « % »).', v_transmission.etat
      using errcode = '22023';
  end if;
  if v_transmission.cree_le > now() - interval '15 minutes' then
    raise exception 'Une transmission ne s''abandonne qu''un quart d''heure après son départ : la plateforme la reçoit peut-être encore.'
      using errcode = '22023';
  end if;
  update public.transmissions_factures
     set etat = 'echec',
         detail = case when public.admin_du_dossier(v_transmission.dossier_id)
                    then 'Abandonnée par le cabinet, qui a vérifié que la plateforme ne l''a pas reçue : la facture peut repartir.'
                    else 'Abandonnée par le client, qui a vérifié que la plateforme ne l''a pas reçue : la facture peut repartir.'
                  end
   where id = p_transmission_id
  returning * into v_transmission;
  return v_transmission;
end
$$;

comment on function public.abandonner_transmission(uuid) is
  'Passe en échec une transmission restée « envoi » (issue inconnue) depuis plus d''un quart d''heure, pour un membre du cabinet du dossier qui a vérifié sur la plateforme que la facture ne l''a pas atteinte : la facture peut alors repartir.';

do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.abandonner_transmission(uuid)')) is distinct from 'ef3d14aea99a07be17c6c8535ff52e3b' then
    raise exception 'Le corps rendu de public.abandonner_transmission(uuid) n''est pas celui de la production d''avant la migration.';
  end if;
  if (select count(*) from pg_proc p
       where p.oid = to_regprocedure('public.abandonner_transmission(uuid)')
         and p.prosecdef and p.proconfig = array['search_path=public']
         and not has_function_privilege('anon', p.oid, 'execute')
         and has_function_privilege('authenticated', p.oid, 'execute')
         and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
         and obj_description(p.oid, 'pg_proc') not like '%ODA-Q1%') <> 1 then
    raise exception 'La fonction public.abandonner_transmission(uuid) n''a plus la sécurité, le chemin, les droits ou le commentaire d''avant la migration.';
  end if;
end
$fin$;
