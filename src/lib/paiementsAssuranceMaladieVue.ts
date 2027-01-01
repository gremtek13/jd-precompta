import type { EspaceVentes } from './espaceVentes'
import { formatDate, formatMoney } from './format'
import {
  LIBELLES_DES_ECARTS, paiementsInseres, periodeDeLImport,
  type ColonnesDUnePart, type GenreDUneColonne, type ImportAEnvoyer, type LectureDesPaiements, type PartDUneLigne,
  type PaiementAgrege, type PaiementEnBase, type PartDuPaiement, type ReglageDesColonnes,
} from './paiementsAssuranceMaladie'
import { retraitDUnImportQuiARemplaceDit } from './remplacementDesJourneesAssuranceMaladie'
import { ORGANISME_NON_DIT, codeDuRegime, regimeChoisi } from './regimesAssuranceMaladie'
import type { ImportAssuranceMaladie, PaiementAssuranceMaladie } from './types'

// LES MOTS ET LES RÈGLES DE L'ÉCRAN D'IMPORT DES PAIEMENTS DE L'ASSURANCE MALADIE (conception 53, lot NOE4 ; la lecture du
// fichier et les refus de la base : lib/paiementsAssuranceMaladie.ts ; la lecture en base : lib/paiementsAssuranceMaladieLecture.ts).
// Un module PUR : ni base, ni horloge, ni fichier. L'écran (`components/PaiementsAssuranceMaladie.tsx`) sert les deux espaces —
// le cabinet du dossier, le praticien sous « Banque » (NOE-Q1) — et chaque phrase a ses deux formes : le client tutoyé, le
// cabinet à l'infinitif.
//
// RIEN N'EST DEVINÉ (NOE1-Q1 : « faire l'écran d'abord, l'en-tête ensuite ») : le réglage des colonnes part VIDE, chaque
// colonne se choisit à la main sur son en-tête et son genre, jamais un exemple de valeur (conception 53, §3) ; tant qu'une
// colonne obligatoire manque, l'aperçu le dit et rien ne part.

/** La borne du fichier, jugée avant toute lecture sur la taille que le navigateur donne : un export de paiements d'une année
 *  tient en bien moins ; au-delà, ce n'est sans doute pas le bon fichier. */
export const TAILLE_FICHIER_PAIEMENTS_MAX = 10 * 1024 * 1024

export function refusDeLaTailleDesPaiements(octets: number, espace: EspaceVentes): string | null {
  if (octets <= TAILLE_FICHIER_PAIEMENTS_MAX) return null
  return espace === 'client'
    ? 'Ce fichier pèse plus de 10 Mo : un export de paiements pèse bien moins. Vérifie que c’est le bon fichier.'
    : 'Ce fichier pèse plus de 10 Mo : un export de paiements pèse bien moins. Vérifier que c’est le bon fichier.'
}

// UN FICHIER QUE L'APPAREIL NE LIT PAS, UN FICHIER SANS LIGNE (relecture adverse du câblage, 12/12/2026). Le navigateur refuse de
// lire un fichier retiré ou changé depuis son choix, ou un fichier d'un service en ligne pas encore téléchargé (iCloud, au
// téléphone du praticien) : il lève `NotReadableError` sous une phrase anglaise, que l'écran recopiait. Sa raison ne porte rien
// du fichier, mais rien n'en sort non plus : une phrase fixe. Un fichier vide, ou un en-tête seul, montrait « 0 ligne » et un
// réglage aux listes vides, sans dire que rien ne pourrait partir.
export const FICHIER_ILLISIBLE_DIT: Readonly<Record<EspaceVentes, string>> = {
  client: 'Ton fichier n’a pas pu être lu sur cet appareil : rouvre-le ou enregistre-le de nouveau, puis choisis-le encore.',
  cabinet: 'Ce fichier n’a pas pu être lu sur cet appareil : le rouvrir ou l’enregistrer de nouveau, puis le choisir encore.',
}

