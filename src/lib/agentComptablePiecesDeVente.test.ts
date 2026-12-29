import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { muter } from '../test/fonctionsEdge'
import { fichiersDuSchema, fichiersPrepares, relationsDuSchema } from '../test/schema'
import { libelleDeLEclatement } from './ouvertureEclatee'
import { referenceDeLEcritureLibre } from './ecrituresLibresDesExports'

// LE CLIENT D'UNE PIÈCE DE VENTE NE PART PAS AU MODÈLE (VF9C-Q1 : la réponse (A) du cabinet du 28/10/2026 ; chantier EC-Q3,
// ligne 28.65). NI QUI A PAYÉ UN CRÉDIT DU RELEVÉ, NI LE LIBELLÉ D'UNE LIGNE RATTACHÉE À RIEN (VF9CQ1 : les réponses (A) du
// cabinet du 28/10/2026 à VF9CQ1-Q1 et Q2). NI À QUI UN DÉBIT REND OU DÉFAIT L'ARGENT D'UN CLIENT (VF9CQ1B : la réponse (A) du
// cabinet du 28/10/2026 à VF9CQ1B-Q1). NI QUI A VERSÉ LES ESPÈCES D'UNE RECETTE DE CAISSE (la caisse d'un dossier BNC, ligne
// 26.6, étape C5) : la ligne d'une opération de caisse se nomme par son genre, sa date et son montant, jamais par le libellé du
// brouillon.
//
// Le tiers d'une pièce de vente est son client — chez un praticien, un patient (RGPD.md, § 8.7) —, le nom de son fichier
// le porte souvent ; le libellé que la composition donne à ses écritures n'en recopie plus aucun (`libelleDUnePiece`,
// FEC22-Q7 et JJ1Q1-Q2), mais une ligne déjà au brouillon garde le sien (FEC22Q7-Q1). Le libellé qu'une ligne du brouillon tient d'un mouvement du relevé est celui de la banque, et celui
// d'un crédit nomme souvent qui a payé ; l'écriture restée d'une pièce supprimée garde le libellé qui nomme son client. Pour
// tout dossier, `agent-comptable` nomme une pièce de vente par sa date et son montant, une ligne d'un crédit par la date et le
// montant du mouvement, et tait celui d'une ligne rattachée à rien ; un débit qui rend ou défait l'argent d'un client — une ligne
// propre sur un compte de produit ou de client, ou classé par les contre-passations d'un encaissement — se nomme de même par sa
// date et son montant, un autre débit garde son libellé. Tout ce que le modèle reçoit d'une
// pièce, ou d'une ligne du brouillon, passe par UN passage, le bloc `── DÉBUT/FIN PIÈCES DE VENTE` de la fonction. Ce test le
// garde de trois façons :
//   - le bloc, extrait, transpilé et exécuté SEUL — un nom qu'il emprunterait au reste du fichier lèverait —, sur une table
//     de cas nommés, et une dérive plantée par fonction et par constante pour prouver qu'elle sait encore échouer ; ses
//     types confrontés à la contrainte du schéma exporté, et ses RATTACHEMENTS à chaque clé étrangère du brouillon ;
//   - un SCANNER qui part de TOUTES les lectures de la fonction (`.from(`), en lit la sélection — un texte, ou le choix entre
//     deux textes ; toute autre forme est une faute —, et relève celles qui rapportent un tiers, un nom de fichier, un
//     libellé du brouillon ou du relevé. Chacune passe par le passage, et le corps de son outil ne rend ses lignes que passées
//     par lui ; ou elle se déclare, avec sa raison ET son nombre (une de plus est une rechute, une de moins une raison morte).
//     Le client d'une facture (`tiers_nom`), le libellé que la banque a donné et ce que la validation fige au brouillon pour le
//     FEC ne se lisent jamais. Un plancher distingue « zéro faute » d'« aveugle », et chaque défaut que le scanner craint est
//     planté dans la vraie source.
//
// Ce que le scanner ne voit pas, dit plutôt que deviné : ce qu'un outil fait d'une lecture DÉCLARÉE interne (le tiers des
// pièces de `points_a_traiter`, que le lettrage fait à la main compare). Le contrat HTTP de l'assistant le juge, lui, sur des
// mondes qui remplissent chaque clé qui compte une pièce de vente, et sur des mondes où chaque sorte de mouvement du relevé
// porte un marqueur (src/test/contratsFonctions.ts, « VF9C-Q1 » et « VF9CQ1 ») : le scanner voit ce qu'on LIT, le contrat ce
// qui ATTEINT le modèle.

function sourceDeployee(): string {
  return readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')
}

const DEBUT = '// ── DÉBUT PIÈCES DE VENTE'
const FIN = '// ── FIN PIÈCES DE VENTE'

/** Le texte du bloc, ses bornes exigées uniques : une borne en double ferait garder le mauvais morceau. */
function bloc(source: string): string {
  expect(source.split(DEBUT).length - 1, `« ${DEBUT} » introuvable ou en double — garde-fou à remettre à jour`).toBe(1)
  expect(source.split(FIN).length - 1, `« ${FIN} » introuvable ou en double — garde-fou à remettre à jour`).toBe(1)
  const i = source.indexOf(DEBUT)
  const j = source.indexOf(FIN)
  expect(j, `« ${FIN} » avant « ${DEBUT} »`).toBeGreaterThan(i)
  return source.slice(i, j)
}

/** Ce qu'un dossier qui lit ses ventes facturées en sait (VF9c), tel que `lister_ecritures` le passe au bloc. */
interface VentesNommees {
  factures: ReadonlyMap<string, { id: string; type: string; numero: string | null }>
  encaissements: ReadonlyMap<string, { id: string; facture_id: string; annule_id: string | null }>
  classes: ReadonlySet<string>
}

/**
 * Le bloc tel que les cas le jouent : ses fonctions qui prennent le dossier de santé (PATIENT-Q3) LIÉES à une valeur — hors
 * santé, celle de tous les cas d'avant, rejoués à l'octet près ; `enSante`, le même bloc lié à vrai.
 */
interface Bloc extends BlocLie {
  enSante: BlocLie
  nomDUnePieceAutre: (piece: { date_piece: unknown; montant_ttc: unknown }) => string
  tiersQuiSeDit: (type: unknown, sante: boolean) => boolean
  nomParLeMouvement: (ligne: Record<string, unknown>) => string | null
  DEBIT_LIBRE: string
  typesDeLaRechercheParTiers: (sante: boolean) => readonly string[] | null
  RECHERCHE_PAR_TIERS_EN_SANTE: string
  motifDeLaRechercheParTiers: (mot: string) => string | null
  tiersDeLaPieceSeDit: (piece: Record<string, unknown>, sante: boolean) => boolean
  nomDUnDebitLibre: (ligne: Record<string, unknown>) => string | null
  pieceMarquee: (piece: Record<string, unknown>, id: unknown, payees: ReadonlySet<string> | null) => Record<string, unknown>
  ligneMarquee: (ligne: Record<string, unknown>, payees: ReadonlySet<string> | null) => Record<string, unknown>
}

interface BlocLie {
  TYPES_DONT_LE_TIERS_SE_DIT: readonly string[]
  RATTACHEMENTS_D_UNE_LIGNE: readonly string[]
  nomDUnePieceDeVente: (piece: { date_piece: unknown; montant_ttc: unknown }) => string
  nomDUnCreditDuReleve: (mouvement: { date: unknown; montant: unknown }) => string
  RACINES_DES_COMPTES_D_UN_CLIENT: readonly string[]
  nomDUnDebitDuReleve: (mouvement: { date: unknown; montant: unknown }) => string
  debitQuiRendLArgentDUnClient: (mouvement: Record<string, unknown>) => boolean
  pieceVueParLeModele: (piece: Record<string, unknown>) => Record<string, unknown>
  libelleDuBrouillon: (ligne: Record<string, unknown>) => string | null
  libelleDUneLigneDePiece: (ligne: Record<string, unknown>) => string | null
  libelleDUneLigneDuReleve: (ligne: Record<string, unknown>) => string | null
  libelleEtSource: (ligne: Record<string, unknown>, ventes: VentesNommees | null) => { libelle: string | null; source: string | null }
  ecritureVueParLeModele: (ligne: Record<string, unknown>, ventes: VentesNommees | null) => Record<string, unknown>
  MOTS_D_UNE_OPERATION_DE_CAISSE: ReadonlyMap<string, string>
  nomDUneOperationDeCaisse: (operation: Record<string, unknown>) => string | null
  libelleDUneLigneDeCaisse: (ligne: Record<string, unknown>) => string | null
  RATTACHEMENT_DE_L_OUVERTURE: string
  nomDeLOuvertureEclatee: (compte: unknown, date: unknown) => string | null
  libelleDUneLigneDOuverture: (ligne: Record<string, unknown>) => string | null
  RATTACHEMENT_DU_SOLDE_D_OUVERTURE: string
  nomDuSoldeDOuverture: (date: unknown, montant: unknown) => string | null
  referenceDUneLigneLibre: (exercice: number, numero: number) => string
  nomDUneLigneLibre: (ecriture: Record<string, unknown>, date: unknown) => string | null
  libelleDUneLigneLibre: (ligne: Record<string, unknown>) => string | null
}

/** Le bloc exécuté, ses fonctions telles qu'il les déclare : celles du dossier de santé prennent un argument de plus. */
type BlocBrut = Omit<Bloc, 'enSante' | 'pieceVueParLeModele' | 'libelleDUneLigneDePiece' | 'libelleDUneLigneDuReleve' | 'libelleEtSource' | 'ecritureVueParLeModele'> & {
  pieceVueParLeModele: (piece: Record<string, unknown>, sante: boolean) => Record<string, unknown>
  libelleDUneLigneDuReleve: (ligne: Record<string, unknown>, sante: boolean) => string | null
  libelleDUneLigneDePiece: (ligne: Record<string, unknown>, sante: boolean) => string | null
  libelleEtSource: (ligne: Record<string, unknown>, ventes: VentesNommees | null, sante: boolean) => { libelle: string | null; source: string | null }
  ecritureVueParLeModele: (ligne: Record<string, unknown>, ventes: VentesNommees | null, sante: boolean) => Record<string, unknown>
}

/** Le bloc brut, ses cinq fonctions du dossier de santé liées à `sante` (la ligne du relevé depuis ASSIST3-Q3). */
function lier(brut: BlocBrut, sante: boolean): BlocLie {
  return {
    ...brut,
    pieceVueParLeModele: (piece) => brut.pieceVueParLeModele(piece, sante),
    libelleDUneLigneDePiece: (ligne) => brut.libelleDUneLigneDePiece(ligne, sante),
    libelleDUneLigneDuReleve: (ligne) => brut.libelleDUneLigneDuReleve(ligne, sante),
    libelleEtSource: (ligne, ventes) => brut.libelleEtSource(ligne, ventes, sante),
    ecritureVueParLeModele: (ligne, ventes) => brut.ecritureVueParLeModele(ligne, ventes, sante),
  }
}

const NOMS = [
  'TYPES_DONT_LE_TIERS_SE_DIT', 'RATTACHEMENTS_D_UNE_LIGNE', 'nomDUnePieceDeVente', 'nomDUnCreditDuReleve', 'pieceVueParLeModele',
  'libelleDuBrouillon', 'libelleDUneLigneDePiece', 'libelleDUneLigneDuReleve', 'libelleEtSource', 'ecritureVueParLeModele',
  'RACINES_DES_COMPTES_D_UN_CLIENT', 'nomDUnDebitDuReleve', 'debitQuiRendLArgentDUnClient',
  'MOTS_D_UNE_OPERATION_DE_CAISSE', 'nomDUneOperationDeCaisse', 'libelleDUneLigneDeCaisse',
  'RATTACHEMENT_DE_L_OUVERTURE', 'nomDeLOuvertureEclatee', 'libelleDUneLigneDOuverture',
  'RATTACHEMENT_DU_SOLDE_D_OUVERTURE', 'nomDuSoldeDOuverture',
  'referenceDUneLigneLibre', 'nomDUneLigneLibre', 'libelleDUneLigneLibre',
  'nomDUnePieceAutre', 'tiersQuiSeDit', 'nomParLeMouvement', 'DEBIT_LIBRE',
  'typesDeLaRechercheParTiers', 'RECHERCHE_PAR_TIERS_EN_SANTE', 'motifDeLaRechercheParTiers',
  'tiersDeLaPieceSeDit', 'nomDUnDebitLibre', 'pieceMarquee', 'ligneMarquee',
] as const
/** Les types que le bloc déclare : ce qu'il nomme d'une pièce, d'un mouvement, des factures, des encaissements et d'une opération de caisse ; ce qu'il lit d'une ligne d'un mouvement. */
const TYPES_DU_BLOC = ['PieceNommee', 'MouvementNomme', 'LigneDuMouvementLue', 'OperationDeCaisseNommee', 'FactureNommeeRow', 'EncaissementNommeRow', 'VentesNommees', 'EcritureLibreNommee']

/** Le bloc transpilé puis exécuté SEUL, en mode strict : il ne voit rien du reste du fichier. */
function executer(code: string): Bloc {
  const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const brut = new Function(`"use strict";\n${js}\nreturn { ${NOMS.join(', ')} }`)() as BlocBrut
  return { ...brut, ...lier(brut, false), enSante: lier(brut, true) }
}

const deployee = executer(bloc(sourceDeployee()))

/**
 * Les clés étrangères du brouillon que l'assistant ne juge pas ENCORE, chacune avec la table qu'elle vise et sa raison :
 * une ligne qui ne cite qu'elles passe pour rattachée à rien, et se tait — rien d'elle ne part au modèle, ni son libellé
 * ni sa source. L'étape qui jugera la source d'une clé la fait passer d'ici aux RATTACHEMENTS du bloc, et redéploie. Vide
 * depuis l'étape C5 de la caisse (ligne 26.6), qui en a fait passer `operation_caisse_id` aux rattachements ; de nouveau vide
 * depuis EL6 (24/11/2026), qui y a fait passer `ecriture_libre_id`, l'écriture libre de l'expert-comptable, en attente depuis EL8.
 * Depuis le 07/12/2026, `sortie_id` (la migration n° 30, `ecritures_des_sorties`, rangée dans l'export à son application) : la
 * ligne de l'écriture d'une sortie d'immobilisation ne cite qu'elle (`ecritures_brouillon_sortie_sans_autre_source`), et son
 * libellé — que l'application compose avec celui du bien, un texte du cabinet, et que la base ne vérifie pas — ne part pas.
 */
const EN_ATTENTE_DE_L_ASSISTANT: readonly (readonly [colonne: string, parent: string, raison: string])[] = [
  ['sortie_id', 'sorties_d_immobilisations',
    'l’écriture de la sortie d’un bien (conception 63, SORTIE3) : rattachée à rien pour l’assistant, sans libellé ni source, '
    + 'jusqu’à l’étape qui la nommera (son libellé porte celui du bien)'],
  // `compte_bancaire_ajoute_id` (la préparée 69, BANQUE-NEUF-Q1), déclarée d'avance ici le 22/12/2026, en est sortie le 24/12/2026 :
  // le bloc la nomme (`RATTACHEMENT_DU_SOLDE_D_OUVERTURE`), jugée à part comme l'ouverture éclatée — lue le drapeau levé seulement.
]

// ── LE BLOC : CE QU'IL REND, CAS PAR CAS ────────────────────────────────────────────────────────────────────────────────

const ID_PIECE = 'a1000000-0000-4000-8000-000000000001'
const ID_MOUVEMENT = 'b1000000-0000-4000-8000-000000000001'
const ID_CLASSE = 'b1000000-0000-4000-8000-000000000002'
const piece = (o: Record<string, unknown>) => ({
  date_piece: '2026-01-15', tiers: 'Client fictif', nom_fichier: 'facture du client fictif.pdf', montant_ht: 100, montant_tva: 20,
  montant_ttc: 120, type_piece: 'vente', statut: 'validee', confiance: 'haute', ...o,
})
/**
 * Une ligne telle que `lister_ecritures` la lit : ses colonnes, ses neuf rattachements — ici, une ligne de pièce de vente —,
 * sa pièce, son mouvement et son opération de caisse embarqués.
 */
const ligne = (o: Record<string, unknown>) => ({
  date: '2026-01-20', compte: '706000', libelle: 'Client fictif', sens: 'credit', montant: 100, piece_id: ID_PIECE,
  ligne_bancaire_id: null, facture_id: null, encaissement_id: null, immobilisation_id: null, vehicule_id: null,
  declaration_tva_id: null, cotisation_id: null, operation_caisse_id: null, ecriture_libre_id: null,
  pieces: { type_piece: 'vente', date_piece: '2026-01-15', montant_ttc: 120 }, lignes_bancaires: null, operations_caisse: null,
  ecritures_libres: null, ...o,
})
/** Une ligne sans pièce : celle d'un mouvement, d'une vente facturée, d'une écriture composée, ou rattachée à rien. */
const sansPiece = (o: Record<string, unknown>) => ligne({ piece_id: null, pieces: null, ...o })
/** Les lignes d'un mouvement, telles que `lister_ecritures` les lit avec lui (VF9CQ1B) : propres, sur ces comptes. */
const lignesDuMouvement = (...comptes: string[]) => comptes.map((compte) => ({ compte, facture_id: null, encaissement_id: null }))
/** Le mouvement lu tel qu'un débit d'un fournisseur : ni classé par ses encaissements, ses lignes propres sur une charge et la banque. */
const DEBIT_D_UN_FOURNISSEUR = { encaissements_de_factures: false, ecritures_brouillon: lignesDuMouvement('606000', '512000') }
/**
 * La ligne d'un mouvement du relevé, de ce montant, que la ligne ne porte pas forcément elle-même ; lu avec son classement et ses
 * lignes (`lu`), par défaut ceux d'un débit d'un fournisseur (VF9CQ1B).
 */
const duMouvement = (montant: unknown, o: Record<string, unknown> = {}, lu: Record<string, unknown> = DEBIT_D_UN_FOURNISSEUR) =>
  sansPiece({ ligne_bancaire_id: ID_MOUVEMENT, lignes_bancaires: { date: '2026-02-10', montant, ...lu }, ...o })
/** La ligne de la banque d'un débit de 45 € lu avec ce classement et ces lignes, sous un libellé qui nomme un client. */
const debitLu = (lu: Record<string, unknown>, o: Record<string, unknown> = {}) =>
  duMouvement(-45, { compte: '512000', sens: 'credit', montant: 45, libelle: 'VIR REMBOURSEMENT CLIENT FICTIF', ...o }, lu)
const NOM_DU_DEBIT = 'Débit du relevé du 10/02/2026, 45,00 €'
const LIBELLE_DU_DEBIT = 'VIR REMBOURSEMENT CLIENT FICTIF'
/** Un débit lu en entier, ni classé par ses encaissements, sur ces lignes. */
const surLesLignes = (...lignes: unknown[]) => ({ encaissements_de_factures: false, ecritures_brouillon: lignes })
const achat = (o: Record<string, unknown> = {}) =>
  ligne({ libelle: 'Fournisseur fictif', pieces: { type_piece: 'achat', date_piece: '2026-01-15', montant_ttc: 120 }, ...o })
const debit = () => duMouvement(-45, { compte: '606000', sens: 'debit', montant: 45, libelle: 'CB FOURNITURES FICTIVES' })
const dotation = () => sansPiece({ immobilisation_id: 'i1', compte: '681100', sens: 'debit', date: '2026-12-31', libelle: 'Dotation 2026 — Bien fictif' })
/** La ligne lue sans une de ses colonnes. */
const sans = (l: Record<string, unknown>, cle: string): Record<string, unknown> => Object.fromEntries(Object.entries(l).filter(([k]) => k !== cle))
/** Ce que le modèle reçoit d'une ligne : ses colonnes d'hier, dans leur ordre, sous ce libellé ; et sa source, d'un dossier qui lit ses ventes. */
const vue = (l: Record<string, unknown>, libelle: unknown, ...source: [unknown?]) => ({
  date: l.date, compte: l.compte, libelle, sens: l.sens, montant: l.montant, piece_id: l.piece_id, ...(source.length > 0 ? { source: source[0] } : {}),
})
const NOM_DU_CREDIT = 'Crédit du relevé du 10/02/2026, 300,00 €'
const NOM_DE_LA_PIECE = 'Pièce de vente du 15/01/2026, 120,00 €'
/** Les ventes d'un dossier qui les lit : deux factures (l'une un avoir sans numéro), un encaissement, sa contre-passation, un encaissement dont la facture n'est pas rendue, un mouvement classé. */
const VENTES: VentesNommees = {
  factures: new Map([['f1', { id: 'f1', type: 'facture', numero: 'F-1' }], ['a1', { id: 'a1', type: 'avoir', numero: null }]]),
  encaissements: new Map([
    ['e1', { id: 'e1', facture_id: 'f1', annule_id: null }], ['c1', { id: 'c1', facture_id: 'f1', annule_id: 'e1' }],
    ['e9', { id: 'e9', facture_id: 'f404', annule_id: null }],
  ]),
  classes: new Set([ID_CLASSE]),
}

