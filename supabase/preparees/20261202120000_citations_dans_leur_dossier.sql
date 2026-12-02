-- CATDOS-Q1 — CE QU'UNE LIGNE D'UN DOSSIER CITE EST DE SON DOSSIER : la catégorie d'une pièce, d'un mouvement ou d'un tiers ; la
-- nature d'un bien ; l'échéance de cotisation d'un document ou d'un mouvement ; la déclaration de TVA d'un mouvement ou d'une
-- écriture (le contrôle de la sécurité de la base à 277 migrations, 02/12/2026). PRÉPARÉE le 02/12/2026 (la catégorie seule,
-- `categorie_dans_son_dossier`), ÉTENDUE le même jour sur la réponse (B) du cabinet à CATDOS-Q1 et RENOMMÉE, PAS APPLIQUÉE.
-- Le récit : HISTORIQUE.md, « 02/12/2026 — LE CONTRÔLE DE LA SÉCURITÉ DE LA BASE À 277 » et « 02/12/2026 — CATDOS-Q1 (B) » ;
-- l'essai : supabase/essais/citationsDansLeurDossier.sql (EN ATTENTE sans elle) ; le retour :
-- supabase/preparees/retour/20261202120100_retour_citations_dans_leur_dossier.sql.
--
-- SOURCES. La règle des dossiers de l'application (CLAUDE.md, « RLS multi-cabinets » : toute ligne d'un dossier se juge par son
-- dossier ; « `dossier_id` NULLABLE sur `categories` et `natures_immobilisation` » : une ligne à dossier nul est commune à tous
-- les cabinets) ; la même règle déjà tenue par les policies de `ventilations_bancaires` et de `regles_affectation_bancaire` (une
-- catégorie commune, ou du dossier de la ligne) ; DOCF-Q1-B (`sous_dossier_dans_son_dossier`), A8Q5-Q4, SECU4-Q1 : la même forme
-- côté citant ; SECU4-Q2 (`ni_piece_ni_document_ne_change_de_dossier`) et PC7 (`garder_categorie_du_dossier`) : la même forme
-- côté cité. PostgreSQL 17 : CREATE TRIGGER (des déclencheurs BEFORE d'un même évènement tirent dans l'ordre de leur nom ; la
-- clause WHEN ; les arguments d'un déclencheur, TG_ARGV) ; « Triggers on Data Changes » (un déclencheur BEFORE tire avant le
-- WITH CHECK de la policy, d'où la porte d'accès) ; « Transaction Isolation », Read Committed.
--
-- LE CAS, PROUVÉ SUR UNE COPIE DE LA RÉPLIQUE À 277 PAR IMPERSONATION. Ces huit colonnes ne sont liées que par une clé étrangère
-- simple : la base vérifie que la ligne citée existe, pas qu'elle est commune ou du dossier du citant. Le membre d'équipe d'essai,
-- affecté à `test` seul, a posé dans `test`, une ligne acceptée chaque fois, ce qui appartient à un AUTRE dossier du cabinet,
-- qu'il ne lit pas : la catégorie propre de celui-ci sur une pièce, sur un mouvement et dans une règle de tiers ; sa nature
-- d'immobilisation sur un bien (à l'insertion comme à la mise à jour) ; son échéance de cotisation sur un document et sur un
-- mouvement ; sa déclaration de TVA sur un mouvement et sur une écriture du brouillon insérée directement. Le CLIENT de `test`
-- dépose un document rattaché à l'échéance de cotisation de l'autre dossier (sa policy d'insertion ne regarde que le dossier du
-- document). Les policies de `ventilations_bancaires` et de `regles_affectation_bancaire` refusent, elles, une catégorie
-- d'ailleurs (42501). Ce qui s'ensuit : la 2035, les amortissements et les écritures de `test` prennent le compte, le poste ou la
-- durée d'une ligne d'ailleurs — que le membre lit « sans » (la RLS la lui cache) et que le chef, qui lit les deux dossiers,
-- compte : deux chiffres pour un même dossier ; le dossier propriétaire ne supprime plus sa ligne (la clé étrangère, NO ACTION,
-- la retient), ou la perd en silence (l'échéance d'un document, SET NULL). Il y faut l'identifiant d'une ligne d'ailleurs, que la
-- RLS ne donne pas : un écran resté sur la liste d'un autre dossier (la famille des « courses ») suffit, d'où la règle en base pour
-- tout auteur. Côté cité, rien n'empêchait non plus une nature, une échéance ou une déclaration de changer de dossier sous ce qui
-- la cite (un compte qui administre les deux dossiers).
--
-- CE QU'ELLE POSE, rien d'autre :
--   1. `garder_citation_dans_son_dossier`, une garde `security definer` (son chemin fixé, exécutable par aucun rôle de session),
--      sur huit couples (table, colonne) que nomme l'argument de chaque déclencheur — l'insertion, ou la mise à jour de la colonne
--      ou du dossier, d'une ligne qui cite : la catégorie (`pieces`, `lignes_bancaires`, `tiers_categories`) ou la nature
--      (`immobilisations`) est commune ou du dossier de la ligne ; l'échéance (`documents_divers.attached_to_cotisation_id`,
--      `lignes_bancaires.cotisation_id`) ou la déclaration (`lignes_bancaires.declaration_tva_id`,
--      `ecritures_brouillon.declaration_tva_id`) est du dossier de la ligne. Un refus ne dit rien de la ligne citée et ne
--      distingue pas celle d'un autre dossier d'un identifiant inconnu : la garde tire avant la clé étrangère.
--   2. `garder_dossier_d_un_objet_cite`, une garde qui ne lit rien (ni `security definer`, ni porte à lui poser) : une nature
--      d'immobilisation ne change pas de dossier, ni ne devient commune ou propre ; une échéance de cotisation, une déclaration
--      de TVA ne changent pas de dossier. Le côté catégorie est déjà tenu par PC7 (`garder_categorie_du_dossier`).
--   3. La porte d'accès sur `tiers_categories`, EN CLAIR (la règle de `porteDevantLesGardes.test.ts`) : la garde neuve y est la
--      première garde `security definer` ; les cinq autres tables citantes portent déjà la porte (GARDES-Q1).
--   4. Onze déclencheurs BEFORE : huit citants (`pieces_verifie_sa_citation_categorie`, `lignes_bancaires_tient_sa_citation_categorie`,
--      `lignes_bancaires_tient_sa_citation_cotisation`, `lignes_bancaires_tient_sa_citation_declaration`,
--      `tiers_categories_tient_sa_citation_categorie`, `immobilisations_tient_sa_citation_nature`,
--      `documents_divers_tient_sa_citation_cotisation`, `ecritures_brouillon_tient_sa_citation_declaration`) et trois cités
--      (`natures_immobilisation_vers_un_autre_dossier`, `cotisations_declarees_vers_un_autre_dossier`, `declarations_tva_vers_un_autre_dossier`).
--      Sur `pieces` et `documents_divers`, la garde de SECU4-Q2 (`…_vers_un_autre_dossier`) reste la dernière des BEFORE ; sur
--      les trois tables citées, la garde neuve se nomme de même et tire la dernière, après les gardes qui disent pourquoi une
--      ligne ne change pas (l'exercice validé, le paiement depuis le compte personnel : leurs mots d'hier restent).
--      Les citants se nomment `<table>_tient_sa_citation_<objet>`, la forme de CATDOS2-Q1, pour tirer APRÈS les gardes d'hier de
--      leur table (l'exercice validé, le compte bancaire, la caisse, le bien figé…), dont les refus gardent ainsi leurs mots
--      (REPET5-Q1, 02/12/2026 : nommés `…_a_<objet>_de_leur_dossier`, ils tiraient les premiers après la porte) ; sur `pieces`,
--      `…_verifie_sa_citation_categorie`, seul nom qui se range après `pieces_vente_d_un_dossier_bascule` et avant la garde de
--      SECU4-Q2. Sur `ecritures_brouillon`, la famille de G5 (`ecritures_brouillon_vente_facturee…`) reste la dernière.
--
-- LE RELEVÉ. La garde de tête refuse de s'appliquer tant qu'une ligne cite ce qui appartient à un autre dossier : un tel état se
-- relève et se corrige d'abord (relevé de zéro ligne fautive, comme CFCS-Q1 et DOCF-Q1-B). Le refus dit les huit comptes, jamais
-- une ligne.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, colonne, contrainte, policy ni donnée ; aucune fonction d'hier ; le socle. Les clés
-- étrangères simples restent. Une ligne qui ne cite rien, une mise à jour qui ne change ni la citation ni le dossier, passent sans
-- lecture (la clause WHEN, la liste `update of`). Les fonctions `security definer` qui posent une citation (le relevé, la caisse,
-- `rapprocher_declaration_tva`, `ecrire_liquidation_tva`, `rapprocher_cotisation`) passent la garde comme tout auteur, sur des
-- lignes de leur dossier. La restauration réinsère les lignes citées d'un dossier avant ce qui les cite (la clé étrangère l'impose
-- déjà), sous l'identifiant d'origine du dossier : elle passe la garde, et n'en change jamais le dossier.
-- `ventilations_bancaires`, `regles_affectation_bancaire` et `operations_caisse` gardent leur règle d'hier ;
-- `ecritures_brouillon.cotisation_id` est déjà refusé à tout auteur direct (la garde du paiement personnel, 42501).
--
-- COMMENT ELLE S'APPLIQUE : aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction
-- remplacée — PAR L'OUTIL. Indépendante des autres migrations préparées : aucune ne pose ces fonctions ni ces déclencheurs.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_pieces bigint;
  v_mouvements_categorie bigint;
  v_mouvements_cotisation bigint;
  v_mouvements_declaration bigint;
  v_tiers bigint;
  v_biens bigint;
  v_documents bigint;
  v_ecritures bigint;
