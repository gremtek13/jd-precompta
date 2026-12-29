-- LES DOUZE TABLES QUE LES MIGRATIONS NE CRÉENT PAS.
--
-- ── CE QUE CE FICHIER RÉPARE ──
--
-- `supabase/schema/` porte un export de l'historique de migrations, « une migration par fichier,
-- vérifié par empreinte », et PLAN_DE_REPRISE.md en tire la promesse qu'un schéma reste
-- reconstructible si le projet Supabase disparaît. Mesuré le 22/09/2026 : **l'historique ne porte
-- que 30 `create table` pour 41 tables**. Douze tables ont été créées hors `apply_migration` (éditeur
-- SQL, `execute_sql`), donc n'existent dans AUCUN fichier — parmi elles `lignes_bancaires`, la plus
-- grosse table du projet, et `ecritures_brouillon`, le cœur comptable dont sortent le FEC et la
-- balance.
--
-- ET LE CONTRÔLE DE DÉRIVE NE POUVAIT PAS LE VOIR, c'est tout l'intérêt de l'avoir écrit ici :
-- l'empreinte agrégée compare les FICHIERS aux MIGRATIONS et les trouve identiques — elle l'était
-- encore le 22/09/2026, 58 = 58, zéro divergence. Elle ne dit rien de ce que les migrations
-- RECONSTRUISENT. Une vérification qui prouve une chose plus faible que celle qu'on lui prête est la
-- panne que ce dépôt connaît sous plusieurs noms, et celle-ci portait sur le plan de reprise.
--
-- ── CE QUE CE FICHIER EST, ET CE QU'IL N'EST PAS ──
--
-- C'est un INSTANTANÉ du schéma vivant au 22/09/2026, généré depuis `pg_catalog` (et non écrit à la
-- main), puis ÉPROUVÉ par rejeu dans un schéma jetable et comparaison colonne à colonne avec
-- `public` — voir `supabase/essais/socle.sql`. Ce n'est PAS une migration : il ne s'applique pas
-- tout seul, il ne figure pas dans l'historique, et il vit dans un sous-dossier pour rester hors de
-- l'empreinte du contrôle de dérive, qui ne balaie que `supabase/schema/*.sql`.
--
-- IL DÉRIVERA, et c'est sa faiblesse à connaître : une migration future qui ajoute une colonne à
-- l'une de ces douze tables ne le met pas à jour. `sauvegardeTables.test.ts` garde la seule chose
-- qu'un test local puisse garder — qu'aucune table du plan de sauvegarde ne soit absente de
-- `supabase/schema/` — et le reste se remesure par le rejeu ci-dessus.
--
-- ── ORDRE ──
--
-- Il référence `dossiers`, `pieces`, `categories` et `emprunts`, que les migrations créent, et
-- s'applique dans l'ordre de ce fichier, qui suit les dépendances entre les douze.
-- `2_objets_sans_migration.sql` vient après lui. Mais « après les migrations numérotées », écrit ici jusqu'au 29/09/2026, ne tient pas :
-- plusieurs migrations visent déjà ces douze tables — voir PLAN_DE_REPRISE.md, §4, étape 2.

-- ─────────────────────────────── 1. tables ne dépendant que de `dossiers`

-- RÉGÉNÉRÉE LE 09/10/2026 depuis le catalogue, après `paiement_personnel_des_cotisations` (colonne
-- `paiement_personnel_le`) — ligne 26.6 : la date à laquelle l'exploitant a payé l'échéance depuis son compte
-- personnel ; nulle tant qu'elle n'est pas payée ainsi. Le déclencheur qui la garde
-- (`cotisations_declarees_paiement_personnel`) vit dans cette migration-là : ce socle ne porte pas les
-- déclencheurs d'une table.
-- RÉGÉNÉRÉE LE 07/11/2026 depuis le catalogue, après `regularisation_des_cotisations` (20261107165415, ligne 27,
-- TNS-Q2) : ses quatre colonnes (`organisme`, `annee_payee`, `nature`, `part_regularisation`) et ses six contraintes
-- de forme, que sa migration pose aussi — l'instantané d'aujourd'hui, comme le rend `socle.sql`.
create table public.cotisations_declarees (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  echeance date not null,
  montant_appele numeric not null,
  montant_verse numeric,
  montant_csg_crds numeric,
  created_at timestamp with time zone default now() not null,
  previsionnel boolean default false not null,
  paiement_personnel_le date,
  organisme text,
  annee_payee integer,
  nature text,
  part_regularisation numeric,
  montant_autres_impots numeric,
  constraint cotisations_declarees_pkey PRIMARY KEY (id),
  constraint cotisations_declarees_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,
  constraint cotisations_declarees_annee_payee_bornes CHECK (((annee_payee >= ((EXTRACT(year FROM echeance))::integer - 5)) AND (annee_payee <= ((EXTRACT(year FROM echeance))::integer + 1)))),
  constraint cotisations_declarees_nature_liste CHECK ((nature = ANY (ARRAY['provisionnelle'::text, 'regularisation'::text, 'acompte'::text]))),
  constraint cotisations_declarees_organisme_liste CHECK ((organisme = ANY (ARRAY['urssaf'::text, 'carmf'::text, 'carcdsf'::text, 'carpimko'::text, 'cavp'::text, 'carpv'::text, 'cavec'::text, 'cavom'::text, 'cavamac'::text, 'cipav'::text, 'cprn'::text, 'cnbf'::text]))),
  constraint cotisations_declarees_part_regularisation_bornee CHECK (((part_regularisation IS NULL) OR ((part_regularisation <> (0)::numeric) AND (abs(part_regularisation) <= abs(montant_appele))))),
  constraint cotisations_declarees_part_regularisation_nature CHECK (((part_regularisation IS NULL) OR ((nature IS NOT NULL) AND (nature = ANY (ARRAY['provisionnelle'::text, 'acompte'::text])) AND (annee_payee IS NOT NULL)))),
  constraint cotisations_declarees_regularisation_apres_son_annee CHECK (((nature IS DISTINCT FROM 'regularisation'::text) OR (annee_payee IS NULL) OR (annee_payee <= (EXTRACT(year FROM echeance))::integer)))
);