/** La ligne d'une opération de caisse (étape C5), sous un libellé qu'une ligne restaurée pourrait porter, qui nomme quelqu'un. */
const deCaisse = (operation: unknown, o: Record<string, unknown> = {}) => sansPiece({
  operation_caisse_id: 'oc1', operations_caisse: operation, date: '2026-03-02', compte: '530000', sens: 'debit', montant: 120,
  libelle: 'Recettes en espèces du 02/03/2026 — Patient fictif Orvelan', ...o,
})
const RECETTE_DE_CAISSE = { genre: 'recette', date: '2026-03-02', montant: 120 }
const NOM_DE_LA_RECETTE = 'Recettes en espèces du 02/03/2026, 120,00 €'
/** Ce que le bloc rend d'une opération de caisse et de ses lignes (étape C5). */
const CAS_DE_LA_CAISSE: readonly (readonly [nom: string, rendu: (b: Bloc) => unknown, attendu: unknown])[] = [
  // Le nom d'une opération : chaque genre de la base, et les espèces rendues.
  ['le nom d’une recette de caisse', (b) => b.nomDUneOperationDeCaisse(RECETTE_DE_CAISSE), NOM_DE_LA_RECETTE],
  ['le nom d’espèces rendues : sans signe', (b) => b.nomDUneOperationDeCaisse({ genre: 'recette', date: '2026-03-02', montant: -20 }), 'Espèces rendues du 02/03/2026, 20,00 €'],
  ['le nom d’un apport', (b) => b.nomDUneOperationDeCaisse({ genre: 'apport', date: '2026-01-02', montant: 200 }), 'Apport en caisse du 02/01/2026, 200,00 €'],
  ['le nom d’un prélèvement : des centimes, sans séparateur de milliers', (b) => b.nomDUneOperationDeCaisse({ genre: 'prelevement', date: '2026-01-31', montant: 1234.5 }),
    'Prélèvement en caisse du 31/01/2026, 1234,50 €'],
  ['le nom d’un paiement par la caisse : sans signe', (b) => b.nomDUneOperationDeCaisse({ genre: 'paiement', date: '2026-02-14', montant: -80 }), 'Paiement par la caisse du 14/02/2026, 80,00 €'],
  ['le nom : sans date', (b) => b.nomDUneOperationDeCaisse({ genre: 'recette', date: null, montant: 120 }), 'Recettes en espèces sans date, 120,00 €'],
  ['le nom : une date mal formée', (b) => b.nomDUneOperationDeCaisse({ genre: 'recette', date: '2026-3-2', montant: 120 }), 'Recettes en espèces sans date, 120,00 €'],
  ['le nom : un instant au lieu d’une date', (b) => b.nomDUneOperationDeCaisse({ genre: 'recette', date: '2026-03-02T10:00:00Z', montant: 120 }), 'Recettes en espèces sans date, 120,00 €'],
  // Le côté fermé : un genre sans mots, un montant qui ne dit pas le sens.
  ['le nom : un genre que la base n’a pas', (b) => b.nomDUneOperationDeCaisse({ genre: 'versement', date: '2026-03-02', montant: 120 }), null],
  ['le nom : un genre qu’un objet connaîtrait (toString)', (b) => b.nomDUneOperationDeCaisse({ genre: 'toString', date: '2026-03-02', montant: 120 }), null],
  ['le nom : un genre non lu', (b) => b.nomDUneOperationDeCaisse({ date: '2026-03-02', montant: 120 }), null],
  ['le nom : un montant nul', (b) => b.nomDUneOperationDeCaisse({ genre: 'recette', date: '2026-03-02', montant: 0 }), null],
  ['le nom : un montant en texte', (b) => b.nomDUneOperationDeCaisse({ genre: 'recette', date: '2026-03-02', montant: '120' }), null],
  ['le nom : un montant qui n’est pas un nombre', (b) => b.nomDUneOperationDeCaisse({ genre: 'recette', date: '2026-03-02', montant: Number.NaN }), null],
  ['le nom : un montant infini', (b) => b.nomDUneOperationDeCaisse({ genre: 'apport', date: '2026-03-02', montant: Number.POSITIVE_INFINITY }), null],
  ['le nom : un montant non lu', (b) => b.nomDUneOperationDeCaisse({ genre: 'apport', date: '2026-03-02' }), null],
  ['les mots : un par genre de la contrainte', (b) => JSON.stringify([...b.MOTS_D_UNE_OPERATION_DE_CAISSE.keys()].sort()), JSON.stringify(['apport', 'paiement', 'prelevement', 'recette'])],
  // La ligne, telle que `lister_ecritures` la rend.
  ['la ligne d’une recette de caisse : son nom, jamais le libellé du brouillon', (b) => b.ecritureVueParLeModele(deCaisse(RECETTE_DE_CAISSE), null),
    vue(deCaisse(null), NOM_DE_LA_RECETTE)],
  ['la ligne de produit d’une recette de caisse : le même nom, au montant de l’opération',
    (b) => b.ecritureVueParLeModele(deCaisse(RECETTE_DE_CAISSE, { compte: '706000', sens: 'credit', montant: 100 }), null),
    vue(deCaisse(null, { compte: '706000', sens: 'credit', montant: 100 }), NOM_DE_LA_RECETTE)],
  ['la ligne d’un apport : son nom', (b) => b.ecritureVueParLeModele(deCaisse({ genre: 'apport', date: '2026-03-02', montant: 50 }, { libelle: 'Apport en caisse de l’exploitant' }), null),
    vue(deCaisse(null), 'Apport en caisse du 02/03/2026, 50,00 €')],
  ['d’un dossier qui lit ses ventes : son nom, et sa source « caisse »', (b) => b.ecritureVueParLeModele(deCaisse(RECETTE_DE_CAISSE), VENTES),
    vue(deCaisse(null), NOM_DE_LA_RECETTE, 'caisse')],
  ['une opération que la lecture n’a pas rendue : aucun libellé', (b) => b.ecritureVueParLeModele(deCaisse(null), null), vue(deCaisse(null), null)],
  ['une opération que la lecture n’a pas rendue, d’un dossier qui lit ses ventes : sa source seule', (b) => b.ecritureVueParLeModele(deCaisse(null), VENTES),
    vue(deCaisse(null), null, 'caisse')],
  ['une opération rendue sous une forme inattendue (une liste) : aucun libellé', (b) => b.ecritureVueParLeModele(deCaisse([RECETTE_DE_CAISSE]), null), vue(deCaisse(null), null)],
  ['une opération rendue en texte : aucun libellé', (b) => b.ecritureVueParLeModele(deCaisse('recette'), null), vue(deCaisse(null), null)],
  ['une opération d’un genre que la base n’a pas : aucun libellé', (b) => b.ecritureVueParLeModele(deCaisse({ genre: 'versement', date: '2026-03-02', montant: 120 }), null),
    vue(deCaisse(null), null)],
  ['une ligne de caisse lue sans son opération embarquée : aucun libellé', (b) => b.ecritureVueParLeModele(sans(deCaisse(RECETTE_DE_CAISSE), 'operations_caisse'), null),
    vue(deCaisse(null), null)],
  ['une dotation lue sans l’opération embarquée : aucun libellé non plus', (b) => b.ecritureVueParLeModele(sans(dotation(), 'operations_caisse'), null), vue(dotation(), null)],
  ['ce qui sort est écrit : rien de l’opération ne part, ni sa catégorie',
    (b) => b.ecritureVueParLeModele(deCaisse({ ...RECETTE_DE_CAISSE, categorie_id: 'cat1', libelle: 'Honoraires du patient fictif Orvelan' }), null),
    vue(deCaisse(null), NOM_DE_LA_RECETTE)],
  // La contrepartie du paiement d'une pièce par la caisse (CAISSE-Q4) cite la pièce et l'opération : elle se nomme comme sa pièce.
  ['la ligne du paiement d’une pièce de vente par la caisse : le nom de la pièce, sa source la pièce',
    (b) => b.ecritureVueParLeModele(ligne({ operation_caisse_id: 'oc2', operations_caisse: { genre: 'paiement', date: '2026-01-20', montant: 120 }, compte: '530000', sens: 'debit', montant: 120 }), VENTES),
    vue(ligne({ compte: '530000', sens: 'debit', montant: 120 }), NOM_DE_LA_PIECE, 'piece')],
  ['la ligne du paiement d’une pièce d’achat par la caisse : son fournisseur',
    (b) => b.ecritureVueParLeModele(achat({ operation_caisse_id: 'oc3', operations_caisse: { genre: 'paiement', date: '2026-01-20', montant: -120 }, compte: '530000', sens: 'credit' }), null),
    vue(achat({ compte: '530000', sens: 'credit' }), 'Fournisseur fictif')],
  ['la ligne d’un paiement par la caisse qui ne cite pas sa pièce : le nom de l’opération',
    (b) => b.ecritureVueParLeModele(deCaisse({ genre: 'paiement', date: '2026-02-14', montant: -80 }, { sens: 'credit', montant: 80 }), null),
    vue(deCaisse(null, { sens: 'credit', montant: 80 }), 'Paiement par la caisse du 14/02/2026, 80,00 €')],
  ['la ligne seule : une ligne de caisse d’une opération lue', (b) => b.libelleDUneLigneDeCaisse(deCaisse(RECETTE_DE_CAISSE)), NOM_DE_LA_RECETTE],
]

/** Chaque cas : ce que le bloc rend, mis en texte (l'ordre des clés compte : c'est ce qui part au modèle), et l'attendu. */
/**
 * La ligne de l'ouverture éclatée (MCB5g), lue le drapeau des comptes bancaires levé : sa source, le 512 de son compte bancaire
 * embarqué, sous un libellé qu'une ligne restaurée pourrait porter, qui nomme le compte (un texte libre du cabinet).
 */
const dOuverture = (compte: unknown, o: Record<string, unknown> = {}) => sansPiece({
  ouverture_compte_bancaire_id: 'cb1', comptes_bancaires: compte, date: '2026-01-01', compte: '512100', sens: 'debit', montant: 1250,
  libelle: 'Ouverture du livret de Patient fictif Orvelan', ...o,
})
const NOM_DE_L_OUVERTURE = 'Ouverture du 512100 au relevé du 31/12/2025'
const CAS_DE_L_OUVERTURE: readonly (readonly [nom: string, rendu: (b: Bloc) => unknown, attendu: unknown])[] = [
  ['la ligne au 512 du compte : le 512 du compte et le jour du relevé, jamais le libellé du brouillon',
    (b) => b.ecritureVueParLeModele(dOuverture({ compte: '512100' }), null), vue(dOuverture({}), NOM_DE_L_OUVERTURE)],
  ['la contrepartie au 512 du rôle : le 512 du compte qu’elle ouvre, pas le sien',
    (b) => b.ecritureVueParLeModele(dOuverture({ compte: '512100' }, { compte: '512000', sens: 'credit' }), null),
    vue(dOuverture({}, { compte: '512000', sens: 'credit' }), NOM_DE_L_OUVERTURE)],
  ['d’un dossier qui lit ses ventes : sa source', (b) => b.ecritureVueParLeModele(dOuverture({ compte: '512100' }), VENTES),
    vue(dOuverture({}), NOM_DE_L_OUVERTURE, 'ouverture_eclatee')],
  ['le compte bancaire lu avec son libellé : il ne part pas',
    (b) => b.ecritureVueParLeModele(dOuverture({ compte: '512100', libelle: 'Livret de Patient fictif Orvelan' }), null), vue(dOuverture({}), NOM_DE_L_OUVERTURE)],
  ['l’ouverture de 2000 : le relevé de 1999', (b) => b.nomDeLOuvertureEclatee('512300', '2000-01-01'), 'Ouverture du 512300 au relevé du 31/12/1999'],
  // Le côté fermé : aucun libellé, sa source dite.
  ...([
    ['un compte non lu', null],
    ['un compte que la lecture n’a pas embarqué', undefined],
    ['un compte sans son 512', {}],
    ['un 512 qui n’est pas un texte', { compte: 512100 }],
    ['un compte qui n’est pas un 512', { compte: '411000' }],
    ['un 512 à sept chiffres', { compte: '5121000' }],
  ] as const).map(([quoi, compte]) => [`la ligne de l’ouverture, ${quoi} : aucun libellé`,
    (b: Bloc) => b.ecritureVueParLeModele(compte === undefined ? sans(dOuverture(null), 'comptes_bancaires') : dOuverture(compte), VENTES),
    vue(dOuverture({}), null, 'ouverture_eclatee')] as const),
  ...(['2026-01-02', '2026-12-31', '2026-01-01T00:00:00Z', '', 20260101] as const).map((date) => [
    `la ligne de l’ouverture datée ${String(date) || 'de rien'} : aucun libellé`,
    (b: Bloc) => b.ecritureVueParLeModele(dOuverture({ compte: '512100' }, { date }), null), vue(dOuverture({}, { date }), null)] as const),
  // Le drapeau baissé : la clé n'est pas lue, la ligne est rattachée à rien, et se tait — sans source.
  ['le drapeau baissé : la ligne lue sans sa source ni son compte, rattachée à rien',
    (b) => b.ecritureVueParLeModele(sans(sans(dOuverture({ compte: '512100' }), 'ouverture_compte_bancaire_id'), 'comptes_bancaires'), VENTES),
    vue(dOuverture({}), null, null)],
  ['une ligne d’une autre source, la clé de l’ouverture nulle : jugée comme hier',
    (b) => b.ecritureVueParLeModele({ ...dotation(), ouverture_compte_bancaire_id: null, comptes_bancaires: null }, null), vue(dotation(), 'Dotation 2026 — Bien fictif')],
]

/**
 * La ligne du solde d'ouverture d'un compte bancaire ajouté (BANQUE-NEUF-Q1 (A)), lue `SOLDE_D_OUVERTURE_PREVU` levé : sa source, sa
 * seule colonne, rien d'embarqué, sous un libellé qu'une ligne restaurée pourrait porter, qui nomme le compte (un texte libre).
 */
const duSolde = (o: Record<string, unknown> = {}) => sansPiece({
  compte_bancaire_ajoute_id: 'cb2', date: '2027-03-15', compte: '512000', sens: 'debit', montant: 1250,
  libelle: 'Solde d’ouverture du livret de Patient fictif Orvelan', ...o,
})
const NOM_DU_SOLDE = 'Solde d\'ouverture d\'un compte bancaire ajouté du 15/03/2027, 1250,00 €'
const CAS_DU_SOLDE_D_OUVERTURE: readonly (readonly [nom: string, rendu: (b: Bloc) => unknown, attendu: unknown])[] = [
  ['la ligne de banque : son genre, sa date et son montant, jamais le libellé du brouillon',
    (b) => b.ecritureVueParLeModele(duSolde(), null), vue(duSolde(), NOM_DU_SOLDE)],
  ['la contrepartie au compte de l’exploitant : le même nom',
    (b) => b.ecritureVueParLeModele(duSolde({ compte: '108000', sens: 'credit' }), null), vue(duSolde({ compte: '108000', sens: 'credit' }), NOM_DU_SOLDE)],
  ['un découvert : le montant sans signe, le sens est celui de la ligne',
    (b) => b.ecritureVueParLeModele(duSolde({ sens: 'credit', montant: 80.5 }), null),
    vue(duSolde({ sens: 'credit', montant: 80.5 }), 'Solde d\'ouverture d\'un compte bancaire ajouté du 15/03/2027, 80,50 €')],
  ['d’un dossier qui lit ses ventes : sa source', (b) => b.ecritureVueParLeModele(duSolde(), VENTES), vue(duSolde(), NOM_DU_SOLDE, 'solde_d_ouverture')],
  ['dans un dossier de santé : le même nom', (b) => b.enSante.ecritureVueParLeModele(duSolde(), VENTES), vue(duSolde(), NOM_DU_SOLDE, 'solde_d_ouverture')],
  // Le côté fermé : aucun libellé, sa source dite.
  ...([
    ['une date d’un instant', { date: '2027-03-15T00:00:00Z' }], ['une date vide', { date: '' }], ['une date nombre', { date: 20270315 }],
    ['un montant nul', { montant: 0 }], ['un montant négatif', { montant: -1250 }], ['un montant en texte', { montant: '1250' }],
    ['un montant absent', { montant: null }], ['un montant infini', { montant: Number.POSITIVE_INFINITY }],
  ] as const).map(([quoi, o]) => [`la ligne du solde d’ouverture, ${quoi} : aucun libellé`,
    (b: Bloc) => b.ecritureVueParLeModele(duSolde(o), VENTES), vue(duSolde(o), null, 'solde_d_ouverture')] as const),
  // Le drapeau baissé : la clé n'est pas lue, la ligne est rattachée à rien, et se tait — sans source.
  ['le drapeau baissé : la ligne lue sans sa source, rattachée à rien',
    (b) => b.ecritureVueParLeModele(sans(duSolde(), 'compte_bancaire_ajoute_id'), VENTES), vue(duSolde(), null, null)],
  ['une ligne d’une autre source, la clé du solde nulle : jugée comme hier',
    (b) => b.ecritureVueParLeModele({ ...dotation(), compte_bancaire_ajoute_id: null }, null), vue(dotation(), 'Dotation 2026 — Bien fictif')],
]

/**
 * La ligne d'une écriture libre de l'expert-comptable (EL6), lue avec son écriture embarquée, sous un libellé saisi qui nomme
 * quelqu'un : ni lui ni le motif ne partent ; la ligne se nomme par son numéro et sa date, sa source est « ecriture_libre ».
 */
const ECRITURE_LIBRE = { exercice: 2026, numero: 3, date: '2026-12-31' }
const deLEcritureLibre = (ecriture: unknown, o: Record<string, unknown> = {}) => sansPiece({
  ecriture_libre_id: 'el-3', ecritures_libres: ecriture, date: '2026-12-31', compte: '622600', sens: 'debit', montant: 300,
  libelle: 'Rétrocession — Patient fictif Ombreval', ...o,
})
const NOM_DE_L_ECRITURE_LIBRE = 'Écriture libre EL2026-0003 du 31/12/2026'
const CAS_DE_L_ECRITURE_LIBRE: readonly (readonly [nom: string, rendu: (b: Bloc) => unknown, attendu: unknown])[] = [
  ['le numéro : quatre chiffres', (b) => b.referenceDUneLigneLibre(2026, 3), 'EL2026-0003'],
  ['le numéro : au-delà de 9999, tous ses chiffres', (b) => b.referenceDUneLigneLibre(2027, 12345), 'EL2027-12345'],
  ['le nom : la constatation, à la date de l’écriture', (b) => b.nomDUneLigneLibre(ECRITURE_LIBRE, '2026-12-31'), NOM_DE_L_ECRITURE_LIBRE],
  ['le nom : l’extourne, à sa date', (b) => b.nomDUneLigneLibre(ECRITURE_LIBRE, '2027-01-01'), 'Extourne de l\'écriture libre EL2026-0003 au 01/01/2027'],
  ['le nom : un rang qui n’est pas un entier', (b) => b.nomDUneLigneLibre({ ...ECRITURE_LIBRE, numero: 3.5 }, '2026-12-31'), null],
  ['le nom : un rang nul', (b) => b.nomDUneLigneLibre({ ...ECRITURE_LIBRE, numero: 0 }, '2026-12-31'), null],
  ['le nom : un rang en texte', (b) => b.nomDUneLigneLibre({ ...ECRITURE_LIBRE, numero: '3' }, '2026-12-31'), null],
  ['le nom : un exercice non lu', (b) => b.nomDUneLigneLibre({ numero: 3, date: '2026-12-31' }, '2026-12-31'), null],
  ['le nom : une date d’un autre exercice', (b) => b.nomDUneLigneLibre({ ...ECRITURE_LIBRE, date: '2025-12-31' }, '2025-12-31'), null],
  ['le nom : un instant au lieu d’une date', (b) => b.nomDUneLigneLibre({ ...ECRITURE_LIBRE, date: '2026-12-31T10:00:00Z' }, '2026-12-31'), null],
  ['le nom : une ligne sans date', (b) => b.nomDUneLigneLibre(ECRITURE_LIBRE, null), null],
  ['la ligne : son nom, jamais le libellé saisi, et sa source, d’un dossier qui ne lit pas ses ventes',
    (b) => b.ecritureVueParLeModele(deLEcritureLibre(ECRITURE_LIBRE), null), vue(deLEcritureLibre(null), NOM_DE_L_ECRITURE_LIBRE, 'ecriture_libre')],
  ['la ligne, d’un dossier qui lit ses ventes : de même', (b) => b.ecritureVueParLeModele(deLEcritureLibre(ECRITURE_LIBRE), VENTES),
    vue(deLEcritureLibre(null), NOM_DE_L_ECRITURE_LIBRE, 'ecriture_libre')],
  ['la ligne de l’extourne', (b) => b.ecritureVueParLeModele(deLEcritureLibre(ECRITURE_LIBRE, { date: '2027-01-01', sens: 'credit' }), null),
    vue(deLEcritureLibre(null, { date: '2027-01-01', sens: 'credit' }), 'Extourne de l\'écriture libre EL2026-0003 au 01/01/2027', 'ecriture_libre')],
  ['une écriture que la lecture n’a pas rendue : aucun libellé, sa source', (b) => b.ecritureVueParLeModele(deLEcritureLibre(null), null),
    vue(deLEcritureLibre(null), null, 'ecriture_libre')],
  ['une écriture rendue en liste : aucun libellé', (b) => b.ecritureVueParLeModele(deLEcritureLibre([ECRITURE_LIBRE]), null), vue(deLEcritureLibre(null), null, 'ecriture_libre')],
  ['une écriture rendue avec son libellé et son motif : ni l’un ni l’autre ne part',
    (b) => b.ecritureVueParLeModele(deLEcritureLibre({ ...ECRITURE_LIBRE, libelle: 'Patient fictif Ombreval', motif: 'Patient fictif Ombreval' }), null),
    vue(deLEcritureLibre(null), NOM_DE_L_ECRITURE_LIBRE, 'ecriture_libre')],
  ['une ligne lue sans son écriture embarquée : rattachée à rien, aucun libellé', (b) => b.ecritureVueParLeModele(sans(deLEcritureLibre(ECRITURE_LIBRE), 'ecritures_libres'), null),
    vue(deLEcritureLibre(null), null)],
  ['une ligne lue sans sa clé : rattachée à rien', (b) => b.ecritureVueParLeModele(sans(deLEcritureLibre(ECRITURE_LIBRE), 'ecriture_libre_id'), null),
    vue(deLEcritureLibre(null), null)],
  ['une dotation lue sans l’écriture libre embarquée : aucun libellé non plus', (b) => b.ecritureVueParLeModele(sans(dotation(), 'ecritures_libres'), null), vue(dotation(), null)],
  ['une dotation lue sans la clé de l’écriture libre : rattachée à rien, aucun libellé', (b) => b.ecritureVueParLeModele(sans(dotation(), 'ecriture_libre_id'), null), vue(dotation(), null)],
  ['la ligne seule : le nom de son écriture', (b) => b.libelleDUneLigneLibre(deLEcritureLibre(ECRITURE_LIBRE)), NOM_DE_L_ECRITURE_LIBRE],
  ['une ligne d’une autre source n’a pas la source de l’écriture libre', (b) => b.ecritureVueParLeModele(dotation(), null), vue(dotation(), 'Dotation 2026 — Bien fictif')],
]

// PATIENT-Q3 (A), 02/12/2026 : dans un dossier de SANTÉ, une pièce « autre » se nomme par sa date et son montant, et la ligne
// d'une pièce rattachée à un crédit (ou à un débit qui rend l'argent d'un client) par le mouvement, quelle que soit la pièce.
const NOM_DE_LA_PIECE_AUTRE = 'Pièce du 15/01/2026, 120,00 €'
const autre = (o: Record<string, unknown> = {}) =>
  ligne({ libelle: 'Note d’honoraires du patient fictif', pieces: { type_piece: 'autre', date_piece: '2026-01-15', montant_ttc: 120 }, ...o })
/** La ligne d'une pièce de ce type, rapprochée d'un mouvement de ce montant, lu avec ce classement et ces lignes. */
/** La ligne, sa pièce embarquée portant la marque d'une pièce qu'un crédit paie (ASSIST3-Q1), que `lister_ecritures` pose en santé. */
const marquee = (l: Record<string, unknown>, payee: boolean) => ({ ...l, pieces: { ...(l.pieces as Record<string, unknown>), payee_par_un_credit: payee } })
const pieceSurMouvement = (type: string, montant: unknown, lu: Record<string, unknown> = DEBIT_D_UN_FOURNISSEUR) =>
  ligne({ compte: '512000', sens: montant as number > 0 ? 'debit' : 'credit', libelle: 'Note d’honoraires du patient fictif',
    ligne_bancaire_id: ID_MOUVEMENT, lignes_bancaires: { date: '2026-02-10', montant, ...lu },
    pieces: { type_piece: type, date_piece: '2026-01-15', montant_ttc: 120 } })
