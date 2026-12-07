import { formatDate, formatMoney } from './format'
import {
  CATEGORIES_DU_GROUPE_III, deductionsDuMedecinConventionne,
  type CategorieDuGroupeIII, type Deduction, type DepotDeLa2035, type EntreeDesDeductions, type Exercice, type Secteur,
} from './deductionsDuMedecinConventionne'
import {
  CONTRAINTES_DES_DEDUCTIONS_DU_MEDECIN, DERNIERE_ANNEE_EN_BASE, HONORAIRES_MAXIMUM_EN_CENTIMES, PREMIERE_ANNEE_EN_BASE,
  REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN, VALEURS_DES_DEDUCTIONS_DU_MEDECIN,
} from './deductionsDuMedecinEnBase'
import { codeNafLu } from './sectionAssuranceMaladie'
import { centimesSaisis } from './sortieDImmobilisationVue'
import { exerciceQuiFige } from './validationExercice'

// LES DÉDUCTIONS DU MÉDECIN CONVENTIONNÉ, À L'ÉCRAN (conception 67, § 6 et § 9, MEDS3 de l'écran) : la règle et les mots de la
// section de l'onglet Clôture, purs — ni lecture, ni écriture, ni horloge. Quatre choses :
//   1. la forme d'une ligne de `deductions_du_medecin` telle que la base l'écrit (`deductionsDeLaLigne`), et la liste de ses
//      colonnes, confrontée au texte de la préparée 31 (deductionsDuMedecinVue.test.ts) ;
//   2. sur quels dossiers la section s'offre (`sectionOfferte`) : un code NAF de médecin, ou des lignes déjà en base ;
//   3. le jugement d'une saisie TELLE QU'ELLE PART (`jugerLaSaisie`) : chaque refus de la garde (mot pour mot) et chaque contrainte
//      de ligne de la préparée, dit avant le clic, chacun nommé (`source`) pour que le test les confronte un à un. L'écran n'envoie
//      jamais la date de l'option des 2 %, `cree_par` ni `cree_le` (MEDS2-Q4 (B) : la base les impose, sauf à l'insertion du super-administrateur, la restauration) ;
//   4. ce que le module de calcul (`lib/deductionsDuMedecinConventionne.ts`) rend pour une ligne (`calculDeLaLigne`) : DG et DH en
//      montant, DF jugé sur ses conditions seulement — son assiette (les recettes brutes de la 2035-A, MEDS1-Q2) et les frais qu'il
//      couvre (MEDS3, MEDS1-Q9) ne sont pas lus ici, et le montant ne se dit pas tant que la 2035 ne le calcule pas (MEDS4).
// Rien d'ici n'entre dans la 2035 : le report dans les saisies du cabinet est le lot suivant (MEDS4).

/** Une ligne de `deductions_du_medecin`, telle que la base l'écrit et que l'écran la lit. */
export type DeductionsDuMedecinEnBase = {
  id: string
  dossier_id: string
  annee: number
  secteur: Secteur | null
  categorie: CategorieDuGroupeIII | null
  option_2_pourcent: boolean | null
  /** Tenue par la base (la garde) : l'instant où l'option a été dite ou changée pour la dernière fois. Jamais écrite d'ici. */
  option_2_pourcent_saisie_le: string | null
  /** `bigint` : PostgREST le rend en nombre ; une autre forme rend la lecture illisible. */
  honoraires_conventionnels_centimes: number | null
  depot_de_la_2035: DepotDeLa2035 | null
  /** Tenue par la garde à chaque mise à jour : la version qu'une modification ou un retrait retient (lib/versionLue.ts). */
  modifiee_le: string
}

/** Les colonnes que l'écran lit, nommées (jamais `*`) : celles de la préparée, sans l'auteur ni la création. */
export const COLONNES_DES_DEDUCTIONS_DU_MEDECIN = 'id, dossier_id, annee, secteur, categorie, option_2_pourcent, '
  + 'option_2_pourcent_saisie_le, honoraires_conventionnels_centimes, depot_de_la_2035, modifiee_le'

