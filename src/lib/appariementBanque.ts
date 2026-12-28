import { DEVISE_PIVOT, enEuros, montantPlausiblePourDevise } from './devises'
import type { LigneBancaire, Piece } from './types'
import type { MouvementsHorsDesLots } from './mouvementsDesVentes'
import { exemplaireDUneSource, type FacturesSources } from './facturesSources'

// Appariement pièce ↔ mouvement bancaire, et tri entre ce qui est certain et ce qui demande un
// arbitrage.
//
// L'intention produit : le cabinet ne doit relire que les cas douteux. Une pièce dont la banque
// confirme le montant, la date ET le fournisseur n'apprend rien à personne — la faire relire une par
// une, c'est le travail d'employé que cette application est censée supprimer. Mais « valider » est un
// acte professionnel : on ne le fait pas sur une ressemblance, on le fait sur une concordance.
//
// **Trois signaux indépendants, tous obligatoires.** Deux ne suffisent pas, et ce n'est pas une
// précaution théorique : sur le premier jeu de données réel, une pièce à 198 € avait le bon montant
// et la bonne date, un seul candidat en face — et un tiers lu « DARNIS JEREMY » (le nom du client
// lui-même) là où la banque disait « PRLV SEPA TRANSMEDICAL ». Les deux premiers critères la
// validaient avec un fournisseur faux. Le troisième l'a écartée.
//
// Un faux négatif coûte un clic. Un faux positif inscrit une donnée fausse comme vérifiée par le
// cabinet. Les règles ci-dessous penchent donc systématiquement vers l'arbitrage.

// Écart maximal entre la date de la pièce et celle du mouvement bancaire.
//
// Sept jours, et pas cinq, parce qu'un prélèvement mensuel est facturé le 1er ou le dernier jour du
// mois et débité le 5, le 6 ou le 7. À cinq jours, le cas le plus courant d'un dossier — l'abonnement
// prélevé — ne s'apparie jamais.
//
// Mesuré sur le relevé réel du dossier pilote, 41 pièces contre 385 mouvements :
//
//   tolérance |  certains | à arbitrer
//           5 |         0 |          4
//           6 |         4 |          5
//           7 |         6 |          6   <- retenu
//     8 à 15  |         6 |          7
//          30 |         4 |         21
//
// La courbe dit deux choses. Tout ce qui est gagnable l'est à sept jours : de 8 à 15, plus une seule
// paire certaine de plus. Et au-delà, ça se RETOURNE — à trente jours les mouvements récurrents du
// même montant deviennent interchangeables, « plusieurs mouvements possibles » explose, et le nombre
// de paires sûres RECULE. Élargir davantage ne rendrait pas le rapprochement plus permissif, ça le
// rendrait plus bête.
export const JOURS_TOLERANCE = 7

// Libellé générique posé par l'import quand la colonne « Libellé » du relevé est vide sur cette
// ligne (voir BanqueTab). Il ne dit rien : dans ce cas la ligne brute du fichier, conservée à part,
// contient le vrai texte de la banque. Sur le premier relevé réel, 250 lignes sur 385 étaient dans ce
// cas — sans ce repli, les deux tiers d'un relevé ne peuvent confirmer aucun fournisseur.
const LIBELLE_GENERIQUE = 'Mouvement bancaire'

export function libelleExploitable(ligne: Pick<LigneBancaire, 'libelle' | 'libelle_brut'>): string {
  const libelle = ligne.libelle?.trim() ?? ''
  if (libelle && libelle !== LIBELLE_GENERIQUE) return libelle
  return ligne.libelle_brut?.trim() ?? ''
}

function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// Mots trop courants pour identifier qui que ce soit. « Cabinet Martin » et « Cabinet Dupont » se
// confirmeraient l'un l'autre sur « cabinet » — exactement le faux positif que ce module existe pour
// éviter. S'y ajoutent les mots que la banque colle devant tous ses libellés.
const MOTS_NON_DISCRIMINANTS = new Set([
  'sarl', 'sasu', 'eurl', 'selarl', 'scop', 'societe', 'entreprise', 'cabinet', 'groupe',
  'monsieur', 'madame', 'france', 'paris', 'facture', 'client', 'compte', 'service', 'services',
  'prlv', 'sepa', 'virement', 'carte', 'achat', 'paiement', 'prelevement', 'mouvement', 'bancaire',
])

// Les mots d'un tiers qui peuvent réellement l'identifier. Cinq caractères au minimum : en dessous,
// un fragment se retrouve par hasard dans n'importe quel libellé bancaire.
export function motsIdentifiants(tiers: string | null): string[] {
  if (!tiers) return []
  return normaliser(tiers)
    .split(' ')
    .filter((mot) => mot.length >= 5 && !MOTS_NON_DISCRIMINANTS.has(mot))
}

// Le fournisseur lu sur la pièce se retrouve-t-il dans le libellé de la banque ? Un seul mot
// identifiant suffit, parce qu'un OCR ajoute volontiers du bruit autour du nom — sur le jeu réel,
// « Transmedical\net soigner redevient » (un bout du slogan collé au nom) est bien le même
// fournisseur que « PRLV SEPA TRANSMEDICAL ».
//
// Le sens de la recherche compte : on cherche le mot de la PIÈCE dans le libellé de la BANQUE, jamais
// l'inverse. Les libellés bancaires sont tronqués (« PRLV SEPA MACSF-ASSU- ») ; chercher leurs mots
// dans le tiers échouerait sur une troncature.
// La comparaison se fait mot à mot, jamais en cherchant une sous-chaîne dans le libellé entier : un
// nom peut en contenir un autre. « PRLV SEPA MEDICAL SERVICE » contient la suite de lettres
// « medical » présente aussi dans « Transmedical » — au centime et au jour près, ça validait le
// prélèvement d'un tout autre fournisseur. Défaut trouvé par le test, pas par la relecture.
//
// Un mot tronqué reste accepté, parce que les banques coupent leurs libellés
// (« SWISSLIFE PREVOYAN »), mais seulement en début de mot : l'un des deux doit commencer par
// l'autre. « medical » et « transmedical » ne se confirment donc dans aucun sens.
// Préfixe de terminal carte collé au nom du commerçant par la banque : « CB30ANTHROPIC* C »,
// « CB59FLAMACO », « CB30CONVERGENCE ». Il n'est séparé par rien, donc la comparaison mot à mot ne
// retrouve jamais le commerçant — « cb30convergence » ne commence pas par « convergence » et
// réciproquement. Constaté sur les trois dossiers : 56 mouvements par carte, dont AUCUN ne pouvait
// confirmer son fournisseur. Ils partaient tous à l'arbitrage manuel, en silence.
//
// Retiré mot par mot, jamais par une recherche de sous-chaîne dans le libellé entier : c'est
// précisément ce que ce module refuse de faire (voir plus bas). Le mot nettoyé reste soumis au
// plancher de cinq caractères, donc « CB30cote de boeu » ne rend pas « cote » identifiant.
const PREFIXE_CARTE = /^cb\d+/

