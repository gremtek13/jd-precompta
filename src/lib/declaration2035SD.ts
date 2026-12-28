import { dotationDansLeCumulRepris, miseEnService } from './amortissements'
import { formaterMontant } from './gabarit2035'
import { anneeDe, formatDate } from './format'
import {
  LIBELLES_DES_SORTIES, cumulAvecSortieCentimes, dateDeSortieDuBien, type NatureDeLaSortie, type SortiesDuRegistre,
} from './sortieDImmobilisation'
import type { Immobilisation } from './types'

// CE QUE LA DÉCLARATION PRINCIPALE N° 2035-SD PORTE, TIRÉ DE CE QUE L'APPLICATION SAIT DÉJÀ (docs/conceptions/
// 55-formulaire-2035-sd.md). Module pur, sans pdf.js ni pdf-lib : gabarit2035SD.ts dit où l'écrire, remplir2035SD.ts l'écrit.
//
// RIEN N'EST REMPLI À LA PLACE DU CABINET. Deux cadres seulement se remplissent :
//   - la ligne 1 de la récapitulation, « Résultat fiscal (report des lignes 46 ou 47 de l'annexe 2035-B) » : les cases CP et
//     CR telles que le PDF de la 2035-A/B les imprime (`arrondirPourFormulaire`, ou l'instantané d'un exercice validé) ;
//   - le tableau I des immobilisations et des amortissements (page 3), tiré du registre par le calcul même qui fait la case CH
//     (lib/amortissements.ts, et la sortie d'un bien arrêtée à la veille, lib/sortieDImmobilisation.ts), puis CONFRONTÉ à CH : la
//     ligne « Dotation nette … à reporter ligne CH » doit la redire.
// Tout le reste (plus-values, exonérations, BNC non professionnels, salariés, associés, comptabilité informatisée, viseur)
// reste vide : l'application ne le connaît pas. Une valeur que l'application sait due mais ne connaît pas s'imprime
// « à saisir » (`'a_saisir'`), jamais 0 ; un montant nul ne s'imprime pas (une case vide vaut zéro sur un formulaire fiscal).

/** Un montant à l'euro, ou « à saisir » : dû, mais l'application ne le connaît pas. */
export type Montant2035SD = number | 'a_saisir'

export interface LigneDesImmobilisations {
  id: string
  /** Colonne « Nature des immobilisations » : le libellé du registre. */
  nature: string
  /** Colonne 1, la date de mise en service (l'acquisition sans elle) : celle d'où part l'amortissement. */
  miseEnService: string
  /** Colonne 2, le prix total payé TVA comprise. */
  prixTtc: Montant2035SD
  /** Colonne 3, la TVA déduite : 0 pour qui n'est pas redevable (la notice : « n'ont pas à servir cette colonne »). */
  tvaDeduite: Montant2035SD
  /** Colonne 4, la base amortissable (col. 2 − col. 3) : la valeur du registre. */
  base: number
  /** Colonne 5, « L 20 % » : l'application n'amortit qu'en linéaire. */
  mode: string
  /** Colonne 6, les amortissements antérieurs : le cumul au 31 décembre de l'année d'avant. */
  anterieurs: number
  /** Colonne 7, la dotation de l'année. */
  annee: number
  /**
   * La sortie du bien, quand il sort du registre DANS l'année (conception 63, § 6) : la ligne la dit (`mentionDeLaSortie`).
   * Absente sinon — pas nulle : la ligne d'un bien qui ne sort pas reste celle d'hier, clé pour clé.
   */
  sortie?: SortieDeLaLigne
}

/** La sortie dite sur la ligne d'un bien du tableau I : sa date et sa nature, telles que la base les garde. */
export interface SortieDeLaLigne {
  date: string
  nature: NatureDeLaSortie
}

export interface TotauxDesImmobilisations {
  prixTtc: Montant2035SD
  tvaDeduite: Montant2035SD
  base: number
  anterieurs: number
  annee: number
}

