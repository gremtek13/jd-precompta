-- LES ÉCRITURES DE LA SORTIE D'UNE IMMOBILISATION (conception 63, § 8 et § 9 ; SORTIE-Q9 (A) : au FEC dès la sortie, sous des
-- rôles neufs). Migration PRÉPARÉE n° 30, pas appliquée : elle vient APRÈS `sorties_d_immobilisations` (n° 26), qu'elle lit. Le
-- module qu'elle vérifie : src/lib/ecrituresDeLaSortie.ts (drapeau `ECRITURES_DES_SORTIES_PREVUES`, baissé). L'essai :
-- supabase/essais/ecrituresDesSorties.sql. Le récit : HISTORIQUE.md, « 04/12/2026 — LES ÉCRITURES DE LA SORTIE D'UNE IMMOBILISATION ».
--
-- CE QU'ELLE FAIT :
--   1. trois rôles au catalogue (`roles_comptables`), au plan de chaque dossier par défaut, dans la numérotation du règlement ANC
--      n° 2022-06 (PCG, commentaire de la classe 2 ; recueil ANC du 1er janvier 2025, p. 530) : la valeur comptable des
--      immobilisations cédées (657000), le produit de leur cession (757000), la créance sur cession (462000) ;
--   2. `ecritures_brouillon.sortie_id` : la SOURCE de l'écriture d'une sortie (en cascade depuis la sortie, retirée avec elle tant
--      que l'exercice n'est pas validé — la garde de la sortie refuse sinon), sans autre source d'hier, une contrainte par PAIRE
--      avec chaque source neuve déjà là, la citation tenue dans son dossier (une garde, après la porte d'accès de la table), et
--      ses lignes RÉSERVÉES à `ecrire_sortie_d_immobilisation` (06/12/2026, sur le modèle de G5 et d'EL2) : aucune ne s'insère, ne
--      se retire ni ne change autrement — la restauration du super-administrateur insère, la suppression du dossier et le retrait
--      de la sortie emportent, la validation numérote ; sans quoi une ligne posée par l'API après la validation de l'exercice de
--      sa sortie, datée de l'exercice suivant, ne serait jugée ni par la fonction, ni par le filet de la validation, ni par ses
--      préalables ;
--   3. `ecrire_sortie_d_immobilisation(sortie, écritures)` : le cabinet du dossier seul ; recompose en centimes entiers le
--      complément de dotation jusqu'à la veille, la sortie de l'actif (28… au débit, la valeur nette au 657, la valeur d'origine au
--      crédit du compte du bien) et le prix (un retrait face à l'exploitant ; en engagement, face au 462 ; en trésorerie, rien : le
--      crédit du relevé l'apportera), le compare en multiensemble à ce que l'application propose, puis remplace l'écriture ;
--   4. `ecrire_dotation_amortissement` remplacée, depuis son corps en production (empreinte vérifiée en tête) : l'année de la
--      sortie et celles qui suivent, la dotation du 31 décembre est nulle (celle déjà écrite peut encore se retirer). Le reste du
--      corps au caractère près.
-- CE QU'ELLE NE FAIT PAS (le branchement, après elle) : la lecture des rôles au plan dans l'application, le FEC, la piste d'audit,
-- la validation (la demande des cinq clés), la sauvegarde, une garde sur `immobilisations` (l'acquisition déplacée après la sortie).
--
-- ELLE SE COLLE : la cascade et les deux fonctions retirent des lignes (`delete`), et l'outil d'application attend alors une
-- confirmation qui n'arrive pas. Aucune barre oblique inverse. Le retour (supabase/preparees/retour/) se refuse tant qu'une écriture
-- de sortie existe ou qu'un plan règle un des trois rôles.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_f text;
  v_sources text;
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'sortie_id'
               and not a.attisdropped)
     or to_regprocedure('public.ecrire_sortie_d_immobilisation(uuid, jsonb)') is not null
     or to_regprocedure('public.garder_lignes_de_la_sortie()') is not null
     or exists (select 1 from public.roles_comptables r
                 where r.role in ('valeur_des_immobilisations_cedees', 'produits_des_cessions', 'creances_sur_cessions')) then
    raise exception 'La migration ecritures_des_sorties est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.sorties_d_immobilisations') is null
     or to_regprocedure('public.garder_sorties_d_immobilisations()') is null then
    raise exception 'ecritures_des_sorties : la sortie d''une immobilisation (migration sorties_d_immobilisations, n° 26) manque : l''appliquer d''abord.';
  end if;
  if to_regprocedure('public.admin_du_dossier(uuid)') is null or to_regclass('public.a_nouveaux') is null
     or to_regclass('public.natures_immobilisation') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.dossiers'::regclass and a.attname = 'mode_comptable'
                     and not a.attisdropped)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.ecritures_brouillon'::regclass
                     and t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal) then
    raise exception 'ecritures_des_sorties : une table, une colonne, une fonction ou la porte d''accès du brouillon qu''elle suppose manque : relire la base.';
  end if;
  -- Les sources du brouillon : celles d'hier, que sa contrainte « sans autre source » nomme, plus les colonnes neuves sœurs (EL2 et
  -- MCB5g en production, INV2, LIA2 et AFF2 préparées), présentes ou non, qui reçoivent leur exclusion au § 2 (07/12/2026, comme
  -- elles). Toute autre clé étrangère du brouillon, que cette migration ne nomme pas, la refuse : la relire.
  select string_agg(a.attname, ',' order by a.attname collate "C") into v_sources
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
   where c.conrelid = 'public.ecritures_brouillon'::regclass and c.contype = 'f'
     and a.attname not in ('affectation_id', 'ecriture_libre_id', 'operation_inventaire_id', 'ouverture_compte_bancaire_id', 'stock_de_cloture_id');
  if v_sources is distinct from
     'cotisation_id,declaration_tva_id,dossier_id,encaissement_id,facture_id,immobilisation_id,ligne_bancaire_id,operation_caisse_id,piece_id,vehicule_id' then
    raise exception 'ecritures_des_sorties : les sources du brouillon ne sont plus celles que cette migration nomme (%) : sa contrainte « sans autre source » doit recevoir la nouvelle — relire la migration avant de l''appliquer.', v_sources;
  end if;
  -- Les fonctions dont elle tire ses comptes et ses centimes, et celle qu'elle remplace : au corps sur lequel elle a été écrite.
  select string_agg(p.proname || '=' || md5(replace(p.prosrc, chr(13), '')), ',' order by p.proname) into v_f
    from pg_catalog.pg_proc p
   where p.oid in (to_regprocedure('public.amortissement_cumule_continue_centimes(numeric, integer, date, numeric, date, integer)'),
                   to_regprocedure('public.compte_amortissement(text)'), to_regprocedure('public.compte_du_role(uuid, text)'),
                   to_regprocedure('public.rang_360(date)'));
  if v_f is distinct from 'amortissement_cumule_continue_centimes=e9a17d10854f9bd927c6277fc2ddf4dd,compte_amortissement=de265454d31226a29357dac2f9daf07f,compte_du_role=6108ab75d148aa2800484b89bb112c70,rang_360=e62533d72b410f34c08012800de4e8ed' then
    raise exception 'ecritures_des_sorties : une fonction qu''elle appelle n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.ecrire_dotation_amortissement(uuid, integer, jsonb)')) is distinct from '003224434bcfa6fe945b16da31eecc0f' then
    raise exception 'ecritures_des_sorties : ecrire_dotation_amortissement n''a plus le corps sur lequel cette migration a été écrite : rien n''est remplacé.';
  end if;
  if exists (select 1 from public.roles_comptables r where r.ordre in (700, 710, 720))
     or exists (select 1 from public.roles_comptables r cross join unnest(r.racines) as u(racine)
                 where left('657', length(u.racine)) = u.racine or left('757', length(u.racine)) = u.racine
                    or left('462', length(u.racine)) = u.racine or left(u.racine, 3) in ('657', '757', '462')) then
    raise exception 'Le catalogue des rôles porte déjà le rang 700, 710 ou 720, ou une racine qui commence ou prolonge 657, 757 ou 462 : le relire avant d''y poser les rôles de la sortie.';
  end if;
