import { bienRepris } from './amortissements'
import { formatDate, formatMoney } from './format'
import {
  detteRepriseEnCentimes, ecritureDuPaiementDeLaDetteReprise, etatDuPaiementDeLaDetteReprise, lignesDuPaiement,
} from './paiementDeLaDetteReprise'
import type { ANouveau, EcritureBrouillon, Immobilisation, LigneBancaire } from './types'

// LE BIEN REPRIS PAYÉ APRÈS L'OUVERTURE (relecture adverse de la préparée 75, 25/12/2026). Un bien acquis AVANT l'ouverture d'un
// dossier repris (`bienRepris`, lib/amortissements.ts) est dans la balance reprise : sa facture n'écrit rien (`acquisitionsDesBiens`,
// motif `repris`), ni acquisition, ni contrepartie de banque. Quand cette facture est rapprochée d'un mouvement du relevé daté de
// l'ouverture ou après, ce mouvement n'a donc aucune écriture : le 512 du brouillon et le FEC s'écartent du relevé de son montant,
// l'exercice validé ainsi reporte une banque fausse au 1er janvier suivant, et la dette que la reprise porte (s'il en porte une)
// ne se solde jamais. La 2035 n'en est pas faussée : le prix d'un bien du registre n'est jamais une dépense déductible, seules ses
// dotations le sont (CGI, art. 93, 1, 2°), et elle l'écarte déjà (`pieceIdsImmobilisees`, lib/declaration2035.ts).
//
// Ce qu'aucun autre contrôle ne dit, établi par biensReprisPayesApresLOuverture.test.ts : ni `ecritures-a-generer` ni
// `pieces-en-attente-de-paiement` (la pièce sort de `piecesAComptabiliser`), ni la concordance de la 2035 (la pièce n'y entre pas),
// ni l'attention `rapproches-sans-contrepartie` (une pièce absente des pièces à comptabiliser ne s'y juge pas), ni la préparée 75
// (elle écarte le bien repris). Seul `banque-au-releve` le voit, comme un écart sans cause, et le retient
// (`banque-au-releve-retenue`) quand un relevé contrôlé finit le 31/12 — sans nommer la pièce, et sous un remède (« Régénérer »,
// le retrait d'un mouvement en double) qui n'y fait rien.
//
// LA RÈGLE, PURE. Un mouvement « rapproché » d'une pièce (`piece_id`), daté de l'exercice et pas avant l'ouverture (ce qui la
// précède est dans les comptes repris), d'un montant non nul, dont la pièce est celle d'un bien du registre acquis avant
// l'ouverture. Un AVERTISSEMENT, jamais un refus : selon le cas le remède est d'annuler un rapprochement fait par erreur, de
// corriger la date d'acquisition du registre, ou — le bien restait dû à l'ouverture — de solder une dette que l'application
// n'écrit pas encore (la question BIENREPRIS-Q1 au cabinet). Ne se jugent pas, comme dans la 75 : un règlement groupé, une
// ventilation, une part d'un virement mixte, un paiement par la caisse. Sans ouverture (un dossier qui n'est pas repris), aucun
// bien n'est repris : rien à dire.

export type MouvementDuBienRepris = Pick<LigneBancaire, 'id' | 'date' | 'montant' | 'statut' | 'piece_id'>
export type BienDuRegistre = Pick<Immobilisation, 'id' | 'piece_id' | 'date_acquisition' | 'libelle'>

export interface BienReprisPayeApresLOuverture<M extends MouvementDuBienRepris = MouvementDuBienRepris> {
  mouvement: M
  bien: BienDuRegistre
}