export function tiersConfirmeParBanque(tiers: string | null, libelleBanque: string): boolean {
  return motsSeConfirment(motsIdentifiants(tiers), motsDuLibelle(libelleBanque))
}

// Les deux moitiés de `tiersConfirmeParBanque`, pour qui confronte un même libellé à beaucoup de tiers (les candidats du
// relevé, lib/mouvementsDesVentes.ts) : chaque texte ne se normalise qu'une fois. Les mots d'un libellé bancaire, de cinq
// caractères au moins, le préfixe d'un terminal carte détaché.
export function motsDuLibelle(libelleBanque: string): string[] {
  return normaliser(libelleBanque)
    .split(' ')
    .flatMap((m) => (PREFIXE_CARTE.test(m) ? [m, m.replace(PREFIXE_CARTE, '')] : [m]))
    .filter((m) => m.length >= 5)
}

// Un mot du tiers (`motsIdentifiants`) retrouvé dans un mot du libellé (`motsDuLibelle`), l'un commençant par l'autre.
// Aucun mot d'un côté ou de l'autre : rien ne se confirme.
export function motsSeConfirment(motsDuTiers: readonly string[], motsBanque: readonly string[]): boolean {
  return motsDuTiers.some((mot) => motsBanque.some((b) => b.startsWith(mot) || mot.startsWith(b)))
}

export type MotifArbitrage =
  | 'plusieurs mouvements possibles'
  | 'plusieurs pièces possibles'
  | 'aucun fournisseur lu sur la pièce'
  | 'fournisseur non confirmé par le libellé bancaire'
  | 'sens contraire au type de pièce'
  | typeof MOTIF_ECHEANCE_EN_FACE

export interface Appariement {
  piece: Piece
  ligne: LigneBancaire
  ecartJours: number
}

export interface AppariementDouteux extends Appariement {
  motif: MotifArbitrage
}

export interface AnalyseAppariements {
  // Concordance sur les trois signaux : ces pièces peuvent être validées et rapprochées en un geste.
  certains: Appariement[]
  // Tout le reste de ce qui ressemble à un appariement, avec la raison du doute. Présenté à
  // l'opérateur plutôt qu'écarté : c'est là que se trouve son travail.
  aArbitrer: AppariementDouteux[]
}

// Deux montants égaux en valeur absolue à un centime près, comptés en CENTIMES ENTIERS (relecture adverse du 02/12/2026) :
// comparés en virgule flottante (`|(|a| − |b|)| ≤ 0,01`), un centime d'écart passait pour 12,34 contre 12,35 et pas pour
// 100,00 contre 100,01 (0,010000000000005 > 0,01) — une paire sur neuf, sans autre raison que la représentation des nombres.
function aUnCentimePres(a: number, b: number): boolean {
  return Math.abs(Math.round(Math.abs(a) * 100) - Math.round(Math.abs(b) * 100)) <= 1
}

function jourDe(iso: string): number {
  // Comparaison de dates seules, en UTC : passer par l'heure locale ferait varier l'écart d'un jour
  // selon le fuseau de la machine qui ouvre l'écran.
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000
}

// L'écart en jours entre deux dates `AAAA-MM-JJ`, tel que ce module le compte pour ses tolérances —
// exporté pour que le panneau d'un mouvement annonce l'écart même que le rapprochement a mesuré,
// plutôt qu'un calcul voisin qui dépendrait du fuseau de qui regarde.
export function ecartEnJours(a: string, b: string): number {
  return Math.abs(jourDe(a) - jourDe(b))
}

// L'égalité des montants au centime est le premier des trois signaux — sauf pour une pièce libellée
// en devise étrangère, où elle ne peut JAMAIS être vraie : la facture dit 24,00 USD, la banque débite
// 20,68 € à son propre cours, frais compris. Exiger l'égalité reviendrait à ne jamais rapprocher une
// facture étrangère, donc à ne jamais connaître son montant réel.
//
// Elle est alors remplacée — pas supprimée — par une borne de vraisemblance autour de la conversion
// provisoire (voir ECART_CHANGE_TOLERE). Trois signaux indépendants restent donc exigés, et c'est
// délibéré : sur le relevé réel du dossier, la facture OpenAI d'août (20,60 € convertis) tombe à
// 4,3 % d'un prélèvement d'assurance MACSF de 19,72 € daté de cinq jours plus tard. Montant
// plausible, date dans la tolérance — seul le libellé l'écarte. La borne ne confirme rien à elle
// seule, elle écarte l'absurde.
//
// Une pièce en devise qu'on n'a pas su convertir n'a pas d'ancre du tout : aucun montant ne peut
// alors être jugé plausible, et la paire n'est pas formée ici. Elle se rapproche à la main, ce qui
// est le bon niveau d'attention pour une pièce dont on ignore encore ce qu'elle vaut.
function montantCompatible(piece: Piece, ligne: LigneBancaire): boolean {
  // Une devise ÉTRANGÈRE EXPLICITE, jamais « tout ce qui n'est pas EUR » : une pièce dont le champ
  // manque — requête qui ne l'a pas sélectionné, ligne construite à la main — vaudrait sinon devise
  // étrangère, et TOUTES les pièces gagneraient silencieusement cinq pour cent de tolérance sur le
  // montant. La règle stricte est celle par défaut ; l'assouplissement doit être demandé.
  if (piece.devise && piece.devise !== DEVISE_PIVOT) {
    return montantPlausiblePourDevise(piece.montant_ttc!, ligne.montant)
  }
  return aUnCentimePres(piece.montant_ttc!, ligne.montant)
}

// Le SENS d'une paire : un achat se paie par un débit, une vente s'encaisse par un crédit, un avoir à l'inverse. Exigé
// par CHAQUE chemin qui propose une pièce à un mouvement — le rapprochement certain (`motifDeDoute`), « Tout rapprocher »
// et la fiche d'un mouvement (`candidatsPieces`) : les montants s'y comparent en valeur absolue, et un achat de 60 € daté
// du 3 mars se rapprochait du virement de 60 € d'un patient du 5 — la recette sortait de la 2035, et la base, qui ne
// juge aucun sens sur `piece_id`, l'acceptait. Exporté aussi pour le choix à la main de la fiche, qui le DIT sans le
// refuser, et pour la proposition du client (lib/banqueCabinet.ts).
export function sensCoherent(piece: Piece, ligne: LigneBancaire): boolean {
  // Une pièce à montant négatif est un avoir : il revient sur le compte, donc en crédit pour un achat.
  const montantPiece = piece.montant_ttc ?? 0
  const attenduPositif = (piece.type_piece === 'vente') !== (montantPiece < 0)
  return attenduPositif ? ligne.montant > 0 : ligne.montant < 0
}