end
$garde$;

-- ══ 1. Les rôles de la sortie, au catalogue (ligne 43) ══
-- La numérotation du PCG en vigueur : « Le montant net en résultant est porté au débit du compte 657 […]. Simultanément, le compte
-- 757 […] est crédité par le débit du compte 462 "Créances sur cessions d'immobilisations" pour le prix de cession. »
insert into public.roles_comptables (role, racines, compte_defaut, libelle_defaut, prefixe_auxiliaire_defaut, ordre)
values ('valeur_des_immobilisations_cedees', array['657'], '657000', 'Valeurs comptables des immobilisations incorporelles et corporelles cédées', null, 700),
       ('produits_des_cessions', array['757'], '757000', 'Produits des cessions d''immobilisations incorporelles et corporelles', null, 710),
       ('creances_sur_cessions', array['462'], '462000', 'Créances sur cessions d''immobilisations', null, 720);

-- ══ 2. La source du brouillon ══
-- En cascade depuis la sortie : la retirer (tant que son exercice n'est pas validé, sa garde le tient) retire son écriture proposée ;
-- une ligne validée, les déclencheurs de l'exercice figé la gardent.
alter table public.ecritures_brouillon add column sortie_id uuid
  constraint ecritures_brouillon_sortie references public.sorties_d_immobilisations (id) on delete cascade;
create index ecritures_brouillon_sortie_id_idx on public.ecritures_brouillon (sortie_id) where sortie_id is not null;
-- Une ligne qui cite une sortie ne cite aucune source d'hier : cette seule contrainte suffit, celles d'hier n'ont pas à le savoir.
alter table public.ecritures_brouillon add constraint ecritures_brouillon_sortie_sans_autre_source check (
  sortie_id is null or num_nonnulls(piece_id, ligne_bancaire_id, immobilisation_id, vehicule_id, declaration_tva_id,
    cotisation_id, encaissement_id, facture_id, operation_caisse_id) = 0);
-- Les sources neuves sœurs en production (EL2, MCB5g) : leur paire, en clair.
alter table public.ecritures_brouillon add constraint ecritures_brouillon_libre_hors_des_sorties
  check (ecriture_libre_id is null or sortie_id is null);
alter table public.ecritures_brouillon add constraint ecritures_brouillon_sortie_hors_de_l_ouverture
  check (sortie_id is null or ouverture_compte_bancaire_id is null);
-- Celles qui sont préparées (INV2, LIA2, AFF2) : la paire, si l'autre colonne est déjà là, au nom que l'autre migration poserait.
do $autres_sources$
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'operation_inventaire_id' and not a.attisdropped) then
    execute 'alter table public.ecritures_brouillon add constraint ecritures_brouillon_inventaire_hors_des_sorties '
      || 'check (operation_inventaire_id is null or sortie_id is null)';
  end if;
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'stock_de_cloture_id' and not a.attisdropped) then
    execute 'alter table public.ecritures_brouillon add constraint ecritures_brouillon_stock_hors_des_sorties '
      || 'check (stock_de_cloture_id is null or sortie_id is null)';
  end if;
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'affectation_id' and not a.attisdropped) then
    execute 'alter table public.ecritures_brouillon add constraint ecritures_brouillon_affectation_hors_des_sorties '
      || 'check (affectation_id is null or sortie_id is null)';
  end if;
