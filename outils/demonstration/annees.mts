// LES DEUX ANNÉES DU DOSSIER DE DÉMONSTRATION (sorties de script.mts le 02/12/2026, DEMO8, à l'identique) : l'année 2025 et
// l'année 2026 telles que le script les joue, tirées de la répétition (src/test/repetitionTiree.ts), sans aucune base. Pur : le
// script les écrit dans une réplique, et src/lib/derouleDeLaDemonstration.test.ts y recalcule les chiffres que DEROULE.md annonce.
import type { ANouveau, Categorie, CotisationDeclaree, OperationCaisse, Piece, PaiementAssuranceMaladie } from '../../src/lib/types'
import { genererEcheancier } from '../../src/lib/emprunts'
import { AUTRE, D, NATURE_MATERIEL, tirerLAnnee, LOYER, type AnneeTiree, type MouvementTire, type FactureTiree } from '../../src/test/repetitionTiree'
import { FOURNISSEURS, PIECES_DE_DECEMBRE } from './fichiers.mts'
import { COMPTE_BANCAIRE, PREFIXE } from './commun.mts'

export const GRAINE_2025 = 20251
export const GRAINE_2026 = 20262
/** Un identifiant de la répétition, sous le préfixe de la démonstration. */
export const R = (s: string) => s.replaceAll('00000000-0000-4000-8', PREFIXE).replaceAll('cb-essai', COMPTE_BANCAIRE)

// ── Les deux années : la répétition tirée, des fournisseurs inventés, 2026 décalée d'un an ───────────────────────────────
/** Une banque écrit ses libellés en capitales, sans accents. */
export const libelleDeBanque = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
/** Les noms de la répétition (« Fournisseur n », « CB FOURNISSEUR i ») deviennent des noms inventés, manifestement fictifs. */
export function renommer(a: AnneeTiree): AnneeTiree {
  const nom = (t: string | null) => (t && /^Fournisseur \d+$/.test(t) ? FOURNISSEURS[(Number(t.split(' ')[1]) - 1) % FOURNISSEURS.length] : t)
  // LE NOM DU FICHIER (DEMO2-Q1 (A)) : un nom fictif PARLANT, comme un cabinet en reçoit — la nature, le fournisseur, la date —,
  // jamais « piece-0.pdf ». Le doublon probable est la photo du même ticket ; deux noms égaux d'une même année se suffixent.
  const vus = new Map<string, number>()
  const nommer = (p: Piece, nature: string): Piece => {
    const base = `${nature}-${slugDuFournisseur(nom(p.tiers) ?? 'fournisseur')}-${p.date_piece}`
    const n = (vus.get(base) ?? 0) + 1
    vus.set(base, n)
    return { ...p, tiers: nom(p.tiers), nom_fichier: `${base}${n > 1 ? `-${n}` : ''}.pdf` }
  }
  const natureDe = (p: Piece) => (p.type_piece === 'note_frais' ? 'note-de-frais' : 'facture')
  const pieces = a.pieces.map((p) => nommer(p, natureDe(p)))
  const tiersDe = new Map(pieces.map((p) => [p.id, p.tiers]))
  const mouvements = a.mouvements.map((x) => (x.classement.type === 'piece' && x.libelle.startsWith('CB FOURNISSEUR')
    ? { ...x, libelle: libelleDeBanque(`CB ${tiersDe.get(x.classement.pieceId) ?? 'FOURNISSEUR'} ${x.libelle.split(' ').at(-1)}`) } : x))
  return { ...a, pieces, mouvements, doublon: nommer(a.doublon, 'photo-ticket'), aValider: nommer(a.aValider, natureDe(a.aValider)), noteDeFrais: pieces.find((p) => p.id === a.noteDeFrais.id)! }
}
/** Le fournisseur dans un nom de fichier : sans accents ni capitales, sans les mots qui le disent fictif (« Hygiène Plus Démo »
 *  → « hygiene-plus ») — la ligne de la pièce garde son nom entier, celui que l'écran montre. */
function slugDuFournisseur(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/)
    .filter((m) => m !== '' && !/^(fictif|fictive|fictifs|fictives|demo|imaginaire|imaginaires)$/.test(m)).join('-') || 'fournisseur'
}
/** L'année 2025 de la démonstration : la répétition tirée de sa graine, ses noms inventés, rendue vraisemblable (plus bas). */
export function anneeDe2025(): AnneeTiree {
  return rendre2025Vraisemblable(renommer(tirerLAnnee(GRAINE_2025)))
}

// ── CE QUE LE TIRAGE NE MONTRE PAS (DEMO3, 04/12/2026) : des données de 2026 ajoutées pour la rencontre de janvier 2027 ──────
// DEROULE.md, « Ce que le jeu de données ne montre pas encore ». Les deux catégories communes de la production qu'elles citent
// (supabase/schema/reprise/categories_communes.sql), que le tirage n'emploie pas : le script les vérifie en tête, avec les autres.
const commune = (id: string, code: string, libelle: string, compte: string, poste: string, ordre: number): Categorie => ({
  id, dossier_id: null, code, libelle, ordre, compte_comptable: compte, poste_2035: poste,
})
export const HONORAIRES = commune('f0abeb6e-de1f-4e00-bf43-865d5ea10e93', 'honoraires', 'Honoraires', '622600', 'Honoraires ne constituant pas des rétrocessions', 60)
export const ASSURANCE = commune('4a530aec-f059-4ab0-8743-b0c17bc373ed', 'assurance', 'Assurance', '616100', "Primes d'assurance", 30)
/** Les catégories communes que le script cite en plus de celles du tirage. */
export const COMMUNES_AJOUTEES: readonly Categorie[] = [HONORAIRES, ASSURANCE]

