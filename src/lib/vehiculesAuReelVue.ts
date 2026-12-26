import type { BienAmortissable } from './amortissements'
import { formatDate, formatMoney } from './format'
import { lireLesCentimes, MONTANT_POSITIF } from './saisieDecimale'
import {
  moisDeDisposition, montantDesLoyers, partDuLoyerDeLAnnee, partsDeLaDotation, partsDuLoyer, PREMIERE_IMMATRICULATION_WLTP, plafondDuVehicule,
  refusDeLaFraction, type GenreFiscal, type NormeCo2, type PartsDeLaDotation, type PlafondDuVehicule,
} from './plafondDuVehicule'
import { exerciceQuiFige } from './validationExercice'
import { CONTRAINTES_DES_VEHICULES_AU_REEL, LONGUEUR_MAXIMALE_DU_LIBELLE, REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL } from './vehiculesAuReelEnBase'

// LE VÉHICULE AUX FRAIS RÉELS, À L'ÉCRAN (conception 65, § 8, point 3) : la règle et les mots de la section de la carte Véhicules,
// purs — ni lecture, ni écriture, ni horloge. Trois choses :
//   1. la forme d'une ligne de `vehicules_au_reel` telle que la base l'écrit (`vehiculeDeLaLigne`), et la liste de ses colonnes,
//      confrontée au texte de la préparée 28 (vehiculesAuReelVue.test.ts) ;
//   2. le jugement d'une saisie TELLE QU'ELLE PART (`jugerLaSaisie`) : chaque refus de la garde et chaque contrainte de ligne de la
//      préparée, dit avant le clic, sous ses mots — ceux de la garde mot pour mot (`REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL`), les
//      contraintes sous des mots de l'écran, chacune nommée (`source`) pour que le test les confronte une à une ;
//   3. ce que `lib/plafondDuVehicule.ts` calcule pour une ligne et son année (`calculDeLaLigne`) : le plafond, la dotation partagée
//      (hors du plafond, part personnelle, déductible), ou, pour une location, la part du loyer à réintégrer et la part personnelle
//      des loyers de l'année (VEHLOC-Q1 (B)) ; les cas « hors des
//      tableaux » dits sous les mots du module, jamais un défaut.
// Rien d'ici n'entre dans la 2035 : CC se calcule dans lib/vehiculesAuReelDeLa2035.ts, sur les mêmes fonctions du module.

/** Une ligne de `vehicules_au_reel`, telle que la base l'écrit et que l'écran la lit. */
export type VehiculeAuReelEnBase = {
  id: string
  dossier_id: string
  annee: number
  immobilisation_id: string | null
  libelle: string | null
  genre: GenreFiscal
  norme_co2: NormeCo2 | null
  co2: number | null
  premiere_mise_en_circulation: string | null
  part_pro_numerateur: number
  part_pro_denominateur: number
  loyer_non_deductible: number | null
  /** Un véhicule loué : les loyers de l'année (VEHLOC-Q1 (B)), au montant que leurs pièces retiennent en charge — TTC pour une
   *  voiture particulière (VEHLOC2-Q1 (B), `montantDesLoyers`) —, d'où se tire la part personnelle d'un usage mixte. */
  loyers_de_l_annee: number | null
  location_debut: string | null
  location_fin: string | null
  /** Tenue par la garde à chaque mise à jour : la version qu'une modification retient (lib/versionLue.ts). */
  modifiee_le: string
}

/** Les colonnes que l'écran lit, nommées (jamais `*`) : celles de la préparée, sans l'auteur ni la création. */
export const COLONNES_DES_VEHICULES_AU_REEL = 'id, dossier_id, annee, immobilisation_id, libelle, genre, norme_co2, co2, '
  + 'premiere_mise_en_circulation, part_pro_numerateur, part_pro_denominateur, loyer_non_deductible, loyers_de_l_annee, '
  + 'location_debut, location_fin, modifiee_le'

