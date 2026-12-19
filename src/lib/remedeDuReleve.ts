import type { ConventionDuSolde } from './couvertureRelue'
import { formatDate, formatMoney } from './format'
import type { ReleveQuiNeTientPlus } from './relevesQuiNeTiennentPlus'
import type { ControleReleveBancaire, LigneBancaire } from './types'

// RÉPARER UN RELEVÉ QUI NE TIENT PLUS (REL-BQ1-Q10, recommandation (A), posée au cabinet le 18/12/2026, PAS ENCORE TRANCHÉE ;
// préparé derrière `REMEDE_DU_RELEVE_PREVU`, BAISSÉ — baissé, la carte « Un relevé ne tient plus depuis son import » est celle
// d'hier, sans aucun geste).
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
// LES REFUS, DITS AVANT LE CLIC (vérifiés sur une réplique le 18/12/2026, la n° 55 appliquée) : la base refuse elle-même la
// suppression d'un mouvement d'un exercice validé (`garder_mouvement_valide`, 23514), d'un mouvement qu'un encaissement de
// facture cite (clé étrangère sans action) et toute suppression par un accès client (la RLS n'ouvre au client « Banque » que la
// lecture : zéro ligne, sans erreur). Elle ACCEPTE de supprimer un mouvement rapproché (ses écritures du brouillon perdraient leur
// lien, `ON DELETE SET NULL`), et emporte en cascade le fil des précisions, la pièce que le client a proposée et l'association à un
// paiement de l'assurance maladie : l'écran refuse tout cela avant la base. Un mouvement de la connexion bancaire
// (`id_externe`) reviendrait à la prochaine récupération : refusé aussi.

/** REL-BQ1-Q10 (A), pas encore tranchée : baissé, aucun geste dans la carte. */
export const REMEDE_DU_RELEVE_PREVU = false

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
}

export type ControleDuRemede = Pick<ControleReleveBancaire, 'id' | 'compte_bancaire_id' | 'source_fichier' | 'periode_debut' | 'periode_fin' | 'created_at'>

/** Un relevé contrôlé du dossier, lu en entier avec les autres : ce qui dit qu'un mouvement d'un autre fichier fait partie d'un
 *  autre relevé contrôlé. */
export type AutreReleveDuRemede = Pick<ControleReleveBancaire,
  'id' | 'compte_bancaire_id' | 'source_fichier' | 'periode_debut' | 'periode_fin' | 'coherent' | 'created_at' | 'convention_du_solde'>

/** Un mouvement de la période du relevé que son import n'a pas écrit, ce qui le désigne, et ce qui en retient le retrait. */
export interface MouvementEnTrop<M extends MouvementDuRemede = MouvementDuRemede> {
  ligne: M
  /** Le mouvement du relevé, au même jour et au même montant, s'il y en a un. */
  jumeau: M | null
  /** Importé après le premier import du relevé ; nul quand un des deux instants ne se lit pas. */
  importeApres: boolean | null
  /** Le retirer seul fait tenir le relevé : son montant est l'écart. */
  feraitTenir: boolean
  /** Ce qui retient le retrait, dit avant le clic ; nul : le retrait s'offre. */
  refus: string | null
}

export interface RemedeDUnReleve<M extends MouvementDuRemede = MouvementDuRemede, C extends ControleDuRemede = ControleDuRemede> {
  releve: ReleveQuiNeTientPlus<C>
  mouvements: MouvementEnTrop<M>[]
}

const centimes = (montant: number) => Math.round(montant * 100)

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