// Un montant qui n'apparaît nulle part dans le relevé importé, à AUCUNE date, est un signal plus
// grave qu'une simple absence de rapprochement : deux causes possibles, qu'aucune règle interne au
// document ne peut départager. Soit le relevé est incomplet (l'opération n'a jamais été déposée sur
// ce compte) — soit le montant lu sur la pièce est FAUX, l'extraction ayant pris le mauvais total
// d'un document qui en porte plusieurs (sous-total de ligne, solde antérieur, montant déjà réglé). Ces
// trois montants bouclent alors entre eux (HT + TVA = TTC) sans que rien à l'intérieur du document ne
// les contredise — `piecesTvaImpossible` ne voit rien. Seule une source EXTÉRIEURE au document, le
// relevé bancaire, peut lever le doute : d'où la dépendance de ce contrôle au rapprochement plutôt
// qu'à l'OCR.
//
// Ignore les pièces en devise étrangère : leur montant en euros est une conversion au taux du jour du
// dépôt (voir lib/tauxChange.ts), jamais le montant qui doit apparaître tel quel sur le relevé — c'est
// `montantCompatible` qui gère déjà leur cas avec une tolérance dédiée.
//
// Ne regarde que le MONTANT, sans tolérance de date ni de tiers : c'est délibéré. La question posée
// ici n'est pas « ce mouvement est-il celui de cette pièce » (le travail d'`analyserAppariements`),
// mais « ce montant existe-t-il quelque part dans ce qui a été importé ». Élargir la date la
// rendrait aveugle à un relevé qui ne couvre simplement pas la bonne période.
export function piecesMontantIntrouvableEnBanque(pieces: Piece[], lignes: LigneBancaire[]): Piece[] {
  return pieces.filter((piece) => {
    if (piece.montant_ttc == null) return false
    if (piece.devise && piece.devise !== DEVISE_PIVOT) return false
    return !lignes.some((ligne) => aUnCentimePres(piece.montant_ttc!, ligne.montant))
  })
}

// L'EXEMPLAIRE D'UNE FACTURE SOURCE N'EST LE JUSTIFICATIF D'AUCUN MOUVEMENT (étape VF6d ; lib/lotsDeLaJumelleInversee.ts) :
// la base refuse qu'il soit rapproché, réglé par une part d'un virement groupé, écrit ou lettré (G4) — la vente se règle et
// s'écrit par sa facture et ses encaissements. Il n'entre donc ni dans les paires, ni dans leur unicité : il ne dispute
// rien à une autre pièce. Le crédit qui paie sa facture, quand elle attend encore son encaissement, est un candidat de la
// vente (`candidatsDeLaVente`, lib/mouvementsDesVentes.ts), qu'aucun lot ne prend. `sources` n'a pas de valeur par défaut :
// un appelant qui l'oublierait proposerait un rapprochement que la base refuse.
export function analyserAppariements(
  pieces: Piece[],
  lignes: LigneBancaire[],
  sources: FacturesSources,
  joursTolerance = JOURS_TOLERANCE,
): AnalyseAppariements {
  const piecesUtiles = pieces.filter((p) => p.montant_ttc != null && p.date_piece && !exemplaireDUneSource(p, sources))
  const lignesUtiles = lignes.filter((l) => l.statut === 'non_rapprochee')

  const paires: Appariement[] = []
  for (const piece of piecesUtiles) {
    for (const ligne of lignesUtiles) {
      if (!montantCompatible(piece, ligne)) continue
      const ecartJours = Math.abs(jourDe(piece.date_piece!) - jourDe(ligne.date))
      if (ecartJours > joursTolerance) continue
      paires.push({ piece, ligne, ecartJours })
    }
  }

  // Unicité mutuelle : une pièce qui pourrait aller sur deux mouvements, ou un mouvement que deux
  // pièces se disputent, n'est pas un cas certain — même si tout le reste concorde. C'est ce qui
  // arrive avec deux factures mensuelles identiques, ou une pièce déposée deux fois.
  const lignesParPiece = new Map<string, number>()
  const piecesParLigne = new Map<string, number>()
  for (const p of paires) {
    lignesParPiece.set(p.piece.id, (lignesParPiece.get(p.piece.id) ?? 0) + 1)
    piecesParLigne.set(p.ligne.id, (piecesParLigne.get(p.ligne.id) ?? 0) + 1)
  }

  const certains: Appariement[] = []
  const aArbitrer: AppariementDouteux[] = []

  for (const paire of paires) {
    const motif = motifDeDoute(paire, lignesParPiece, piecesParLigne)
    if (motif) aArbitrer.push({ ...paire, motif })
    else certains.push(paire)
  }

  certains.sort(parCertitude)
  aArbitrer.sort(parCertitude)

  return { certains, aArbitrer }
}

// Le plus sûr d'abord : écart de date le plus faible, à égalité le montant le plus élevé (celui dont une erreur coûterait le
// plus cher à laisser passer).
function parCertitude(a: Appariement, b: Appariement): number {
  return a.ecartJours - b.ecartJours || Math.abs(b.ligne.montant) - Math.abs(a.ligne.montant)
}

// UNE PIÈCE ET UNE ÉCHÉANCE NE SE DÉPARTAGENT PAS, DANS « VALIDER ET RAPPROCHER » AUSSI (relecture adverse du 12/12/2026). RAPP-Q1
// (A) ne le tenait que pour « Tout rapprocher » (`planRapprochementAutomatique`) : l'avis d'appel de l'Urssaf déposé en pièce, dont
// le tiers se lit au libellé du prélèvement, passait pour certain — le lot le validait, le rapprochait, et l'échéance de l'onglet
// Cotisations, du même montant et à la même date, restait sans paiement, sa charge comptée par la pièce. La paire passe « à
// trancher », sous sa raison, et c'est l'opérateur qui choisit dans la fiche du mouvement.
//
// Dans la fenêtre de l'appariement (`JOURS_TOLERANCE`, celle qui forme ce lot), comme `justificatifPossible` pose la même
// question au lot des règles. Les échéances sont celles que `candidatsCotisations` offrirait : ni rapprochées, ni payées depuis
// le compte personnel, du sens et du montant du mouvement. Aucune valeur par défaut : l'écran les passe lues en entier, et retient
// le lot sur une lecture partielle (`referencesIncompletes`).
export const MOTIF_ECHEANCE_EN_FACE = 'une échéance de cotisation attend aussi ce mouvement'

export function sousLesEcheancesEnFace(
  analyse: AnalyseAppariements,
  cotisations: readonly CotisationRapprochable[],
  cotisationsRapprochees: ReadonlySet<string>,
): AnalyseAppariements {
  if (analyse.certains.length === 0 || cotisations.length === 0) return analyse
  const certains: Appariement[] = []
  const aArbitrer: AppariementDouteux[] = [...analyse.aArbitrer]
  for (const a of analyse.certains) {
    if (echeancesEnFace(a.ligne, cotisations, cotisationsRapprochees).length > 0) {
      aArbitrer.push({ ...a, motif: MOTIF_ECHEANCE_EN_FACE })
    } else certains.push(a)
  }
  if (certains.length === analyse.certains.length) return analyse
  return { certains, aArbitrer: aArbitrer.sort(parCertitude) }
}