/** Les colonnes que l'écran écrit (la pose et la modification) : le dossier et l'année à la pose seulement. */
export type LigneEcrite = Omit<VehiculeAuReelEnBase, 'id' | 'modifiee_le'>

const DATE = /^\d{4}-\d{2}-\d{2}$/
const texteOuNul = (v: unknown): v is string | null => v === null || typeof v === 'string'
const entierOuNul = (v: unknown): v is number | null => v === null || Number.isSafeInteger(v)
const dateOuNulle = (v: unknown): v is string | null => v === null || (typeof v === 'string' && DATE.test(v))

/** La ligne lue, ou nulle quand elle n'a pas la forme que la base écrit (la lecture se dit alors illisible). */
export function vehiculeDeLaLigne(l: unknown, dossierId: string): VehiculeAuReelEnBase | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  // `numeric(14,2)` revient en nombre de PostgREST ; une chaîne serait une autre forme.
  const loyer = r.loyer_non_deductible
  const loyers = r.loyers_de_l_annee
  if (typeof r.id !== 'string' || r.dossier_id !== dossierId || !Number.isSafeInteger(r.annee)
      || !texteOuNul(r.immobilisation_id) || !texteOuNul(r.libelle)
      || (r.genre !== 'voiture_particuliere' && r.genre !== 'hors_du_plafond')
      || (r.norme_co2 !== null && r.norme_co2 !== 'wltp' && r.norme_co2 !== 'nedc')
      || !entierOuNul(r.co2) || !dateOuNulle(r.premiere_mise_en_circulation)
      || !Number.isSafeInteger(r.part_pro_numerateur) || !Number.isSafeInteger(r.part_pro_denominateur)
      || !(loyer === null || (typeof loyer === 'number' && Number.isFinite(loyer)))
      || !(loyers === null || (typeof loyers === 'number' && Number.isFinite(loyers)))
      || !dateOuNulle(r.location_debut) || !dateOuNulle(r.location_fin) || typeof r.modifiee_le !== 'string') return null
  return r as unknown as VehiculeAuReelEnBase
}

/** Un bien du registre tel que la section le lit : de quoi le désigner, le juger et l'amortir. */
export type BienDuRegistre = BienAmortissable & { id: string; libelle: string }

// ── La saisie ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Les champs du formulaire, tels que l'écran les tient (des textes ; vides : non dits). */
export interface SaisieDuVehicule {
  sorte: 'bien' | 'location'
  immobilisationId: string
  libelle: string
  genre: GenreFiscal
  norme: '' | NormeCo2
  co2: string
  premiereMiseEnCirculation: string
  partNumerateur: string
  partDenominateur: string
  /** En euros, virgule ou point ; vide : non dite (la 2035 dira « à saisir »). */
  loyerNonDeductible: string
  /** Les loyers de l'année au montant retenu en charge (`libelleDesLoyers`), en euros ; vides : non dits (sous un usage mixte, la
   *  2035 dira « à saisir »). */
  loyersDeLAnnee: string
  locationDebut: string
  locationFin: string
}

export const SAISIE_VIERGE: SaisieDuVehicule = {
  sorte: 'bien', immobilisationId: '', libelle: '', genre: 'voiture_particuliere', norme: '', co2: '', premiereMiseEnCirculation: '',
  partNumerateur: '', partDenominateur: '', loyerNonDeductible: '', loyersDeLAnnee: '', locationDebut: '', locationFin: '',
}