/** Les cinq colonnes que le cabinet déclare : ce que la modification réécrit, ni plus ni moins. */
export type ChampsDeclares = Pick<DeductionsDuMedecinEnBase,
  'secteur' | 'categorie' | 'option_2_pourcent' | 'honoraires_conventionnels_centimes' | 'depot_de_la_2035'>

/** Ce que la pose écrit : les champs déclarés, le dossier et l'année — jamais la date de l'option ni les traces (MEDS2-Q4). */
export type LigneEcrite = ChampsDeclares & { dossier_id: string; annee: number }

const dans = <T extends string>(liste: readonly T[], v: unknown): v is T => typeof v === 'string' && (liste as readonly string[]).includes(v)

/** La ligne lue, ou nulle quand elle n'a pas la forme que la base écrit (la lecture se dit alors illisible). */
export function deductionsDeLaLigne(l: unknown, dossierId: string): DeductionsDuMedecinEnBase | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  const centimes = r.honoraires_conventionnels_centimes
  if (typeof r.id !== 'string' || r.dossier_id !== dossierId || !Number.isSafeInteger(r.annee)
      || !(r.secteur === null || dans(VALEURS_DES_DEDUCTIONS_DU_MEDECIN.secteur, r.secteur))
      || !(r.categorie === null || dans(VALEURS_DES_DEDUCTIONS_DU_MEDECIN.categorie, r.categorie))
      || !(r.option_2_pourcent === null || typeof r.option_2_pourcent === 'boolean')
      || !(r.option_2_pourcent_saisie_le === null || typeof r.option_2_pourcent_saisie_le === 'string')
      || !(centimes === null || (Number.isSafeInteger(centimes) && (centimes as number) >= 0))
      || !(r.depot_de_la_2035 === null || dans(VALEURS_DES_DEDUCTIONS_DU_MEDECIN.depot_de_la_2035, r.depot_de_la_2035))
      || typeof r.modifiee_le !== 'string') return null
  return r as unknown as DeductionsDuMedecinEnBase
}

// ── Sur quels dossiers ─────────────────────────────────────────────────────────────────────────────────────────────────────

// INSEE, NAF rév. 2 (décret n° 2007-1888 du 26 décembre 2007), groupes 86.2 : 86.21Z « Activité des médecins généralistes »,
// 86.22A « Activités de radiodiagnostic et de radiothérapie », 86.22B « Activités chirurgicales », 86.22C « Autres activités des
// médecins spécialistes ». Le dentiste (86.23Z) et le paramédical (86.90) n'ont pas ces déductions (BOI-BNC-SECT-40, § 20).
export const CODES_NAF_DES_MEDECINS: readonly string[] = ['86.21Z', '86.22A', '86.22B', '86.22C']

export type SectionDesDeductions =
  | { offerte: true; raison: 'medecin' | 'lignes' }
  | { offerte: false; raison: 'non-lu' | 'hors-medecin'; phrase: null }
  | { offerte: false; raison: 'absent' | 'illisible'; phrase: string }

/**
 * La section s'offre sur un code NAF de médecin LU, ou dès qu'une ligne du dossier est lue (une règle d'affichage ne cache jamais
 * des données en base, la règle de NOE4Q1-Q2 (A)). Un code absent ou illisible se dit en une phrase (jamais le silence : un
 * médecin dont le code manque) ; un code lisible d'une autre activité tait la section (MEDS3-Q1). `codeNaf` : `undefined` tant que
 * le dossier n'est pas lu. `aDesLignes` : vrai seulement si une ligne a été LUE.
 */