begin
  if to_regprocedure('public.garder_citation_dans_son_dossier()') is not null
     or to_regprocedure('public.garder_dossier_d_un_objet_cite()') is not null
     or to_regprocedure('public.garder_categorie_dans_son_dossier()') is not null
     or exists (select 1 from pg_catalog.pg_trigger t
                 where t.tgname in ('pieces_verifie_sa_citation_categorie', 'lignes_bancaires_tient_sa_citation_categorie',
                                    'lignes_bancaires_tient_sa_citation_cotisation', 'lignes_bancaires_tient_sa_citation_declaration',
                                    'tiers_categories_tient_sa_citation_categorie', 'immobilisations_tient_sa_citation_nature',
                                    'documents_divers_tient_sa_citation_cotisation', 'ecritures_brouillon_tient_sa_citation_declaration',
                                    'natures_immobilisation_vers_un_autre_dossier', 'cotisations_declarees_vers_un_autre_dossier',
                                    'declarations_tva_vers_un_autre_dossier')
                   and not t.tgisinternal) then
    raise exception 'CATDOS-Q1 : la garde des citations est déjà en base : cette migration ne se rejoue pas.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public'
         and (table_name, column_name) in (('pieces', 'categorie_id'), ('pieces', 'dossier_id'),
                                           ('lignes_bancaires', 'categorie_id'), ('lignes_bancaires', 'cotisation_id'),
                                           ('lignes_bancaires', 'declaration_tva_id'), ('lignes_bancaires', 'dossier_id'),
                                           ('tiers_categories', 'categorie_id'), ('tiers_categories', 'dossier_id'),
                                           ('immobilisations', 'nature_id'), ('immobilisations', 'dossier_id'),
                                           ('documents_divers', 'attached_to_cotisation_id'), ('documents_divers', 'dossier_id'),
                                           ('ecritures_brouillon', 'declaration_tva_id'), ('ecritures_brouillon', 'dossier_id'),
                                           ('categories', 'id'), ('categories', 'dossier_id'),
                                           ('natures_immobilisation', 'id'), ('natures_immobilisation', 'dossier_id'),
                                           ('cotisations_declarees', 'id'), ('cotisations_declarees', 'dossier_id'),
                                           ('declarations_tva', 'id'), ('declarations_tva', 'dossier_id'))) <> 22 then
    raise exception 'CATDOS-Q1 : une colonne que la garde lit manque (les six tables citantes, les quatre tables citées).';
  end if;
  -- La porte d'accès (GARDES-Q1, en production depuis le 15/11/2026) : sa fonction, et ses déclencheurs sur les cinq tables
  -- citantes qui la portent ; `tiers_categories` la reçoit ici, et ne la porte pas encore.
  if to_regprocedure('public.acces_avant_les_gardes()') is null
     or (select count(*) from pg_catalog.pg_trigger t
          where t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal
            and t.tgrelid in ('public.pieces'::regclass, 'public.lignes_bancaires'::regclass, 'public.immobilisations'::regclass,
                              'public.documents_divers'::regclass, 'public.ecritures_brouillon'::regclass)) <> 5
     or exists (select 1 from pg_catalog.pg_trigger t
                 where t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal
                   and t.tgrelid = 'public.tiers_categories'::regclass) then
    raise exception 'CATDOS-Q1 : la porte d''accès n''est pas dans l''état attendu (sur les cinq tables citantes, pas encore sur tiers_categories).';
  end if;
  -- Aucune ligne ne cite ce qui appartient à un autre dossier (le relevé de zéro ligne fautive).
  select count(*) into v_pieces from public.pieces p join public.categories c on c.id = p.categorie_id
   where c.dossier_id is not null and c.dossier_id is distinct from p.dossier_id;
  select count(*) into v_mouvements_categorie from public.lignes_bancaires l join public.categories c on c.id = l.categorie_id
   where c.dossier_id is not null and c.dossier_id is distinct from l.dossier_id;
  select count(*) into v_mouvements_cotisation from public.lignes_bancaires l join public.cotisations_declarees c on c.id = l.cotisation_id
   where c.dossier_id is distinct from l.dossier_id;
  select count(*) into v_mouvements_declaration from public.lignes_bancaires l join public.declarations_tva d on d.id = l.declaration_tva_id
   where d.dossier_id is distinct from l.dossier_id;
  select count(*) into v_tiers from public.tiers_categories t join public.categories c on c.id = t.categorie_id
   where c.dossier_id is not null and c.dossier_id is distinct from t.dossier_id;
  select count(*) into v_biens from public.immobilisations i join public.natures_immobilisation n on n.id = i.nature_id
   where n.dossier_id is not null and n.dossier_id is distinct from i.dossier_id;
  select count(*) into v_documents from public.documents_divers d join public.cotisations_declarees c on c.id = d.attached_to_cotisation_id
   where c.dossier_id is distinct from d.dossier_id;
  select count(*) into v_ecritures from public.ecritures_brouillon e join public.declarations_tva d on d.id = e.declaration_tva_id
   where d.dossier_id is distinct from e.dossier_id;
  if v_pieces + v_mouvements_categorie + v_mouvements_cotisation + v_mouvements_declaration + v_tiers + v_biens + v_documents + v_ecritures > 0 then
    raise exception 'CATDOS-Q1 : des lignes citent ce qui appartient à un autre dossier — catégorie : % pièce(s), % mouvement(s), % règle(s) de tiers ; nature : % bien(s) ; échéance de cotisation : % mouvement(s), % document(s) ; déclaration de TVA : % mouvement(s), % écriture(s). Les relever et les corriger avant d''appliquer cette migration.',
      v_pieces, v_mouvements_categorie, v_tiers, v_biens, v_mouvements_cotisation, v_documents, v_mouvements_declaration, v_ecritures
      using errcode = '23514';
  end if;