/** La saisie d'une ligne lue : ce que « Modifier » remplit. */
export function saisieDeLaLigne(l: VehiculeAuReelEnBase): SaisieDuVehicule {
  return {
    sorte: l.immobilisation_id !== null ? 'bien' : 'location', immobilisationId: l.immobilisation_id ?? '', libelle: l.libelle ?? '',
    genre: l.genre, norme: l.norme_co2 ?? '', co2: l.co2 === null ? '' : String(l.co2),
    premiereMiseEnCirculation: l.premiere_mise_en_circulation ?? '', partNumerateur: String(l.part_pro_numerateur),
    partDenominateur: String(l.part_pro_denominateur),
    loyerNonDeductible: l.loyer_non_deductible === null ? '' : l.loyer_non_deductible.toFixed(2).replace('.', ','),
    loyersDeLAnnee: l.loyers_de_l_annee === null ? '' : l.loyers_de_l_annee.toFixed(2).replace('.', ','),
    locationDebut: l.location_debut ?? '', locationFin: l.location_fin ?? '',
  }
}

/** Ce que le jugement sait de la base, lu en entier par la section : l'année, les validations, le cadre 7, le registre, les lignes. */
export interface ContexteDeLaSaisie {
  dossierId: string
  annee: number
  anneesValidees: readonly number[]
  /** Le cadre 7 de l'année porte des kilomètres (la règle de la garde) : vrai, faux, ou nul quand il n'est pas lu en entier. */
  auBareme: boolean | null
  biens: readonly BienDuRegistre[]
  /** Toutes les lignes du dossier. */
  lignes: readonly VehiculeAuReelEnBase[]
  /** La ligne qu'une modification remplace ; nulle pour une pose. */
  remplace: VehiculeAuReelEnBase | null
}

/** D'où vient un refus : une clé de la garde, une contrainte de la préparée, ou la saisie elle-même (un champ illisible). */
export type SourceDuRefus =
  | { garde: keyof typeof REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL }
  | { contrainte: (typeof CONTRAINTES_DES_VEHICULES_AU_REEL)[number] }
  | { saisie: 'cadre7' | 'nombre' }

export type JugementDeLaSaisie =
  | { ok: true; ligne: LigneEcrite; designation: string }
  | { ok: false; refus: string; source: SourceDuRefus; vide: boolean }

const refuse = (refus: string, source: SourceDuRefus, vide = false): JugementDeLaSaisie => ({ ok: false, refus, source, vide })
const sansFige = (gabarit: string, fige: string) => gabarit.replace('%', fige)

/** Un entier écrit en chiffres seuls (espaces tolérés), sinon null ; vide : undefined. */
function entierSaisi(texte: string): number | null | undefined {
  const t = texte.replace(/\s/g, '')
  if (t === '') return undefined
  return /^\d{1,9}$/.test(t) ? Number(t) : null
}

/** La règle d'un montant saisi de la section : positif, au centime, les milliers groupés par espaces, « € » admis. */
export const REGLES_D_UN_MONTANT_DU_VEHICULE = MONTANT_POSITIF

/** Un montant en euros, au centime au plus, de douze chiffres entiers au plus, par la règle commune des nombres, sinon null ;
 *  vide : undefined. */
function montantSaisi(texte: string): number | null | undefined {
  const lu = lireLesCentimes(texte, REGLES_D_UN_MONTANT_DU_VEHICULE)
  if (lu.etat === 'vide') return undefined
  return lu.etat === 'lu' && lu.centimes < 1e14 ? lu.centimes / 100 : null
}

/** La désignation d'une ligne ou d'une saisie : le libellé du bien du registre, sinon celui de la location. */
export function designation(immobilisationId: string | null, libelle: string | null, biens: readonly BienDuRegistre[]): string {
  if (immobilisationId === null) return `« ${libelle ?? ''} » (véhicule loué)`
  const bien = biens.find((b) => b.id === immobilisationId)
  return bien ? `« ${bien.libelle} » (bien du registre)` : 'un bien du registre que la section ne lit pas'
}

/**
 * La saisie jugée telle qu'elle part : d'abord ce que la garde refuserait (elle tire avant les contraintes de ligne), dans son
 * ordre, puis chaque contrainte, puis les deux unicités. Le libellé part rogné, comme la base l'exige (`btrim`).
 */