function motifDeDoute(
  paire: Appariement,
  lignesParPiece: Map<string, number>,
  piecesParLigne: Map<string, number>,
): MotifArbitrage | null {
  if ((lignesParPiece.get(paire.piece.id) ?? 0) > 1) return 'plusieurs mouvements possibles'
  if ((piecesParLigne.get(paire.ligne.id) ?? 0) > 1) return 'plusieurs pièces possibles'
  if (!sensCoherent(paire.piece, paire.ligne)) return 'sens contraire au type de pièce'
  if (motsIdentifiants(paire.piece.tiers).length === 0) return 'aucun fournisseur lu sur la pièce'
  if (!tiersConfirmeParBanque(paire.piece.tiers, libelleExploitable(paire.ligne))) {
    return 'fournisseur non confirmé par le libellé bancaire'
  }
  return null
}

// ————————————————————————————————————————————————————————————————————————————————————————————————
// RAPPROCHEMENT ASSISTÉ DE L'ÉCRAN BANQUE — une politique DIFFÉRENTE de celle ci-dessus, et c'est
// voulu.
//
// `analyserAppariements` décide s'il faut VALIDER une pièce, acte professionnel : trois signaux, dont
// le fournisseur lu dans le libellé, et sept jours de tolérance. Ce qui suit décide s'il faut RELIER
// un mouvement à une pièce DÉJÀ validée par un humain : deux signaux (montant au centime, date à cinq
// jours), parce que la pièce a déjà été regardée — et le SENS, qui n'est pas un signal mais une condition
// (`sensCoherent`) : sans lui, un achat se rapprochait d'une recette du même montant. Les deux tolérances
// sont donc distinctes par construction et ne doivent pas être confondues — d'où deux constantes, deux
// noms. La question inverse, « ce mouvement a-t-il peut-être son justificatif ? », prend la plus LARGE
// des deux (`piecesDuMemeMontant`).
//
// CE QUI N'EST PAS UNE POLITIQUE, EN REVANCHE, C'EST DE TRANCHER À PILE OU FACE. L'écran faisait
// `piecesValidees.find(...)` : quand deux pièces convenaient aussi bien l'une que l'autre, la
// première de la liste gagnait, en masse, sur un clic, sans que rien ne le dise. Or le commentaire
// de `motifDeDoute` ci-dessus nomme exactement ce cas — « deux factures mensuelles identiques, ou
// une pièce déposée deux fois » — et ce dossier en porte un : deux dépôts du même document
// Transmedical à 38,40 €, que ce fichier documente depuis longtemps. Le module refusait de trancher
// pendant que l'écran tranchait.
//
// Un faux négatif coûte un clic : la ligne reste dans la liste, avec son panneau qui montre TOUTES
// les candidates triées. Un faux positif attache le mauvais justificatif à un mouvement, laisse le
// vrai mouvement de l'autre mois sans pièce, et part en piste d'audit.
export const JOURS_TOLERANCE_RAPPROCHEMENT = 5

export interface CotisationRapprochable {
  id: string
  echeance: string
  montant_appele: number
  montant_verse: number | null
  // Payée depuis le compte personnel de l'exploitant (lib/cotisationPersonnelle.ts) : aucun mouvement ne la paie plus.
  // Obligatoire, comme la colonne : un appelant qui l'oublierait proposerait une échéance déjà payée.
  paiement_personnel_le: string | null
}

export interface RapprochementPropose {
  ligneId: string
  pieceId?: string
  cotisationId?: string
}

export interface PlanRapprochement {
  retenus: RapprochementPropose[]
  // Lignes qui ont des candidates mais dont aucune ne s'impose — laissées à l'opérateur. Comptées
  // plutôt que tues : un bouton qui annonce « 12 » en traitant 9 ne dit pas où sont passées les 3
  // autres, et c'est la règle du pack (« un livrable incomplet le dit »).
  ecartesPourAmbiguite: number
  // Les mouvements des ventes facturées qu'une pièce ou une échéance semblait justifier (étape VF5a2) : jamais rapprochés —
  // la garde G2 le refuserait —, et comptés à part, jamais parmi les ambigus. La carte dit combien, et pourquoi.
  ecartesParLesVentes: LigneBancaire[]
}

function montantEgal(a: number | null | undefined, b: number): boolean {
  return a != null && aUnCentimePres(a, b)
}

// Les pièces libres du même montant qu'un mouvement, à `joursTolerance` près, DANS LES DEUX SENS : le socle commun des
// deux questions qui suivent, qui ne se posent pas avec la même prudence.
function piecesEnFace(
  ligne: LigneBancaire,
  pieces: readonly Piece[],
  dejaRapprochees: ReadonlySet<string>,
  sources: FacturesSources,
  joursTolerance: number,
): Piece[] {
  // Les signaux bon marché d'abord (le montant, puis la date du mouvement lue une fois) : une conjonction pure, le même rendu
  // dans le même ordre ; le banc de charge pose cette question à chaque mouvement du relevé.
  const jour = jourDe(ligne.date)
  return pieces.filter((p) =>
    montantEgal(p.montant_ttc, ligne.montant)
    && p.date_piece != null
    && Math.abs(jourDe(p.date_piece) - jour) <= joursTolerance
    && !dejaRapprochees.has(p.id)
    && !exemplaireDUneSource(p, sources))
}

/** Une fenêtre ORIENTÉE autour d'un mouvement : la pièce datée au plus `avantLeMouvement` jours avant lui, au plus `apresLeMouvement` après. */
export interface FenetreOrientee {
  avantLeMouvement: number
  apresLeMouvement: number
}

/**
 * `piecesEnFace`, sur une fenêtre ORIENTÉE (NDF-Q1 : le remboursement d'une note de frais de l'exploitant suit la note, de loin
 * parfois, et la précède rarement). Les mêmes conditions, dans les deux sens ; les signaux bon marché d'abord — le montant, puis
 * la date —, le reste ensuite. Le rendu : la pièce la plus proche du mouvement d'abord, à égalité l'ordre des entrées.
 */
export function piecesEnFaceDansLaFenetre(
  ligne: LigneBancaire,
  pieces: readonly Piece[],
  dejaRapprochees: ReadonlySet<string>,
  sources: FacturesSources,
  fenetre: FenetreOrientee,
): Piece[] {
  const jour = jourDe(ligne.date)
  const retenues: { piece: Piece; ecart: number }[] = []
  for (const p of pieces) {
    if (p.date_piece == null || !montantEgal(p.montant_ttc, ligne.montant)) continue
    const ecart = jour - jourDe(p.date_piece)
    if (ecart > fenetre.avantLeMouvement || -ecart > fenetre.apresLeMouvement) continue
    if (dejaRapprochees.has(p.id) || exemplaireDUneSource(p, sources)) continue
    retenues.push({ piece: p, ecart: Math.abs(ecart) })
  }
  return retenues.sort((a, b) => a.ecart - b.ecart).map((x) => x.piece)
}

