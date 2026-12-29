-- LES CATÉGORIES COMMUNES DE LA PRODUCTION, DANS UNE BASE REBÂTIE (REPBASE-Q1, option (A), 01/12/2026) — une DONNÉE de
-- référence, que ni les migrations ni le socle ne portent. `rejouer.py` le pose en dernier, après `ecarts_hors_export.sql`.
--
-- POURQUOI. La migration `20260826164719_precompta_seed_categories` insère neuf catégories communes (`dossier_id` nul) sous
-- des identifiants tirés au hasard, sans compte ni poste de la 2035 : leurs comptes et leurs postes ont été posés hors
-- migration, et « Gains divers » ajoutée de même. Une base rebâtie depuis l'export avait donc d'autres identifiants que la
-- production ; or la restauration d'un dossier réinsère une ligne partagée qui MANQUE, et l'identité d'une ligne est sa clé
-- (`identiteLigne`, `estLignePartagee`, src/lib/sauvegardeDonnees.ts) : chaque catégorie commune citée par la sauvegarde
-- entrait une seconde fois, sous son identifiant de production (la contrainte `(dossier_id, code)` ne heurte pas deux NULL).
--
-- CE QUE FAIT CE FICHIER, idempotent, d'un seul tenant (rejouer.py l'enveloppe d'un begin/commit) :
--   1. il REFUSE, sans rien écrire, une base où une catégorie commune de la liste est déjà en double, où l'identifiant d'une
--      catégorie de la liste est pris par une autre ligne, ou où une ligne cite (par une clé étrangère, ou par
--      `dossiers.categorie_recettes_client`, que nulle clé ne garde) une catégorie commune dont l'identifiant changerait ;
--   2. il donne à la catégorie commune de même code, quand son identifiant n'est pas celui de la production, l'identifiant,
--      le libellé, l'ordre, le compte et le poste relevés en production ; une catégorie qui porte DÉJÀ son identifiant de
--      production n'est pas touchée (un second passage ne change rien, et une base qui suit la production — la production
--      elle-même — ne voit jamais sa catégorie ramenée au relevé du 01/12/2026) ;
--   3. il insère celles qui manquent (« Gains divers » ; « Indemnités journalières », la onzième, collée par le cabinet le
--      29/12/2026, IJ-GAINS-Q2 (A)), puis vérifie que les onze sont là, sous leur identifiant, commune.
-- Rien n'est supprimé ; une catégorie commune hors de la liste (une migration future) est laissée telle quelle.
--
-- LES GARDES, laissées armées. `garder_categorie_du_dossier` juge une mise à jour d'une commune : elle ne change pas de
-- dossier (a) et son compte est en classe 6 ou 7 (f) — les onze le sont (categoriesCommunesDeReprise.test.ts) ; la suppression
-- (d) n'est pas en jeu. `acces_avant_les_gardes` et les policies (dont la restrictive `deux_facteurs`) ne jugent que sous la
-- RLS, que le propriétaire des tables ne subit pas : rejouer.py joue ce fichier sous `proprietaire`, l'éditeur SQL d'un projet
-- Supabase sous `postgres`. Aucun déclencheur n'est désactivé, aucun `session_replication_role` posé. Changer la clé primaire
-- d'une ligne citée lèverait 23503 (les clés vers `categories` sont NO ACTION) : le refus 1 le dit avant, en clair.
--
-- La liste : le relevé de la production du 01/12/2026, et la onzième relue en production le 29/12/2026 (lecture simple, rien
-- d'identifiant). Elle se tient à la main : une
-- catégorie commune ajoutée ou recomptée en production se reporte ici, et dans le test qui garde ce fichier.

do $$
declare
  r record;
  k record;
  f record;
  n bigint;
begin
  for r in
    select * from (values
      ('a8bd39e8-2516-4fc1-ab4b-ae9b84800cfe'::uuid, 'achats_fournisseurs'),
      ('bd740958-525d-4a6c-b214-aeb2e74742b5'::uuid, 'loyer'),
      ('4a530aec-f059-4ab0-8743-b0c17bc373ed'::uuid, 'assurance'),
      ('de6d5560-8db5-4291-b6dd-dcb40280f09e'::uuid, 'carburant_deplacements'),
      ('26087dee-657d-42be-96f0-6335137399b4'::uuid, 'notes_frais'),
      ('f0abeb6e-de1f-4e00-bf43-865d5ea10e93'::uuid, 'honoraires'),
      ('bbb992f7-d8fe-44b8-a091-ae48fe654c15'::uuid, 'frais_bancaires'),
      ('0373f5b5-28d2-4b9d-9737-086aa29ded59'::uuid, 'ventes_prestations'),
      ('e6d427ff-e012-4414-afd0-c8347e5b2911'::uuid, 'autre'),
      ('ad9a8dd7-fa58-4499-a802-a7b0a1581741'::uuid, 'gains_divers'),
      ('4abe6334-ca42-4c20-ad63-5a430f3f0eb0'::uuid, 'indemnites_journalieres')
    ) as v(id, code)
  loop
    select count(*) into n from public.categories c where c.dossier_id is null and c.code = r.code;
    if n > 1 then
      raise exception 'La catégorie commune « % » est déjà en double (% lignes) : une restauration l''a sans doute réinsérée ; rien n''est écrit, le doublon se résout à la main.', r.code, n;
    end if;
    if exists (select 1 from public.categories c where c.id = r.id and (c.dossier_id is not null or c.code <> r.code)) then
      raise exception 'L''identifiant % de la catégorie commune « % » est pris par une autre catégorie : rien n''est écrit.', r.id, r.code;
    end if;
    for k in
      select c.id from public.categories c where c.dossier_id is null and c.code = r.code and c.id <> r.id
    loop
      if exists (select 1 from public.dossiers d where d.categorie_recettes_client = k.id) then
        raise exception 'La catégorie commune « % » est la nature des recettes en espèces d''un dossier : son identifiant ne change pas ; rien n''est écrit.', r.code;
      end if;
      -- Toute clé étrangère vers `categories`, lue du catalogue (une table qui en gagnerait une demain y est comprise).
      for f in
        select x.conrelid::regclass as t, a.attname as col
          from pg_catalog.pg_constraint x
          join pg_catalog.pg_attribute a on a.attrelid = x.conrelid and a.attnum = x.conkey[1]
         where x.contype = 'f' and x.confrelid = 'public.categories'::regclass and cardinality(x.conkey) = 1
      loop
        execute format('select count(*) from %s where %I = $1', f.t, f.col) into n using k.id;
        if n > 0 then
          raise exception 'Une ligne de % cite la catégorie commune « % » (%) par %, dont l''identifiant changerait : rien n''est écrit.', f.t, r.code, k.id, f.col;
        end if;
      end loop;
    end loop;
  end loop;
end
$$;

update public.categories c
   set id = v.id, libelle = v.libelle, ordre = v.ordre, compte_comptable = v.compte_comptable, poste_2035 = v.poste_2035
  from (values
    ('a8bd39e8-2516-4fc1-ab4b-ae9b84800cfe'::uuid, 'achats_fournisseurs', 'Achats fournisseurs', 10, '606100', 'Achats'),
    ('bd740958-525d-4a6c-b214-aeb2e74742b5'::uuid, 'loyer', 'Loyer', 20, '613200', 'Loyers et charges locatives'),
    ('4a530aec-f059-4ab0-8743-b0c17bc373ed'::uuid, 'assurance', 'Assurance', 30, '616100', 'Primes d''assurance'),
    ('de6d5560-8db5-4291-b6dd-dcb40280f09e'::uuid, 'carburant_deplacements', 'Carburant / déplacements', 40, '625100', 'Frais de déplacement'),
    ('26087dee-657d-42be-96f0-6335137399b4'::uuid, 'notes_frais', 'Notes de frais', 50, '625700', 'Frais de réception, de représentation'),
    ('f0abeb6e-de1f-4e00-bf43-865d5ea10e93'::uuid, 'honoraires', 'Honoraires', 60, '622600', 'Honoraires ne constituant pas des rétrocessions'),
    ('bbb992f7-d8fe-44b8-a091-ae48fe654c15'::uuid, 'frais_bancaires', 'Frais bancaires', 70, '627000', 'Frais financiers'),
    ('0373f5b5-28d2-4b9d-9737-086aa29ded59'::uuid, 'ventes_prestations', 'Ventes / prestations', 80, '706000', 'Recettes'),
    ('e6d427ff-e012-4414-afd0-c8347e5b2911'::uuid, 'autre', 'Autre', 90, '628000', 'Divers'),
    ('ad9a8dd7-fa58-4499-a802-a7b0a1581741'::uuid, 'gains_divers', 'Gains divers (indemnités, remboursements d''assurance)', 91, '758000', 'Gains divers'),
    ('4abe6334-ca42-4c20-ad63-5a430f3f0eb0'::uuid, 'indemnites_journalieres', 'Indemnités journalières', 92, '758100', 'Indemnités journalières')
  ) as v(id, code, libelle, ordre, compte_comptable, poste_2035)
 where c.dossier_id is null and c.code = v.code and c.id <> v.id;

insert into public.categories (id, dossier_id, code, libelle, ordre, compte_comptable, poste_2035)
select v.id, null, v.code, v.libelle, v.ordre, v.compte_comptable, v.poste_2035
  from (values
    ('a8bd39e8-2516-4fc1-ab4b-ae9b84800cfe'::uuid, 'achats_fournisseurs', 'Achats fournisseurs', 10, '606100', 'Achats'),
    ('bd740958-525d-4a6c-b214-aeb2e74742b5'::uuid, 'loyer', 'Loyer', 20, '613200', 'Loyers et charges locatives'),
    ('4a530aec-f059-4ab0-8743-b0c17bc373ed'::uuid, 'assurance', 'Assurance', 30, '616100', 'Primes d''assurance'),
    ('de6d5560-8db5-4291-b6dd-dcb40280f09e'::uuid, 'carburant_deplacements', 'Carburant / déplacements', 40, '625100', 'Frais de déplacement'),
    ('26087dee-657d-42be-96f0-6335137399b4'::uuid, 'notes_frais', 'Notes de frais', 50, '625700', 'Frais de réception, de représentation'),
    ('f0abeb6e-de1f-4e00-bf43-865d5ea10e93'::uuid, 'honoraires', 'Honoraires', 60, '622600', 'Honoraires ne constituant pas des rétrocessions'),
    ('bbb992f7-d8fe-44b8-a091-ae48fe654c15'::uuid, 'frais_bancaires', 'Frais bancaires', 70, '627000', 'Frais financiers'),
    ('0373f5b5-28d2-4b9d-9737-086aa29ded59'::uuid, 'ventes_prestations', 'Ventes / prestations', 80, '706000', 'Recettes'),
    ('e6d427ff-e012-4414-afd0-c8347e5b2911'::uuid, 'autre', 'Autre', 90, '628000', 'Divers'),
    ('ad9a8dd7-fa58-4499-a802-a7b0a1581741'::uuid, 'gains_divers', 'Gains divers (indemnités, remboursements d''assurance)', 91, '758000', 'Gains divers'),
    ('4abe6334-ca42-4c20-ad63-5a430f3f0eb0'::uuid, 'indemnites_journalieres', 'Indemnités journalières', 92, '758100', 'Indemnités journalières')
  ) as v(id, code, libelle, ordre, compte_comptable, poste_2035)
 where not exists (select 1 from public.categories c where c.dossier_id is null and c.code = v.code)
   and not exists (select 1 from public.categories c where c.id = v.id);

do $$
declare
  n bigint;
begin
  select count(*) into n
    from public.categories c
   where c.dossier_id is null
     and (c.id, c.code) in (
       ('a8bd39e8-2516-4fc1-ab4b-ae9b84800cfe'::uuid, 'achats_fournisseurs'), ('bd740958-525d-4a6c-b214-aeb2e74742b5'::uuid, 'loyer'),
       ('4a530aec-f059-4ab0-8743-b0c17bc373ed'::uuid, 'assurance'), ('de6d5560-8db5-4291-b6dd-dcb40280f09e'::uuid, 'carburant_deplacements'),
       ('26087dee-657d-42be-96f0-6335137399b4'::uuid, 'notes_frais'), ('f0abeb6e-de1f-4e00-bf43-865d5ea10e93'::uuid, 'honoraires'),
       ('bbb992f7-d8fe-44b8-a091-ae48fe654c15'::uuid, 'frais_bancaires'), ('0373f5b5-28d2-4b9d-9737-086aa29ded59'::uuid, 'ventes_prestations'),
       ('e6d427ff-e012-4414-afd0-c8347e5b2911'::uuid, 'autre'), ('ad9a8dd7-fa58-4499-a802-a7b0a1581741'::uuid, 'gains_divers'),
       ('4abe6334-ca42-4c20-ad63-5a430f3f0eb0'::uuid, 'indemnites_journalieres'));
  if n <> 11 then
    raise exception 'Après le passage, % catégorie(s) commune(s) de la liste sur 11 portent leur identifiant de production.', n;
  end if;
end
$$;