export function jugerLaSaisie(s: SaisieDuVehicule, c: ContexteDeLaSaisie): JugementDeLaSaisie {
  const R = REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL
  const fige = exerciceQuiFige(c.annee, c.anneesValidees)
  if (c.remplace !== null) {
    if (fige !== null) return refuse(sansFige(R.changeeFigee, fige), { garde: 'changeeFigee' })
    const autreBien = s.sorte === 'bien' ? s.immobilisationId : null
    if (autreBien !== c.remplace.immobilisation_id) return refuse(R.changementDeVehicule, { garde: 'changementDeVehicule' })
  }
  if (fige !== null) return refuse(sansFige(R.poseeFigee, fige), { garde: 'poseeFigee' })
  if (!Number.isSafeInteger(c.annee) || c.annee < 2000 || c.annee > 2100) {
    return refuse('L’exercice d’une ligne va de 2000 à 2100.', { contrainte: 'vehicules_au_reel_annee' })
  }

  const libelle = s.sorte === 'location' ? s.libelle.trim() : null
  let bien: BienDuRegistre | null = null
  if (s.sorte === 'bien') {
    if (s.immobilisationId === '') return refuse('Choisissez le véhicule au registre.', { contrainte: 'vehicules_au_reel_bien_ou_location' }, true)
    bien = c.biens.find((b) => b.id === s.immobilisationId) ?? null
    if (bien === null) return refuse(R.bienDAilleurs, { garde: 'bienDAilleurs' })
    if (c.annee < Number(bien.date_acquisition.slice(0, 4))) return refuse(R.avantLAcquisition, { garde: 'avantLAcquisition' })
  }
  if (c.auBareme === null) {
    return refuse('Le cadre 7 de l’année n’est pas lu en entier : on ne sait pas si l’année est tenue au barème.', { saisie: 'cadre7' })
  }
  if (c.auBareme) return refuse(R.anneeAuBareme, { garde: 'anneeAuBareme' })

  // Les contraintes de ligne (la préparée 28).
  const co2 = entierSaisi(s.co2)
  if (co2 === null || (co2 !== undefined && co2 > 999)) {
    return refuse('Le taux de CO2 est un nombre entier de grammes par kilomètre, de 0 à 999.', { contrainte: 'vehicules_au_reel_co2' })
  }
  if ((co2 === undefined) !== (s.norme === '')) {
    return refuse('Le taux de CO2 et sa norme se disent ensemble (certificat d’immatriculation, rubrique V.7).', { contrainte: 'vehicules_au_reel_co2' })
  }
  if (s.norme !== '' && s.norme !== 'wltp' && s.norme !== 'nedc') return refuse('La norme est WLTP ou l’ancienne (NEDC).', { contrainte: 'vehicules_au_reel_norme' })
  if (s.genre !== 'voiture_particuliere' && s.genre !== 'hors_du_plafond') {
    return refuse('Le véhicule est une voiture particulière, ou hors du plafond.', { contrainte: 'vehicules_au_reel_genre' })
  }
  const circulation = s.premiereMiseEnCirculation === '' ? null : s.premiereMiseEnCirculation
  if (circulation !== null && !DATE.test(circulation)) return refuse('La date de première mise en circulation n’est pas une date.', { saisie: 'nombre' })
  if (s.norme !== '' && circulation !== null && (s.norme === 'wltp') !== (circulation >= PREMIERE_IMMATRICULATION_WLTP)) {
    return refuse(circulation >= PREMIERE_IMMATRICULATION_WLTP
      ? 'Un véhicule immatriculé pour la première fois depuis le 1er mars 2020 relève du nouveau dispositif : son taux de CO2 se lit en norme WLTP.'
      : 'Un véhicule immatriculé pour la première fois avant le 1er mars 2020 ne relève pas du nouveau dispositif : son taux de CO2 se lit dans l’ancienne norme.',
    { contrainte: 'vehicules_au_reel_norme_et_immatriculation' })
  }
  const n = entierSaisi(s.partNumerateur)
  const d = entierSaisi(s.partDenominateur)
  if (n === undefined || d === undefined) {
    return refuse('Dites la part professionnelle de l’année : des kilomètres professionnels sur les kilomètres de l’année, ou un pourcentage sur 100.', { contrainte: 'vehicules_au_reel_part_pro' }, true)
  }
  const refusDeLaPart = n === null || d === null
    ? 'La part professionnelle se dit en nombres entiers (des kilomètres, ou un pourcentage).'
    : refusDeLaFraction({ numerateur: n, denominateur: d })
  if (refusDeLaPart !== null) return refuse(refusDeLaPart, { contrainte: 'vehicules_au_reel_part_pro' })

  let loyer: number | null = null
  let loyers: number | null = null
  let debut: string | null = null
  let fin: string | null = null
  if (s.sorte === 'location') {
    if (libelle === '' || s.locationDebut === '') {
      return refuse('Un véhicule loué se désigne par son libellé et la date de début de sa location.', { contrainte: 'vehicules_au_reel_bien_ou_location' }, true)
    }
    // `char_length` compte des points de code (jamais des moitiés de paire) ; `[[:cntrl:]]` prend aussi les commandes C1.
    const points = [...libelle!]
    const commande = (c: string) => { const n = c.codePointAt(0) ?? 0; return n <= 0x1f || (n >= 0x7f && n <= 0x9f) }
    if (points.length > LONGUEUR_MAXIMALE_DU_LIBELLE || points.some(commande)) {
      return refuse(`Le libellé tient sur une ligne, en ${LONGUEUR_MAXIMALE_DU_LIBELLE} caractères au plus.`, { contrainte: 'vehicules_au_reel_libelle' })
    }
    const l = montantSaisi(s.loyerNonDeductible)
    if (l === null) return refuse('La part non déductible du loyer est un montant positif en euros, au centime.', { contrainte: 'vehicules_au_reel_loyer' })
    loyer = l ?? null
    if (loyer !== null && s.genre !== 'voiture_particuliere') {
      return refuse('Hors du plafond, rien du loyer n’est non déductible au titre de l’art. 39, 4 : laissez la part vide.', { contrainte: 'vehicules_au_reel_loyer' })
    }
    // Les loyers de l'année (VEHLOC-Q1 (B)), au montant retenu en charge (VEHLOC2-Q1 (B)) : vides, la 2035 les dit « à saisir »
    // sous un usage mixte.
    const ls = montantSaisi(s.loyersDeLAnnee)
    if (ls === null) return refuse('Les loyers de l’année sont un montant positif en euros, au centime.', { contrainte: 'vehicules_au_reel_loyers' })
    loyers = ls ?? null
    debut = s.locationDebut
    fin = s.locationFin === '' ? null : s.locationFin
    if (!DATE.test(debut) || (fin !== null && !DATE.test(fin))) return refuse('Les dates de la location ne sont pas des dates.', { saisie: 'nombre' })
    if (fin !== null && fin < debut) return refuse('La location finit avant de commencer.', { contrainte: 'vehicules_au_reel_location' })
    if (Number(debut.slice(0, 4)) > c.annee || (fin !== null && Number(fin.slice(0, 4)) < c.annee)) {
      return refuse(`La location ne touche pas l’année ${c.annee}.`, { contrainte: 'vehicules_au_reel_location_dans_l_annee' })
    }
  }

  // Les deux unicités : un bien une fois par année, une location par libellé et par année.
  const autres = c.lignes.filter((l) => l.annee === c.annee && l.id !== c.remplace?.id)
  if (bien !== null && autres.some((l) => l.immobilisation_id === bien!.id)) {
    return refuse(`Ce bien a déjà sa ligne aux frais réels pour ${c.annee}.`, { contrainte: 'vehicules_au_reel_un_bien_par_annee' })
  }
  if (libelle !== null && autres.some((l) => l.libelle === libelle)) {
    return refuse(`Une location porte déjà ce libellé pour ${c.annee}.`, { contrainte: 'vehicules_au_reel_une_location_par_annee' })
  }

  const ligne: LigneEcrite = {
    dossier_id: c.dossierId, annee: c.annee, immobilisation_id: bien?.id ?? null, libelle, genre: s.genre,
    norme_co2: s.norme === '' ? null : s.norme, co2: co2 ?? null, premiere_mise_en_circulation: circulation,
    part_pro_numerateur: n!, part_pro_denominateur: d!, loyer_non_deductible: loyer, loyers_de_l_annee: loyers,
    location_debut: debut, location_fin: fin,
  }
  return { ok: true, ligne, designation: designation(ligne.immobilisation_id, libelle, c.biens) }
}