export function biensReprisPayesApresLOuverture<M extends MouvementDuBienRepris>(entree: {
  lignes: readonly M[]
  immobilisations: readonly BienDuRegistre[]
  /** La date des à-nouveaux du dossier repris (AAAA-MM-JJ), ou null : sans défaut. */
  ouverture: string | null
  /** L'exercice qui se juge. */
  annee: number
}): BienReprisPayeApresLOuverture<M>[] {
  const { lignes, immobilisations, ouverture, annee } = entree
  if (ouverture === null) return []
  const reprisParPiece = new Map<string, BienDuRegistre>()
  for (const bien of immobilisations) {
    if (bien.piece_id != null && bienRepris(bien, ouverture)) reprisParPiece.set(bien.piece_id, bien)
  }
  if (reprisParPiece.size === 0) return []
  const debut = `${annee}-01-01`
  const fin = `${annee}-12-31`
  return lignes
    .flatMap((mouvement) => {
      if (mouvement.statut !== 'rapprochee' || mouvement.piece_id == null) return []
      if (mouvement.date < debut || mouvement.date > fin || mouvement.date < ouverture) return []
      if (Math.round(mouvement.montant * 100) === 0) return []
      const bien = reprisParPiece.get(mouvement.piece_id)
      return bien ? [{ mouvement, bien }] : []
    })
    .sort((a, b) => (a.mouvement.date < b.mouvement.date ? -1 : a.mouvement.date > b.mouvement.date ? 1 : a.mouvement.id < b.mouvement.id ? -1 : 1))
}

/** Le préalable (un avertissement), aux mots des autres : le gabarit s'accorde au nombre de mouvements. */
export const MESSAGE_DES_BIENS_REPRIS_PAYES_APRES_L_OUVERTURE =
  "mouvement[s] rapproché[s] de la facture d'un bien acquis avant l'ouverture du dossier — la balance reprise porte ce bien, rien ne "
  + "s'écrit pour [ce mouvement|ces mouvements], et le 512 s'écarte du relevé d'autant : si le mouvement paie autre chose, annuler "
  + "ce rapprochement (Banque) ; si la date d'acquisition du registre est fausse, la corriger (Immobilisations ; un bien sorti du "
  + "registre : retirer d'abord sa sortie, corriger la date, puis la ressaisir) ; si le bien restait "
  + "dû à l'ouverture, ce paiement solde la dette que la balance reprise porte, et l'application ne l'écrit pas : validé ainsi, "
  + "l'exercice reporterait une banque et cette dette fausses."

/** Le détail : chaque mouvement, sa date, son montant, le bien et sa date d'acquisition. */
export function detailDesBiensReprisPayesApresLOuverture(cas: readonly BienReprisPayeApresLOuverture[]): string {
  return cas.map(({ mouvement, bien }) =>
    `le mouvement du ${formatDate(mouvement.date)} (${formatMoney(Math.abs(mouvement.montant))}), rapproché de la facture de « ${bien.libelle} », acquis le ${formatDate(bien.date_acquisition)}`,
  ).join(' ; ') + '. Dans Banque, filtre « Rapprochés ».'
}

// BIENREPRIS-Q1 (C), réponse du cabinet du 25/12/2026 : « le rendre bloquant et ajouter le geste qui écrit le paiement au 404 de
// la reprise ». LE PRÉALABLE BLOQUANT ATTEND LE GESTE. Sans lui, aucun remède ne laisse un 512 juste : annuler le rapprochement rend
// le mouvement « à traiter », et rien ne le classe alors au compte de la dette (le compte de bilan refuse les 40 et 41, l'écriture
// libre le 512, une catégorie en ferait une charge) ; corriger la date d'acquisition ne vaut que pour une date fausse. Retenir la
// validation avant le geste enfermerait donc le dossier dont le bien restait vraiment dû : drapeau baissé
// (`PAIEMENT_DE_LA_DETTE_REPRISE_PREVU`, lib/paiementDeLaDetteReprise.ts), l'avertissement d'hier, à l'octet. Drapeau levé (la 131
// en base), le mouvement dont l'écriture du paiement manque ou ne tient plus est RETENU quand la balance reprise porte une dette au
// compte des fournisseurs d'immobilisations du plan — le cas où le geste s'offre, et où le filet de la 131 refuserait la validation ;
// sans cette dette, il reste un avertissement, la base se taisant de même : rien ne l'écrirait (BIENREPRIS3-Q1 au cabinet). Le
// mouvement dont l'écriture du paiement tient ne se dit plus. Un mouvement dont la banque ne se sait pas n'est pas jugé ici (des
// comptes lus en partie retiennent déjà la validation) : il reste averti.
export interface JugementDesBiensReprisPayes<M extends MouvementDuBienRepris = MouvementDuBienRepris> {
  retenus: BienReprisPayeApresLOuverture<M>[]
  avertis: BienReprisPayeApresLOuverture<M>[]
}