const CAS_DE_LA_SANTE: readonly (readonly [nom: string, rendu: (b: Bloc) => unknown, attendu: unknown])[] = [
  ['santé : le nom d’une pièce « autre »', (b) => b.nomDUnePieceAutre({ date_piece: '2026-01-15', montant_ttc: 120 }), NOM_DE_LA_PIECE_AUTRE],
  ['santé : une pièce « autre » sans date ni montant', (b) => b.nomDUnePieceAutre({ date_piece: null, montant_ttc: null }), 'Pièce sans date, sans montant'],
  ['santé : le tiers d’une pièce « autre » ne se dit pas, celui d’un achat et d’une note de frais si',
    (b) => ['autre', 'achat', 'note_frais', 'vente', null].map((t) => [b.tiersQuiSeDit(t, true), b.tiersQuiSeDit(t, false)]),
    [[false, true], [true, true], [true, true], [false, false], [false, false]]],
  ['santé : une pièce « autre » part sans tiers ni fichier, le reste à sa place',
    (b) => JSON.stringify(b.enSante.pieceVueParLeModele(piece({ type_piece: 'autre' }))), JSON.stringify(piece({ type_piece: 'autre', tiers: null, nom_fichier: null }))],
  // ASSIST3-Q1 (A) : en santé, jamais le fichier ; le tiers d'un achat ou d'une note de frais qu'aucun crédit ne paie seulement.
  ['santé : une pièce d’achat qu’aucun crédit ne paie garde son fournisseur, pas son fichier, et la marque ne part pas',
    (b) => JSON.stringify(b.enSante.pieceVueParLeModele(piece({ type_piece: 'achat', payee_par_un_credit: false }))), JSON.stringify(piece({ type_piece: 'achat', nom_fichier: null }))],
  ['santé : une note de frais qu’aucun crédit ne paie : de même',
    (b) => JSON.stringify(b.enSante.pieceVueParLeModele(piece({ type_piece: 'note_frais', payee_par_un_credit: false }))), JSON.stringify(piece({ type_piece: 'note_frais', nom_fichier: null }))],
  ['santé : une pièce d’achat qu’un crédit paie : ni tiers ni fichier',
    (b) => JSON.stringify(b.enSante.pieceVueParLeModele(piece({ type_piece: 'achat', payee_par_un_credit: true }))), JSON.stringify(piece({ type_piece: 'achat', tiers: null, nom_fichier: null }))],
  ['santé : une pièce d’achat sans marque, le côté fermé : ni tiers ni fichier',
    (b) => JSON.stringify(b.enSante.pieceVueParLeModele(piece({ type_piece: 'achat' }))), JSON.stringify(piece({ type_piece: 'achat', tiers: null, nom_fichier: null }))],
  ['santé : une marque qui n’est pas un booléen faux, le côté fermé',
    (b) => [undefined, null, 0, 'false', true].map((m) => b.tiersDeLaPieceSeDit({ type_piece: 'achat', payee_par_un_credit: m }, true)), [false, false, false, false, false]],
  ['tiersDeLaPieceSeDit : hors santé, la marque ne compte pas', (b) => [true, false, undefined].map((m) => b.tiersDeLaPieceSeDit({ type_piece: 'achat', payee_par_un_credit: m }, false)), [true, true, true]],
  ['pieceMarquee : hors santé, rien n’est posé — la même pièce', (b) => { const p = piece({}); return b.pieceMarquee(p, ID_PIECE, null) === p }, true],
  ['pieceMarquee : en santé, payée ou non, et un identifiant illisible payé',
    (b) => [ID_PIECE, 'autre-id', null, 42].map((id) => b.pieceMarquee({ type_piece: 'achat' }, id, new Set([ID_PIECE])).payee_par_un_credit), [true, false, true, true]],
  ['ligneMarquee : la pièce embarquée marquée par piece_id', (b) => JSON.stringify(b.ligneMarquee(achat(), new Set([ID_PIECE]))), JSON.stringify(marquee(achat(), true))],
  ['ligneMarquee : une autre pièce, non payée', (b) => JSON.stringify(b.ligneMarquee(achat(), new Set(['x']))), JSON.stringify(marquee(achat(), false))],
  ['ligneMarquee : hors santé, ou sans pièce embarquée, la même ligne',
    (b) => { const a = achat(); const d = debit(); return [b.ligneMarquee(a, null) === a, b.ligneMarquee(d, new Set([ID_PIECE])) === d] }, [true, true]],
  ['hors santé : une marque posée ne part pas', (b) => JSON.stringify(b.pieceVueParLeModele(piece({ type_piece: 'achat', payee_par_un_credit: false }))), JSON.stringify(piece({ type_piece: 'achat' }))],
  ['santé : une pièce de vente, comme hors santé', (b) => JSON.stringify(b.enSante.pieceVueParLeModele(piece({}))), JSON.stringify(piece({ tiers: null, nom_fichier: null }))],
  ['santé : la ligne d’une pièce « autre » sans mouvement : son nom', (b) => b.enSante.ecritureVueParLeModele(autre(), null), vue(autre(), NOM_DE_LA_PIECE_AUTRE)],
  ['hors santé : la ligne d’une pièce « autre » garde son libellé', (b) => b.ecritureVueParLeModele(autre(), null), vue(autre(), 'Note d’honoraires du patient fictif')],
  ['santé : la ligne d’une pièce d’achat qu’aucun crédit ne paie, sans mouvement, garde son libellé', (b) => b.enSante.ecritureVueParLeModele(marquee(achat(), false), null), vue(achat(), 'Fournisseur fictif')],
  ['santé : la ligne de charge d’une pièce d’achat qu’un crédit paie : le nom de la pièce (ASSIST3-Q1)', (b) => b.enSante.ecritureVueParLeModele(marquee(achat(), true), null), vue(achat(), NOM_DE_LA_PIECE_AUTRE)],
  ['santé : la ligne d’une pièce d’achat sans marque, le côté fermé : le nom de la pièce', (b) => b.enSante.ecritureVueParLeModele(achat(), null), vue(achat(), NOM_DE_LA_PIECE_AUTRE)],
  ['santé : la ligne d’une note de frais qu’un crédit paie : le nom de la pièce',
    (b) => b.enSante.ecritureVueParLeModele(marquee(achat({ pieces: { type_piece: 'note_frais', date_piece: '2026-01-15', montant_ttc: 120 } }), true), null), vue(achat(), NOM_DE_LA_PIECE_AUTRE)],
  ['santé : la ligne d’une pièce d’un type inconnu, même qu’un crédit paie : aucun libellé',
    (b) => b.enSante.ecritureVueParLeModele(marquee(achat({ pieces: { type_piece: 'devis', date_piece: '2026-01-15', montant_ttc: 120 } }), true), null), vue(achat(), null)],
  ['hors santé : la ligne d’une pièce d’achat marquée garde son libellé', (b) => b.ecritureVueParLeModele(marquee(achat(), true), null), vue(achat(), 'Fournisseur fictif')],
  ['santé : une note d’honoraires classée « achat » rapprochée d’un CRÉDIT : le nom du crédit',
    (b) => b.enSante.ecritureVueParLeModele(pieceSurMouvement('achat', 300), null), vue(pieceSurMouvement('achat', 300), NOM_DU_CREDIT)],
  ['hors santé : la même ligne garde le libellé du brouillon (le comportement d’hier)',
    (b) => b.ecritureVueParLeModele(pieceSurMouvement('achat', 300), null), vue(pieceSurMouvement('achat', 300), 'Note d’honoraires du patient fictif')],
  ['santé : une pièce « autre » sur un crédit : le nom du crédit', (b) => b.enSante.ecritureVueParLeModele(pieceSurMouvement('autre', 300), null), vue(pieceSurMouvement('autre', 300), NOM_DU_CREDIT)],
  ['santé : une pièce de vente sur un crédit : le nom du crédit, plus celui de la pièce',
    (b) => b.enSante.ecritureVueParLeModele(pieceSurMouvement('vente', 300), null), vue(pieceSurMouvement('vente', 300), NOM_DU_CREDIT)],
  ['santé : la source reste la pièce, d’un dossier qui lit ses ventes',
    (b) => b.enSante.libelleEtSource(pieceSurMouvement('achat', 300), { factures: new Map(), encaissements: new Map(), classes: new Set() }),
    { libelle: NOM_DU_CREDIT, source: 'piece' }],
  ['santé : une pièce d’achat sur le débit d’un fournisseur garde son libellé',
    (b) => b.enSante.ecritureVueParLeModele(marquee(pieceSurMouvement('achat', -45), false), null), vue(pieceSurMouvement('achat', -45), 'Note d’honoraires du patient fictif')],
  ['santé : une note de frais sur un débit libre garde son libellé',
    (b) => b.enSante.ecritureVueParLeModele(marquee(pieceSurMouvement('note_frais', -45), false), null), vue(pieceSurMouvement('note_frais', -45), 'Note d’honoraires du patient fictif')],
  // ASSIST3-Q3 (A) : en santé, un débit libre sans pièce d'achat ni note de frais se nomme par sa date et son montant.
  ['santé : une pièce « autre » sur un débit libre : le nom du débit (ASSIST3-Q3)',
    (b) => b.enSante.ecritureVueParLeModele(pieceSurMouvement('autre', -45), null), vue(pieceSurMouvement('autre', -45), NOM_DU_DEBIT)],
  ['santé : une pièce de vente sur un débit libre : le nom du débit',
    (b) => b.enSante.ecritureVueParLeModele(pieceSurMouvement('vente', -45), null), vue(pieceSurMouvement('vente', -45), NOM_DU_DEBIT)],
  ['santé : une pièce non lue sur un débit libre : le nom du débit',
    (b) => b.enSante.ecritureVueParLeModele(ligne({ ...pieceSurMouvement('achat', -45), pieces: null }), null), vue(pieceSurMouvement('achat', -45), NOM_DU_DEBIT)],
  ['santé : la ligne d’un débit libre sans pièce : le nom du débit', (b) => b.enSante.ecritureVueParLeModele(debit(), null), vue(debit(), NOM_DU_DEBIT)],
  ['hors santé : la ligne d’un débit libre sans pièce garde son libellé (VF9CQ1B)', (b) => b.ecritureVueParLeModele(debit(), null), vue(debit(), 'CB FOURNITURES FICTIVES')],
  ['nomDUnDebitLibre : un crédit, un débit d’un client, un mouvement non lu — aucun nom',
    (b) => [duMouvement(300), debitLu(surLesLignes(...lignesDuMouvement('706000', '512000'))), duMouvement(-45, {}, { ...DEBIT_D_UN_FOURNISSEUR }), sansPiece({ ligne_bancaire_id: ID_MOUVEMENT, lignes_bancaires: null })]
      .map((l) => b.nomDUnDebitLibre(l)), [null, null, NOM_DU_DEBIT, null]],
  ['santé : une pièce d’achat sur un débit qui rend l’argent d’un client : le nom du débit',
    (b) => b.enSante.ecritureVueParLeModele(pieceSurMouvement('achat', -45, surLesLignes(...lignesDuMouvement('706000', '512000'))), null),
    vue(pieceSurMouvement('achat', -45), NOM_DU_DEBIT)],
  ['santé : un mouvement que la lecture n’a pas rendu : aucun libellé, quelle que soit la pièce',
    (b) => b.enSante.ecritureVueParLeModele(ligne({ ...achat(), ligne_bancaire_id: ID_MOUVEMENT, lignes_bancaires: null }), null), vue(achat(), null)],
  ['santé : un mouvement au montant nul : aucun libellé',
    (b) => b.enSante.ecritureVueParLeModele(pieceSurMouvement('achat', 0), null), vue(pieceSurMouvement('achat', 0), null)],
  ['santé : la ligne d’un crédit sans pièce, comme hors santé',
    (b) => b.enSante.ecritureVueParLeModele(duMouvement(300), null), vue(duMouvement(300), NOM_DU_CREDIT)],
  ['la marque d’un débit libre ne ressemble à aucun nom composé', (b) => /^_/.test(b.DEBIT_LIBRE), true],
]

// SECU5-Q1 (B), 02/12/2026 : la recherche par tiers de `lister_pieces` — en santé, les seuls types dont le tiers se dit, et la
// phrase qui le dit ; partout, le mot cherché tel quel, ses caractères génériques échappés, « * » refusé.
const CAS_DE_LA_RECHERCHE: readonly (readonly [nom: string, rendu: (b: Bloc) => unknown, attendu: unknown])[] = [
  ['recherche par tiers : en santé, l’achat et la note de frais seuls', (b) => b.typesDeLaRechercheParTiers(true), ['achat', 'note_frais']],
  ['recherche par tiers : hors santé, aucun filtre de type', (b) => b.typesDeLaRechercheParTiers(false), null],
  ['recherche par tiers : en santé, les types cherchés sont ceux dont le tiers se dit',
    (b) => (b.typesDeLaRechercheParTiers(true) ?? []).every((t) => b.tiersQuiSeDit(t, true)) && b.TYPES_DONT_LE_TIERS_SE_DIT.filter((t) => b.tiersQuiSeDit(t, true)).length === 2, true],
  ['recherche par tiers : la phrase nomme les deux types cherchés et ceux qui ne le sont pas',
    (b) => ['pièces d\'achat et les notes de frais', 'pièce de vente ou « autre »', 'ni cherchée ni comptée', 'qu\'un crédit paie'].every((m) => b.RECHERCHE_PAR_TIERS_EN_SANTE.includes(m)), true],
  ['recherche par tiers : un mot ordinaire, une sous-chaîne', (b) => b.motifDeLaRechercheParTiers('Dupont'), '%Dupont%'],
  ['recherche par tiers : « % » littéral', (b) => b.motifDeLaRechercheParTiers('50%'), '%50\\%%'],
  ['recherche par tiers : « _ » littéral', (b) => b.motifDeLaRechercheParTiers('a_b'), '%a\\_b%'],
  ['recherche par tiers : la barre oblique inverse littérale', (b) => b.motifDeLaRechercheParTiers('a\\b'), '%a\\\\b%'],
  ['recherche par tiers : chaque caractère générique, pas le premier seul', (b) => b.motifDeLaRechercheParTiers('%_%_'), '%\\%\\_\\%\\_%'],
  ['recherche par tiers : « * », que PostgREST lit « % », refusé', (b) => b.motifDeLaRechercheParTiers('Du*'), null],
]