/**
 * Les pièces validées qui conviennent à ce mouvement — toutes, jamais la première, et seulement DANS LE SENS du mouvement
 * (`sensCoherent`) : ce sont elles que « Tout rapprocher » écrit et que la fiche propose. Jamais l'exemplaire d'une facture
 * source (G4, étape VF6d) : `sources` n'a pas de valeur par défaut.
 */
export function candidatsPieces(
  ligne: LigneBancaire,
  piecesValidees: Piece[],
  dejaRapprochees: ReadonlySet<string>,
  sources: FacturesSources,
  joursTolerance = JOURS_TOLERANCE_RAPPROCHEMENT,
): Piece[] {
  return piecesEnFace(ligne, piecesValidees, dejaRapprochees, sources, joursTolerance).filter((p) => sensCoherent(p, ligne))
}

// LES PIÈCES PAR MONTANT, POUR UN LOT QUI INTERROGE TOUT LE RELEVÉ (le banc de charge, 27/11/2026). Le lot du rapprochement
// automatique posait `candidatsPieces` à chaque mouvement libre, sur toutes les pièces : un produit mouvements × pièces, le
// plus lourd calcul de l'onglet Banque sur une année de 3 000 mouvements. L'index range chaque pièce sous son montant absolu
// au centime arrondi ; un mouvement ne regarde que les pièces de cinq centimes voisins, puis les juge par le MÊME prédicat
// (`piecesEnFace`, puis le sens), dans l'ordre de la liste d'origine. Rien ne se perd : `montantEgal` exige
// |(|a| − |b|)| ≤ 0,01, donc des montants en centimes à 1 près (plus l'erreur d'arrondi du produit par cent), dont les
// arrondis diffèrent de 2 au plus. chargeEmpreintes.test.ts garde le rendu du lot à l'octet sur l'année du banc.
interface PiecesParMontant {
  readonly pieces: readonly Piece[]
  readonly rangsParCentimes: ReadonlyMap<number, readonly number[]>
}

const ECART_DES_CENTIMES_VOISINS = 2

function piecesParMontant(pieces: readonly Piece[]): PiecesParMontant {
  const rangsParCentimes = new Map<number, number[]>()
  pieces.forEach((p, rang) => {
    if (p.montant_ttc == null) return
    const cle = Math.round(Math.abs(p.montant_ttc) * 100)
    const rangs = rangsParCentimes.get(cle)
    if (rangs) rangs.push(rang)
    else rangsParCentimes.set(cle, [rang])
  })
  return { pieces, rangsParCentimes }
}

/** `candidatsPieces`, sur l'index : le même rendu, dans le même ordre. */
function candidatsPiecesDeLIndex(
  ligne: LigneBancaire, index: PiecesParMontant, dejaRapprochees: ReadonlySet<string>, sources: FacturesSources, joursTolerance: number,
): Piece[] {
  const centre = Math.round(Math.abs(ligne.montant) * 100)
  const rangs: number[] = []
  for (let ecart = -ECART_DES_CENTIMES_VOISINS; ecart <= ECART_DES_CENTIMES_VOISINS; ecart++) {
    for (const rang of index.rangsParCentimes.get(centre + ecart) ?? []) rangs.push(rang)
  }
  if (rangs.length === 0) return []
  rangs.sort((x, y) => x - y)
  return candidatsPieces(ligne, rangs.map((r) => index.pieces[r]), dejaRapprochees, sources, joursTolerance)
}

/**
 * `candidatsPieces` pour chacun de ces mouvements, sur l'index par montant bâti UNE fois : mouvement → ses candidates, le
 * même rendu dans le même ordre (chargeEmpreintes.test.ts). La liste de l'onglet Banque en tire la pièce proposée de chaque
 * ligne, une fois par changement de ses données, jamais à chaque frappe dans la recherche (pages/dossier/BanqueTab.tsx).
 */
export function candidatsPiecesDesMouvements(
  lignes: readonly LigneBancaire[],
  piecesValidees: readonly Piece[],
  dejaRapprochees: ReadonlySet<string>,
  sources: FacturesSources,
  joursTolerance = JOURS_TOLERANCE_RAPPROCHEMENT,
): Map<string, Piece[]> {
  const index = piecesParMontant(piecesValidees)
  return new Map(lignes.map((l) => [l.id, candidatsPiecesDeLIndex(l, index, dejaRapprochees, sources, joursTolerance)]))
}

/**
 * LA QUESTION INVERSE : ce mouvement a-t-il PEUT-ÊTRE son justificatif au dossier ? Elle ne rapproche rien, elle retient un
 * lot (`justificatifPossible`, lib/reglesAffectation.ts) — elle se pose donc LARGE : dans la fenêtre de l'appariement
 * (`JOURS_TOLERANCE`, sept jours, celle qui a été mesurée pour la facture du 30 avril prélevée le 7 mai), jamais dans
 * la fenêtre plus étroite du rapprochement assisté, et dans les deux sens (un remboursement fait face à l'achat qu'il
 * annule). Une seule constante, celle de l'appariement : une pièce qu'un chemin du relevé peut apparier à ce mouvement
 * est un justificatif possible, et un lot qui l'affecterait la laisserait sans paiement, comptée à côté de lui.
 */
export function piecesDuMemeMontant(
  ligne: LigneBancaire,
  pieces: readonly Piece[],
  dejaRapprochees: ReadonlySet<string>,
  sources: FacturesSources,
): Piece[] {
  return piecesEnFace(ligne, pieces, dejaRapprochees, sources, JOURS_TOLERANCE)
}

/**
 * LA MÊME QUESTION POUR UNE PIÈCE EN DEVISE (RAPP2-Q3 (A), réponse du cabinet du 12/12/2026) : son montant en euros est une
 * conversion provisoire, jamais le montant que la banque débite — l'égalité au centime de `piecesDuMemeMontant` ne la voit
 * pas. Quand la lecture n'a pas trouvé son fournisseur dans le libellé, le débit en devise s'affectait en lot à côté d'elle.
 * La borne de vraisemblance du change (`montantPlausiblePourDevise`, `ECART_CHANGE_TOLERE`) remplace ici l'égalité, comme
 * dans l'appariement (`montantCompatible`) : dans la fenêtre de l'appariement, dans les deux sens, jamais une pièce déjà
 * payée ni l'exemplaire d'une source. Une devise ÉTRANGÈRE EXPLICITE seulement : une pièce sans devise reste à l'égalité.
 * Le montant comparé est sa conversion, sinon son montant d'origine au taux retenu (`montantConverti`).
 *
 * ET QUAND LE TAUX MANQUE (RAPP2-Q3 (A), 14/12/2026) : une pièce en devise que personne n'a encore convertie n'a pas de montant
 * en euros — la fourchette n'a rien à comparer, et le débit qui la règle s'affectait en lot à côté d'elle. Le signal tombe du
 * côté prudent : elle se range dans `sansTaux`, quel que soit son montant. Aucun taux n'est cherché ici : la conversion part
 * d'un clic, dans la fiche de la pièce (lib/tauxChange.ts).
 *
 * Un seul passage sur les pièces, les signaux bon marché d'abord (la devise, la date), pour les deux questions : le signal se
 * pose à chaque mouvement que le lot des règles prend (outils/charge/annee.mts le mesure sur 3 000 mouvements).
 */