// ── Les gestes et leurs confirmations ──────────────────────────────────────────────────────────────────────────────────────

/** Pourquoi l'année n'offre aucun geste (figée, au barème, cadre 7 non lu), sinon null. Les lignes figées se montrent encore. */
export function gesteRetenu(c: Pick<ContexteDeLaSaisie, 'annee' | 'anneesValidees' | 'auBareme'>): string | null {
  const fige = exerciceQuiFige(c.annee, c.anneesValidees)
  if (fige !== null) return `${fige} : ses véhicules aux frais réels ne changent plus.`
  if (c.auBareme === null) return 'Le cadre 7 de l’année n’est pas lu en entier : aucun véhicule aux frais réels ne se pose ni ne change d’ici.'
  if (c.auBareme) return REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL.anneeAuBareme
  return null
}

const partDite = (n: number, d: number) => (d === 100 ? `${n} %` : `${n} / ${d}`)

// La ligne posée compte dans la 2035 : la confirmation dit ce que le geste y change.
export function confirmationDeLaPose(j: Extract<JugementDeLaSaisie, { ok: true }>, remplace: boolean): string {
  const l = j.ligne
  const dotation = l.immobilisation_id === null ? '' : ' (la dotation entière reste en CH)'
  return `${remplace ? 'Modifier' : 'Poser'} ${j.designation} aux frais réels pour ${l.annee}, part professionnelle `
    + `${partDite(l.part_pro_numerateur, l.part_pro_denominateur)} ? Ce que le véhicule réintègre s’ajoute à la case CC de la 2035 `
    + `de ${l.annee}${dotation}, et le barème kilométrique est exclu pour tous les véhicules de l’année.`
}

