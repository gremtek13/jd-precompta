import { relireLesControles, type ConventionDuSolde } from './couvertureRelue'
import { formatDate, formatMoney } from './format'
import { apparierLesPlusProches } from './libellesDesJumeaux'
import { accorderLeGroupe, formeDuGroupe } from './pluriel'
import type { ReleveQuiNeTientPlus } from './relevesQuiNeTiennentPlus'
import type { ControleReleveBancaire, LigneBancaire } from './types'

// RÉPARER UN RELEVÉ QUI NE TIENT PLUS (REL-BQ1-Q10 (A), tranchée par le cabinet le 20/12/2026, avec REMEDE-Q2 (A) ;
// `REMEDE_DU_RELEVE_PREVU` LEVÉ le 20/12/2026 — baissé, la carte « Un relevé ne tient plus depuis son import » est celle d'hier,
// sans aucun geste : l'état que les tests gardent par un accesseur tant que son code existe).
//
// LE DÉFAUT. Un relevé contrôlé « ne tient plus » quand la somme des mouvements de sa période n'est plus celle de son fichier
// (lib/couvertureRelue.ts, `relireLesControles`) — le plus souvent un mouvement entré DEUX FOIS sous deux libellés par deux
// fichiers (le dédoublonnage compare la date, le libellé et le montant, `partagerParMultiplicite`). Aucun écran ne retirait un
// mouvement importé : la carte le disait, et rien ne le réparait.
//
// CE QUE L'ON SAIT DE L'ORIGINE D'UN MOUVEMENT. `lignes_bancaires.source_fichier` garde le nom du fichier qui l'a importé, et
// `created_at` l'instant de son import ; le contrôle garde le nom de son fichier et l'instant de son PREMIER import (l'écriture
// du contrôle ne remplace pas `created_at`, lib/controlesReleves.ts). CE QUI MANQUE : rien ne garde quelles opérations d'un fichier
// le dédoublonnage a reconnues comme déjà présentes, ni quel IMPORT a écrit un mouvement : un fichier réimporté sous le MÊME nom
// (une banque qui nomme tous ses exports pareil) mêle ses mouvements à ceux du relevé, que rien ne distingue — ceux-là ne sont
// jamais montrés ni retirés, et la carte le dit (`phraseSansMouvementEnTrop`). Un mouvement d'un autre fichier, importé AVANT le
// relevé, peut donc être une
// opération du relevé lui-même, que son import a reconnue et n'a pas écrite une seconde fois : le retirer ferait perdre un
// mouvement réel. Ce module n'offre donc le retrait que d'un mouvement d'un autre fichier qu'une PREUVE désigne :
//   - un JUMEAU importé par le relevé, au même jour et au même montant (la même opération, entrée deux fois) ;
//   - ou un import APRÈS celui du relevé (le relevé boucle à son import : tout mouvement arrivé ensuite dans sa période est en trop
//     par rapport à son fichier).
// Sans preuve, le mouvement se montre, sa raison dite, sans geste.
//
// LA RELECTURE ADVERSE DU 19/12/2026 (répétition en base : un mois importé en CSV puis réimporté en OFX, contrôlé par
// l'enchaînement — deux relevés contrôlés qui ne tiennent plus, chacun montrant les mouvements de l'autre) a resserré les deux
// preuves :
//   - le jumeau se prend UN pour UN (deux mouvements en trop ne désignent pas le même jumeau), et jamais sous la même signature
//     que le dédoublonnage (date, libellé, montant, `signatureMouvement` de lib/importReleve.ts) : deux mouvements de même
//     signature, l'un du relevé, l'autre d'un autre fichier, sont deux opérations que le relevé porte (son import a écrit l'une
//     et reconnu l'autre), jamais un doublon ;
//   - deux relevés contrôlés qui se recouvrent montraient chacun les mouvements de l'autre, et la carte de chacun s'offrait :
//     un exemplaire retiré par la carte du second, son jumeau, « importé après » le premier, restait offert par la carte du
//     premier — les DEUX exemplaires de l'opération s'effaçaient (prouvé par `remedeDuReleve.repetition.test.ts`). Un mouvement
//     qui fait partie d'un AUTRE relevé contrôlé importé AVANT celui-ci (même compte, même fichier, dans sa période) ne se retire
//     donc jamais d'ici : c'est l'exemplaire du relevé importé le plus tard qui se retire, depuis la carte du premier. Les
//     mouvements du premier relevé importé ne se retirent ainsi jamais, et « importé après » reste une preuve sur sa carte.
//
// LA RELECTURE ADVERSE DU 19/12/2026, À LA LUMIÈRE DES JUMEAUX À L'IMPORT (lib/jumeauxALImport.ts, même cœur : même jour, même
// montant au centime, jamais la même signature) : « un mouvement du relevé au même jour et au même montant » ne prouvait pas, seul,
// qu'un mouvement importé AVANT le relevé soit en trop. Deux défauts établis (`remedeDuReleve.test.ts`, (a) et (b)) :
//   - deux virements de l'assurance maladie du même jour et du même montant, l'un reconnu par l'import du relevé (le seul exemplaire
//     en base de cette opération réelle), l'autre entré deux fois sous un libellé coupé : pris dans l'ordre d'import, le reconnu
//     recevait le jumeau de l'autre, et son retrait s'offrait ;
//   - un autre format qui date les achats par carte au jour de l'achat, le relevé au jour où la banque les passe : le paiement
//     quotidien du même montant (un parking) trouve au même jour un AUTRE passage, et celui du dernier jour du mois, que la banque
//     passe le mois suivant, s'offrait.
// Le jumeau d'un mouvement importé avant ne prouve donc plus qu'avec les deux conditions des jumeaux probables de l'import :
//   - des libellés COMPATIBLES (`compatibilite`, lib/libellesDesJumeaux.ts), appariés le plus proche d'abord dans tout le groupe
//     (`apparierLesPlusProches`), jamais dans l'ordre d'import ; un mouvement du même jour et du même montant sous un tout autre
//     libellé se nomme encore (`libelleCompatible` faux), sans rien prouver ;
//   - un fichier qui date ses opérations COMME le relevé (`dateCommeLeReleve`) : sur les jours que le relevé et ce fichier couvrent
//     tous deux, aucune opération qu'ils portent chacun une seule fois (un montant unique) n'y est datée autrement à quelques jours
//     près — un autre achat par carte, passé au compte le lendemain, le trahit.
// « Importé après » reste une preuve sans condition : le relevé bouclait à son import.
//
// LE RETRAIT RAPPROCHE L'ÉCART DE ZÉRO (REMEDE-Q2 (A), tranchée le 20/12/2026). Deux opérations réelles du même jour et du même
// montant (deux stationnements) peuvent passer pour un doublon : en retirer une perdrait un mouvement réel. Une preuve ne suffit
// donc pas : le retrait ne s'offre que si l'écart du relevé, sans ce mouvement, est plus près de zéro qu'avec lui (|écart − montant|
// < |écart|, en centimes) — un mouvement du mauvais sens, ou plus grand que deux fois l'écart, ne se retire pas d'ici, et la raison
// se dit (`rapprocheLEcart`). Le relevé relu après chaque retrait, l'écart se rejuge sur ce qui reste.
//
// LA GARDE DE LA BASE (la n° 62, `mouvement_lie_ne_se_supprime_pas`, MOUV-SUPPR-Q1, en production depuis le 20/12/2026, 332)
// refuse la suppression d'un mouvement « lié » : rapproché, personnel, écrit au brouillon, cité par un encaissement, une
// ventilation, un règlement groupé ou une association à l'assurance maladie. L'écran est au moins aussi strict : la ligne (`estRapprocheOuClasse`, et les filtres du retrait)
// et les sept tables qui citent un mouvement, lues en entier (`CitationsDesMouvements`, les ventilations et les règlements groupés
// compris le 20/12/2026 : jusque-là, leur drapeau sur la ligne seul les disait).
//
// LES REFUS, DITS AVANT LE CLIC (vérifiés sur une réplique le 18/12/2026, la n° 55 appliquée) : la base refuse elle-même la
// suppression d'un mouvement d'un exercice validé (`garder_mouvement_valide`, 23514), d'un mouvement qu'un encaissement de
// facture cite (clé étrangère sans action) et toute suppression par un accès client (la RLS n'ouvre au client « Banque » que la
// lecture : zéro ligne, sans erreur). Le reste dépend de la n° 62 (`mouvement_lie_ne_se_supprime_pas`, MOUV-SUPPR-Q1,
// en production depuis le 20/12/2026, 332) :
//   - sans elle, la base ACCEPTE de supprimer un mouvement rapproché ou classé (ses écritures du brouillon perdraient leur lien,
//     `ON DELETE SET NULL` ; ses parts de ventilation et de règlement groupé et son association à un paiement de l'assurance
//     maladie partiraient en cascade) ;
//   - avec elle, la base refuse (23514) la suppression d'un mouvement que quelque chose écrit ou classe (le statut « rapprochee »,
//     un virement personnel, une ligne du brouillon, une ventilation, un règlement groupé, une association à un paiement de
//     l'assurance maladie), sauf avec son dossier.
// Dans les deux états, elle emporte en cascade le fil des précisions et la pièce que le client a proposée, qui ne classent rien :
// l'écran refuse tout cela avant la base, et ne dépend donc pas de la 62. Un mouvement de la connexion bancaire (`id_externe`)
// reviendrait à la prochaine récupération : refusé aussi.