end
$garde$;

-- ══ 1. La garde du citant : ce que la ligne cite est commun, ou de son dossier ══════════
create function public.garder_citation_dans_son_dossier() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- La colonne citante, nommée par le déclencheur (TG_ARGV) : une seule garde pour les huit couples, chacun ses mots.
  v_colonne constant text := tg_argv[0];
  v_cite uuid;
  v_avant uuid;
begin
  if v_colonne = 'categorie_id' then
    v_cite := new.categorie_id;
    if tg_op = 'UPDATE' then v_avant := old.categorie_id; end if;
  elsif v_colonne = 'nature_id' then
    v_cite := new.nature_id;
    if tg_op = 'UPDATE' then v_avant := old.nature_id; end if;
  elsif v_colonne = 'attached_to_cotisation_id' then
    v_cite := new.attached_to_cotisation_id;
    if tg_op = 'UPDATE' then v_avant := old.attached_to_cotisation_id; end if;
  elsif v_colonne = 'cotisation_id' then
    v_cite := new.cotisation_id;
    if tg_op = 'UPDATE' then v_avant := old.cotisation_id; end if;
  elsif v_colonne = 'declaration_tva_id' then
    v_cite := new.declaration_tva_id;
    if tg_op = 'UPDATE' then v_avant := old.declaration_tva_id; end if;
  else
    raise exception 'CATDOS-Q1 : la garde des citations est posée sur une colonne qu''elle ne connaît pas.';
  end if;
  -- Une mise à jour qui ne change ni la citation ni le dossier ne se rejuge pas (la clause WHEN écarte déjà une ligne qui ne
  -- cite rien).
  if tg_op = 'UPDATE' and v_cite is not distinct from v_avant and new.dossier_id is not distinct from old.dossier_id then
    return new;
  end if;
  -- Ce qui est cité, commun (une catégorie, une nature) ou du dossier de la ligne ; il ne change jamais de dossier (PC7, et la
  -- seconde garde ci-dessous). Un identifiant inconnu se refuse sous les mêmes mots : la garde tire avant la clé étrangère, et
  -- ne dit rien de ce qui n'est pas au dossier.
  if v_colonne = 'categorie_id' then
    perform 1 from public.categories c where c.id = v_cite and (c.dossier_id is null or c.dossier_id = new.dossier_id);
  elsif v_colonne = 'nature_id' then
    perform 1 from public.natures_immobilisation n where n.id = v_cite and (n.dossier_id is null or n.dossier_id = new.dossier_id);
  elsif v_colonne = 'declaration_tva_id' then
    perform 1 from public.declarations_tva d where d.id = v_cite and d.dossier_id = new.dossier_id;
  else
    perform 1 from public.cotisations_declarees c where c.id = v_cite and c.dossier_id = new.dossier_id;
  end if;
  if found then
    return new;
  end if;
  if tg_table_name = 'pieces' then
    raise exception 'La catégorie d''une pièce est une catégorie commune ou une catégorie de son dossier.' using errcode = '23514';
  elsif tg_table_name = 'tiers_categories' then
    raise exception 'La catégorie d''un tiers est une catégorie commune ou une catégorie de son dossier.' using errcode = '23514';
  elsif tg_table_name = 'immobilisations' then
    raise exception 'La nature d''un bien est une nature commune ou une nature de son dossier.' using errcode = '23514';
  elsif tg_table_name = 'documents_divers' then
    raise exception 'L''échéance de cotisation d''un document est une échéance de son dossier.' using errcode = '23514';
  elsif tg_table_name = 'ecritures_brouillon' then
    raise exception 'La déclaration de TVA d''une écriture est une déclaration de son dossier.' using errcode = '23514';
  elsif v_colonne = 'categorie_id' then
    raise exception 'La catégorie d''un mouvement est une catégorie commune ou une catégorie de son dossier.' using errcode = '23514';
  elsif v_colonne = 'cotisation_id' then
    raise exception 'L''échéance de cotisation d''un mouvement est une échéance de son dossier.' using errcode = '23514';
  end if;
  raise exception 'La déclaration de TVA d''un mouvement est une déclaration de son dossier.' using errcode = '23514';
