-- LE TOTAL D'UNE FACTURE ET LA CHRONOLOGIE DU DOSSIER JUGÉS À LA VALIDATION (FACT2-Q3 et FACT2-Q4, tranchées (A) par le
-- cabinet le 02/12/2026) — PRÉPARÉE, PAS APPLIQUÉE : elle attend l'accord du cabinet. Elle n'ajoute qu'une fonction et un
-- déclencheur ; elle ne touche à aucune donnée, à aucune autre fonction (ni `enregistrer_facture`, ni la garde des
-- factures), à aucune policy.
--
-- INDÉPENDANTE de `montants_et_taux_a_la_validation` (20261202100000) : elle se colle avant, après ou sans elle. Elle ne lit
-- que l'en-tête que la facture porte ; c'est l'autre qui tient cet en-tête égal à la somme des lignes (FACT2-Q1) : sans
-- elle, un appel direct peut encore valider sous un en-tête positif des lignes dont la somme est négative.
--
-- CE QUI SE CORRIGE.
--   FACT2-Q3 (A), « refuser une facture dont le TTC est négatif, à l'écran puis en base » : une FACTURE au total négatif est
--   un avoir qui ne dit pas son nom — elle ne cite aucune facture (CGI, ann. II, art. 242 nonies A, I, 13° : un avoir porte
--   la référence de la facture qu'il rectifie) et compterait en recette négative partout où la facture compte. L'écran la
--   retient déjà (`refusDuTotalNegatif`, src/lib/validationDeLaFacture.ts) ; la base, non : un appel direct à
--   `enregistrer_facture` la valide. Refusée ici pour TOUT auteur, sous les mots mêmes de l'écran. Un avoir n'en est pas
--   jugé (son total est négatif par nature), ni un total nul (une facture gratuite se facture).
--   FACT2-Q4 (A), « refuser une date d'émission antérieure à la plus récente facture validée du dossier, toutes séries
--   confondues, au client « Ventes » seulement » : la garde des factures ne juge la date que dans SA série (même dossier,
--   même préfixe, donc même année : CGI, ann. II, art. 242 nonies A, I, 7°) ; un accès « Ventes » ouvrait donc, en décembre,
--   la série d'une année passée par une facture datée de cette année-là, ou datait la sienne d'avant une facture que le
--   cabinet venait de valider dans la série du mandataire. Ce n'est pas une exigence du CGI (chaque série est continue
--   pour elle-même), c'est la décision du cabinet : depuis l'espace client, rien ne se date d'avant ce qui est déjà validé.
--   Le cabinet (`admin_du_dossier`, le super-administrateur compris) n'est pas jugé ; une session sans compte (le
--   propriétaire, la clé secrète) non plus : la règle vise le client qui porte « Ventes » (`client_du_dossier`), nommé, et
--   non « quiconque n'est pas le cabinet ».
--
-- LA RÈGLE, à la validation (le passage à « validée », quel que soit le chemin ; la restauration, qui INSÈRE des factures
-- validées, et une facture reprise, `importee`, n'y passent pas) :
--   1. une FACTURE dont le TTC est négatif, pour tout auteur (22023, les mots de `REFUS_DU_TOTAL_NEGATIF`) ;
--   2. puis, d'une facture comme d'un avoir validés par un accès « Ventes » qui n'est pas du cabinet, une date d'émission
--      antérieure à celle de la plus récente des factures et des avoirs VALIDÉS du dossier (statut « validée » : une facture
--      reprise de l'ancien logiciel n'en est pas, la garde de la numérotation la juge dans sa série), la plus tardive des
--      dates, puis le plus grand numéro en ordre binaire (22023, les mots que src/lib/signeEtChronologieALaValidation.ts
--      redit). Le même jour se valide.
-- Deux validations concurrentes dans deux séries ne se sérialisent pas (le verrou est celui de la série) : la seconde ne lit
-- pas la première, non encore commise. Le client n'a qu'une série par nature ; la course reste entre lui et le cabinet, au
-- même instant, et rend au pire ce que la base acceptait hier.
--
-- Son déclencheur, `factures_emises_signe_et_chronologie`, suit dans l'ordre des noms la garde des factures, celle des
-- mentions, celle des montants si elle est en base, celle des reprises, la marque d'acompte et la numérotation — les refus
-- d'hier parlent les premiers, la date dans sa série (rang 18) et devant une facture reprise avant la chronologie du
-- dossier — et précède la source de la vente.
--
-- RETOUR : supabase/preparees/retour/20261202160100_retour_signe_et_chronologie_a_la_validation.sql (le déclencheur et sa
-- fonction retirés, rien d'autre).

do $garde$
begin
  if to_regprocedure('public.garder_signe_et_chronologie_a_la_validation()') is not null
     or exists (select 1 from pg_trigger t where t.tgrelid = 'public.factures_emises'::regclass
                 and t.tgname = 'factures_emises_signe_et_chronologie') then
    raise exception 'La migration signe_et_chronologie_a_la_validation est déjà en base (sa fonction ou son déclencheur) : elle ne se rejoue pas.';
  end if;
  if (select count(*) from information_schema.columns c
       where c.table_schema = 'public' and c.table_name = 'factures_emises'
         and c.column_name in ('id', 'dossier_id', 'type', 'statut', 'numero', 'date_emission', 'montant_ttc')) <> 7 then
    raise exception 'La base n''a pas les colonnes des factures que cette migration suppose.';
  end if;
  -- Les deux prédicats qu'elle appelle, sous leur signature (leurs corps changent avec les cases de l'accès : B1).
  if to_regprocedure('public.admin_du_dossier(uuid)') is null
     or to_regprocedure('public.client_du_dossier(uuid,text)') is null then
    raise exception 'admin_du_dossier(uuid) ou client_du_dossier(uuid, text) manque : cette migration les suppose.';
  end if;
  -- La garde des factures (rang 18, la date dans sa série) et celle de la numérotation (la date devant une reprise), qu'elle
  -- suit : ligne, avant la mise à jour, actives.
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.factures_emises'::regclass and t.tgname = 'factures_emises_figees'
                    and t.tgfoid = 'public.garder_factures_validees()'::regprocedure and t.tgenabled = 'O'
                    and (t.tgtype & 1) <> 0 and (t.tgtype & 2) <> 0 and (t.tgtype & 16) <> 0)
     or not exists (select 1 from pg_trigger t
                     where t.tgrelid = 'public.factures_emises'::regclass and t.tgname = 'factures_emises_numerotation'
                       and t.tgfoid = 'public.garder_la_numerotation()'::regprocedure and t.tgenabled = 'O'
                       and (t.tgtype & 1) <> 0 and (t.tgtype & 2) <> 0 and (t.tgtype & 16) <> 0)
     or not exists (select 1 from pg_trigger t
                     where t.tgrelid = 'public.factures_emises'::regclass and t.tgname = 'factures_emises_source_de_la_vente'
                       and t.tgenabled = 'O') then
    raise exception 'La garde des factures, celle de la numérotation et la source de la vente (factures_emises_figees, factures_emises_numerotation, factures_emises_source_de_la_vente) ne sont pas en base telles que cette migration les suppose.';
  end if;
