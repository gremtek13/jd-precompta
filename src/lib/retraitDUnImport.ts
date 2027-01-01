import { relireLesControles } from './couvertureRelue'
import { formatDate, formatMoney } from './format'
import { GESTE_NE_PAS_COMPTABILISER } from './motsDuGesteIgnorer'
import { accorder } from './pluriel'
import { phraseDesPropositionsEcartees, phraseDesPropositionsEcarteesDeLImport, type CitationsDesMouvements } from './remedeDuReleve'
import type { ControleReleveBancaire, LigneBancaire } from './types'

// LE RETRAIT D'UN IMPORT DE RELEVÉ (IMPORT-COMPTE-Q1 (A), réponse du cabinet du 25/12/2026 ; IMPORT-COMPTE-Q2 (A), du 27/12/2026 ;
// RETRAITIMPORT-Q6 (A), du 28/12/2026 ; la préparée n° 128 `retrait_d_un_import_de_releve`,
// supabase/schema/20261226120000_retrait_d_un_import_de_releve.sql, en production depuis le 29/12/2026, 348, collée).
//
// LE CONSTAT (outils/repetition/importsEnBase.mts, cas 6d) : dans un dossier à deux comptes, un relevé importé sous le mauvais
// compte ne se répare pas — ses mouvements se retirent un à un, mais son contrôle de solde reste sous ce compte, aucun chemin ne le
// retire, et le nom du fichier, unique dans le dossier, reste pris : le même fichier se refuse sous le bon compte. Sans contrôle
// (un relevé importé sous « Je n'ai pas ce solde », IMPORT-COMPTE-Q2), aucun geste ne retire ses mouvements, et ils retiennent le
// même fichier sous le bon compte.
//
// LA RÉPONSE (A) : « Retirer cet import », les mouvements d'un import et son contrôle s'il en a un, d'un seul geste, par la
// fonction `retirer_import_de_releve` de la préparée, le cabinet seul, tout ou rien. Un IMPORT (`importsDuReleve`) : un relevé
// CONTRÔLÉ — son contrôle et les mouvements de son compte qui portent son nom —, ou un LOT sans contrôle — les mouvements d'un compte
// et d'un nom insérés au même instant (`created_at`, commun aux lignes d'une même insertion : un import de fichier en est une),
// RETRAITIMPORT-Q6 (A) : une banque qui nomme chaque export pareil ne fait plus de plusieurs imports sans soldes un seul, qui partait
// entier, ni d'un import sans soldes une part du relevé contrôlé du même nom, que celui-ci ne pouvait plus quitter. Ce module dit AVANT LE
// CLIC ce que la fonction jugera, dans son ordre et à ses mots (`retraitDUnImport.test.ts` confronte chaque phrase au texte de la
// préparée, et le jugement d'un mouvement lié à celui de la préparée 62) :
//   0. un lot qui n'a plus aucun mouvement, ou dont un jour tombe dans la période du contrôle de son nom sous ce compte (il est de
//      ce relevé) : il n'est plus celui que l'écran a lu ;
//   1. un relevé sans nom de fichier : ses mouvements ne se reconnaissent pas ;
//   2. un relevé reçu de la connexion bancaire ;
//   3. un relevé dont un jour ou un mouvement tombe dans un exercice validé (le premier jour du contrôle, ou son premier
//      mouvement, s'il est plus ancien, au plus tard le 31 décembre du dernier exercice validé) ;
//   3 bis. sous un contrôle, un mouvement de son nom entré par un AUTRE import (un autre instant d'insertion) dont aucun mouvement ne
//      tombe dans la période du contrôle : un autre fichier du même nom, que ce contrôle ne prouve pas (relecture adverse du
//      25/12/2026). Cet autre import est un lot, que la carte liste sur sa ligne et qui se retire seul : le refus dit de le retirer
//      d'abord, et compte les imports quand ils sont plusieurs ;
//   4. un mouvement lié, au jugement de la 62 : sa ligne d'abord (rapproché ou classé, personnel), puis ce qui le cite ;
//   5. un mouvement qui porte une précision ou une pièce proposée qui attend (la cascade les effacerait ; une proposition écartée
//      part avec lui, `lireLesCitationsDuRetrait` ne lit que celles qui attendent) ;
//   6. un AUTRE relevé contrôlé du même compte qui tient et ne tiendrait plus : la règle de « ne tient plus » de l'onglet
//      (`relireLesControles`, lib/couvertureRelue.ts, la jumelle de `couverture_du_releve`), relue avec et sans ce relevé.
// Ce qui cite un mouvement (le brouillon, un encaissement, une ventilation, un règlement groupé, l'assurance maladie, une
// précision, une pièce proposée) ne se lit qu'au clic, pour les seuls mouvements du relevé (`lireLesCitations`) : avant, le
// jugement s'arrête à leurs lignes (`citationsLues` faux), et le clic le refait en entier avant toute écriture.
//
// LES MOUVEMENTS D'UN IMPORT : sous un contrôle, ceux de son compte qui portent son nom de fichier, toutes dates (un OFX dont le
// contrôle s'arrête avant le dernier jour en a hors de sa période) ; sans contrôle, ceux de son lot, à l'instant près (la chaîne que
// la base a rendue, rendue telle quelle à la fonction : jamais relue par `Date`, qui perdrait la microseconde). Jamais ceux d'un
// autre fichier, même datés dans sa période, ni ceux du même nom sous un autre compte (un autre import, sans contrôle : la base le
// laisse, l'écran le refuse). Les lots de la connexion bancaire (elle écrit par tranches : plusieurs instants pour une même
// récupération) ne font qu'une ligne de la carte, et ne se retirent pas d'ici.
//
// DERRIÈRE `RETRAIT_D_UN_IMPORT_PREVU`. Baissé (l'état d'avant, gardé éprouvé) : rien ne l'appelle, l'onglet Banque n'offre pas la
// carte « Relevés importés », et la phrase de l'import dit le seul remède d'alors (renommer le fichier). LEVÉ le 29/12/2026 sur la
// réponse du cabinet (« oui lève les deux et redéploie l'assistant ») : la n° 128 collée (348,
// supabase/schema/20261226120000_retrait_d_un_import_de_releve.sql).