export const FICHIER_SANS_LIGNE_DIT: Readonly<Record<EspaceVentes, string>> = {
  client: 'Ton fichier ne porte aucune ligne de paiement : rien ne peut partir. Vérifie que c’est le bon fichier.',
  cabinet: 'Ce fichier ne porte aucune ligne de paiement : rien ne peut partir. Vérifier que c’est le bon fichier.',
}

export const LIBELLES_DES_PARTS: Readonly<Record<PartDuPaiement, string>> = {
  obligatoire: 'Part obligatoire',
  complementaire: 'Part complémentaire',
  forfait: 'Forfait',
}

/** L'organisme d'un paiement : deux codes, ou rien de dit. Jamais une personne. Sous la forme du facturé
 *  (`organismeDuFactureDit`, lib/factureAssuranceMaladieVue.ts) — l'intitulé du régime de la liste fermée et son code sur deux
 *  chiffres, la caisse sur trois —, pour que le cabinet lise le payé et le facturé du même onglet sous les mêmes mots (relecture
 *  du 02/12/2026 : « régime 1, caisse 751 » d'un côté, « CPAM (régime 01), caisse 751 » de l'autre). */
export function organismeDit(regime: number | null, caisse: number | null): string {
  if (regime === null && caisse === null) return ORGANISME_NON_DIT
  const connu = regime === null ? null : regimeChoisi(regime)
  const deRegime = regime === null ? null : connu ? `${connu.intitule} (régime ${codeDuRegime(connu)})` : `régime ${regime}`
  return [deRegime, caisse === null ? null : `caisse ${String(caisse).padStart(3, '0')}`].filter(Boolean).join(', ')
}

/** L'organisme d'un paiement, son organisme complémentaire compris quand il est dit (la part complémentaire, BOR-Q5 (B)) : des
 *  codes, jamais une personne. */
export function organismeDuPaiementDit(p: { regime: number | null; caisse: number | null; organisme_complementaire: number | null }): string {
  const caisse = organismeDit(p.regime, p.caisse)
  if (p.organisme_complementaire === null) return caisse
  const complementaire = `organisme complémentaire ${p.organisme_complementaire}`
  return p.regime === null && p.caisse === null ? complementaire : `${caisse}, ${complementaire}`
}

export const montantDit = (centimes: number) => formatMoney(centimes / 100)

/** Dit sous la case « en-tête » quand la première ligne n'en a pas la forme (`aLaFormeDUnEnTete`) : neutre, les deux espaces. */
export const PREMIERE_LIGNE_SANS_EN_TETE = 'La première ligne n’a pas la forme d’un en-tête (une de ses cellules porte des chiffres '
  + 'sans aucune lettre) : ses cellules ne s’affichent pas, et les colonnes se nomment par leur rang (« Colonne 1 », « Colonne 2 »…).'

/** Le genre d'une colonne, en mots : ce que toutes ses cellules non vides sont. « texte » quand ce n'est ni une date, ni un
 *  montant, ni un code, ni un statut — une colonne de noms se lit ainsi, et ne se choisit pas comme montant sans qu'on le voie. */
export function genreDit(genre: GenreDUneColonne): string {
  if (genre.vide) return 'vide'
  const genres = [
    genre.date ? 'date' : null, genre.montant ? 'montant' : null, genre.code ? 'code en chiffres' : null,
    genre.statut ? 'statut' : null,
  ].filter((g): g is string => g !== null)
  return genres.length === 0 ? 'texte' : genres.join(' ou ')
}

// ── Le réglage des colonnes, tel que l'écran le tient ──────────────────────────────────────────────────────────────────
export type UsageDUneColonne = 'journee' | 'montant' | 'statut' | 'regime' | 'caisse'

export const USAGES: readonly { usage: UsageDUneColonne; libelle: string; obligatoire: boolean }[] = [
  { usage: 'journee', libelle: 'Journée comptable', obligatoire: true },
  { usage: 'montant', libelle: 'Montant payé', obligatoire: true },
  { usage: 'statut', libelle: 'Statut (au choix)', obligatoire: false },
  { usage: 'regime', libelle: 'Code du régime (au choix)', obligatoire: false },
  { usage: 'caisse', libelle: 'Numéro de la caisse (au choix)', obligatoire: false },
]