export function jugerLesBiensReprisPayes<M extends MouvementDuBienRepris>(entree: {
  cas: readonly BienReprisPayeApresLOuverture<M>[]
  /** Tout le brouillon du dossier. */
  ecritures: readonly EcritureBrouillon[]
  aNouveaux: readonly Pick<ANouveau, 'compte' | 'sens' | 'montant'>[]
  /** Le compte du rôle `fournisseurs_immobilisations` du plan du dossier. */
  dette: string
  /** Le 512 du compte bancaire du mouvement (lib/banqueDuMouvement.ts), ou null s'il ne se sait pas. */
  banqueDe: (mouvement: M) => string | null
  /** `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU`, sans défaut. */
  paiementPrevu: boolean
}): JugementDesBiensReprisPayes<M> {
  if (!entree.paiementPrevu) return { retenus: [], avertis: [...entree.cas] }
  const porteLaDette = detteRepriseEnCentimes(entree.aNouveaux, entree.dette) > 0
  const retenus: BienReprisPayeApresLOuverture<M>[] = []
  const avertis: BienReprisPayeApresLOuverture<M>[] = []
  for (const c of entree.cas) {
    const banque = entree.banqueDe(c.mouvement)
    if (banque === null || c.mouvement.piece_id == null) { avertis.push(c); continue }
    const attendue = ecritureDuPaiementDeLaDetteReprise(c.mouvement, { banque, dette: entree.dette }, '')
    const lignes = lignesDuPaiement(entree.ecritures, c.mouvement.id, c.mouvement.piece_id)
    if (etatDuPaiementDeLaDetteReprise(lignes, attendue, c.mouvement.date) === 'ecrit') continue
    ;(porteLaDette ? retenus : avertis).push(c)
  }
  return { retenus, avertis }
}

/** Le préalable bloquant (drapeau levé), aux mots du filet de la 131 : ses remèdes nommés, le geste d'abord. */
export const MESSAGE_DES_BIENS_REPRIS_PAYES_RETENUS =
  "mouvement[s] rapproché[s] de la facture d'un bien acquis avant l'ouverture du dossier, sans l'écriture du paiement de sa dette "
  + "reprise — le 512 s'écarte du relevé d'autant : écrire ce paiement depuis la fiche du mouvement (« Écrire le paiement de la "
  + "dette reprise », Banque) ; si le mouvement paie autre chose, annuler ce rapprochement ; si la date d'acquisition du registre est "
  + "fausse, la corriger (Immobilisations ; un bien sorti du registre : retirer d'abord sa sortie, corriger la date, puis la "
  + "ressaisir)."

/** Le préalable bloquant de la borne rejugée (drapeau levé ; la troisième phrase du filet de la 131, la relecture adverse du
 *  25/12/2026) : ce que les mouvements ont payé de la dette reprise sort de celle que la balance reprise porte au compte. Aux mots
 *  de la base, ses montants au format de l'écran. */
export function messageDesPaiementsHorsDeLaDetteReprise(entree: {
  annee: number; dette: string; payeCentimes: number; repriseCentimes: number
}): string {
  return `L'exercice ${entree.annee} porte, au 31/12/${entree.annee}, des paiements de la dette reprise au compte ${entree.dette} pour `
    + `${formatMoney(entree.payeCentimes / 100)}, hors de la dette que la balance reprise y porte (${formatMoney(Math.max(entree.repriseCentimes, 0) / 100)}) : `
    + "corriger la balance reprise (Informations), ou annuler le rapprochement du paiement en trop (Banque), avant la validation."
}

/** L'avertissement, drapeau levé, d'un dossier dont la balance reprise ne porte pas la dette au compte du rôle : le geste ne s'offre pas. */
export function messageDesBiensReprisSansDette(dette: string): string {
  return "mouvement[s] rapproché[s] de la facture d'un bien acquis avant l'ouverture du dossier — rien ne s'écrit pour [ce mouvement|ces "
    + `mouvements], et le 512 s'écarte du relevé d'autant : la balance reprise ne porte aucune dette au compte des fournisseurs `
    + `d'immobilisations du plan (${dette}), et l'application n'écrit le paiement que de celle-là ; si le mouvement paie autre chose, `
    + "annuler ce rapprochement (Banque) ; si la date d'acquisition du registre est fausse, la corriger (Immobilisations ; un bien "
    + "sorti du registre : retirer d'abord sa sortie, corriger la date, puis la ressaisir)."
}