/** IMPORT-COMPTE-Q1 et Q2 (A) : la fonction `retirer_import_de_releve` en base (la n° 128, 348). Baissé : ni carte ni geste. */
export const RETRAIT_D_UN_IMPORT_PREVU: boolean = true

/** La table de la migration : la trace des imports retirés, au plan de sauvegarde derrière le même drapeau (sauvegarde.ts). */
export const TABLES_DU_RETRAIT_D_UN_IMPORT = ['retraits_d_imports_de_releve'] as const

/** Les colonnes d'un contrôle que le retrait lit. */
export type ControleDuRetrait = Pick<ControleReleveBancaire,
  'id' | 'compte_bancaire_id' | 'source_fichier' | 'periode_debut' | 'periode_fin' | 'solde_initial' | 'solde_final'
  | 'somme_mouvements' | 'coherent' | 'convention_du_solde' | 'created_at'>

/** Les colonnes d'un mouvement que le retrait lit. */
export type MouvementDuRetrait = Pick<LigneBancaire,
  'id' | 'compte_bancaire_id' | 'date' | 'montant' | 'statut' | 'source_fichier' | 'created_at' | 'id_externe' | 'prelevement_personnel'>

/**
 * Les refus de `retirer_import_de_releve`, aux mots de la préparée (l'apostrophe typographique à la place de la droite), chaque
 * « % » rempli dans l'ordre de ses valeurs (`remplir`). L'accès refusé (le cabinet seul) ne se dit pas d'ici : l'onglet Banque est
 * celui du cabinet.
 */
export const REFUS_DU_RETRAIT = {
  plusCeluiLu: 'Ce relevé n’est plus celui que vous avez lu : il a été retiré ou réimporté depuis. Relisez l’onglet Banque.',
  sansNom: 'Ce relevé n’a pas de nom de fichier : ses mouvements ne se reconnaissent pas, il ne se retire pas d’ici.',
  connexion: 'Le relevé « % » vient de la connexion bancaire : il ne se retire pas d’ici.',
  valide: 'Le relevé « % » couvre des jours de l’exercice %, validé : il ne se retire plus.',
  unHors: 'Le relevé « % » ne se retire pas : son mouvement du % (% €) est entré par un autre import, sans aucun mouvement dans sa '
    + 'période (%) — ce contrôle ne le prouve pas, et le retrait l’emporterait. Retirez d’abord l’import de ce mouvement, sa ligne dans '
    + 'cette carte, puis celui-ci.',
  plusieursHors: 'Le relevé « % » ne se retire pas : % mouvements qui portent son nom, dont celui du % (% €), sont entrés par un autre '
    + 'import, sans aucun mouvement dans sa période (%) — ce contrôle ne les prouve pas, et le retrait les emporterait. Retirez d’abord '
    + 'l’import de ces mouvements, sa ligne dans cette carte, puis celui-ci.',
  plusieursHorsImports: 'Le relevé « % » ne se retire pas : % mouvements qui portent son nom, dont celui du % (% €), sont entrés par % '
    + 'autres imports, sans aucun mouvement dans sa période (%) — ce contrôle ne les prouve pas, et le retrait les emporterait. Retirez '
    + 'd’abord ces imports, leurs lignes dans cette carte, puis celui-ci.',
  unLie: 'Le relevé « % » ne se retire pas : son mouvement du % (% €) est déjà %. Retirez d’abord ce qui le classe, dans l’onglet Banque.',
  plusieursLies: 'Le relevé « % » ne se retire pas : % de ses mouvements sont déjà rapprochés, classés ou écrits, dont celui du % (% €), %. '
    + 'Retirez d’abord ce qui les classe, dans l’onglet Banque.',
  unCite: 'Le relevé « % » ne se retire pas : son mouvement du % (% €) porte une précision ou une pièce proposée, que le retrait effacerait. '
    + 'Retirez d’abord la précision, ou écartez la proposition, dans la fiche du mouvement.',
  plusieursCites: 'Le relevé « % » ne se retire pas : % de ses mouvements portent une précision ou une pièce proposée, que le retrait '
    + 'effacerait, dont celui du % (% €). Retirez d’abord ces précisions, ou écartez ces propositions, dans la fiche de chaque mouvement.',
  unPerdu: 'Le relevé « % » ne se retire pas : le relevé « % », du % au %, ne tiendrait plus — il compte des mouvements que « % » a '
    + 'importés, ou lit dans son enchaînement avec lui la date de son solde d’ouverture. Retirez d’abord « % ».',
  plusieursPerdus: 'Le relevé « % » ne se retire pas : % autres relevés de ce compte ne tiendraient plus, dont « % », du % au % — ils '
    + 'comptent des mouvements que « % » a importés, ou lisent dans leur enchaînement avec lui la date de leur solde d’ouverture. '
    + 'Retirez-les d’abord.',
} as const