end
$$;

comment on function public.garder_citation_dans_son_dossier() is
  'CATDOS-Q1 : ce qu''une ligne cite est commun ou de son dossier (23514) — la catégorie d''une pièce, d''un mouvement ou d''un tiers, la nature d''un bien (commune ou du dossier) ; l''échéance de cotisation d''un document ou d''un mouvement, la déclaration de TVA d''un mouvement ou d''une écriture (du dossier). La colonne en argument du déclencheur ; un identifiant inconnu se refuse sous les mêmes mots.';

revoke all on function public.garder_citation_dans_son_dossier() from public, anon, authenticated, service_role;

-- ══ 2. La garde du cité : il ne change pas de dossier ══════════
create function public.garder_dossier_d_un_objet_cite() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- La clause WHEN : la ligne change de dossier. Rien n'est lu : la règle ne dépend de rien d'autre, et une ligne citée ailleurs
  -- resterait où elle est.
  if tg_table_name = 'natures_immobilisation' then
    raise exception 'Une nature d''immobilisation ne change pas de dossier, ni ne devient commune ou propre à un dossier : ce qui la cite resterait où il est.' using errcode = '23514';
  elsif tg_table_name = 'cotisations_declarees' then
    raise exception 'Une échéance de cotisation reste dans son dossier : elle ne change pas de dossier.' using errcode = '23514';
  end if;
  raise exception 'Une déclaration de TVA reste dans son dossier : elle ne change pas de dossier.' using errcode = '23514';
