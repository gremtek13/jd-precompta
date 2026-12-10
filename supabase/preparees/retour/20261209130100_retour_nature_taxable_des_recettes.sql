-- LE RETOUR DE LA MIGRATION n° 43, `nature_taxable_des_recettes` (supabase/schema/20261210090100_nature_taxable_des_recettes.sql, 310 ;
-- TVACMP-Q1 (A)). À COLLER, sur l'accord du cabinet (le mot qui retire retient l'outil) : la contrainte des natures rendue telle que
-- la 307 l'a posée (`exoneree`, `activite_propre`), et le commentaire de la table d'hier, mot pour mot (md5 53aa21d9…, celui de la
-- production du 09/12/2026, 309). Il NE SE JOUE PAS tant qu'une catégorie porte la nature « taxable » : la contrainte rendue la
-- refuserait, et la retirer d'ici perdrait le classement que le cabinet a dit — la garde de tête le refuse. L'ordre : d'abord, le
-- drapeau `NATURE_TAXABLE_PREVUE` encore levé (src/lib/franchiseDesRecettesTaxables.ts), retirer ou changer à l'écran chaque nature
-- « taxable » (sous la carte des catégories du dossier) — baissé, une ligne « taxable » rend la lecture illisible, et l'écran n'offre
-- plus aucun geste ; puis baisser le drapeau (plus rien n'offre ni ne lit « taxable », la restauration la refuse d'avance) ; enfin
-- coller ce retour. Aucune barre oblique inverse.

do $garde$
declare
  v_n bigint;
begin
  if to_regclass('public.natures_de_recette_pour_la_franchise') is null
     or (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.natures_de_recette_pour_la_franchise'::regclass
           and c.conname = 'natures_de_recette_pour_la_franchise_nature')
          is distinct from 'CHECK ((nature = ANY (ARRAY[''exoneree''::text, ''activite_propre''::text, ''taxable''::text])))' then
    raise exception 'La migration nature_taxable_des_recettes n''est pas en base (la contrainte des natures n''est pas celle qu''elle pose) : rien à retirer.';
  end if;
  select count(*) into v_n from public.natures_de_recette_pour_la_franchise n where n.nature = 'taxable';
  if v_n > 0 then
    raise exception 'Le retour de nature_taxable_des_recettes ne se joue pas : des catégories portent la nature « taxable » (%), que la contrainte rendue refuserait.', v_n;
  end if;
end
$garde$;

alter table public.natures_de_recette_pour_la_franchise
  drop constraint natures_de_recette_pour_la_franchise_nature,
  add constraint natures_de_recette_pour_la_franchise_nature check (nature in ('exoneree', 'activite_propre'));
comment on table public.natures_de_recette_pour_la_franchise is
  'TVA3-Q1 (A) et TVA4-Q1 (A) : la nature d''une catégorie de recette pour la franchise en base, dite par le cabinet pour un dossier — exoneree (hors du chiffre d''affaires de l''art. 293 D, I du CGI) ou activite_propre (une opération du B de l''art. 293 B, I bis, jugée aux seuils propres quand le dossier porte la case de professions_a_seuils_propres). Une catégorie du dossier ou commune, jamais celle d''un autre dossier. Aucune branche client. N''appartient à aucun exercice.';

do $fin$
begin
  if (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.natures_de_recette_pour_la_franchise'::regclass
        and c.conname = 'natures_de_recette_pour_la_franchise_nature')
       is distinct from 'CHECK ((nature = ANY (ARRAY[''exoneree''::text, ''activite_propre''::text])))'
     or md5(obj_description('public.natures_de_recette_pour_la_franchise'::regclass, 'pg_class')) is distinct from '53aa21d9d8e77a0343de15a9e4973863' then
    raise exception 'Garde de fin du retour : la contrainte ou le commentaire des natures n''est pas celui de la 307.';
  end if;
end
$fin$;
