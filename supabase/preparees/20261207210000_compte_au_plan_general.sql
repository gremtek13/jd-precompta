-- LES TROIS PREMIERS CARACTÈRES D'UN COMPTE D'ÉCRITURE, EN BASE : DES CHIFFRES, D'UNE CLASSE 1 À 8 (PCG3-Q4 (A), tranchée le
-- 07/12/2026 : « Refuser en base les non-chiffres et les classes 0 et 9 » ; LPF-014, comparaison n° 7, rang 03) — PRÉPARÉE le
-- 07/12/2026, PAS APPLIQUÉE (la préparée 37). Par l'outil : elle ne contient aucune suppression. Une contrainte de ligne s'ajoute
-- à `ecritures_brouillon` ; aucune ligne, aucune colonne ni aucun autre objet ne change. Son retour :
-- supabase/preparees/retour/20261207210100_retour_compte_au_plan_general.sql. Son essai : supabase/essais/compteAuPlanGeneral.sql
-- (une réplique, une transaction). Le drapeau : `COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU` (src/lib/compteAuPlanGeneral.ts), baissé.
--
-- LA RÈGLE, LUE. LPF, art. A47 A-1, VII, 1°, champ 5 (CompteNum) : « Le numéro de compte, dont les trois premiers caractères
-- doivent correspondre à des chiffres respectant les normes du plan comptable français » (Légifrance). Règlement ANC n° 2014-03,
-- plan comptable général consolidé au 1er janvier 2026, art. 1111-1 : le cadre comptable a ses classes 1 à 7 et la classe 8, des
-- comptes spéciaux ; il n'a ni classe 0 ni classe 9. Art. 1131-1 : « Chaque compte à deux chiffres et plus peut être subdivisé
-- en tant que de besoin » — une racine à trois chiffres absente de la liste de l'art. 1121-1 peut être une subdivision que
-- l'entité a ouverte : la base ne la refuse pas, l'écran en avertit (`avisDuCompteHorsDuPlan`, LPF-014), comme d'un compte dont
-- les deux premiers chiffres ne sont pas au cadre. Ce que la base refuse, c'est ce qu'aucune subdivision ne rend conforme : trois
-- premiers caractères qui ne sont pas des chiffres, ou une classe 0 ou 9 (PCG3-Q4 (A)).
--
-- OÙ, ET POURQUOI LÀ SEULEMENT. Une ligne du FEC vient de trois tables : `ecritures_brouillon` (les écritures, validées avec leur
-- exercice), `a_nouveaux` et `soldes_reportes` — ces deux-ci ne tiennent déjà qu'un compte de bilan, des chiffres d'une classe 1
-- à 5 (`a_nouveaux_compte_check`, `soldes_reportes_compte_check`). Chaque compte qu'une personne saisit est déjà jugé, plus
-- strictement, là où il entre (relevé le 07/12/2026 en production, 301) : la catégorie, une classe 6 ou 7
-- (`garder_categorie_du_dossier`) ; le plan du dossier et le modèle du cabinet, des chiffres d'une classe 1 à 7
-- (`plan_comptable_dossier_compte`, `plan_comptable_cabinet_compte`) ; l'écriture libre, six à dix chiffres d'une classe 1 à 7
-- (`enregistrer_ecriture_libre`) ; le compte de bilan d'un mouvement et la contrepartie d'un encaissement, une classe 1 à 5
-- (`lignes_bancaires_compte_bilan_format`, `encaissements_factures_compte_contrepartie`) ; la nature d'un bien, un 20 ou un 21 ;
-- un compte bancaire, un 512 ; le compte du dirigeant et un compte lettré, un compte d'un rôle du plan. `ecritures_brouillon.compte`
-- n'en jugeait rien : la policy `ecritures_brouillon_all` laisse le cabinet du dossier y écrire directement (« Générer »), et les
-- préparées d'inventaire y écriront des comptes saisis que leur table ne juge qu'à moitié (INV2 : `compte_resultat` et
-- `compte_regularisation`, des chiffres, toute classe). La contrainte se pose donc là où tout passe : un compte qui ne répond à
-- rien n'entre plus au brouillon, d'où qu'il vienne — et ne part plus au FEC.
--
-- CE QU'ELLE POSE :
--   1. La contrainte `ecritures_brouillon_compte_au_plan_general` : `compte ~ '^[1-8][0-9]{2}'` — les trois premiers caractères,
--      tels que la base les garde (aucune espace ni aucun point écartés : aucun chemin ne les y écrit), des chiffres ASCII, le
--      premier de 1 à 8 ; la suite (des chiffres, ou des lettres comme « 401AE ») ne se juge pas, ni la longueur. Elle se juge à
--      l'insertion et à chaque mise à jour d'une ligne — la validation, qui réécrit les lignes de son exercice, la relit : un
--      motif sur trois caractères, sans lecture.
--   2. Validée sur les lignes présentes : la garde de tête les compte d'abord et se refuse s'il en est une, sous leur nombre
--      (relevé le 07/12/2026 en production : 0 sur 494, aucune des classes 0, 8 ni 9, aucun caractère qui ne soit un chiffre).
--
-- CE QU'ELLE NE CHANGE PAS : les contraintes et les gardes des comptes saisis (ci-dessus), plus strictes, qui refusent avant elle
-- sous leurs propres mots ; l'avertissement d'écran d'une racine absente du plan (LPF-014), qui reste un avertissement ;
-- `a_nouveaux.compte_origine`, le numéro d'un compte de l'ancien logiciel, qui ne part pas au FEC ; aucune fonction. Le refus
-- n'a pas de mots à lui (une contrainte de ligne rend 23514 sous son nom) : un écran qui composerait un tel compte le dit avant
-- le clic par `refusDuCompteParLaBase` (src/lib/compteAuPlanGeneral.ts), et la restauration d'une sauvegarde le dit avant toute
-- écriture (`refusDesComptesALaRestauration`, sous le drapeau) — la sauvegarde d'un dossier écrite avant elle pourrait en porter.