/** Ce qui rend un mouvement « lié », dans l'ordre du jugement de la préparée 62 (`garder_suppression_d_un_mouvement_lie`), que
 *  la préparée n° 128 recopie à la lettre : sa ligne, puis les tables qui le citent. */
export const RAISONS_D_UN_MOUVEMENT_LIE = [
  'rapproché ou classé',
  'classé en mouvement personnel',
  'écrit au brouillon',
  'cité par un encaissement de facture',
  'ventilé',
  'cité par un règlement groupé',
  'associé à un paiement de l’assurance maladie',
] as const

/** Remplit les « % » d'un refus, dans l'ordre. */
export function remplir(gabarit: string, ...valeurs: (string | number)[]): string {
  let i = 0
  return gabarit.replace(/%/g, () => String(valeurs[i++]))
}

/** Un montant comme la base l'écrit dans ses refus (`to_char(…, 'FM999999999990.00')`, la virgule) : « -100,00 ». */
export const montantDuRefus = (montant: number) => montant.toFixed(2).replace('.', ',')

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const parDateEtIdentifiant = (a: MouvementDuRetrait, b: MouvementDuRetrait) => compare(a.date, b.date) || compare(a.id, b.id)
const centimes = (montant: number) => Math.round(montant * 100)

/** Ce qui rend un mouvement lié, ou rien : sa ligne seule sans `citations` (pas encore lues), puis ce qui le cite. */
export function raisonDuLien(m: MouvementDuRetrait, citations: CitationsDesMouvements | null): string | null {
  if (m.statut === 'rapprochee') return RAISONS_D_UN_MOUVEMENT_LIE[0]
  if (m.prelevement_personnel) return RAISONS_D_UN_MOUVEMENT_LIE[1]
  if (citations === null) return null
  if (citations.ecritures.has(m.id)) return RAISONS_D_UN_MOUVEMENT_LIE[2]
  if (citations.encaissements.has(m.id)) return RAISONS_D_UN_MOUVEMENT_LIE[3]
  if (citations.ventilations.has(m.id)) return RAISONS_D_UN_MOUVEMENT_LIE[4]
  if (citations.reglementsGroupes.has(m.id)) return RAISONS_D_UN_MOUVEMENT_LIE[5]
  if (citations.assuranceMaladie.has(m.id)) return RAISONS_D_UN_MOUVEMENT_LIE[6]
  return null
}

/** Ce que le contrôle et les mouvements d'un dossier, LUS EN ENTIER, apportent au retrait. */
export interface LectureDuRetrait<C extends ControleDuRetrait = ControleDuRetrait, M extends MouvementDuRetrait = MouvementDuRetrait> {
  controles: readonly C[]
  lignes: readonly M[]
  /** Le 31 décembre du dernier exercice validé (`frontiere_validation`), nul sans exercice validé. */
  frontiere: string | null
}