end
$$;

comment on function public.garder_dossier_d_un_objet_cite() is
  'CATDOS-Q1 : une nature d''immobilisation (natures_immobilisation), une échéance de cotisation (cotisations_declarees) ou une déclaration de TVA (declarations_tva) ne change pas de dossier, pour tout auteur (23514) ; une nature ne devient pas non plus commune ou propre. Ne lit rien.';

revoke all on function public.garder_dossier_d_un_objet_cite() from public, anon, authenticated, service_role;

-- ══ 3. La porte d'accès sur `tiers_categories`, en clair ══════════
create trigger _acces_avant_les_gardes before insert or update on public.tiers_categories for each row execute function public.acces_avant_les_gardes();

-- ══ 4. Les huit déclencheurs du citant ══════════
create trigger pieces_verifie_sa_citation_categorie
  before insert or update of categorie_id, dossier_id on public.pieces
  for each row when (new.categorie_id is not null)
  execute function public.garder_citation_dans_son_dossier('categorie_id');
create trigger lignes_bancaires_tient_sa_citation_categorie
  before insert or update of categorie_id, dossier_id on public.lignes_bancaires
  for each row when (new.categorie_id is not null)
  execute function public.garder_citation_dans_son_dossier('categorie_id');
create trigger lignes_bancaires_tient_sa_citation_cotisation
  before insert or update of cotisation_id, dossier_id on public.lignes_bancaires
  for each row when (new.cotisation_id is not null)
  execute function public.garder_citation_dans_son_dossier('cotisation_id');