export interface TableauDesImmobilisations {
  lignes: LigneDesImmobilisations[]
  /** « Total général » (A) : la somme de la colonne 7. */
  totalGeneral: number
  /** (B) : les amortissements des véhicules sous le barème forfaitaire, le total B du cadre 7 — « à saisir » tant qu'ils ne sont pas tous dits. */
  vehiculesSousLeBareme: Montant2035SD
  /** (A − B), « à reporter ligne CH » : « à saisir » tant que B l'est. */
  dotationNette: Montant2035SD
  /** La case CH telle que la 2035-B l'imprime, et si le tableau la redit. */
  ch: number
  concorde: boolean
}

export interface Declaration2035SD {
  annee: number
  /** Ligne 1 : le bénéfice (CP) ou le déficit (CR) de la 2035-B, à l'euro. */
  benefice: number
  deficit: number
  immobilisations: TableauDesImmobilisations
  /**
   * Les cases CB et CK de la 2035-B, à l'euro, telles que son PDF les imprime : la plus ou moins-value nette à court terme des
   * sorties de l'année, que le cadre II de la page 4 détaille et reporte. L'application ne l'imprime pas (12/12/2026) : non nulles,
   * le report du cadre II se dit « à saisir », et sa mention dit ce qui manque — jamais un cadre vide en silence.
   */
  plusEtMoinsValuesACourtTerme: { cb: number; ck: number }
}

export interface Entree2035SD {
  annee: number
  /** Les cases de la 2035-A/B à l'euro, telles que leur PDF les imprime : `arrondirPourFormulaire`, ou l'instantané validé. */
  formulaire: ReadonlyMap<string, number>
  /** Le registre lu EN ENTIER : un bien manquant manquerait au tableau sans que rien le dise (le refus de l'écran). */
  immobilisations: readonly Immobilisation[]
  /** Le dossier redevable de la TVA : la colonne 3 lui est due, et l'application ne la connaît pas. */
  assujettiTva: boolean
  /**
   * La ligne (B), le total B du cadre 7 de la 2035-B (`cadre7DeLExercice(...).cadre.totalB`, CADRE7-Q2) : les amortissements à
   * réintégrer des véhicules sous le barème, « à saisir », ou 0 (rien à réintégrer, ou aucun véhicule au barème).
   */
  vehiculesSousLeBareme: Montant2035SD
  /**
   * Les sorties du registre (conception 63), celles que la 2035 a reçues (`sortiesPourLesMoteurs`), ou leur absence
   * (`SORTIES_ABSENTES`, le drapeau baissé : le tableau d'hier). Sans valeur par défaut : un tableau qui les ignorerait porterait
   * l'annuité entière d'un bien sorti en cours d'année, quand CH s'arrête à la veille de la sortie, et ne redirait plus CH.
   */
  sorties: SortiesDuRegistre
}

// L'euro d'un montant en centimes positifs, le demi-euro vers le haut : en entiers, jamais en virgule flottante.
const enEurosArrondis = (centimes: bigint): number => Number((centimes + 50n) / 100n)

// Le taux linéaire de la durée, au centième, à la française : 5 ans → « 20 », 3 ans → « 33,33 ».
export function modeLineaire(dureeAnnees: number): string {
  const taux = 100 / dureeAnnees
  const texte = Number.isInteger(taux) ? String(taux) : taux.toFixed(2).replace('.', ',')
  return `L ${texte} %`
}