/** REL-BQ1-Q10 (A), tranchée le 20/12/2026 : levé. Baissé, aucun geste dans la carte. */
export const REMEDE_DU_RELEVE_PREVU = true

/**
 * REMEDE-PROP-Q1 (A), tranchée par le cabinet le 27/12/2026 : LEVÉ. LE DÉFAUT D'HIER : une pièce que le client a
 * proposée sur un mouvement retient son retrait (« écartez d'abord la proposition »), même ÉCARTÉE — `retirer_proposition` ne fait
 * que la dater (`retire_le`), la ligne reste, et le refus revient pour toujours. La base ne juge pas la proposition (la garde de la
 * 62 ne lit pas `justificatifs_proposes`, qui part en cascade avec son mouvement) ; la préparée 128 du retrait d'un import ne
 * retient que celle qui ATTEND (`retire_le` nul), comme `lireLesPropositions` (lib/retraitDUnImportLecture.ts).
 * Levé : la lecture (`lireLesCitations`) ne compte en `justificatifs` que les propositions qui attendent, et compte à part les
 * écartées (`justificatifsEcartes`), que la confirmation du retrait dit partir avec le mouvement (leur nombre, jamais un nom).
 * Baissé : la carte d'hier, à l'octet (`remedeDuReleveSansLesEcartees.test.ts` garde les deux états).
 */