end
$garde$;

create function public.garder_signe_et_chronologie_a_la_validation() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_numero text;
  v_date date;
begin
  -- 1. Une FACTURE au total négatif, pour tout auteur (FACT2-Q3 ; `refusDuTotalNegatif`).
  if new.type = 'facture' and new.montant_ttc < 0 then
    raise exception 'Le total TTC de cette facture est négatif : une facture ne peut pas valoir un montant à rendre. Pour défaire tout ou partie d’une facture déjà validée, établis un avoir qui la cite ; sinon, corrige les lignes.'
      using errcode = '22023';
  end if;
  -- 2. La chronologie du dossier, toutes séries confondues, pour un accès « Ventes » qui n'est pas du cabinet (FACT2-Q4).
  if not public.admin_du_dossier(new.dossier_id) and public.client_du_dossier(new.dossier_id, 'ventes') then
    select f.numero, f.date_emission into v_numero, v_date
      from public.factures_emises f
     where f.dossier_id = new.dossier_id and f.id <> new.id and f.statut = 'validee'
     order by f.date_emission desc, f.numero collate "C" desc
     limit 1;
    if new.date_emission < v_date then
      raise exception 'La date d''émission, le %, précède celle de % (le %), la plus récente des factures et des avoirs validés du dossier, toutes séries confondues : depuis l''espace client, rien ne se date d''avant ce qui est déjà validé. Une date du % ou d''après se valide.',
        to_char(new.date_emission, 'DD/MM/YYYY'), v_numero, to_char(v_date, 'DD/MM/YYYY'), to_char(v_date, 'DD/MM/YYYY')
        using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;

create trigger factures_emises_signe_et_chronologie
  before update on public.factures_emises
  for each row
  when (new.statut = 'validee' and old.statut is distinct from 'validee')
  execute function public.garder_signe_et_chronologie_a_la_validation();

revoke execute on function public.garder_signe_et_chronologie_a_la_validation() from public, anon, authenticated;

comment on function public.garder_signe_et_chronologie_a_la_validation() is
  'FACT2-Q3 et FACT2-Q4 (02/12/2026) : la validation d''une facture au TTC négatif se refuse, pour tout auteur (les mots de refusDuTotalNegatif) ; puis, pour un accès « Ventes » qui n''est pas du cabinet, celle d''une facture ou d''un avoir daté d''avant la plus récente des factures et des avoirs validés du dossier, toutes séries confondues. En 22023.';
comment on trigger factures_emises_signe_et_chronologie on public.factures_emises is
  'FACT2-Q3 et FACT2-Q4 : suit la garde des factures, des mentions, des montants, des reprises, la marque d''acompte et la numérotation (dans l''ordre des noms), précède la source de la vente ; ne juge que le passage à « validée ».';

-- La garde de fin : le déclencheur posé, à sa place dans l'ordre des noms, sa fonction fermée.
do $fin$
declare
  v_noms text[];
  v_i integer;
begin
  select array_agg(t.tgname::text order by t.tgname::text collate "C") into v_noms
    from pg_trigger t
   where t.tgrelid = 'public.factures_emises'::regclass and not t.tgisinternal and t.tgenabled = 'O'
     and (t.tgtype & 1) <> 0 and (t.tgtype & 2) <> 0 and (t.tgtype & 16) <> 0;
  v_i := array_position(v_noms, 'factures_emises_signe_et_chronologie');
  if v_i is null
     or v_i <= array_position(v_noms, 'factures_emises_numerotation')
     or v_i >= array_position(v_noms, 'factures_emises_source_de_la_vente')
     or not exists (select 1 from pg_trigger t
                     where t.tgrelid = 'public.factures_emises'::regclass and t.tgname = 'factures_emises_signe_et_chronologie'
                       and t.tgfoid = 'public.garder_signe_et_chronologie_a_la_validation()'::regprocedure
                       and (t.tgtype & 4) = 0 and (t.tgtype & 8) = 0)
     or has_function_privilege('authenticated', 'public.garder_signe_et_chronologie_a_la_validation()', 'execute')
     or has_function_privilege('anon', 'public.garder_signe_et_chronologie_a_la_validation()', 'execute') then
    raise exception 'Le déclencheur factures_emises_signe_et_chronologie n''est pas posé tel que cette migration le veut : la transaction s''annule.';
  end if;
end
$fin$;