end
$autres_sources$;
comment on column public.ecritures_brouillon.sortie_id is
  'SORTIE3 (conception 63, § 8) : la sortie d''une immobilisation dont cette ligne est l''écriture (complément de dotation jusqu''à la veille, sortie de l''actif, prix), datée du jour de la sortie, écrite par ecrire_sortie_d_immobilisation seule, sans autre source.';

-- La citation tenue dans son dossier (CATDOS-Q1) : une ligne ne cite qu'une sortie de son dossier, pour tout auteur. La garde ne lit
-- que la sortie citée ; aucun rôle de session ne l'exécute ; la porte d'accès du brouillon (`_acces_avant_les_gardes`) la précède.
create function public.garder_sortie_citee_par_une_ecriture() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.sorties_d_immobilisations s where s.id = new.sortie_id and s.dossier_id = new.dossier_id) then
    raise exception 'Une écriture ne cite qu''une sortie de son dossier.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger ecritures_brouillon_tient_sa_citation_sortie before insert or update of sortie_id, dossier_id on public.ecritures_brouillon
  for each row when (new.sortie_id is not null) execute function public.garder_sortie_citee_par_une_ecriture();
revoke execute on function public.garder_sortie_citee_par_une_ecriture() from public, anon, authenticated;

-- Les lignes d'une sortie RÉSERVÉES à la fonction qui les écrit (06/12/2026), sur le modèle de G5 (`garder_lignes_de_la_vente_facturee`)
-- et d'EL2 (`garder_ecriture_libre_du_brouillon`) : `ecrire_sortie_d_immobilisation` pose le réglage LOCAL `jd.ecriture_sortie` à
-- l'identifiant de la sortie autour de son retrait et de son insertion, et le remet à vide ; une ligne qui cite une sortie ne
-- s'insère, ne se retire ni ne change sans lui. Ce que l'API ne fait donc plus : poser, après la validation de l'exercice d'une
-- sortie, une ligne qui la cite datée de l'exercice suivant, que la fonction aurait refusée (son écriture validée) et que ni le
-- filet de la validation (`sorties_a_la_validation`) ni ses préalables (src/lib/sortiesDeLaValidation.ts) ne jugent : l'exercice
-- de la sortie est validé, ils le sautent. Trois passages, qui ne refusent rien d'autre :
--   - la restauration du super-administrateur INSÈRE (les lignes reviennent avec la sortie, avant elle la table des sorties) ;
--   - la suppression du dossier, et le retrait de la sortie (la cascade de `sortie_id`, que la garde de la sortie a jugé : elle
--     refuse le retrait d'une sortie d'un exercice validé), RETIRENT : la sortie, ou le dossier, n'est déjà plus en base ;
--   - la validation pose ses quatorze colonnes : le `when` de la modification les retire de sa comparaison, comme G5.
-- Les déclencheurs portent leur `when` : une ligne qui ne cite aucune sortie n'appelle pas la fonction. Aucun rôle de session
-- ne l'exécute ; la porte d'accès du brouillon (`_acces_avant_les_gardes`) la précède à l'insertion et à la modification.
create function public.garder_lignes_de_la_sortie() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reglage text := coalesce(current_setting('jd.ecriture_sortie', true), '');
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.dossiers d where d.id = old.dossier_id)
       or not exists (select 1 from public.sorties_d_immobilisations s where s.id = old.sortie_id) then
      return old;
    end if;
    if v_reglage is distinct from old.sortie_id::text then
      raise exception 'L''écriture d''une sortie ne se retire que par la fonction qui l''écrit, ou avec sa sortie.' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if v_reglage is distinct from new.sortie_id::text and not public.is_super_admin() then
      raise exception 'L''écriture d''une sortie ne se passe que par la fonction qui l''écrit.' using errcode = '42501';
    end if;
    return new;
  end if;
  if (old.sortie_id is not null and v_reglage is distinct from old.sortie_id::text)
     or (new.sortie_id is not null and v_reglage is distinct from new.sortie_id::text) then
    raise exception 'L''écriture d''une sortie ne se modifie que par la fonction qui l''écrit.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger ecritures_brouillon_sortie_lignes before insert on public.ecritures_brouillon
  for each row when (new.sortie_id is not null) execute function public.garder_lignes_de_la_sortie();