/** Un import de relevé : son compte et son nom de fichier, et son contrôle s'il en a un, sinon son lot. */
export interface ImportDuReleve<C extends ControleDuRetrait = ControleDuRetrait> {
  compte_bancaire_id: string
  /** Le nom de son fichier ; nul pour un contrôle sans nom (il ne se retire pas d'ici). */
  source_fichier: string | null
  /** Son contrôle ; nul : un import fait sans contrôle de solde (« Je n'ai pas ce solde », IMPORT-COMPTE-Q2 (A)). */
  controle: C | null
  /**
   * Sans contrôle, son lot : l'instant d'insertion de ses mouvements (`created_at`, tel que la base l'a rendu, RETRAITIMPORT-Q6 (A)).
   * Nul sous un contrôle, et pour les lots de la connexion bancaire, réunis sur une ligne (ils ne se retirent pas d'ici).
   */
  lot: string | null
}

/** L'import d'un contrôle : son compte, son nom, lui. */
export const importDuControle = <C extends ControleDuRetrait>(k: C): ImportDuReleve<C> =>
  ({ compte_bancaire_id: k.compte_bancaire_id, source_fichier: k.source_fichier, controle: k, lot: null })

const cleDuNom = (compte: string, nom: string) => JSON.stringify([compte, nom])

/** Les lots du contrôle d'un nom : les instants d'insertion qui ont un jour dans sa période (aucun, sans période) — ils sont de ce
 *  relevé (la règle du 2 bis de la préparée, et de la lecture d'un lot). */
function lotsDuControle(k: ControleDuRetrait | undefined, duNom: readonly MouvementDuRetrait[]): Set<string> {
  const debut = k?.periode_debut ?? null
  const fin = k?.periode_fin ?? null
  if (debut === null || fin === null) return new Set()
  return new Set(duNom.filter((m) => m.date >= debut && m.date <= fin).map((m) => m.created_at))
}

/** Le contrôle d'un nom sous un compte (un nom n'a qu'un contrôle dans le dossier), ou rien. */
const controleDuNom = <C extends ControleDuRetrait>(controles: readonly C[], compte: string, nom: string): C | undefined =>
  controles.find((k) => k.compte_bancaire_id === compte && k.source_fichier === nom)

/** Les lots d'un nom qui portent un mouvement de la connexion bancaire (un identifiant externe). */
const lotsDeLaConnexion = (duNom: readonly MouvementDuRetrait[]) =>
  new Set(duNom.filter((m) => m.id_externe !== null).map((m) => m.created_at))

/**
 * Les imports d'un dossier, tels que la carte les liste, depuis ses contrôles et ses mouvements LUS EN ENTIER : chaque contrôle (son
 * import), puis chaque LOT d'un nom de fichier sous un compte — l'instant d'insertion commun à ses mouvements, un import fait sans
 * ses soldes (IMPORT-COMPTE-Q2 (A), RETRAITIMPORT-Q6 (A)) — qui n'a aucun jour dans la période du contrôle de ce nom sous ce compte
 * (sinon il est de ce relevé, sur sa ligne). Les lots de la connexion bancaire d'un nom ne font qu'une ligne. Un mouvement sans nom
 * (saisi à la main, ou d'avant les noms) ne fait aucun import. Par compte, puis premier jour (la période du contrôle, sinon le
 * premier mouvement), dernier jour, puis l'identifiant du contrôle, ou le nom et le lot.
 */
export function importsDuReleve<C extends ControleDuRetrait>(controles: readonly C[], lignes: readonly MouvementDuRetrait[]): ImportDuReleve<C>[] {
  const parNom = new Map<string, MouvementDuRetrait[]>()
  for (const l of lignes) {
    if (l.source_fichier === null) continue
    const c = cleDuNom(l.compte_bancaire_id, l.source_fichier)
    const groupe = parNom.get(c)
    if (groupe === undefined) parNom.set(c, [l])
    else groupe.push(l)
  }
  const sans: { imp: ImportDuReleve<C>; debut: string; fin: string; depart: string }[] = []
  for (const duNom of parNom.values()) {
    const { compte_bancaire_id: compte, source_fichier: nom } = duNom[0]
    if (nom === null) continue
    const duControle = lotsDuControle(controleDuNom(controles, compte, nom), duNom)
    const connexion = lotsDeLaConnexion(duNom)
    const parLot = new Map<string, { imp: ImportDuReleve<C>; debut: string; fin: string; depart: string }>()
    for (const l of duNom) {
      if (duControle.has(l.created_at)) continue
      const lot = connexion.has(l.created_at) ? null : l.created_at
      const c = lot ?? ''
      const deja = parLot.get(c)
      if (deja === undefined) {
        parLot.set(c, { imp: { compte_bancaire_id: compte, source_fichier: nom, controle: null, lot }, debut: l.date, fin: l.date, depart: JSON.stringify([nom, c]) })
      } else {
        if (l.date < deja.debut) deja.debut = l.date
        if (l.date > deja.fin) deja.fin = l.date
      }
    }
    sans.push(...parLot.values())
  }
  return [
    ...controles.map((k) => ({ imp: importDuControle(k), debut: k.periode_debut ?? '', fin: k.periode_fin ?? '', depart: k.id })),
    ...sans,
  ].sort((a, b) => compare(a.imp.compte_bancaire_id, b.imp.compte_bancaire_id) || compare(a.debut, b.debut) || compare(a.fin, b.fin)
    || compare(a.depart, b.depart)).map((r) => r.imp)
}

