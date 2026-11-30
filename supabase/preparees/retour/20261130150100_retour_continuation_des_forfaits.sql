-- LE RETOUR de la migration `continuation_des_forfaits` (supabase/preparees/20261130150000_…, préparée le 30/11/2026 ;
-- ligne 47, LM7RR-Q1 (A)). Il remet la garde des liens d'honoraires au corps de 268 (`un_jour_de_forfait_pour_toute_la_chaine` :
-- d'une version à l'autre de la même lettre, tout forfait se compare de nouveau) et la forme des honoraires à celle de LM4,
-- puis retire le déclencheur et les deux fonctions qu'elle a posés. À COLLER : il retire des objets. Baisser d'abord
-- `CONTINUATION_DES_FORFAITS_PREVUE` (src/lib/lettresDeMission.ts) : l'avenant n'offre plus le choix, et « À facturer »
-- compare de nouveau tout forfait. Il SE REFUSE tant qu'une lettre déclare une continuation : la contrainte de LM4 la
-- refuserait à sa prochaine écriture (sa réponse, son retrait), et la retirer de ses honoraires changerait une lettre figée
-- et son empreinte. Les liens posés sous la migration restent.
do $garde$
begin
  if to_regprocedure('public.forfaits_relies(uuid, integer, uuid, integer)') is null
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = to_regprocedure('public.garder_honoraires_factures()')) is distinct from '346c5b3d7990e9f14a1f601587745046'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = to_regprocedure('public.honoraires_valides(jsonb)')) is distinct from 'c6b85fdfe375466c80b3aa7af03ce84a' then
    raise exception 'La migration continuation_des_forfaits n''est pas en base, ou ses corps ont changé depuis : rien à défaire ici.';
  end if;
  if exists (select 1 from public.lettres_de_mission l, jsonb_array_elements(l.honoraires) e
              where jsonb_typeof(e) = 'object' and e ? 'continue') then
    raise exception 'Une lettre de mission déclare ce que l''un de ses forfaits continue : le retour se refuse (la forme de LM4 la refuserait à sa prochaine écriture).';
  end if;
end
$garde$;

-- ══ 1. La garde des liens, au corps de 268 ══════════
create or replace function public.garder_honoraires_factures() returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_lettre public.lettres_de_mission;
  v_ligne jsonb;
  v_facture public.factures_emises;
  v_racine uuid;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.dossiers d where d.id = old.dossier_id)
       or not exists (select 1 from public.factures_emises f where f.id = old.facture_id) then
      return old;
    end if;
    raise exception 'Le lien d''une facture d''honoraires ne se retire pas : il part avec son brouillon, et un avoir qui crédite la facture en entier rend sa période à facturer.'
      using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'Le lien d''une facture d''honoraires ne se modifie pas.' using errcode = '23514';
  end if;

  select l.* into v_lettre from public.lettres_de_mission l where l.id = new.lettre_id;
  if not found or v_lettre.dossier_id <> new.dossier_id
     or (not exists (select 1 from public.cabinets c where c.dossier_du_cabinet = new.dossier_id)
         -- HR-Q1 : la restauration du super-administrateur réinsère les liens d'un dossier du cabinet que la base d'arrivée
         -- ne désigne pas encore (la désignation n'est d'aucune sauvegarde : le chef la pose après) ; tout autre auteur, non.
         and not public.is_super_admin()) then
    raise exception 'Une facture d''honoraires se lie, dans le dossier du cabinet, à une lettre de mission de ce dossier.'
      using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('jd.honoraires_factures:' || new.dossier_id::text || ':'
                                                 || coalesce(v_lettre.dossier_client_id::text, '-'), 0));
  if v_lettre.acceptee_le is null then
    raise exception 'Une lettre de mission se facture une fois acceptée.' using errcode = '23514';
  end if;
  v_ligne := v_lettre.honoraires -> (new.ligne - 1);
  if v_ligne is null or coalesce(v_ligne ->> 'forme', '') not in ('forfait', 'tache') then
    raise exception 'La ligne d''honoraires est introuvable dans la lettre, ou se facture au temps passé (LM9).' using errcode = '23514';
  end if;
  if v_ligne ->> 'forme' = 'forfait'
     and not public.periode_de_forfait_valide(v_ligne ->> 'periodicite', new.periode_debut, new.periode_fin) then
    raise exception 'Une période de forfait tient dans un mois, un trimestre ou une année civils, selon sa périodicité.' using errcode = '23514';
  end if;
  select f.* into v_facture from public.factures_emises f where f.id = new.facture_id for share;
  if not found or v_facture.dossier_id <> new.dossier_id or v_facture.type <> 'facture' or v_facture.acompte
     or v_facture.statut not in ('brouillon', 'validee', 'importee') then
    raise exception 'Une facture d''honoraires est une facture du dossier du cabinet, ni un avoir ni un acompte.' using errcode = '23514';
  end if;
  if exists (select 1 from public.honoraires_factures h join public.lettres_de_mission l on l.id = h.lettre_id
              where h.facture_id = new.facture_id and l.dossier_client_id is distinct from v_lettre.dossier_client_id) then
    raise exception 'Une facture d''honoraires s''adresse à un seul client.' using errcode = '23514';
  end if;
  if not public.facture_creditee_en_entier(new.facture_id) then
    v_racine := public.racine_de_la_lettre(new.lettre_id);
    if exists (select 1 from public.honoraires_factures h
                 join public.lettres_de_mission l on l.id = h.lettre_id
                where h.dossier_id = new.dossier_id and h.id is distinct from new.id
                  -- Un forfait : un jour ne se facture qu'une fois (deux périodes qui se recouvrent) ; une tâche : sa période.
                  and case when v_ligne ->> 'forme' = 'forfait'
                           then h.periode_debut <= new.periode_fin and new.periode_debut <= h.periode_fin
                           else h.periode_debut = new.periode_debut and h.periode_fin = new.periode_fin end
                  and l.dossier_client_id is not distinct from v_lettre.dossier_client_id
                  and ((h.lettre_id = new.lettre_id and h.ligne = new.ligne)
                       or (h.lettre_id <> new.lettre_id and public.racine_de_la_lettre(h.lettre_id) = v_racine
                           and (l.honoraires -> (h.ligne - 1)) ->> 'forme' = v_ligne ->> 'forme'
                           -- Un forfait : tout forfait d'une autre version, quelle que soit sa périodicité (LM7R-Q1 (A)).
                           and case v_ligne ->> 'forme'
                                 when 'forfait' then true
                                 else (l.honoraires -> (h.ligne - 1)) ->> 'livrable' = v_ligne ->> 'livrable'
                                      and v_ligne ->> 'livrable' <> 'autre'
                               end))
                  and not public.facture_creditee_en_entier(h.facture_id)) then
      raise exception 'Cette période est déjà facturée : une facture qui n''est pas créditée en entier la couvre.' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;