export function confirmationDuRetrait(l: VehiculeAuReelEnBase, biens: readonly BienDuRegistre[]): string {
  const perdus = ['sa part professionnelle', 'son CO2', 'sa norme']
  if (l.immobilisation_id === null) {
    if (l.loyer_non_deductible !== null) perdus.push(`la part annuelle de loyer non déductible (${formatMoney(l.loyer_non_deductible)})`)
    if (l.loyers_de_l_annee !== null) perdus.push(`les loyers de l’année (${formatMoney(l.loyers_de_l_annee)})`)
    if (l.location_debut !== null) {
      perdus.push(`les dates de location (${l.location_fin === null
        ? `depuis le ${formatDate(l.location_debut)}`
        : `du ${formatDate(l.location_debut)} au ${formatDate(l.location_fin)}`})`)
    }
  }
  const enumeration = `${perdus.slice(0, -1).join(', ')} et ${perdus[perdus.length - 1]}`
  return `Retirer ${designation(l.immobilisation_id, l.libelle, biens)} des frais réels de ${l.annee} ? `
    + `${enumeration.charAt(0).toUpperCase()}${enumeration.slice(1)} pour cette année sont perdus, et ce qu’il réintègre quitte la `
    + `case CC de la 2035 de ${l.annee}.`
}