export interface PiecesEnDeviseEnFace {
  auChangePres: Piece[]
  sansTaux: Piece[]
}

export function piecesEnDeviseEnFace(
  ligne: LigneBancaire,
  pieces: readonly Piece[],
  dejaRapprochees: ReadonlySet<string>,
  sources: FacturesSources,
): PiecesEnDeviseEnFace {
  const enFace: PiecesEnDeviseEnFace = { auChangePres: [], sansTaux: [] }
  const jour = jourDe(ligne.date)
  for (const p of pieces) {
    if (!enDeviseEtrangere(p) || p.date_piece == null || Math.abs(jourDe(p.date_piece) - jour) > JOURS_TOLERANCE) continue
    const converti = montantConverti(p)
    if (converti != null && !montantPlausiblePourDevise(converti, ligne.montant)) continue
    if (dejaRapprochees.has(p.id) || exemplaireDUneSource(p, sources)) continue
    if (converti == null) enFace.sansTaux.push(p)
    else enFace.auChangePres.push(p)
  }
  return enFace
}

/**
 * LES DEUX QUESTIONS DU SIGNAL, POUR TOUT UN RELEVÉ (le banc de charge du 24/12/2026). `piecesDuMemeMontant` et
 * `piecesEnDeviseEnFace` parcourent toutes les pièces pour chaque mouvement : posées aux 3 000 mouvements d'une année, un produit
 * mouvements × pièces, le premier coût du signal d'un justificatif possible. L'index écarte UNE fois les pièces déjà rapprochées
 * et les exemplaires des sources, range les autres sous leur montant absolu au centime arrondi (les cinq centimes voisins, comme
 * l'index du lot automatique, `ECART_DES_CENTIMES_VOISINS`) et garde à part celles en devise ; chaque mouvement est ensuite jugé
 * par les MÊMES prédicats, dans l'ordre de la liste d'origine : le même rendu que les deux fonctions (chargeEmpreintes.test.ts).
 * Les listes reçues ne doivent pas changer après l'appel.
 */
export interface PiecesEnFaceDuReleve {
  memeMontant: (ligne: LigneBancaire) => Piece[]
  enDevise: (ligne: LigneBancaire) => PiecesEnDeviseEnFace
  /**
   * Les pièces libres SANS DATE du même montant au centime, dans les deux sens, sans fenêtre de jours (regles-affectation#1,
   * relecture du 26/12/2026) : la fenêtre n'a rien à leur comparer, et `memeMontant` ne les voyait jamais. Jamais une pièce déjà
   * rapprochée ni l'exemplaire d'une source ; dans l'ordre de la liste d'origine.
   */
  sansDate: (ligne: LigneBancaire) => Piece[]
}

export function piecesEnFaceDuReleve(
  pieces: readonly Piece[],
  dejaRapprochees: ReadonlySet<string>,
  sources: FacturesSources,
): PiecesEnFaceDuReleve {
  const libres = pieces.filter((p) => p.date_piece != null && !dejaRapprochees.has(p.id) && !exemplaireDUneSource(p, sources))
  const index = piecesParMontant(libres)
  const enDeviseLibres = libres.filter(enDeviseEtrangere)
  const sansDateLibres = pieces.filter((p) => p.date_piece == null && !dejaRapprochees.has(p.id) && !exemplaireDUneSource(p, sources))
  return {
    memeMontant(ligne) {
      const centre = Math.round(Math.abs(ligne.montant) * 100)
      const rangs: number[] = []
      for (let ecart = -ECART_DES_CENTIMES_VOISINS; ecart <= ECART_DES_CENTIMES_VOISINS; ecart++) {
        for (const rang of index.rangsParCentimes.get(centre + ecart) ?? []) rangs.push(rang)
      }
      if (rangs.length === 0) return []
      rangs.sort((x, y) => x - y)
      return piecesEnFace(ligne, rangs.map((r) => libres[r]), dejaRapprochees, sources, JOURS_TOLERANCE)
    },
    enDevise: (ligne) => piecesEnDeviseEnFace(ligne, enDeviseLibres, dejaRapprochees, sources),
    sansDate: (ligne) => sansDateLibres.length === 0 ? [] : sansDateLibres.filter((p) => montantEgal(p.montant_ttc, ligne.montant)),
  }
}

// Une devise ÉTRANGÈRE EXPLICITE : une pièce sans devise, ou en euros, reste à l'égalité des montants.
function enDeviseEtrangere(p: Piece): boolean {
  return p.devise != null && p.devise !== '' && p.devise !== DEVISE_PIVOT
}

// Le montant en euros d'une pièce en devise : sa conversion (`montant_ttc`), sinon son montant d'origine au taux retenu
// (`enEuros`, la convention de la BCE), sinon rien — le taux manque.
function montantConverti(p: Piece): number | null {
  if (p.montant_ttc != null) return p.montant_ttc
  if (p.montant_devise != null && p.taux_change != null && p.taux_change > 0) return enEuros(p.montant_devise, p.taux_change)
  return null
}

/**
 * Le sens qu'une échéance de cotisation attend du mouvement qui la paie : un appel (montant positif) se
 * paie par un PRÉLÈVEMENT, un remboursement (une échéance négative) arrive par un ENCAISSEMENT, et une
 * échéance de zéro euro n'attend rien. Le montant comparé est celui de `candidatsCotisations` : le
 * versement saisi, sinon l'appel.
 *
 * La comparaison des montants se fait en valeur absolue (`montantEgal`) : sans ce contrôle, un
 * encaissement du montant d'un appel lui était proposé, et « Tout rapprocher » l'aurait rapproché sans
 * qu'on le voie — un remboursement compté comme une charge. Depuis que le rapprochement S'ÉCRIT
 * (lib/cotisationRapprochee.ts), la base le refuse ; ici, on ne le propose plus.
 */
export function sensCotisationCoherent(
  c: Pick<CotisationRapprochable, 'montant_appele' | 'montant_verse'>,
  ligne: Pick<LigneBancaire, 'montant'>,
): boolean {
  const montant = c.montant_verse ?? c.montant_appele
  return (montant > 0 && ligne.montant < 0) || (montant < 0 && ligne.montant > 0)
}

/**
 * Les échéances de cotisation qui conviennent à ce mouvement.
 *
 * Comparées au montant réellement VERSÉ quand il est connu — un appel n'est pas toujours prélevé
 * pour son montant appelé exact (régularisation, paiement partiel) — sinon au montant appelé, seul
 * chiffre disponible avant paiement. Dans le SENS que l'échéance attend (`sensCotisationCoherent`).
 *
 * Jamais une échéance PAYÉE DEPUIS LE COMPTE PERSONNEL (lib/cotisationPersonnelle.ts) : elle est payée, aucun
 * mouvement ne la paie aussi — la base le refuse —, et la proposer ferait aussi passer le mouvement pour justifié
 * aux yeux des règles d'affectation (`justificatifPossible`).
 */