create trigger lignes_bancaires_tient_sa_citation_declaration
  before insert or update of declaration_tva_id, dossier_id on public.lignes_bancaires
  for each row when (new.declaration_tva_id is not null)
  execute function public.garder_citation_dans_son_dossier('declaration_tva_id');
create trigger tiers_categories_tient_sa_citation_categorie
  before insert or update of categorie_id, dossier_id on public.tiers_categories
  for each row when (new.categorie_id is not null)
  execute function public.garder_citation_dans_son_dossier('categorie_id');
create trigger immobilisations_tient_sa_citation_nature
  before insert or update of nature_id, dossier_id on public.immobilisations
  for each row when (new.nature_id is not null)
  execute function public.garder_citation_dans_son_dossier('nature_id');
create trigger documents_divers_tient_sa_citation_cotisation
  before insert or update of attached_to_cotisation_id, dossier_id on public.documents_divers
  for each row when (new.attached_to_cotisation_id is not null)
  execute function public.garder_citation_dans_son_dossier('attached_to_cotisation_id');
create trigger ecritures_brouillon_tient_sa_citation_declaration
  before insert or update of declaration_tva_id, dossier_id on public.ecritures_brouillon
  for each row when (new.declaration_tva_id is not null)
  execute function public.garder_citation_dans_son_dossier('declaration_tva_id');

-- ══ 5. Les trois déclencheurs du cité ══════════
create trigger natures_immobilisation_vers_un_autre_dossier
  before update of dossier_id on public.natures_immobilisation
  for each row when (old.dossier_id is distinct from new.dossier_id)
  execute function public.garder_dossier_d_un_objet_cite();
create trigger cotisations_declarees_vers_un_autre_dossier
  before update of dossier_id on public.cotisations_declarees
  for each row when (old.dossier_id is distinct from new.dossier_id)
  execute function public.garder_dossier_d_un_objet_cite();
create trigger declarations_tva_vers_un_autre_dossier
  before update of dossier_id on public.declarations_tva
  for each row when (old.dossier_id is distinct from new.dossier_id)
  execute function public.garder_dossier_d_un_objet_cite();