/** Le retrait d'un import, jugé avant le clic. */
export interface RetraitDUnImport<C extends ControleDuRetrait = ControleDuRetrait, M extends MouvementDuRetrait = MouvementDuRetrait>
  extends ImportDuReleve<C> {
  /** Ses mouvements : ceux de son compte qui portent son nom, par date puis identifiant (vide sans nom). */
  mouvements: M[]
  /** Leur somme, en centimes. */
  sommeCentimes: number
  /** En combien de fois ils sont entrés : leurs instants d'insertion (un lot d'import en a un). */
  imports: number
  /** Ceux que le cabinet avait choisi de ne pas comptabiliser : ils partent avec l'import. */
  ignores: number
  /** Vrai quand d'autres mouvements ou un contrôle de ce nom restent sous ce compte après le retrait (un autre lot, ou le relevé
   *  contrôlé du même nom) : le nom du fichier n'y est pas encore libre. */
  nomEncorePris: boolean
  /** Ce qui retient le retrait, aux mots de la base ; nul : le retrait s'offre. */
  refus: string | null
  /** Faux tant que ce qui cite les mouvements n'est pas lu : le clic le lit et rejuge avant d'écrire. */
  citationsLues: boolean
  /** Les pièces proposées par le client puis ÉCARTÉES sur ses mouvements (`justificatifsEcartes` des citations lues ; zéro avant) :
   *  elles ne retiennent rien et partent avec eux, et la confirmation le dit (relecture adverse du 01/01/2027, sql-retrait-import#1). */
  propositionsEcartees: number
  /** Ceux de ses mouvements qui en portent au moins une : la confirmation s'accorde sur eux (jourc-18#1). */
  mouvementsAuxPropositionsEcartees: number
}

/** Les autres relevés contrôlés du compte de l'import qui tiennent et ne tiendraient plus sans son contrôle (s'il en a un) ni ses
 *  mouvements — ceux de son nom, et d'un lot, de son seul lot (la seconde passe de la préparée) —, par période. */
export function relevesQuiNeTiendraientPlus<C extends ControleDuRetrait>(
  imp: ImportDuReleve, controles: readonly C[], lignes: readonly MouvementDuRetrait[],
): C[] {
  const lui = imp.controle?.id ?? null
  const duCompte = controles.filter((k) => k.compte_bancaire_id === imp.compte_bancaire_id)
  const mouvements = lignes.filter((l) => l.compte_bancaire_id === imp.compte_bancaire_id)
  const tiennent = (ks: readonly C[], ms: readonly MouvementDuRetrait[]) =>
    new Set(relireLesControles(ks, ms).filter((r) => r.tient).map((r) => r.controle.id))
  const avant = tiennent(duCompte, mouvements)
  const apres = tiennent(duCompte.filter((k) => k.id !== lui),
    mouvements.filter((l) => l.source_fichier !== imp.source_fichier || (imp.lot !== null && l.created_at !== imp.lot)))
  return duCompte
    .filter((k) => k.id !== lui && avant.has(k.id) && !apres.has(k.id))
    .sort((a, b) => compare(a.periode_debut ?? '', b.periode_debut ?? '') || compare(a.periode_fin ?? '', b.periode_fin ?? '') || compare(a.id, b.id))
}

/** Les mouvements d'un import (un instant d'insertion) dont aucun mouvement ne tombe dans la période du contrôle — aucun, sans
 *  période —, par date puis identifiant : ils portent son nom, mais ce contrôle ne les prouve pas (la règle de la préparée). */
export function mouvementsDUnAutreImport<M extends MouvementDuRetrait>(controle: ControleDuRetrait, mouvements: readonly M[]): M[] {
  const debut = controle.periode_debut
  const fin = controle.periode_fin
  const lotsDeLaPeriode = new Set(mouvements
    .filter((m) => debut !== null && fin !== null && m.date >= debut && m.date <= fin)
    .map((m) => m.created_at))
  return mouvements.filter((m) => !lotsDeLaPeriode.has(m.created_at)).sort(parDateEtIdentifiant)
}

/**
 * Le retrait d'un import, jugé comme `retirer_import_de_releve` le jugera, dans son ordre et à ses mots. `citations` nulles : pas
 * encore lues — le jugement s'arrête aux lignes des mouvements (`citationsLues` faux).
 */