export const REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU: boolean = true

/** Les colonnes d'un mouvement que le remède lit. */
export type MouvementDuRemede = Pick<LigneBancaire,
  'id' | 'compte_bancaire_id' | 'date' | 'libelle' | 'montant' | 'statut' | 'source_fichier' | 'created_at' | 'id_externe'
  | 'piece_id' | 'cotisation_id' | 'categorie_id' | 'emprunt_id' | 'compte_bilan' | 'declaration_tva_id' | 'ventilee'
  | 'reglement_groupe' | 'encaissements_de_factures' | 'prelevement_personnel'>

/** Ce qui cite un mouvement ailleurs que sur sa ligne : les identifiants des mouvements cités, table par table, lus EN ENTIER. */
export interface CitationsDesMouvements {
  encaissements: ReadonlySet<string>
  ecritures: ReadonlySet<string>
  precisions: ReadonlySet<string>
  justificatifs: ReadonlySet<string>
  assuranceMaladie: ReadonlySet<string>
  /** Les parts d'une ventilation et d'un règlement groupé : la garde de la préparée 62 les juge par leur table, l'écran aussi. */
  ventilations: ReadonlySet<string>
  reglementsGroupes: ReadonlySet<string>
  /** Sous `REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU` levé seul : le nombre de pièces proposées puis ÉCARTÉES par mouvement (elles
   *  ne retiennent rien et partent avec lui) ; `justificatifs` ne porte alors que les propositions qui attendent. Absent baissé. */
  justificatifsEcartes?: ReadonlyMap<string, number>
}

/** Le refus d'un retrait dont les propositions écartées ont changé depuis sa confirmation (REMEDE-PROP-Q1) : elles partiraient sans
 *  avoir été dites. */
export const REFUS_DES_ECARTEES_CHANGEES = 'Les pièces proposées par le client pour ce mouvement ont changé depuis la confirmation : '
  + 'relisez la ligne avant de le retirer.'

/** Le nombre de propositions écartées qui partiraient avec le mouvement `id` (zéro sans citations ou sans le décompte). */
export function propositionsEcarteesDuMouvement(id: string, citations: CitationsDesMouvements | null | undefined): number {
  return citations?.justificatifsEcartes?.get(id) ?? 0
}

export type ControleDuRemede = Pick<ControleReleveBancaire, 'id' | 'compte_bancaire_id' | 'source_fichier' | 'periode_debut' | 'periode_fin' | 'created_at'>

/** Un relevé contrôlé du dossier, lu en entier avec les autres : ce qui dit qu'un mouvement d'un autre fichier fait partie d'un
 *  autre relevé contrôlé. */
export type AutreReleveDuRemede = Pick<ControleReleveBancaire,
  'id' | 'compte_bancaire_id' | 'source_fichier' | 'periode_debut' | 'periode_fin' | 'coherent' | 'created_at' | 'convention_du_solde'>
  // Ses deux soldes et la somme de son fichier, pour juger s'il tient encore (remede-releve#1) ; absents, il ne se relit pas.
  // Nuls ou absents comme dans `ControleARelire` (lib/couvertureRelue.ts), qui les relit.
  & { solde_initial?: number | null; solde_final?: number | null; somme_mouvements?: number | null }

/** Un mouvement de la période du relevé que son import n'a pas écrit, ce qui le désigne, et ce qui en retient le retrait. */
export interface MouvementEnTrop<M extends MouvementDuRemede = MouvementDuRemede> {
  ligne: M
  /** Le mouvement du relevé, au même jour et au même montant, s'il y en a un : un pour un, d'abord au libellé le plus proche. */
  jumeau: M | null
  /** Le libellé du jumeau est compatible avec le sien (faux sans jumeau) : sinon le jumeau ne prouve rien. */
  libelleCompatible: boolean
  /** Son fichier date ses opérations comme le relevé, sur les jours qu'ils couvrent tous deux (`dateCommeLeReleve`). */
  fichierConcorde: boolean
  /** Importé après le premier import du relevé ; nul quand un des deux instants ne se lit pas. */
  importeApres: boolean | null
  /** Le retirer seul fait tenir le relevé : son montant est l'écart. */
  feraitTenir: boolean
  /** Le retirer rapproche l'écart du relevé de zéro (REMEDE-Q2 (A)), seul ou avec les autres désignés : sinon il ne se retire pas d'ici. */
  rapprocheLEcart: boolean
  /** Seul, son retrait éloigne l'écart de zéro ; avec tous les autres mouvements désignés, il le ramène exactement à zéro. */
  avecLesAutresDesignes: boolean
  /** Ce qui retient le retrait, dit avant le clic ; nul : le retrait s'offre. */
  refus: string | null
}

export interface RemedeDUnReleve<M extends MouvementDuRemede = MouvementDuRemede, C extends ControleDuRemede = ControleDuRemede> {
  releve: ReleveQuiNeTientPlus<C>
  mouvements: MouvementEnTrop<M>[]
}

const centimes = (montant: number) => Math.round(montant * 100)
const cleDuJour = (l: Pick<MouvementDuRemede, 'date' | 'montant'>) => `${l.date}|${centimes(l.montant)}`

/** La signature du dédoublonnage (`signatureMouvement`, lib/importReleve.ts, confrontée par le test) : recopiée ici, l'import
 *  lisant le drapeau de ce module. */