// LA COLONNE 7 S'ADDITIONNE EN CH. Chaque dotation arrondie seule à l'euro ferait une colonne dont la somme s'écarte de la case
// CH (qui est l'arrondi de la SOMME au centime) d'un euro ou deux dès quelques biens : la ligne « à reporter ligne CH »
// mentirait. La méthode du plus fort reste : chaque dotation prend son euro inférieur, puis les euros qui manquent pour
// atteindre la cible vont aux plus forts restes (à égalité, l'ordre du tableau). Chaque ligne est donc son arrondi inférieur
// ou supérieur, jamais plus loin. Rend null si la cible n'est pas atteignable ainsi (elle l'est toujours quand elle est
// l'arrondi de la somme).
function repartirALEuro(centimes: readonly bigint[], cible: number): number[] | null {
  const planchers = centimes.map((c) => Number(c / 100n))
  let manque = cible - planchers.reduce((s, x) => s + x, 0)
  if (manque < 0 || manque > centimes.length) return null
  const ordre = centimes.map((c, i) => ({ i, reste: Number(c % 100n) })).sort((a, b) => b.reste - a.reste || a.i - b.i)
  const euros = [...planchers]
  for (const { i, reste } of ordre) {
    if (manque === 0) break
    if (reste === 0) return null
    euros[i] += 1
    manque--
  }
  return manque === 0 ? euros : null
}

export function tableauDesImmobilisations(e: Entree2035SD): TableauDesImmobilisations {
  const finDeLAnnee = `${e.annee}-12-31`
  // Les biens du registre acquis au plus tard le 31 décembre et pas sortis avant l'année : ceux que le cabinet détient, ou qui
  // sortent dans l'année. Dans l'ordre de leur mise en service, puis du libellé : un ordre stable d'une impression à l'autre.
  const biens = e.immobilisations
    .map((bien) => ({ bien, dateSortie: dateDeSortieDuBien(e.sorties, bien.id), sortie: sortieDansLAnnee(e.sorties, bien.id, e.annee) }))
    .filter(({ bien, dateSortie }) => bien.date_acquisition <= finDeLAnnee && (dateSortie === null || anneeDe(dateSortie) >= e.annee))
    .sort((a, b) => miseEnService(a.bien).localeCompare(miseEnService(b.bien)) || a.bien.libelle.localeCompare(b.bien.libelle)
      || a.bien.id.localeCompare(b.bien.id))

  // Les cumuls de la case CH (`dotationDeLExerciceAvecSortie`, SORTIE-Q1 (A)) : un bien sorti dans l'année porte en colonne 7 sa
  // dotation du 1er janvier à la VEILLE de la sortie, jamais l'annuité entière ; sans sortie, le calcul d'hier.
  // Un exercice que le cumul repris du bien couvre (BIENREPRIS2-Q1 (B), le drapeau levé) : rien en colonne 7, comme en CH — le cumul
  // de la fin d'année entier en antérieurs.
  const calcul = biens.map(({ bien, dateSortie, sortie }) => {
    const cumul = cumulAvecSortieCentimes(bien, finDeLAnnee, dateSortie)
    const anterieurs = dotationDansLeCumulRepris(bien, e.annee) ? cumul : cumulAvecSortieCentimes(bien, `${e.annee - 1}-12-31`, dateSortie)
    return { bien, sortie, base: BigInt(Math.round(bien.valeur * 100)), anterieurs, dotation: cumul - anterieurs }
  })

  const ch = e.formulaire.get('CH') ?? 0
  const sommeAuCentime = calcul.reduce((s, c) => s + c.dotation, 0n)
  // Le tableau redit CH quand l'arrondi de sa somme au centime EST la case : sinon le registre a bougé depuis (un exercice
  // validé relit CH de son instantané), ou CH porte autre chose que les dotations du registre — et c'est dit, jamais tu.
  const concorde = enEurosArrondis(sommeAuCentime) === ch
  const dotations = (concorde ? repartirALEuro(calcul.map((c) => c.dotation), ch) : null)
    ?? calcul.map((c) => enEurosArrondis(c.dotation))

  const lignes: LigneDesImmobilisations[] = calcul.map((c, i) => {
    const base = enEurosArrondis(c.base)
    return {
      id: c.bien.id,
      nature: c.bien.libelle,
      miseEnService: miseEnService(c.bien),
      prixTtc: e.assujettiTva ? 'a_saisir' : base,
      tvaDeduite: e.assujettiTva ? 'a_saisir' : 0,
      base,
      mode: modeLineaire(c.bien.duree_annees),
      anterieurs: enEurosArrondis(c.anterieurs),
      annee: dotations[i],
      ...(c.sortie === null ? {} : { sortie: c.sortie }),
    }
  })

  const totalGeneral = lignes.reduce((s, l) => s + l.annee, 0)
  const vehiculesSousLeBareme = e.vehiculesSousLeBareme
  return {
    lignes,
    totalGeneral,
    vehiculesSousLeBareme,
    dotationNette: vehiculesSousLeBareme === 'a_saisir' ? 'a_saisir' : totalGeneral - vehiculesSousLeBareme,
    ch,
    concorde,
  }
}