export function jugerLeRetrait<C extends ControleDuRetrait, M extends MouvementDuRetrait>(
  imp: ImportDuReleve<C>, lecture: LectureDuRetrait<C, M>, citations: CitationsDesMouvements | null,
): RetraitDUnImport<C, M> {
  const { controle, lot } = imp
  const nom = imp.source_fichier
  const duNom = nom === null ? []
    : lecture.lignes.filter((l) => l.compte_bancaire_id === imp.compte_bancaire_id && l.source_fichier === nom)
  // Sous un contrôle, tous les lots du nom (un lot sans jour dans sa période le retient, 3 bis) ; sans contrôle, le seul lot ; les
  // lots de la connexion réunis, ceux que le contrôle du nom ne compte pas.
  const duControleDuNom = controle === null && nom !== null ? controleDuNom(lecture.controles, imp.compte_bancaire_id, nom) : undefined
  const deCeReleve = lotsDuControle(duControleDuNom, duNom)
  const connexion = lotsDeLaConnexion(duNom)
  const mouvements = (controle !== null ? duNom
    : lot !== null ? duNom.filter((l) => l.created_at === lot)
      : duNom.filter((l) => connexion.has(l.created_at) && !deCeReleve.has(l.created_at))).sort(parDateEtIdentifiant)
  const ids = new Set(mouvements.map((m) => m.id))
  const base = {
    compte_bancaire_id: imp.compte_bancaire_id, source_fichier: nom, controle, lot, mouvements, citationsLues: citations !== null,
    propositionsEcartees: mouvements.reduce((s, m) => s + (citations?.justificatifsEcartes?.get(m.id) ?? 0), 0),
    mouvementsAuxPropositionsEcartees: mouvements.filter((m) => (citations?.justificatifsEcartes?.get(m.id) ?? 0) > 0).length,
    sommeCentimes: mouvements.reduce((s, m) => s + centimes(m.montant), 0),
    imports: new Set(mouvements.map((m) => m.created_at)).size,
    ignores: mouvements.filter((m) => m.statut === 'ignoree').length,
    nomEncorePris: nom !== null && (duNom.some((l) => !ids.has(l.id))
      || lecture.controles.some((k) => k.compte_bancaire_id === imp.compte_bancaire_id && k.source_fichier === nom && k.id !== controle?.id)),
  }
  const refus = (texte: string): RetraitDUnImport<C, M> => ({ ...base, refus: texte })
  if (nom === null) return refus(REFUS_DU_RETRAIT.sansNom)
  // Sans contrôle, l'import n'est fait que de ses mouvements : sans eux, ou un jour dans la période du contrôle de son nom (il est
  // alors de ce relevé), il n'est plus celui qu'on a lu (la base, de même).
  if (controle === null && (mouvements.length === 0 || mouvements.some((m) => deCeReleve.has(m.created_at)))) {
    return refus(REFUS_DU_RETRAIT.plusCeluiLu)
  }
  if (mouvements.some((m) => m.id_externe !== null)) return refus(remplir(REFUS_DU_RETRAIT.connexion, nom))
  // `least` de la base : le premier jour du contrôle, ou son premier mouvement s'il est plus ancien ; sans contrôle, lui.
  const jours = [controle?.periode_debut ?? null, mouvements[0]?.date ?? null].filter((j): j is string => j !== null).sort(compare)
  const jour = jours[0] ?? null
  if (lecture.frontiere !== null && jour !== null && jour <= lecture.frontiere) {
    return refus(remplir(REFUS_DU_RETRAIT.valide, nom, jour.slice(0, 4)))
  }
  // Sous un contrôle seulement : un lot du nom sans jour dans sa période est un autre import, à retirer d'abord (sa ligne de la
  // carte) ; le refus compte ces imports quand ils sont plusieurs.
  if (controle !== null) {
    const hors = mouvementsDUnAutreImport(controle, mouvements)
    if (hors.length === 1) {
      return refus(remplir(REFUS_DU_RETRAIT.unHors, nom, formatDate(hors[0].date), montantDuRefus(hors[0].montant), periodeDe(controle)))
    }
    if (hors.length > 1) {
      const lots = new Set(hors.map((m) => m.created_at)).size
      return refus(lots === 1
        ? remplir(REFUS_DU_RETRAIT.plusieursHors, nom, hors.length, formatDate(hors[0].date), montantDuRefus(hors[0].montant), periodeDe(controle))
        : remplir(REFUS_DU_RETRAIT.plusieursHorsImports, nom, hors.length, formatDate(hors[0].date), montantDuRefus(hors[0].montant), lots,
          periodeDe(controle)))
    }
  }
  const lies = mouvements.flatMap((m) => {
    const raison = raisonDuLien(m, citations)
    return raison === null ? [] : [{ m, raison }]
  })
  if (lies.length === 1) {
    return refus(remplir(REFUS_DU_RETRAIT.unLie, nom, formatDate(lies[0].m.date), montantDuRefus(lies[0].m.montant), lies[0].raison))
  }
  if (lies.length > 1) {
    return refus(remplir(REFUS_DU_RETRAIT.plusieursLies, nom, lies.length, formatDate(lies[0].m.date), montantDuRefus(lies[0].m.montant), lies[0].raison))
  }
  if (citations !== null) {
    const cites = mouvements.filter((m) => citations.precisions.has(m.id) || citations.justificatifs.has(m.id))
    if (cites.length === 1) return refus(remplir(REFUS_DU_RETRAIT.unCite, nom, formatDate(cites[0].date), montantDuRefus(cites[0].montant)))
    if (cites.length > 1) {
      return refus(remplir(REFUS_DU_RETRAIT.plusieursCites, nom, cites.length, formatDate(cites[0].date), montantDuRefus(cites[0].montant)))
    }
  }
  const perdus = relevesQuiNeTiendraientPlus(imp, lecture.controles, lecture.lignes)
  if (perdus.length > 0) {
    const p = perdus[0]
    const nomDuPerdu = p.source_fichier ?? 'sans nom'
    if (perdus.length === 1) {
      return refus(remplir(REFUS_DU_RETRAIT.unPerdu, nom, nomDuPerdu, formatDate(p.periode_debut), formatDate(p.periode_fin), nom, nomDuPerdu))
    }
    return refus(remplir(REFUS_DU_RETRAIT.plusieursPerdus, nom, perdus.length, nomDuPerdu, formatDate(p.periode_debut), formatDate(p.periode_fin), nom))
  }
  return { ...base, refus: null }
}