// ── Les loyers de l'année : quel montant (VEHLOC2-Q1 (B)) ─────────────────────────────────────────────────────────────────────
// Celui que les pièces de loyer retiennent en charge (`montantDesLoyers`, lib/plafondDuVehicule.ts, ses sources) : TTC pour une
// voiture particulière ; hors du plafond, hors taxe ou TTC selon que le dossier déduit la TVA de ces loyers, ce que la base ne sait
// pas sûrement — le champ le dit, selon le genre choisi, et la colonne garde ce que le cabinet y saisit.

/** Le libellé du champ des loyers, selon le genre choisi. */
export function libelleDesLoyers(genre: GenreFiscal): string {
  return montantDesLoyers(genre) === 'ttc' ? 'Loyers TTC de l’année (€)' : 'Loyers de l’année, au montant retenu en charge (€)'
}

/** La phrase sous le champ des loyers : quel montant, sa source, et ce que la part personnelle en fait. */
export function phraseDesLoyers(genre: GenreFiscal): string {
  const montant = montantDesLoyers(genre) === 'ttc'
    ? 'La TVA de la location d’une voiture particulière ne se déduit pas (CGI, ann. II, art. 206, IV-2-6° et 10°) : ses loyers '
      + 'comptent TTC.'
    : 'Hors taxe quand le dossier est redevable et déduit leur TVA (un utilitaire, BOI-TVA-DED-30-30-20, § 35) ; TTC sinon (un '
      + 'pick-up à deux rangs de places assises, § 36, ou un dossier exonéré ou en franchise).'
  return `${montant} Sous un usage mixte, leur part personnelle s’en tire, et les pièces de loyer n’en portent pas.`
}

/** Les loyers d'une année, dits dans une phrase du calcul. */
function loyersDits(genre: GenreFiscal, annee: number): string {
  return montantDesLoyers(genre) === 'ttc' ? `les loyers TTC de ${annee}` : `les loyers de ${annee} (au montant retenu en charge)`
}

/** La phrase sous le libellé d'une location : un texte libre du cabinet, gardé en base. */
export const PHRASE_DU_LIBELLE = 'Une désignation courte (« Location longue durée n° 1 ») : n’y mettez ni le nom d’une personne ni '
  + 'une immatriculation.'

// ── Le calcul de l'année ───────────────────────────────────────────────────────────────────────────────────────────────────

export type CalculDeLaLigne =
  | { sorte: 'bien'; plafond: PlafondDuVehicule; parts: PartsDeLaDotation | null; phrases: string[] }
  | { sorte: 'location'; loyerDeLAnnee: number | null; partPersonnelleDesLoyers: number | null; phrases: string[] }
  | { sorte: 'illisible'; phrases: string[] }

const euros = (centimes: number) => formatMoney(centimes / 100)