const CAS: readonly (readonly [nom: string, rendu: (b: Bloc) => unknown, attendu: unknown])[] = [
  // Le nom d'une pièce de vente : sa date, son montant TTC.
  ['le nom : une date et un montant', (b) => b.nomDUnePieceDeVente({ date_piece: '2026-01-15', montant_ttc: 120 }), 'Pièce de vente du 15/01/2026, 120,00 €'],
  ['le nom : des centimes, sans séparateur de milliers', (b) => b.nomDUnePieceDeVente({ date_piece: '2026-12-31', montant_ttc: 1234.5 }), 'Pièce de vente du 31/12/2026, 1234,50 €'],
  ['le nom : un avoir', (b) => b.nomDUnePieceDeVente({ date_piece: '2026-02-20', montant_ttc: -50 }), 'Pièce de vente du 20/02/2026, -50,00 €'],
  ['le nom : zéro', (b) => b.nomDUnePieceDeVente({ date_piece: '2026-02-20', montant_ttc: 0 }), 'Pièce de vente du 20/02/2026, 0,00 €'],
  ['le nom : sans date', (b) => b.nomDUnePieceDeVente({ date_piece: null, montant_ttc: 120 }), 'Pièce de vente sans date, 120,00 €'],
  ['le nom : une date mal formée', (b) => b.nomDUnePieceDeVente({ date_piece: '2026-1-5', montant_ttc: 120 }), 'Pièce de vente sans date, 120,00 €'],
  ['le nom : un instant au lieu d’une date', (b) => b.nomDUnePieceDeVente({ date_piece: '2026-01-15T10:00:00Z', montant_ttc: 120 }), 'Pièce de vente sans date, 120,00 €'],
  ['le nom : sans montant', (b) => b.nomDUnePieceDeVente({ date_piece: '2026-01-15', montant_ttc: null }), 'Pièce de vente du 15/01/2026, sans montant'],
  ['le nom : un montant qui n’est pas un nombre', (b) => b.nomDUnePieceDeVente({ date_piece: '2026-01-15', montant_ttc: Number.NaN }), 'Pièce de vente du 15/01/2026, sans montant'],
  ['le nom : un montant en texte', (b) => b.nomDUnePieceDeVente({ date_piece: '2026-01-15', montant_ttc: '120' }), 'Pièce de vente du 15/01/2026, sans montant'],
  // Le nom d'un crédit du relevé : la date et le montant du mouvement (VF9CQ1-Q1).
  ['le nom d’un crédit : une date et un montant', (b) => b.nomDUnCreditDuReleve({ date: '2026-01-15', montant: 120 }), 'Crédit du relevé du 15/01/2026, 120,00 €'],
  ['le nom d’un crédit : des centimes, sans séparateur de milliers', (b) => b.nomDUnCreditDuReleve({ date: '2026-12-31', montant: 1234.5 }), 'Crédit du relevé du 31/12/2026, 1234,50 €'],
  ['le nom d’un crédit : sans date', (b) => b.nomDUnCreditDuReleve({ date: null, montant: 120 }), 'Crédit du relevé sans date, 120,00 €'],
  ['le nom d’un crédit : une date mal formée', (b) => b.nomDUnCreditDuReleve({ date: '2026-1-5', montant: 120 }), 'Crédit du relevé sans date, 120,00 €'],
  ['le nom d’un crédit : un instant au lieu d’une date', (b) => b.nomDUnCreditDuReleve({ date: '2026-01-15T10:00:00Z', montant: 120 }), 'Crédit du relevé sans date, 120,00 €'],
  // Une pièce, telle que `lister_pieces` la rend.
  ['une pièce de vente : ni tiers ni fichier, le reste à sa place',
    (b) => JSON.stringify(b.pieceVueParLeModele(piece({}))), JSON.stringify(piece({ tiers: null, nom_fichier: null }))],
  ['une pièce de vente à valider, sans tiers lu : null quand même', (b) => JSON.stringify(b.pieceVueParLeModele(piece({ statut: 'a_valider', tiers: null }))),
    JSON.stringify(piece({ statut: 'a_valider', tiers: null, nom_fichier: null }))],
  ['une pièce d’achat : telle quelle', (b) => JSON.stringify(b.pieceVueParLeModele(piece({ type_piece: 'achat' }))), JSON.stringify(piece({ type_piece: 'achat' }))],
  ['une note de frais : telle quelle', (b) => JSON.stringify(b.pieceVueParLeModele(piece({ type_piece: 'note_frais' }))), JSON.stringify(piece({ type_piece: 'note_frais' }))],
  ['une pièce « autre » : telle quelle', (b) => JSON.stringify(b.pieceVueParLeModele(piece({ type_piece: 'autre' }))), JSON.stringify(piece({ type_piece: 'autre' }))],
  ['un type que la base n’a pas : le côté fermé', (b) => JSON.stringify(b.pieceVueParLeModele(piece({ type_piece: 'avoir_client' }))),
    JSON.stringify(piece({ type_piece: 'avoir_client', tiers: null, nom_fichier: null }))],
  ['un type non lu : le côté fermé', (b) => JSON.stringify(b.pieceVueParLeModele(piece({ type_piece: null }))), JSON.stringify(piece({ type_piece: null, tiers: null, nom_fichier: null }))],
  // La ligne d'une pièce, telle que `lister_ecritures` la rend (VF9C-Q1) : sa source est la pièce, même sur un crédit.
  ['la ligne d’une pièce de vente : son nom, sans la pièce lue', (b) => b.ecritureVueParLeModele(ligne({}), null), vue(ligne({}), NOM_DE_LA_PIECE)],
  ['la ligne d’une pièce de vente sans date ni montant', (b) => b.ecritureVueParLeModele(ligne({ pieces: { type_piece: 'vente', date_piece: null, montant_ttc: null } }), null),
    vue(ligne({}), 'Pièce de vente sans date, sans montant')],
  ['la ligne d’une pièce d’achat : son libellé, sans la pièce lue', (b) => b.ecritureVueParLeModele(achat(), null), vue(achat(), 'Fournisseur fictif')],
  ['la ligne d’une note de frais : son libellé',
    (b) => b.ecritureVueParLeModele(ligne({ libelle: 'Restaurant fictif', pieces: { type_piece: 'note_frais', date_piece: null, montant_ttc: 9 } }), null),
    vue(ligne({}), 'Restaurant fictif')],
  ['la ligne d’une pièce « autre » : son libellé',
    (b) => b.ecritureVueParLeModele(ligne({ libelle: 'Organisme fictif', pieces: { type_piece: 'autre', date_piece: null, montant_ttc: 0 } }), null),
    vue(ligne({}), 'Organisme fictif')],
  ['une ligne qui cite une pièce que la lecture n’a pas rendue : aucun libellé', (b) => b.ecritureVueParLeModele(ligne({ pieces: null }), null), vue(ligne({}), null)],
  ['la ligne d’une pièce d’un type inconnu : aucun libellé',
    (b) => b.ecritureVueParLeModele(ligne({ pieces: { type_piece: 'avoir_client', date_piece: null, montant_ttc: 1 } }), null), vue(ligne({}), null)],
  ['la ligne d’une pièce rendue sous une forme inattendue (une liste) : aucun libellé',
    (b) => b.ecritureVueParLeModele(ligne({ pieces: [{ type_piece: 'achat' }] }), null), vue(ligne({}), null)],
  ['la ligne de banque d’une pièce de vente, sur un crédit : le nom de la pièce, pas celui du crédit',
    (b) => b.ecritureVueParLeModele(ligne({ compte: '512000', sens: 'debit', ligne_bancaire_id: ID_MOUVEMENT, lignes_bancaires: { date: '2026-02-10', montant: 300 } }), null),
    vue(ligne({ compte: '512000', sens: 'debit' }), NOM_DE_LA_PIECE)],
  ['la ligne de banque d’une pièce d’achat, sur un crédit (un avoir remboursé) : son fournisseur',
    (b) => b.ecritureVueParLeModele(achat({ compte: '512000', sens: 'debit', ligne_bancaire_id: ID_MOUVEMENT, lignes_bancaires: { date: '2026-02-10', montant: 300 } }), null),
    vue(achat({ compte: '512000', sens: 'debit' }), 'Fournisseur fictif')],
  // La ligne d'un mouvement du relevé (VF9CQ1-Q1) : le crédit se juge sur le mouvement, jamais sur le sens de la ligne.
  ['la ligne d’un crédit : son nom — la date et le montant du mouvement, pas ceux de la ligne',
    (b) => b.ecritureVueParLeModele(duMouvement(300, { date: '2026-02-11', montant: 290, libelle: 'VIR M FICTIF' }), null),
    vue(duMouvement(300, { date: '2026-02-11', montant: 290 }), NOM_DU_CREDIT)],
  ['la ligne de banque d’un crédit, au débit : le même nom',
    (b) => b.ecritureVueParLeModele(duMouvement(300, { compte: '512000', sens: 'debit', montant: 300, libelle: 'VIR M FICTIF' }), null),
    vue(duMouvement(300, { compte: '512000', sens: 'debit', montant: 300 }), NOM_DU_CREDIT)],
  ['la ligne d’un débit : son libellé, au caractère près',
    (b) => b.ecritureVueParLeModele(duMouvement(-45, { compte: '606000', sens: 'debit', montant: 45, libelle: '  CB FOURNITURES\tFICTIVES  ' }), null),
    vue(debit(), '  CB FOURNITURES\tFICTIVES  ')],
  ['la ligne de banque d’un débit, au crédit : son libellé',
    (b) => b.ecritureVueParLeModele(duMouvement(-45, { compte: '512000', sens: 'credit', montant: 45, libelle: 'CB FOURNITURES FICTIVES' }), null),
    vue(duMouvement(-45, { compte: '512000', sens: 'credit', montant: 45 }), 'CB FOURNITURES FICTIVES')],
  ['la ligne d’un débit dont le libellé n’est pas un texte : aucun libellé', (b) => b.ecritureVueParLeModele(duMouvement(-45, { libelle: 45 }), null), vue(duMouvement(-45), null)],
  ['la ligne restée d’une pièce supprimée, sur un crédit : le nom du crédit, jamais le client resté au brouillon',
    (b) => b.ecritureVueParLeModele(duMouvement(300, { compte: '512000', sens: 'debit', montant: 300, libelle: 'Client fictif' }), null),
    vue(duMouvement(300, { compte: '512000', sens: 'debit', montant: 300 }), NOM_DU_CREDIT)],
  ['un crédit lu sans sa date : « sans date »', (b) => b.ecritureVueParLeModele(sansPiece({ ligne_bancaire_id: ID_MOUVEMENT, lignes_bancaires: { montant: 300 } }), null),
    vue(sansPiece({}), 'Crédit du relevé sans date, 300,00 €')],
  // Le côté fermé : un mouvement dont le sens ne se lit pas ne donne aucun libellé.
  ['un mouvement que la lecture n’a pas rendu : aucun libellé', (b) => b.ecritureVueParLeModele(sansPiece({ ligne_bancaire_id: ID_MOUVEMENT, libelle: 'VIR M FICTIF' }), null),
    vue(sansPiece({}), null)],
  ['un mouvement de zéro euro : aucun libellé', (b) => b.ecritureVueParLeModele(duMouvement(0, { libelle: 'VIR M FICTIF' }), null), vue(duMouvement(0), null)],
  ['un mouvement au montant en texte : aucun libellé', (b) => b.ecritureVueParLeModele(duMouvement('300', { libelle: 'VIR M FICTIF' }), null), vue(duMouvement(0), null)],
  ['un mouvement au montant qui n’est pas un nombre : aucun libellé', (b) => b.ecritureVueParLeModele(duMouvement(Number.NaN, { libelle: 'VIR M FICTIF' }), null), vue(duMouvement(0), null)],
  ['un mouvement au montant infini : aucun libellé', (b) => b.ecritureVueParLeModele(duMouvement(Number.NEGATIVE_INFINITY, { libelle: 'VIR M FICTIF' }), null), vue(duMouvement(0), null)],
  ['un mouvement lu sans son montant : aucun libellé',
    (b) => b.ecritureVueParLeModele(sansPiece({ ligne_bancaire_id: ID_MOUVEMENT, lignes_bancaires: { date: '2026-02-10' }, libelle: 'VIR M FICTIF' }), null), vue(sansPiece({}), null)],
  ['un mouvement rendu sous une forme inattendue (une liste) : aucun libellé',
    (b) => b.ecritureVueParLeModele(sansPiece({ ligne_bancaire_id: ID_MOUVEMENT, lignes_bancaires: [{ date: '2026-02-10', montant: -45 }], libelle: 'CB FICTIVE' }), null), vue(sansPiece({}), null)],
  // Une écriture que l'application compose sans pièce ni mouvement garde son libellé ; une ligne rattachée à rien n'en a aucun (VF9CQ1-Q2).
  ['la ligne d’une dotation : son libellé', (b) => b.ecritureVueParLeModele(dotation(), null), vue(dotation(), 'Dotation 2026 — Bien fictif')],
  ['la ligne d’un forfait kilométrique : son libellé', (b) => b.ecritureVueParLeModele(sansPiece({ vehicule_id: 'v1', libelle: 'Indemnités kilométriques 2026 — Voiture 5 CV' }), null),
    vue(sansPiece({}), 'Indemnités kilométriques 2026 — Voiture 5 CV')],
  ['la ligne d’une liquidation de TVA : son libellé', (b) => b.ecritureVueParLeModele(sansPiece({ declaration_tva_id: 'd1', libelle: 'CA3 1er trimestre 2026' }), null),
    vue(sansPiece({}), 'CA3 1er trimestre 2026')],
  ['la ligne d’une cotisation payée depuis le compte personnel : son libellé',
    (b) => b.ecritureVueParLeModele(sansPiece({ cotisation_id: 'c1', libelle: 'Cotisation, échéance du 15/02/2026, payée depuis le compte personnel' }), null),
    vue(sansPiece({}), 'Cotisation, échéance du 15/02/2026, payée depuis le compte personnel')],
  ['une ligne rattachée à rien, restée d’une pièce supprimée : aucun libellé', (b) => b.ecritureVueParLeModele(sansPiece({ libelle: 'Client fictif' }), null), vue(sansPiece({}), null)],
  // Le côté fermé : une ligne lue sans l'un de ses rattachements, sans sa pièce ou sans son mouvement, n'a aucun libellé —
  // chaque fois sur une ligne qui en aurait un, sans la garde.
  ...['piece_id', 'ligne_bancaire_id', 'facture_id', 'encaissement_id', 'immobilisation_id', 'vehicule_id', 'declaration_tva_id', 'cotisation_id', 'operation_caisse_id'].map((c) => {
    const lue = sans(c === 'ligne_bancaire_id' ? dotation() : debit(), c)
    return [`une ligne lue sans sa colonne ${c} : aucun libellé`, (b: Bloc) => b.ecritureVueParLeModele(lue, null), vue(lue, null)] as const
  }),
  ['la ligne d’un débit lue sans sa pièce embarquée : aucun libellé', (b) => b.ecritureVueParLeModele(sans(debit(), 'pieces'), null), vue(debit(), null)],
  ['la ligne d’une pièce d’achat lue sans son mouvement embarqué : aucun libellé', (b) => b.ecritureVueParLeModele(sans(achat(), 'lignes_bancaires'), null), vue(achat(), null)],
  ['ce qui sort est écrit : aucune autre colonne de la ligne lue ne part',
    (b) => b.ecritureVueParLeModele(ligne({ id: 'x1', statut: 'validee', piece_ref: 'facture Client fictif.pdf', comp_aux_lib: 'Client fictif' }), null), vue(ligne({}), NOM_DE_LA_PIECE)],
  // Les ventes facturées (VF9c) : d'un dossier qui ne les lit pas, aucun libellé ni source ; d'un dossier qui les lit, leur
  // numéro et leur source, dans l'ordre des rattachements.
  ['d’un dossier qui ne lit pas ses ventes, la ligne d’une facture : aucun libellé, aucune source',
    (b) => b.ecritureVueParLeModele(sansPiece({ facture_id: 'f1', libelle: 'Facture F-1 — Client fictif' }), null), vue(sansPiece({}), null)],
  ['d’un dossier qui ne lit pas ses ventes, la ligne d’un encaissement : aucun libellé',
    (b) => b.ecritureVueParLeModele(sansPiece({ encaissement_id: 'e1', libelle: 'Encaissement, facture F-1 — Client fictif' }), null), vue(sansPiece({}), null)],
  ['la ligne d’une facture : son numéro, sa source', (b) => b.ecritureVueParLeModele(sansPiece({ facture_id: 'f1', libelle: 'Facture F-1 — Client fictif' }), VENTES),
    vue(sansPiece({}), 'Facture F-1', 'facture')],
  ['la ligne d’un avoir sans numéro', (b) => b.ecritureVueParLeModele(sansPiece({ facture_id: 'a1', libelle: 'Avoir — Client fictif' }), VENTES), vue(sansPiece({}), 'Avoir sans numéro', 'avoir')],
  ['une facture que la lecture n’a pas rendue : aucun libellé', (b) => b.ecritureVueParLeModele(sansPiece({ facture_id: 'f404', libelle: 'Facture F-404 — Client fictif' }), VENTES),
    vue(sansPiece({}), null, 'facture')],
  ['la ligne d’un encaissement : son numéro, sa source', (b) => b.ecritureVueParLeModele(sansPiece({ encaissement_id: 'e1', libelle: 'Encaissement — Client fictif' }), VENTES),
    vue(sansPiece({}), 'Encaissement, facture F-1', 'encaissement')],
  ['la ligne d’une contre-passation', (b) => b.ecritureVueParLeModele(sansPiece({ encaissement_id: 'c1', libelle: 'Contre-passation — Client fictif' }), VENTES),
    vue(sansPiece({}), 'Contre-passation, facture F-1', 'encaissement')],
  ['un encaissement dont la facture n’est pas rendue : aucun libellé', (b) => b.ecritureVueParLeModele(sansPiece({ encaissement_id: 'e9', libelle: 'Client fictif' }), VENTES),
    vue(sansPiece({}), null, 'encaissement')],
  ['un encaissement que la lecture n’a pas rendu : aucun libellé', (b) => b.ecritureVueParLeModele(sansPiece({ encaissement_id: 'e404', libelle: 'Client fictif' }), VENTES),
    vue(sansPiece({}), null, 'encaissement')],
  ['la ligne d’une facture sur un crédit : son numéro — la facture avant le mouvement',
    (b) => b.ecritureVueParLeModele(duMouvement(300, { facture_id: 'f1', libelle: 'Facture F-1 — Client fictif' }), VENTES), vue(sansPiece({}), 'Facture F-1', 'facture')],
  ['la ligne d’un encaissement sur un crédit classé : son numéro — l’encaissement avant le mouvement',
    (b) => b.ecritureVueParLeModele(sansPiece({ encaissement_id: 'e1', ligne_bancaire_id: ID_CLASSE, lignes_bancaires: { date: '2026-02-10', montant: 300 }, libelle: 'Client fictif' }), VENTES),
    vue(sansPiece({}), 'Encaissement, facture F-1', 'encaissement')],
  ['la ligne d’un crédit que ses encaissements classent : son nom, sa source',
    (b) => b.ecritureVueParLeModele(sansPiece({ ligne_bancaire_id: ID_CLASSE, lignes_bancaires: { date: '2026-02-10', montant: 300 }, libelle: 'VIR M FICTIF' }), VENTES),
    vue(sansPiece({}), NOM_DU_CREDIT, 'mouvement_d_encaissements')],
  // Adapté à VF9CQ1B : un débit que ses contre-passations classent défait l'argent d'un client, et se nomme.
  ['la ligne d’un débit que ses contre-passations classent : son nom, sa source',
    (b) => b.ecritureVueParLeModele(sansPiece({ ligne_bancaire_id: ID_CLASSE, lignes_bancaires: { date: '2026-02-10', montant: -20, encaissements_de_factures: true, ecritures_brouillon: lignesDuMouvement('511200', '512000') }, libelle: 'REJET VIR FICTIF' }), VENTES),
    vue(sansPiece({}), 'Débit du relevé du 10/02/2026, 20,00 €', 'mouvement_d_encaissements')],
  ['la ligne d’un crédit que ses encaissements ne classent pas, d’un dossier qui lit ses ventes : son nom, aucune source',
    (b) => b.ecritureVueParLeModele(duMouvement(300, { libelle: 'VIR M FICTIF' }), VENTES), vue(sansPiece({}), NOM_DU_CREDIT, null)],
  ['la ligne d’une pièce, d’un dossier qui lit ses ventes : son nom, sa source', (b) => b.ecritureVueParLeModele(ligne({}), VENTES), vue(ligne({}), NOM_DE_LA_PIECE, 'piece')],
  ['une dotation, d’un dossier qui lit ses ventes : son libellé, aucune source', (b) => b.ecritureVueParLeModele(dotation(), VENTES), vue(dotation(), 'Dotation 2026 — Bien fictif', null)],
  ['une ligne rattachée à rien, d’un dossier qui lit ses ventes : ni libellé ni source', (b) => b.ecritureVueParLeModele(sansPiece({ libelle: 'Client fictif' }), VENTES),
    vue(sansPiece({}), null, null)],
  ['une ligne lue sans un de ses rattachements, d’un dossier qui lit ses ventes : ni libellé ni source',
    (b) => b.ecritureVueParLeModele(sans(sansPiece({ facture_id: 'f1' }), 'cotisation_id'), VENTES), vue(sansPiece({}), null, null)],
  // La caisse (ligne 26.6, étape C5) : la ligne d'une opération de caisse se nomme par son genre, sa date et son montant
  // sans signe, jamais par le libellé du brouillon — ni le nom que la base compose (le libellé de la catégorie, un texte du
  // cabinet), ni celui qu'une ligne restaurée porterait. Sa source : « caisse ».
  ...CAS_DE_LA_CAISSE,
  // VF9CQ1B : le nom d'un débit qui rend ou défait l'argent d'un client — la date et le montant du mouvement, sans signe.
  ['le nom d’un débit : une date et un montant, sans signe', (b) => b.nomDUnDebitDuReleve({ date: '2026-01-15', montant: -45 }), 'Débit du relevé du 15/01/2026, 45,00 €'],
  ['le nom d’un débit : des centimes, sans séparateur de milliers', (b) => b.nomDUnDebitDuReleve({ date: '2026-12-31', montant: -1234.5 }), 'Débit du relevé du 31/12/2026, 1234,50 €'],
  ['le nom d’un débit : sans date', (b) => b.nomDUnDebitDuReleve({ date: null, montant: -45 }), 'Débit du relevé sans date, 45,00 €'],
  ['le nom d’un débit : une date mal formée', (b) => b.nomDUnDebitDuReleve({ date: '2026-1-5', montant: -45 }), 'Débit du relevé sans date, 45,00 €'],
  ['le nom d’un débit : un instant au lieu d’une date', (b) => b.nomDUnDebitDuReleve({ date: '2026-01-15T10:00:00Z', montant: -45 }), 'Débit du relevé sans date, 45,00 €'],
  // Ce que la base a écrit du débit le reconnaît : une ligne propre sur un produit ou un client, ou son classement par ses
  // contre-passations ; chaque ligne qui tient le libellé de la banque se nomme alors, celle de la banque comme les autres.
  ['un débit affecté à un produit (un trop-perçu remboursé) : la ligne de la banque se nomme',
    (b) => b.ecritureVueParLeModele(debitLu(surLesLignes(...lignesDuMouvement('706000', '512000'))), null), vue(debitLu({}), NOM_DU_DEBIT)],
  ['un débit affecté à un produit : la ligne du produit se nomme aussi',
    (b) => b.ecritureVueParLeModele(debitLu(surLesLignes(...lignesDuMouvement('706000', '512000')), { compte: '706000', sens: 'debit' }), null),
    vue(debitLu({}, { compte: '706000', sens: 'debit' }), NOM_DU_DEBIT)],
  ['un débit ventilé en partie sur un produit : sa ligne de charge se nomme aussi',
    (b) => b.ecritureVueParLeModele(debitLu(surLesLignes(...lignesDuMouvement('627000', '709000', '512000')), { compte: '627000', sens: 'debit', montant: 2 }), null),
    vue(debitLu({}, { compte: '627000', sens: 'debit', montant: 2 }), NOM_DU_DEBIT)],
  ['un débit dont une ligne propre est sur un client (411, en engagement) : se nomme',
    (b) => b.ecritureVueParLeModele(debitLu(surLesLignes(...lignesDuMouvement('411000', '512000'))), null), vue(debitLu({}), NOM_DU_DEBIT)],
  ['un débit dont une ligne propre est sur un client créditeur (419) : se nomme',
    (b) => b.ecritureVueParLeModele(debitLu(surLesLignes(...lignesDuMouvement('419100', '512000'))), null), vue(debitLu({}), NOM_DU_DEBIT)],
  ['un débit que ses contre-passations classent, d’un dossier qui ne lit pas ses ventes : se nomme, sans source',
    (b) => b.ecritureVueParLeModele(debitLu({ encaissements_de_factures: true, ecritures_brouillon: lignesDuMouvement('511200', '512000') }), null), vue(debitLu({}), NOM_DU_DEBIT)],
  ['un débit d’un fournisseur (pièce supprimée, en engagement : 401) : son libellé',
    (b) => b.ecritureVueParLeModele(debitLu(surLesLignes(...lignesDuMouvement('401000', '512000'))), null), vue(debitLu({}), LIBELLE_DU_DEBIT)],
  ['un virement personnel au débit (108) : son libellé',
    (b) => b.ecritureVueParLeModele(debitLu(surLesLignes(...lignesDuMouvement('108000', '512000'))), null), vue(debitLu({}), LIBELLE_DU_DEBIT)],
  ['une échéance d’emprunt (164, 661, 616) : son libellé',
    (b) => b.ecritureVueParLeModele(debitLu(surLesLignes(...lignesDuMouvement('164000', '661100', '616800', '512000'))), null), vue(debitLu({}), LIBELLE_DU_DEBIT)],
  ['une ligne d’une facture ou d’un encaissement, sur un produit ou un client, n’est pas propre : le débit garde son libellé',
    (b) => b.ecritureVueParLeModele(debitLu(surLesLignes({ compte: '706000', facture_id: 'f1', encaissement_id: null },
      { compte: '411000', facture_id: null, encaissement_id: 'c1' }, ...lignesDuMouvement('627000', '512000'))), null), vue(debitLu({}), LIBELLE_DU_DEBIT)],
  ['une ligne qui n’est pas propre, au compte illisible : le débit garde son libellé',
    (b) => b.ecritureVueParLeModele(debitLu(surLesLignes({ compte: null, facture_id: null, encaissement_id: 'c1' }, ...lignesDuMouvement('627000', '512000'))), null),
    vue(debitLu({}), LIBELLE_DU_DEBIT)],
  ['la ligne d’une pièce d’achat sur un débit qui se nomme : son fournisseur — la pièce avant le mouvement',
    (b) => b.ecritureVueParLeModele(achat({ compte: '512000', sens: 'credit', ligne_bancaire_id: ID_MOUVEMENT, lignes_bancaires: { date: '2026-02-10', montant: -48, ...surLesLignes(...lignesDuMouvement('706000', '512000')) } }), null),
    vue(achat({ compte: '512000', sens: 'credit' }), 'Fournisseur fictif')],
  ['un crédit, quoi que disent ses lignes : le nom d’un crédit',
    (b) => b.ecritureVueParLeModele(duMouvement(300, { libelle: 'VIR M FICTIF' }, { encaissements_de_factures: true, ecritures_brouillon: lignesDuMouvement('706000') }), null),
    vue(duMouvement(300), NOM_DU_CREDIT)],
  // Le côté fermé : le classement, les lignes, l'une d'elles ou son compte non lus — le débit se nomme.
  ...([
    ['le classement par ses encaissements absent', { ecritures_brouillon: lignesDuMouvement('606000', '512000') }],
    ['le classement nul', { encaissements_de_factures: null, ecritures_brouillon: lignesDuMouvement('606000', '512000') }],
    ['le classement en texte', { encaissements_de_factures: 'false', ecritures_brouillon: lignesDuMouvement('606000', '512000') }],
    ['ses lignes absentes', { encaissements_de_factures: false }],
    ['ses lignes nulles', { encaissements_de_factures: false, ecritures_brouillon: null }],
    ['ses lignes, une liste vide', surLesLignes()],
    ['ses lignes rendues sous un objet', { encaissements_de_factures: false, ecritures_brouillon: { compte: '606000', facture_id: null, encaissement_id: null } }],
    ['une ligne nulle', surLesLignes(null, ...lignesDuMouvement('512000'))],
    ['une ligne lue sans sa facture', surLesLignes({ compte: '606000', encaissement_id: null }, ...lignesDuMouvement('512000'))],
    ['une ligne lue sans son encaissement', surLesLignes({ compte: '606000', facture_id: null }, ...lignesDuMouvement('512000'))],
    ['une ligne propre sans son compte', surLesLignes({ facture_id: null, encaissement_id: null }, ...lignesDuMouvement('512000'))],
    ['une ligne propre au compte qui n’est pas un texte', surLesLignes({ compte: 606000, facture_id: null, encaissement_id: null }, ...lignesDuMouvement('512000'))],
  ] as const).map(([quoi, lu]) => [`un débit, ${quoi} : son nom (le côté fermé)`, (b: Bloc) => b.ecritureVueParLeModele(debitLu(lu), null), vue(debitLu({}), NOM_DU_DEBIT)] as const),
  ['la reconnaissance, seule : un débit d’un fournisseur lu en entier n’en est pas un', (b) => b.debitQuiRendLArgentDUnClient(DEBIT_D_UN_FOURNISSEUR), false],
  ['la reconnaissance, seule : la racine commence le compte (607 et 401700 portent un 7, 104100 un 41)',
    (b) => b.debitQuiRendLArgentDUnClient(surLesLignes(...lignesDuMouvement('607000', '401700', '104100', '512000'))), false],
  ['la reconnaissance, seule : une ligne propre sur un produit suffit, quel que soit son rang', (b) => b.debitQuiRendLArgentDUnClient(surLesLignes(...lignesDuMouvement('512000', '627000', '708000'))), true],
  ...CAS_DE_L_OUVERTURE,
  ...CAS_DU_SOLDE_D_OUVERTURE,
  ...CAS_DE_L_ECRITURE_LIBRE,
  ...CAS_DE_LA_SANTE,
  ...CAS_DE_LA_RECHERCHE,
  // Ce qui est rendu tel quel l'est vraiment : ni copie ni clé ajoutée.
  ['une pièce d’achat : le même objet', (b) => {
    const p = piece({ type_piece: 'achat' })
    return b.pieceVueParLeModele(p) === p
  }, true],
]

/** Les cas où le bloc ne rend pas ce qui est attendu. */
// (Les cas de l'écriture libre, EL6, sont dans CAS_DE_L_ECRITURE_LIBRE, plus haut.)
function ecarts(b: Bloc): string[] {
  return CAS.flatMap(([nom, rendu, attendu]) => {
    try {
      return JSON.stringify(rendu(b)) === JSON.stringify(attendu) ? [] : [nom]
    } catch {
      return [`${nom} (lève)`]
    }
  })
}

/** Les valeurs de la contrainte du type d'une pièce, telles que le schéma exporté l'écrit — une seule définition. */
function typesDuSchema(): string[][] {
  return fichiersDuSchema().flatMap((f) => [...f.texte.matchAll(/\btype_piece\s+text\b[^,\n]*?\bcheck\s*\(\s*type_piece\s+in\s*\(([^)]*)\)\s*\)/gi)]
    .map((m) => m[1].split(',').map((v) => v.trim().replace(/^'|'$/g, ''))))
}