/** La période d'un contrôle, en clair. */
const periodeDe = (k: ControleDuRetrait) =>
  k.periode_debut !== null && k.periode_fin !== null ? `du ${formatDate(k.periode_debut)} au ${formatDate(k.periode_fin)}` : 'sans période'

/** Les jours des mouvements d'un import, en clair : « du … au … », « le … » d'un seul jour. */
const joursDesMouvements = (r: RetraitDUnImport) => {
  const premier = r.mouvements[0]?.date ?? null
  const dernier = r.mouvements[r.mouvements.length - 1]?.date ?? null
  if (premier === null || dernier === null) return 'aucun mouvement'
  return premier === dernier ? `le ${formatDate(premier)}` : `du ${formatDate(premier)} au ${formatDate(dernier)}`
}

// Le jour et l'heure À PARIS d'un lot (l'heure de l'import, que le cabinet reconnaît), quel que soit le fuseau de qui regarde. Le
// formateur se construit une fois, au premier appel (il ne lit aucun « maintenant », lib/format.ts, `dateAParis`).
let formateurDuLot: Intl.DateTimeFormat | null = null
export function quandDuLot(lot: string): string {
  const instant = new Date(lot)
  // Une forme que le navigateur ne lirait pas (PostgREST n'en rend pas d'autre que l'ISO) : la chaîne telle quelle, jamais une erreur.
  if (Number.isNaN(instant.getTime())) return `le ${lot}`
  formateurDuLot ??= new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const parties = formateurDuLot.formatToParts(instant)
  const partie = (type: string) => parties.find((p) => p.type === type)?.value ?? ''
  return `le ${partie('day')}/${partie('month')}/${partie('year')} à ${partie('hour')}:${partie('minute')}`
}

/** Comment un import sans contrôle est entré : son lot (le jour et l'heure de son import), ou la connexion bancaire. */
const entreeSansControle = (r: Pick<RetraitDUnImport, 'lot'>) =>
  r.lot === null ? 'reçu de la connexion bancaire' : `importé sans contrôle de solde ${quandDuLot(r.lot)}`

/** Ce que la carte dit d'un relevé importé : son fichier, son compte quand le dossier en tient plusieurs, sa période (sans contrôle,
 *  le jour et l'heure de son import, puis les jours de ses mouvements), ses mouvements. */
export function phraseDUnImport(r: RetraitDUnImport, compte: string | null): string {
  const n = r.mouvements.length
  const periode = r.controle === null ? `${entreeSansControle(r)}, ${joursDesMouvements(r)}` : periodeDe(r.controle)
  return `« ${r.source_fichier ?? 'sans nom'} »${compte === null ? '' : `, compte « ${compte} »`}, ${periode} — `
    + `${accorder(n, 'mouvement', 'mouvements')}${n === 0 ? '' : `, ${formatMoney(r.sommeCentimes / 100)} en tout`}`
}