-- ══ 6. La garde de fin : les corps posés, leurs droits, les déclencheurs ══════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.garder_citation_dans_son_dossier()')) is distinct from '8c214beaac4450a1df0621990d2906f0'
     or (select not p.prosecdef or p.proconfig is distinct from array['search_path=public'] from pg_catalog.pg_proc p
          where p.oid = to_regprocedure('public.garder_citation_dans_son_dossier()'))
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
          where p.oid = to_regprocedure('public.garder_dossier_d_un_objet_cite()')) is distinct from '1d2c0e9c918554400ad7924c8d1e5395'
     or (select p.prosecdef or p.proconfig is distinct from array['search_path=""'] from pg_catalog.pg_proc p
          where p.oid = to_regprocedure('public.garder_dossier_d_un_objet_cite()'))
     or has_function_privilege('anon', 'public.garder_citation_dans_son_dossier()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_citation_dans_son_dossier()', 'execute')
     or has_function_privilege('service_role', 'public.garder_citation_dans_son_dossier()', 'execute')
     or has_function_privilege('anon', 'public.garder_dossier_d_un_objet_cite()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_dossier_d_un_objet_cite()', 'execute')
     or has_function_privilege('service_role', 'public.garder_dossier_d_un_objet_cite()', 'execute') then
    raise exception 'CATDOS-Q1 : les gardes n''ont pas le corps ou les droits de cette migration : rien n''est appliqué.';
  end if;
  if (select count(*) from pg_catalog.pg_trigger t
       where not t.tgisinternal and t.tgenabled = 'O'
         and ((t.tgfoid = to_regprocedure('public.garder_citation_dans_son_dossier()')
               and t.tgrelid in ('public.pieces'::regclass, 'public.lignes_bancaires'::regclass, 'public.tiers_categories'::regclass,
                                 'public.immobilisations'::regclass, 'public.documents_divers'::regclass,
                                 'public.ecritures_brouillon'::regclass))
              or (t.tgfoid = to_regprocedure('public.garder_dossier_d_un_objet_cite()')
                  and t.tgrelid in ('public.natures_immobilisation'::regclass, 'public.cotisations_declarees'::regclass,
                                    'public.declarations_tva'::regclass))
              or (t.tgname = '_acces_avant_les_gardes' and t.tgrelid = 'public.tiers_categories'::regclass))) <> 12 then
    raise exception 'CATDOS-Q1 : les douze déclencheurs ne sont pas ceux de cette migration : rien n''est appliqué.';
  end if;
  -- La garde de SECU4-Q2 reste la dernière des BEFORE de `pieces` et de `documents_divers` (elle tire après ce qui dit ce que la
  -- ligne cite) : aucun déclencheur posé ici ne se nomme après elle.
  if exists (select 1 from pg_catalog.pg_trigger t
              where not t.tgisinternal and t.tgfoid = to_regprocedure('public.garder_citation_dans_son_dossier()')
                and t.tgrelid in ('public.pieces'::regclass, 'public.documents_divers'::regclass)
                and t.tgname collate "C" > (case when t.tgrelid = 'public.pieces'::regclass then 'pieces_vers_un_autre_dossier'
                                                 else 'documents_divers_vers_un_autre_dossier' end) collate "C") then
    raise exception 'CATDOS-Q1 : un déclencheur de cette migration tirerait après la garde du dossier (SECU4-Q2) : rien n''est appliqué.';
  end if;
  -- Le citant tire après toute garde BEFORE d'hier de sa table : seules le suivent la garde du cité (`…_vers_un_autre_dossier`),
  -- les autres citants (`…_tient_sa_citation_…`, `…_verifie_sa_citation_…`) et, sur le brouillon, la famille de G5.
  if exists (select 1 from pg_catalog.pg_trigger t join pg_catalog.pg_trigger u on u.tgrelid = t.tgrelid
              where not t.tgisinternal and t.tgfoid = to_regprocedure('public.garder_citation_dans_son_dossier()')
                and not u.tgisinternal and (u.tgtype & 2) = 2 and u.tgname collate "C" > t.tgname collate "C"
                and u.tgname not like '%vers_un_autre_dossier' and u.tgname not like '%tient_sa_citation_%'
                and u.tgname not like '%verifie_sa_citation_%' and u.tgname not like 'ecritures_brouillon_vente_facturee%') then
    raise exception 'CATDOS-Q1 : un déclencheur de cette migration tirerait avant une garde d''hier de sa table, dont il volerait le refus : rien n''est appliqué.';
  end if;
end
$fin$;