export interface ReglageDUnePartALEcran {
  part: PartDUneLigne
  retenue: boolean
  colonnes: Readonly<Record<UsageDUneColonne, number | null>>
}

export const PARTS_DE_L_ECRAN: readonly PartDUneLigne[] = ['obligatoire', 'complementaire']

/** Le réglage de départ : aucune part retenue, aucune colonne choisie. */
export function reglageVide(): ReglageDUnePartALEcran[] {
  return PARTS_DE_L_ECRAN.map((part) => ({
    part, retenue: false, colonnes: { journee: null, montant: null, statut: null, regime: null, caisse: null },
  }))
}

/**
 * Le réglage qui partira au module, ou ce qui manque, en mots : une part au moins retenue, et pour chaque part retenue sa
 * journée comptable et son montant. Le reste des refus (une colonne hors du fichier, une colonne à deux usages) est celui du
 * module, `refusDuReglage`, que l'écran dit ensuite.
 */
export function reglageChoisi(parts: readonly ReglageDUnePartALEcran[], espace: EspaceVentes):
  { reglage: ReglageDesColonnes; manque: null } | { reglage: null; manque: string } {
  const retenues = parts.filter((p) => p.retenue)
  if (retenues.length === 0) {
    return {
      reglage: null,
      manque: espace === 'client'
        ? 'Coche la part obligatoire, la part complémentaire, ou les deux, selon ce que ton fichier porte.'
        : 'Cocher la part obligatoire, la part complémentaire, ou les deux, selon ce que le fichier porte.',
    }
  }
  for (const p of retenues) {
    for (const u of USAGES.filter((x) => x.obligatoire)) {
      if (p.colonnes[u.usage] === null) {
        const quoi = `la colonne « ${u.libelle} » de la ${LIBELLES_DES_PARTS[p.part].toLowerCase()}`
        return { reglage: null, manque: espace === 'client' ? `Choisis ${quoi}.` : `Choisir ${quoi}.` }
      }
    }
  }
  const reglage: ReglageDesColonnes = {
    parts: retenues.map((p): ColonnesDUnePart => ({
      part: p.part, journee: p.colonnes.journee as number, montant: p.colonnes.montant as number,
      statut: p.colonnes.statut, regime: p.colonnes.regime, caisse: p.colonnes.caisse,
    })),
  }
  return { reglage, manque: null }
}

// ── L'aperçu ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const pluriel = (n: number, mot: string, marque = 's') => `${n} ${mot}${n > 1 ? marque : ''}`

/** Ce que la lecture a laissé de côté, compté : les parts écartées par raison (jamais la valeur), puis les lignes qui les
 *  portent, vingt au plus. */
export function ecartsDits(lecture: LectureDesPaiements): string[] {
  const phrases: string[] = []
  const parRaison = new Map<string, number[]>()
  for (const e of lecture.ecartees) {
    const lignes = parRaison.get(e.raison) ?? []
    lignes.push(e.ligne)
    parRaison.set(e.raison, lignes)
  }
  for (const [raison, lignes] of parRaison) {
    const uniques = [...new Set(lignes)]
    const montrees = uniques.slice(0, 20).join(', ')
    const reste = uniques.length > 20 ? ` et ${uniques.length - 20} autres` : ''
    phrases.push(`${pluriel(lignes.length, 'part')} ${lignes.length > 1 ? 'écartées' : 'écartée'} — `
      + `${LIBELLES_DES_ECARTS[raison as keyof typeof LIBELLES_DES_ECARTS]} (ligne${uniques.length > 1 ? 's' : ''} ${montrees}${reste} du fichier).`)
  }
  if (lecture.sansMontant > 0) {
    phrases.push(`${pluriel(lecture.sansMontant, 'part')} sans montant : ${lecture.sansMontant > 1 ? 'ce ne sont pas des paiements' : 'ce n’est pas un paiement'}.`)
  }
  if (lecture.enAttente > 0) {
    phrases.push(`${pluriel(lecture.enAttente, 'part')} en attente : pas encore ${lecture.enAttente > 1 ? 'des paiements' : 'un paiement'}.`)
  }
  return phrases
}