-- RÉGÉNÉRÉE LE 01/10/2026 depuis le catalogue, après la migration `dotations_aux_amortissements`
-- (colonne `compte_immobilisation`, sa contrainte) — ligne 26.6 de la feuille de route, étape b. Le
-- compte d'une nature est celui de l'immobilisation (classe 20 ou 21) ; son compte d'amortissement
-- s'en déduit (`compte_amortissement`), donc n'est écrit nulle part.
create table public.natures_immobilisation (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid,
  libelle text not null,
  duree_annees_defaut integer not null,
  ordre integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  compte_immobilisation text default '218000'::text not null,
  constraint natures_immobilisation_pkey PRIMARY KEY (id),
  constraint natures_immobilisation_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,
  constraint natures_immobilisation_compte_immobilisation_format CHECK ((compte_immobilisation ~ '^2[01][0-9]{4}$'::text))
);

create table public.sous_dossiers (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  nom text not null,
  ordre integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  constraint sous_dossiers_dossier_id_nom_key UNIQUE (dossier_id, nom),
  constraint sous_dossiers_pkey PRIMARY KEY (id),
  constraint sous_dossiers_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE
);

create table public.regles_bancaires_ignorees (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  motif text not null,
  created_at timestamp with time zone default now() not null,
  sens text,
  constraint regles_bancaires_ignorees_unique UNIQUE NULLS NOT DISTINCT (dossier_id, motif, sens),
  constraint regles_bancaires_ignorees_pkey PRIMARY KEY (id),
  constraint regles_bancaires_ignorees_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,
  constraint regles_bancaires_ignorees_sens CHECK (((sens IS NULL) OR (sens = ANY (ARRAY['encaissement'::text, 'decaissement'::text]))))
);

create table public.references_annuelles (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  annee integer not null,
  chiffre_affaires numeric,
  total_cotisations_sociales numeric,
  source text not null,
  notes text,
  created_at timestamp with time zone default now() not null,
  resultat_net numeric,
  updated_at timestamp with time zone default now() not null,
  constraint references_annuelles_dossier_id_annee_key UNIQUE (dossier_id, annee),
  constraint references_annuelles_pkey PRIMARY KEY (id),
  constraint references_annuelles_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,
  constraint references_annuelles_source_check CHECK ((source = ANY (ARRAY['calculee'::text, 'saisie_manuelle'::text])))
);

create table public.references_postes_annuels (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  annee integer not null,
  poste text not null,
  montant numeric not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  constraint references_postes_annuels_dossier_id_annee_poste_key UNIQUE (dossier_id, annee, poste),
  constraint references_postes_annuels_pkey PRIMARY KEY (id),
  constraint references_postes_annuels_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE
);

create table public.informations_dossier (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  vehicule_type text default 'aucun'::text not null,
  vehicule_libelle text,
  jours_travailles_an integer,
  tickets_restaurant boolean default false not null,
  justificatif_tickets_restaurant_recu boolean default false not null,
  cheques_vacances boolean default false not null,
  justificatif_cheques_vacances_recu boolean default false not null,
  notes text,
  updated_at timestamp with time zone default now() not null,
  constraint informations_dossier_dossier_id_key UNIQUE (dossier_id),
  constraint informations_dossier_pkey PRIMARY KEY (id),
  constraint informations_dossier_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,
  constraint informations_dossier_vehicule_type_check CHECK ((vehicule_type = ANY (ARRAY['aucun'::text, 'personnel_ik'::text, 'societe'::text])))
);

-- ─────────────────────────────── 2. tables dépendant de `categories` / `pieces`

create table public.tiers_categories (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  tiers_normalise text not null,
  categorie_id uuid not null,
  updated_at timestamp with time zone default now() not null,
  constraint tiers_categories_dossier_id_tiers_normalise_key UNIQUE (dossier_id, tiers_normalise),
  constraint tiers_categories_pkey PRIMARY KEY (id),
  constraint tiers_categories_categorie_id_fkey FOREIGN KEY (categorie_id) REFERENCES categories(id),
  constraint tiers_categories_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE
);