describe('agent-comptable / bloc PIÈCES DE VENTE (le seul passage vers le modèle, étape VF9C-Q1)', () => {
  it('s’exécute seul, et ne définit que ce que ce test confronte ou plante', () => {
    const texte = bloc(sourceDeployee())
    const declares = [...texte.matchAll(/^(?:function|const|interface)\s+(\w+)/gm)].map((m) => m[1]).sort()
    expect(declares).toEqual([...TYPES_DU_BLOC, ...NOMS].sort())
    for (const nom of NOMS) expect(typeof deployee[nom], nom).not.toBe('undefined')
  })

  it('rend, sur chaque cas nommé, ce qui est attendu', () => {
    expect(ecarts(deployee)).toEqual([])
  })

  // Le côté fermé tient à cette liste : un tiers ne part que d'un type qu'elle nomme. Elle est la contrainte du schéma
  // moins la vente ; un type que la base gagnerait (une migration qui réécrit la contrainte) fait tomber ce test — il se
  // tait jusque-là, et sera jugé avant de parler.
  it('les types dont le tiers se dit : ceux du schéma exporté, moins la vente — et la contrainte n’est écrite qu’une fois', () => {
    const definitions = typesDuSchema()
    expect(definitions, 'la contrainte du type d’une pièce introuvable, ou écrite plus d’une fois').toHaveLength(1)
    expect([...definitions[0]].sort()).toEqual(['achat', 'autre', 'note_frais', 'vente'])
    expect([...deployee.TYPES_DONT_LE_TIERS_SE_DIT].sort()).toEqual(definitions[0].filter((t) => t !== 'vente').sort())
    expect(fichiersDuSchema().filter((f) => /pieces_type_piece_check/.test(f.texte)).map((f) => f.chemin)).toEqual([])
  })

  // Étape C5 : le côté fermé de la caisse tient à cette table — une opération ne se nomme que d'un genre qu'elle a jugé. Elle
  // est la contrainte du schéma exporté, une seule définition : un genre que la base gagnerait fait tomber ce test, et sa ligne
  // se tait jusqu'à ce qu'on l'ait jugé.
  it('les mots d’une opération de caisse : un par genre de la contrainte du schéma exporté', () => {
    const definitions = fichiersDuSchema().flatMap((f) => [...f.texte.matchAll(/constraint operations_caisse_genre check \(genre in \(([^)]*)\)\)/g)]
      .map((m) => m[1].split(',').map((v) => v.trim().replace(/^'|'$/g, ''))))
    expect(definitions, 'la contrainte du genre d’une opération de caisse introuvable, ou écrite plus d’une fois').toHaveLength(1)
    expect([...deployee.MOTS_D_UNE_OPERATION_DE_CAISSE.keys()].sort()).toEqual([...definitions[0]].sort())
  })

  // VF9CQ1 : « rattachée à rien » se définit par ce relevé. Une ligne du brouillon que la base gagnerait le droit de citer —
  // une clé étrangère neuve — fait tomber ce test, sauf si elle est déclarée EN ATTENTE de l'assistant, avec sa raison : une
  // ligne qui ne cite qu'elle passe pour rattachée à rien, et se tait (le côté fermé), et la source qu'elle désigne sera
  // jugée avant de parler. La caisse du MVP est la première (ligne 26.6) : sa migration, préparée à l'étape C1 hors de
  // l'export, entrera dans l'export à son application, sans que ce test tombe ni que l'assistant change ou se redéploie.
  it('les rattachements d’une ligne : chaque clé étrangère d’ecritures_brouillon du schéma exporté, le dossier et l’attente exceptés', () => {
    const relations = relationsDuSchema(fichiersDuSchema()).filter((r) => r.enfant === 'ecritures_brouillon')
    expect(relations.some((r) => r.colonne === 'dossier_id' && r.parent === 'dossiers'), 'la clé du dossier, seule exceptée').toBe(true)
    const cles = relations.filter((r) => r.parent !== 'dossiers').map((r) => r.colonne).sort()
    expect(cles.length, 'le plancher : les neuf sources d’aujourd’hui, la caisse comprise').toBeGreaterThanOrEqual(9)
    const enAttente = EN_ATTENTE_DE_L_ASSISTANT.map(([colonne]) => colonne).filter((c) => cles.includes(c))
    // MCB5g : la clé de l'ouverture éclatée, quand sa migration entrera dans l'export, est jugée à part (le drapeau).
    const ouverture = cles.includes(deployee.RATTACHEMENT_DE_L_OUVERTURE) ? [deployee.RATTACHEMENT_DE_L_OUVERTURE] : []
    // BANQUE-NEUF : de même celle du solde d'ouverture d'un compte ajouté, le jour où la préparée 69 entrera dans l'export.
    if (cles.includes(deployee.RATTACHEMENT_DU_SOLDE_D_OUVERTURE)) ouverture.push(deployee.RATTACHEMENT_DU_SOLDE_D_OUVERTURE)
    expect([...deployee.RATTACHEMENTS_D_UNE_LIGNE, ...ouverture, ...enAttente].sort()).toEqual(cles)
    expect(new Set(deployee.RATTACHEMENTS_D_UNE_LIGNE).size).toBe(deployee.RATTACHEMENTS_D_UNE_LIGNE.length)
  })

  // MCB5g : la clé de l'ouverture éclatée, déclarée par sa migration (préparée, puis appliquée) vers les comptes bancaires ;
  // jugée par le bloc, mais hors des rattachements que toute ligne doit porter — elle n'est lue que le drapeau levé.
  it('la clé de l’ouverture éclatée : déclarée par une migration vers comptes_bancaires, hors des rattachements', () => {
    const declarees = relationsDuSchema([...fichiersDuSchema(), ...fichiersPrepares()]).filter((r) => r.enfant === 'ecritures_brouillon')
    expect(deployee.RATTACHEMENT_DE_L_OUVERTURE).toBe('ouverture_compte_bancaire_id')
    expect(declarees.some((r) => r.colonne === deployee.RATTACHEMENT_DE_L_OUVERTURE && r.parent === 'comptes_bancaires')).toBe(true)
    expect(deployee.RATTACHEMENTS_D_UNE_LIGNE).not.toContain(deployee.RATTACHEMENT_DE_L_OUVERTURE)
    // Une seule clé du brouillon vers les comptes bancaires DANS L'EXPORT : `comptes_bancaires(compte)` ne s'embarque que par elle.
    // La préparée 69 (BANQUE-NEUF-Q1, le solde d'ouverture d'un compte ajouté, 22/12/2026) en pose une seconde : AVANT son collage,
    // l'embarquement nomme sa relation (`comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(compte)`, le faux PostgREST
    // appris à lire l'indice) et l'assistant est redéployé — sinon PostgREST refuse sa lecture (PGRST201) dès la migration en base.
    // La 69 collée le 29/12/2026 (349) est entrée dans l'export : les deux clés y sont, et l'assistant déployé (v81, au commit
    // ef90c6ae) nommait déjà la relation — sa lecture ne tombe pas sous PGRST201.
    const versLesComptes = (fichiers: Parameters<typeof relationsDuSchema>[0]) => relationsDuSchema(fichiers)
      .filter((r) => r.enfant === 'ecritures_brouillon' && r.parent === 'comptes_bancaires').map((r) => r.colonne).sort()
    expect(versLesComptes(fichiersDuSchema())).toEqual(['compte_bancaire_ajoute_id', deployee.RATTACHEMENT_DE_L_OUVERTURE])
    expect(declarees.filter((r) => r.parent === 'comptes_bancaires').map((r) => r.colonne).sort())
      .toEqual(['compte_bancaire_ajoute_id', deployee.RATTACHEMENT_DE_L_OUVERTURE])
  })

  // BANQUE-NEUF : la clé du solde d'ouverture d'un compte ajouté, déclarée par la préparée 69 vers les comptes bancaires ; jugée par
  // le bloc, hors des rattachements que toute ligne doit porter — elle n'est lue que `SOLDE_D_OUVERTURE_PREVU` levé.
  it('la clé du solde d’ouverture d’un compte ajouté : déclarée par une migration vers comptes_bancaires, hors des rattachements', () => {
    const declarees = relationsDuSchema([...fichiersDuSchema(), ...fichiersPrepares()]).filter((r) => r.enfant === 'ecritures_brouillon')
    expect(deployee.RATTACHEMENT_DU_SOLDE_D_OUVERTURE).toBe('compte_bancaire_ajoute_id')
    expect(declarees.some((r) => r.colonne === deployee.RATTACHEMENT_DU_SOLDE_D_OUVERTURE && r.parent === 'comptes_bancaires')).toBe(true)
    expect(deployee.RATTACHEMENTS_D_UNE_LIGNE).not.toContain(deployee.RATTACHEMENT_DU_SOLDE_D_OUVERTURE)
    expect(EN_ATTENTE_DE_L_ASSISTANT.map(([colonne]) => colonne)).not.toContain(deployee.RATTACHEMENT_DU_SOLDE_D_OUVERTURE)
  })

  // EL6 : le numéro d'une écriture libre est celui que l'application imprime au FEC et sur l'état (src/lib).
  it('le numéro d’une écriture libre : celui de referenceDeLEcritureLibre (src/lib/ecrituresLibresDesExports.ts)', () => {
    for (const [exercice, numero] of [[2026, 1], [2026, 42], [2025, 9999], [2027, 10000], [2000, 123456]] as const) {
      expect(deployee.referenceDUneLigneLibre(exercice, numero)).toBe(referenceDeLEcritureLibre({ exercice, numero }))
    }
  })

  // EL6 : la clé de l'écriture libre, déclarée vers sa table par sa migration, une seule entre les deux tables — l'embarquement
  // `ecritures_libres(exercice, numero, date)` ne se fait que par elle.
  it('la clé de l’écriture libre : un rattachement, vers ecritures_libres, la seule entre les deux tables', () => {
    const relations = relationsDuSchema(fichiersDuSchema())
    expect(deployee.RATTACHEMENTS_D_UNE_LIGNE).toContain('ecriture_libre_id')
    expect(relations.filter((r) => r.enfant === 'ecritures_brouillon' && r.parent === 'ecritures_libres').map((r) => r.colonne)).toEqual(['ecriture_libre_id'])
    expect(relations.filter((r) => r.enfant === 'ecritures_libres' && r.parent === 'ecritures_brouillon')).toEqual([])
  })

  // Le nom d'une ligne de l'ouverture est le libellé que la base compose, tel que l'application le redit.
  it('le nom de l’ouverture éclatée : celui de libelleDeLEclatement (src/lib/ouvertureEclatee.ts)', () => {
    for (const [compte, annee] of [['512100', 2026], ['512999', 2027], ['512001', 2000]] as const) {
      expect(deployee.nomDeLOuvertureEclatee(compte, `${annee}-01-01`)).toBe(libelleDeLEclatement(compte, `${annee - 1}-12-31`))
    }
  })

  // Une clé en attente n'est pas une raison morte : une migration la déclare — appliquée (l'export) ou préparée
  // (`supabase/preparees/`) —, vers la table qu'elle nomme ; et elle n'est pas parmi les rattachements, que l'étape qui la
  // jugera lui fera rejoindre en la retirant d'ici.
  it('une clé en attente de l’assistant : déclarée par une migration, appliquée ou préparée, et hors des rattachements', () => {
    const declarees = relationsDuSchema([...fichiersDuSchema(), ...fichiersPrepares()]).filter((r) => r.enfant === 'ecritures_brouillon')
    // Depuis l'étape C5, la caisse est jugée : sa clé, déclarée vers sa table, est un rattachement, et n'attend plus.
    expect(EN_ATTENTE_DE_L_ASSISTANT.map(([colonne]) => colonne)).not.toContain('operation_caisse_id')
    expect(deployee.RATTACHEMENTS_D_UNE_LIGNE).toContain('operation_caisse_id')
    expect(declarees.some((r) => r.colonne === 'operation_caisse_id' && r.parent === 'operations_caisse'), 'la clé de la caisse, vers sa table').toBe(true)
    for (const [colonne, parent] of EN_ATTENTE_DE_L_ASSISTANT) {
      expect(declarees.some((r) => r.colonne === colonne && r.parent === parent), `${colonne} : aucune migration ne la déclare`).toBe(true)
      expect(deployee.RATTACHEMENTS_D_UNE_LIGNE, colonne).not.toContain(colonne)
    }
  })
})

