-- UN JOUR DE FORFAIT SE FACTURE UNE SEULE FOIS POUR TOUTE LA CHAÎNE DES VERSIONS D'UNE LETTRE (ligne 47, LM7 ; LM7R-Q1 (A),
-- tranchée par le cabinet le 29/11/2026, à la recommandation) — PRÉPARÉE, PAS APPLIQUÉE. Après `honoraires_factures` (LM7,
-- en production depuis le 12/11/2026) et `honoraires_restaures_avant_la_designation` (HR-Q1, en production depuis le
-- 29/11/2026 sous la version 20261129101029), dont elle remplace la garde des liens, et elle seule. Le récit : HISTORIQUE.md,
-- « 29/11/2026 — LM7R-Q1 ET LM7R-Q2 ».
--
-- LE DÉFAUT, ÉTABLI À LA LECTURE (relecture adverse du 28/11/2026) ET CONSTATÉ SUR UNE RÉPLIQUE PORTÉE À 267. La garde ne
-- comparait, d'une version à l'autre de la même lettre (un avenant), que les forfaits de MÊME PÉRIODICITÉ : une lettre qui
-- facture avril en mensuel, puis son avenant trimestriel d'effet au 1er avril (rétroactif, ou la facturation était à échoir),
-- et le deuxième trimestre de l'avenant se facturait — ses jours d'avril l'étaient deux fois. Une ligne de forfait n'a pas
-- d'identité d'une version à l'autre : la périodicité n'en était pas une.
--
-- CE QU'ELLE FAIT. La garde, au corps de production à l'octet près (vérifié par son empreinte, plus bas), moins une
-- condition : d'une autre version de la même lettre, TOUT forfait ACTIF (sa facture n'est pas créditée en entier) qui couvre
-- un jour de la période bloque, quelle que soit sa périodicité. Le reste ne bouge pas : la même ligne de la même lettre ; une
-- tâche, sa période et son livrable (sauf « autre ») ; deux lignes d'une MÊME version restent indépendantes ; l'avoir qui
-- crédite en entier la facture d'avant rend les jours à facturer. Le resserrement ne retient que des jours qu'une version a
-- facturés hors de sa vigueur — à échoir avant un avenant, ou sous un avenant rétroactif —, qui demandent de toute façon un
-- avoir : la carte « À facturer » dit « déjà facturée » jusqu'à l'avoir total, et l'attention de LM7R-Q2 nomme la facture et
-- ses jours après la fin. `facturer_honoraires` n'est pas touchée : elle passe par la garde quand ses liens se posent (23514,
-- tout se défait). Les liens déjà écrits ne se rejugent pas (une garde d'insertion).
--
-- ÉCARTÉS : garder la règle d'hier et seulement dire la double facturation (LM7R-Q1 (B)) ; ne rien changer (C) ; donner aux
-- lignes de forfait une identité d'une version à l'autre (la lettre figée ne la porte pas, et LM4 la fige).
--
-- SOURCES. Aucune règle légale nouvelle : les honoraires restent ceux que les lettres figent (décret n° 2012-432, art. 158),
-- et une même prestation ne se facture qu'une fois (CGI, art. 289 ; ann. II, art. 242 nonies A, la période de la prestation).
--
-- PAR L'OUTIL (`apply_migration`) : rien ne se détruit ni ne se supprime — une fonction se remplace par `create or replace`,
-- ses droits et son déclencheur gardés. Son retour : supabase/preparees/retour/20261129120100_retour_un_jour_de_forfait_
-- pour_toute_la_chaine.sql (le corps de HR-Q1). Son essai : supabase/essais/honorairesDeLaChaine.sql (réplique seulement) ;
-- puis honorairesFactures.sql, honorairesRestaures.sql, depotDesHonoraires.sql et rls.sql (les blocs HF et HD).
-- L'application la suit par `UN_JOUR_POUR_TOUTE_LA_CHAINE_EN_BASE` (src/lib/honorairesAFacturer.ts), baissé : l'écran tient
-- déjà la règle neuve, plus strict que la base ; le drapeau se lève quand ce fichier entre dans supabase/schema/.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if to_regclass('public.honoraires_factures') is null or to_regprocedure('public.garder_honoraires_factures()') is null
     or to_regprocedure('public.racine_de_la_lettre(uuid)') is null
     or to_regprocedure('public.facture_creditee_en_entier(uuid)') is null then
    raise exception 'Les factures d''honoraires (LM7) ne sont pas en base : cette migration les suppose.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.garder_honoraires_factures()'::regprocedure) = '55c6c5f76b737f9d84d896043390b095' then
    raise exception 'La garde des honoraires compare déjà tout forfait de la chaîne : la migration a déjà été appliquée.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.garder_honoraires_factures()'::regprocedure) is distinct from '4163f6b990755e54af3d917b52739be9' then
    raise exception 'garder_honoraires_factures n''est pas le corps de HR-Q1 (honoraires_restaures_avant_la_designation) : appliquer HR-Q1 d''abord, ou refaire cette migration sur le corps en production.';
  end if;
end
$garde$;

-- ══ 1. La garde des liens d'honoraires (LM7, HR-Q1, LM7R-Q1) ══════════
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

-- ══ 2. La garde de fin : le corps posé est celui de cette migration ══════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.garder_honoraires_factures()'::regprocedure) is distinct from '55c6c5f76b737f9d84d896043390b095' then
    raise exception 'La garde des honoraires posée n''est pas celle de cette migration.';
  end if;
end
$fin$;