// ── LE JEU RENDU VRAISEMBLABLE (DEMO-VRAI, 19/12/2026) ─────────────────────────────────────────────────────────────────
// La relecture du 19/12/2026 jugeait les CALCULS justes et le JEU invraisemblable pour un masseur-kinésithérapeute installé
// depuis 2019 en cabinet loué : des acomptes de l'Urssaf qui sautaient de 450 à 850 € d'un mois sur l'autre et deux fois
// l'estimation de l'application, une CARPIMKO à la moitié de la sienne, une CSG-CRDS à 30 % pile, aucune CFE, aucune
// assurance, ni cotisation ordinale, ni téléphone, ni logiciel ; le compte de l'exploitant au débit dans la balance reprise ;
// des loyers sans quittance. Ce que ce bloc change, sur l'année tirée, sans toucher au tirage (src/test/repetitionTiree.ts, que
// d'autres essais rejouent) ni à rien de ce que le déroulé MONTRE à dessein (l'amende, l'assurance-vie, le doublon, la DAS2,
// les trois mouvements laissés de novembre, la pièce Pharmadémo, la table mise au rebut).

/** La CFE : aucune catégorie commune ne la porte. Une catégorie du DOSSIER, que le script crée (l'écran « Catégories du
 *  dossier » le ferait, lib/categoriesDuDossierLecture.ts), au 635110 et sous la ligne 12 de la 2035, « Contribution
 *  économique territoriale », case JY (notice 2035-NOT-SD, cadre 3 ; la CFE en est la seule part due ici, la CVAE ne l'étant
 *  pas sous 500 000 € de chiffre d'affaires, CGI, art. 1586 ter) — et non en BS, « Autres impôts », la ligne 13. */
export const CFE: Categorie = { id: `${PREFIXE}080-000000000001`, dossier_id: D, code: 'cfe', libelle: 'CFE',
  ordre: 100, compte_comptable: '635110', poste_2035: 'Contribution économique territoriale' }
/** La cotisation ordinale (relecture du 19/12/2026) : rangée sous « Autre » (628000, « Divers »), elle allait en BM sans la case
 *  « dont » BY, que la 2035 réserve aux « cotisations syndicales et professionnelles » (notice 2035-NOT-SD, ligne 29) — un confrère
 *  le relève. Une catégorie du DOSSIER, que le script crée comme celle de la CFE, au 628100 (PCG, compte 6281, « Concours divers
 *  (cotisations…) »), sous le poste qui porte BM et BY (lib/cases2035.ts). */
export const COTISATIONS_PROFESSIONNELLES: Categorie = { id: `${PREFIXE}080-000000000002`, dossier_id: D, code: 'cotisations_professionnelles',
  libelle: 'Cotisations professionnelles', ordre: 101, compte_comptable: '628100', poste_2035: 'Cotisations syndicales et professionnelles' }
/** Les catégories que l'année 2025 cite en plus des cinq du tirage : l'assurance (commune), la CFE et les cotisations
 *  professionnelles (du dossier). */
export const CATEGORIES_EN_PLUS: readonly Categorie[] = [ASSURANCE, CFE, COTISATIONS_PROFESSIONNELLES]
/** La balance reprise : la trésorerie de fin 2024 relevée d'autant, pour que le relevé de 2025 ne passe jamais sous zéro (il
 *  descendait à -2 645,80 € en septembre) et que les capitaux propres repris soient positifs, portés au 101000 « Capital
 *  individuel », le compte de l'exploitant (108) soldé sur lui à chaque clôture (PCG, art. 1211-10 ; lib/reportDesSoldes.ts). */
export const TRESORERIE_DE_FIN_2024_EN_PLUS = 9000
export const COMPTE_DU_CAPITAL = '101000'
/** Le loyer de 2026 : celui de 2025 révisé à l'anniversaire du bail, au 1er janvier, de l'indice des loyers commerciaux (le
 *  tirage de 2026 en tirait un autre, 18 % plus bas). */
export const LOYER_DE_2026 = 821.18
/** Les cotisations, au niveau que l'application estime pour ce dossier (la carte du volet social de 2025, rejouée par
 *  preuve.mts, étape 5 : l'Urssaf 3 063 €, la CARPIMKO 6 519 €). L'Urssaf prélève un acompte CONSTANT chaque mois, calculé sur
 *  le dernier revenu connu, et la régularisation de l'année d'avant le 20 novembre (CSS, art. L131-6-2) : en 2025, 245 € par
 *  mois (2 940 €), la régularisation de 2025 (123 €) appelée en novembre 2026 ; en 2026, l'estimation de 2025 en douze
 *  (255 €). La CSG-CRDS d'un acompte, la part qu'elle tient dans l'estimation (2 625 € de 3 063 € : la maladie d'un
 *  praticien conventionné est prise en charge par l'assurance maladie). La CARPIMKO, en dix mensualités de janvier à octobre,
 *  au niveau de l'estimation de 2025 (deux échéances de 3 260 € seraient dites « inhabituelles » par la Vue d'ensemble,
 *  au-delà de dix fois la médiane des débits). */
export const COTISATIONS_VRAISEMBLABLES = {
  2025: { urssaf: 245, csg: 209.97, regularisation: { montant: 96, csg: 82.27 }, carpimko: 651.9 },
  2026: { urssaf: 255, csg: 218.54, regularisation: { montant: 123, csg: 105.41 }, carpimko: 651.9 },
} as const
/** Les mensualités de la CARPIMKO : prélevées le 10, de janvier à octobre (CARPIMKO, « Régler ses cotisations », septembre
 *  2022 : « chaque 10 du mois », de janvier à octobre ; le 25 mars et le 25 septembre en semestriel). Le mouvement suit le jour
 *  ouvré (`auJourOuvre`). */
const MENSUALITES_DE_LA_CARPIMKO = 10
/** Les charges courantes d'un cabinet de kinésithérapie, chacune une pièce validée payée par un prélèvement rapproché d'elle. */
interface ChargeCourante {
  tiers: string; nature: string; banque: string; categorie: Categorie
  echeances: readonly { piece: string; paiement: string; montant: number }[]
}
const chaqueMois = (an: number, mois: number, jourPiece: number, jourPaiement: number, montant: number) =>
  Array.from({ length: mois }, (_, i) => ({ piece: `${an}-${String(i + 1).padStart(2, '0')}-${String(jourPiece).padStart(2, '0')}`,
    paiement: `${an}-${String(i + 1).padStart(2, '0')}-${String(jourPaiement).padStart(2, '0')}`, montant }))
