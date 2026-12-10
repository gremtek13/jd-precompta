-- LA NATURE « TAXABLE » D'UNE CATÉGORIE DE RECETTE, POUR LA FRANCHISE EN BASE D'UN DOSSIER EXONÉRÉ, EN BASE (référentiel, TVA-164
-- à TVA-171, TVA-169 ; comparaison n° 3, rang 3 ; TVACMP-Q1 (A), tranchée le 08/12/2026 : « une nature « taxable » de plus pour une
-- catégorie de recette d'un dossier exonéré, comptée contre les seuils de la franchise, et une attention au dépassement »).
-- Migration PRÉPARÉE n° 43, pas appliquée : elle suppose la 307 (`natures_de_recette_et_seuils_propres`, en production depuis le
-- 08/12/2026) et aucune autre préparée. Le récit : HISTORIQUE.md, « 09/12/2026 — TVACMP-Q1 (A) : LA NATURE « TAXABLE » D'UNE RECETTE
-- (PRÉPARÉE 43) » ; son essai : supabase/essais/natureTaxableDesRecettes.sql (une réplique tant qu'elle n'est pas en production, une
-- transaction), puis naturesDeRecetteEtSeuilsPropres.sql, accesAvantLesGardes.sql et rls.sql ; son retour :
-- supabase/preparees/retour/20261209130100_retour_nature_taxable_des_recettes.sql. Le module qui la lit et le drapeau qui l'attend :
-- src/lib/franchiseDesRecettesTaxables.ts (`NATURE_TAXABLE_PREVUE`, baissé).
--
-- LES SOURCES. CGI, art. 261, 4, 1° : l'exonération des soins dispensés aux personnes par les membres des professions médicales et
-- paramédicales réglementées. BOI-TVA-CHAMP-30-10-20-10-20250409, relu sur le BOFiP le 09/12/2026 : seules les prestations de soins
-- à finalité thérapeutique sont exonérées (§ 40) ; les expertises médicales sont soumises à la TVA (§ 80) ; la redevance que le
-- collaborateur verse au titulaire rémunère la mise à disposition de locaux professionnels aménagés, soumise à la TVA (§ 230, § 240).
-- CGI, art. 293 B et 293 D, I : la franchise en base, dont le chiffre d'affaires exclut les opérations exonérées. BOI-TVA-DECLA-40-
-- 10-10-20260701, § 230, relu le 09/12/2026 : « les prestations de soins exonérées de TVA en application du 1° du 4 de l'article 261
-- du CGI ne sont pas prises en compte dans le chiffre d'affaires de référence d'un professionnel du soin qui réalise par ailleurs des
-- prestations de services entrant dans le champ de la TVA sans bénéficier d'une exonération de TVA. Tel est le cas des sommes versées
-- par un professionnel de santé à son confrère en contrepartie de la mise à disposition de locaux équipés. Dans ce cas, ces sommes
-- sont à retenir dans le chiffre d'affaires de référence pour apprécier le plafond de franchise en base de la TVA. » Les articles du
-- CGI n'ont pas été relus sur Légifrance (refusé à cet environnement) : ils sont cités comme le BOFiP et lib/seuilsDeLaFranchise.ts
-- (lu le 04/12/2026) les citent.
--
-- CE QU'ELLE POSE : la contrainte `natures_de_recette_pour_la_franchise_nature` admet une troisième valeur, `taxable` — retirée puis
-- reposée sous le même nom, élargie, dans une seule instruction (une contrainte de vérification ne se modifie pas en place) —, et le
-- commentaire de la table la dit. Une catégorie de recette d'un dossier exonéré dite « taxable » (une expertise, un acte esthétique
-- non remboursé, la redevance d'un collaborateur, la vente de produits) : ses recettes, seules, se confrontent aux seuils de la
-- franchise en base ; celles des autres catégories, les soins exonérés, n'y entrent pas.
-- CE QU'ELLE NE CHANGE PAS : ni table, ni colonne, ni ligne, ni fonction, ni policy, ni droit, ni déclencheur. La garde des natures
-- (`garder_natures_de_recette_pour_la_franchise`) ne lit pas la nature et reste telle quelle : la catégorie du dossier ou commune,
-- jamais celle d'un autre dossier ; ni passage à un autre dossier ou à une autre catégorie ; l'auteur et la date de la pose tenus par
-- la base ; une nature par catégorie et par dossier. Aucune branche client. La contrainte élargie admet tout ce que l'ancienne
-- admettait : aucune ligne existante ne change.
-- CE QU'ELLE NE JUGE PAS (la doctrine de la 307) : le statut de TVA du dossier. Il se règle dans l'onglet TVA et change sans toucher
-- aux natures ; une garde qui le lirait refuserait soit un statut changé, soit une nature posée, d'un côté d'une relation qui ne voit
-- pas l'autre. L'écran n'offre « taxable » que dans un dossier exonéré, et le calcul ne la lit que là ; dans un dossier en franchise,
-- une catégorie « taxable » compte comme une catégorie sans nature (toutes ses recettes comptent déjà), et un dossier redevable ne se
-- juge pas aux seuils.
--
-- À COLLER : une contrainte de vérification ne s'élargit qu'en la retirant puis en la reposant (`drop constraint`, puis `add
-- constraint`, dans la même instruction : aucune ligne ne s'écrit entre les deux), et le mot qui retire retient l'outil. Rien
-- d'autre ne se retire, aucune donnée. Aucune barre oblique inverse.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_f text;
begin
  if to_regclass('public.natures_de_recette_pour_la_franchise') is null then
    raise exception 'nature_taxable_des_recettes : la table des natures de recette manque (la migration natures_de_recette_et_seuils_propres) : relire la base.';
  end if;
  if exists (select 1 from pg_constraint c where c.conrelid = 'public.natures_de_recette_pour_la_franchise'::regclass
               and c.conname = 'natures_de_recette_pour_la_franchise_nature' and strpos(pg_get_constraintdef(c.oid), '''taxable''') > 0) then
    raise exception 'La migration nature_taxable_des_recettes est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- La contrainte qu'elle élargit, telle que la 307 l'a posée, seule contrainte de vérification de la table.
  if (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.natures_de_recette_pour_la_franchise'::regclass
        and c.conname = 'natures_de_recette_pour_la_franchise_nature')
       is distinct from 'CHECK ((nature = ANY (ARRAY[''exoneree''::text, ''activite_propre''::text])))'
     or (select count(*) from pg_constraint c where c.conrelid = 'public.natures_de_recette_pour_la_franchise'::regclass and c.contype = 'c') <> 1 then
    raise exception 'nature_taxable_des_recettes : la contrainte des natures n''est plus celle de la 307 : relire la migration contre la base.';
  end if;
  -- Les déclencheurs qu'elle suppose : la porte, puis la garde des natures, qui ne lit pas la nature.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.natures_de_recette_pour_la_franchise'::regclass
                   and t.tgname = '_acces_avant_les_gardes' and t.tgenabled = 'O' and t.tgfoid = 'public.acces_avant_les_gardes()'::regprocedure)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.natures_de_recette_pour_la_franchise'::regclass
                      and t.tgname = 'natures_de_recette_pour_la_franchise_garde' and t.tgenabled = 'O'
                      and t.tgfoid = 'public.garder_natures_de_recette_pour_la_franchise()'::regprocedure) then
    raise exception 'nature_taxable_des_recettes : la porte ou la garde des natures manque : relire la base.';
  end if;
  -- La seule policy permissive, celle du cabinet (aucune branche client) : la nature neuve n'ouvre rien à personne.
  if (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || pg_get_expr(p.polqual, p.polrelid) || ' '
                        || pg_get_expr(p.polwithcheck, p.polrelid) || ' ' || (select string_agg(r::regrole::text, ',') from unnest(p.polroles) r), ' ; ')
        from pg_policy p where p.polrelid = 'public.natures_de_recette_pour_la_franchise'::regclass and p.polpermissive)
       is distinct from 'natures_de_recette_pour_la_franchise_cabinet * admin_du_dossier(dossier_id) admin_du_dossier(dossier_id) authenticated' then
    raise exception 'nature_taxable_des_recettes : les policies de la table des natures ne sont plus celles de la 307 : relire la base.';
  end if;
  -- Les corps qu'elle suppose, à l'empreinte de leur corps (les retours chariot écartés), relevés le 09/12/2026 en production (309) ;
  -- elle n'en remplace aucun.
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.garder_natures_de_recette_pour_la_franchise()', '3fb76fe0a106309cb40a2df747e7a50b'),
    ('public.acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8'),
    ('public.admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
    ('public.is_super_admin()', 'a9159138778422a43ba8d8c21240c9bb')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'nature_taxable_des_recettes : une fonction qu''elle suppose n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. La contrainte élargie, et le commentaire de la table ══
alter table public.natures_de_recette_pour_la_franchise
  drop constraint natures_de_recette_pour_la_franchise_nature,
  add constraint natures_de_recette_pour_la_franchise_nature check (nature in ('exoneree', 'activite_propre', 'taxable'));
comment on table public.natures_de_recette_pour_la_franchise is
  'TVA3-Q1 (A), TVA4-Q1 (A) et TVACMP-Q1 (A) : la nature d''une catégorie de recette pour la franchise en base, dite par le cabinet pour un dossier — exoneree (hors du chiffre d''affaires de l''art. 293 D, I du CGI), activite_propre (une opération du B de l''art. 293 B, I bis, jugée aux seuils propres quand le dossier porte la case de professions_a_seuils_propres) ou taxable (une recette taxable d''un dossier exonéré — une expertise, un acte esthétique non remboursé, la redevance d''un collaborateur —, seule confrontée aux seuils de la franchise ; BOI-TVA-DECLA-40-10-10, § 230). Une catégorie du dossier ou commune, jamais celle d''un autre dossier. Aucune branche client. N''appartient à aucun exercice.';

-- ══ 2. La garde de fin ══
do $fin$
begin
  if (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.natures_de_recette_pour_la_franchise'::regclass
        and c.conname = 'natures_de_recette_pour_la_franchise_nature')
       is distinct from 'CHECK ((nature = ANY (ARRAY[''exoneree''::text, ''activite_propre''::text, ''taxable''::text])))'
     or (select count(*) from pg_constraint c where c.conrelid = 'public.natures_de_recette_pour_la_franchise'::regclass and c.contype = 'c') <> 1
     or strpos(obj_description('public.natures_de_recette_pour_la_franchise'::regclass, 'pg_class'), 'ou taxable (') = 0 then
    raise exception 'Garde de fin : la nature « taxable » n''est pas en place comme écrit.';
  end if;
end
$fin$;