export function rejetsDits(rejets: ImportAEnvoyer['rejets'] | { nombre: number | null; montant_centimes: number | null }): string {
  if (rejets === null || rejets.nombre === null || rejets.montant_centimes === null) return 'les rejets ne sont pas dits par le fichier'
  if (rejets.nombre === 0) return 'aucun rejet'
  return `${pluriel(rejets.nombre, 'rejet')}, ${montantDit(rejets.montant_centimes)}`
}

/** La cellule « Rejets du fichier » du tableau des imports : courte. Un fichier qui ne dit pas ses rejets porte ces trois mots,
 *  l'explication se disant UNE fois sous le tableau (`EXPLICATION_DES_REJETS_NON_DITS`) — le banc de la démonstration du
 *  03/12/2026 lisait la phrase entière, répétée à chaque ligne. */
export const REJETS_NON_DITS_COURT = 'non dit par le fichier'

export const EXPLICATION_DES_REJETS_NON_DITS = 'Rejets « non dit par le fichier » : le fichier importé ne donnait ni le nombre '
  + 'ni le montant de ses rejets.'

/** Les rejets d'une ligne du tableau des imports, ou null quand le fichier ne les dit pas (la cellule courte s'affiche alors). */
export function rejetsDuTableauDits(rejets: { nombre: number | null; montant_centimes: number | null }): string | null {
  return rejets.nombre === null || rejets.montant_centimes === null ? null : rejetsDits(rejets)
}

/** Les rejets d'un import, dits comme la base les garde (NOE4R-Q1 (A)) : CEUX DU FICHIER, le nombre et le montant qu'il dit —
 *  jamais ceux des seuls paiements qui partent, qu'aucune clé ne relie à un rejet. */
export function rejetsDuFichierDits(rejets: ImportAEnvoyer['rejets']): string {
  if (rejets === null) return 'les rejets ne sont pas dits par le fichier'
  if (rejets.nombre === 0) return 'aucun rejet dans le fichier'
  return `rejets du fichier : ${rejetsDits(rejets)}`
}

/** Le total net d'un ensemble de paiements, en centimes. */
export const totalDesPaiements = (paiements: readonly { montant_centimes: number }[]) =>
  paiements.reduce((s, p) => s + p.montant_centimes, 0)

/** Une période de journées, en mots : « journée comptable du … » d'un seul jour, « journées comptables du … au … » de
 *  plusieurs. */
function periodeDite(p: { du: string; au: string }): string {
  return p.du === p.au ? `journée comptable du ${formatDate(p.du)}` : `journées comptables du ${formatDate(p.du)} au ${formatDate(p.au)}`
}

/** Les journées d'un ensemble de paiements, en mots. */
function journeesDites(paiements: readonly Pick<PaiementAgrege, 'date_journee_comptable'>[]): string {
  const journees = paiements.map((p) => p.date_journee_comptable).sort()
  return periodeDite({ du: journees[0], au: journees[journees.length - 1] })
}

/**
 * La confirmation, qui NOMME ce qui part et ce qui reste dans le fichier (conception 53, §7, NOE4) : les paiements NOUVEAUX,
 * leurs journées et leur total ; ceux déjà en base aux mêmes chiffres, que la base passe, à part (leurs journées et leur
 * total) ; les rejets ; puis ce qui ne part pas. Relecture du 27/11/2026 : le total et les journées nommés étaient ceux du
 * fichier entier, paiements passés compris, sous « N paiements partent ». La confrontation est celle de la base et de
 * `confrontationAuxPaiementsEnBase` : la même clé, les mêmes chiffres ; un paiement en base à d'autres chiffres n'est pas
 * passé (la base refuse l'import, `refusAvantLEnvoi` le dit avant le clic, et cette phrase ne se montre pas — ou, sous le
 * remplacement d'une journée, NOE4R-Q2, il part et remplace). Les journées nommées sont la période que la base écrit sur
 * l'import (`periodeDeLImport`, NOE4R-Q1 (A)) ; les rejets, CEUX DU FICHIER, et la phrase le dit — aussi quand des journées du
 * fichier sont déjà en base : un rejet ne porte aucune clé que la base saurait passer.
 */