export function sectionOfferte(codeNaf: string | null | undefined, aDesLignes: boolean): SectionDesDeductions {
  if (aDesLignes) return { offerte: true, raison: 'lignes' }
  if (codeNaf === undefined) return { offerte: false, raison: 'non-lu', phrase: null }
  const fin = 'les déductions du médecin conventionné (DF, DG, DH de la 2035-B) ne s’offrent qu’à un médecin (86.21Z, 86.22A à 86.22C) : '
    + 'dites le code dans l’onglet Informations.'
  if (codeNaf === null || codeNaf.trim() === '') return { offerte: false, raison: 'absent', phrase: `Le code NAF du dossier n’est pas dit : ${fin}` }
  const code = codeNafLu(codeNaf)
  if (code === null) return { offerte: false, raison: 'illisible', phrase: `Le code NAF du dossier n’a pas la forme d’un code NAF : ${fin}` }
  return CODES_NAF_DES_MEDECINS.includes(code) ? { offerte: true, raison: 'medecin' } : { offerte: false, raison: 'hors-medecin', phrase: null }
}

/**
 * Le mode d'exercice, tiré de la forme juridique du dossier (MEDS2-Q2 (A), tranchée le 07/12/2026) : « 1000 »
 * (entrepreneur individuel, `CATEGORIE_ENTREPRENEUR_INDIVIDUEL`), individuel ; toute autre catégorie, une société — hors du calcul
 * (§ 150 et 220) ; nulle ou vide, `undefined`, que le module refuse sous ses mots (« … manque »).
 */
export function exerciceDeLaForme(formeJuridique: string | null): Exercice | undefined {
  if (formeJuridique === null || formeJuridique.trim() === '') return undefined
  return formeJuridique.trim() === '1000' ? 'individuel' : 'societe_de_personnes'
}

// ── La saisie ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Les champs du formulaire, tels que l'écran les tient (vides : non dits). */
export interface SaisieDesDeductions {
  secteur: '' | Secteur
  categorie: '' | CategorieDuGroupeIII
  option: '' | 'oui' | 'non'
  /** En euros, virgule ou point, deux décimales au plus ; vide : non dits. */
  honoraires: string
  depot: '' | DepotDeLa2035
}

export const SAISIE_VIERGE: SaisieDesDeductions = { secteur: '', categorie: '', option: '', honoraires: '', depot: '' }

/** Des centimes, tels que la saisie les écrit (« 84250,00 »). */
export const enEurosSaisis = (centimes: number) => `${Math.floor(centimes / 100)},${String(centimes % 100).padStart(2, '0')}`

/** La saisie d'une ligne lue : ce que « Modifier » remplit. */
export function saisieDeLaLigne(l: DeductionsDuMedecinEnBase): SaisieDesDeductions {
  return {
    secteur: l.secteur ?? '', categorie: l.categorie ?? '',
    option: l.option_2_pourcent === null ? '' : l.option_2_pourcent ? 'oui' : 'non',
    honoraires: l.honoraires_conventionnels_centimes === null ? '' : enEurosSaisis(l.honoraires_conventionnels_centimes),
    depot: l.depot_de_la_2035 ?? '',
  }
}

export const LIBELLES_DES_SECTEURS: Readonly<Record<Secteur, string>> = {
  secteur_1: 'Secteur I (droit à dépassement compris)', secteur_2: 'Secteur II', non_conventionne: 'Non conventionné',
}
export const LIBELLES_DES_CATEGORIES: Readonly<Record<CategorieDuGroupeIII, string>> = {
  omnipraticien: 'Omnipraticien', specialiste_medical: 'Spécialiste médical',
  chirurgien: 'Chirurgien ou spécialiste chirurgical', electroradiologiste_qualifie: 'Électroradiologiste qualifié',
}
export const LIBELLES_DES_DEPOTS: Readonly<Record<DepotDeLa2035, string>> = {
  deposee_dans_le_delai: 'Déposée dans le délai légal', deposee_hors_delai: 'Déposée hors délai', pas_encore_deposee: 'Pas encore déposée',
}

/** Ce que le jugement sait de la base, lu en entier par la section. */
export interface ContexteDeLaSaisie {
  dossierId: string
  annee: number
  anneesValidees: readonly number[]
  /** Toutes les lignes du dossier, lues en entier. */
  lignes: readonly DeductionsDuMedecinEnBase[]
  /** La ligne qu'une modification remplace ; nulle pour une pose. */
  remplace: DeductionsDuMedecinEnBase | null
}