// La sortie d'un bien quand elle tombe DANS l'année déclarée : seule celle-là se dit sur sa ligne (un bien sorti plus tard est
// encore détenu au 31 décembre ; un bien sorti avant n'est plus au tableau).
function sortieDansLAnnee(sorties: SortiesDuRegistre, immobilisationId: string, annee: number): SortieDeLaLigne | null {
  if (sorties.etat !== 'lues') return null
  const s = sorties.sorties.find((x) => x.immobilisation_id === immobilisationId)
  return s && anneeDe(s.date_sortie) === annee ? { date: s.date_sortie, nature: s.nature } : null
}

/**
 * Ce que la ligne d'un bien sorti dit de sa sortie, aux mots de la fiche du bien (SortieDUnBien.tsx) : « sorti le 01/03/2026
 * (cession) » à l'écran ; sans la nature sur le PDF (`avecNature: false`), dont la colonne « Nature des immobilisations » ne
 * tiendrait pas « (reprise dans le patrimoine privé) » et le nom du bien à la fois.
 */
export function mentionDeLaSortie(sortie: SortieDeLaLigne, avecNature: boolean): string {
  const date = `sorti le ${formatDate(sortie.date)}`
  return avecNature ? `${date} (${LIBELLES_DES_SORTIES[sortie.nature].toLowerCase()})` : date
}

/** Les biens sortis dans l'année, dits par Clôture sous le bouton de la 2035-SD : « « Ordinateur », sorti le 01/03/2026 (cession) ». */
export function sortiesDuTableau(t: TableauDesImmobilisations): string[] {
  return t.lignes.flatMap((l) => l.sortie === undefined ? [] : [`« ${l.nature} », ${mentionDeLaSortie(l.sortie, true)}`])
}

/** Les totaux d'une suite de lignes (une page du tableau, ou ses annexes) : « à saisir » dès qu'une ligne l'est. */
export function totauxDesLignes(lignes: readonly LigneDesImmobilisations[]): TotauxDesImmobilisations {
  const somme = (valeurs: Montant2035SD[]): Montant2035SD =>
    valeurs.includes('a_saisir') ? 'a_saisir' : (valeurs as number[]).reduce((s, x) => s + x, 0)
  return {
    prixTtc: somme(lignes.map((l) => l.prixTtc)),
    tvaDeduite: somme(lignes.map((l) => l.tvaDeduite)),
    base: lignes.reduce((s, l) => s + l.base, 0),
    anterieurs: lignes.reduce((s, l) => s + l.anterieurs, 0),
    annee: lignes.reduce((s, l) => s + l.annee, 0),
  }
}

export function calculer2035SD(e: Entree2035SD): Declaration2035SD {
  return {
    annee: e.annee,
    benefice: e.formulaire.get('CP') ?? 0,
    deficit: e.formulaire.get('CR') ?? 0,
    immobilisations: tableauDesImmobilisations(e),
    plusEtMoinsValuesACourtTerme: { cb: e.formulaire.get('CB') ?? 0, ck: e.formulaire.get('CK') ?? 0 },
  }
}