/** L'autre relevé a été importé avant celui-ci (un instant illisible : on le suppose, du côté qui retient). */
function importeAvant(autre: AutreReleveDuRemede, controle: ControleDuRemede): boolean {
  const a = instant(autre.created_at)
  const c = instant(controle.created_at)
  return a === null || c === null || a < c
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
  // Les jumeaux, un pour un : chaque mouvement du relevé ne désigne qu'un mouvement en trop, et jamais sous la même signature.
  const pris = new Set<string>()
  const mouvements = duCompte
    .filter((l) => controle.source_fichier === null || l.source_fichier !== controle.source_fichier)
    .sort(parOrdreDImport)
    .map((ligne): MouvementEnTrop<M> => {
      const jumeau = duReleve.find((l) => !pris.has(l.id) && l.date === ligne.date && centimes(l.montant) === centimes(ligne.montant)
        && signatureDuDedoublonnage(l) !== signatureDuDedoublonnage(ligne)) ?? null
      if (jumeau !== null) pris.add(jumeau.id)
      const importe = instant(ligne.created_at)
      const importeApres = importe === null || importDuReleve === null ? null : importe > importDuReleve
      return {
        ligne, jumeau, importeApres,
        feraitTenir: centimes(ligne.montant) === releve.ecartCentimes,
        refus: refusDuRetrait(ligne, jumeau, importeApres, citations, frontiere, autreReleveDe(ligne, controle, controles), controle),
      }
    })
  return { releve, mouvements }
}

function refusDuRetrait(
  ligne: MouvementDuRemede, jumeau: MouvementDuRemede | null, importeApres: boolean | null,
  citations: CitationsDesMouvements | null, frontiere: string | null, autreReleve: AutreReleveDuRemede | null, controle: ControleDuRemede,
): string | null {
  if (frontiere !== null && ligne.date <= frontiere) return `L’exercice ${anneeDe(ligne.date)} est validé : ce mouvement ne se retire plus.`
  // Avant tout autre refus : défaire son rapprochement ne le rendrait pas retirable d'ici.
  if (autreReleve !== null && importeAvant(autreReleve, controle)) {
    return `Il fait partie du relevé contrôlé « ${autreReleve.source_fichier ?? ''} », importé avant celui-ci : il ne se retire pas `
      + `d’ici. Si l’opération est entrée deux fois, c’est l’exemplaire de ce relevé-ci qui se retire, depuis la ligne de « ${
        autreReleve.source_fichier ?? ''} ».`
  }
  if (estRapprocheOuClasse(ligne)) return 'Ce mouvement est rapproché ou classé : annulez d’abord son rapprochement.'
  if (ligne.id_externe !== null) return 'Ce mouvement vient de la connexion bancaire : la prochaine récupération le réimporterait.'
  const cite = refusDesCitations(ligne.id, citations)
  if (cite !== null) return cite
  if (jumeau === null && importeApres !== true) {
    return 'Rien ne montre que ce mouvement soit en trop : importé avant le relevé, sans mouvement du relevé au même jour et au même '
      + 'montant, il en fait peut-être partie (son import l’a alors reconnu comme déjà présent).'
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
  const jumeau = m.jumeau ? ` Le relevé porte un mouvement du même jour et du même montant : « ${m.jumeau.libelle} ».` : ''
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

/** La confirmation du retrait : elle NOMME le mouvement (date, libellé, montant), son origine, et ce que le geste change. */
export function confirmationDuRetrait(m: MouvementEnTrop, releve: ReleveQuiNeTientPlus<ControleDuRemede>): string {
  const { controle } = releve
  const nomDuReleve = controle.source_fichier ? `« ${controle.source_fichier} »` : 'contrôlé'
  return `Retirer ce mouvement du relevé ?\n\n${formatDate(m.ligne.date)} — ${m.ligne.libelle} — ${formatMoney(m.ligne.montant)}\n`
    + `${m.ligne.source_fichier ? `Importé par « ${m.ligne.source_fichier} »` : 'Importé sans nom de fichier'}${
      m.ligne.created_at ? ` le ${formatDate(m.ligne.created_at)}` : ''}.\n`
    + (m.jumeau ? `Le relevé ${nomDuReleve} porte un mouvement du même jour et du même montant : « ${m.jumeau.libelle} ».\n` : '')
    + (m.feraitTenir ? `Le retirer fait tenir le relevé ${nomDuReleve} : les mouvements de sa période retrouvent la somme de son fichier.\n`
      : `Le retirer ne suffit pas à faire tenir le relevé ${nomDuReleve} : l’écart restant se dira.\n`)
    + '\nLe mouvement disparaît du relevé du dossier ; cela ne se défait pas.'
}