export function confirmationDeLImport(imp: ImportAEnvoyer, enBase: readonly PaiementEnBase[], espace: EspaceVentes): string {
  const nouveaux = paiementsInseres(imp, enBase)
  const passes = imp.paiements.filter((p) => !nouveaux.includes(p))
  const periode = periodeDeLImport(imp, enBase)
  // « En base » est un mot du cabinet : au praticien, ses chiffres partent « dans ton espace » (relecture à 390 px, 04/12/2026).
  const ou = espace === 'client' ? 'dans ton espace' : 'en base'
  const partent = nouveaux.length === 0 || periode === null ? `Aucun paiement nouveau ne part ${ou}.`
    : `${pluriel(nouveaux.length, 'paiement')} de l’assurance maladie ${nouveaux.length > 1 ? 'partent' : 'part'} ${ou}, `
      + `${periodeDite(periode)}, pour ${montantDit(totalDesPaiements(nouveaux))} au total ; ${rejetsDuFichierDits(imp.rejets)}.`
  const passesDits = passes.length > 0
    ? ` ${pluriel(passes.length, 'paiement')} déjà ${passes.length > 1 ? 'importés' : 'importé'} aux mêmes chiffres `
      + `${passes.length > 1 ? 'sont passés' : 'est passé'} : ${journeesDites(passes)}, ${montantDit(totalDesPaiements(passes))}`
      + (imp.rejets !== null && imp.rejets.nombre > 0 ? ' ; les rejets comptés restent ceux du fichier entier, ces journées comprises.' : '.')
    : ''
  const reste = espace === 'client'
    ? ' Rien d’autre ne part : les noms, les numéros de sécurité sociale, les actes, les numéros de facture et de lot restent '
      + 'dans ton fichier, sur ton appareil. Tout ou rien : si un seul paiement est refusé, rien ne s’importe.'
    : ' Rien d’autre ne part : les noms, les numéros de sécurité sociale, les actes, les numéros de facture et de lot restent '
      + 'dans le fichier, sur cet ordinateur. Tout ou rien : si l’application refuse un paiement, rien ne s’importe.'
  return partent + passesDits + reste
}

/** La phrase d'après l'import (NOE3-Q1, réponse du cabinet du 17/11/2026) : seuls les chiffres ont été gardés, et le conseil
 *  de supprimer le fichier source. */
export function phraseApresLImport(espace: EspaceVentes): string {
  return espace === 'client'
    ? 'Importé. Seuls les chiffres ont été gardés — par journée comptable, organisme et part, le montant et le nombre de '
      + 'factures — ; aucune ligne de ton fichier n’a quitté ton navigateur. Tu peux maintenant supprimer ce fichier de ton '
      + 'appareil : il porte les données de tes patients, et il n’est plus utile ici.'
    : 'Importé. Seuls les chiffres ont été gardés — par journée comptable, organisme et part, le montant et le nombre de '
      + 'factures — ; aucune ligne du fichier n’a quitté ce navigateur. Le fichier peut maintenant être supprimé de cet '
      + 'ordinateur : il porte les données des patients du praticien, et il n’est plus utile ici.'
}

/** Ce que l'écran du cabinet rappelle (conception 53, §4) : le praticien ne transmet pas ses retours ; s'il a choisi de remettre
 *  son fichier, il se lit ici, dans ce navigateur, et ne part nulle part. */
export const RAPPEL_AU_CABINET = 'Le praticien n’a pas à transmettre ses retours de l’assurance maladie : ils portent les données '
  + 'de ses patients. Il peut importer lui-même ses paiements depuis son espace, sous « Banque ». S’il a choisi de vous remettre '
  + 'son fichier, il se lit ici, dans ce navigateur : il ne part nulle part, et seuls des chiffres en sortent.'