// CE QUE CLÔTURE DIT AVANT LE CLIC, et que le PDF écrit en rouge au bas de sa page 3 : un tableau qui ne redit pas CH, ce qui
// reste à saisir. Vide, rien à dire.
export function avisDuTableauDesImmobilisations(t: TableauDesImmobilisations): string[] {
  const avis: string[] = []
  if (!t.concorde) {
    avis.push(`Le tableau des immobilisations (dotations ${formaterMontant(t.totalGeneral)} €) ne redit pas la case CH de la 2035-B (${formaterMontant(t.ch)} €) : `
      + `à vérifier avant le dépôt.`)
  }
  if (t.lignes.some((l) => l.prixTtc === 'a_saisir')) {
    avis.push('Dossier redevable de la TVA : le prix TVA comprise et la TVA déduite de chaque bien (colonnes 2 et 3) sont à saisir.')
  }
  if (t.vehiculesSousLeBareme === 'a_saisir') {
    avis.push('Les amortissements à réintégrer des véhicules sous le barème kilométrique ne sont pas tous dits (carte Véhicules) : '
      + 'la ligne (B) et la dotation nette sont à saisir.')
  } else if (t.vehiculesSousLeBareme > 0) {
    // La 2035 de l'application compte en CH la dotation de tout le registre : (A − B) ne la redit donc pas, et c'est CH qui
    // est à corriger sur la déclaration déposée (lib/forfaitKilometrique.ts, `amortissementsSousLeBareme`).
    // Le tiret moyen, jamais le signe moins (U+2212) : l'avis s'écrit aussi dans le PDF, en Helvetica (WinAnsi).
    avis.push(`La dotation nette (A – B = ${formaterMontant(Number(t.dotationNette))} €) n’est pas la case CH de la 2035-B `
      + `(${formaterMontant(t.ch)} €), qui compte aussi les ${formaterMontant(t.vehiculesSousLeBareme)} € des véhicules sous le barème : `
      + 'à corriger avant le dépôt.')
  }
  return avis
}

// 2035SD-Q1 (A), réponse du cabinet du 17/11/2026 : « Date de début de l'exercice de la profession » reprend le début
// d'activité saisi dans l'onglet Cotisations (`debuts_d_activite`), quand il est saisi et qu'il précède la fin de l'exercice
// déclaré ; sinon la case reste vide (une date postérieure à l'exercice ne se croit pas pour lui).
export function debutDeLaProfession(debutActivite: string | null, annee: number): string | null {
  if (debutActivite === null || !/^\d{4}-\d{2}-\d{2}$/.test(debutActivite)) return null
  return debutActivite <= `${annee}-12-31` ? debutActivite : null
}

// LA PÉRIODE DE LA DÉCLARATION (NOT-014, CES-038 ; comparaison n° 8, 04/12/2026). La 2035-SD 2026 imprime « RENSEIGNEMENTS
// RELATIFS À L'ANNÉE 2025 OU À LA PÉRIODE DU … AU … (si l'activité a commencé ou cessé en cours d'année) » : la déclaration vaut
// pour l'année civile (CGI art. 12 ; art. 93, 1 : les recettes et les dépenses de l'année), et la période ne se remplit que pour
// une activité commencée ou cessée en cours d'année. L'année d'un début d'activité postérieur au 1er janvier (onglet Cotisations),
// la période va du début au 31 décembre — la règle de la 2035-E (48S-Q3) : la fin de l'année civile, et une mention qui dit
// qu'une cessation dans l'année, que l'application ne tient nulle part, se corrige à la main (`mentionDeLaPeriode`). Hors d'une
// telle année : null, rien ne s'écrit (une année entière).
export function periodeDeLaDeclaration(debutActivite: string | null, annee: number): { du: string; au: string } | null {
  if (debutActivite === null || !/^\d{4}-\d{2}-\d{2}$/.test(debutActivite)) return null
  if (!(debutActivite > `${annee}-01-01` && debutActivite <= `${annee}-12-31`)) return null
  return { du: debutActivite, au: `${annee}-12-31` }
}
