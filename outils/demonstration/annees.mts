// LES DEUX ANNÉES DU DOSSIER DE DÉMONSTRATION (sorties de script.mts le 02/12/2026, DEMO8, à l'identique) : l'année 2025 et
// l'année 2026 telles que le script les joue, tirées de la répétition (src/test/repetitionTiree.ts), sans aucune base. Pur : le
// script les écrit dans une réplique, et src/lib/derouleDeLaDemonstration.test.ts y recalcule les chiffres que DEROULE.md annonce.
import type { Categorie, CotisationDeclaree, OperationCaisse, Piece, PaiementAssuranceMaladie } from '../../src/lib/types'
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
/** L'année 2025 de la démonstration : la répétition tirée de sa graine, ses noms inventés. */
export function anneeDe2025(): AnneeTiree {
  return renommer(tirerLAnnee(GRAINE_2025))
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
  { date: '2027-01-05', libelle: 'PRLV LOYER CABINET', montant: -662.77 },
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
  const exclues = new Set([x.immobilisations[0].piece_id, ...x.pieces.filter((p) => (p.date_piece ?? '') < '2026-01-01').map((p) => p.id)])
  const FIN_NOV = '2026-11-30'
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
  const creditDeLaDue = { date: REGLEMENT_DE_LA_DUE_DE_2025, libelle: `VIR SEPA HONORAIRES ${dueDe2025.numero}`, montant: dues[0].facture.montant_ttc,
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
  const tous = [...x.mouvements.filter((m) => !exclu(m) && sansLeCreditDuRetard(m)), ...echeances, creditDeLaDue, ...ajouts].sort((p, q) => p.date.localeCompare(q.date))
  // Les factures dont le virement arrive en décembre ne s'encaissent pas dans le script : leur crédit est au relevé de décembre.
  const facturesDuScript = factures.map((f) => (f.paiement && f.paiement.date > FIN_NOV ? { ...f, paiement: null } : f))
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
      { ...m, date: dateMutuelle, libelle: 'VIR MUTUELLE FICTIVE TIERS PAYANT', montant: complementaire[0].montant_centimes / 100, paiementsAm: [complementaire[0].id] },
    ]
  }
  const decembre = [...tous.filter((m) => m.date > FIN_NOV).flatMap(scinder), ...PIECES_DE_DECEMBRE.map((p) => ({ date: p.paiement, libelle: libelleDeBanque(`CB ${p.fournisseur}`), montant: -p.ttc, classement: { type: 'categorie' as const, categorie: LOYER }, paiementsAm: [] }))]
    .sort((p, q) => p.date.localeCompare(q.date))
  return {
    pieces: [...x.pieces.filter((p) => !exclues.has(p.id) && (p.date_piece ?? '') <= FIN_NOV), ...honoraires],
    aValider: [{ ...x.aValider }, { ...x.doublon, statut: 'a_valider' as const, confiance: 'moyenne' as const }],
    cotisations: [...x.cotisations.filter((k) => k.echeance <= FIN_NOV).map((k) => ({ ...k, annee_payee: k.annee_payee == null ? null : k.annee_payee + 1 })),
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