export const PRESENTATION_AU_CLIENT = 'L’export des paiements de ton logiciel de facturation (un fichier CSV) se lit ici, dans ton '
  + 'navigateur : il ne part nulle part. Tu choisis ses colonnes, tu vois les paiements qu’il donne par journée comptable, '
  + 'organisme et part, puis tu importes : seuls ces chiffres partent, jamais un nom ni un numéro. Ils servent à ton cabinet à '
  + 'contrôler les virements de l’assurance maladie sur ton relevé ; ils ne comptent pas dans tes recettes une seconde fois.'

export const PRESENTATION_AU_CABINET = 'L’export des paiements du logiciel de facturation du praticien (un fichier CSV) se lit ici : '
  + 'ses colonnes se choisissent, l’aperçu donne les paiements par journée comptable, organisme et part, puis l’import ne fait '
  + 'partir que ces chiffres. Ils justifient et contrôlent les crédits du relevé ; ils n’entrent ni dans la 2035, ni dans la '
  + 'CA3, ni dans le FEC. Chacun s’associe au crédit qui le verse : dans la fiche du crédit, ou en lot sous les imports.'

/** Les imports dont un paiement a sa journée comptable dans un exercice validé : leur retrait, la base le refuse
 * (`retirer_import_assurance_maladie`, REFUS_DE_LA_FONCTION.retraitExerciceValide), et le cabinet, qui lit les exercices
 * validés, le dit avant le clic (scen-noemie-annee#2, relecture du 01/01/2027). Nul pour le client, qui ne les lit pas : la
 * base tranche, et dit son refus après le clic. */
export function importsDansUnExerciceValide(
  paiements: readonly Pick<PaiementAssuranceMaladie, 'import_id' | 'date_journee_comptable'>[], anneesValidees: readonly number[] | null,
): ReadonlySet<string> {
  if (anneesValidees === null || anneesValidees.length === 0) return new Set()
  const validees = new Set(anneesValidees)
  return new Set(paiements.filter((p) => validees.has(Number(p.date_journee_comptable.slice(0, 4)))).map((p) => p.import_id))
}

/** La confirmation d'un retrait, qui nomme ce qui part ; et, quand l'import a remplacé des paiements d'un import antérieur
 *  (`remplacesParLui`, lu dans la trace des remplacements, NOE4R-Q2 ; zéro sans elle), qu'ils ne reviennent pas. */
export function confirmationDuRetrait(imp: ImportAssuranceMaladie, paiements: readonly PaiementAssuranceMaladie[], espace: EspaceVentes,
  remplacesParLui: number): string {
  const siens = paiements.filter((p) => p.import_id === imp.id)
  // Une seule journée se dit au singulier (relecture à l'écran du 02/12/2026 : « des journées du 12/10/2026 au 12/10/2026 »).
  const periode = periodeDite({ du: imp.periode_du, au: imp.periode_au })
  return `Retirer l’import ${periode.startsWith('journée ') ? 'de la' : 'des'} ${periode} : `
    + `${pluriel(siens.length, 'paiement')}, ${montantDit(totalDesPaiements(siens))} au total, `
    + `${siens.length > 1 ? 'partent' : 'part'} avec lui. `
    + (espace === 'client'
      ? 'Tu pourras importer de nouveau le même fichier.'
      : 'Le même fichier pourra s’importer de nouveau.')
    + (remplacesParLui > 0 ? retraitDUnImportQuiARemplaceDit(remplacesParLui, espace) : '')
}

export const VIDE_DIT: Readonly<Record<EspaceVentes, string>> = {
  client: 'Tu n’as encore importé aucun paiement de l’assurance maladie.',
  cabinet: 'Aucun paiement de l’assurance maladie n’a encore été importé pour ce dossier.',
}

export const SANS_LA_CASE_BANQUE = 'Ton cabinet n’a pas ouvert « Banque » dans ton espace pour cette société : l’import de tes paiements de '
  + 'l’assurance maladie ne s’affiche pas ici. Demande-lui de l’ouvrir.'