export function candidatsCotisations<C extends CotisationRapprochable>(
  ligne: LigneBancaire,
  cotisations: readonly C[],
  dejaRapprochees: ReadonlySet<string>,
  joursTolerance = JOURS_TOLERANCE_RAPPROCHEMENT,
): C[] {
  return cotisations.filter((c) =>
    !dejaRapprochees.has(c.id)
    && !c.paiement_personnel_le
    && sensCotisationCoherent(c, ligne)
    && montantEgal(c.montant_verse ?? c.montant_appele, ligne.montant)
    && Math.abs(jourDe(c.echeance) - jourDe(ligne.date)) <= joursTolerance)
}

/**
 * LES ÉCHÉANCES QUI ATTENDENT AUSSI CE MOUVEMENT (RAPP-Q1, RAPP2-Q1 (A)) : celles que `candidatsCotisations` offrirait, dans
 * la fenêtre de l'appariement (`JOURS_TOLERANCE`). Le lot « Valider et rapprocher » (`sousLesEcheancesEnFace`), le signal d'un
 * justificatif possible (lib/reglesAffectation.ts) et la fiche d'un mouvement posent cette question par cette seule fonction :
 * la fiche montre une pièce et une échéance « aussi bien », sans geste principal, exactement quand ce lot ne tranche pas.
 * « Tout rapprocher » la pose dans la même fenêtre (RAPP3-Q1 (A), puis RAPP4-Q1 (A), où toute la paire se juge à
 * `JOURS_TOLERANCE`) : les trois chemins voient l'échéance concurrente dans la même fenêtre de sept jours.
 */
export function echeancesEnFace<C extends CotisationRapprochable>(
  ligne: LigneBancaire,
  cotisations: readonly C[],
  dejaRapprochees: ReadonlySet<string>,
): C[] {
  return candidatsCotisations(ligne, cotisations, dejaRapprochees, JOURS_TOLERANCE)
}

/**
 * Ce que « Tout rapprocher automatiquement » doit écrire, et ce qu'il doit laisser.
 *
 * UNICITÉ MUTUELLE, DANS LES DEUX SENS, comme `analyserAppariements` : une ligne que deux pièces se
 * disputent n'est pas rapprochable, et une pièce que deux lignes se disputent non plus. La version
 * précédente parcourait les lignes dans l'ordre en « consommant » les pièces au passage : le premier
 * mouvement rencontré emportait la pièce, ce qui n'est pas un choix mais un effet de l'ordre de tri.
 *
 * LE SENS EST EXIGÉ (`candidatsPieces`) : une pièce d'achat n'est jamais la candidate d'un crédit, ni une pièce de vente
 * celle d'un débit — ni retenue, ni concurrente dans l'unicité.
 *
 * UNE PIÈCE ET UNE ÉCHÉANCE NE SE DÉPARTAGENT PAS (RAPP-Q1 (A), 02/12/2026) : un mouvement qui a à la fois une pièce
 * candidate et une échéance de cotisation candidate reste hors du lot, compté parmi les ambigus (« ouvre la ligne pour
 * choisir »). La précédence pièce > cotisation d'hier rapprochait la pièce d'office — un prélèvement de l'Urssaf du même
 * montant qu'une facture partait sur la facture, et l'échéance restait sans paiement.
 *
 * UN MOUVEMENT DES VENTES FACTURÉES N'EST JAMAIS RETENU (étape VF5a2, lib/mouvementsDesVentes.ts) : réservé à des
 * encaissements de factures, la garde G2 refuserait son rapprochement. Il reste pourtant dans le calcul de l'unicité, comme
 * concurrent : un mouvement du relevé du même montant reste un paiement possible de la pièce — que l'encaissement qui le
 * réserve soit le bon ou non, c'est au cabinet de le dire, pas au lot de le déduire de son absence. `horsDesLots` n'a pas
 * de valeur par défaut : un appelant qui l'oublierait ne compile pas.
 *
 * L'EXEMPLAIRE D'UNE FACTURE SOURCE N'EST JAMAIS RETENU (étape VF6d) : la base refuse son rapprochement (G4). Il n'est pas
 * non plus un concurrent dans l'unicité — il ne paie aucun mouvement —, comme une pièce déjà payée. `sources` n'a pas de
 * valeur par défaut.
 *
 * LES CONCURRENTES QUI NE SONT JAMAIS RETENUES (RAPP2-Q2 (A), réponse du cabinet du 12/12/2026) : un second dépôt du même
 * document resté « à valider », ou une pièce dont le paiement a été rejeté et pas encore repris, du même montant que le
 * mouvement. Hier, seules les pièces validées et libres comptaient : le mouvement passait pour certain et partait seul sur
 * l'autre pièce, alors qu'un doute existe. `concurrentes` les porte : une ligne qui en a une parmi ses candidates — par le
 * MÊME prédicat (`candidatsPieces` : montant, fenêtre, sens, jamais l'exemplaire d'une source), sans regarder si elle est
 * déjà payée — sort du lot et se compte parmi les ambigus. Aucune n'est jamais retenue. Une ligne qui n'a qu'elles pour
 * candidates n'avait rien à écrire : elle ne se compte pas. Sans valeur par défaut : un appelant qui l'oublierait ne compile
 * pas ; `[]` dit qu'il n'y en a aucune.
 *
 * L'ÉCHÉANCE QUI ATTEND AUSSI CE MOUVEMENT SE VOIT À SEPT JOURS (RAPP3-Q1 (A), réponse du cabinet du 14/12/2026) : une pièce
 * n'est retenue que si aucune échéance ne lui fait face dans la fenêtre de l'appariement (`echeancesEnFace`, `JOURS_TOLERANCE`),
 * la même que « Valider et rapprocher » (`sousLesEcheancesEnFace`) et la fiche d'un mouvement. Hier, à cinq jours, une pièce à
 * deux jours et une échéance à six partaient sur la pièce, et l'échéance restait sans paiement. Seule la question « une échéance
 * l'attend-elle aussi ? » s'élargit : une échéance ne se RETIENT qu'à `joursTolerance`, comme une pièce.
 *
 * LES CONCURRENTS SE CHERCHENT À SEPT JOURS, PARTOUT (RAPP4-Q1 (A), réponse du cabinet du 27/12/2026) : la règle de RAPP3-Q1
 * étendue à toute la paire. Un abonnement de 129,00 € facturé le 01/03 et prélevé le 07/03, et le 03/03 un autre débit de
 * 129,00 € dont la pièce n'est pas encore déposée : à cinq jours, la facture n'avait qu'un candidat, le débit du 03/03, et
 * partait dessus. Désormais, la ligne n'est retenue que si elle n'a, dans la fenêtre de l'appariement (`JOURS_TOLERANCE`),
 * qu'un candidat — pièce ou échéance —, que ce candidat n'est candidat d'aucun autre mouvement dans cette même fenêtre, et que
 * les concurrentes de RAPP2-Q2 n'y paraissent pas. L'association elle-même reste à `joursTolerance` : le lot associe moins,
 * jamais plus. Une ligne qui n'a rien à cinq jours ne se compte pas, comme hier.
 */