/** Douze mois en 2025, onze en 2026 : le relevé de décembre 2026, importé en séance, reste celui d'hier. */
function chargesCourantes(an: 2025 | 2026): ChargeCourante[] {
  const mois = an === 2025 ? 12 : 11
  return [
    { tiers: 'Télécom Imaginaire', nature: 'facture', banque: 'PRLV TELECOM IMAGINAIRE', categorie: AUTRE, echeances: chaqueMois(an, mois, 2, 6, 39.99) },
    { tiers: 'Logiciel Cabinet Fictif', nature: 'facture', banque: 'PRLV LOGICIEL CABINET FICTIF', categorie: AUTRE, echeances: chaqueMois(an, mois, 1, 10, 29.9) },
    // L'assurance de responsabilité civile professionnelle (C. santé publ., art. L1142-2), une prime annuelle.
    { tiers: 'Assurance Pro Imaginaire', nature: 'appel-de-prime', banque: 'PRLV ASSURANCE PRO IMAGINAIRE', categorie: ASSURANCE,
      echeances: [{ piece: `${an}-01-05`, paiement: `${an}-01-15`, montant: an === 2025 ? 186.4 : 192.1 }] },
    // La cotisation ordinale (C. santé publ., art. L4321-16), appelée en février, payée avant la fin mars.
    { tiers: 'Ordre professionnel fictif', nature: 'appel-de-cotisation', banque: 'PRLV COTISATION ORDINALE FICTIVE', categorie: COTISATIONS_PROFESSIONNELLES,
      echeances: [{ piece: `${an}-02-16`, paiement: `${an}-03-04`, montant: an === 2025 ? 298 : 305 }] },
    // La CFE, l'avis mis en ligne mi-novembre et payé en ligne avant le 15 décembre (CGI, art. 1679 quinquies) : le 18
    // novembre, que la pièce Pharmadémo du 21/11/2026 reste le dernier achat de novembre que le déroulé laisse à rapprocher.
    // Le libellé, celui d'un prélèvement de la DGFiP (« PRLV SEPA DGFIP IMPOT », puis l'impôt et l'année) : jamais « impôt sur le
    // revenu », que lib/impotsPersonnelsEnCharge.ts nommerait ; « DGFIP » seul n'y déclenche rien.
    { tiers: 'SIE de Ville-Fictive', nature: 'avis-de-cfe', banque: `PRLV SEPA DGFIP IMPOT CFE ${an}`, categorie: CFE,
      echeances: [{ piece: `${an}-11-12`, paiement: `${an}-11-18`, montant: an === 2025 ? 412 : 427 }] },
  ]
}
/** LES FRAIS DE TENUE DE COMPTE ET LES VIREMENTS DES PATIENTS (relecture du 19/12/2026). Le tirage prélève des frais de 4 à 12 €
 *  chaque mois et libelle chaque virement d'un patient « VIR SEPA HONORAIRES n » : une banque prélève un forfait mensuel fixe,
 *  revu une fois l'an, et libelle un virement reçu « VIR SEPA RECU », suivi de ce que le patient a écrit. Les frais, au plus près de
 *  la moyenne du tirage (93,58 € en 2025) ; le libellé, sans nom de patient. */
export const FRAIS_DE_TENUE_DE_COMPTE = { 2025: 7.8, 2026: 7.9 } as const
export const VIREMENT_D_UN_PATIENT = 'VIR SEPA RECU /MOTIF SEANCES KINE'
function fraisEtVirementsDeLaBanque<M extends MouvementTire>(mouvements: readonly M[], an: 2025 | 2026): M[] {
  return mouvements.map((m) => (m.libelle === 'FRAIS TENUE DE COMPTE' ? { ...m, montant: -FRAIS_DE_TENUE_DE_COMPTE[an] }
    : /^VIR SEPA HONORAIRES \d+$/.test(m.libelle) ? { ...m, libelle: VIREMENT_D_UN_PATIENT } : m))
}
/** Le bailleur des quittances de loyer. */
const BAILLEUR = 'SCI du Cabinet Imaginaire'