create trigger ecritures_brouillon_sortie_lignes_retrait before delete on public.ecritures_brouillon
  for each row when (old.sortie_id is not null) execute function public.garder_lignes_de_la_sortie();
create trigger ecritures_brouillon_sortie_lignes_modification before update on public.ecritures_brouillon
  for each row
  when ((old.sortie_id is not null or new.sortie_id is not null)
        and (to_jsonb(new) - array['statut', 'valide_le', 'journal_code', 'numero_ecriture', 'piece_ref', 'piece_date', 'compte_lib',
                                   'comp_aux_num', 'comp_aux_lib', 'date_reglement', 'mode_reglement', 'nature_operation',
                                   'poste_rattache', 'identification_client'])
            is distinct from (to_jsonb(old) - array['statut', 'valide_le', 'journal_code', 'numero_ecriture', 'piece_ref',
                                                   'piece_date', 'compte_lib', 'comp_aux_num', 'comp_aux_lib',
                                                   'date_reglement', 'mode_reglement', 'nature_operation',
                                                   'poste_rattache', 'identification_client']))
  execute function public.garder_lignes_de_la_sortie();
revoke execute on function public.garder_lignes_de_la_sortie() from public, anon, authenticated;

-- ══ 3. La dotation du 31 décembre s'arrête à l'année de la sortie ══
create or replace function public.ecrire_dotation_amortissement(
  p_immobilisation_id uuid,
  p_annee integer,
  p_ecritures jsonb
) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_immo public.immobilisations%rowtype;
  v_date date;
  v_ouverture date;
  v_montant numeric;
  v_compte_immobilisation text;
  v_compte_amortissement text;
  v_compte_dotations text;
  v_conforme boolean;
  v_nb integer;
  v_debit numeric;
  v_credit numeric;
  v_sortie date;