/** D'où vient un refus : une clé de la garde, une contrainte de la préparée, ou la saisie elle-même. */
export type SourceDuRefus =
  | { garde: keyof typeof REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN }
  | { contrainte: (typeof CONTRAINTES_DES_DEDUCTIONS_DU_MEDECIN)[number] }
  | { saisie: 'nombre' | 'vide' | 'inchangee' }

export type JugementDeLaSaisie =
  | { ok: true; champs: ChampsDeclares; ligne: LigneEcrite }
  | { ok: false; refus: string; source: SourceDuRefus; vide: boolean }

const refuse = (refus: string, source: SourceDuRefus, vide = false): JugementDeLaSaisie => ({ ok: false, refus, source, vide })
const avecFige = (gabarit: string, fige: string) => gabarit.replace('%', fige)

/** Ce qui retient tout geste de l'année, avant toute saisie : une année figée (la garde), une année hors de la table. */
export function gesteRetenu(c: Pick<ContexteDeLaSaisie, 'annee' | 'anneesValidees'>, aUneLigne: boolean): { refus: string; source: SourceDuRefus } | null {
  if (c.annee < PREMIERE_ANNEE_EN_BASE || c.annee > DERNIERE_ANNEE_EN_BASE) {
    return {
      refus: `Les déductions du médecin ne se disent que pour les années ${PREMIERE_ANNEE_EN_BASE} à ${DERNIERE_ANNEE_EN_BASE} : avant ${PREMIERE_ANNEE_EN_BASE}, `
        + 'la règle du non-cumul n’est pas celle que l’application calcule.',
      source: { contrainte: 'deductions_du_medecin_annee' },
    }
  }
  const fige = exerciceQuiFige(c.annee, c.anneesValidees)
  if (fige === null) return null
  return aUneLigne
    ? { refus: avecFige(REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN.changeeFigee, fige), source: { garde: 'changeeFigee' } }
    : { refus: avecFige(REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN.poseeFigee, fige), source: { garde: 'poseeFigee' } }
}

/** Le refus d'un retrait, avant le clic : celui de la garde sur une année figée. */
export function retraitRetenu(l: DeductionsDuMedecinEnBase, anneesValidees: readonly number[]): string | null {
  const fige = exerciceQuiFige(l.annee, anneesValidees)
  return fige === null ? null : avecFige(REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN.retireeFigee, fige)
}