-- ══ 2. La forme des honoraires, au corps de LM4 ══════════
create or replace function public.honoraires_valides(p jsonb) returns boolean
language sql immutable set search_path = public
as $$ select case when jsonb_typeof(p) is distinct from 'array' then false
                  else jsonb_array_length(p) <= 50
                       and not exists (select 1 from jsonb_array_elements(p) e
                                        where case when jsonb_typeof(e) <> 'object' then true
                                                   when exists (select 1 from jsonb_object_keys(e) k
                                                                 where k not in ('forme', 'libelle', 'montant_ht', 'periodicite', 'livrable')) then true
                                                   when jsonb_typeof(e -> 'libelle') is distinct from 'string'
                                                        or btrim(e ->> 'libelle', E' \t\n\r') = '' or length(e ->> 'libelle') > 300 then true
                                                   when jsonb_typeof(e -> 'montant_ht') is distinct from 'number' then true
                                                   when (e ->> 'montant_ht')::numeric <= 0 or (e ->> 'montant_ht')::numeric > 999999999.99
                                                        or (e ->> 'montant_ht')::numeric <> round((e ->> 'montant_ht')::numeric, 2) then true
                                                   when jsonb_typeof(e -> 'forme') is distinct from 'string' then true
                                                   when e ->> 'forme' = 'forfait' then
                                                        jsonb_typeof(e -> 'periodicite') is distinct from 'string'
                                                        or (e ->> 'periodicite') not in ('mois', 'trimestre', 'annee') or e ? 'livrable'
                                                   when e ->> 'forme' = 'tache' then
                                                        jsonb_typeof(e -> 'livrable') is distinct from 'string'
                                                        or (e ->> 'livrable') not in ('declaration_2035', 'declaration_tva', 'bilan', 'autre')
                                                        or e ? 'periodicite'
                                                   when e ->> 'forme' = 'temps' then e ? 'periodicite' or e ? 'livrable'
                                                   else true
                                              end)
             end $$;

-- ══ 3. Le déclencheur et les deux fonctions de la migration ══════════
drop trigger lettres_de_mission_suite_des_forfaits on public.lettres_de_mission;
drop function public.garder_continuation_des_forfaits();
drop function public.forfaits_relies(uuid, integer, uuid, integer);

-- ══ 4. La garde de fin : les corps d'avant ══════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.garder_honoraires_factures()'::regprocedure) is distinct from '55c6c5f76b737f9d84d896043390b095'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = 'public.honoraires_valides(jsonb)'::regprocedure) is distinct from '01934c5a721fb0efd5e3fe701e32fa84'
     or to_regprocedure('public.forfaits_relies(uuid, integer, uuid, integer)') is not null
     or to_regprocedure('public.garder_continuation_des_forfaits()') is not null then
    raise exception 'Le retour n''a pas rendu les corps de 268 et de LM4.';
  end if;
end
$fin$;