/** Ce que le module calcule pour la ligne et son année, dit en phrases. `sortieLe` : la date de sortie du bien, nulle sinon. */
export function calculDeLaLigne(l: VehiculeAuReelEnBase, biens: readonly BienDuRegistre[], sortieLe: string | null): CalculDeLaLigne {
  const fraction = { numerateur: l.part_pro_numerateur, denominateur: l.part_pro_denominateur }
  if (l.immobilisation_id === null) {
    if (l.location_debut === null) return { sorte: 'illisible', phrases: ['La location n’a pas de date de début.'] }
    const mois = moisDeDisposition(l.location_debut, l.location_fin, l.annee)
    if (typeof mois !== 'number') return { sorte: 'illisible', phrases: [mois.refus] }
    let horsPlafond: number | null
    const phrases: string[] = []
    if (l.genre === 'hors_du_plafond') {
      horsPlafond = 0
      phrases.push('Hors du plafond : rien du loyer n’est à réintégrer au titre de l’art. 39, 4.')
    } else if (l.loyer_non_deductible === null) {
      horsPlafond = null
      phrases.push(`${mois} mois de disposition en ${l.annee} ; la part annuelle non déductible du loyer est à saisir (le bailleur la communique).`)
    } else {
      const part = partDuLoyerDeLAnnee(Math.round(l.loyer_non_deductible * 100), mois)
      if (typeof part !== 'number') return { sorte: 'illisible', phrases: [part.refus] }
      horsPlafond = part
      phrases.push(`Loyer à réintégrer pour ${l.annee} : ${euros(part)} (${mois} mois de disposition sur 12, la part annuelle étant de `
        + `${formatMoney(l.loyer_non_deductible)}, BOI-BNC-BASE-40-60-40-20, § 210).`)
    }
    // La part personnelle des loyers d'un usage mixte (VEHLOC-Q1 (B)) : sur les loyers de l'année au montant retenu en charge
    // (VEHLOC2-Q1 (B)), la part non déductible ôtée d'abord — `partsDuLoyer`, le calcul même de la 2035
    // (lib/vehiculesAuReelDeLa2035.ts).
    let partPersonnelle: number | null = 0
    if (l.part_pro_numerateur !== l.part_pro_denominateur) {
      if (l.loyers_de_l_annee === null) {
        partPersonnelle = null
        phrases.push(`Usage en partie personnel : ${loyersDits(l.genre, l.annee)} sont à saisir, leur part personnelle s’en tire `
          + '(BOI-BNC-BASE-40-10, § 240) ; les pièces de loyer n’en portent pas.')
      } else if (horsPlafond === null) {
        partPersonnelle = null
      } else {
        const parts = partsDuLoyer(Math.round(l.loyers_de_l_annee * 100), horsPlafond, fraction)
        if ('refus' in parts) return { sorte: 'illisible', phrases: [...phrases, parts.refus] }
        partPersonnelle = parts.partPersonnelle
        const montant = montantDesLoyers(l.genre) === 'ttc' ? 'de loyers TTC, la part non déductible ôtée' : 'de loyers au montant retenu en charge'
        phrases.push(`Part personnelle des loyers de ${l.annee} : ${euros(parts.partPersonnelle)} (${formatMoney(l.loyers_de_l_annee)} `
          + `${montant}, part professionnelle ${partDite(l.part_pro_numerateur, l.part_pro_denominateur)} ; `
          + 'BOI-BNC-BASE-40-10, § 240) ; les pièces de loyer n’en portent pas.')
      }
    }
    return { sorte: 'location', loyerDeLAnnee: horsPlafond, partPersonnelleDesLoyers: partPersonnelle, phrases }
  }
  const bien = biens.find((b) => b.id === l.immobilisation_id)
  if (!bien) return { sorte: 'illisible', phrases: ['Le bien de cette ligne n’est pas au registre lu.'] }
  const plafond = plafondDuVehicule({
    genre: l.genre, norme: l.norme_co2, co2: l.co2, premiereMiseEnCirculation: l.premiere_mise_en_circulation,
    dateAcquisition: bien.date_acquisition,
  })
  if (plafond.sorte === 'refus') {
    return { sorte: 'bien', plafond, parts: null, phrases: [`Hors des tableaux du plafond : ${plafond.raison}`] }
  }
  const parts = partsDeLaDotation(bien, plafond.sorte === 'plafond' ? plafond.centimes : null, l.annee, fraction, sortieLe)
  const tete = plafond.sorte === 'plafond' ? `Plafond : ${euros(plafond.centimes)} (${plafond.source}).` : plafond.raison
  if ('refus' in parts) return { sorte: 'bien', plafond, parts: null, phrases: [tete, parts.refus] }
  return {
    sorte: 'bien', plafond, parts,
    phrases: [
      tete,
      `Dotation de ${l.annee} : ${euros(parts.dotation)} ; amortissement non déductible (au-delà du plafond) : ${euros(parts.horsPlafond)} ; `
        + `part personnelle : ${euros(parts.partPersonnelle)} ; déductible : ${euros(parts.deductible)}.`,
    ],
  }
}