begin
  select * into v_immo from public.immobilisations where id = p_immobilisation_id for update;
  if not found or not admin_du_dossier(v_immo.dossier_id) then
    raise exception 'Accès refusé à ce bien.' using errcode = '42501';
  end if;
  if p_annee is null then
    raise exception 'L''exercice de la dotation manque.' using errcode = '22023';
  end if;
  -- L'exercice en cours s'écrit dès aujourd'hui, au 31 décembre ; un exercice à venir, pas encore. L'année
  -- se lit à Paris, comme dans l'application, sans quoi la nuit du 1er janvier les ferait diverger.
  if p_annee > extract(year from (now() at time zone 'Europe/Paris'))::integer then
    raise exception 'La dotation d''un exercice à venir ne s''écrit pas encore.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_ecritures) is distinct from 'array' then
    raise exception 'L''écriture proposée est incomplète.' using errcode = '22023';
  end if;
  v_date := make_date(p_annee, 12, 31);
  if exists (
    select 1 from public.ecritures_brouillon
    where immobilisation_id = p_immobilisation_id and date = v_date and statut <> 'proposee'
  ) then
    raise exception 'La dotation % de ce bien est validée : elle ne se remplace plus.', p_annee using errcode = '23514';
  end if;

  -- Avant l'ouverture du dossier (ses à-nouveaux), l'amortissement est déjà dans les soldes repris : la
  -- dotation de cet exercice ne s'écrit pas ici. Elle peut encore s'y RETIRER, si elle y avait été écrite
  -- avant la reprise.
  select min(date) into v_ouverture from public.a_nouveaux where dossier_id = v_immo.dossier_id;
  -- LA SORTIE DU BIEN (migration ecritures_des_sorties, conception 63, § 8) : l'année de sa sortie, la dotation est dans l'écriture
  -- de la sortie, arrêtée à la veille (`ecrire_sortie_d_immobilisation`) ; les années qui suivent, le bien n'est plus au registre.
  select s.date_sortie into v_sortie from public.sorties_d_immobilisations s where s.immobilisation_id = p_immobilisation_id;
  if v_ouverture is not null and v_date < v_ouverture then
    if jsonb_array_length(p_ecritures) > 0 then
      raise exception 'L''exercice % précède l''ouverture du dossier : sa dotation est déjà dans les à-nouveaux.', p_annee
        using errcode = '22023';
    end if;
    v_montant := 0;
  -- Le cumul repris d'un bien (EXP58-Q5) est celui de l'ancien tableau au 31 décembre qui précède l'année de l'ouverture :
  -- daté d'un autre jour, ou dans un dossier sans ouverture, il n'est le départ d'aucun plan, et rien ne s'écrit sur lui — il
  -- se corrige dans la fiche du bien. Une dotation déjà écrite peut encore se RETIRER.
  elsif v_immo.cumul_repris_au is not null
        and (v_ouverture is null or v_immo.cumul_repris_au <> make_date(extract(year from v_ouverture)::integer - 1, 12, 31)) then
    if jsonb_array_length(p_ecritures) > 0 then
      if v_ouverture is null then
        raise exception 'Le cumul repris de ce bien, au %, suppose un dossier ouvert par une balance reprise : ce dossier n''en a pas.',
          to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      raise exception 'Le cumul repris de ce bien est daté du % : l''ouverture du dossier, le %, en demande un au %.',
        to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY'), to_char(v_ouverture, 'DD/MM/YYYY'),
        to_char(make_date(extract(year from v_ouverture)::integer - 1, 12, 31), 'DD/MM/YYYY') using errcode = '22023';
    end if;
    v_montant := 0;
  elsif v_sortie is not null and extract(year from v_sortie)::integer <= p_annee then
    if jsonb_array_length(p_ecritures) > 0 then
      raise exception 'Ce bien sort du registre le % : sa dotation % est dans l''écriture de sa sortie, arrêtée à la veille.',
        to_char(v_sortie, 'DD/MM/YYYY'), p_annee using errcode = '22023';
    end if;
    v_montant := 0;
  else
    -- Le plan continué depuis le cumul repris ; sans lui, le calcul d'hier.
    v_montant := public.dotation_amortissement_continue(v_immo.valeur, v_immo.duree_annees,
      coalesce(v_immo.date_mise_en_service, v_immo.date_acquisition), v_immo.cumul_repris, v_immo.cumul_repris_au, p_annee);
  end if;

  if v_montant > 0 then
    if v_immo.nature_id is null then
      raise exception 'Choisissez la nature de ce bien : c''est elle qui donne son compte d''amortissement.'
        using errcode = '22023';
    end if;
    select compte_immobilisation into v_compte_immobilisation
      from public.natures_immobilisation where id = v_immo.nature_id;
    if v_compte_immobilisation is null then
      raise exception 'La nature de ce bien est introuvable.' using errcode = '22023';
    end if;
    v_compte_amortissement := public.compte_amortissement(v_compte_immobilisation);
  end if;

  -- Le plan du dossier (ligne 43) se lit sous son verrou PARTAGÉ — la clé de `cle_validation`, que l'appelant
  -- n'exécute pas — : un changement du plan (étape PC4) et cet appel ne se croisent pas.
  perform pg_advisory_xact_lock_shared(hashtextextended('jd.validation_exercice:' || v_immo.dossier_id::text, 0));
  v_compte_dotations := public.compte_du_role(v_immo.dossier_id, 'dotations_amortissements');

  -- L'écriture attendue, comparée en MULTIENSEMBLE : autant de lignes, et chacune des attendues présente. Une
  -- dotation nulle n'en attend aucune — l'appel retire alors celle qui aurait été écrite.
  with attendues as (
    select a.compte, a.sens, a.montant from (values
      (v_compte_dotations, 'debit', v_montant),
      (v_compte_amortissement, 'credit', v_montant)
    ) as a(compte, sens, montant)
    where a.montant > 0
  ), recues as (
    select e->>'compte' as compte, e->>'sens' as sens, (e->>'montant')::numeric as montant
    from jsonb_array_elements(p_ecritures) as e
  )
  select (select count(*) from recues) = (select count(*) from attendues)
     and not exists (select compte, sens, montant from attendues except all select compte, sens, montant from recues)
    into v_conforme;
  if not coalesce(v_conforme, false) then
    raise exception 'L''écriture proposée ne correspond pas à la dotation % de ce bien.', p_annee using errcode = '22023';
  end if;

  delete from public.ecritures_brouillon where immobilisation_id = p_immobilisation_id and date = v_date;

  insert into public.ecritures_brouillon (dossier_id, piece_id, ligne_bancaire_id, immobilisation_id, date, compte,
                                          libelle, montant, sens, statut)
  select v_immo.dossier_id, null, null, p_immobilisation_id, v_date, e->>'compte', coalesce(e->>'libelle', ''),
         (e->>'montant')::numeric, e->>'sens', 'proposee'
  from jsonb_array_elements(p_ecritures) as e;
  get diagnostics v_nb = row_count;

  select coalesce(sum(montant) filter (where sens = 'debit'), 0),
         coalesce(sum(montant) filter (where sens = 'credit'), 0)
    into v_debit, v_credit
  from public.ecritures_brouillon where immobilisation_id = p_immobilisation_id and date = v_date;
  if v_debit <> v_credit then
    raise exception 'Écriture déséquilibrée : % au débit, % au crédit.', v_debit, v_credit using errcode = '23514';
  end if;

  return v_nb;