-- `lignes_bancaires_un_seul_rapprochement` porte une règle métier qu'aucun code ne peut remplacer :
-- une ligne se rapproche d'UNE pièce, d'UNE cotisation, d'UNE catégorie, d'UN emprunt ou d'UNE
-- déclaration de TVA, ou bien se ventile, ou bien règle plusieurs pièces par ses parts, ou bien s'écrit
-- sur UN compte de bilan — jamais deux de ces liens à la fois.
-- `lignes_bancaires_affectation_rapprochee`, `lignes_bancaires_emprunt_rapproche`,
-- `lignes_bancaires_ventilation_rapprochee`, `lignes_bancaires_reglement_groupe_rapproche`,
-- `lignes_bancaires_compte_bilan_rapproche` et `lignes_bancaires_declaration_tva_rapprochee` : un
-- mouvement affecté, rapproché d'un emprunt, ventilé, qui règle plusieurs pièces, écrit sur un compte
-- de bilan ou qui paie (ou rembourse) une déclaration de TVA est rapproché, et n'est pas un virement
-- personnel. `lignes_bancaires_compte_bilan_format` : ce compte de bilan a six à dix chiffres, est de
-- classe 1 à 5, et n'est jamais le 512 du relevé lui-même. `lignes_bancaires_decoupage_emprunt` : le découpage d'une échéance (intérêts, assurance,
-- le reste en capital) tient dans le montant payé, et un déblocage n'en a pas.
-- `lignes_bancaires_echeance_emprunt_unique` : une échéance ne se rapproche que d'un mouvement.
-- `lignes_bancaires_id_externe_unique` : un mouvement récupéré par la connexion bancaire ne s'importe
-- qu'une fois dans un dossier ; totale, elle laisse s'empiler les mouvements d'un relevé (identifiant nul).
-- `lignes_bancaires_taux_tva` : le taux de TVA d'une recette affectée sur un dossier assujetti — un taux
-- reconnu, et seulement sur un mouvement affecté à une catégorie.
--
-- RÉGÉNÉRÉE LE 29/09/2026 depuis le catalogue, après les migrations
-- `affectation_des_mouvements_bancaires` (colonne `categorie_id`, ses deux contraintes, son index) et
-- `echeance_emprunt_rapprochee` (les quatre colonnes `emprunt_*`, leurs contraintes, leur index) —
-- ligne 26.6 de la feuille de route —, puis `ventilation_des_mouvements_bancaires` (colonne `ventilee`,
-- ses deux contraintes) ; et LE 30/09/2026 après `connexion_bancaire_enable_banking` (colonne
-- `id_externe`, sa contrainte unique) — ligne 24 —, puis `reglement_groupe_des_pieces` (colonne
-- `reglement_groupe`, sa contrainte, la contrainte d'un seul rapprochement élargie) — ligne 26 ; et LE
-- 01/10/2026 après `recettes_assujetties_du_releve` (colonne `taux_tva`, sa contrainte) — ligne 26.6 ; et
-- LE 06/10/2026 après `compte_de_bilan_du_releve` (colonne `compte_bilan`, ses deux contraintes, la
-- contrainte d'un seul rapprochement élargie) — ligne 26.7 —, puis `liquidation_de_la_tva` (colonne
-- `declaration_tva_id`, sa clé sans action, sa contrainte, son index, la contrainte d'un seul
-- rapprochement élargie) — ligne 26.8.
-- Les onze autres tables sont celles du 22/09/2026, à trois près : `natures_immobilisation`,
-- `immobilisations` et `ecritures_brouillon`, régénérées le 01/10/2026 — voir leur en-tête.
create table public.lignes_bancaires (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  date date not null,
  libelle text not null,
  montant numeric(12,2) not null,
  statut text default 'non_rapprochee'::text not null,
  piece_id uuid,
  created_at timestamp with time zone default now() not null,
  cotisation_id uuid,
  prelevement_personnel boolean default false not null,
  source_fichier text,
  libelle_brut text,
  categorie_id uuid,
  emprunt_id uuid,
  emprunt_echeance integer,
  emprunt_interets numeric(12,2),
  emprunt_assurance numeric(12,2),
  ventilee boolean default false not null,
  id_externe text,
  reglement_groupe boolean default false not null,
  taux_tva numeric(4,2),
  compte_bilan text,
  declaration_tva_id uuid,
  encaissements_de_factures boolean default false not null,
  compte_bancaire_id uuid not null,
  date_valeur date,
  mode_reglement text,
  constraint lignes_bancaires_cotisation_unique UNIQUE (cotisation_id),
  constraint lignes_bancaires_echeance_emprunt_unique UNIQUE (emprunt_id, emprunt_echeance),
  constraint lignes_bancaires_id_externe_unique UNIQUE (dossier_id, id_externe),
  constraint lignes_bancaires_pkey PRIMARY KEY (id),
  constraint lignes_bancaires_categorie_id_fkey FOREIGN KEY (categorie_id) REFERENCES categories(id),
  constraint lignes_bancaires_compte_bancaire FOREIGN KEY (compte_bancaire_id) REFERENCES comptes_bancaires(id),
  constraint lignes_bancaires_cotisation_id_fkey FOREIGN KEY (cotisation_id) REFERENCES cotisations_declarees(id) ON DELETE SET NULL,
  constraint lignes_bancaires_declaration_tva_id_fkey FOREIGN KEY (declaration_tva_id) REFERENCES declarations_tva(id),
  constraint lignes_bancaires_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,
  constraint lignes_bancaires_emprunt_id_fkey FOREIGN KEY (emprunt_id) REFERENCES emprunts(id),
  constraint lignes_bancaires_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES pieces(id) ON DELETE SET NULL,
  constraint lignes_bancaires_affectation_rapprochee CHECK (((categorie_id IS NULL) OR ((statut = 'rapprochee'::text) AND (NOT prelevement_personnel)))),
  constraint lignes_bancaires_compte_bilan_format CHECK (((compte_bilan IS NULL) OR ((compte_bilan ~ '^[1-5][0-9]{5,9}$'::text) AND (compte_bilan !~ '^512'::text)))),
  constraint lignes_bancaires_compte_bilan_rapproche CHECK (((compte_bilan IS NULL) OR ((statut = 'rapprochee'::text) AND (NOT prelevement_personnel)))),
  constraint lignes_bancaires_cotisation_rapprochee CHECK (((cotisation_id IS NULL) OR ((statut = 'rapprochee'::text) AND (NOT prelevement_personnel)))),
  constraint lignes_bancaires_date_valeur_proche CHECK (((date_valeur IS NULL) OR ((date_valeur >= (date - 92)) AND (date_valeur <= (date + 92))))),
  constraint lignes_bancaires_declaration_tva_rapprochee CHECK (((declaration_tva_id IS NULL) OR ((statut = 'rapprochee'::text) AND (NOT prelevement_personnel)))),
  constraint lignes_bancaires_decoupage_emprunt CHECK ((((emprunt_id IS NULL) AND (emprunt_echeance IS NULL) AND (emprunt_interets IS NULL) AND (emprunt_assurance IS NULL)) OR ((emprunt_id IS NOT NULL) AND (emprunt_interets IS NOT NULL) AND (emprunt_assurance IS NOT NULL) AND (emprunt_interets >= (0)::numeric) AND (emprunt_assurance >= (0)::numeric) AND (((montant < (0)::numeric) AND (emprunt_echeance IS NOT NULL) AND (emprunt_echeance >= 1) AND ((emprunt_interets + emprunt_assurance) <= (- montant))) OR ((montant > (0)::numeric) AND (emprunt_echeance IS NULL) AND (emprunt_interets = (0)::numeric) AND (emprunt_assurance = (0)::numeric)))))),
  constraint lignes_bancaires_emprunt_rapproche CHECK (((emprunt_id IS NULL) OR ((statut = 'rapprochee'::text) AND (NOT prelevement_personnel)))),
  constraint lignes_bancaires_encaissements_rapproches CHECK (((NOT encaissements_de_factures) OR ((statut = 'rapprochee'::text) AND (NOT prelevement_personnel)))),
  constraint lignes_bancaires_mode_reglement_liste CHECK (((mode_reglement IS NULL) OR (mode_reglement = ANY (ARRAY['Virement'::text, 'Prélèvement'::text, 'Carte bancaire'::text, 'Chèque'::text, 'Espèces'::text, 'Effet'::text, 'Autre'::text])))),
  constraint lignes_bancaires_reglement_groupe_rapproche CHECK (((NOT reglement_groupe) OR ((statut = 'rapprochee'::text) AND (NOT prelevement_personnel)))),
  constraint lignes_bancaires_statut_check CHECK ((statut = ANY (ARRAY['non_rapprochee'::text, 'rapprochee'::text, 'ignoree'::text]))),
  constraint lignes_bancaires_taux_tva CHECK (((taux_tva IS NULL) OR ((categorie_id IS NOT NULL) AND (taux_tva = ANY (ARRAY[(0)::numeric, 5.5, 8.5, (10)::numeric, (20)::numeric]))))),
  constraint lignes_bancaires_un_seul_rapprochement CHECK ((num_nonnulls(piece_id, cotisation_id, categorie_id, emprunt_id, compte_bilan, declaration_tva_id, NULLIF(ventilee, false), NULLIF(reglement_groupe, false), NULLIF(encaissements_de_factures, false)) <= 1)),
  constraint lignes_bancaires_ventilation_rapprochee CHECK (((NOT ventilee) OR ((statut = 'rapprochee'::text) AND (NOT prelevement_personnel))))
);

-- RÉGÉNÉRÉE LE 06/12/2026 depuis le catalogue d'une copie de la réplique portée à 296, après `case_dossier_de_l_acces`
-- (B6a, collée par le cabinet sous 20261205180000) : la colonne `deposant` (le compte qui a déposé le document, nul pour
-- l'historique, `auth.uid()` par défaut) et son index `documents_divers_dossier_deposant_idx`, que sa migration pose aussi.
create table public.documents_divers (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  sous_dossier_id uuid,
  storage_path text not null,
  nom_fichier text not null,
  categorie text not null,
  attached_to_cotisation_id uuid,
  created_at timestamp with time zone default now() not null,
  storage_hash text,
  deposant uuid default auth.uid(),
  constraint documents_divers_pkey PRIMARY KEY (id),
  constraint documents_divers_attached_to_cotisation_id_fkey FOREIGN KEY (attached_to_cotisation_id) REFERENCES cotisations_declarees(id) ON DELETE SET NULL,
  constraint documents_divers_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,
  constraint documents_divers_sous_dossier_id_fkey FOREIGN KEY (sous_dossier_id) REFERENCES sous_dossiers(id),
  constraint documents_divers_categorie_check CHECK ((categorie = ANY (ARRAY['releve_bancaire'::text, 'cotisation'::text, 'attestation'::text, 'autre'::text]))),
  constraint documents_divers_storage_path_dans_son_dossier CHECK (((split_part(storage_path, '/'::text, 1) = (dossier_id)::text) AND (storage_path ~ '^[^/]+(/[^/]+)+$'::text) AND (storage_path !~ '(^|/)[.][.]?(/|$)'::text) AND (storage_path !~ '[%?#[:cntrl:]]'::text) AND (strpos(storage_path, chr(92)) = 0)))
);

-- RÉGÉNÉRÉE LE 01/10/2026 depuis le catalogue, après `dotations_aux_amortissements` (colonne
-- `date_mise_en_service`, la contrainte `immobilisations_valeur_au_centime`). Sans date de mise en
-- service, l'amortissement part de la date d'acquisition.
create table public.immobilisations (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  piece_id uuid,
  libelle text not null,
  valeur numeric not null,
  date_acquisition date not null,
  duree_annees integer default 5 not null,
  created_at timestamp with time zone default now() not null,
  nature_id uuid,
  date_mise_en_service date,
  cumul_repris numeric,
  cumul_repris_au date,
  constraint immobilisations_piece_id_unique UNIQUE (piece_id),
  constraint immobilisations_pkey PRIMARY KEY (id),
  constraint immobilisations_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,
  constraint immobilisations_nature_id_fkey FOREIGN KEY (nature_id) REFERENCES natures_immobilisation(id),
  constraint immobilisations_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES pieces(id) ON DELETE SET NULL,
  constraint immobilisations_cumul_repris_borne CHECK (((cumul_repris IS NULL) OR ((cumul_repris = round(cumul_repris, 2)) AND (cumul_repris >= (0)::numeric) AND (cumul_repris <= valeur)))),
  constraint immobilisations_cumul_repris_date CHECK ((((cumul_repris IS NULL) = (cumul_repris_au IS NULL)) AND ((cumul_repris_au IS NULL) OR ((EXTRACT(month FROM cumul_repris_au) = (12)::numeric) AND (EXTRACT(day FROM cumul_repris_au) = (31)::numeric) AND (cumul_repris_au >= date_acquisition))))),
  constraint immobilisations_cumul_repris_plan CHECK (((cumul_repris IS NULL) OR (cumul_repris_au IS NULL) OR (((cumul_repris = (0)::numeric) OR (cumul_repris_au >= COALESCE(date_mise_en_service, date_acquisition))) AND ((cumul_repris = valeur) OR ((((((EXTRACT(year FROM COALESCE(date_mise_en_service, date_acquisition)) * (360)::numeric) + ((EXTRACT(month FROM COALESCE(date_mise_en_service, date_acquisition)) - (1)::numeric) * (30)::numeric)) + LEAST(EXTRACT(day FROM COALESCE(date_mise_en_service, date_acquisition)), (30)::numeric)) - (1)::numeric) + ((360 * duree_annees))::numeric) >= ((EXTRACT(year FROM cumul_repris_au) * (360)::numeric) + (361)::numeric)))))),
  constraint immobilisations_duree_positive CHECK ((duree_annees > 0)),
  constraint immobilisations_valeur_au_centime CHECK ((valeur = round(valeur, 2))),
  constraint immobilisations_valeur_positive CHECK ((valeur > (0)::numeric))
);

-- Les deux clés étrangères en ON DELETE SET NULL sont exactement celles qui produisent les ruptures
-- de piste d'audit décrites dans CLAUDE.md : Postgres efface le lien sans un mot. La troisième,
-- `immobilisation_id`, est SANS action, et c'est voulu : une dotation ne se détache pas de son bien en
-- silence — un bien amorti se retire par `retirer_immobilisation`, qui emporte ses dotations. La
-- quatrième, `vehicule_id`, de même : un véhicule dont le forfait est écrit se retire par
-- `retirer_vehicule`, qui emporte son forfait. La cinquième, `declaration_tva_id`, de même : une
-- déclaration de TVA dont la liquidation est écrite se retire par `retirer_declaration_tva`, qui emporte
-- sa liquidation et remet à traiter les mouvements qui la paient. La sixième, `cotisation_id`, est EN
-- CASCADE : l'écriture du paiement d'une échéance depuis le compte personnel n'existe que par cette
-- échéance, et la supprimer emporte son écriture proposée — jamais une écriture validée, que
-- `ecritures_brouillon_intangibles` refuse de supprimer, ni l'échéance d'un exercice validé, que
-- `garder_cotisation_valide` refuse à la date du paiement.
--
-- RÉGÉNÉRÉE LE 01/10/2026 depuis le catalogue, après `dotations_aux_amortissements` (colonne
-- `immobilisation_id`, sa clé, ses deux contraintes, son index) — ligne 26.6, étape b. Une dotation ne
-- porte ni pièce ni mouvement, et tombe au 31 décembre. PUIS LE 04/10/2026, après
-- `ecritures_brouillon_vehicule` (colonne `vehicule_id`, sa clé, ses deux contraintes, son index) : un
-- forfait kilométrique ne porte ni pièce, ni mouvement, ni bien, et tombe lui aussi au 31 décembre. PUIS
-- ENCORE LE 04/10/2026, après `validation_des_exercices` (huit colonnes, une contrainte, deux index) : une
-- écriture validée porte son numéro dans son journal, sa date de validation et ce que son FEC lit, et une
-- écriture proposée n'en porte rien. Le déclencheur qui la rend intangible, `ecritures_brouillon_intangibles`,
-- vit dans cette migration-là : ce socle ne porte pas les déclencheurs d'une table. PUIS LE 06/10/2026, après
-- `liquidation_de_la_tva` (colonne `declaration_tva_id`, sa clé, sa contrainte, son index) — ligne 26.8 : la
-- liquidation d'une déclaration de TVA ne porte ni pièce, ni mouvement, ni bien, ni véhicule. PUIS LE
-- 09/10/2026, après `paiement_personnel_des_cotisations` (colonne `cotisation_id`, sa clé, sa contrainte, son
-- index) — ligne 26.6 : l'écriture d'une échéance de cotisation payée depuis le compte personnel ne porte ni
-- pièce, ni mouvement, ni bien, ni véhicule, ni déclaration de TVA. Son déclencheur,
-- `ecritures_brouillon_paiement_personnel`, vit dans cette migration-là. PUIS LE 07/12/2026, après
-- `ecritures_des_sorties` (conception 63, SORTIE3 : la colonne `sortie_id`, sa clé en cascade, trois contraintes, son index) :
-- l'écriture de la sortie d'un bien ne porte aucune autre source. Ses déclencheurs (la citation tenue dans son dossier, les lignes
-- réservées à `ecrire_sortie_d_immobilisation`) vivent dans cette migration-là.
-- PUIS LE 29/12/2026, après `solde_d_ouverture_d_un_compte_ajoute` (la n° 69, 349 ; BANQUE-NEUF-Q1 (A) : la colonne
-- `compte_bancaire_ajoute_id`, sa clé vers `comptes_bancaires`, quatre contraintes, son index) : l'écriture du solde d'ouverture
-- d'un compte ajouté ne porte aucune autre source. Ses déclencheurs vivent dans cette migration-là.
create table public.ecritures_brouillon (
  id uuid default gen_random_uuid() not null,
  dossier_id uuid not null,
  piece_id uuid,
  ligne_bancaire_id uuid,
  date date not null,
  compte text not null,
  libelle text not null,
  montant numeric not null,
  sens text not null,
  statut text default 'proposee'::text not null,
  created_at timestamp with time zone default now() not null,
  immobilisation_id uuid,
  vehicule_id uuid,
  valide_le timestamp with time zone,
  journal_code text,
  numero_ecriture integer,
  piece_ref text,
  piece_date date,
  compte_lib text,
  comp_aux_num text,
  comp_aux_lib text,
  declaration_tva_id uuid,
  cotisation_id uuid,
  encaissement_id uuid,
  facture_id uuid,
  operation_caisse_id uuid,
  date_reglement date,
  mode_reglement text,
  nature_operation text,
  poste_rattache text,
  identification_client text,
  ecriture_libre_id uuid,
  ouverture_compte_bancaire_id uuid,
  sortie_id uuid,
  compte_bancaire_ajoute_id uuid,
  constraint ecritures_brouillon_pkey PRIMARY KEY (id),
  constraint ecritures_brouillon_compte_bancaire_ajoute FOREIGN KEY (compte_bancaire_ajoute_id) REFERENCES comptes_bancaires(id),
  constraint ecritures_brouillon_cotisation_id_fkey FOREIGN KEY (cotisation_id) REFERENCES cotisations_declarees(id) ON DELETE CASCADE,
  constraint ecritures_brouillon_declaration_tva_id_fkey FOREIGN KEY (declaration_tva_id) REFERENCES declarations_tva(id),
  constraint ecritures_brouillon_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,
  constraint ecritures_brouillon_ecriture_libre_id_fkey FOREIGN KEY (ecriture_libre_id) REFERENCES ecritures_libres(id),
  constraint ecritures_brouillon_encaissement_id_fkey FOREIGN KEY (encaissement_id) REFERENCES encaissements_factures(id),
  constraint ecritures_brouillon_facture_id_fkey FOREIGN KEY (facture_id) REFERENCES factures_emises(id),
  constraint ecritures_brouillon_immobilisation_id_fkey FOREIGN KEY (immobilisation_id) REFERENCES immobilisations(id),
  constraint ecritures_brouillon_ligne_bancaire_id_fkey FOREIGN KEY (ligne_bancaire_id) REFERENCES lignes_bancaires(id) ON DELETE SET NULL,
  constraint ecritures_brouillon_operation_caisse_id_fkey FOREIGN KEY (operation_caisse_id) REFERENCES operations_caisse(id) ON DELETE CASCADE,
  constraint ecritures_brouillon_ouverture_compte_bancaire FOREIGN KEY (ouverture_compte_bancaire_id) REFERENCES comptes_bancaires(id),
  constraint ecritures_brouillon_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES pieces(id) ON DELETE SET NULL,
  constraint ecritures_brouillon_sortie FOREIGN KEY (sortie_id) REFERENCES sorties_d_immobilisations(id) ON DELETE CASCADE,
  constraint ecritures_brouillon_vehicule_id_fkey FOREIGN KEY (vehicule_id) REFERENCES vehicules(id),
  constraint ecritures_brouillon_caisse_sans_autre_source CHECK (((operation_caisse_id IS NULL) OR ((ligne_bancaire_id IS NULL) AND (immobilisation_id IS NULL) AND (vehicule_id IS NULL) AND (declaration_tva_id IS NULL) AND (cotisation_id IS NULL) AND (encaissement_id IS NULL) AND (facture_id IS NULL)))),
  constraint ecritures_brouillon_champs_bnc_du_fec CHECK ((((statut = 'proposee'::text) AND (date_reglement IS NULL) AND (mode_reglement IS NULL) AND (nature_operation IS NULL) AND (poste_rattache IS NULL) AND (identification_client IS NULL)) OR ((statut = 'validee'::text) AND ((mode_reglement IS NULL) OR (mode_reglement = ANY (ARRAY['Banque'::text, 'Espèces'::text, 'Compte personnel'::text, 'Virement'::text, 'Chèque'::text, 'Carte bancaire'::text, 'Prélèvement'::text, 'Effet'::text, 'Compensation'::text, 'Autre'::text, 'Sans règlement'::text]))) AND ((nature_operation IS NULL) OR (nature_operation = ANY (ARRAY['Recette'::text, 'Dépense'::text, 'Recette et dépense'::text, 'Acquisition d''immobilisation'::text, 'Apport de l''exploitant'::text, 'Prélèvement de l''exploitant'::text, 'Échéance d''emprunt'::text, 'Déblocage d''emprunt'::text, 'Cotisation sociale'::text, 'Opération de bilan'::text, 'Versement d''espèces'::text, 'Retrait d''espèces pour la caisse'::text, 'Paiement de TVA'::text, 'Remboursement de TVA'::text, 'Liquidation de TVA'::text, 'Dotation aux amortissements'::text, 'Frais de véhicule (barème)'::text, 'À-nouveaux'::text, 'TVA due sur facture'::text, 'Annulation de recette'::text, 'Remise en banque'::text]))) AND ((poste_rattache IS NULL) OR ((nature_operation IS NOT NULL) AND (((compte ~ '^7[0-9]{2}'::text) AND (poste_rattache = ANY (ARRAY['Recettes'::text, 'Recettes encaissées y compris les remboursements de frais'::text, 'Produits financiers'::text, 'Gains divers'::text, 'Indemnités journalières'::text]))) OR ((compte ~ '^6[0-9]{2}'::text) AND (poste_rattache = ANY (ARRAY['Débours payés pour le compte des clients'::text, 'Débours'::text, 'Honoraires rétrocédés'::text, 'Rétrocessions'::text, 'Achats'::text, 'Salaires nets et avantages en nature'::text, 'Salaires'::text, 'Charges sociales sur salaires'::text, 'Taxe sur la valeur ajoutée'::text, 'TVA'::text, 'Contribution économique territoriale'::text, 'CET'::text, 'Autres impôts'::text, 'Impôts et taxes'::text, 'Contribution sociale généralisée déductible'::text, 'CSG déductible'::text, 'Loyer et charges locatives'::text, 'Loyers et charges locatives'::text, 'Location de matériel et de mobilier'::text, 'Redevances de collaboration'::text, 'Entretien et réparations'::text, 'Personnel intérimaire'::text, 'Petit outillage'::text, 'Chauffage, eau, gaz, électricité'::text, 'Honoraires ne constituant pas des rétrocessions'::text, 'Primes d''assurance'::text, 'Primes d''assurances'::text, 'Assurance'::text, 'Frais de véhicules'::text, 'Autres frais de déplacements'::text, 'Frais de déplacement'::text, 'Frais de déplacements'::text, 'Indemnités kilométriques'::text, 'Cotisations sociales personnelles'::text, 'Charges sociales personnelles'::text, 'Cotisations facultatives Madelin'::text, 'Plan d''épargne retraite'::text, 'Frais de réception, de représentation et de congrès'::text, 'Frais de réception, de représentation'::text, 'Fournitures de bureau, frais de documentation, de correspondance et de téléphone'::text, 'Fournitures de bureau'::text, 'Frais d''actes et de contentieux'::text, 'Cotisations syndicales et professionnelles'::text, 'Autres frais divers de gestion'::text, 'Frais divers de gestion'::text, 'Divers'::text, 'Frais financiers'::text, 'Pertes diverses'::text, 'Amortissements'::text, 'Dotation aux amortissements'::text])))))) AND ((identification_client IS NULL) OR ((identification_client <> ''::text) AND (identification_client = btrim(identification_client)) AND (identification_client !~ '[[:cntrl:]]'::text)))))),
  constraint ecritures_brouillon_compte_au_plan_general CHECK ((compte ~ '^[1-8][0-9]{2}'::text)),
  constraint ecritures_brouillon_cotisation_sans_autre_source CHECK (((cotisation_id IS NULL) OR ((piece_id IS NULL) AND (ligne_bancaire_id IS NULL) AND (immobilisation_id IS NULL) AND (vehicule_id IS NULL) AND (declaration_tva_id IS NULL)))),
  constraint ecritures_brouillon_dotation_au_31_decembre CHECK (((immobilisation_id IS NULL) OR ((EXTRACT(month FROM date) = (12)::numeric) AND (EXTRACT(day FROM date) = (31)::numeric)))),
  constraint ecritures_brouillon_dotation_sans_piece_ni_mouvement CHECK (((immobilisation_id IS NULL) OR ((piece_id IS NULL) AND (ligne_bancaire_id IS NULL)))),
  constraint ecritures_brouillon_forfait_au_31_decembre CHECK (((vehicule_id IS NULL) OR ((EXTRACT(month FROM date) = (12)::numeric) AND (EXTRACT(day FROM date) = (31)::numeric)))),
  constraint ecritures_brouillon_forfait_sans_piece_ni_mouvement CHECK (((vehicule_id IS NULL) OR ((piece_id IS NULL) AND (ligne_bancaire_id IS NULL) AND (immobilisation_id IS NULL)))),
  constraint ecritures_brouillon_libre_hors_de_l_ouverture CHECK (((ecriture_libre_id IS NULL) OR (ouverture_compte_bancaire_id IS NULL))),
  constraint ecritures_brouillon_libre_hors_des_sorties CHECK (((ecriture_libre_id IS NULL) OR (sortie_id IS NULL))),
  constraint ecritures_brouillon_libre_hors_du_solde_d_ouverture CHECK (((ecriture_libre_id IS NULL) OR (compte_bancaire_ajoute_id IS NULL))),
  constraint ecritures_brouillon_libre_sans_autre_source CHECK (((ecriture_libre_id IS NULL) OR (num_nonnulls(piece_id, ligne_bancaire_id, immobilisation_id, vehicule_id, declaration_tva_id, cotisation_id, encaissement_id, facture_id, operation_caisse_id) = 0))),
  constraint ecritures_brouillon_liquidation_sans_autre_source CHECK (((declaration_tva_id IS NULL) OR ((piece_id IS NULL) AND (ligne_bancaire_id IS NULL) AND (immobilisation_id IS NULL) AND (vehicule_id IS NULL)))),
  constraint ecritures_brouillon_montant_positif CHECK ((montant > (0)::numeric)),
  constraint ecritures_brouillon_ouverture_eclatee CHECK (((ouverture_compte_bancaire_id IS NULL) OR ((num_nonnulls(piece_id, ligne_bancaire_id, immobilisation_id, vehicule_id, declaration_tva_id, cotisation_id, encaissement_id, facture_id, operation_caisse_id) = 0) AND (EXTRACT(month FROM date) = (1)::numeric) AND (EXTRACT(day FROM date) = (1)::numeric)))),
  constraint ecritures_brouillon_ouverture_hors_du_solde_d_ouverture CHECK (((ouverture_compte_bancaire_id IS NULL) OR (compte_bancaire_ajoute_id IS NULL))),
  constraint ecritures_brouillon_sens_check CHECK ((sens = ANY (ARRAY['debit'::text, 'credit'::text]))),
  constraint ecritures_brouillon_solde_d_ouverture_sans_autre_source CHECK (((compte_bancaire_ajoute_id IS NULL) OR (num_nonnulls(piece_id, ligne_bancaire_id, immobilisation_id, vehicule_id, declaration_tva_id, cotisation_id, encaissement_id, facture_id, operation_caisse_id) = 0))),
  constraint ecritures_brouillon_sortie_hors_de_l_ouverture CHECK (((sortie_id IS NULL) OR (ouverture_compte_bancaire_id IS NULL))),
  constraint ecritures_brouillon_sortie_hors_du_solde_d_ouverture CHECK (((sortie_id IS NULL) OR (compte_bancaire_ajoute_id IS NULL))),
  constraint ecritures_brouillon_sortie_sans_autre_source CHECK (((sortie_id IS NULL) OR (num_nonnulls(piece_id, ligne_bancaire_id, immobilisation_id, vehicule_id, declaration_tva_id, cotisation_id, encaissement_id, facture_id, operation_caisse_id) = 0))),
  constraint ecritures_brouillon_statut_check CHECK ((statut = ANY (ARRAY['proposee'::text, 'validee'::text]))),
  constraint ecritures_brouillon_validation_complete CHECK ((((statut = 'proposee'::text) AND (valide_le IS NULL) AND (journal_code IS NULL) AND (numero_ecriture IS NULL) AND (piece_ref IS NULL) AND (piece_date IS NULL) AND (compte_lib IS NULL) AND (comp_aux_num IS NULL) AND (comp_aux_lib IS NULL)) OR ((statut = 'validee'::text) AND (valide_le IS NOT NULL) AND (journal_code = ANY (ARRAY['AC'::text, 'VE'::text, 'BQ'::text, 'OD'::text])) AND (numero_ecriture >= 1) AND (btrim(piece_ref) <> ''::text) AND (piece_date IS NOT NULL) AND (btrim(compte_lib) <> ''::text) AND ((comp_aux_num IS NULL) = (comp_aux_lib IS NULL)) AND ((comp_aux_num IS NULL) OR ((btrim(comp_aux_num) <> ''::text) AND (btrim(comp_aux_lib) <> ''::text))))))
);

-- ─────────────────────────────── 3. index hors contraintes

CREATE INDEX documents_divers_dossier_deposant_idx ON public.documents_divers USING btree (dossier_id, deposant);
CREATE INDEX documents_divers_dossier_hash_idx ON public.documents_divers USING btree (dossier_id, storage_hash);
CREATE INDEX documents_divers_storage_path_idx ON public.documents_divers USING btree (storage_path);
CREATE UNIQUE INDEX immobilisations_piece_unique ON public.immobilisations USING btree (piece_id) WHERE (piece_id IS NOT NULL);
CREATE INDEX lignes_bancaires_dossier_id_idx ON public.lignes_bancaires USING btree (dossier_id);
CREATE INDEX lignes_bancaires_statut_idx ON public.lignes_bancaires USING btree (statut);
CREATE INDEX lignes_bancaires_categorie_id_idx ON public.lignes_bancaires USING btree (categorie_id);
CREATE INDEX lignes_bancaires_emprunt_id_idx ON public.lignes_bancaires USING btree (emprunt_id);
CREATE INDEX lignes_bancaires_declaration_tva_id_idx ON public.lignes_bancaires USING btree (declaration_tva_id);
CREATE INDEX lignes_bancaires_compte_bancaire_id_idx ON public.lignes_bancaires USING btree (compte_bancaire_id);
CREATE INDEX ecritures_brouillon_ligne_bancaire_id_idx ON public.ecritures_brouillon USING btree (ligne_bancaire_id);
CREATE INDEX ecritures_brouillon_immobilisation_id_idx ON public.ecritures_brouillon USING btree (immobilisation_id);
CREATE INDEX ecritures_brouillon_vehicule_id_idx ON public.ecritures_brouillon USING btree (vehicule_id);
CREATE INDEX ecritures_brouillon_operation_caisse_id_idx ON public.ecritures_brouillon USING btree (operation_caisse_id) WHERE (operation_caisse_id IS NOT NULL);
CREATE INDEX ecritures_brouillon_declaration_tva_id_idx ON public.ecritures_brouillon USING btree (declaration_tva_id);
CREATE INDEX ecritures_brouillon_cotisation_id_idx ON public.ecritures_brouillon USING btree (cotisation_id);
CREATE INDEX ecritures_brouillon_encaissement_id_idx ON public.ecritures_brouillon USING btree (encaissement_id) WHERE (encaissement_id IS NOT NULL);
CREATE INDEX ecritures_brouillon_facture_id_idx ON public.ecritures_brouillon USING btree (facture_id) WHERE (facture_id IS NOT NULL);
CREATE INDEX ecritures_brouillon_ecriture_libre ON public.ecritures_brouillon USING btree (ecriture_libre_id) WHERE (ecriture_libre_id IS NOT NULL);
CREATE INDEX ecritures_brouillon_ouverture_compte_bancaire_id_idx ON public.ecritures_brouillon USING btree (ouverture_compte_bancaire_id);
CREATE INDEX ecritures_brouillon_sortie_id_idx ON public.ecritures_brouillon USING btree (sortie_id) WHERE (sortie_id IS NOT NULL);
CREATE INDEX ecritures_brouillon_compte_bancaire_ajoute_id_idx ON public.ecritures_brouillon USING btree (compte_bancaire_ajoute_id) WHERE (compte_bancaire_ajoute_id IS NOT NULL);
CREATE INDEX ecritures_brouillon_dossier_date_idx ON public.ecritures_brouillon USING btree (dossier_id, date);
CREATE INDEX ecritures_brouillon_piece_validee_idx ON public.ecritures_brouillon USING btree (piece_id) WHERE (statut = 'validee'::text);

-- ─────────────────────────────── 4. RLS
--
-- SANS CE BLOC, LES DOUZE TABLES SERAIENT GRANDES OUVERTES. Une table restaurée sans RLS n'est pas
-- une table « à sécuriser plus tard » : elle est lisible par tout Internet muni de la clé publique,
-- et rien ne le signale. C'est la moitié la plus coûteuse à oublier d'une reconstruction.

alter table public.cotisations_declarees enable row level security;
alter table public.documents_divers enable row level security;
alter table public.ecritures_brouillon enable row level security;
alter table public.immobilisations enable row level security;
alter table public.informations_dossier enable row level security;
alter table public.lignes_bancaires enable row level security;
alter table public.natures_immobilisation enable row level security;
alter table public.references_annuelles enable row level security;
alter table public.references_postes_annuels enable row level security;
alter table public.regles_bancaires_ignorees enable row level security;
alter table public.sous_dossiers enable row level security;
alter table public.tiers_categories enable row level security;

-- ─────────────────────────────── 5. policies
--
-- REPRODUITES TELLES QUE LE CATALOGUE LES REND, sans reformatage — clause `to` comprise. Le 10/10/2026,
-- 70 des 73 policies du schéma portaient `to public` (voir CLAUDE.md) ; le 19/12/2026, la migration
-- `policies_anciennes_aux_seuls_connectes` (328) a passé les cinquante-trois qui restaient, dont les
-- dix-sept d'ici, à `authenticated`, leur prédicat inchangé. Ce qui ferme l'accès reste le PRÉDICAT :
-- `admin_du_dossier(...)` rend `false` sans session.
--
-- LE NON-REFORMATAGE EST CE QUI REND CE FICHIER VÉRIFIABLE : tout est copié du rendu de
-- `pg_policies`, donc `supabase/essais/socle.py` peut régénérer depuis la base et comparer AU
-- CARACTÈRE PRÈS. Une version « propre » écrite à la main serait sémantiquement équivalente et
-- invérifiable — c'est-à-dire exactement le genre de plan de reprise qu'on croit avoir.

create policy "cotisations_declarees_all" on public.cotisations_declarees
  for all to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

create policy "membres peuvent lire leurs cotisations" on public.cotisations_declarees
  for select to authenticated
  using (client_du_dossier(dossier_id, 'dossier'::text));

create policy "documents_divers_admins_all" on public.documents_divers
  for all to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

create policy "membres peuvent deposer des documents" on public.documents_divers
  for insert to authenticated
  with check (((deposant = ( SELECT auth.uid() AS uid)) AND client_du_dossier(dossier_id, 'membre'::text) AND fichier_neuf_de_l_appelant(storage_path)));

create policy "membres peuvent lire leurs documents" on public.documents_divers
  for select to authenticated
  using ((client_du_dossier(dossier_id, 'dossier'::text) OR ((deposant = ( SELECT auth.uid() AS uid)) AND client_du_dossier(dossier_id, 'membre'::text))));

create policy "ecritures_brouillon_all" on public.ecritures_brouillon
  for all to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

create policy "immobilisations_all" on public.immobilisations
  for all to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

create policy "informations_dossier_admins_all" on public.informations_dossier
  for all to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

create policy "membres peuvent deposer leurs informations" on public.informations_dossier
  for insert to authenticated
  with check (client_du_dossier(dossier_id, 'dossier'::text));

create policy "membres peuvent lire leurs informations" on public.informations_dossier
  for select to authenticated
  using (client_du_dossier(dossier_id, 'dossier'::text));

create policy "membres peuvent modifier leurs informations" on public.informations_dossier
  for update to authenticated
  using (client_du_dossier(dossier_id, 'dossier'::text))
  with check (client_du_dossier(dossier_id, 'dossier'::text));

create policy "lignes_bancaires_all" on public.lignes_bancaires
  for all to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

-- RÉGÉNÉRÉE LE 10/10/2026 depuis le catalogue, après `lectures_bancaires_au_droit_banque` (espace client, étape P7) : la
-- lecture des mouvements par un accès client passe au droit « Banque », et à `authenticated` (son prédicat appelle une
-- fonction que l'anonyme n'exécute pas). Avant elle : `for select to public`, `exists (memberships …)` sur le dossier.
create policy "membres peuvent lire leurs lignes bancaires" on public.lignes_bancaires
  for select to authenticated
  using (client_du_dossier(dossier_id, 'banque'::text));

create policy "natures_immobilisation_delete" on public.natures_immobilisation
  for delete to authenticated
  using ((((dossier_id IS NULL) AND is_super_admin()) OR ((dossier_id IS NOT NULL) AND admin_du_dossier(dossier_id))));

create policy "natures_immobilisation_select" on public.natures_immobilisation
  for select to authenticated
  using (((dossier_id IS NULL) OR admin_du_dossier(dossier_id)));

create policy "natures_immobilisation_update" on public.natures_immobilisation
  for update to authenticated
  using ((((dossier_id IS NULL) AND is_super_admin()) OR ((dossier_id IS NOT NULL) AND admin_du_dossier(dossier_id))))
  with check ((((dossier_id IS NULL) AND is_super_admin()) OR ((dossier_id IS NOT NULL) AND admin_du_dossier(dossier_id))));

create policy "natures_immobilisation_write" on public.natures_immobilisation
  for insert to authenticated
  with check ((((dossier_id IS NULL) AND is_super_admin()) OR ((dossier_id IS NOT NULL) AND admin_du_dossier(dossier_id))));

create policy "membres peuvent lire leurs references annuelles" on public.references_annuelles
  for select to authenticated
  using (client_du_dossier(dossier_id, 'dossier'::text));

create policy "references_annuelles_all" on public.references_annuelles
  for all to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

create policy "membres peuvent lire leurs references postes" on public.references_postes_annuels
  for select to authenticated
  using (client_du_dossier(dossier_id, 'dossier'::text));

create policy "references_postes_annuels_all" on public.references_postes_annuels
  for all to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

create policy "regles_bancaires_ignorees_all" on public.regles_bancaires_ignorees
  for all to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

create policy "sous_dossiers_delete" on public.sous_dossiers
  for delete to authenticated
  using (admin_du_dossier(dossier_id));

create policy "sous_dossiers_insert" on public.sous_dossiers
  for insert to authenticated
  with check (admin_du_dossier(dossier_id));

create policy "sous_dossiers_select" on public.sous_dossiers
  for select to authenticated
  using ((admin_du_dossier(dossier_id) OR client_du_dossier(dossier_id, 'dossier'::text)));

create policy "sous_dossiers_update" on public.sous_dossiers
  for update to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

create policy "tiers_categories_select" on public.tiers_categories
  for select to authenticated
  using ((admin_du_dossier(dossier_id) OR client_du_dossier(dossier_id, 'dossier'::text)));

create policy "tiers_categories_update" on public.tiers_categories
  for update to authenticated
  using (admin_du_dossier(dossier_id))
  with check (admin_du_dossier(dossier_id));

create policy "tiers_categories_write" on public.tiers_categories
  for insert to authenticated
  with check (admin_du_dossier(dossier_id));