export const signatureDuDedoublonnage = (l: Pick<MouvementDuRemede, 'date' | 'libelle' | 'montant'>) =>
  `${l.date}|${l.libelle}|${l.montant.toFixed(2)}`

function lendemainDe(jour: string): string {
  const [a, m, j] = jour.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1, j + 1))
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

/** Les jours que le relevé couvre sous sa convention : du matin du premier, ou du lendemain (le solde d'ouverture du soir). */
function periodeCouverte(controle: ControleDuRemede, convention: ConventionDuSolde): { debut: string; fin: string } | null {
  if (controle.periode_debut === null || controle.periode_fin === null) return null
  return { debut: convention === 'matin' ? controle.periode_debut : lendemainDe(controle.periode_debut), fin: controle.periode_fin }
}

function instant(valeur: string | null | undefined): number | null {
  if (!valeur) return null
  const t = Date.parse(valeur)
  return Number.isNaN(t) ? null : t
}

const estRapprocheOuClasse = (l: MouvementDuRemede) => l.statut === 'rapprochee' || l.prelevement_personnel || l.piece_id !== null
  || l.cotisation_id !== null || l.categorie_id !== null || l.emprunt_id !== null || l.compte_bilan !== null
  || l.declaration_tva_id !== null || l.ventilee || l.reglement_groupe || l.encaissements_de_factures

/** L'année d'une date civile, pour le refus d'un exercice validé. */
const anneeDe = (jour: string) => jour.slice(0, 4)