do $garde$
declare
  v_lignes bigint;
begin
  if exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.ecritures_brouillon')
               and c.conname = 'ecritures_brouillon_compte_au_plan_general') then
    raise exception 'La migration compte_au_plan_general est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.ecritures_brouillon') and a.attname = 'compte'
                   and not a.attisdropped and a.atttypid = 'text'::regtype and a.attnotnull) then
    raise exception 'compte_au_plan_general : la colonne ecritures_brouillon.compte (text, non nulle) manque : relire la base.';
  end if;
  select count(*) into v_lignes from public.ecritures_brouillon e where e.compte !~ '^[1-8][0-9]{2}';
  if v_lignes > 0 then
    raise exception 'compte_au_plan_general : lignes du brouillon dont les trois premiers caractères du compte ne sont pas des chiffres d''une classe 1 à 8 : %. Les relever (where compte !~ ''^[1-8][0-9]{2}'') et les corriger d''abord.', v_lignes;
  end if;
end
$garde$;

-- ══ 1. La contrainte ══
alter table public.ecritures_brouillon add constraint ecritures_brouillon_compte_au_plan_general check (compte ~ '^[1-8][0-9]{2}');

-- ══ 2. La garde de fin : la contrainte telle que le catalogue la rend, validée ══
do $fin$
begin
  if not exists (select 1 from pg_constraint c where c.conrelid = 'public.ecritures_brouillon'::regclass
                   and c.conname = 'ecritures_brouillon_compte_au_plan_general' and c.contype = 'c' and c.convalidated
                   and pg_get_constraintdef(c.oid) = 'CHECK ((compte ~ ''^[1-8][0-9]{2}''::text))') then
    raise exception 'compte_au_plan_general : la contrainte ecritures_brouillon_compte_au_plan_general n''est pas celle que la migration pose.';
  end if;
end
$fin$;