export function planRapprochementAutomatique(
  lignesNonRapprochees: LigneBancaire[],
  piecesValidees: Piece[],
  cotisations: CotisationRapprochable[],
  dejaRapprochees: { pieces: ReadonlySet<string>; cotisations: ReadonlySet<string> },
  horsDesLots: MouvementsHorsDesLots,
  sources: FacturesSources,
  concurrentes: readonly Piece[],
  joursTolerance = JOURS_TOLERANCE_RAPPROCHEMENT,
): PlanRapprochement {
  const parLignePieces = new Map<string, Piece[]>()
  const parLigneCotisations = new Map<string, CotisationRapprochable[]>()
  const lignesParPiece = new Map<string, number>()
  const lignesParCotisation = new Map<string, number>()

  const index = piecesParMontant(piecesValidees)
  const indexDesConcurrentes = piecesParMontant(concurrentes)
  const aucuneExclue: ReadonlySet<string> = new Set()
  const disputees = new Set<string>()
  // La fenêtre des concurrents (RAPP4-Q1 (A)) : jamais plus étroite que celle de l'association.
  const fenetreDesConcurrents = Math.max(joursTolerance, JOURS_TOLERANCE)
  // Les lignes qui ont un autre candidat dans la fenêtre des concurrents que la seule paire retenable : une pièce ET une
  // échéance, ou plus d'une de l'une ou de l'autre.
  const nonSeules = new Set<string>()
  for (const ligne of lignesNonRapprochees) {
    const largesPieces = candidatsPiecesDeLIndex(ligne, index, dejaRapprochees.pieces, sources, fenetreDesConcurrents)
    const jour = jourDe(ligne.date)
    // Le même prédicat, la fenêtre de l'association : une sous-liste des larges, dans le même ordre.
    const pieces = largesPieces.filter((p) => p.date_piece != null && Math.abs(jourDe(p.date_piece) - jour) <= joursTolerance)
    if (concurrentes.length > 0 && candidatsPiecesDeLIndex(ligne, indexDesConcurrentes, aucuneExclue, sources, fenetreDesConcurrents).length > 0) {
      disputees.add(ligne.id)
    }
    const largesCotis = candidatsCotisations(ligne, cotisations, dejaRapprochees.cotisations, fenetreDesConcurrents)
    const cotis = candidatsCotisations(ligne, cotisations, dejaRapprochees.cotisations, joursTolerance)
    if (largesPieces.length + largesCotis.length > 1) nonSeules.add(ligne.id)
    parLignePieces.set(ligne.id, pieces)
    parLigneCotisations.set(ligne.id, cotis)
    // L'unicité dans l'autre sens se juge aussi dans la fenêtre des concurrents : une pièce qu'un second mouvement du même
    // montant attend peut-être, à six ou sept jours, n'est pas certaine.
    for (const p of largesPieces) lignesParPiece.set(p.id, (lignesParPiece.get(p.id) ?? 0) + 1)
    for (const c of largesCotis) lignesParCotisation.set(c.id, (lignesParCotisation.get(c.id) ?? 0) + 1)
  }

  const retenus: RapprochementPropose[] = []
  let ecartesPourAmbiguite = 0
  const ecartesParLesVentes: LigneBancaire[] = []

  for (const ligne of lignesNonRapprochees) {
    const pieces = parLignePieces.get(ligne.id) ?? []
    const cotis = parLigneCotisations.get(ligne.id) ?? []
    if (pieces.length === 0 && cotis.length === 0) continue
    if (horsDesLots.has(ligne.id)) {
      ecartesParLesVentes.push(ligne)
      continue
    }
    if (disputees.has(ligne.id)) {
      ecartesPourAmbiguite++
      continue
    }

    if (pieces.length === 1 && !nonSeules.has(ligne.id) && (lignesParPiece.get(pieces[0].id) ?? 0) === 1) {
      retenus.push({ ligneId: ligne.id, pieceId: pieces[0].id })
      continue
    }
    if (pieces.length === 0 && cotis.length === 1 && !nonSeules.has(ligne.id) && (lignesParCotisation.get(cotis[0].id) ?? 0) === 1) {
      retenus.push({ ligneId: ligne.id, cotisationId: cotis[0].id })
      continue
    }
    ecartesPourAmbiguite++
  }

  return { retenus, ecartesPourAmbiguite, ecartesParLesVentes }
}

export interface LotDesCertains {
  // Ce que « Valider et rapprocher » écrit.
  aEcrire: Appariement[]
  // Les paires dont le mouvement porte des encaissements de factures (étape VF5a2) : ni la pièce n'est validée, ni le
  // mouvement rapproché — la garde G2 refuserait le rapprochement. La carte dit combien, et pourquoi.
  ecartesParLesVentes: Appariement[]
  // Les paires dont la pièce ne se validerait pas (étape VF6d) : une pièce de vente d'un dossier basculé que G3 refuserait,
  // chacune sous les mots de la base. Ni validée, ni rapprochée ; la carte dit combien, et pourquoi.
  ecartesParLaValidation: (Appariement & { raison: string })[]
}

/**
 * Le lot « Valider et rapprocher » : les paires certaines (`analyserAppariements`), moins celles dont le mouvement est un
 * mouvement des ventes facturées (lib/mouvementsDesVentes.ts), puis celles dont la pièce ne se validerait pas
 * (`refusDeValidation` : pièce → raison, lib/lotsDeLaJumelleInversee.ts). L'unicité, elle, s'est jugée sur TOUT le relevé, ces
 * mouvements et ces pièces compris : une pièce qu'un mouvement réservé pourrait aussi payer n'est pas certaine, et un
 * mouvement qu'une pièce écartée pourrait justifier non plus. Ni `horsDesLots` ni `refusDeValidation` n'ont de valeur par
 * défaut.
 */
export function lotDesCertains(
  certains: readonly Appariement[], horsDesLots: MouvementsHorsDesLots, refusDeValidation: ReadonlyMap<string, string>,
): LotDesCertains {
  const lot: LotDesCertains = { aEcrire: [], ecartesParLesVentes: [], ecartesParLaValidation: [] }
  for (const a of certains) {
    const raison = refusDeValidation.get(a.piece.id)
    if (horsDesLots.has(a.ligne.id)) lot.ecartesParLesVentes.push(a)
    else if (raison !== undefined) lot.ecartesParLaValidation.push({ ...a, raison })
    else lot.aEcrire.push(a)
  }
  return lot
}