/** Une saisie TELLE QU'ELLE PART, jugée par chaque refus de la base, dans l'ordre où elle les dirait. */
export function jugerLaSaisie(s: SaisieDesDeductions, c: ContexteDeLaSaisie): JugementDeLaSaisie {
  if (c.remplace !== null && (c.remplace.dossier_id !== c.dossierId || c.remplace.annee !== c.annee)) {
    return refuse(REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN.changementDeDossierOuDAnnee, { garde: 'changementDeDossierOuDAnnee' })
  }
  const retenu = gesteRetenu(c, c.remplace !== null)
  if (retenu !== null) return refuse(retenu.refus, retenu.source)
  if (c.remplace === null && c.lignes.some((l) => l.annee === c.annee)) {
    return refuse(`Les données des déductions du médecin de ${c.annee} sont déjà dites : modifiez-les.`, { contrainte: 'deductions_du_medecin_un_par_exercice' })
  }
  const honoraires = centimesSaisis(s.honoraires)
  if (honoraires === undefined) {
    return refuse('Les honoraires conventionnels s’écrivent en euros, deux décimales au plus (« 84 250,00 »), sans signe.', { saisie: 'nombre' })
  }
  if (honoraires !== null && (honoraires < 0 || honoraires > HONORAIRES_MAXIMUM_EN_CENTIMES)) {
    return refuse(`Les honoraires conventionnels ne dépassent pas ${formatMoney(HONORAIRES_MAXIMUM_EN_CENTIMES / 100)}.`, { contrainte: 'deductions_du_medecin_honoraires' })
  }
  if (s.secteur !== '' && !dans(VALEURS_DES_DEDUCTIONS_DU_MEDECIN.secteur, s.secteur)) {
    return refuse('Ce secteur n’est pas de la liste.', { contrainte: 'deductions_du_medecin_secteur' })
  }
  if (s.categorie !== '' && !dans(VALEURS_DES_DEDUCTIONS_DU_MEDECIN.categorie, s.categorie)) {
    return refuse('Cette catégorie n’est pas de la liste.', { contrainte: 'deductions_du_medecin_categorie' })
  }
  if (s.depot !== '' && !dans(VALEURS_DES_DEDUCTIONS_DU_MEDECIN.depot_de_la_2035, s.depot)) {
    return refuse('Cet état du dépôt n’est pas de la liste.', { contrainte: 'deductions_du_medecin_depot' })
  }
  const champs: ChampsDeclares = {
    secteur: s.secteur === '' ? null : s.secteur,
    categorie: s.categorie === '' ? null : s.categorie,
    option_2_pourcent: s.option === '' ? null : s.option === 'oui',
    honoraires_conventionnels_centimes: honoraires,
    depot_de_la_2035: s.depot === '' ? null : s.depot,
  }
  const valeurs = Object.values(champs)
  if (c.remplace === null && valeurs.every((v) => v === null)) {
    return refuse('Dites au moins une donnée : le secteur, la catégorie, l’option des 2 %, les honoraires conventionnels ou le dépôt de la 2035.', { saisie: 'vide' }, true)
  }
  if (c.remplace !== null && (Object.keys(champs) as (keyof ChampsDeclares)[]).every((k) => champs[k] === c.remplace![k])) {
    return refuse('Rien n’a changé.', { saisie: 'inchangee' }, true)
  }
  return { ok: true, champs, ligne: { ...champs, dossier_id: c.dossierId, annee: c.annee } }
}

// ── Les gestes et leurs confirmations ──────────────────────────────────────────────────────────────────────────────────────

/** La confirmation d'une pose ou d'une modification : elle nomme ce qui part, et ce que la base date. */
export function confirmationDeLaPose(j: Extract<JugementDeLaSaisie, { ok: true }>, remplace: DeductionsDuMedecinEnBase | null): string {
  const c = j.champs
  const dit = (v: string | null) => v ?? 'non dit'
  const lignes = [
    `${remplace === null ? 'Dire' : 'Modifier'} les données des déductions du médecin de ${j.ligne.annee} :`,
    `— secteur : ${dit(c.secteur === null ? null : LIBELLES_DES_SECTEURS[c.secteur])} ;`,
    `— catégorie du groupe III : ${dit(c.categorie === null ? null : LIBELLES_DES_CATEGORIES[c.categorie])} ;`,
    `— option des 2 % : ${c.option_2_pourcent === null ? 'non dite' : c.option_2_pourcent ? 'choisie' : 'non choisie'} ;`,
    `— honoraires conventionnels : ${c.honoraires_conventionnels_centimes === null ? 'non dits' : formatMoney(c.honoraires_conventionnels_centimes / 100)} ;`,
    `— dépôt de la 2035 : ${dit(c.depot_de_la_2035 === null ? null : LIBELLES_DES_DEPOTS[c.depot_de_la_2035])}.`,
  ]
  const optionChange = c.option_2_pourcent !== null && (remplace === null || remplace.option_2_pourcent !== c.option_2_pourcent)
  if (optionChange) lignes.push('La base date ce choix de l’option des 2 % : elle se prend a priori, au 1er janvier de l’année (BOI-BNC-SECT-40, § 130).')
  lignes.push('Rien n’entre encore dans la 2035 : les déductions se disent dans cette section seulement.')
  return lignes.join('\n')
}