describe('le bloc PIÈCES DE VENTE sait encore échouer', () => {
  const planter = (avant: string, apres: string) => muter(sourceDeployee(), [[avant, apres]])
  const DERIVES: readonly (readonly [quoi: string, avant: string, apres: string])[] = [
    ['TYPES_DONT_LE_TIERS_SE_DIT : la vente y entre', '["achat", "note_frais", "autre"]', '["achat", "note_frais", "autre", "vente"]'],
    ['TYPES_DONT_LE_TIERS_SE_DIT : l’achat en sort', '["achat", "note_frais", "autre"]', '["note_frais", "autre"]'],
    ['nomDUnePieceDeVente : la date telle que la base l’écrit',
      '    ? `du ${piece.date_piece.slice(8, 10)}/${piece.date_piece.slice(5, 7)}/${piece.date_piece.slice(0, 4)}`\n', '    ? `du ${piece.date_piece}`\n'],
    ['nomDUnePieceDeVente : un instant pris pour une date', '/^\\d{4}-\\d{2}-\\d{2}$/.test(piece.date_piece)', '/^\\d{4}-\\d{2}-\\d{2}/.test(piece.date_piece)'],
    ['nomDUnePieceDeVente : le montant à l’anglaise', '${piece.montant_ttc.toFixed(2).replace(".", ",")} €', '${piece.montant_ttc.toFixed(2)} €'],
    ['nomDUnePieceDeVente : un montant qui n’est pas un nombre écrit tel quel',
      'typeof piece.montant_ttc === "number" && Number.isFinite(piece.montant_ttc)', 'piece.montant_ttc != null'],
    ['pieceVueParLeModele : le fichier rendu', 'return { ...lue, tiers: null, nom_fichier: null }\n', 'return { ...lue, tiers: null }\n'],
    ['pieceVueParLeModele : un type non lu pris pour un type qui dit son tiers',
      '  if (!tiersDeLaPieceSeDit(piece, sante)) return',
      '  if (piece.type_piece === "vente") return'],
    ['pieceVueParLeModele : le fichier rendu en santé (ASSIST3-Q1)', '  if (sante) return { ...lue, nom_fichier: null }\n', ''],
    ['pieceVueParLeModele : la marque rendue', '  delete lue.payee_par_un_credit\n', ''],
    ['tiersDeLaPieceSeDit : la marque ignorée', ' && !(sante && piece.payee_par_un_credit !== false)', ''],
    ['tiersDeLaPieceSeDit : une marque absente prise pour « non payée »', 'piece.payee_par_un_credit !== false', 'piece.payee_par_un_credit === true'],
    ['tiersDeLaPieceSeDit : la marque jugée hors santé', '!(sante && piece.payee_par_un_credit !== false)', '!(piece.payee_par_un_credit !== false)'],
    ['nomDUnDebitLibre : la date perdue', 'date: typeof lu.date === "string" ? lu.date : null, montant: lu.montant })', 'date: null, montant: lu.montant })'],
    ['pieceMarquee : une marque posée hors santé', '  return payees === null ? piece :', '  return payees === null ? { ...piece, payee_par_un_credit: false } :'],
    ['pieceMarquee : un identifiant illisible pris pour non payé', 'typeof id !== "string" || payees.has(id)', 'typeof id === "string" && payees.has(id)'],
    ['pieceMarquee : tout payé', 'typeof id !== "string" || payees.has(id)', 'true'],
    ['ligneMarquee : la pièce d’une autre ligne', 'pieceMarquee(piece as Record<string, unknown>, ligne.piece_id, payees)', 'pieceMarquee(piece as Record<string, unknown>, ligne.ligne_bancaire_id, payees)'],
    ['ligneMarquee : rien posé', '  if (payees === null || piece === null || typeof piece !== "object") return ligne\n', '  return ligne\n'],
    ['nomDUnDebitLibre : tout mouvement nommé', '  if (nomParLeMouvement(ligne) !== DEBIT_LIBRE) return null\n', '  if (ligne.lignes_bancaires == null) return null\n'],
    ['libelleDUneLigneDePiece : en santé, un débit libre sous une pièce « autre » nommé par elle', '    if (!tiersQuiSeDit(lue?.type_piece, true)) return nomDUnDebitLibre(ligne)\n', ''],
    ['libelleDUneLigneDePiece : en santé, la pièce d’achat d’un débit libre tue', '    if (!tiersQuiSeDit(lue?.type_piece, true)) return nomDUnDebitLibre(ligne)\n', '    return nomDUnDebitLibre(ligne)\n'],
    ['libelleDUneLigneDePiece : en santé, l’achat qu’un crédit paie sans nom', '? nomDUnePieceAutre(nommee) : null\n', '? (lue.type_piece === "autre" ? nomDUnePieceAutre(nommee) : null) : null\n'],
    ['libelleDUneLigneDuReleve : en santé, un débit libre sous son libellé', '  return sante ? nomDUnDebitLibre(ligne) : libelleDuBrouillon(ligne)\n', '  return libelleDuBrouillon(ligne)\n'],
    ['libelleDUneLigneDuReleve : hors santé, un débit libre nommé', '  return sante ? nomDUnDebitLibre(ligne) : libelleDuBrouillon(ligne)\n', '  return nomDUnDebitLibre(ligne)\n'],
    ['libelleEtSource : la santé perdue pour la ligne du relevé', 'libelleDUneLigneDuReleve(ligne, sante)', 'libelleDUneLigneDuReleve(ligne, false)'],
    // Les cinq dérives de VF9C-Q1 sur la ligne d'une pièce, réancrées à VF9CQ1 : la vue s'écrit, et la pièce se juge dans
    // `libelleDUneLigneDePiece`, la garde des rattachements dans `libelleEtSource`.
    ['ecritureVueParLeModele : la pièce lue rendue avec la ligne',
      '  const vue = { date: ligne.date, compte: ligne.compte, libelle, sens: ligne.sens, montant: ligne.montant, piece_id: ligne.piece_id }\n',
      '  const vue = { ...ligne, libelle }\n'],
    ['ecritureVueParLeModele : la ligne d’une pièce de vente sous son libellé',
      '  if (lue.type_piece === "vente") return nomDUnePieceDeVente(nommee)\n', '  if (lue.type_piece === "vente") return libelleDuBrouillon(ligne) ?? nomDUnePieceDeVente(nommee)\n'],
    ['ecritureVueParLeModele : une pièce que la lecture n’a pas rendue prise pour une ligne sans pièce',
      '  if (lue === null) return null\n', '  if (lue === null) return libelleDuBrouillon(ligne)\n'],
    ['ecritureVueParLeModele : une ligne lue sans sa pièce prise pour une ligne sans pièce', ' || !("pieces" in ligne)', ''],
    ['ecritureVueParLeModele : un type inconnu qui garde son libellé',
      '? nomDUnePieceAutre(nommee) : null\n', '? nomDUnePieceAutre(nommee) : libelleDuBrouillon(ligne)\n'],
    // VF9CQ1.
    ['ecritureVueParLeModele : la source rendue à un dossier qui ne lit pas ses ventes', '  return ventes === null && source !== "ecriture_libre" ? vue : { ...vue, source }\n', '  return { ...vue, source }\n'],
    ['ecritureVueParLeModele : la source tue d’un dossier qui lit ses ventes', '  return ventes === null && source !== "ecriture_libre" ? vue : { ...vue, source }\n', '  return vue\n'],
    ['ecritureVueParLeModele : la source de l’écriture libre tue d’un dossier qui ne lit pas ses ventes', '  return ventes === null && source !== "ecriture_libre" ? vue : { ...vue, source }\n', '  return ventes === null ? vue : { ...vue, source }\n'],
    ['RATTACHEMENTS_D_UNE_LIGNE : le mouvement en sort', '  "piece_id", "ligne_bancaire_id", "facture_id",', '  "piece_id", "facture_id",'],
    ['RATTACHEMENTS_D_UNE_LIGNE : la cotisation en sort', '"declaration_tva_id",\n  "cotisation_id", "operation_caisse_id",', '"declaration_tva_id",\n  "operation_caisse_id",'],
    // Étape C5 : la caisse.
    ['RATTACHEMENTS_D_UNE_LIGNE : la caisse en sort (la clé oubliée)', '  "cotisation_id", "operation_caisse_id", "ecriture_libre_id",\n]', '  "cotisation_id", "ecriture_libre_id",\n]'],
    // EL6 : l'écriture libre.
    ['RATTACHEMENTS_D_UNE_LIGNE : l’écriture libre en sort (la clé oubliée)', '  "cotisation_id", "operation_caisse_id", "ecriture_libre_id",\n]', '  "cotisation_id", "operation_caisse_id",\n]'],
    ['referenceDUneLigneLibre : trois chiffres', 'referenceDUneLigneLibre(exercice: number, numero: number): string {\n  return `EL${exercice}-${String(numero).padStart(4, "0")}`',
      'referenceDUneLigneLibre(exercice: number, numero: number): string {\n  return `EL${exercice}-${String(numero).padStart(3, "0")}`'],
    ['nomDUneLigneLibre : la date telle que la base l’écrit', '    ? `Écriture libre ${reference} du ${enClair(date)}`', '    ? `Écriture libre ${reference} du ${date}`'],
    ['nomDUneLigneLibre : l’extourne prise pour la constatation', '  return dateDeLaLigne === date\n', '  return true\n'],
    ['nomDUneLigneLibre : un rang nul accepté', ' || numero < 1) return null\n  if (typeof date', ') return null\n  if (typeof date'],
    ['nomDUneLigneLibre : une date d’un autre exercice acceptée', ' || Number(date.slice(0, 4)) !== exercice) return null\n  if (typeof dateDeLaLigne', ') return null\n  if (typeof dateDeLaLigne'],
    ['nomDUneLigneLibre : une ligne sans date acceptée', '  if (typeof dateDeLaLigne !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(dateDeLaLigne)) return null\n', ''],
    ['libelleDUneLigneLibre : le libellé du brouillon, faute d’écriture lue',
      '  if (ecriture === null || typeof ecriture !== "object") return null\n  return nomDUneLigneLibre', '  if (ecriture === null || typeof ecriture !== "object") return libelleDuBrouillon(ligne)\n  return nomDUneLigneLibre'],
    ['libelleDUneLigneLibre : le libellé saisi de l’écriture', '  return nomDUneLigneLibre(ecriture as', '  return ((ecriture as { libelle?: string }).libelle ?? null) ?? nomDUneLigneLibre(ecriture as'],
    ['libelleEtSource : l’écriture libre sous le libellé du brouillon', '{ libelle: libelleDUneLigneLibre(ligne), source: "ecriture_libre" }', '{ libelle: libelleDuBrouillon(ligne), source: "ecriture_libre" }'],
    ['libelleEtSource : la source de l’écriture libre perdue', '{ libelle: libelleDUneLigneLibre(ligne), source: "ecriture_libre" }', '{ libelle: libelleDUneLigneLibre(ligne), source: null }'],
    ['libelleEtSource : une ligne lue sans son écriture embarquée jugée quand même', ' || !("ecritures_libres" in ligne)', ''],
    ['nomDUnCreditDuReleve : la date telle que la base l’écrit',
      '    ? `du ${mouvement.date.slice(8, 10)}/${mouvement.date.slice(5, 7)}/${mouvement.date.slice(0, 4)}`\n', '    ? `du ${mouvement.date}`\n'],
    ['nomDUnCreditDuReleve : un instant pris pour une date', '/^\\d{4}-\\d{2}-\\d{2}$/.test(mouvement.date)', '/^\\d{4}-\\d{2}-\\d{2}/.test(mouvement.date)'],
    ['nomDUnCreditDuReleve : le montant à l’anglaise', '${mouvement.montant.toFixed(2).replace(".", ",")} €', '${mouvement.montant.toFixed(2)} €'],
    ['libelleDuBrouillon : un libellé qui n’est pas un texte rendu tel quel', '  return typeof ligne.libelle === "string" ? ligne.libelle : null\n', '  return ligne.libelle as string\n'],
    ['libelleDUneLigneDePiece : une pièce d’achat sous le nom d’une vente',
      '  if (tiersDeLaPieceSeDit(lue, sante)) return libelleDuBrouillon(ligne)\n',
      '  if (tiersDeLaPieceSeDit(lue, sante)) return nomDUnePieceDeVente({ date_piece: lue.date_piece ?? null, montant_ttc: lue.montant_ttc ?? null })\n'],
    // Les trois dérives du sens, réancrées à VF9CQ1B : le débit a sa branche, et le crédit prend le mouvement nommé.
    ['libelleDUneLigneDuReleve : un crédit sous le libellé du brouillon', '  return nomDUnCreditDuReleve(nomme)\n', '  return libelleDuBrouillon(ligne) ?? nomDUnCreditDuReleve(nomme)\n'],
    ['nomParLeMouvement : un débit recomposé lui aussi',
      '  if (lu.montant < 0) {\n    return debitQuiRendLArgentDUnClient(mouvement as Record<string, unknown>) ? nomDUnDebitDuReleve(nomme) : DEBIT_LIBRE\n  }\n', ''],
    ['libelleDUneLigneDuReleve : un débit libre sous la marque, pas sous son libellé',
      '  if (parLeMouvement !== DEBIT_LIBRE) return parLeMouvement\n  return sante', '  return parLeMouvement\n  return sante'],
    ['libelleDUneLigneDuReleve : le sens de la ligne pris pour celui du mouvement', '  if (lu.montant < 0) {\n', '  if (ligne.sens === "credit") {\n'],
    ['libelleDUneLigneDuReleve : un mouvement non rendu pris pour un débit',
      '  if (mouvement === null || typeof mouvement !== "object") return null\n', '  if (mouvement === null || typeof mouvement !== "object") return libelleDuBrouillon(ligne)\n'],
    ['libelleDUneLigneDuReleve : un montant nul pris pour un crédit', ' || lu.montant === 0) return null', ') return null'],
    ['libelleDUneLigneDuReleve : un montant en texte lu comme un nombre',
      'typeof lu.montant !== "number" || !Number.isFinite(lu.montant)', '!Number.isFinite(Number(lu.montant))'],
    ['libelleEtSource : une ligne rattachée à rien sous son libellé',
      '  return { libelle: null, source: null }\n}\n\n// Ce que le modèle reçoit', '  return { libelle: libelleDuBrouillon(ligne), source: null }\n}\n\n// Ce que le modèle reçoit'],
    ['libelleEtSource : les écritures composées sans pièce ni mouvement tues',
      '    return { libelle: libelleDuBrouillon(ligne), source: null }\n  }\n', '    return { libelle: null, source: null }\n  }\n'],
    ['libelleEtSource : le mouvement jugé avant la pièce', '  if (ligne.piece_id != null) return {', '  if (ligne.piece_id != null && ligne.ligne_bancaire_id == null) return {'],
    ['libelleEtSource : une vente facturée sous le libellé du brouillon, faute de ses ventes', '${numero(f)}` : null, source:', '${numero(f)}` : libelleDuBrouillon(ligne), source:'],
    ['libelleEtSource : une ligne lue sans son mouvement embarqué jugée quand même', ' || !("lignes_bancaires" in ligne)', ''],
    ['libelleEtSource : la source d’un crédit classé perdue', 'source: classe ? "mouvement_d_encaissements" : null', 'source: null'],
    // VF9CQ1B.
    ['nomParLeMouvement : tout débit sous son libellé, comme hier',
      '? nomDUnDebitDuReleve(nomme) : DEBIT_LIBRE\n', '? DEBIT_LIBRE : DEBIT_LIBRE\n'],
    ['nomParLeMouvement : tout débit recomposé', '? nomDUnDebitDuReleve(nomme) : DEBIT_LIBRE\n', '? nomDUnDebitDuReleve(nomme) : nomDUnDebitDuReleve(nomme)\n'],
    ['nomParLeMouvement : un débit reconnu sous le libellé du brouillon, s’il en a un',
      '? nomDUnDebitDuReleve(nomme) : DEBIT_LIBRE\n', '? libelleDuBrouillon(ligne) ?? nomDUnDebitDuReleve(nomme) : DEBIT_LIBRE\n'],
    // PATIENT-Q3 (A) : le dossier de santé.
    ['nomDUnePieceAutre : le nom d’une vente', '.replace(/^Pièce de vente/, "Pièce")', ''],
    ['tiersQuiSeDit : « autre » dit en santé', ' && !(sante && typePiece === "autre")', ''],
    ['tiersQuiSeDit : l’achat tu en santé', '!(sante && typePiece === "autre")', '!(sante && typePiece !== "note_frais")'],
    ['tiersQuiSeDit : « autre » tu hors santé', '!(sante && typePiece === "autre")', '!(typePiece === "autre")'],
    ['DEBIT_LIBRE : une marque qu’un nom composé peut prendre', 'const DEBIT_LIBRE = "_debit_libre"', 'const DEBIT_LIBRE = "Crédit du relevé du 10/02/2026, 300,00 €"'],
    ['libelleDUneLigneDePiece : en santé, la pièce l’emporte sur le crédit', '  if (sante && ligne.ligne_bancaire_id != null) {\n', '  if (false && ligne.ligne_bancaire_id != null) {\n'],
    ['libelleDUneLigneDePiece : hors santé, le crédit l’emporte sur la pièce', '  if (sante && ligne.ligne_bancaire_id != null) {\n', '  if (ligne.ligne_bancaire_id != null) {\n'],
    ['libelleDUneLigneDePiece : un mouvement non lu laisse la pièce le nommer',
      '    if (parLeMouvement !== DEBIT_LIBRE) return parLeMouvement\n', '    if (parLeMouvement !== DEBIT_LIBRE && parLeMouvement !== null) return parLeMouvement\n'],
    ['libelleDUneLigneDePiece : une pièce « autre » de santé sans libellé', '? nomDUnePieceAutre(nommee) : null\n', '? null : null\n'],
    // SECU5-Q1 (B) : la recherche par tiers.
    ['typesDeLaRechercheParTiers : toutes les pièces cherchées en santé', '  return sante ? TYPES_DONT_LE_TIERS_SE_DIT.filter', '  return false ? TYPES_DONT_LE_TIERS_SE_DIT.filter'],
    ['typesDeLaRechercheParTiers : hors santé restreint', '  return sante ? TYPES_DONT_LE_TIERS_SE_DIT.filter', '  return true ? TYPES_DONT_LE_TIERS_SE_DIT.filter'],
    ['typesDeLaRechercheParTiers : « autre » cherché en santé', '.filter((t) => tiersQuiSeDit(t, true))', '.filter((t) => tiersQuiSeDit(t, false))'],
    ['RECHERCHE_PAR_TIERS_EN_SANTE : la note de frais oubliée', 'ne porte que sur les pièces d\'achat et les notes de frais qu\'aucun crédit du relevé ne paie :', 'ne porte que sur les pièces d\'achat qu\'aucun crédit du relevé ne paie :'],
    ['RECHERCHE_PAR_TIERS_EN_SANTE : la pièce qu’un crédit paie oubliée', ', ou une pièce qu\'un crédit paie,', ','],
    ['motifDeLaRechercheParTiers : « % » générique', '/[\\\\%_]/g', '/[\\\\_]/g'],
    ['motifDeLaRechercheParTiers : « _ » générique', '/[\\\\%_]/g', '/[\\\\%]/g'],
    ['motifDeLaRechercheParTiers : le premier seul échappé', '/[\\\\%_]/g', '/[\\\\%_]/'],
    ['motifDeLaRechercheParTiers : « * » laissé passer', '  if (mot.includes("*")) return null\n', ''],
    ['libelleEtSource : le dossier de santé perdu', 'libelleDUneLigneDePiece(ligne, sante)', 'libelleDUneLigneDePiece(ligne, false)'],
    ['ecritureVueParLeModele : le dossier de santé perdu', 'libelleEtSource(ligne, ventes, sante)', 'libelleEtSource(ligne, ventes, false)'],
    ['RACINES_DES_COMPTES_D_UN_CLIENT : le client en sort', '["7", "41"]', '["7"]'],
    ['RACINES_DES_COMPTES_D_UN_CLIENT : le produit en sort', '["7", "41"]', '["41"]'],
    ['RACINES_DES_COMPTES_D_UN_CLIENT : le fournisseur y entre', '["7", "41"]', '["7", "4"]'],
    ['nomDUnDebitDuReleve : le montant signé', 'montant: Math.abs(mouvement.montant) })', 'montant: mouvement.montant })'],
    ['nomDUnDebitDuReleve : le mot du crédit', '.replace(/^Crédit/, "Débit")', ''],
    ['debitQuiRendLArgentDUnClient : un classement non lu pris pour un débit ordinaire',
      '  if (mouvement.encaissements_de_factures !== false) return true\n', '  if (mouvement.encaissements_de_factures === true) return true\n'],
    ['debitQuiRendLArgentDUnClient : le classement par ses contre-passations oublié', '  if (mouvement.encaissements_de_factures !== false) return true\n', ''],
    ['debitQuiRendLArgentDUnClient : des lignes non lues prises pour un débit ordinaire',
      '  if (!Array.isArray(lignes) || lignes.length === 0) return true\n', '  if (!Array.isArray(lignes) || lignes.length === 0) return false\n'],
    ['debitQuiRendLArgentDUnClient : une liste vide prise pour lue', '  if (!Array.isArray(lignes) || lignes.length === 0) return true\n', '  if (!Array.isArray(lignes)) return true\n'],
    ['debitQuiRendLArgentDUnClient : une ligne non lue prise pour une ligne ordinaire',
      '    if (l === null || typeof l !== "object" || !("facture_id" in l) || !("encaissement_id" in l)) return true\n',
      '    if (l === null || typeof l !== "object" || !("facture_id" in l) || !("encaissement_id" in l)) return false\n'],
    ['debitQuiRendLArgentDUnClient : une ligne lue sans sa facture prise pour propre', ' || !("facture_id" in l)', ''],
    ['debitQuiRendLArgentDUnClient : une ligne d’une facture ou d’un encaissement comptée comme propre',
      '    if (lue.facture_id != null || lue.encaissement_id != null) return false\n', ''],
    ['debitQuiRendLArgentDUnClient : un compte illisible pris pour une charge', '    return typeof lue.compte !== "string" || RACINES', '    return typeof lue.compte === "string" && RACINES'],
    ['debitQuiRendLArgentDUnClient : la racine cherchée partout dans le compte', '(lue.compte as string).startsWith(r)', '(lue.compte as string).includes(r)'],
    // Étape C5 : la caisse.
    ['MOTS_D_UNE_OPERATION_DE_CAISSE : le paiement en sort', '\n  ["paiement", "Paiement par la caisse"],\n', '\n'],
    ['MOTS_D_UNE_OPERATION_DE_CAISSE : un genre que la base n’a pas y entre', '["paiement", "Paiement par la caisse"],', '["paiement", "Paiement par la caisse"], ["versement", "Versement en banque"],'],
    ['MOTS_D_UNE_OPERATION_DE_CAISSE : une recette sous un mot qui ne dit pas les espèces', '["recette", "Recettes en espèces"]', '["recette", "Recettes"]'],
    ['nomDUneOperationDeCaisse : les mots lus dans un objet, qui connaît « toString »',
      'MOTS_D_UNE_OPERATION_DE_CAISSE.get(operation.genre)', '({ recette: "Recettes en espèces", apport: "Apport en caisse", prelevement: "Prélèvement en caisse", paiement: "Paiement par la caisse" } as Record<string, string>)[operation.genre]'],
    ['nomDUneOperationDeCaisse : le montant signé', '${Math.abs(montant).toFixed(2).replace(".", ",")} €', '${montant.toFixed(2).replace(".", ",")} €'],
    ['nomDUneOperationDeCaisse : le montant à l’anglaise', '${Math.abs(montant).toFixed(2).replace(".", ",")} €', '${Math.abs(montant).toFixed(2)} €'],
    ['nomDUneOperationDeCaisse : des espèces rendues sous le mot d’une recette', '  const nom = operation.genre === "recette" && montant < 0 ? "Espèces rendues" : mots\n', '  const nom = mots\n'],
    ['nomDUneOperationDeCaisse : un montant nul pris pour un sens', ' || montant === 0) return null\n', ') return null\n'],
    ['nomDUneOperationDeCaisse : un montant en texte lu comme un nombre', 'typeof montant !== "number" || !Number.isFinite(montant)', '!Number.isFinite(Number(montant))'],
    ['nomDUneOperationDeCaisse : un genre sans mots écrit tel quel', '  if (mots === undefined || typeof montant', '  if (typeof montant'],
    ['nomDUneOperationDeCaisse : la date telle que la base l’écrit',
      '    ? `du ${operation.date.slice(8, 10)}/${operation.date.slice(5, 7)}/${operation.date.slice(0, 4)}`\n', '    ? `du ${operation.date}`\n'],
    ['nomDUneOperationDeCaisse : un instant pris pour une date', '/^\\d{4}-\\d{2}-\\d{2}$/.test(operation.date)', '/^\\d{4}-\\d{2}-\\d{2}/.test(operation.date)'],
    ['libelleDUneLigneDeCaisse : le libellé du brouillon, faute d’opération lue',
      '  if (operation === null || typeof operation !== "object") return null\n', '  if (operation === null || typeof operation !== "object") return libelleDuBrouillon(ligne)\n'],
    ['libelleDUneLigneDeCaisse : le libellé du brouillon avant le nom de l’opération',
      '  return nomDUneOperationDeCaisse(operation as', '  return libelleDuBrouillon(ligne) ?? nomDUneOperationDeCaisse(operation as'],
    ['libelleDUneLigneDeCaisse : le libellé du brouillon d’une opération sans nom',
      '  return nomDUneOperationDeCaisse(operation as Partial<Record<keyof OperationDeCaisseNommee, unknown>>)\n',
      '  return nomDUneOperationDeCaisse(operation as Partial<Record<keyof OperationDeCaisseNommee, unknown>>) ?? libelleDuBrouillon(ligne)\n'],
    ['libelleEtSource : la ligne de caisse sous le libellé du brouillon', '{ libelle: libelleDUneLigneDeCaisse(ligne), source: "caisse" }', '{ libelle: libelleDuBrouillon(ligne), source: "caisse" }'],
    ['libelleEtSource : la source de la caisse perdue', '{ libelle: libelleDUneLigneDeCaisse(ligne), source: "caisse" }', '{ libelle: libelleDUneLigneDeCaisse(ligne), source: null }'],
    ['libelleEtSource : la caisse tue, comme une ligne rattachée à rien', '  if (ligne.operation_caisse_id != null) return { libelle: libelleDUneLigneDeCaisse(ligne), source: "caisse" }\n', ''],
    ['libelleEtSource : une ligne lue sans son opération embarquée jugée quand même', '\n    || !("operations_caisse" in ligne)', ''],
    ['libelleEtSource : la caisse jugée avant la pièce (la contrepartie d’un paiement)', '  if (ligne.piece_id != null) return {', '  if (ligne.piece_id != null && ligne.operation_caisse_id == null) return {'],
    // MCB5g : l'ouverture éclatée.
    ['RATTACHEMENT_DE_L_OUVERTURE : une autre clé', 'const RATTACHEMENT_DE_L_OUVERTURE = "ouverture_compte_bancaire_id"', 'const RATTACHEMENT_DE_L_OUVERTURE = "compte_bancaire_id"'],
    ['nomDeLOuvertureEclatee : le jour de la ligne pris pour celui du relevé', '- 1).padStart(4, "0")}`', ').padStart(4, "0")}`'],
    ['nomDeLOuvertureEclatee : tout compte accepté', '  if (typeof compte !== "string" || !/^512\\d{3}$/.test(compte)) return null\n', '  if (typeof compte !== "string") return null\n'],
    ['nomDeLOuvertureEclatee : toute date acceptée', '  if (typeof date !== "string" || !/^\\d{4}-01-01$/.test(date)) return null\n', '  if (typeof date !== "string") return null\n'],
    ['nomDeLOuvertureEclatee : un instant pris pour une date', '/^\\d{4}-01-01$/.test(date)', '/^\\d{4}-01-01/.test(date)'],
    ['libelleDUneLigneDOuverture : le libellé du brouillon, faute de compte lu',
      '  if (compte === null || typeof compte !== "object") return null\n  return nomDeLOuvertureEclatee', '  if (compte === null || typeof compte !== "object") return libelleDuBrouillon(ligne)\n  return nomDeLOuvertureEclatee'],
    ['libelleDUneLigneDOuverture : le libellé du brouillon avant le nom', '  return nomDeLOuvertureEclatee((compte', '  return libelleDuBrouillon(ligne) ?? nomDeLOuvertureEclatee((compte'],
    ['libelleDUneLigneDOuverture : le libellé du compte bancaire', '  return nomDeLOuvertureEclatee((compte as { compte?: unknown }).compte, ligne.date)', '  return (compte as { libelle?: string }).libelle ?? nomDeLOuvertureEclatee((compte as { compte?: unknown }).compte, ligne.date)'],
    ['libelleEtSource : l’ouverture sous le libellé du brouillon', '{ libelle: libelleDUneLigneDOuverture(ligne), source: "ouverture_eclatee" }', '{ libelle: libelleDuBrouillon(ligne), source: "ouverture_eclatee" }'],
    ['libelleEtSource : la source de l’ouverture perdue', '{ libelle: libelleDUneLigneDOuverture(ligne), source: "ouverture_eclatee" }', '{ libelle: libelleDUneLigneDOuverture(ligne), source: null }'],
    ['libelleEtSource : l’ouverture parmi les rattachements que toute ligne doit porter (le drapeau baissé tairait tout)',
      '!RATTACHEMENTS_D_UNE_LIGNE.every((c) => c in ligne)', '![...RATTACHEMENTS_D_UNE_LIGNE, RATTACHEMENT_DE_L_OUVERTURE].every((c) => c in ligne)'],
    ['libelleEtSource : l’ouverture jugée sur la présence de sa clé, nulle comprise', '  if (ligne[RATTACHEMENT_DE_L_OUVERTURE] != null) return', '  if (RATTACHEMENT_DE_L_OUVERTURE in ligne) return'],
    // BANQUE-NEUF : le solde d'ouverture d'un compte bancaire ajouté.
    ['RATTACHEMENT_DU_SOLDE_D_OUVERTURE : une autre clé', 'const RATTACHEMENT_DU_SOLDE_D_OUVERTURE = "compte_bancaire_ajoute_id"', 'const RATTACHEMENT_DU_SOLDE_D_OUVERTURE = "compte_bancaire_id"'],
    ['nomDuSoldeDOuverture : toute date acceptée', '  if (typeof date !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) return null\n  if (typeof montant', '  if (typeof date !== "string") return null\n  if (typeof montant'],
    ['nomDuSoldeDOuverture : un montant négatif accepté', '|| montant <= 0 || !Number.isFinite(montant)) return null\n  return `Solde', '|| montant === 0 || !Number.isFinite(montant)) return null\n  return `Solde'],
    ['nomDuSoldeDOuverture : un montant nul accepté', '|| montant <= 0 || !Number.isFinite(montant)) return null\n  return `Solde', '|| montant < 0 || !Number.isFinite(montant)) return null\n  return `Solde'],
    ['nomDuSoldeDOuverture : le montant oublié', ', ${montant.toFixed(2).replace(".", ",")} €`\n}\n\n// Le numéro', '`\n}\n\n// Le numéro'],
    ['libelleEtSource : le solde sous le libellé du brouillon', '{ libelle: nomDuSoldeDOuverture(ligne.date, ligne.montant), source: "solde_d_ouverture" }', '{ libelle: libelleDuBrouillon(ligne), source: "solde_d_ouverture" }'],
    ['libelleEtSource : la source du solde perdue', '{ libelle: nomDuSoldeDOuverture(ligne.date, ligne.montant), source: "solde_d_ouverture" }', '{ libelle: nomDuSoldeDOuverture(ligne.date, ligne.montant), source: null }'],
    ['libelleEtSource : le solde tu, comme une ligne rattachée à rien', '  if (ligne[RATTACHEMENT_DU_SOLDE_D_OUVERTURE] != null) return { libelle: nomDuSoldeDOuverture(ligne.date, ligne.montant), source: "solde_d_ouverture" }\n', ''],
    ['libelleEtSource : le solde parmi les rattachements que toute ligne doit porter (le drapeau baissé tairait tout)',
      '!RATTACHEMENTS_D_UNE_LIGNE.every((c) => c in ligne)', '![...RATTACHEMENTS_D_UNE_LIGNE, RATTACHEMENT_DU_SOLDE_D_OUVERTURE].every((c) => c in ligne)'],
    ['libelleEtSource : le solde jugé sur la présence de sa clé, nulle comprise', '  if (ligne[RATTACHEMENT_DU_SOLDE_D_OUVERTURE] != null) return', '  if (RATTACHEMENT_DU_SOLDE_D_OUVERTURE in ligne) return'],
  ]
  for (const [quoi, avant, apres] of DERIVES) {
    it(`attrape ${quoi}`, () => {
      expect(ecarts(executer(bloc(planter(avant, apres)))).length).toBeGreaterThan(0)
    })
  }

  it('chaque fonction et chaque constante du bloc porte au moins une dérive plantée', () => {
    const visees = DERIVES.map(([quoi]) => quoi.split(' : ')[0])
    for (const nom of NOMS) expect(visees, nom).toContain(nom)
  })
})

// ── LE SCANNER : TOUTES LES LECTURES DE LA FONCTION ─────────────────────────────────────────────────────────────────────

/** Le code de la fonction, ses lignes de commentaire vidées : une lecture qu'un commentaire cite n'en est pas une. */
function code(source: string): string {
  return source.split('\n').map((l) => (l.trimStart().startsWith('//') ? '' : l)).join('\n')
}

// Les outils, chacun dans sa branche de `executerOutil` : le scanner les connaît tous, et un outil qu'il ne connaît pas est
// une faute — ses lectures seraient jugées sous le nom d'un autre.
// `lister_inventaire` (INV7, ligne 35) : offert le drapeau de l'inventaire levé seulement, sa branche existe dans les deux états.
// `lister_ecritures_libres` (EL6) : les écritures libres de l'expert-comptable, lues hors des outils au jeton de l'appelant.
const OUTILS = ['resume_dossier', 'lister_comptes', 'lister_ecritures', 'lister_pieces', 'points_a_traiter', 'lister_inventaire', 'lister_ecritures_libres'] as const
const HORS_DES_OUTILS = 'hors des outils'

/**
 * Les colonnes qui peuvent nommer le client d'une vente ou qui a payé : le tiers et le fichier d'une pièce, le libellé du
 * brouillon et ce que la validation y fige pour le FEC (la référence de la pièce — son fichier —, le compte auxiliaire et son
 * libellé — son tiers), le libellé que la banque a donné à un mouvement, le client d'une facture.
 */
const QUI_NOMMENT: Readonly<Record<string, readonly string[]>> = {
  pieces: ['tiers', 'nom_fichier'],
  ecritures_brouillon: ['libelle', 'piece_ref', 'comp_aux_num', 'comp_aux_lib'],
  lignes_bancaires: ['libelle', 'libelle_brut'],
  factures_emises: ['tiers_nom'],
  // MCB5g : le libellé d'un compte bancaire et la fin de son identifiant, des textes du cabinet que le client « Banque » lit.
  comptes_bancaires: ['libelle', 'fin_d_identifiant'],
  // INV7 : l'objet d'une régularisation d'inventaire et celui d'une provision, des textes du cabinet qui peuvent nommer un client
  // (le litige, la créance dépréciée) — l'assistant ne les lit pas (INV7-Q1).
  operations_inventaire: ['objet'],
  provisions: ['objet'],
  // EL6 : le libellé et le motif d'une écriture libre, et ses lignes (le libellé saisi d'un compte, `compte_lib`, y vit) — des
  // textes de l'expert qui peuvent nommer un client.
  ecritures_libres: ['libelle', 'motif', 'lignes'],
}
/**
 * Ce qui ne se lit jamais, ni déclaré ni passé : le client d'une facture (VF9c) ; le libellé de la banque (VF9CQ1 : il ne
 * parvient au modèle que recopié au brouillon, et passé) ; ce que la validation fige au brouillon pour le FEC.
 */
