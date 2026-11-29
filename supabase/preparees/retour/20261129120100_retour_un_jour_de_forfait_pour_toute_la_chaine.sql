-- LE RETOUR de la migration `un_jour_de_forfait_pour_toute_la_chaine` (supabase/schema/20261129140202_…, préparée le
-- 29/11/2026, en production depuis le même jour, 268 ; ligne 47, LM7R-Q1 (A)). Il remet la garde des liens d'honoraires au corps de HR-Q1 : d'une version à l'autre
-- de la même lettre, seuls les forfaits de même périodicité se comparent de nouveau. Rien ne se détruit : une fonction se
-- remplace. Par l'outil. L'écran garde la règle neuve, plus strict que la base (baisser d'abord
-- `UN_JOUR_POUR_TOUTE_LA_CHAINE_EN_BASE`, src/lib/honorairesAFacturer.ts) ; les liens posés sous la migration restent.
do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.garder_honoraires_factures()')) is distinct from '55c6c5f76b737f9d84d896043390b095' then
    raise exception 'La migration un_jour_de_forfait_pour_toute_la_chaine n''est pas en base, ou sa garde a changé depuis : rien à défaire ici.';
  end if;
end
$garde$;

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
                           and case v_ligne ->> 'forme'
                                 when 'forfait' then (l.honoraires -> (h.ligne - 1)) ->> 'periodicite' = v_ligne ->> 'periodicite'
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

do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.garder_honoraires_factures()'::regprocedure) is distinct from '4163f6b990755e54af3d917b52739be9' then
    raise exception 'Le retour n''a pas rendu le corps de HR-Q1.';
  end if;
end
$fin$;