// ── LE JOUR OUVRÉ D'UN MOUVEMENT DE LA BANQUE (relecture du 19/12/2026) ──────────────────────────────────────────────────
// Le tirage date ses prélèvements et ses virements à jour fixe (le loyer le 3, l'Urssaf le 5, l'échéance du prêt le 15…), un
// samedi ou un dimanche compris : un relevé n'en porte pas — un prélèvement ou un virement SEPA se règle un jour d'ouverture du
// système de paiement TARGET de la BCE (ni samedi, ni dimanche, ni 1er janvier, Vendredi saint, lundi de Pâques, 1er mai, 25 et 26
// décembre). Un paiement par carte garde sa date (le jour de l'achat), un versement d'espèces aussi (au guichet). L'échéance
// (cotisation, prêt) garde la sienne ; seul le mouvement passe au jour ouvré suivant, et l'encaissement d'une facture suit son crédit.
function paquesDe(an: number): Date {
  const a = an % 19, b = Math.floor(an / 100), c = an % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(Date.UTC(an, mois - 1, jour, 12))
}
function fermeTarget(d: Date): boolean {
  const j = d.getUTCDay()
  if (j === 0 || j === 6) return true
  const md = d.toISOString().slice(5, 10)
  if (['01-01', '05-01', '12-25', '12-26'].includes(md)) return true
  const paques = paquesDe(d.getUTCFullYear()).getTime()
  return [-2, 1].some((n) => paques + n * 86_400_000 === d.getTime())
}
/** Le premier jour d'ouverture de TARGET à partir de `date` (AAAA-MM-JJ). */
export function jourOuvre(date: string): string {
  const d = new Date(`${date}T12:00:00Z`)
  while (fermeTarget(d)) d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
/** Un mouvement que la banque règle (prélèvement, virement, frais) : au jour ouvré. Une carte ou un versement d'espèces : tel quel. */
export function auJourOuvre<T extends MouvementTire>(m: T): T {
  if (/^(CB |VERSEMENT ESPECES)/.test(m.libelle)) return m
  const date = jourOuvre(m.date)
  return date === m.date ? m : { ...m, date }
}
/** Les factures dont le crédit a changé de jour : leur encaissement prend la date du crédit. */
function encaissementsAuJourDuCredit<F extends FactureTiree>(factures: readonly F[], mouvements: readonly MouvementTire[]): F[] {
  const dates = new Map(mouvements.flatMap((m) => (m.classement.type === 'encaissements' ? [[m.classement.factureId, m.date] as const] : [])))
  return factures.map((f) => (f.paiement?.moyen === 'virement' && dates.has(f.facture.id) && dates.get(f.facture.id) !== f.paiement.date
    ? { ...f, paiement: { ...f.paiement, date: dates.get(f.facture.id)! } } : f))
}

/** Les pièces et les prélèvements des charges courantes d'une année, et les quittances des loyers qu'elle prélève (`loyers`, les
 *  mouvements du loyer à quittancer). `premier` : le premier numéro de pièce de l'année (genre 1), hors de ceux du tirage. */
function piecesDesCharges(an: 2025 | 2026, modele: Piece, premier: number, loyers: readonly MouvementTire[]) {
  let n = premier
  const pieces: Piece[] = []
  const mouvements: MouvementTire[] = []
  const nouvelle = (tiers: string, nature: string, date: string, ttc: number, categorie: Categorie): Piece => {
    const p: Piece = { ...modele, id: `00000000-0000-4000-8001-${String(n++).padStart(12, '0')}`, storage_path: `${D}/piece-${n}.pdf`,
      storage_hash: `empreinte-demo-vrai-${an}-${n}`, nom_fichier: `${nature}-${slugDuFournisseur(tiers)}-${date}.pdf`, date_piece: date, tiers,
      montant_ht: ttc, montant_tva: 0, montant_ttc: ttc, categorie_id: categorie.id, type_piece: 'achat', statut: 'validee', confiance: 'haute',
      facture_id: null, part_personnelle_centimes: null, created_at: `${date}T10:00:00Z`, updated_at: `${date}T10:00:00Z` }
    pieces.push(p)
    return p
  }
  for (const charge of chargesCourantes(an)) {
    for (const e of charge.echeances) {
      const p = nouvelle(charge.tiers, charge.nature, e.piece, e.montant, charge.categorie)
      mouvements.push({ date: e.paiement, libelle: charge.banque, montant: -e.montant, classement: { type: 'piece', pieceId: p.id } })
    }
  }
  // Les quittances : chacune datée du premier du mois, du montant prélevé le 3.
  const quittances = new Map<MouvementTire, Piece>()
  for (const l of loyers) quittances.set(l, nouvelle(BAILLEUR, 'quittance-de-loyer', `${l.date.slice(0, 8)}01`, -l.montant, LOYER))
  return { pieces, mouvements, quittances }
}

/** Les échéances de cotisation au niveau estimé, et les prélèvements de la CARPIMKO, qui remplacent ceux du tirage ;
 *  `montant` : celui de chaque échéance de l'Urssaf, par son identifiant, pour le mouvement qui la paie ; `premier` : le
 *  premier numéro d'échéance (genre 3) des mensualités de la CARPIMKO, hors de ceux du tirage. */
function cotisationsAuNiveauEstime(an: 2025 | 2026, cotisations: readonly CotisationDeclaree[], premier: number) {
  const n = COTISATIONS_VRAISEMBLABLES[an]
  const carpimko = cotisations.filter((k) => k.organisme === 'carpimko')
  if (carpimko.length !== 2) throw new Error(`${carpimko.length} échéances de la CARPIMKO tirées au lieu de deux.`)
  const urssaf = cotisations.filter((k) => k.organisme !== 'carpimko').map((k): CotisationDeclaree => {
    const [montant, csg] = k.nature === 'regularisation' ? [n.regularisation.montant, n.regularisation.csg] : [n.urssaf, n.csg]
    return { ...k, montant_appele: montant, montant_verse: k.montant_verse === null ? null : montant, montant_csg_crds: csg }
  })
  const mensualites = Array.from({ length: MENSUALITES_DE_LA_CARPIMKO }, (_, i): CotisationDeclaree => {
    const echeance = `${an}-${String(i + 1).padStart(2, '0')}-10`
    return { ...carpimko[0], id: `00000000-0000-4000-8003-${String(premier + i).padStart(12, '0')}`, echeance, montant_appele: n.carpimko,
      montant_verse: n.carpimko, montant_csg_crds: 0, created_at: `${echeance}T08:00:00Z` }
  })
  return {
    cotisations: [...urssaf, ...mensualites], montant: new Map(urssaf.map((k) => [k.id, k.montant_appele])), retirees: new Set(carpimko.map((k) => k.id)),
    prelevements: mensualites.map((k): MouvementTire => ({ date: k.echeance, libelle: 'PRLV CARPIMKO', montant: -k.montant_appele, classement: { type: 'cotisation', cotisationId: k.id } })),
  }
}

/** L'année 2025 vraisemblable : la balance reprise au capital, les cotisations au niveau estimé, les charges courantes, les
 *  quittances. Les crédits de l'assurance maladie gardent leurs paiements (leurs rangs refaits dans le relevé trié). */
function rendre2025Vraisemblable(a: AnneeTiree): AnneeTiree {
  const credits = new Map([...a.paiementsDuCredit].map(([rang, ids]) => [a.mouvements[rang], ids]))
  const { cotisations, montant, retirees, prelevements } = cotisationsAuNiveauEstime(2025, a.cotisations, 100)
  const loyers = a.mouvements.filter((m) => m.classement.type === 'categorie' && m.classement.categorie.id === LOYER.id)
  const charges = piecesDesCharges(2025, a.pieces[0], 500, loyers)
  const mouvements0 = [...fraisEtVirementsDeLaBanque(a.mouvements, 2025).filter((m) => !(m.classement.type === 'cotisation' && retirees.has(m.classement.cotisationId))).map((m): MouvementTire => {
    if (m.classement.type === 'cotisation') return { ...m, montant: -montant.get(m.classement.cotisationId)! }
    const quittance = charges.quittances.get(m)
    return quittance ? { ...m, classement: { type: 'piece', pieceId: quittance.id } } : m
  }), ...prelevements, ...charges.mouvements]
  const auJour = new Map(mouvements0.map((m) => [m, auJourOuvre(m)]))
  const mouvements = mouvements0.map((m) => auJour.get(m)!).sort((p, q) => p.date.localeCompare(q.date))
  // La balance reprise : la banque relevée, le capital pour solde, au crédit.
  const soldeOuverture = Math.round((a.soldeOuverture + TRESORERIE_DE_FIN_2024_EN_PLUS) * 100) / 100
  const signe = (x: ANouveau) => Math.round(x.montant * 100) * (x.sens === 'debit' ? 1 : -1)
  const banque = a.aNouveaux.find((x) => x.compte === '512000')!
  const autres = a.aNouveaux.filter((x) => x !== banque && x.libelle !== "Compte de l'exploitant")
  if (autres.length !== a.aNouveaux.length - 2) throw new Error('La balance reprise du tirage n’a plus sa forme.')
  const capital = Math.round(soldeOuverture * 100) + autres.reduce((s, x) => s + signe(x), 0)
  if (capital <= 0) throw new Error(`Le capital repris serait au débit (${capital / 100} €).`)
  const exploitant = a.aNouveaux.find((x) => x.libelle === "Compte de l'exploitant")!
  const aNouveaux: ANouveau[] = [{ ...banque, montant: soldeOuverture }, ...autres,
    { ...exploitant, compte: COMPTE_DU_CAPITAL, compte_origine: COMPTE_DU_CAPITAL, libelle: 'Capital individuel', sens: 'credit', montant: capital / 100 }]
  return {
    ...a, soldeOuverture, aNouveaux, cotisations, pieces: [...a.pieces, ...charges.pieces], mouvements, factures: encaissementsAuJourDuCredit(a.factures, mouvements),
    paiementsDuCredit: new Map([...credits].map(([m, ids]) => [mouvements.indexOf(auJour.get(m) ?? m), ids])), categoriesEnPlus: CATEGORIES_EN_PLUS,
  }
}
/** LA DAS2 : un bénéficiaire inventé (un conseil en ergonomie du cabinet, des honoraires qui ne sont pas des rétrocessions),
 *  3 000 € TTC en trois notes payées par virement, au-dessus du seuil de 2 400 € de 2026 (CGI, art. 240 ; lib/etatDas2.ts, MILLESIMES_DAS2) ; un second,
 *  450 €, sous le seuil, la ligne « pour mémoire ». Chaque note est payée par un virement rapproché trois jours après elle. */
export const HONORAIRES_DE_2026 = [
  { date: '2026-03-06', virement: '2026-03-09', tiers: 'Ergonome Conseil Imaginaire', ttc: 1200, fichier: 'note-d-honoraires-ergonome-conseil-2026-03-06.pdf' },
  { date: '2026-06-05', virement: '2026-06-08', tiers: 'Ergonome Conseil Imaginaire', ttc: 900, fichier: 'note-d-honoraires-ergonome-conseil-2026-06-05.pdf' },
  { date: '2026-09-04', virement: '2026-09-07', tiers: 'Ergonome Conseil Imaginaire', ttc: 900, fichier: 'note-d-honoraires-ergonome-conseil-2026-09-04.pdf' },
  { date: '2026-05-12', virement: '2026-05-15', tiers: 'Formation Gestes Fictive', ttc: 450, fichier: 'note-d-honoraires-formation-gestes-2026-05-12.pdf' },
] as const
/** Une amende payée du compte professionnel et classée en charge (« Autre », 628000) : l'attention des amendes en charge. */
export const AMENDE_DE_2026 = { date: '2026-04-14', libelle: 'PRLV ANTAI AMENDE', montant: -135 } as const
/** Un versement mensuel à une assurance-vie fictive classé en « Assurance » (616100), de janvier à novembre (le relevé de
 *  décembre, importé en séance, reste celui d'hier) : l'attention des assurances-vie en charge. */
export const ASSURANCE_VIE_DE_2026 = Array.from({ length: 11 }, (_, i) => ({ date: `2026-${String(i + 1).padStart(2, '0')}-15`, libelle: 'PRLV ASS VIE FICTIVE', montant: -100 }))
/** L'ENTREPRISE CLIENTE, SES DEUX DEVIS ET LA FACTURE TIRÉE DU DEVIS ACCEPTÉ : une fiche client au SIREN fictif (111 111 118,
 *  juste à la clé de Luhn et manifestement inventé), un devis d'octobre accepté dont la facture, validée le 30/11/2026 après la
 *  dernière facture tirée (la série du mandataire garde ses numéros), est due à soixante jours (C. com., art. L441-10, I) ; un
 *  second devis, de fin novembre, en attente de réponse jusqu'au 31/01/2027. Joués par les fonctions des écrans (script.mts, 4m). */
export const ENTREPRISE_CLIENTE = { nom: 'Atelier Bois Imaginaire SARL', siren: '111111118', adresse: '3 allée des Exemples\n99999 Ville-Fictive', delaiDePaiement: 60 } as const
export const DEVIS_DE_2026 = {
  accepte: { date: '2026-10-05', validite: '2026-11-04', reponse: '2026-10-12', objet: 'Séances sur site, octobre et novembre 2026',
    ligne: { designation: 'Séances de masso-kinésithérapie sur site, octobre et novembre 2026', quantite: 8, prix_unitaire_ht: 60, taux_tva: 0 },
    facture: { date: '2026-11-30', echeance: '2027-01-29' } },
  enAttente: { date: '2026-11-26', validite: '2027-01-31', objet: 'Séances sur site, premier trimestre 2027',
    ligne: { designation: 'Séances de masso-kinésithérapie sur site, premier trimestre 2027', quantite: 12, prix_unitaire_ht: 60, taux_tva: 0 } },
} as const
/** CE QUE LE DOSSIER MONTRE DES TROIS FONCTIONS DU 07 AU 10/12/2026 (DEMO-1210G, 10/12/2026), en 2026 seulement — 2025 validé
 *  n'en change pas à l'octet :
 *  - la PART PERSONNELLE d'une pièce (299, lib/partNonDeductible.ts) : la facture d'énergie du 06/02/2026, payée au relevé, à
 *    usage mixte, 75 % professionnels (BOI-BNC-BASE-40-10, § 240) ;
 *  - une LIGNE REMISÉE (311, lib/remiseParLigne.ts) : une facture à l'entreprise cliente, hors de la chaîne d'un devis, sa remise
 *    et son motif sur la ligne (CGI, ann. II, art. 242 nonies A, I-9° ; EN 16931, BG-27) ;
 *  - la SORTIE d'un bien (301, 312 à 314) : la table reprise de 2022, mise au rebut le 15/10/2026, sans prix. */
export const PART_D_USAGE_MIXTE_DE_2026 = { piece: `${PREFIXE}001-000001000019`, date: '2026-02-06', pourcentage: '75' } as const
export const FACTURE_REMISEE_DE_2026 = { date: '2026-11-30', echeance: '2027-01-29',
  ligne: { designation: 'Séances de masso-kinésithérapie sur site, complément de novembre 2026', quantite: 4, prix_unitaire_ht: 60, taux_tva: 0,
    remise_centimes: 2400, remise_motif: 'Remise de fidélité, 10 %' } } as const
export const SORTIE_DE_2026 = { id: `${PREFIXE}063-000000000001`, bien: `${PREFIXE}007-000000000002`, libelle: 'Table fictive reprise',
  nature: 'mise_au_rebut', date: '2026-10-15' } as const
/** LE RELEVÉ DE JANVIER 2027 (un fichier importé en séance, jamais par le script) : du 01/01 au 12/01/2027, raccordé au solde du
 *  31/12/2026 ; la remise de chèques du 05/01 que la Vue d'ensemble de 2027 nomme (lib/chequesDuPassageDAnnee.ts). */
export const JANVIER_2027 = { au: '2027-01-12', mouvements: [
  { date: '2027-01-05', libelle: 'REMISE CHEQUES N 12', montant: 240 },
  { date: '2027-01-05', libelle: 'PRLV LOYER CABINET', montant: -LOYER_DE_2026 },
] } as const

/** L'année suivante : une autre graine, ses identifiants décalés (aucun ne rencontre ceux de 2025), ses dates d'un an. */
/** Une facture tirée, et l'échéance que le script donne à la facture en retard (le tirage n'en pose aucune). */
export type FactureDemo = Omit<FactureTiree, 'facture'> & { facture: FactureTiree['facture'] & { date_echeance?: string | null } }
export interface Annee2026 {
  pieces: Piece[]; aValider: Piece[]; cotisations: CotisationDeclaree[]; factures: FactureDemo[]; operationsDeCaisse: OperationCaisse[]
  paiementsAm: PaiementAssuranceMaladie[]
  /** Le relevé de l'année jusqu'au 30 novembre, et celui de décembre (les fichiers d'une démonstration en direct). */
  mouvements: (MouvementTire & { paiementsAm: string[] })[]
  decembre: (MouvementTire & { paiementsAm: string[] })[]
  paiementsAmDeDecembre: PaiementAssuranceMaladie[]
  enRetard: FactureDemo
  /** La facture de décembre 2025 restée due au 31/12 (la dernière de 2025 que le tirage laisse impayée), encaissée par un
   *  virement de janvier 2026 : une recette de 2026 en trésorerie, rien de changé à 2025 validé. `numero` : celui que la série
   *  du mandataire lui donne, l'ordre de validation étant celui des dates d'émission (script.mts le vérifie en base). */
  dueDe2025: { facture: FactureTiree; numero: string; paiement: { moyen: 'virement'; date: string } }
}
/** Le jour où le patient règle, par virement, la facture de décembre 2025 restée due (DEMO-DONNEES, 04/12/2026). */
export const REGLEMENT_DE_LA_DUE_DE_2025 = '2026-01-09'
export function annee2026(a25: AnneeTiree): Annee2026 {
  const t = renommer(tirerLAnnee(GRAINE_2026))
  const credits = new Map([...t.paiementsDuCredit].map(([rang, ids]) => [t.mouvements[rang], ids]))
  const avecAm = t.mouvements.map((x) => ({ ...x, paiementsAm: credits.get(x) ?? [] }))
  const RE = /00000000-0000-4000-8(\d{3})-(\d{12})/g
  const decaler = <T,>(v: T): T => JSON.parse(JSON.stringify(v)
    .replace(RE, (u, genre: string, n: string) => (u === D || u === NATURE_MATERIEL.id ? u : `00000000-0000-4000-8${genre}-${String(Number(n) + 1_000_000).padStart(12, '0')}`))
    .replace(/\b(202[2-5])-(\d\d)-(\d\d)/g, (_, an: string, m: string, j: string) => `${Number(an) + 1}-${m}-${j}`)
    .replace(/CPAM 751 25/g, 'CPAM 751 26')) as T
  const x = decaler({ ...t, paiementsDuCredit: [] as unknown[], mouvements: avecAm })
  const FIN_NOV = '2026-11-30'
  // DEMO-VRAI (19/12/2026) : les cotisations au niveau estimé, le loyer de 2025 révisé, ses quittances de janvier à novembre, les
  // charges courantes de janvier à novembre (le relevé de décembre, importé en séance, garde son loyer et son acompte de l'Urssaf,
  // à leurs montants d'aujourd'hui, et reste sans quittance ni charge courante).
  {
    const { cotisations, montant, retirees, prelevements } = cotisationsAuNiveauEstime(2026, x.cotisations, 1_000_100)
    const estLeLoyer = (m: MouvementTire) => m.classement.type === 'categorie' && m.classement.categorie.id === LOYER.id
    const revus = fraisEtVirementsDeLaBanque(x.mouvements, 2026).filter((m) => !(m.classement.type === 'cotisation' && retirees.has(m.classement.cotisationId))).map((m) => (m.classement.type === 'cotisation' ? { ...m, montant: -montant.get(m.classement.cotisationId)! }
      : estLeLoyer(m) ? { ...m, montant: -LOYER_DE_2026 } : m))
    const charges = piecesDesCharges(2026, x.pieces[0], 1_000_500, revus.filter((m) => estLeLoyer(m) && m.date <= FIN_NOV))
    x.cotisations = cotisations
    x.pieces = [...x.pieces, ...charges.pieces]
    x.mouvements = [...revus.map((m) => {
      const quittance = charges.quittances.get(m)
      return quittance ? { ...m, classement: { type: 'piece' as const, pieceId: quittance.id } } : m
    }), ...[...prelevements, ...charges.mouvements].map((m) => ({ ...m, paiementsAm: [] as string[] }))]
  }
  const exclues = new Set([x.immobilisations[0].piece_id, ...x.pieces.filter((p) => (p.date_piece ?? '') < '2026-01-01').map((p) => p.id)])
  const exclu = (m: MouvementTire) => m.classement.type === 'emprunt' || (m.classement.type === 'piece' && exclues.has(m.classement.pieceId))
    || (m.date > FIN_NOV && m.classement.type === 'piece')
  // L'emprunt de 2025 continue : ses échéances de 2026, avec la même assurance.
  const empruntDe2025 = a25.emprunts[0]
  const assurance = a25.mouvements.find((m) => m.classement.type === 'emprunt')!.classement as Extract<MouvementTire['classement'], { type: 'emprunt' }>
  const echeances = genererEcheancier(empruntDe2025).filter((e) => e.date.startsWith('2026-'))
    .map((e) => ({ date: e.date, libelle: 'PRLV ECHEANCE PRET', montant: -(Math.round(e.mensualite * 100) + Math.round(assurance.assurance * 100)) / 100, classement: { type: 'emprunt' as const, echeance: e, assurance: assurance.assurance }, paiementsAm: [] }))
  // La facture en retard : la dernière d'octobre payée par virement reste impayée, échue au bout de quinze jours.
  const octobre = x.factures.filter((f) => f.facture.date_emission.startsWith('2026-10') && f.paiement?.moyen === 'virement')
  const retard = octobre.at(-1)!
  const echeance = new Date(`${retard.facture.date_emission}T12:00:00Z`); echeance.setUTCDate(echeance.getUTCDate() + 15)
  const enRetard: FactureDemo = { ...retard, facture: { ...retard.facture, date_echeance: echeance.toISOString().slice(0, 10) }, paiement: null }
  const factures = x.factures.filter((f) => f.facture.date_emission <= FIN_NOV).map((f) => (f.facture.id === retard.facture.id ? enRetard : f))
  const sansLeCreditDuRetard = (m: MouvementTire) => !(m.classement.type === 'encaissements' && m.classement.factureId === retard.facture.id)
  // LA FACTURE DE DÉCEMBRE 2025 RESTÉE DUE (DEMO-DONNEES, 04/12/2026) : le tirage de 2025 laisse la dernière de décembre impayée
  // au 31/12, et celui de 2026 l'ignorait — elle restait « reste … € » dans les fiches des crédits de 2026, sans explication. Le
  // patient la règle par un virement de janvier 2026 : en trésorerie, une recette de 2026 ; 2025, validé, n'en change pas (aucune
  // écriture d'une vente facturée avant son encaissement, et l'encaissement est daté de 2026, comme son mouvement).
  const dues = a25.factures.filter((f) => f.paiement === null)
  if (dues.length !== 1) throw new Error(`2025 : ${dues.length} facture(s) restée(s) due(s) au 31/12 au lieu d'une.`)
  const ordre25 = [...a25.factures].sort((p, q) => p.facture.date_emission.localeCompare(q.facture.date_emission))
  const dueDe2025 = { facture: dues[0], numero: `M2025-${String(ordre25.indexOf(dues[0]) + 1).padStart(4, '0')}`, paiement: { moyen: 'virement' as const, date: REGLEMENT_DE_LA_DUE_DE_2025 } }
  const creditDeLaDue = { date: REGLEMENT_DE_LA_DUE_DE_2025, libelle: `VIR SEPA RECU /MOTIF FACTURE ${dueDe2025.numero}`, montant: dues[0].facture.montant_ttc,
    classement: { type: 'encaissements' as const, factureId: dues[0].facture.id }, paiementsAm: [] as string[] }
  // DEMO3 : les notes d'honoraires (des pièces validées, rapprochées de leur virement), l'amende et l'assurance-vie.
  const modele = x.pieces[0]
  const honoraires: Piece[] = HONORAIRES_DE_2026.map((h, i) => ({ ...modele, id: `00000000-0000-4000-8001-${String(1_900_001 + i).padStart(12, '0')}`,
    nom_fichier: h.fichier, storage_path: `${D}/honoraires-${i}.pdf`, storage_hash: `empreinte-demo3-${i}`, date_piece: h.date, tiers: h.tiers,
    montant_ht: h.ttc, montant_tva: 0, montant_ttc: h.ttc, categorie_id: HONORAIRES.id, type_piece: 'achat', statut: 'validee', confiance: 'haute',
    created_at: `${h.date}T10:00:00Z`, updated_at: `${h.date}T10:00:00Z` }))
  const ajouts = [
    ...HONORAIRES_DE_2026.map((h, i) => ({ date: h.virement, libelle: libelleDeBanque(`VIR ${h.tiers}`), montant: -h.ttc, classement: { type: 'piece' as const, pieceId: honoraires[i].id }, paiementsAm: [] as string[] })),
    { ...AMENDE_DE_2026, classement: { type: 'categorie' as const, categorie: AUTRE }, paiementsAm: [] as string[] },
    ...ASSURANCE_VIE_DE_2026.map((v) => ({ ...v, classement: { type: 'categorie' as const, categorie: ASSURANCE }, paiementsAm: [] as string[] })),
  ]
  // Chaque prélèvement ou virement au jour ouvré (relecture du 19/12/2026) ; le 30/11/2026 est un lundi : aucun ne passe en décembre.
  const tous = [...x.mouvements.filter((m) => !exclu(m) && sansLeCreditDuRetard(m)), ...echeances, creditDeLaDue, ...ajouts].map(auJourOuvre).sort((p, q) => p.date.localeCompare(q.date))
  // Les factures dont le virement arrive en décembre ne s'encaissent pas dans le script : leur crédit est au relevé de décembre.
  const facturesDuScript = encaissementsAuJourDuCredit(factures, tous).map((f) => (f.paiement && f.paiement.date > FIN_NOV ? { ...f, paiement: null } : f))
  // Six pièces de décembre, des PDF lisibles, et leurs débits au relevé de décembre.
  // DEMO2-Q5 (A) : en décembre, le crédit de l'assurance maladie ne porte que la part obligatoire de sa journée ; la part
  // complémentaire arrive par un crédit de la mutuelle, à part, quatre jours après la journée (dans les cinq jours où la fiche
  // propose un paiement) — comme ameli scinde le remboursement d'une journée. La somme du mois, donc le solde final, ne change pas.
  const scinder = (m: (typeof tous)[number]): (typeof tous)[number][] => {
    if (m.date <= FIN_NOV || m.paiementsAm.length < 2) return [m]
    const parts = m.paiementsAm.map((id) => x.paiementsAm.find((p) => p.id === id)!)
    const obligatoire = parts.filter((p) => p.part === 'obligatoire')
    const complementaire = parts.filter((p) => p.part === 'complementaire')
    if (obligatoire.length !== 1 || complementaire.length !== 1) throw new Error(`Décembre : le crédit du ${m.date} ne porte pas une part de chaque.`)
    const journee = new Date(`${complementaire[0].date_journee_comptable}T12:00:00Z`); journee.setUTCDate(journee.getUTCDate() + 4)
    const dateMutuelle = journee.toISOString().slice(0, 10)
    if (dateMutuelle > '2026-12-31') throw new Error('Décembre : le crédit de la mutuelle tomberait en 2027.')
    return [
      { ...m, montant: obligatoire[0].montant_centimes / 100, paiementsAm: [obligatoire[0].id] },
      auJourOuvre({ ...m, date: dateMutuelle, libelle: 'VIR MUTUELLE FICTIVE TIERS PAYANT', montant: complementaire[0].montant_centimes / 100, paiementsAm: [complementaire[0].id] }),
    ]
  }
  const decembre = [...tous.filter((m) => m.date > FIN_NOV).flatMap(scinder), ...PIECES_DE_DECEMBRE.map((p) => ({ date: p.paiement, libelle: libelleDeBanque(`CB ${p.fournisseur}`), montant: -p.ttc, classement: { type: 'categorie' as const, categorie: LOYER }, paiementsAm: [] }))]
    .sort((p, q) => p.date.localeCompare(q.date))
  return {
    pieces: [...x.pieces.filter((p) => !exclues.has(p.id) && (p.date_piece ?? '') <= FIN_NOV), ...honoraires],
    aValider: [{ ...x.aValider }, { ...x.doublon, statut: 'a_valider' as const, confiance: 'moyenne' as const }],
    // L'acompte de décembre de l'Urssaf saisi comme les onze autres (relecture du 19/12/2026) : son prélèvement est au relevé de
    // décembre, importé en séance, où la fiche du mouvement le propose ; sans lui, l'estimation comptait onze acomptes et doublait
    // presque la régularisation.
    cotisations: [...x.cotisations.filter((k) => k.echeance <= FIN_NOV || (k.organisme === 'urssaf' && k.nature === 'provisionnelle' && k.echeance.startsWith('2026-12'))).map((k) => ({ ...k, annee_payee: k.annee_payee == null ? null : k.annee_payee + 1 })),
      // L'échéance à venir : l'appel provisionnel de février 2027, saisi d'avance. Rien n'est versé : `montant_verse` NUL, comme
      // l'écran Cotisations l'écrit d'un versement non saisi — jamais 0, que la fiche d'un mouvement dirait « 0,00 € », « Mon
      // échéancier » « versé », et que le plan de trésorerie et la prévisionnelle remplacée (`montant_verse == null`) écarteraient
      // (04/12/2026, relecture au banc).
      { ...x.cotisations[0], id: R('00000000-0000-4000-8003-000002000099'), echeance: '2027-02-05', annee_payee: 2027, previsionnel: true, montant_verse: null, paiement_personnel_le: null }],
    factures: facturesDuScript,
    operationsDeCaisse: x.operationsDeCaisse.filter((o) => o.date <= FIN_NOV),
    paiementsAm: x.paiementsAm.filter((p) => p.date_journee_comptable <= FIN_NOV),
    paiementsAmDeDecembre: x.paiementsAm.filter((p) => p.date_journee_comptable > FIN_NOV),
    mouvements: tous.filter((m) => m.date <= FIN_NOV),
    decembre, enRetard, dueDe2025,
  }
}
/** L'« Autre » du tirage, sous lequel l'amende est classée (le test du déroulé la confronte). */
export const AUTRE_POUR_L_AMENDE = AUTRE