const JAMAIS = [
  'factures_emises.tiers_nom', 'lignes_bancaires.libelle', 'lignes_bancaires.libelle_brut',
  'ecritures_brouillon.piece_ref', 'ecritures_brouillon.comp_aux_num', 'ecritures_brouillon.comp_aux_lib',
  'comptes_bancaires.libelle', 'comptes_bancaires.fin_d_identifiant',
  'operations_inventaire.objet', 'provisions.objet',
  'ecritures_libres.libelle', 'ecritures_libres.motif',
]

type Passage = 'pieceVueParLeModele' | 'ecritureVueParLeModele'

/** Ce qu'un passage demande à la lecture qu'il reçoit, dans chacune de ses sélections : les rattachements, tels que le bloc les énumère. */
const CE_QUE_LE_PASSAGE_LIT: Readonly<Record<Passage, readonly string[]>> = {
  pieceVueParLeModele: ['pieces.type_piece'],
  ecritureVueParLeModele: [
    'ecritures_brouillon.libelle', ...deployee.RATTACHEMENTS_D_UNE_LIGNE.map((c) => `ecritures_brouillon.${c}`),
    'pieces.type_piece', 'pieces.date_piece', 'pieces.montant_ttc', 'lignes_bancaires.date', 'lignes_bancaires.montant',
    'lignes_bancaires.encaissements_de_factures', 'operations_caisse.genre', 'operations_caisse.date', 'operations_caisse.montant',
    'ecritures_libres.exercice', 'ecritures_libres.numero', 'ecritures_libres.date',
  ],
}
/**
 * Et la forme exacte de la pièce et du mouvement que `ecritureVueParLeModele` reçoit avec chaque ligne : embarqués À GAUCHE —
 * une ligne sans pièce, d'un mouvement du relevé ou d'une vente facturée, reste dans la liste, comme une ligne sans mouvement —,
 * et rien d'autre qu'eux : ni le tiers, ni le libellé de la banque. Le mouvement, depuis VF9CQ1B, avec son classement par ses
 * encaissements et ses lignes — leur compte, leur facture, leur encaissement, jamais leur libellé ni ce que la validation y
 * fige —, à gauche aussi : un mouvement sans ligne resterait.
 */
const MOUVEMENT_EMBARQUE = 'lignes_bancaires(date, montant, encaissements_de_factures, ecritures_brouillon(compte, facture_id, encaissement_id))'
/**
 * L'opération de caisse de chaque ligne (étape C5) : son genre, sa date, son montant — à gauche, et rien d'autre : ni sa
 * catégorie, dont le libellé est un texte du cabinet, ni les encaissements qu'elle reconnaît, ni sa pièce, ni ses auteurs.
 */
const OPERATION_EMBARQUEE = 'operations_caisse(genre, date, montant)'
/** L'écriture libre de chaque ligne (EL6) : son exercice, son rang, sa date — à gauche, et rien d'autre : ni son libellé ni son motif. */
const ECRITURE_LIBRE_EMBARQUEE = 'ecritures_libres(exercice, numero, date)'
const EMBARQUES = ['pieces(type_piece, date_piece, montant_ttc)', MOUVEMENT_EMBARQUE, OPERATION_EMBARQUEE, ECRITURE_LIBRE_EMBARQUEE]
/** MCB5g : la source de l'ouverture éclatée et le 512 de son compte bancaire, à gauche et rien d'autre, le drapeau levé seulement. */
const OUVERTURE_EMBARQUEE = ['ouverture_compte_bancaire_id', 'comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(compte)'] as const
/** BANQUE-NEUF : la source du solde d'ouverture d'un compte bancaire ajouté, sa seule colonne, `SOLDE_D_OUVERTURE_PREVU` levé seulement. */
const SOLDE_LU = 'compte_bancaire_ajoute_id'
/** L'appel du passage, tel que l'outil le fait sur ses lignes lues : une fois, et lui seul. */
const APPEL_DU_PASSAGE: Readonly<Record<Passage, string>> = {
  // ASSIST3-Q1 (A) : la pièce marquée d'abord, par le bloc, dans un dossier de santé ; l'identifiant d'une pièce ne part pas.
  pieceVueParLeModele: '((data ?? []) as Record<string, unknown>[]).map(({ id, ...piece }) => pieceVueParLeModele(pieceMarquee(piece, id, payees), sante))',
  ecritureVueParLeModele: '((data ?? []) as Record<string, unknown>[]).map((ligne) => ecritureVueParLeModele(ligneMarquee(ligne, payees), nommees, sante))',
}

interface LectureDeclaree {
  zone: string
  table: string
  nomme: readonly string[]
  nombre: number
  passage: Passage | null
  raison: string
}

/**
 * Les lectures qui rapportent un tiers, un nom de fichier ou un libellé du brouillon, AVEC LEUR NOMBRE. Celles d'un outil
 * qui rend ses lignes au modèle passent par le passage ; les autres disent pourquoi rien n'en sort.
 */
const LECTURES_QUI_NOMMENT: readonly LectureDeclaree[] = [
  {
    zone: 'lister_pieces', table: 'pieces', nomme: ['pieces.nom_fichier', 'pieces.tiers'], nombre: 1, passage: 'pieceVueParLeModele',
    raison: 'les pièces que l’outil rend : chacune passe d’abord par le passage, qui retire le tiers et le fichier d’une pièce de vente',
  },
  {
    zone: 'lister_ecritures', table: 'ecritures_brouillon', nomme: ['ecritures_brouillon.libelle'], nombre: 1, passage: 'ecritureVueParLeModele',
    raison: 'les lignes que l’outil rend, lues avec leurs rattachements, leur pièce et leur mouvement : chacune passe par le passage, qui écrit ce '
      + 'qui en sort — le libellé d’une ligne de pièce de vente, d’un crédit et d’un débit qui rend ou défait l’argent d’un client '
      + 'recomposé, celui d’une ligne rattachée à rien tu, celui d’une ligne de caisse recomposé de son opération ; le mouvement lu '
      + 'avec son classement et les comptes de ses lignes',
  },
  {
    zone: 'lister_ecritures_libres', table: 'ecritures_libres', nomme: ['ecritures_libres.lignes'], nombre: 1, passage: null,
    raison: 'les écritures libres de l’expert-comptable, lues au jeton de l’appelant pour lister_ecritures_libres (EL6) : leurs lignes '
      + 'jsonb portent le libellé saisi d’un compte (compte_lib), que le bloc ÉCRITURES LIBRES juge sans le recopier — il écrit ce qui '
      + 'sort de chaque ligne, son compte, son sens, ses centimes et son poste (agentComptableEcrituresLibres.test.ts)',
  },
  {
    zone: 'points_a_traiter', table: 'pieces', nomme: ['pieces.tiers'], nombre: 2, passage: null,
    raison: 'le tiers des pièces validées et à valider, que le lettrage fait à la main compare (bloc LETTRAGE MANUEL) : un calcul, '
      + 'qu’aucune clé ne rend — le contrat HTTP le juge sur des mondes qui remplissent chaque clé qui compte une pièce de vente',
  },
  {
    zone: 'points_a_traiter', table: 'ecritures_brouillon', nomme: ['ecritures_brouillon.libelle'], nombre: 1, passage: null,
    raison: 'le brouillon entier, sous la forme d’`EcritureRow` : aucun contrôle ne lit le libellé, aucune clé ne le rend',
  },
]

/**
 * Les ÉCRITURES de la fonction, toutes hors des outils, AVEC LEUR NOMBRE : aucun outil n'écrit (la première règle de la fonction,
 * que la consigne redit au modèle) ; seul le journal de consommation de l'assistant reçoit, de la fonction elle-même, ce que
 * chaque appel au modèle consomme (ASSIST-Q1, bloc CONSOMMATION) — une insertion, et sa reprise sans le dossier quand il est
 * retiré pendant la question. Rien n'en revient : ni au modèle, ni dans une réponse.
 */
const ECRITURES_DECLAREES: readonly { table: string; nombre: number; raison: string }[] = [{
  table: 'consommations_de_l_assistant', nombre: 2,
  raison: 'le journal de consommation (ASSIST-Q1) : des nombres de tokens, le cabinet, le dossier et le compte de la session, '
    + 'écrits sous la clé du service après chaque appel au modèle',
}]

interface Lecture { zone: string; table: string; selections: string[]; drapeaux: string[]; nomme: string[]; lues: string[]; position: number }

/**
 * La sélection d'une lecture : un texte, ou une CHAÎNE de choix entre des textes, chacun sous son drapeau (`A ? "…" : B ? "…" : "…"`,
 * depuis BANQUE-NEUF, 24/12/2026 : le solde d'ouverture d'un compte ajouté, sous `SOLDE_D_OUVERTURE_PREVU`, devant les comptes
 * bancaires) ; toute autre forme, nulle.
 */
function selectionsDe(argument: string): { selections: string[]; drapeaux: string[] } | null {
  const selections: string[] = []
  const drapeaux: string[] = []
  let reste = argument
  for (let choix = /^\s*([\w.]+)\s*\?\s*"([^"\\]*)"\s*:/.exec(reste); choix; choix = /^\s*([\w.]+)\s*\?\s*"([^"\\]*)"\s*:/.exec(reste)) {
    drapeaux.push(choix[1])
    selections.push(choix[2])
    reste = reste.slice(choix[0].length)
  }
  const dernier = /^\s*"([^"\\]*)"\s*[,)]/.exec(reste)
  return dernier ? { selections: [...selections, dernier[1]], drapeaux } : null
}

/** Découpe sur les virgules de premier niveau : `pieces(type_piece, date_piece)` est UNE entrée. */
function entrees(texte: string): string[] {
  const out: string[] = []
  let profondeur = 0
  let courant = ''
  for (const c of texte) {
    if (c === '(') profondeur++
    if (c === ')') profondeur--
    if (c === ',' && profondeur === 0) { out.push(courant.trim()); courant = '' } else courant += c
  }
  if (courant.trim()) out.push(courant.trim())
  return out
}

/**
 * Les colonnes d'une sélection, `table.colonne`, ressources embarquées comprises — à toute profondeur : depuis VF9CQ1B, le
 * mouvement d'une ligne embarque ses propres lignes ; une forme inconnue lève.
 */
function colonnesDe(table: string, selection: string): string[] {
  return entrees(selection).flatMap((e) => {
    if (/^\w+$/.test(e)) return [`${table}.${e}`]
    const embarquee = /^(\w+)(?:!(\w+))?(?:!inner)?\((.*)\)$/s.exec(e)
    if (embarquee && (embarquee[2] === undefined || embarquee[2] === 'inner' || indiceLu(table, embarquee[1], embarquee[2]))) {
      return colonnesDe(embarquee[1], embarquee[3])
    }
    throw new Error(`une sélection que le scanner ne sait pas lire : « ${e} »`)
  })
}

/** Un indice d'embarquement (`relation!indice(…)`) que le scanner lit : le NOM d'une clé étrangère entre les deux tables, telle que
 *  l'export ou une préparée la déclare (22/12/2026 : la préparée 69 pose une seconde clé entre le brouillon et les comptes
 *  bancaires, et `lister_ecritures` nomme celle de l'ouverture éclatée). Une colonne ou un autre mot en indice reste une forme
 *  qu'il ne sait pas lire. */
let clesDuSchema: ReturnType<typeof relationsDuSchema> | null = null
function indiceLu(table: string, embarquee: string, indice: string): boolean {
  clesDuSchema ??= relationsDuSchema([...fichiersDuSchema(), ...fichiersPrepares()])
  return clesDuSchema.some((r) => r.nom === indice
    && ((r.enfant === table && r.parent === embarquee) || (r.enfant === embarquee && r.parent === table)))
}

