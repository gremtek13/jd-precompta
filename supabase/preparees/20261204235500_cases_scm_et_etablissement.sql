-- QUATRE CASES DE LA 2035-B OUVERTES À LA SAISIE DU CABINET : CD et CM (la société civile de moyens), CG (les frais
-- d'établissement), BE (le « dont » de CH, l'amortissement d'un fonds) — conception 66, PRÉPARÉE le 04/12/2026, PAS APPLIQUÉE.
-- Son retour : supabase/preparees/retour/20261204235600_retour_cases_scm_et_etablissement.sql. Son essai :
-- supabase/essais/casesScmEtEtablissement.sql (une réplique, une transaction), puis saisies2035.sql, dont l'étape 1b (les
-- contraintes au texte près) change d'empreinte avec elle. Le drapeau : `CASES_SCM_ET_ETABLISSEMENT_PREVUES`
-- (src/lib/saisies2035.ts), baissé.
--
-- COLLÉE PAR LE CABINET, SANS DOUTE : elle remplace la contrainte `saisies_2035_code` par une plus large, et le texte porte
-- donc les mots `drop constraint`, que le détecteur de l'outil retient. ELLE NE DÉTRUIT RIEN : ni ligne, ni colonne, ni
-- table ; dans la même instruction, la liste fermée des codes reçoit quatre codes de plus, et aucune ligne existante ne
-- peut la violer (elle n'en a que d'anciens).
--
-- SOURCES. La notice 2035-NOT-SD 2026 (https://www.impots.gouv.fr/sites/default/files/formulaires/2035-sd/2026/
-- 2035-sd_5385.pdf), lue le 04/12/2026 : renvoi (18), lignes 37 et 44 — « la part de bénéfice ou de déficit correspondant à
-- leurs droits dans la société […] identiques à ceux qui figurent sur la déclaration n° 2036-SD » ; renvoi (19), ligne 40 —
-- les frais d'établissement déduits, sur demande expresse l'année du paiement, par parts égales sur cinq ans au plus ;
-- renvoi (20), ligne 41 — l'amortissement des seuls éléments incorporels d'un fonds acquis du 1er janvier 2022 au
-- 31 décembre 2025 (CGI art. 39, 1-2°, al. 3), que la case BE isole dans CH. Le formulaire 2035-B-SD 2026
-- (public/formulaires/2035-sd-2026.pdf) : CD en ligne 37 (au total CE, ligne 38), CG en ligne 40, BE en ligne 41, CM en
-- ligne 44 (au total CN, ligne 45).
--
-- CE QU'ELLE POSE, rien d'autre :
--   1. `saisies_2035_code` : CD, CG, BE et CM rejoignent la liste, dans l'ordre du formulaire (CC, CD, CG, BE, CL et ses
--      douze « dont », CM, DE, DB). Ni note annexe (la contrainte `saisies_2035_note_annexe` reste à CC et CL : la notice
--      n'en demande pas pour ces quatre cases), ni exercice minimal (aucune n'est née avec le cadre 8).
--   2. Le commentaire de la table, qui les nomme.
-- `enregistrer_saisies_2035`, la garde du gel et la policy ne changent pas : elles ne nomment aucun code.
--
-- CE QU'ELLE NE FAIT PAS : CB et CK (les plus et moins-values à court terme) restent hors de la liste — la sortie d'une
-- immobilisation les CALCULE (conception 63, SORTIE3), et une saisie qui s'y ajouterait compterait deux fois ; leur règle
-- attend la réponse du cabinet (CASES66-Q2).

do $garde$
declare
  v_def text;
begin
  if to_regclass('public.saisies_2035') is null then
    raise exception 'cases_scm_et_etablissement : la table saisies_2035 manque (2035S3, en production depuis le 07/11/2026) : relire la base.';
  end if;
  select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
    where c.conrelid = 'public.saisies_2035'::regclass and c.conname = 'saisies_2035_code';
  if v_def = 'CHECK ((code = ANY (ARRAY[''CC''::text, ''CD''::text, ''CG''::text, ''BE''::text, ''CL''::text, ''CS''::text, ''CT''::text, ''AW''::text, ''CO''::text, ''CU''::text, ''CQ''::text, ''DF''::text, ''DG''::text, ''CI''::text, ''CJ''::text, ''AX''::text, ''DH''::text, ''CM''::text, ''DE''::text, ''DB''::text])))' then
    raise exception 'La migration cases_scm_et_etablissement est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if v_def is distinct from 'CHECK ((code = ANY (ARRAY[''CC''::text, ''CL''::text, ''CS''::text, ''CT''::text, ''AW''::text, ''CO''::text, ''CU''::text, ''CQ''::text, ''DF''::text, ''DG''::text, ''CI''::text, ''CJ''::text, ''AX''::text, ''DH''::text, ''DE''::text, ''DB''::text])))' then
    raise exception 'cases_scm_et_etablissement : la contrainte saisies_2035_code n''est plus celle que cette migration remplace : relire la migration contre la base.';
  end if;
end
$garde$;

-- ══ 1. La liste fermée des codes, élargie d'un seul tenant ══
alter table public.saisies_2035
  drop constraint saisies_2035_code,
  add constraint saisies_2035_code check (code in (
    'CC', 'CD', 'CG', 'BE', 'CL', 'CS', 'CT', 'AW', 'CO', 'CU', 'CQ', 'DF', 'DG', 'CI', 'CJ', 'AX', 'DH', 'CM', 'DE', 'DB'));

-- ══ 2. Le commentaire de la table ══
comment on table public.saisies_2035 is
  'Les cases de la 2035 que la comptabilité ne donne pas, saisies par le cabinet (2035S3 à S5, conception 66) : CC, CD et CM (la quote-part de la société civile de moyens, celle de sa 2036), CG (la part de l''année des frais d''établissement étalés), BE (le « dont » de CH), CL et ses douze « dont », DE, et le reste de DB. Une ligne par dossier, exercice et case ; le client n''y lit rien.';