end;
$$;

-- ══ 4. L'écriture de la sortie ══
create function public.ecrire_sortie_d_immobilisation(
  p_sortie_id uuid,
  p_ecritures jsonb
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dossier uuid;
  v_sortie public.sorties_d_immobilisations%rowtype;
  v_immo public.immobilisations%rowtype;
  v_mode text;
  v_ouverture date;
  v_annee integer;
  v_reste integer;
  v_attendue boolean := true;
  v_valeur bigint;
  v_pratiques bigint;
  v_au_debut bigint;
  v_prix bigint;
  v_mise_en_service date;
  v_compte_immobilisation text;
  v_compte_amortissement text;
  v_compte_dotations text;
  v_compte_cedees text;
  v_compte_produits text;
  v_compte_contrepartie text;
  v_conforme boolean;
  v_nb integer;
  v_debit numeric;
  v_credit numeric;
begin
  -- L'accès d'abord, sur le seul dossier de la sortie : le cabinet qui suit le dossier (aucune branche client). Une sortie
  -- introuvable et celle d'un autre cabinet se disent de même.
  select s.dossier_id into v_dossier from public.sorties_d_immobilisations s where s.id = p_sortie_id;
  if v_dossier is null or not public.admin_du_dossier(v_dossier) then
    raise exception 'Accès refusé à cette sortie.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_ecritures) is distinct from 'array' then
    raise exception 'L''écriture proposée est incomplète.' using errcode = '22023';
  end if;
  -- Le verrou PARTAGÉ de la validation (la clé de `cle_validation`) : ni la validation de l'exercice ni un changement du plan (PC4)
  -- ne se croisent avec cet appel. Puis la sortie et son bien, verrouillés.
  perform pg_advisory_xact_lock_shared(hashtextextended('jd.validation_exercice:' || v_dossier::text, 0));
  select * into v_sortie from public.sorties_d_immobilisations where id = p_sortie_id for update;
  select * into v_immo from public.immobilisations where id = v_sortie.immobilisation_id for update;
  if v_immo.dossier_id is distinct from v_dossier then
    raise exception 'Accès refusé à cette sortie.' using errcode = '42501';
  end if;
  select d.mode_comptable into v_mode from public.dossiers d where d.id = v_dossier;
  v_annee := extract(year from v_sortie.date_sortie)::integer;

  -- Une sortie à venir ne s'écrit pas encore ; le jour se lit à Paris, comme dans l'application.
  if v_sortie.date_sortie > (now() at time zone 'Europe/Paris')::date then
    raise exception 'La sortie du % ne s''écrit pas avant son jour.', to_char(v_sortie.date_sortie, 'DD/MM/YYYY') using errcode = '22023';
  end if;
  if exists (select 1 from public.ecritures_brouillon e where e.sortie_id = p_sortie_id and e.statut <> 'proposee') then
    raise exception 'L''écriture de cette sortie est validée : elle ne se remplace plus.' using errcode = '23514';
  end if;
  -- La dotation du 31 décembre de l'année de la sortie, et de toute année qui suit, ne s'écrit plus (`ecrire_dotation_amortissement`) :
  -- celle qui l'a été avant la sortie se retire d'abord, sans quoi l'année compterait deux dotations.
  select min(extract(year from e.date)::integer) into v_reste from public.ecritures_brouillon e
   where e.immobilisation_id = v_immo.id and e.date >= make_date(v_annee, 12, 31);
  if v_reste is not null then
    raise exception 'La dotation % de ce bien est encore écrite : retirez-la d''abord, l''écriture de la sortie porte la dotation jusqu''à la veille.', v_reste
      using errcode = '23514';
  end if;

  -- Avant l'ouverture du dossier, la sortie est dans les à-nouveaux : rien ne s'écrit (une écriture déjà là se RETIRE). Un cumul
  -- repris qui n'est le départ d'aucun plan : rien non plus. Les deux règles de `ecrire_dotation_amortissement`, à ses mots.
  select min(date) into v_ouverture from public.a_nouveaux where dossier_id = v_dossier;
  if v_ouverture is not null and v_sortie.date_sortie < v_ouverture then
    if jsonb_array_length(p_ecritures) > 0 then
      raise exception 'La sortie du % précède l''ouverture du dossier : elle est déjà dans les à-nouveaux.',
        to_char(v_sortie.date_sortie, 'DD/MM/YYYY') using errcode = '22023';
    end if;
    v_attendue := false;
  elsif v_immo.cumul_repris_au is not null
        and (v_ouverture is null or v_immo.cumul_repris_au <> make_date(extract(year from v_ouverture)::integer - 1, 12, 31)) then
    if jsonb_array_length(p_ecritures) > 0 then
      if v_ouverture is null then
        raise exception 'Le cumul repris de ce bien, au %, suppose un dossier ouvert par une balance reprise : ce dossier n''en a pas.',
          to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      raise exception 'Le cumul repris de ce bien est daté du % : l''ouverture du dossier, le %, en demande un au %.',
        to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY'), to_char(v_ouverture, 'DD/MM/YYYY'),
        to_char(make_date(extract(year from v_ouverture)::integer - 1, 12, 31), 'DD/MM/YYYY') using errcode = '22023';
    end if;
    v_attendue := false;
  end if;

  if v_attendue then
    if v_immo.nature_id is null then
      raise exception 'Choisissez la nature de ce bien : c''est elle qui donne ses comptes.' using errcode = '22023';
    end if;
    select n.compte_immobilisation into v_compte_immobilisation from public.natures_immobilisation n where n.id = v_immo.nature_id;
    if v_compte_immobilisation is null then
      raise exception 'La nature de ce bien est introuvable.' using errcode = '22023';
    end if;
    v_compte_amortissement := public.compte_amortissement(v_compte_immobilisation);
    v_compte_dotations := public.compte_du_role(v_dossier, 'dotations_amortissements');
    v_compte_cedees := public.compte_du_role(v_dossier, 'valeur_des_immobilisations_cedees');
    v_compte_produits := public.compte_du_role(v_dossier, 'produits_des_cessions');
    v_compte_contrepartie := case
      when v_sortie.nature = 'retrait' then public.compte_du_role(v_dossier, 'exploitant')
      when v_mode = 'engagement' then public.compte_du_role(v_dossier, 'creances_sur_cessions')
    end;
    -- En centimes : la valeur d'origine ; les amortissements pratiqués jusqu'à la VEILLE de la sortie et au 31 décembre qui la
    -- précède, par le moteur du registre (30/360, le cumul repris compris) ; le prix.
    v_mise_en_service := coalesce(v_immo.date_mise_en_service, v_immo.date_acquisition);
    v_valeur := round(v_immo.valeur * 100)::bigint;
    v_pratiques := public.amortissement_cumule_continue_centimes(v_immo.valeur, v_immo.duree_annees, v_mise_en_service,
      v_immo.cumul_repris, v_immo.cumul_repris_au, public.rang_360(v_sortie.date_sortie) - 1);
    v_au_debut := public.amortissement_cumule_continue_centimes(v_immo.valeur, v_immo.duree_annees, v_mise_en_service,
      v_immo.cumul_repris, v_immo.cumul_repris_au, public.rang_360(make_date(v_annee - 1, 12, 31)));
    v_prix := round(v_sortie.prix * 100)::bigint;
  end if;

  -- L'écriture attendue, recomposée en centimes entiers et comparée en MULTIENSEMBLE à celle que l'application propose : autant de
  -- lignes, et chacune des attendues présente. Aucune ligne nulle ; le bien entier (la quote-part ne joue que dans la 2035).
  with attendues as (
    select a.compte, a.sens, a.centimes::numeric / 100 as montant from (values
      (v_compte_dotations, 'debit', v_pratiques - v_au_debut),
      (v_compte_amortissement, 'credit', v_pratiques - v_au_debut),
      (v_compte_amortissement, 'debit', v_pratiques),
      (v_compte_cedees, 'debit', v_valeur - v_pratiques),
      (v_compte_immobilisation, 'credit', v_valeur),
      (v_compte_contrepartie, 'debit', v_prix),
      (v_compte_produits, 'credit', case when v_compte_contrepartie is null then 0 else v_prix end)
    ) as a(compte, sens, centimes)
    where v_attendue and a.compte is not null and a.centimes > 0
  ), recues as (
    select e->>'compte' as compte, e->>'sens' as sens, (e->>'montant')::numeric as montant
    from jsonb_array_elements(p_ecritures) as e
  )
  select (select count(*) from recues) = (select count(*) from attendues)
     and not exists (select compte, sens, montant from attendues except all select compte, sens, montant from recues)
    into v_conforme;
  if not coalesce(v_conforme, false) then
    raise exception 'L''écriture proposée ne correspond pas à la sortie de ce bien.' using errcode = '22023';
  end if;

  -- Les lignes d'une sortie sont réservées à cette fonction (`garder_lignes_de_la_sortie`) : le réglage local, le temps du
  -- remplacement seulement.
  perform set_config('jd.ecriture_sortie', p_sortie_id::text, true);
  delete from public.ecritures_brouillon where sortie_id = p_sortie_id;
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, sortie_id)
  select v_dossier, v_sortie.date_sortie, e->>'compte', coalesce(e->>'libelle', ''), (e->>'montant')::numeric, e->>'sens', 'proposee',
         p_sortie_id
  from jsonb_array_elements(p_ecritures) as e;
  get diagnostics v_nb = row_count;
  perform set_config('jd.ecriture_sortie', '', true);

  select coalesce(sum(montant) filter (where sens = 'debit'), 0), coalesce(sum(montant) filter (where sens = 'credit'), 0)
    into v_debit, v_credit
  from public.ecritures_brouillon where sortie_id = p_sortie_id;
  if v_debit <> v_credit then
    raise exception 'Écriture déséquilibrée : % au débit, % au crédit.', v_debit, v_credit using errcode = '23514';
  end if;
  return v_nb;