/** Les branches des outils dans le code, et la faute d'un outil inconnu ou introuvable. */
function zonesDe(texte: string): { zones: { nom: string; debut: number; fin: number }[]; fautes: string[] } {
  const fautes: string[] = []
  const marques = [...texte.matchAll(/^ {2}if \(nom === "(\w+)"\) \{$/gm)]
  const inconnus = marques.map((m) => m[1]).filter((n) => !(OUTILS as readonly string[]).includes(n))
  if (inconnus.length > 0) fautes.push(`un outil que le scanner ne connaît pas : ${inconnus.join(', ')}`)
  for (const nom of OUTILS) {
    const n = marques.filter((m) => m[1] === nom).length
    if (n !== 1) fautes.push(`la branche de ${nom} trouvée ${n} fois`)
  }
  const finDesOutils = texte.indexOf('  return { erreur: `Outil inconnu : ${nom}` }')
  if (finDesOutils < 0) fautes.push('la fin des outils introuvable')
  const zones = marques.map((m, i) => ({ nom: m[1], debut: m.index, fin: i + 1 < marques.length ? marques[i + 1].index : finDesOutils }))
  return { zones, fautes }
}

/** Toutes les lectures de la fonction : chaque `.from(`, sa table et sa sélection ; une forme inconnue est une faute. */
function lecturesDe(source: string): { lectures: Lecture[]; fautes: string[] } {
  const texte = code(source)
  const { zones, fautes } = zonesDe(texte)
  const lectures: Lecture[] = []
  const ecritures = new Map<string, number>()
  const departs = [...texte.matchAll(/\.(from|rpc)\(/g)].map((m) => ({ genre: m[1], position: m.index }))
  for (const [i, depart] of departs.entries()) {
    if (depart.genre !== 'from') continue
    const ou = `ligne ${texte.slice(0, depart.position).split('\n').length}`
    const zone = zones.find((z) => depart.position > z.debut && depart.position < z.fin)?.nom ?? HORS_DES_OUTILS
    // La chaîne de la lecture s'arrête au `.from(` ou au `.rpc(` suivant : une sélection plus loin est celle d'une autre.
    const chaine = texte.slice(depart.position, departs[i + 1]?.position ?? texte.length)
    const table = /^\.from\(\s*"(\w+)"\s*\)/.exec(chaine)?.[1]
    if (!table) { fautes.push(`${ou} : une table qui n’est pas un texte littéral`); continue }
    const s = chaine.indexOf('.select(')
    // Une insertion déclarée, hors des outils, sans sélection : rien n'en revient.
    if (s < 0 && /^\.from\(\s*"\w+"\s*\)\s*\.insert\(/.test(chaine) && zone === HORS_DES_OUTILS
        && ECRITURES_DECLAREES.some((e) => e.table === table)) {
      ecritures.set(table, (ecritures.get(table) ?? 0) + 1)
      continue
    }
    if (s < 0) { fautes.push(`${ou} : ${table} sans sélection — une écriture, ou une forme que le scanner ne sait pas lire`); continue }
    const argument = chaine.slice(s + '.select('.length)
    const lue = selectionsDe(argument)
    if (!lue) { fautes.push(`${ou} : la sélection de ${table} n’est ni un texte ni le choix entre des textes`); continue }
    const { selections, drapeaux } = lue
    if (selections.some((t) => entrees(t).includes('*'))) { fautes.push(`${ou} : ${table} lue en entier (*)`); continue }
    let lues: string[]
    try {
      lues = [...new Set(selections.flatMap((t) => colonnesDe(table, t)))].sort()
    } catch (e) {
      fautes.push(`${ou} : ${(e as Error).message}`)
      continue
    }
    const nomme = lues.filter((c) => {
      const [t, colonne] = c.split('.')
      return (QUI_NOMMENT[t] ?? []).includes(colonne)
    })
    lectures.push({ zone, table, selections, drapeaux, nomme, lues, position: depart.position })
  }
  for (const e of ECRITURES_DECLAREES) {
    const n = ecritures.get(e.table) ?? 0
    if (n !== e.nombre) fautes.push(`${e.table} : ${n} écriture(s) déclarée(s) trouvée(s) hors des outils, ${e.nombre} attendue(s)`)
  }
  return { lectures, fautes }
}

/** Les fautes du scanner sur une source : rien ne nomme le client d'une vente hors du passage ou d'une déclaration. */
function fautesDe(source: string): string[] {
  const { lectures, fautes } = lecturesDe(source)
  const texte = code(source)
  const { zones } = zonesDe(texte)
  // Le plancher : un scanner qui ne voit plus les lectures de la fonction ne dirait « zéro faute » que parce qu'il est aveugle.
  if (lectures.length < 45) fautes.push(`${lectures.length} lecture(s) vue(s), sous le plancher de 45 : le scanner est aveugle`)
  for (const l of lectures) {
    for (const c of l.nomme) if (JAMAIS.includes(c)) fautes.push(`${l.zone} : ${c} ne se lit jamais`)
  }
  const nommantes = lectures.filter((l) => l.nomme.some((c) => !JAMAIS.includes(c)))
  for (const d of LECTURES_QUI_NOMMENT) {
    const siennes = nommantes.filter((l) => l.zone === d.zone && l.table === d.table && JSON.stringify(l.nomme) === JSON.stringify([...d.nomme].sort()))
    if (siennes.length !== d.nombre) fautes.push(`${d.zone} · ${d.table} · ${d.nomme.join(', ')} : ${siennes.length} lecture(s) au lieu de ${d.nombre}`)
    if (d.passage === null) continue
    // Ce que le passage lit, chaque sélection le porte.
    for (const l of siennes) {
      for (const t of l.selections) {
        // Une colonne de la table lue se cherche à son premier niveau (VF9CQ1B) : les lignes du mouvement, embarquées, portent
        // aussi une facture et un encaissement, qui ne sont pas les rattachements de la ligne.
        const lues = colonnesDe(d.table, t)
        const premierNiveau = entrees(t).filter((e) => /^\w+$/.test(e)).map((e) => `${d.table}.${e}`)
        const manque = CE_QUE_LE_PASSAGE_LIT[d.passage].filter((c) => !(c.startsWith(`${d.table}.`) ? premierNiveau : lues).includes(c))
        if (manque.length > 0) fautes.push(`${d.zone} : une sélection sans ${manque.join(', ')}, que ${d.passage} lit`)
        if (d.passage === 'ecritureVueParLeModele') {
          for (const forme of EMBARQUES) {
            if (!entrees(t).includes(forme)) fautes.push(`${d.zone} : la sélection ne porte pas ${forme} (à gauche, et rien d’autre)`)
          }
        }
      }
      // MCB5g : les lignes se lisent sous le drapeau des comptes bancaires — levé, la source de l'ouverture éclatée et le 512
      // de son compte, à gauche, rien d'autre du compte ; baissé, ni l'une ni l'autre : la colonne n'existe pas avant la migration.
      // BANQUE-NEUF (24/12/2026) : et, devant lui, sous le drapeau du solde d'ouverture d'un compte ajouté — levé, la sélection des
      // comptes bancaires et la seule colonne de sa source, rien d'embarqué de plus ; ni l'une ni l'autre sélection d'après ne la lit.
      if (d.passage === 'ecritureVueParLeModele') {
        const [soldeLeve, levee, baissee] = l.selections
        if (JSON.stringify(l.drapeaux) !== JSON.stringify(['SOLDE_D_OUVERTURE_PREVU', 'COMPTES_BANCAIRES_PREVUS']) || l.selections.length !== 3) {
          fautes.push(`${d.zone} : les lignes ne se lisent pas sous le drapeau du solde d’ouverture, puis celui des comptes bancaires`)
        } else {
          for (const forme of OUVERTURE_EMBARQUEE) {
            if (!entrees(levee).includes(forme)) fautes.push(`${d.zone} : le drapeau levé, la sélection ne porte pas ${forme}`)
          }
          if (entrees(baissee).some((e) => e === OUVERTURE_EMBARQUEE[0] || e.startsWith('comptes_bancaires'))) {
            fautes.push(`${d.zone} : le drapeau baissé, la sélection lit l’ouverture éclatée, que la base n’a pas encore`)
          }
          if (JSON.stringify(entrees(soldeLeve)) !== JSON.stringify([...entrees(levee), SOLDE_LU])) {
            fautes.push(`${d.zone} : le solde d’ouverture levé, la sélection n’est pas celle des comptes bancaires et ${SOLDE_LU}`)
          }
          if ([levee, baissee].some((t) => entrees(t).includes(SOLDE_LU))) {
            fautes.push(`${d.zone} : le solde d’ouverture baissé, la sélection lit ${SOLDE_LU}, que la base n’a pas encore`)
          }
        }
      }
    }
    // Et l'outil ne rend ses lignes que passées : `data` ne sert qu'à les lire, puis à les passer, une fois.
    const zone = zones.find((z) => z.nom === d.zone)
    const corps = zone ? texte.slice(zone.debut, zone.fin) : ''
    const usages = [...corps.matchAll(/\bdata\b/g)].length
    const lue = (corps.match(/const \{ data, error, count \} = await q\./g) ?? []).length
    const passee = corps.split(APPEL_DU_PASSAGE[d.passage]).length - 1
    if (lue !== 1 || passee !== 1 || usages !== 2) {
      fautes.push(`${d.zone} : ses lignes lues ne partent pas toutes par ${d.passage} (lues ${lue}, passées ${passee}, ${usages} usage(s) de data)`)
    }
  }
  for (const l of nommantes) {
    const declaree = LECTURES_QUI_NOMMENT.some((d) => l.zone === d.zone && l.table === d.table && JSON.stringify(l.nomme) === JSON.stringify([...d.nomme].sort()))
    if (!declaree) fautes.push(`${l.zone} : une lecture de ${l.table} qui rapporte ${l.nomme.join(', ')}, ni passée ni déclarée`)
  }
  return fautes
}

describe('agent-comptable : tout ce qui peut nommer le client d’une vente passe par le bloc PIÈCES DE VENTE (étape VF9C-Q1)', () => {
  it('part de TOUTES les lectures de la fonction, sous le plancher : chaque outil, et hors des outils', () => {
    const { lectures, fautes } = lecturesDe(sourceDeployee())
    expect(fautes).toEqual([])
    expect(lectures.length).toBeGreaterThanOrEqual(45)
    for (const zone of [...OUTILS, HORS_DES_OUTILS]) expect(lectures.some((l) => l.zone === zone), zone).toBe(true)
    // Les lectures qui nomment, telles que le scanner les voit, une à une.
    expect(lectures.filter((l) => l.nomme.length > 0).map((l) => `${l.zone} · ${l.table} · ${l.nomme.join(', ')}`)).toEqual([
      'lister_ecritures · ecritures_brouillon · ecritures_brouillon.libelle',
      'lister_pieces · pieces · pieces.nom_fichier, pieces.tiers',
      'lister_ecritures_libres · ecritures_libres · ecritures_libres.lignes',
      'points_a_traiter · pieces · pieces.tiers',
      'points_a_traiter · pieces · pieces.tiers',
      'points_a_traiter · ecritures_brouillon · ecritures_brouillon.libelle',
    ])
  })

  // ÉTAPE C13 : `points_a_traiter` lit les opérations de caisse du dossier, pour les paiements de pièces par la caisse. Le
  // scanner la voit, et elle ne rapporte rien qui nomme : ni la pièce qu'une opération paie, ni sa catégorie, ni ses auteurs.
  it('voit la lecture des opérations de caisse de points_a_traiter (étape C13), qui ne rapporte rien qui nomme', () => {
    const { lectures } = lecturesDe(sourceDeployee())
    const caisse = lectures.filter((l) => l.zone === 'points_a_traiter' && l.table === 'operations_caisse')
    expect(caisse.map((l) => l.lues)).toEqual([[
      'operations_caisse.date', 'operations_caisse.genre', 'operations_caisse.id', 'operations_caisse.montant', 'operations_caisse.piece_id',
      'operations_caisse.remplace_id', 'operations_caisse.retire_le',
    ]])
    expect(caisse[0].nomme).toEqual([])
  })

  it('chaque lecture qui nomme passe par le passage, ou se déclare avec sa raison et son nombre : aucune faute sur la vraie source', () => {
    expect(fautesDe(sourceDeployee())).toEqual([])
    for (const d of LECTURES_QUI_NOMMENT) expect(d.raison.length, `${d.zone} · ${d.table}`).toBeGreaterThan(40)
  })

  // ASSIST-Q1 : la fonction note sa consommation, hors des outils, dans le seul journal ; une écriture de plus, dans un outil,
  // ou dans une autre table, se voit — défauts plantés.
  it('les écritures de la fonction : le journal de consommation, hors des outils, au nombre près — défauts plantés', () => {
    const vraie = sourceDeployee()
    expect(ECRITURES_DECLAREES.every((e) => e.raison.length > 40)).toBe(true)
    const uneDePlus = vraie.replace('    if (erreur && codeDeLErreur(erreur) === "23503") {',
      '    await admin.from("consommations_de_l_assistant").insert(ligne)\n    if (erreur && codeDeLErreur(erreur) === "23503") {')
    expect(uneDePlus).not.toBe(vraie)
    expect(lecturesDe(uneDePlus).fautes).toEqual(['consommations_de_l_assistant : 3 écriture(s) déclarée(s) trouvée(s) hors des outils, 2 attendue(s)'])
    const ailleurs = vraie.replace('erreur = (await admin.from("consommations_de_l_assistant").insert({ ...ligne, dossier_id: null })).error',
      'erreur = (await admin.from("pieces").insert({ ...ligne, dossier_id: null })).error')
    expect(ailleurs).not.toBe(vraie)
    expect(lecturesDe(ailleurs).fautes.join('\n')).toMatch(/pieces sans sélection — une écriture/)
  })

  // Un scanner qui rend « aucune faute » sur la vraie source n'a rien prouvé tant qu'on ne l'a pas vu en rendre : chaque
  // défaut ci-dessous est posé dans la vraie source, en mémoire.
  const source = sourceDeployee()
  const SELECTION_DES_LIGNES = 'piece_id, ligne_bancaire_id, facture_id, encaissement_id, immobilisation_id, vehicule_id, declaration_tva_id, cotisation_id, operation_caisse_id, ecriture_libre_id, ecritures_libres(exercice, numero, date), operations_caisse(genre, date, montant), pieces(type_piece, date_piece, montant_ttc), lignes_bancaires(date, montant, encaissements_de_factures, ecritures_brouillon(compte, facture_id, encaissement_id))"'
  /**
   * Depuis MCB5g, `lister_ecritures` lit ses lignes sous deux sélections (le drapeau des comptes bancaires : levé, la source de
   * l'ouverture éclatée et le 512 de son compte) : une ancre qui paraît dans les deux se plante dans CHACUNE, à part — le
   * scanner juge chaque sélection. Une ancre unique, comme avant.
   */
  const chacune = (texte: string, [[avant, apres]]: readonly (readonly [string, string])[]): string[] => {
    const morceaux = texte.split(avant)
    if (morceaux.length - 1 === 1) return [muter(texte, [[avant, apres]])]
    // Trois depuis BANQUE-NEUF (la sélection du solde d'ouverture devant les deux d'hier).
    if (morceaux.length - 1 < 2 || morceaux.length - 1 > 3) throw new Error(`ancre trouvée ${morceaux.length - 1} fois : ${avant.slice(0, 80)}`)
    return morceaux.slice(1).map((_, i) => morceaux.slice(0, i + 1).join(avant) + apres + morceaux.slice(i + 1).join(avant))
  }
  const LEVEE = 'encaissement_id)), ouverture_compte_bancaire_id, comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(compte)" : "'
  const SOLDE_LEVE = 'encaissement_id)), ouverture_compte_bancaire_id, comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(compte), compte_bancaire_ajoute_id"'
  const SOLDE_LEVE_ENTIER = source.slice(source.indexOf('SOLDE_D_OUVERTURE_PREVU ? "date, compte,'), source.indexOf('COMPTES_BANCAIRES_PREVUS ? "date, compte, libelle, sens, montant, piece_id, ligne_bancaire_id, facture_id'))
  const DEFAUTS: readonly (readonly [quoi: string, mutee: () => string | string[]])[] = [
    ['une lecture de plus du tiers, dans resume_dossier', () => chacune(source, [[
      'admin.from("pieces").select("id", { count: "exact", head: true }).eq("dossier_id", dossierId).eq("statut", "a_valider"),',
      'admin.from("pieces").select("id, tiers", { count: "exact", head: true }).eq("dossier_id", dossierId).eq("statut", "a_valider"),']])],
    ['lister_pieces rend ses pièces sans le passage', () => chacune(source, [[
      '    const lues = ((data ?? []) as Record<string, unknown>[]).map(({ id, ...piece }) => pieceVueParLeModele(pieceMarquee(piece, id, payees), sante))\n', '    const lues = ((data ?? []) as Record<string, unknown>[])\n']])],
    // ASSIST3-Q1 (A) : la marque oubliée en santé — la pièce qu'un crédit paie partirait avec son tiers.
    ['lister_pieces passe ses pièces sans leur marque', () => chacune(source, [[
      'pieceVueParLeModele(pieceMarquee(piece, id, payees), sante)', 'pieceVueParLeModele(piece, sante)']])],
    ['lister_ecritures passe ses lignes sans leur marque', () => chacune(source, [[
      'ecritureVueParLeModele(ligneMarquee(ligne, payees), nommees, sante)', 'ecritureVueParLeModele(ligne, nommees, sante)']])],
    // Réancré à VF9CQ1 : l'outil n'a plus qu'un retour, après le passage.
    ['lister_ecritures rend aussi les lignes lues, sans le passage', () => chacune(source, [[
      '    return resultatListe(lignes, count, "ecritures")\n', '    return resultatListe(nommees ? lignes : data, count, "ecritures")\n']])],
    // Les trois défauts de la pièce embarquée, réancrés à VF9CQ1 : une seule sélection, la pièce et le mouvement embarqués.
    ['la pièce embarquée qui rapporte son tiers', () => chacune(source, [[
      'pieces(type_piece, date_piece, montant_ttc), lignes_bancaires', 'pieces(type_piece, date_piece, montant_ttc, tiers), lignes_bancaires']])],
    ['la pièce embarquée oubliée d’une des deux sélections', () => chacune(source, [[
      `, pieces(type_piece, date_piece, montant_ttc), ${MOUVEMENT_EMBARQUE}"`, `, ${MOUVEMENT_EMBARQUE}"`]])],
    ['la pièce embarquée en jointure interne : une ligne sans pièce disparaîtrait', () => chacune(source, [[
      'pieces(type_piece, date_piece, montant_ttc), lignes_bancaires', 'pieces!inner(type_piece, date_piece, montant_ttc), lignes_bancaires']])],
    ['une sélection par une variable', () => chacune(source, [[
      'admin.from("categories").select("id, libelle", { count: "exact" })', 'admin.from("categories").select(colonnes, { count: "exact" })']])],
    ['une pièce lue en entier (*)', () => chacune(source, [[
      'admin.from("pieces").select("id, tiers, confiance", { count: "exact" })', 'admin.from("pieces").select("*", { count: "exact" })']])],
    ['une troisième lecture du tiers dans points_a_traiter', () => chacune(source, [[
      'admin.from("lettrages_manuels").select("id, groupe, piece_id, compte", { count: "exact" })', 'admin.from("pieces").select("id, groupe, tiers, compte", { count: "exact" })']])],
    ['le client d’une facture lu', () => chacune(source, [[
      'admin.from("factures_emises").select("id, type, numero", { count: "exact" })', 'admin.from("factures_emises").select("id, type, numero, tiers_nom", { count: "exact" })']])],
    // INV7 : l'objet d'une régularisation, ou d'une provision, lu — un texte du cabinet qui peut nommer un client.
    ['l’objet d’une régularisation d’inventaire lu', () => chacune(source, [[
      'appelant.from("operations_inventaire").select("id, dossier_id, exercice, nature,', 'appelant.from("operations_inventaire").select("id, dossier_id, exercice, objet, nature,']])],
    ['l’objet d’une provision lu', () => chacune(source, [[
      'appelant.from("provisions").select("id, dossier_id, genre,', 'appelant.from("provisions").select("id, dossier_id, genre, objet,']])],
    ['un outil que le scanner ne connaît pas', () => chacune(source, [[
      '  if (nom === "points_a_traiter") {\n', '  if (nom === "lister_clients") {\n    return {}\n  }\n\n  if (nom === "points_a_traiter") {\n']])],
    ['une table nommée par une variable', () => chacune(source, [[
      'admin.from("soldes_reportes").select(', 'admin.from(tableDesSoldes).select(']])],
    ['le scanner aveugle : plus aucune lecture reconnue', () => source.replaceAll('.from(', '.de(')],
    // VF9CQ1 : le mouvement de chaque ligne, ses rattachements, le libellé de la banque, ce que la validation fige au brouillon.
    // Réancrés à VF9CQ1B : le mouvement embarqué porte aussi son classement et ses lignes.
    ['le mouvement embarqué qui rapporte son libellé', () => chacune(source, [['lignes_bancaires(date, montant, ', 'lignes_bancaires(date, montant, libelle, ']])],
    ['le mouvement embarqué qui rapporte son libellé brut', () => chacune(source, [['lignes_bancaires(date, montant, ', 'lignes_bancaires(date, montant, libelle_brut, ']])],
    ['le mouvement de chaque ligne oublié', () => chacune(source, [[`, ${MOUVEMENT_EMBARQUE}"`, '"']])],
    ['le mouvement de chaque ligne lu sans son montant', () => chacune(source, [['lignes_bancaires(date, montant, ', 'lignes_bancaires(date, ']])],
    ['le mouvement de chaque ligne en jointure interne : une ligne sans mouvement disparaîtrait', () => chacune(source, [['lignes_bancaires(date, montant, ', 'lignes_bancaires!inner(date, montant, ']])],
    // VF9CQ1B : le classement du mouvement et ses lignes, lus avec lui ; jamais leur libellé ni ce que la validation y fige.
    ['le classement du mouvement non lu', () => chacune(source, [['lignes_bancaires(date, montant, encaissements_de_factures, ', 'lignes_bancaires(date, montant, ']])],
    ['les lignes du mouvement non lues', () => chacune(source, [['encaissements_de_factures, ecritures_brouillon(compte, facture_id, encaissement_id))"', 'encaissements_de_factures)"']])],
    ['les lignes du mouvement lues sans leur compte', () => chacune(source, [['ecritures_brouillon(compte, facture_id, encaissement_id))"', 'ecritures_brouillon(facture_id, encaissement_id))"']])],
    ['les lignes du mouvement lues sans leur facture', () => chacune(source, [['ecritures_brouillon(compte, facture_id, encaissement_id))"', 'ecritures_brouillon(compte, encaissement_id))"']])],
    ['les lignes du mouvement lues sans leur encaissement', () => chacune(source, [['ecritures_brouillon(compte, facture_id, encaissement_id))"', 'ecritures_brouillon(compte, facture_id))"']])],
    ['les lignes du mouvement lues avec leur libellé', () => chacune(source, [['ecritures_brouillon(compte, facture_id, encaissement_id))"', 'ecritures_brouillon(compte, libelle, facture_id, encaissement_id))"']])],
    ['les lignes du mouvement lues avec leur référence de pièce figée', () => chacune(source, [['ecritures_brouillon(compte, facture_id, encaissement_id))"', 'ecritures_brouillon(compte, piece_ref, facture_id, encaissement_id))"']])],
    ['les lignes du mouvement lues avec leur compte auxiliaire figé', () => chacune(source, [['ecritures_brouillon(compte, facture_id, encaissement_id))"', 'ecritures_brouillon(compte, comp_aux_lib, facture_id, encaissement_id))"']])],
    ['les lignes du mouvement en jointure interne', () => chacune(source, [['ecritures_brouillon(compte, facture_id, encaissement_id))"', 'ecritures_brouillon!inner(compte, facture_id, encaissement_id))"']])],
    ['les lignes du mouvement désignées sous une forme que le scanner ne sait pas lire', () => chacune(source, [['ecritures_brouillon(compte, facture_id, encaissement_id))"', 'ecritures_brouillon!ligne_bancaire_id(compte, facture_id, encaissement_id))"']])],
    ['les lignes du mouvement lues en entier (*)', () => chacune(source, [['ecritures_brouillon(compte, facture_id, encaissement_id))"', 'ecritures_brouillon(*))"']])],
    ['le mouvement de chaque ligne embarquant aussi ses encaissements', () => chacune(source, [['encaissement_id))"', 'encaissement_id), encaissements_factures(id))"']])],
    ...['ligne_bancaire_id', 'facture_id', 'encaissement_id', 'immobilisation_id', 'vehicule_id', 'declaration_tva_id', 'cotisation_id', 'operation_caisse_id', 'ecriture_libre_id'].map((c) => [
      `le rattachement ${c} non lu`, () => chacune(source, [[SELECTION_DES_LIGNES, SELECTION_DES_LIGNES.replace(`, ${c}`, '')]]),
    ] as const),
    // Le relevé se lit sous deux formes depuis MCB5 (la colonne `compte_bancaire_id`, le drapeau levé seulement) : chacune
    // se mute à part.
    ['le libellé de la banque lu par points_a_traiter', () => chacune(source, [[
      'ventilee, encaissements_de_factures, declaration_tva_id", {', 'ventilee, encaissements_de_factures, declaration_tva_id, libelle", {']])],
    ['le libellé de la banque lu par points_a_traiter, les comptes bancaires prévus', () => chacune(source, [[
      'encaissements_de_factures, declaration_tva_id, compte_bancaire_id", {', 'encaissements_de_factures, declaration_tva_id, compte_bancaire_id, libelle", {']])],
    ['la référence de pièce que la validation fige, lue', () => chacune(source, [[
      'select("date, compte, libelle, sens, montant, piece_id, ligne_bancaire_id, statut,', 'select("date, compte, libelle, sens, montant, piece_id, piece_ref, ligne_bancaire_id, statut,']])],
    ['le compte auxiliaire que la validation fige, lu', () => chacune(source, [[
      'select("date, compte, libelle, sens, montant, piece_id, ligne_bancaire_id, statut,', 'select("date, compte, libelle, sens, montant, piece_id, comp_aux_lib, ligne_bancaire_id, statut,']])],
    ['lister_ecritures passe ses lignes sans ce que le dossier sait de ses ventes', () => chacune(source, [[
      '.map((ligne) => ecritureVueParLeModele(ligneMarquee(ligne, payees), nommees, sante))', '.map((ligne) => ecritureVueParLeModele(ligneMarquee(ligne, payees), null, sante))']])],
    // Étape C5 : l'opération de caisse de chaque ligne — son genre, sa date, son montant, rien d'autre, à gauche.
    ['l’opération de caisse de chaque ligne oubliée', () => chacune(source, [[`, ${OPERATION_EMBARQUEE}, pieces(`, ', pieces(']])],
    ['l’opération de caisse lue sans son genre', () => chacune(source, [[OPERATION_EMBARQUEE, 'operations_caisse(date, montant)']])],
    ['l’opération de caisse lue sans son montant', () => chacune(source, [[OPERATION_EMBARQUEE, 'operations_caisse(genre, date)']])],
    ['l’opération de caisse lue avec sa catégorie', () => chacune(source, [[OPERATION_EMBARQUEE, 'operations_caisse(genre, date, montant, categorie_id)']])],
    ['l’opération de caisse lue avec le libellé de sa catégorie', () => chacune(source, [[OPERATION_EMBARQUEE, 'operations_caisse(genre, date, montant, categories(libelle))']])],
    ['l’opération de caisse lue avec la pièce qu’elle paie', () => chacune(source, [[OPERATION_EMBARQUEE, 'operations_caisse(genre, date, montant, pieces(tiers))']])],
    ['l’opération de caisse en jointure interne : une ligne sans opération disparaîtrait', () => chacune(source, [[OPERATION_EMBARQUEE, 'operations_caisse!inner(genre, date, montant)']])],
    ['l’opération de caisse lue en entier (*)', () => chacune(source, [[OPERATION_EMBARQUEE, 'operations_caisse(*)']])],
    // EL6 : l'écriture libre de chaque ligne — son exercice, son rang, sa date, rien d'autre, à gauche ; et la lecture de l'outil.
    ['l’écriture libre de chaque ligne oubliée', () => chacune(source, [[`, ${ECRITURE_LIBRE_EMBARQUEE}, operations_caisse(`, ', operations_caisse(']])],
    ['l’écriture libre lue avec son libellé', () => chacune(source, [[ECRITURE_LIBRE_EMBARQUEE, 'ecritures_libres(exercice, numero, date, libelle)']])],
    ['l’écriture libre lue avec son motif', () => chacune(source, [[ECRITURE_LIBRE_EMBARQUEE, 'ecritures_libres(exercice, numero, date, motif)']])],
    ['l’écriture libre lue sans son rang', () => chacune(source, [[ECRITURE_LIBRE_EMBARQUEE, 'ecritures_libres(exercice, date)']])],
    ['l’écriture libre en jointure interne : une ligne sans elle disparaîtrait', () => chacune(source, [[ECRITURE_LIBRE_EMBARQUEE, 'ecritures_libres!inner(exercice, numero, date)']])],
    ['l’écriture libre lue en entier (*)', () => chacune(source, [[ECRITURE_LIBRE_EMBARQUEE, 'ecritures_libres(*)']])],
    ['lister_ecritures_libres lit le libellé', () => chacune(source, [[
      'select("id, dossier_id, exercice, numero, date, lignes, avec_extourne, piece_citee_id"', 'select("id, dossier_id, exercice, numero, date, libelle, lignes, avec_extourne, piece_citee_id"']])],
    ['lister_ecritures_libres lit le motif', () => chacune(source, [[
      'select("id, dossier_id, exercice, numero, date, lignes, avec_extourne, piece_citee_id"', 'select("id, dossier_id, exercice, numero, date, motif, lignes, avec_extourne, piece_citee_id"']])],
    ['lister_ecritures_libres lit la table entière (*)', () => chacune(source, [[
      'select("id, dossier_id, exercice, numero, date, lignes, avec_extourne, piece_citee_id"', 'select("*"']])],
    ['une seconde lecture des lignes d’une écriture libre, ailleurs', () => chacune(source, [[
      'admin.from("categories").select("id, libelle", { count: "exact" })', 'admin.from("ecritures_libres").select("id, lignes", { count: "exact" })']])],
    // Étape C13 : les opérations de caisse que lit points_a_traiter, sans rien qui nomme.
    ['les paiements par la caisse lus avec le tiers de leur pièce', () => chacune(source, [[
      'admin.from("operations_caisse").select("id, genre, piece_id, date, montant, retire_le, remplace_id",',
      'admin.from("operations_caisse").select("id, genre, piece_id, date, montant, retire_le, remplace_id, pieces(tiers)",']])],
    ['les paiements par la caisse lus en entier (*)', () => chacune(source, [[
      'admin.from("operations_caisse").select("id, genre, piece_id, date, montant, retire_le, remplace_id",', 'admin.from("operations_caisse").select("*",']])],
    // MCB5g : la sélection du drapeau levé — le compte bancaire de l'ouverture, son 512 et rien d'autre.
    ['le compte bancaire de l’ouverture lu avec son libellé', () => muter(source, [[LEVEE, LEVEE.replace('(compte)', '(compte, libelle)')]])],
    ['le compte bancaire de l’ouverture lu avec la fin de son identifiant', () => muter(source, [[LEVEE, LEVEE.replace('(compte)', '(compte, fin_d_identifiant)')]])],
    ['le compte bancaire de l’ouverture lu en entier (*)', () => muter(source, [[LEVEE, LEVEE.replace('(compte)', '(*)')]])],
    ['la source de l’ouverture non lue, le drapeau levé', () => chacune(source, [[LEVEE, 'encaissement_id)), comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(compte)" : "']])],
    ['le compte de l’ouverture non lu, le drapeau levé', () => chacune(source, [[LEVEE, 'encaissement_id)), ouverture_compte_bancaire_id" : "']])],
    ['le compte de l’ouverture en jointure interne : une ligne sans compte disparaîtrait', () => muter(source, [[LEVEE, LEVEE.replace('_compte_bancaire(compte)', '_compte_bancaire!inner(compte)')]])],
    // La relation qui ne se nomme plus : PostgREST la refuserait dès la préparée 69 en base (PGRST201).
    ['le compte de l’ouverture embarqué sans nommer sa relation', () => muter(source, [[LEVEE, LEVEE.replace('comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(', 'comptes_bancaires(')]])],
    // BANQUE-NEUF : la sélection du solde d'ouverture levé — celle des comptes bancaires et la seule colonne de sa source.
    ['la source du solde d’ouverture non lue, son drapeau levé', () => muter(source, [[SOLDE_LEVE, SOLDE_LEVE.replace(', compte_bancaire_ajoute_id"', '"')]])],
    ['le compte bancaire du solde d’ouverture embarqué', () => muter(source, [[SOLDE_LEVE, SOLDE_LEVE.replace(', compte_bancaire_ajoute_id"', ', compte_bancaire_ajoute_id, comptes_bancaires!ecritures_brouillon_compte_bancaire_ajoute(libelle)"')]])],
    ['le solde d’ouverture levé, l’ouverture éclatée oubliée', () => muter(source, [[SOLDE_LEVE, SOLDE_LEVE.replace(', ouverture_compte_bancaire_id, comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(compte)', '')]])],
    ['la source du solde d’ouverture lue sous les comptes bancaires seuls : la colonne n’existe pas avant la migration', () => muter(source, [[LEVEE, LEVEE.replace('(compte)" : "', '(compte), compte_bancaire_ajoute_id" : "')]])],
    ['la source du solde d’ouverture lue le drapeau baissé', () => chacune(source, [[
      'encaissement_id))", { count: "exact" }).eq("dossier_id", dossierId)', 'encaissement_id)), compte_bancaire_ajoute_id", { count: "exact" }).eq("dossier_id", dossierId)']])],
    ['les drapeaux de la sélection inversés', () => muter(source, [['select(SOLDE_D_OUVERTURE_PREVU ? "', 'select(COMPTES_BANCAIRES_PREVUS ? "']])],
    ['la sélection du solde d’ouverture retirée', () => muter(source, [[SOLDE_LEVE_ENTIER, '']])],
    ['la source de l’ouverture lue le drapeau baissé : la colonne n’existe pas avant la migration', () => chacune(source, [[
      'encaissement_id))", { count: "exact" }).eq("dossier_id", dossierId)', 'encaissement_id)), ouverture_compte_bancaire_id, comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(compte)", { count: "exact" }).eq("dossier_id", dossierId)']])],
  ]
  for (const [quoi, mutee] of DEFAUTS) {
    it(`voit ${quoi}`, () => {
      const mutees = [mutee()].flat()
      expect(mutees.length).toBeGreaterThan(0)
      for (const m of mutees) expect(fautesDe(m).length).toBeGreaterThan(0)
    })
  }
})