/**
 * Ce que l'écran donne à `retirer_import_de_releve`, dans l'ordre de ses paramètres : l'import tel qu'il l'a lu — son compte, son
 * nom, son contrôle (nul sans contrôle), son lot (nul sous un contrôle : l'instant tel que la base l'a rendu, jamais relu), sa
 * période lue (celle du contrôle ; sans contrôle, le premier et le dernier jour de ses mouvements, qu'ils sont par date) et le
 * nombre de ses mouvements. La fonction refuse un import qui n'est plus celui-là.
 */
export function argumentsDuRetrait(dossierId: string,
  r: Pick<RetraitDUnImport, 'compte_bancaire_id' | 'source_fichier' | 'controle' | 'lot' | 'mouvements'>) {
  const n = r.mouvements.length
  return {
    p_dossier_id: dossierId,
    p_compte_bancaire_id: r.compte_bancaire_id,
    p_source_fichier: r.source_fichier,
    p_controle_id: r.controle === null ? null : r.controle.id,
    p_lot: r.controle === null ? r.lot : null,
    p_periode_debut_lue: r.controle === null ? (r.mouvements[0]?.date ?? null) : r.controle.periode_debut,
    p_periode_fin_lue: r.controle === null ? (r.mouvements[n - 1]?.date ?? null) : r.controle.periode_fin,
    p_mouvements_lus: n,
  }
}

/**
 * La confirmation du retrait : elle NOMME le fichier, le compte, la période et les soldes du contrôle (ou qu'il n'y en a pas, et le
 * jour et l'heure de l'import), le nombre de mouvements, leurs dates et leur somme, en combien de fois ils sont entrés (sous un
 * contrôle), ceux que le cabinet avait choisi de ne pas comptabiliser, si le nom du fichier est alors libre, et ce qui ne se défait
 * pas.
 */
export function confirmationDuRetraitDeLImport(r: RetraitDUnImport, compte: string): string {
  const k = r.controle
  const n = r.mouvements.length
  const premier = r.mouvements[0]?.date ?? null
  const dernier = r.mouvements[n - 1]?.date ?? null
  const dates = n === 0 ? '' : premier === dernier ? `, du ${formatDate(premier)}` : `, datés du ${formatDate(premier)} au ${formatDate(dernier)}`
  const fois = k !== null && r.imports > 1 ? ` Ils sont entrés en ${r.imports} imports de ce même fichier : tous partent.` : ''
  const ignores = r.ignores === 0 ? ''
    : ` ${r.ignores === n ? (n === 1 ? 'Ce mouvement était' : 'Ces mouvements étaient') : (r.ignores === 1 ? 'L’un d’eux était' : `${r.ignores} d’entre eux étaient`)} `
      + `hors de la comptabilité (« ${GESTE_NE_PAS_COMPTABILISER} ») : ${r.ignores === 1 ? 'la règle qui l’écarte, s’il en a une, reste' : 'les règles qui les écartent, s’ils en ont, restent'}.`
  const ses = n === 0 ? 'aucun mouvement (aucun ne reste sous ce nom)'
    : `${n === 1 ? 'son mouvement' : `ses ${accorder(n, 'mouvement')}`}${dates}, ${formatMoney(r.sommeCentimes / 100)} en tout`
  const ce = k === null
    ? `Cet import a été fait sans contrôle de solde${r.lot === null ? '' : `, ${quandDuLot(r.lot)}`} : ${ses} `
      + `${n === 1 ? 'sera retiré' : 'seront retirés'} du dossier.`
    : `Son contrôle de solde (${periodeDe(k)}, solde d’ouverture ${formatMoney(k.solde_initial)}, de clôture ${formatMoney(k.solde_final)}) `
      + `et ${ses} seront retirés du dossier.`
  const nomLibre = r.nomEncorePris
    ? 'D’autres imports de ce nom restent sous ce compte, chacun sur sa ligne de cette carte : le nom du fichier n’y sera libre qu’une '
      + 'fois retirés eux aussi.'
    : 'Le nom du fichier est alors libre : le même relevé pourra s’importer sous le bon compte.'
  // REMEDEPROP-Q2 (A), reprise : ses propositions écartées partent avec ses mouvements, et leurs traces du journal de l'espace client.
  const ecartees = r.propositionsEcartees === 0 ? ''
    : `\n\n${(n === 1 ? phraseDesPropositionsEcartees(r.propositionsEcartees)
      : phraseDesPropositionsEcarteesDeLImport(r.propositionsEcartees, r.mouvementsAuxPropositionsEcartees)).trimEnd()}`
  return `Retirer l’import « ${r.source_fichier ?? ''} » du compte « ${compte} » ?\n\n`
    + `${ce}${fois}${ignores}${ecartees}\n\n`
    + `${nomLibre} Le retrait ne se défait pas : un mouvement retiré ne revient qu’en réimportant le fichier.`
}