end;
$$;

comment on function public.ecrire_sortie_d_immobilisation(uuid, jsonb) is
  'SORTIE3 (conception 63, § 8) : écrit l''écriture de la sortie d''une immobilisation (le cabinet du dossier seul), recomposée en centimes entiers et comparée en multiensemble à celle que l''application propose : le complément de dotation jusqu''à la veille, la sortie de l''actif (657), le prix (757 face à l''exploitant pour un retrait, au 462 en engagement, rien en trésorerie). Une liste vide la retire quand rien n''est attendu. Rend le nombre de lignes.';
comment on function public.garder_sortie_citee_par_une_ecriture() is
  'SORTIE3 : une ligne du brouillon ne cite qu''une sortie de son dossier (CATDOS-Q1). Aucun rôle de session ne l''exécute.';
comment on function public.garder_lignes_de_la_sortie() is
  'SORTIE3 (06/12/2026) : une ligne du brouillon qui cite une sortie ne s''insère, ne se retire ni ne change que par ecrire_sortie_d_immobilisation (le réglage local jd.ecriture_sortie) ; la restauration du super-administrateur insère, la suppression du dossier et le retrait de la sortie emportent, la validation numérote. Aucun rôle de session ne l''exécute.';

-- ══ 5. Les droits d'exécution ══
revoke execute on function public.ecrire_sortie_d_immobilisation(uuid, jsonb) from public, anon;
grant execute on function public.ecrire_sortie_d_immobilisation(uuid, jsonb) to authenticated;