const parOrdreDImport = (a: MouvementDuRemede, b: MouvementDuRemede) =>
  a.date.localeCompare(b.date) || (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.id.localeCompare(b.id)

/** L'autre relevé contrôlé dont un mouvement fait partie : même compte, même fichier, daté dans sa période sous la convention
 *  gardée (sans convention gardée, bornes comprises : un jour de trop ne fait que retenir un retrait de plus). */
function autreReleveDe(ligne: MouvementDuRemede, controle: ControleDuRemede, controles: readonly AutreReleveDuRemede[]): AutreReleveDuRemede | null {
  if (ligne.source_fichier === null) return null
  return controles.find((k) => {
    if (k.id === controle.id || !k.coherent || k.compte_bancaire_id !== ligne.compte_bancaire_id || k.source_fichier !== ligne.source_fichier) return false
    const p = periodeCouverte(k, k.convention_du_solde === 'veille_au_soir' ? 'veille_au_soir' : 'matin')
    return p !== null && ligne.date >= p.debut && ligne.date <= p.fin
  }) ?? null
}

/**
 * Ce que le retrait d'un mouvement ferait à l'AUTRE relevé contrôlé dont il fait partie, importé après celui-ci (relecture adverse
 * du 26/12/2026, remede-releve#1) : `casse` quand cet autre relevé TIENT sur les mouvements de son compte (lib/couvertureRelue.ts,
 * sous sa convention ; inconnue, sous l'une ou l'autre) et que le mouvement est dans les jours qu'il couvre — deux relevés qui se
 * recouvrent datent autrement une même opération, présente une seule fois en base, et le retrait l'aurait effacée ; `illisible`
 * quand ses soldes ou sa somme n'ont pas été lus ; `libre` quand il ne tient déjà plus (l'opération est entrée deux fois, son
 * retrait peut le faire tenir) ou ne la couvre pas.
 */
function effetSurLAutreReleve(
  ligne: MouvementDuRemede, autre: AutreReleveDuRemede, controles: readonly AutreReleveDuRemede[], lignes: readonly MouvementDuRemede[],
): 'casse' | 'illisible' | 'libre' {
  const duCompte = controles.filter((k) => k.compte_bancaire_id === autre.compte_bancaire_id)
  const mouvements = lignes.filter((l) => l.compte_bancaire_id === autre.compte_bancaire_id)
  const relu = relireLesControles(duCompte, mouvements).find((r) => r.controle === autre)
  if (relu === undefined || (!relu.tient && relu.raison === 'lecture_incomplete')) return 'illisible'
  const couvre = (r: ReturnType<typeof relireLesControles>[number]) =>
    r.tient && r.couvre !== null && ligne.date >= r.couvre.debut && ligne.date <= r.couvre.fin && centimes(ligne.montant) !== 0
  if (relu.tient || relu.raison !== 'convention_inconnue') return couvre(relu) ? 'casse' : 'libre'
  const essais = (['matin', 'veille_au_soir'] as const)
    .map((convention) => relireLesControles([{ ...autre, convention_du_solde: convention }], mouvements)[0])
  return essais.some(couvre) ? 'casse' : 'libre'
}

/** L'autre relevé a été importé avant celui-ci (un instant illisible : on le suppose, du côté qui retient). */
function importeAvant(autre: AutreReleveDuRemede, controle: ControleDuRemede): boolean {
  const a = instant(autre.created_at)
  const c = instant(controle.created_at)
  return a === null || c === null || a < c
}

/** Deux exemplaires d'une même opération datés autrement par deux formats : le jour de l'achat et le jour où la banque le passe,
 *  un week-end ou un jour férié entre les deux. Au-delà, deux opérations du même montant ne disent rien de la date. */
export const ECART_DE_DATE_ENTRE_DEUX_FORMATS = 7

const joursEntre = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000

/**
 * Le fichier d'un mouvement date ses opérations comme le relevé. Sur les jours que la période du relevé et ce fichier (du premier
 * au dernier jour de ses mouvements du compte) couvrent tous deux, aucun montant que ce fichier et le relevé portent chacun UNE SEULE
 * FOIS n'y est daté autrement, à moins de `ECART_DE_DATE_ENTRE_DEUX_FORMATS` jours : un achat par carte daté du jour de l'achat par
 * l'un, du jour où la banque le passe par l'autre, et le paiement quotidien du même montant se retrouvait « au même jour » qu'un
 * AUTRE de ses passages.
 *
 * POURQUOI PAS LE MULTIENSEMBLE DE L'IMPORT (`concorde`, lib/jumeauxALImport.ts). À l'import, le fichier entier se compare au relevé
 * en base, une fois. Ici, le relevé n'a écrit que ce que la base n'avait pas sous la même signature, ce fichier porte aussi ce que
 * le relevé a reconnu, et chaque retrait d'un exemplaire en trop retire un mouvement de ce fichier : exiger que chaque mouvement
 * écrit par le relevé retrouve un mouvement de ce fichier au même jour et au même montant rompait la concordance au premier retrait,
 * et le second exemplaire d'une même opération ne s'offrait plus (mesuré par la répétition inversée). Un montant qu'un seul des deux
 * porte ne se juge donc pas ; un montant qu'ils portent chacun une fois, à deux dates proches, est la même opération datée autrement.
 * Ce que la règle ne voit pas : un fichier dont SEULES des opérations de montants répétés changent de jour (le paiement quotidien
 * sans autre achat par carte dans la période) — `remedeDuReleve.test.ts` le garde écrit. Un mouvement sans nom de fichier ne concorde
 * avec rien (rien ne dit d'où il vient).
 */
function dateCommeLeReleve(fichier: string | null, compte: string | null, lignes: readonly MouvementDuRemede[],
  duReleve: readonly MouvementDuRemede[], periode: { debut: string; fin: string }): boolean {
  if (fichier === null) return false
  const duFichier = lignes.filter((l) => l.compte_bancaire_id === compte && l.source_fichier === fichier)
  if (duFichier.length === 0) return false
  let debut = periode.debut
  let fin = periode.fin
  let premier = duFichier[0].date
  let dernier = premier
  for (const l of duFichier) {
    if (l.date < premier) premier = l.date
    if (l.date > dernier) dernier = l.date
  }
  if (premier > debut) debut = premier
  if (dernier < fin) fin = dernier
  if (debut > fin) return false
  const parMontant = (liste: readonly MouvementDuRemede[]) => {
    const m = new Map<number, string[]>()
    for (const l of liste) {
      if (l.date < debut || l.date > fin) continue
      const dates = m.get(centimes(l.montant))
      if (dates) dates.push(l.date)
      else m.set(centimes(l.montant), [l.date])
    }
    return m
  }
  const duReleveParMontant = parMontant(duReleve)
  for (const [montant, dates] of parMontant(duFichier)) {
    const auReleve = duReleveParMontant.get(montant)
    if (dates.length !== 1 || auReleve?.length !== 1) continue
    if (dates[0] !== auReleve[0] && joursEntre(dates[0], auReleve[0]) <= ECART_DE_DATE_ENTRE_DEUX_FORMATS) return false
  }
  return true
}

/**
 * Les mouvements en trop d'un relevé qui ne tient plus : ceux de son compte et de sa période (sous sa convention) que son import
 * n'a pas écrits, chacun avec ce qui le désigne et ce qui en retient le retrait. `lignes` : le relevé du dossier, LU EN ENTIER ;
 * `citations` : nulles tant qu'elles ne sont pas lues en entier — chaque retrait est alors retenu ; `frontiere` : le dernier
 * jour du dernier exercice validé, ou nul ; `controles` : les relevés contrôlés du dossier, lus en entier (un mouvement qui fait
 * partie de l'un d'eux, importé avant celui-ci, ne se retire pas d'ici).
 */
export function mouvementsEnTrop<M extends MouvementDuRemede, C extends ControleDuRemede>(
  releve: ReleveQuiNeTientPlus<C>, lignes: readonly M[], citations: CitationsDesMouvements | null, frontiere: string | null,
  controles: readonly AutreReleveDuRemede[],
): RemedeDUnReleve<M, C> {
  const { controle, convention } = releve
  const periode = periodeCouverte(controle, convention)
  if (periode === null) return { releve, mouvements: [] }
  const duCompte = lignes.filter((l) => l.compte_bancaire_id === controle.compte_bancaire_id && l.date >= periode.debut && l.date <= periode.fin)
  const duReleve = duCompte.filter((l) => controle.source_fichier !== null && l.source_fichier === controle.source_fichier).sort(parOrdreDImport)
  const importDuReleve = instant(controle.created_at)
  const autres = duCompte.filter((l) => controle.source_fichier === null || l.source_fichier !== controle.source_fichier).sort(parOrdreDImport)
  // Les jumeaux, un pour un, jamais sous la même signature : d'abord les libellés compatibles, le plus proche d'abord dans tout le
  // groupe ; puis, dans l'ordre d'import, un mouvement du même jour et du même montant sous un autre libellé — nommé, sans preuve.
  const memeSignature = (a: MouvementDuRemede, b: MouvementDuRemede) => signatureDuDedoublonnage(a) === signatureDuDedoublonnage(b)
  const compatibles = apparierLesPlusProches(autres, duReleve, cleDuJour, cleDuJour, memeSignature)
  const pris = new Set(compatibles.values())
  const jumeaux = autres.map((ligne, i): { jumeau: M | null; libelleCompatible: boolean } => {
    const k = compatibles.get(i)
    if (k !== undefined) return { jumeau: duReleve[k], libelleCompatible: true }
    const autre = duReleve.findIndex((l, j) => !pris.has(j) && cleDuJour(l) === cleDuJour(ligne) && !memeSignature(l, ligne))
    if (autre < 0) return { jumeau: null, libelleCompatible: false }
    pris.add(autre)
    return { jumeau: duReleve[autre], libelleCompatible: false }
  })
  const concordances = new Map<string | null, boolean>()
  const concorde = (fichier: string | null) => {
    if (!concordances.has(fichier)) concordances.set(fichier, dateCommeLeReleve(fichier, controle.compte_bancaire_id, lignes, duReleve, periode))
    return concordances.get(fichier) as boolean
  }
  const designes = autres.map((ligne, i) => {
    const { jumeau, libelleCompatible } = jumeaux[i]
    const fichierConcorde = concorde(ligne.source_fichier)
    const importe = instant(ligne.created_at)
    const importeApres = importe === null || importDuReleve === null ? null : importe > importDuReleve
    return {
      ligne, jumeau, libelleCompatible, fichierConcorde, importeApres,
      feraitTenir: centimes(ligne.montant) === releve.ecartCentimes,
      refus: refusDuRetrait(ligne, jumeau, libelleCompatible, fichierConcorde, importeApres, citations, frontiere,
        autreReleveDe(ligne, controle, controles), controle, controles, lignes),
    }
  })
  // REMEDE-Q2 (A) : parmi ceux qu'une preuve désigne et que rien ne retient, le retrait ne s'offre que s'il rapproche l'écart de
  // zéro — seul, ou comme l'un des mouvements désignés dont le retrait ENSEMBLE ramène l'écart exactement à zéro (un mois
  // réimporté entre deux formats porte des doublons des deux sens : un crédit en double éloigne seul l'écart qu'un débit en double
  // a creusé, et le remède restait bloqué à mi-chemin, mesuré par la répétition du 19/12/2026).
  const offerts = designes.filter((m) => m.refus === null)
  const ensemble = offerts.length > 1 && offerts.reduce((t, m) => t + centimes(m.ligne.montant), 0) === releve.ecartCentimes
  const mouvements = designes.map((m): MouvementEnTrop<M> => {
    const seul = rapprocheLEcart(m.ligne.montant, releve.ecartCentimes)
    const rapproche = seul || (ensemble && m.refus === null)
    return {
      ...m, rapprocheLEcart: rapproche, avecLesAutresDesignes: !seul && rapproche,
      refus: m.refus ?? (rapproche ? null : refusQuiNeRapprochePas(m.ligne, releve.ecartCentimes)),
    }
  })
  return { releve, mouvements }
}

/** Le refus de REMEDE-Q2 (A) : l'écart, et ce qu'il deviendrait sans ce mouvement. */
function refusQuiNeRapprochePas(ligne: MouvementDuRemede, ecartCentimes: number): string {
  return `Le retirer ne rapprocherait pas de zéro l’écart du relevé (${formatMoney(ecartCentimes / 100)} ; sans lui, `
    + `${formatMoney((ecartCentimes - centimes(ligne.montant)) / 100)}) : ce peut être une opération réelle du même jour et du même `
    + 'montant, et il ne se retire pas d’ici.'
}

/**
 * Le retrait d'un mouvement de `montant` rapproche-t-il de zéro l'écart du relevé (la somme en base moins celle du fichier, en
 * centimes) ? Strictement : un écart nul ne se rapproche de rien, et un retrait qui le laisserait aussi loin, de l'autre côté, non
 * plus (REMEDE-Q2 (A)).
 */
export function rapprocheLEcart(montant: number, ecartCentimes: number): boolean {
  return Math.abs(ecartCentimes - centimes(montant)) < Math.abs(ecartCentimes)
}

function refusDuRetrait(
  ligne: MouvementDuRemede, jumeau: MouvementDuRemede | null, libelleCompatible: boolean, fichierConcorde: boolean, importeApres: boolean | null,
  citations: CitationsDesMouvements | null, frontiere: string | null, autreReleve: AutreReleveDuRemede | null, controle: ControleDuRemede,
  controles: readonly AutreReleveDuRemede[], lignes: readonly MouvementDuRemede[],
): string | null {
  if (frontiere !== null && ligne.date <= frontiere) return `L’exercice ${anneeDe(ligne.date)} est validé : ce mouvement ne se retire plus.`
  // Avant tout autre refus : défaire son rapprochement ne le rendrait pas retirable d'ici.
  if (autreReleve !== null && importeAvant(autreReleve, controle)) {
    return `Il fait partie du relevé contrôlé « ${autreReleve.source_fichier ?? ''} », importé avant celui-ci : il ne se retire pas `
      + `d’ici. Si l’opération est entrée deux fois, c’est l’exemplaire de ce relevé-ci qui se retire, depuis la ligne de « ${
        autreReleve.source_fichier ?? ''} ».`
  }
  if (autreReleve !== null) {
    const effet = effetSurLAutreReleve(ligne, autreReleve, controles, lignes)
    if (effet === 'casse') {
      return `Il fait partie du relevé contrôlé « ${autreReleve.source_fichier ?? ''} », importé après celui-ci, qui tient : le retirer `
        + 'le ferait cesser de tenir. Ce peut être une opération réelle que les deux relevés datent autrement ; elle ne se retire pas d’ici.'
    }
    if (effet === 'illisible') {
      return `Il fait partie du relevé contrôlé « ${autreReleve.source_fichier ?? ''} », importé après celui-ci, qui ne se relit pas en `
        + 'entier : le retrait attend une relecture.'
    }
  }
  if (estRapprocheOuClasse(ligne)) return 'Ce mouvement est rapproché ou classé : annulez d’abord son rapprochement.'
  if (ligne.id_externe !== null) return 'Ce mouvement vient de la connexion bancaire : la prochaine récupération le réimporterait.'
  const cite = refusDesCitations(ligne.id, citations)
  if (cite !== null) return cite
  if (importeApres === true) return null
  if (jumeau === null) {
    return 'Rien ne montre que ce mouvement soit en trop : importé avant le relevé, sans mouvement du relevé au même jour et au même '
      + 'montant, il en fait peut-être partie (son import l’a alors reconnu comme déjà présent).'
  }
  if (!libelleCompatible) {
    return 'Rien ne montre que ce mouvement soit en trop : importé avant le relevé, il a le jour et le montant d’un mouvement du relevé, '
      + 'mais sous un tout autre libellé — ce peut être une autre opération (deux virements du même montant le même jour) ; il fait '
      + 'peut-être partie du relevé (son import l’a alors reconnu comme déjà présent).'
  }
  if (!fichierConcorde) {
    return `Rien ne montre que ce mouvement soit en trop : importé avant le relevé, son fichier ${ligne.source_fichier
      ? `« ${ligne.source_fichier} »` : '(sans nom)'} ne date pas ses opérations comme le relevé (une même opération y est datée `
      + 'd’un autre jour : le jour de l’achat, et non celui où la banque le passe) : le mouvement du relevé du même jour et du même '
      + 'montant peut être une autre opération.'
  }
  return null
}

/**
 * Ce que les citations d'un mouvement retiennent : la base refuserait (un encaissement), ou le retrait emporterait ce qui le cite
 * (des écritures perdraient leur lien ; le fil des précisions, la pièce proposée, l'association à l'assurance maladie partiraient
 * avec lui). `citations` nulles : pas lues en entier, rien ne se retire. L'écran le rejuge juste avant le retrait, sur une relecture.
 */
export function refusDesCitations(id: string, citations: CitationsDesMouvements | null): string | null {
  if (citations === null) return 'Ce qui cite ce mouvement n’a pas pu être lu en entier : le retrait attend une relecture.'
  if (citations.encaissements.has(id)) return 'Un encaissement de facture cite ce mouvement : retirez d’abord ce lien.'
  if (citations.ecritures.has(id)) return 'Des écritures citent ce mouvement : il ne se retire pas tant qu’elles restent.'
  if (citations.precisions.has(id)) return 'Un échange de précisions concerne ce mouvement : le retirer l’effacerait.'
  if (citations.justificatifs.has(id)) return 'Le client a proposé une pièce pour ce mouvement : écartez d’abord la proposition.'
  if (citations.assuranceMaladie.has(id)) return 'Ce mouvement est associé à un paiement de l’assurance maladie : retirez d’abord l’association.'
  if (citations.ventilations.has(id)) return 'Ce mouvement est ventilé : annulez d’abord sa ventilation.'
  if (citations.reglementsGroupes.has(id)) return 'Ce mouvement règle plusieurs pièces : annulez d’abord ce règlement groupé.'
  return null
}

/** Les mouvements dont le retrait s'offre, pour en relire les citations : les autres sont retenus sans elles. */
export function identifiantsACiter(remedes: readonly RemedeDUnReleve[]): string[] {
  return [...new Set(remedes.flatMap((r) => r.mouvements.map((m) => m.ligne.id)))].sort()
}

/** Ce qui désigne un mouvement, en une phrase : son jumeau, son import après le relevé, et s'il fait tenir le relevé. */
export function phraseDuMouvementEnTrop(m: MouvementEnTrop, releve: ReleveQuiNeTientPlus<ControleDuRemede>): string {
  const origine = m.ligne.source_fichier ? `importé par « ${m.ligne.source_fichier} »` : 'importé sans nom de fichier'
  const quand = m.importeApres === true ? `, après le relevé « ${releve.controle.source_fichier ?? ''} »`
    : m.importeApres === false ? `, avant le relevé « ${releve.controle.source_fichier ?? ''} »` : ''
  const jumeau = m.jumeau ? ` Le relevé porte un mouvement du même jour et du même montant${
    m.libelleCompatible ? '' : ', sous un autre libellé'} : « ${m.jumeau.libelle} ».` : ''
  const tenir = m.feraitTenir ? ' Le retirer fait tenir le relevé.' : ''
  return `${formatDate(m.ligne.date)} — ${m.ligne.libelle} — ${formatMoney(m.ligne.montant)} : ${origine}${quand}.${jumeau}${tenir}`
}

/**
 * Ce que dit le remède d'un relevé où aucun mouvement de la période ne vient d'un autre fichier : l'écart ne se répare pas d'ici. Un
 * mouvement entré deux fois par un fichier du MÊME nom ne se distingue pas de ceux du relevé (rien ne garde quel import l'a écrit),
 * et la phrase le dit plutôt que de se taire ; une période illisible ne se juge pas.
 */
export function phraseSansMouvementEnTrop(releve: ReleveQuiNeTientPlus<ControleDuRemede>): string {
  const { controle } = releve
  const nom = controle.source_fichier ? `« ${controle.source_fichier} »` : 'Ce relevé'
  if (periodeCouverte(controle, releve.convention) === null) return `${nom} : sa période ne se lit pas ; rien ne se retire d’ici.`
  return `${nom} : aucun mouvement de sa période ne vient d’un autre fichier. Un mouvement entré deux fois par un fichier du même `
    + 'nom ne se distingue pas de ceux du relevé : rien ne se retire d’ici.'
}

/** La confirmation du retrait : elle NOMME le mouvement (date, libellé, montant), son origine, et ce que le geste change —
 *  `propositionsEcartees` (REMEDE-PROP-Q1, zéro tant que son drapeau est baissé) : les pièces que le client a proposées pour lui
 *  et que le cabinet a écartées, qui partent avec lui, dites par leur nombre. */
export function confirmationDuRetrait(m: MouvementEnTrop, releve: ReleveQuiNeTientPlus<ControleDuRemede>, propositionsEcartees = 0): string {
  const { controle } = releve
  const nomDuReleve = controle.source_fichier ? `« ${controle.source_fichier} »` : 'contrôlé'
  return `Retirer ce mouvement du relevé ?\n\n${formatDate(m.ligne.date)} — ${m.ligne.libelle} — ${formatMoney(m.ligne.montant)}\n`
    + `${m.ligne.source_fichier ? `Importé par « ${m.ligne.source_fichier} »` : 'Importé sans nom de fichier'}${
      m.ligne.created_at ? ` le ${formatDate(m.ligne.created_at)}` : ''}.\n`
    + (m.jumeau ? `Le relevé ${nomDuReleve} porte un mouvement du même jour et du même montant${
      m.libelleCompatible ? '' : ', sous un autre libellé'} : « ${m.jumeau.libelle} ».\n` : '')
    + (m.feraitTenir ? `Le retirer fait tenir le relevé ${nomDuReleve} : les mouvements de sa période retrouvent la somme de son fichier.\n`
      : m.avecLesAutresDesignes
        ? `Seul, le retirer éloigne de zéro l’écart du relevé ${nomDuReleve} (${formatMoney(releve.ecartCentimes / 100)} ; sans lui, `
          + `${formatMoney((releve.ecartCentimes - centimes(m.ligne.montant)) / 100)}) ; avec les autres mouvements désignés de ce relevé, `
          + 'leur retrait l’annule exactement : retirez-les tous.\n'
        : `Le retirer rapproche l’écart du relevé ${nomDuReleve} de zéro sans le combler (${formatMoney(releve.ecartCentimes / 100)} ; `
          + `sans lui, ${formatMoney((releve.ecartCentimes - centimes(m.ligne.montant)) / 100)}) : l’écart restant se dira.\n`)
    + (propositionsEcartees > 0 ? phraseDesPropositionsEcartees(propositionsEcartees) : '')
    + '\nLe mouvement disparaît du relevé du dossier ; cela ne se défait pas.'
}

/** Les propositions écartées qui partent avec le mouvement (REMEDE-PROP-Q1) : leur nombre, accordé, jamais la pièce ni son nom.
 *  Et ce qui part avec elles (REMEDEPROP-Q2 (A), tranchée par le cabinet le 28/12/2026 : l'accepter, et le dire) : le journal de
 *  l'espace client se reconstitue de leurs lignes (lib/journalDeLEspaceClient.ts), qui partent en cascade avec le mouvement — ses
 *  évènements « justificatif proposé » et « proposition retirée » disparaissent de « Mon analyse » du client et de la carte « ce qui
 *  a bougé » de la Vue d'ensemble. */
export function phraseDesPropositionsEcartees(n: number): string {
  return `Le client avait fait ${accorderLeGroupe(n, 'proposition[s] de pièce pour ce mouvement, écartée[s] depuis : [elle partira|elles partiront] avec lui')}.\n`
    + tracesDesPropositionsEcartees(n)
}

/** La même phrase pour les mouvements d'un import que « Retirer cet import » retire (lib/retraitDUnImport.ts) : leurs propositions
 *  écartées partent avec eux, et leurs traces du journal de l'espace client aussi (REMEDEPROP-Q2 (A), reprise pour l'import).
 *  `n` : les propositions ; `mouvements` : ceux de l'import qui en portent — « un mouvement … avec lui » s'accorde sur eux, deux
 *  propositions sur un seul mouvement n'en faisant pas « des mouvements » (jourc-18#1). */
export function phraseDesPropositionsEcarteesDeLImport(n: number, mouvements: number): string {
  return `Le client avait fait ${accorderLeGroupe(n, 'proposition[s] de pièce')} pour `
    + `${formeDuGroupe(mouvements, '[un mouvement|des mouvements]')} de cet import, `
    + `${formeDuGroupe(n, 'écartée[s] depuis : [elle partira|elles partiront]')} avec ${formeDuGroupe(mouvements, '[lui|eux]')}.\n`
    + tracesDesPropositionsEcartees(n)
}

function tracesDesPropositionsEcartees(n: number): string {
  return `Les traces de ${formeDuGroupe(n, '[cette proposition|ces propositions]')} quitteront aussi le journal de l’espace client : `
    + '« Mon analyse » du client et la carte « Espace client : ce qui a bougé » ne diront plus le justificatif proposé ni la '
    + 'proposition retirée.\n'
}