export function confirmationDuRetrait(l: DeductionsDuMedecinEnBase): string {
  return `Retirer les données des déductions du médecin de ${l.annee} ? Le secteur, la catégorie, l’option des 2 % et la date de son `
    + 'choix, les honoraires conventionnels et le dépôt de la 2035 de cette année sont perdus.'
}

// ── Le calcul ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Ce que la section montre d'une ligne : les refus du module, ou une phrase par case et ses avertissements. */
export type CalculDeLaLigne =
  | { ok: false; refus: string[] }
  | { ok: true; df: string; dg: string; dh: string; avertissements: string[] }

const phraseDe = (code: string, d: Deduction) => d.retenue ? `${code} : ${formatMoney(d.centimes / 100)}` : `${code} : ne se pratique pas — ${d.raison}.`

/**
 * Le module appelé sur une ligne lue. Ce que la ligne ne dit pas passe ABSENT, et le module le refuse sous ses mots. Le régime : la
 * déclaration contrôlée, puisque la ligne ne sert qu'à la 2035 (la migration, MEDS4). Le mode d'exercice : la forme juridique du
 * dossier (MEDS2-Q2 (A)). DF : l'assiette et les frais couverts ne sont pas lus ici — le module reçoit zéro pour les deux, et le
 * MONTANT qu'il en tirerait ne se montre jamais : seule sa décision (choisie, pas choisie, écartée) se dit, avec ce qui reste à
 * lire. DG et DH ne dépendent ni de l'une ni des autres.
 */
export function calculDeLaLigne(l: DeductionsDuMedecinEnBase, formeJuridique: string | null): CalculDeLaLigne {
  const entree: Partial<EntreeDesDeductions> = {
    annee: l.annee,
    regime: 'declaration_controlee',
    fraisCouvertsEnChargesCentimes: 0,
    recettesBrutesCentimes: 0,
    ...(l.secteur === null ? {} : { secteur: l.secteur }),
    ...(l.categorie === null ? {} : { categorie: l.categorie }),
    ...(l.option_2_pourcent === null ? {} : { option2Pourcent: l.option_2_pourcent }),
    ...(l.honoraires_conventionnels_centimes === null ? {} : { honorairesConventionnelsCentimes: l.honoraires_conventionnels_centimes }),
    ...(l.depot_de_la_2035 === null ? {} : { depot: l.depot_de_la_2035 }),
  }
  const exercice = exerciceDeLaForme(formeJuridique)
  if (exercice !== undefined) entree.exercice = exercice
  // Le module refuse une entrée incomplète sous ses propres mots (`refusDeForme`), entrée par entrée : la lui passer telle quelle.
  const r = deductionsDuMedecinConventionne(entree as EntreeDesDeductions)
  if (!r.ok) {
    return { ok: false, refus: r.refus.map((m) => m === 'le mode d’exercice (individuel ou en société) manque'
      ? `${m} : la forme juridique du dossier n’est pas dite (onglet Informations)` : m) }
  }
  const { df, dg, dh, avertissements } = r.deductions
  const dfDit = df.retenue
    ? 'DF : 2 % des recettes brutes de la 2035-A (AA − AB + AE + AF), sauf si des frais qu’ils couvrent sont inscrits en charges '
      + '(BOI-BNC-SECT-40, § 130) — le montant se calculera avec la 2035, il ne se dit pas ici'
    : phraseDe('DF', df)
  return { ok: true, df: dfDit, dg: phraseDe('DG', dg), dh: phraseDe('DH', dh), avertissements }
}

/** La date du choix de l'option, telle que la base l'a tenue. */
export function phraseDeLOption(l: DeductionsDuMedecinEnBase): string | null {
  if (l.option_2_pourcent === null || l.option_2_pourcent_saisie_le === null) return null
  return `Option des 2 % ${l.option_2_pourcent ? 'choisie' : 'non choisie'}, dite le ${formatDate(l.option_2_pourcent_saisie_le)}.`
}

/** La liste fermée de la catégorie, dans l'ordre du barème. */
export const CATEGORIES_OFFERTES = CATEGORIES_DU_GROUPE_III
