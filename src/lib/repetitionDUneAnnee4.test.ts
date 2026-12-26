// LA RÉPÉTITION D'UNE ANNÉE, QUATRIÈME PASSE (MVP-D6) — sur l'année TIRÉE de la troisième passe (src/test/repetitionTiree.ts),
// ce que la troisième n'a pas joué :
//   1. le chemin du cabinet par les LOTS du relevé — « Tout rapprocher », « Valider et rapprocher », les règles d'affectation —,
//      depuis le relevé importé et les pièces validées SANS AUCUN classement, par les vrais modules et dans l'ordre de
//      pages/dossier/BanqueTab.tsx ; ce qu'un lot écrit est confronté à l'année « faite » de la troisième passe ;
//   2. l'estimation des cotisations (l'Urssaf et la CARPIMKO) sur le revenu de cette année : monotone, continue, muette sans
//      début d'activité, et la régularisation signée du bon côté ;
//   3. la frontière de l'exercice : la pièce de décembre payée en janvier, le chèque du 30/12 débité le 03/01, le rejet d'un
//      prélèvement à cheval sur le 31/12, et l'ouverture de 2026 après la validation de 2025.
// Aucun chiffre attendu écrit à la main : des invariants. Le calcul se paie dans les `beforeAll`.

import { beforeAll, describe, expect, it } from 'vitest'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import {
  ACHATS, ANNEE, AUTRE, CATEGORIES, D, FRAIS_BANCAIRES, LOYER, MODELE, PLAN, RECETTES, c, composer, tirerLAnnee,
  type AnneeTiree, type Classement, type Composition,
} from '../test/repetitionTiree'
import type { CotisationDeclaree, EcritureBrouillon, LigneBancaire, Piece, RegleAffectationBancaire, SoldeReporte } from './types'
import {
  analyserAppariements, ecartEnJours, JOURS_TOLERANCE_RAPPROCHEMENT, lotDesCertains, planRapprochementAutomatique, type LotDesCertains, type PlanRapprochement,
} from './appariementBanque'
import { justificatifPossible, normaliserPourRegle, planAffectationParRegles, type PlanAffectationParRegles } from './reglesAffectation'
import {
  candidatsDeLaVente, horsDesLotsAvecLesCandidats, mouvementsHorsDesLots, ventesDuReleve, type LectureDesGestes,
  type MouvementsHorsDesLots,
} from './mouvementsDesVentes'
import { ACCES_SANS_OBJET } from './auteursVentes'
import { horsDesNotesDeLExploitant, notesRembourseesPeutEtre, RAISON_REMBOURSEMENT_D_UNE_NOTE } from './noteDeFraisEnTresorerie'
import { empruntPlausible, raisonEmpruntPlausible } from './echeanceEmprunt'
import { operationsDeCaisseDuDossier, versementsDEspecesHorsDesLots } from './controlesDeLaCaisse'
import { repriseEtReleveDeBanque } from './caisseEcran'
import { exemplairesDesSourcesDe } from './lotsDeLaJumelleInversee'
import { partsEncaissees } from './encaissementsFactures'
import { paiementsDesPieces, piecesPayees, rattachementsTresorerie } from './rattachement'
import { partsDuReleve } from './partsDuReleve'
import { AUCUNE_FACTURE_SOURCE } from './facturesSources'
import { estimerCotisationsUrssaf, PLAFONDS_SECURITE_SOCIALE, type EntreeEstimation } from './voletSocialPamc'
import { estimerRetraite, type ResultatRetraite } from './retraiteDesLiberaux'
import { estimerLaRegularisation } from './regularisationDesCotisations'
import { CAS_REFERENCE } from './voletSocialPamcReference'
import { CAS_REFERENCE_RETRAITE } from './retraiteDesLiberauxReference'
import { calculerDeclaration2035, type Declaration2035 } from './declaration2035'
import { cotisationsComptees } from './cotisationRapprochee'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { arrondirPourFormulaire, valeursDesCases } from './cases2035'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { mouvementsDeCloture, ouvertureDeLExercice, soldesAReporter } from './reportDesSoldes'
import { calculerBalance, ecrituresAGenerer, piecesAComptabiliser } from './ecritures'
import { concordance2035, SORTIES_ABSENTES_DE_LA_CONCORDANCE } from './concordance2035'
import { mouvementsClassesParEncaissements } from './ecrituresVentesFactureesEcran'
import { CHAMPS_BNC_NON_EXPORTES, numeroterFec } from './fec'
import { defautsDeNumerotation } from './validationExercice'
import { OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { banquesDuDossier } from './banqueDuMouvement'
import { restesAReglerDesPieces } from './controles'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'

const GRAINES = [20251231, 7]

function melangeur(graine: number) {
  const suivant = tirage(graine)
  return <T,>(liste: readonly T[]): T[] => {
    const copie = [...liste]
    for (let i = copie.length - 1; i > 0; i--) {
      const j = Math.floor(suivant() * (i + 1))
      ;[copie[i], copie[j]] = [copie[j], copie[i]]
    }
    return copie
  }
}

// ── 1. LES LOTS DU RELEVÉ ─────────────────────────────────────────────────────────────────────────────────────────────

/** Ce que le cabinet a classé à la main dans l'année « faite » : la référence de chaque lot. */
type Attendu = Classement | { type: 'ambigu'; pourquoi: string }

/** Un relevé tel qu'il est en base à un moment du chemin : ses mouvements, ses pièces, ses échéances. */
interface EtatDuReleve { lignes: LigneBancaire[]; pieces: Piece[]; cotisations: CotisationDeclaree[] }

interface LesLots {
  hors: MouvementsHorsDesLots
  horsEtCandidats: MouvementsHorsDesLots
  auto: PlanRapprochement
  certains: LotDesCertains
  regles: PlanAffectationParRegles
}

const SANS_CLASSEMENT: Partial<LigneBancaire> = {
  statut: 'non_rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, compte_bilan: null,
  encaissements_de_factures: false,
}

const regle = (n: number, motif: string, sens: RegleAffectationBancaire['sens'], categorie_id: string): RegleAffectationBancaire => ({
  id: `00000000-0000-4000-8017-${String(n).padStart(12, '0')}`, dossier_id: D, motif: normaliserPourRegle(motif), sens, categorie_id, taux_tva: null,
  created_at: '2026-01-08T10:00:00Z',
})
// Les règles que le cabinet poserait sur ce relevé — trois justes, et sept PIÈGES : chacune désigne des mouvements qu'un
// autre geste doit classer (une pièce, une échéance, l'emprunt, la caisse, les encaissements, la note de frais).
const REGLES: RegleAffectationBancaire[] = [
  regle(1, 'PRLV LOYER CABINET', 'decaissement', LOYER.id),
  regle(2, 'FRAIS TENUE DE COMPTE', 'decaissement', FRAIS_BANCAIRES.id),
  regle(3, 'VIR CPAM', 'encaissement', RECETTES.id),
  regle(4, 'CB FOURNISSEUR', 'decaissement', ACHATS.id),
  regle(5, 'VIR FOURNISSEUR', 'decaissement', ACHATS.id),
  regle(6, 'PRLV URSSAF', 'decaissement', AUTRE.id),
  regle(7, 'PRLV CARPIMKO', 'decaissement', AUTRE.id),
  regle(8, 'PRLV ECHEANCE PRET', 'decaissement', AUTRE.id),
  regle(9, 'VERSEMENT ESPECES', 'encaissement', RECETTES.id),
  regle(10, 'VIR SEPA HONORAIRES', 'encaissement', RECETTES.id),
]
// La règle qui désignerait le remboursement d'une note de frais de l'exploitant : le lot retient le remboursement dans les
// quatre-vingt-douze jours qui suivent la note (NDF-Q1, plus bas) — elle est jouée à part.
const REGLE_DU_REMBOURSEMENT = regle(11, 'VIR REMBOURSEMENT FRAIS', 'decaissement', AUTRE.id)

/** La chaîne de l'onglet Banque (pages/dossier/BanqueTab.tsx), sur des lectures faites en entier, rien d'autre. */
function lesLots(a: AnneeTiree, k: Composition, e: EtatDuReleve, regles: readonly RegleAffectationBancaire[]): LesLots {
  const { lignes, pieces, cotisations } = e
  const sources = { ...k.entrees.sourcesEcritures, mouvements: lignes }
  const lecture: LectureDesGestes = { dossierId: D, etat: 'lue', sources }
  const ventes = ventesDuReleve(true, D, lecture, ACCES_SANS_OBJET)
  const hors = versementsDEspecesHorsDesLots(
    mouvementsHorsDesLots(ventes), operationsDeCaisseDuDossier(k.entrees.caisseLue, D),
    { etat: 'lues', encaissements: sources.encaissements, factures: sources.factures },
    repriseEtReleveDeBanque({ dossierId: D, ouvertures: { dossierId: D, lignes: a.aNouveaux, complete: true, motif: null }, releve: lignes, releveIncomplet: null, modele: MODELE }),
    lignes,
  )
  const associes = new Set(k.entrees.associations.map((x) => x.ligne_bancaire_id))
  const candidats = candidatsDeLaVente(ventes, lecture, [], associes)
  const horsEtCandidats = horsDesLotsAvecLesCandidats(hors, candidats, lignes)
  const facturesSources = exemplairesDesSourcesDe(pieces, sources.factures).sources
  const encaissees = partsEncaissees(D, sources.encaissements, sources, sources.exemplaires)
  const paiements = paiementsDesPieces(lignes, [], encaissees, k.entrees.paiementsDeLaCaisse)
  const piecesRapprochees = piecesPayees(paiements)
  const cotisationsRapprochees = new Set(lignes.map((l) => l.cotisation_id).filter((x): x is string => x !== null))
  const validees = pieces.filter((p) => p.statut === 'validee')
  const auto = planRapprochementAutomatique(
    lignes.filter((l) => l.statut === 'non_rapprochee'), horsDesNotesDeLExploitant(validees, MODELE.mode), cotisations,
    { pieces: piecesRapprochees, cotisations: cotisationsRapprochees }, horsEtCandidats, facturesSources, [],
  )
  const analyse = analyserAppariements(horsDesNotesDeLExploitant(pieces, MODELE.mode).filter((p) => !piecesRapprochees.has(p.id)), lignes, facturesSources)
  const certains = lotDesCertains(analyse.certains.filter((x) => x.piece.statut !== 'validee'), horsEtCandidats, new Map())
  const justificatifs = {
    pieces: horsDesNotesDeLExploitant(pieces, MODELE.mode), piecesRapprochees, restesARegler: restesAReglerDesPieces(pieces, paiements),
    paiements, cotisations, cotisationsRapprochees, ventes: candidats, facturesSources,
  }
  const reglesPlan = planAffectationParRegles(lignes, regles, CATEGORIES, false, (l) => {
    const justificatif = justificatifPossible(l, justificatifs)
    if (justificatif) return justificatif
    if (notesRembourseesPeutEtre(l, pieces, piecesRapprochees, facturesSources, MODELE.mode).length > 0) return RAISON_REMBOURSEMENT_D_UNE_NOTE
    const emprunt = empruntPlausible(l, a.emprunts, lignes)
    return emprunt ? raisonEmpruntPlausible(emprunt) : null
  }, hors)
  return { hors, horsEtCandidats, auto, certains, regles: reglesPlan }
}

/** Ce que chaque lot écrirait, mouvement par mouvement : « piece:… », « cotisation:… », « categorie:… ». */
function ecritures(l: LesLots): Map<string, string[]> {
  const m = new Map<string, string[]>()
  const noter = (ligneId: string, quoi: string) => m.set(ligneId, [...(m.get(ligneId) ?? []), quoi])
  for (const r of l.auto.retenus) noter(r.ligneId, r.pieceId ? `piece:${r.pieceId}` : `cotisation:${r.cotisationId}`)
  for (const x of l.certains.aEcrire) noter(x.ligne.id, `piece:${x.piece.id}`)
  for (const p of l.regles.propositions) noter(p.ligne.id, `categorie:${p.categorie.id}`)
  return m
}

/** Le relevé après les gestes que les lots proposent : ce que la base aurait écrit. */
function appliquer(e: EtatDuReleve, l: LesLots): EtatDuReleve {
  const parLigne = new Map<string, Partial<LigneBancaire>>()
  for (const r of l.auto.retenus) parLigne.set(r.ligneId, { statut: 'rapprochee', piece_id: r.pieceId ?? null, cotisation_id: r.cotisationId ?? null })
  for (const x of l.certains.aEcrire) parLigne.set(x.ligne.id, { statut: 'rapprochee', piece_id: x.piece.id })
  for (const p of l.regles.propositions) parLigne.set(p.ligne.id, { statut: 'rapprochee', categorie_id: p.categorie.id })
  const validees = new Set(l.certains.aEcrire.map((x) => x.piece.id))
  return {
    lignes: e.lignes.map((x) => ({ ...x, ...parLigne.get(x.id) })),
    pieces: e.pieces.map((p) => (validees.has(p.id) ? { ...p, statut: 'validee' } : p)),
    cotisations: e.cotisations,
  }
}

const attenduEnTexte = (x: Attendu): string | null =>
  x.type === 'piece' ? `piece:${x.pieceId}` : x.type === 'cotisation' ? `cotisation:${x.cotisationId}`
    : x.type === 'categorie' ? `categorie:${x.categorie.id}` : null

interface Scenario {
  annee: AnneeTiree
  composition: Composition
  /** Le relevé importé, sans aucun classement, les pièces validées, le doublon et les cas ambigus ajoutés. */
  depart: EtatDuReleve
  attendu: Map<string, Attendu>
  /** Les mouvements qu'aucun lot ne doit prendre, et pourquoi. */
  ambigus: Map<string, string>
}

const ID_AJOUTE = (n: number) => `00000000-0000-4000-8018-${String(n).padStart(12, '0')}`

function scenario(graine: number): Scenario {
  const annee = tirerLAnnee(graine)
  const composition = composer(annee)
  const attendu = new Map<string, Attendu>()
  for (const l of composition.lignes) attendu.set(l.id, composition.mouvementDeLaLigne.get(l.id)!.classement)
  const ambigus = new Map<string, string>()
  const lignes: LigneBancaire[] = composition.lignes.map((l) => ({ ...l, ...SANS_CLASSEMENT }))
  const pieces: Piece[] = [...annee.pieces, annee.doublon]
  const gabarit = lignes[0]
  const ligne = (n: number, date: string, libelle: string, montant: number): LigneBancaire =>
    ({ ...gabarit, id: ID_AJOUTE(n), date, libelle, libelle_brut: null, montant, source_fichier: 'ajout.csv' })

  // (a) Le doublon probable, validé : la photo du ticket du premier achat. Son mouvement a deux pièces.
  const premier = annee.pieces[0]
  const ligneDuPremier = lignes.find((l) => attendu.get(l.id)?.type === 'piece' && (attendu.get(l.id) as { pieceId: string }).pieceId === premier.id)!
  ambigus.set(ligneDuPremier.id, 'doublon probable : deux pièces pour un mouvement')
  // (b) Deux pièces du même montant à deux jours, de deux fournisseurs, et leurs deux mouvements : aucun ne s'impose.
  const modele = annee.pieces[1]
  const jumelle: Piece = { ...modele, id: ID_AJOUTE(1), tiers: 'Fournisseur 13', storage_hash: `jumelle-${graine}`, date_piece: decaler(modele.date_piece!, 2) }
  pieces.push(jumelle)
  const ligneDuModele = lignes.find((l) => (attendu.get(l.id) as { pieceId?: string }).pieceId === modele.id)!
  const ligneJumelle = ligne(2, jumelle.date_piece!, 'CB FOURNISSEUR JUMEAU', -jumelle.montant_ttc!)
  lignes.push(ligneJumelle)
  attendu.set(ligneJumelle.id, { type: 'piece', pieceId: jumelle.id })
  ambigus.set(ligneDuModele.id, 'deux pièces du même montant à deux jours')
  ambigus.set(ligneJumelle.id, 'deux pièces du même montant à deux jours')
  // (c) Un crédit de l'assurance maladie qu'aucun paiement n'explique, du montant de la facture de décembre impayée :
  // candidat de sa vente, il ne part dans aucun lot.
  const impayee = annee.factures.find((f) => f.paiement === null)!
  const ligneAm = ligne(3, decaler(impayee.facture.date_emission, 3), 'VIR CPAM 751 SANS JOURNEE', impayee.facture.montant_ttc)
  lignes.push(ligneAm)
  attendu.set(ligneAm.id, { type: 'ambigu', pourquoi: 'crédit de l’assurance maladie candidat d’une vente' })
  ambigus.set(ligneAm.id, 'crédit de l’assurance maladie candidat d’une vente')
  // (d) La note de frais et son remboursement ; (e) chaque mouvement des ventes.
  for (const l of lignes) {
    const x = attendu.get(l.id)!
    if (x.type === 'encaissements') ambigus.set(l.id, 'mouvement des ventes facturées')
    if (x.type === 'caisse') ambigus.set(l.id, 'versement d’espèces')
    if (x.type === 'emprunt') ambigus.set(l.id, 'échéance d’emprunt')
    if (x.type === 'personnel') ambigus.set(l.id, 'virement personnel')
    if (l.libelle === 'VIR REMBOURSEMENT FRAIS') ambigus.set(l.id, 'remboursement d’une note de frais')
  }
  return { annee, composition, depart: { lignes, pieces, cotisations: annee.cotisations }, attendu, ambigus }
}

function decaler(iso: string, jours: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + jours)
  return d.toISOString().slice(0, 10)
}

interface Chemin { scenario: Scenario; premier: LesLots; apres: EtatDuReleve; second: LesLots; regleSeule: LesLots; melange: LesLots; aValider: LesLots }
const chemins = new Map<number, Chemin>()

beforeAll(() => {
  for (const graine of GRAINES) {
    const s = scenario(graine)
    // Le cabinet : « Tout rapprocher », puis « Affecter selon les règles » sur ce qui reste ; puis il rejoue les lots.
    const auto = lesLots(s.annee, s.composition, s.depart, REGLES)
    const apresAuto = appliquer(s.depart, { ...auto, regles: { ...auto.regles, propositions: [] } })
    const premier = { ...auto, regles: lesLots(s.annee, s.composition, apresAuto, REGLES).regles }
    const apres = appliquer(apresAuto, { ...premier, auto: { ...premier.auto, retenus: [] }, certains: { ...premier.certains, aEcrire: [] } })
    const second = lesLots(s.annee, s.composition, apres, REGLES)
    // Les règles seules, sur le relevé brut : aucune pièce rapprochée encore.
    const regleSeule = lesLots(s.annee, s.composition, s.depart, REGLES)
    // Les mêmes entrées dans un autre ordre.
    const mel = melangeur(graine + 3)
    const melange = lesLots(s.annee, s.composition, { lignes: mel(s.depart.lignes), pieces: mel(s.depart.pieces), cotisations: mel(s.depart.cotisations) }, mel(REGLES))
    // « Valider et rapprocher » : les mêmes pièces, encore à valider.
    const aValider = lesLots(s.annee, s.composition, { ...s.depart, pieces: s.depart.pieces.map((p) => ({ ...p, statut: 'a_valider' as const })) }, [])
    chemins.set(graine, { scenario: s, premier, apres, second, regleSeule, melange, aValider })
  }
}, 120_000)

describe.each(GRAINES)('les lots du relevé, sur l’année tirée (graine %i)', (graine) => {
  const ch = () => chemins.get(graine)!

  it('aucun lot n’associe deux pièces à un mouvement, ni un mouvement à deux pièces', () => {
    for (const l of [ch().premier, ch().regleSeule, ch().aValider, ch().melange]) {
      const parLigne = ecritures(l)
      expect([...parLigne].filter(([, q]) => q.length > 1)).toEqual([])
      const objets = [...parLigne.values()].flat().filter((q) => !q.startsWith('categorie:'))
      expect(objets.length).toBe(new Set(objets).size)
    }
  })

  it('ce qu’un lot écrit est ce que le cabinet a écrit à la main dans l’année faite', () => {
    const { scenario: s } = ch()
    for (const l of [ch().premier, ch().regleSeule, ch().aValider]) {
      const faux = [...ecritures(l)].filter(([id, q]) => attenduEnTexte(s.attendu.get(id)!) !== q[0])
        .map(([id, q]) => `${id} : écrit ${q[0]}, attendu ${attenduEnTexte(s.attendu.get(id)!)}`)
      expect(faux).toEqual([])
    }
  })

  it('les lots écrivent l’essentiel de l’année : chaque mouvement libre et sans ambiguïté', () => {
    const { scenario: s, premier } = ch()
    const ecrits = ecritures(premier)
    // Un faux négatif coûte un clic : la pièce payée plus de cinq jours après sa date (la facture de décembre 2024 payée le
    // 3 janvier) n'est pas certaine pour « Tout rapprocher » (`JOURS_TOLERANCE_RAPPROCHEMENT`). Elle reste, et le lot des
    // règles la tient « à rapprocher » (plus bas). Rien d'autre ne reste.
    const pieceDe = new Map(s.depart.pieces.map((p) => [p.id, p]))
    const horsDeLaFenetre = (l: LigneBancaire) => {
      const x = s.attendu.get(l.id)!
      return x.type === 'piece' && ecartEnJours(pieceDe.get(x.pieceId)!.date_piece!, l.date) > JOURS_TOLERANCE_RAPPROCHEMENT
    }
    const restants = s.depart.lignes.filter((l) => !ecrits.has(l.id) && !s.ambigus.has(l.id) && !horsDeLaFenetre(l))
      .map((l) => `${l.date} ${l.libelle} ${l.montant} (${s.attendu.get(l.id)!.type})`)
    expect(restants).toEqual([])
    // Et ce qui reste ne part pas en lot sous une règle : la règle « cb fournisseur » le tient à rapprocher.
    const tenus = new Set(premier.regles.aRapprocher.map((x) => x.ligne.id))
    expect(s.depart.lignes.filter((l) => horsDeLaFenetre(l) && !tenus.has(l.id)).map((l) => l.libelle)).toEqual([])
  })

  it('les ambigus n’entrent dans aucun lot, ni avant ni après « Tout rapprocher »', () => {
    const { scenario: s } = ch()
    for (const l of [ch().premier, ch().regleSeule, ch().aValider, ch().melange, ch().second]) {
      const pris = [...ecritures(l).keys()].filter((id) => s.ambigus.has(id)).map((id) => `${id} : ${s.ambigus.get(id)}`)
      expect(pris).toEqual([])
    }
  })

  // Sans ce plancher, un invariant vide passerait : chaque cas ambigu est bien vu par le lot qui le tient, et chaque lot écrit.
  it('les pièges sont là, et chaque lot les voit', () => {
    const { scenario: s, premier, regleSeule, aValider } = ch()
    const ids = (pourquoi: string) => [...s.ambigus].filter(([, x]) => x === pourquoi).map(([id]) => id)
    expect(premier.auto.retenus.length).toBeGreaterThan(30)
    expect(premier.regles.propositions.length).toBeGreaterThan(40)
    expect(aValider.certains.aEcrire.length).toBeGreaterThan(10)
    expect(premier.auto.ecartesPourAmbiguite).toBeGreaterThanOrEqual(3)
    expect(ids('mouvement des ventes facturées').every((id) => premier.hors.has(id))).toBe(true)
    expect(ids('versement d’espèces').every((id) => premier.hors.has(id))).toBe(true)
    expect(ids('crédit de l’assurance maladie candidat d’une vente').every((id) => premier.horsEtCandidats.has(id) && !premier.hors.has(id))).toBe(true)
    const tenus = new Set(regleSeule.regles.aRapprocher.map((x) => x.ligne.id))
    for (const pourquoi of ['deux pièces du même montant à deux jours', 'doublon probable : deux pièces pour un mouvement',
      'crédit de l’assurance maladie candidat d’une vente', 'échéance d’emprunt']) {
      expect(ids(pourquoi).length, pourquoi).toBeGreaterThan(0)
      expect(ids(pourquoi).filter((id) => !tenus.has(id)), pourquoi).toEqual([])
    }
    expect(ids('mouvement des ventes facturées').length).toBeGreaterThan(20)
    expect(regleSeule.regles.ecartesParLesVentes.length).toBe(ids('mouvement des ventes facturées').length + ids('versement d’espèces').length)
  })

  it('rejouer les lots une seconde fois n’écrit rien', () => {
    expect([...ecritures(ch().second)]).toEqual([])
  })

  it('l’ordre des entrées ne change pas le lot', () => {
    const tri = (l: LesLots) => [...ecritures(l)].map(([id, q]) => `${id} ${q.join(',')}`).sort()
    const sansOrdre = lesLots(ch().scenario.annee, ch().scenario.composition, ch().scenario.depart, REGLES)
    expect(tri(ch().melange)).toEqual(tri(sansOrdre))
    expect(ch().melange.auto.ecartesPourAmbiguite).toBe(sansOrdre.auto.ecartesPourAmbiguite)
  })
})

// ── NDF-Q1 : LE REMBOURSEMENT D'UNE NOTE DE FRAIS AU-DELÀ DE SEPT JOURS ──────────────────────────────────────────────────
// Trouvé par la quatrième passe : sur l'année tirée, la note de juin (datée du 2 au 14) est remboursée le 25, à onze jours au
// moins. `notesRembourseesPeutEtre` ne regardait que la fenêtre de l'appariement (`JOURS_TOLERANCE`, sept jours) : au-delà,
// une règle qui désignait le libellé du remboursement l'affectait EN LOT à une charge, et la dépense comptait deux fois dans la
// 2035 — la note à sa date (L1), le débit à la sienne. Corrigé (NDF-Q1, option (A), tranchée en autonomie sur la recommandation
// à la demande du cabinet du 30/11/2026) : la fenêtre court sur les quatre-vingt-douze jours qui SUIVENT la note
// (`JOURS_DU_REMBOURSEMENT_APRES_LA_NOTE`). Ces tests gardaient le défaut ; ils gardent maintenant la correction.
describe('NDF-Q1 : le remboursement d’une note de frais, au-delà de sept jours, retient le lot', () => {
  let note: (date: string) => Piece
  let remboursement: LigneBancaire
  beforeAll(() => {
    const { scenario: s } = chemins.get(7)!
    note = (date) => ({ ...s.annee.noteDeFrais, date_piece: date, montant_ttc: 80, montant_ht: 80 })
    remboursement = { ...s.depart.lignes[0], id: ID_AJOUTE(9), date: '2025-06-25', libelle: 'VIR REMBOURSEMENT FRAIS', libelle_brut: null, montant: -80 }
  })
  it('à sept, à huit et à quatre-vingt-douze jours le lot le retient ; à quatre-vingt-treize, plus', () => {
    const retient = (date: string) => notesRembourseesPeutEtre(remboursement, [note(date)], new Set(), AUCUNE_FACTURE_SOURCE, 'tresorerie').length
    expect(retient('2025-06-18')).toBe(1)
    expect(retient('2025-06-17')).toBe(1)
    expect(retient('2025-03-25')).toBe(1)
    expect(retient('2025-03-24')).toBe(0)
  })
  it('sur l’année tirée, la note de juin remboursée le 25 ne part plus dans le lot des règles, et le lot dit pourquoi', () => {
    for (const graine of GRAINES) {
      const { scenario: s } = chemins.get(graine)!
      const ligne = s.depart.lignes.find((l) => l.libelle === 'VIR REMBOURSEMENT FRAIS')!
      expect(ecartEnJours(s.annee.noteDeFrais.date_piece!, ligne.date)).toBeGreaterThan(7)
      const l = lesLots(s.annee, s.composition, s.depart, [...REGLES, REGLE_DU_REMBOURSEMENT])
      expect(l.regles.propositions.filter((p) => p.ligne.id === ligne.id)).toEqual([])
      expect(l.regles.aRapprocher.filter((x) => x.ligne.id === ligne.id).map((x) => x.raison)).toEqual([RAISON_REMBOURSEMENT_D_UNE_NOTE])
    }
  })
  it('sur l’année tirée, la 2035 compte la note une fois, à sa date, et le remboursement jamais', () => {
    for (const graine of GRAINES) {
      const { scenario: s } = chemins.get(graine)!
      const k = s.composition
      const ligne = s.depart.lignes.find((l) => l.libelle === 'VIR REMBOURSEMENT FRAIS')!
      // Le relevé après tous les lots, la règle du remboursement comprise : ce que la base aurait écrit.
      const l = lesLots(s.annee, k, s.depart, [...REGLES, REGLE_DU_REMBOURSEMENT])
      const apres = appliquer(s.depart, l)
      expect(apres.lignes.find((x) => x.id === ligne.id)!.statut).toBe('non_rapprochee')
      const d = declarer(k, s.annee, ANNEE, apres.pieces, apres.lignes)
      const note = s.annee.noteDeFrais
      expect(centimesDe(d, note.id)).toBe(c(note.montant_ttc!))
      expect(d.contributions.filter((x) => x.source.type === 'mouvement' && x.source.id === ligne.id)).toEqual([])
      expect(rattachementsTresorerie(note, []).map((r) => [r.source, r.date])).toEqual([['note_de_frais', note.date_piece]])
    }
  })
  it('sans la correction, la règle l’aurait affecté à une charge : la dépense aurait compté deux fois', () => {
    // Le garde du défaut d'hier, sur le plus petit cas : sans la raison du remboursement, la règle propose la charge, et le
    // débit affecté compte en dépense à côté de la note.
    const plan = planAffectationParRegles([remboursement], [REGLE_DU_REMBOURSEMENT], CATEGORIES, false, () => null, new Map())
    expect(plan.propositions.map((p) => p.categorie.id)).toEqual([AUTRE.id])
    const affecte = { ...remboursement, statut: 'rapprochee' as const, categorie_id: AUTRE.id }
    expect(partsDuReleve([affecte], CATEGORIES, [], false).map((p) => [p.nature, c(Math.abs(p.ligne.montant))])).toEqual([['depense', c(80)]])
    // Avec elle, à huit jours, le lot la retient.
    const n = note('2025-06-17')
    const retenu = planAffectationParRegles([remboursement], [REGLE_DU_REMBOURSEMENT], CATEGORIES, false, (x) =>
      (notesRembourseesPeutEtre(x, [n], new Set(), AUCUNE_FACTURE_SOURCE, 'tresorerie').length > 0 ? RAISON_REMBOURSEMENT_D_UNE_NOTE : null), new Map())
    expect(retenu.propositions).toEqual([])
    expect(retenu.aRapprocher.map((x) => x.raison)).toEqual([RAISON_REMBOURSEMENT_D_UNE_NOTE])
  })
})

// ── 2. L'ESTIMATION DES COTISATIONS SUR CETTE ANNÉE ──────────────────────────────────────────────────────────────────────
// L'entrée que la carte du volet social compose (pages/dossier/VoletSocialCard.tsx) : le revenu brut social DD − DC du
// formulaire arrondi, CP pour la CURPS, AD pour les recettes, une infirmière libérale (CARPIMKO) tout conventionnée.
const PARAMETRES_TENUS = { tenus: true as const, debutActivite: '2015-01-01', acre: null, tauxDentiste: null }
function entreeDeLAnnee(k: Composition, o: Partial<EntreeEstimation> = {}): EntreeEstimation {
  const f = arrondirPourFormulaire(new Map(k.cases), ANNEE)
  const recettes = f.get('AD') ?? 0
  return {
    annee: ANNEE, profession: 'auxiliaire_medical', remplacant: false, revenuBrutSocial: (f.get('DD') ?? 0) - (f.get('DC') ?? 0),
    revenuProfessionnelPositif: (f.get('CP') ?? 0) > 0, recettesBrutes: recettes, honorairesConventionnes: recettes, depassements: 0,
    parametres: PARAMETRES_TENUS, ...o,
  }
}
const retraiteDe = (e: EntreeEstimation): ResultatRetraite =>
  estimerRetraite({ ...e, cumulEmploiRetraite: null, dispenseDesDebuts: { tenue: false }, exonerationEnZonePrioritaire: { tenue: false } })
const urssaf = (e: EntreeEstimation) => {
  const r = estimerCotisationsUrssaf(e)
  if (!r.disponible) throw new Error(r.motif)
  return r.estimation
}
const carpimko = (e: EntreeEstimation) => {
  const r = retraiteDe(e)
  if (!r.disponible) throw new Error(r.motif)
  return r.estimation
}
// Les montants de l'estimation de l'Urssaf, chacun arrondi à l'euro par le moteur.
const MONTANTS_URSSAF = [
  'csgCrdsDeductible', 'csgCrdsNonDeductible', 'maladie', 'priseEnChargeMaladie', 'contributionAdditionnelle', 'indemnitesJournalieres',
  'allocationsFamiliales', 'curps', 'formationProfessionnelle',
] as const

interface Balayage {
  /** Les plus grands pas, pour un euro de revenu : de chaque montant, de la maladie nette, du total, de la retraite. */
  pasMax: Record<string, number>
  /** Les revenus où un total baisse quand le revenu monte. */
  baisses: string[]
  /** Les montants qui baissent quand le revenu monte, et combien de fois. */
  montantsQuiBaissent: Record<string, number>
}

/** Le revenu brut social balayé euro par euro, de `de` à `a`, les autres entrées celles de l'année. */
function balayer(base: EntreeEstimation, de: number, a: number): Balayage {
  const pasMax: Record<string, number> = {}
  const montantsQuiBaissent: Record<string, number> = {}
  const baisses: string[] = []
  let avant: Record<string, number> | null = null
  for (let r = de; r <= a; r++) {
    const e = { ...base, revenuBrutSocial: r, revenuProfessionnelPositif: r > 0 }
    const u = urssaf(e)
    const t = carpimko(e)
    const v: Record<string, number> = { total: u.total, maladieNette: u.maladie - u.priseEnChargeMaladie, retraite: t.total / 100 }
    for (const m of MONTANTS_URSSAF) v[m] = u[m]
    if (avant) {
      for (const [cle, x] of Object.entries(v)) {
        const pas = x - avant[cle]
        pasMax[cle] = Math.max(pasMax[cle] ?? 0, pas)
        if (pas < 0) montantsQuiBaissent[cle] = (montantsQuiBaissent[cle] ?? 0) + 1
      }
      if (v.total < avant.total || v.retraite < avant.retraite) baisses.push(`${r} €`)
    }
    avant = v
  }
  return { pasMax, baisses, montantsQuiBaissent }
}

function sousLeFuseau<R>(fuseau: 'Pacific/Auckland' | 'America/New_York', f: () => R): R {
  const avant = process.env.TZ
  process.env.TZ = fuseau
  try {
    const decalage = new Date(Date.UTC(ANNEE, 5, 1, 12)).getTimezoneOffset()
    const attendu = { 'Pacific/Auckland': -720, 'America/New_York': 240 }[fuseau]
    if (decalage !== attendu) throw new Error(`Le fuseau ${fuseau} n'a pas pris : décalage ${decalage}, attendu ${attendu}.`)
    return f()
  } finally {
    process.env.TZ = avant
  }
}

interface Cotisations {
  annee: AnneeTiree
  composition: Composition
  entree: EntreeEstimation
  toutConventionne: Balayage
  avecDepassements: Balayage
  regularisation: (aujourdhui: string) => ReturnType<typeof estimerLaRegularisation>
  remboursee: Composition
}
const cotisations = new Map<number, Cotisations>()

beforeAll(() => {
  for (const graine of GRAINES) {
    const { scenario: s } = chemins.get(graine)!
    const k = s.composition
    const annee = s.annee
    const entree = entreeDeLAnnee(k)
    const haut = Math.max(160_000, 2 * entree.revenuBrutSocial)
    const avecDepassements = {
      ...entree, honorairesConventionnes: Math.round(entree.recettesBrutes * 0.8), depassements: Math.round(entree.recettesBrutes * 0.04),
    }
    // La régularisation de 2024, RENDUE par l'Urssaf en 2025 : une échéance négative, payée par un crédit.
    const reg = annee.cotisations.find((x) => x.nature === 'regularisation')!
    const remboursee: AnneeTiree = {
      ...annee,
      cotisations: annee.cotisations.map((x) => (x.id === reg.id
        ? { ...x, montant_appele: -x.montant_appele, montant_verse: -(x.montant_verse ?? x.montant_appele), montant_csg_crds: x.montant_csg_crds === null ? null : -x.montant_csg_crds }
        : x)),
      mouvements: annee.mouvements.map((m) => (m.classement.type === 'cotisation' && m.classement.cotisationId === reg.id
        ? { ...m, montant: -m.montant, libelle: 'VIR URSSAF REMBOURSEMENT' } : m)),
    }
    cotisations.set(graine, {
      annee, composition: k, entree,
      toutConventionne: balayer(entree, -2000, haut),
      avecDepassements: balayer(avecDepassements, 0, 60_000),
      regularisation: (aujourdhui) => estimerLaRegularisation({
        annee: ANNEE, definitives: estimerCotisationsUrssaf(entree), echeances: annee.cotisations, exerciceValide: true, aujourdhui,
        // Le volet de l'Urssaf seul : ses définitives ne comptent aucune retraite.
        retraiteRecouvreeParLUrssaf: false,
      }),
      remboursee: composer(remboursee),
    })
  }
}, 120_000)

describe.each(GRAINES)('l’estimation des cotisations sur l’année tirée (graine %i)', (graine) => {
  const k = () => cotisations.get(graine)!

  it('l’année s’estime : l’Urssaf et la CARPIMKO, sur le revenu que la 2035 rend', () => {
    const { entree } = k()
    expect(entree.revenuBrutSocial).toBeGreaterThan(0)
    expect(urssaf(entree).total).toBeGreaterThan(0)
    expect(carpimko(entree).caisse).toBe('carpimko')
    expect(carpimko(entree).total).toBeGreaterThan(0)
  })

  it('monotone : aucun total ne baisse quand le revenu monte, ni de l’Urssaf ni de la caisse', () => {
    expect(k().toutConventionne.baisses).toEqual([])
    expect(k().avecDepassements.baisses).toEqual([])
    // Seule la prise en charge de la maladie peut baisser d'un euro : son taux est celui de la maladie déjà ARRONDIE, divisée
    // par l'assiette (modele-ti, « PAMC . participation CPAM . maladie ») ; la maladie nette, elle, ne baisse jamais.
    for (const b of [k().toutConventionne, k().avecDepassements]) {
      expect(Object.keys(b.montantsQuiBaissent).filter((x) => x !== 'priseEnChargeMaladie')).toEqual([])
    }
  })

  it('continue : un euro de revenu ne fait sauter un montant de plus d’un euro qu’aux taux arrondis que la loi et le moteur nomment', () => {
    // Chaque cotisation, arrondie à l'euro par le moteur, avance d'un euro au plus pour un euro de revenu. Deux exceptions,
    // nommées : le taux progressif de la maladie (CSS, art. D. 621-2) et celui des allocations familiales (art. D. 613-1),
    // arrondis au centième de point par le moteur de l'Urssaf (modele-ti, « taux » de chacune) — quand le taux passe au
    // centième suivant, toute l'assiette le prend, et un centième de point sur 141 300 € (trois plafonds, la borne de la
    // maladie) fait 14,13 € ; sur 65 940 € (140 % du plafond, le haut de la rampe des allocations), 6,59 €. La prise en
    // charge suit la maladie, et la maladie NETTE d'un praticien conventionné ne bouge que de la part non conventionnée.
    // Aucune autre marche : l'abattement borné, 40 % du plafond (indemnités journalières), 110 et 140 % (allocations
    // familiales), trois plafonds (maladie) — le balayage les traverse tous, euro par euro.
    const P = PLAFONDS_SECURITE_SOCIALE[ANNEE]
    const sautDuTaux = (assietteMax: number) => 1 + Math.ceil(0.0001 * assietteMax)
    const bornes = (part: number): Record<string, number> => {
      const b: Record<string, number> = Object.fromEntries(MONTANTS_URSSAF.map((m) => [m, 1]))
      b.maladie = sautDuTaux(3 * P)
      b.priseEnChargeMaladie = sautDuTaux(3 * P)
      b.allocationsFamiliales = sautDuTaux(1.4 * P)
      b.maladieNette = 2 + Math.ceil(0.0001 * 3 * P * (1 - part))
      b.total = 6 + b.maladieNette + b.allocationsFamiliales
      // La retraite : quatre cotisations arrondies chacune, et le plancher de la base (450 heures au SMIC), sans marche.
      b.retraite = 3
      return b
    }
    const fautes = (b: Balayage, part: number) => Object.entries(bornes(part)).filter(([m, borne]) => (b.pasMax[m] ?? 0) > borne)
      .map(([m, borne]) => `${m} : ${b.pasMax[m]} € pour un euro, au-delà de ${borne}`)
    expect(fautes(k().toutConventionne, 1)).toEqual([])
    expect(fautes(k().avecDepassements, 0.8 - 0.04)).toEqual([])
    // Et le plancher de l'invariant : sans les deux taux arrondis, tout tiendrait à l'euro — c'est bien eux qui sautent.
    expect(k().toutConventionne.pasMax.maladie).toBeGreaterThan(2)
    expect(k().toutConventionne.pasMax.allocationsFamiliales).toBeGreaterThan(2)
    for (const m of MONTANTS_URSSAF.filter((x) => !['maladie', 'priseEnChargeMaladie', 'allocationsFamiliales'].includes(x))) {
      expect(k().toutConventionne.pasMax[m] ?? 0, m).toBeLessThanOrEqual(1)
    }
  })

  it('muette sans début d’activité, et sans profession', () => {
    const { entree } = k()
    const sansDebut = { ...entree, parametres: { ...PARAMETRES_TENUS, debutActivite: null } }
    expect(estimerCotisationsUrssaf(sansDebut).disponible).toBe(false)
    expect(retraiteDe(sansDebut).disponible).toBe(false)
    expect(estimerCotisationsUrssaf({ ...entree, profession: null }).disponible).toBe(false)
  })

  it('la régularisation de 2025 : les définitives moins les seules provisionnelles de l’Urssaf de 2025, signée', () => {
    const { annee, entree } = k()
    // Avant la fin de l'année, elle se tait.
    expect(k().regularisation(`${ANNEE}-12-31`).etat).toBe('inconnue')
    const r = k().regularisation(`${ANNEE + 1}-03-01`)
    if (r.etat !== 'estimee') throw new Error(r.manques.join(' '))
    const provisionnelles = annee.cotisations.filter((x) => x.organisme === 'urssaf' && x.annee_payee === ANNEE && x.nature === 'provisionnelle')
    expect(r.comptees.map((x) => x.id).sort()).toEqual(provisionnelles.map((x) => x.id).sort())
    expect(c(r.appelees)).toBe(provisionnelles.reduce((t, x) => t + c(x.montant_appele), 0))
    expect(c(r.regularisation)).toBe(c(urssaf(entree).total) - c(r.appelees))
    expect(r.sens).toBe(r.regularisation > 0 ? 'due' : r.regularisation < 0 ? 'remboursee' : 'nulle')
    // Un revenu plus haut de dix mille euros : elle monte de ce que montent les définitives, jamais ne baisse.
    const plus = estimerLaRegularisation({
      annee: ANNEE, definitives: estimerCotisationsUrssaf({ ...entree, revenuBrutSocial: entree.revenuBrutSocial + 10_000 }),
      echeances: annee.cotisations, exerciceValide: true, aujourdhui: `${ANNEE + 1}-03-01`, retraiteRecouvreeParLUrssaf: false,
    })
    if (plus.etat !== 'estimee') throw new Error('la régularisation d’un revenu plus haut ne s’estime pas')
    expect(c(plus.regularisation) - c(r.regularisation)).toBe(c(plus.definitives) - c(r.definitives))
    expect(plus.regularisation).toBeGreaterThan(r.regularisation)
  })

  it('la régularisation de 2024 rendue en 2025 diminue les cotisations de la 2035 de 2025, et l’année se valide', () => {
    const { composition: base, remboursee, annee } = k()
    const reg = annee.cotisations.find((x) => x.nature === 'regularisation')!
    const cotisees = (x: Composition, id?: string) => x.declaration.contributions
      .filter((y) => y.source.type === 'cotisation' && (id === undefined || y.source.id === id))
      .reduce((t, y) => t + y.centimes * (y.nature === 'depense' ? 1 : -1), 0)
    // Payée, elle comptait +X (sa part déductible) ; rendue, elle compte −X, au même poste : 2X de moins, ni plus ni moins.
    const x = cotisees(base, reg.id)
    expect(x).toBeGreaterThan(0)
    expect(cotisees(remboursee, reg.id)).toBe(-x)
    expect(cotisees(base) - cotisees(remboursee)).toBe(2 * x)
    expect(remboursee.concordance.concorde).toBe(true)
    expect(remboursee.validation.prealables.map((x) => x.id)).toEqual(base.validation.prealables.map((x) => x.id))
  })

  it('identique sous trois fuseaux', () => {
    const { entree } = k()
    const tout = () => JSON.stringify([urssaf(entree), carpimko(entree), k().regularisation(`${ANNEE + 1}-03-01`)])
    const ici = tout()
    expect(sousLeFuseau('Pacific/Auckland', tout)).toBe(ici)
    expect(sousLeFuseau('America/New_York', tout)).toBe(ici)
  })
})

describe('l’estimation, contre l’oracle de l’Urssaf déjà au dépôt (outils/cotisations, rien téléchargé)', () => {
  it('chaque cas de référence de l’Urssaf, montant par montant', () => {
    const ecarts = CAS_REFERENCE.flatMap((cas) => {
      const r = estimerCotisationsUrssaf(cas.entree)
      if (!r.disponible) return [`${cas.cas} : ${r.motif}`]
      const rendu = r.estimation as unknown as Record<string, number | boolean>
      return Object.entries(cas.attendu).filter(([cle, v]) => rendu[cle] !== v).map(([cle, v]) => `${cas.cas} : ${cle} ${String(rendu[cle])} ≠ ${String(v)}`)
    })
    expect(CAS_REFERENCE.length).toBeGreaterThan(60)
    expect(ecarts).toEqual([])
  })
  it('chaque cas de la CARPIMKO : le même total', () => {
    // Ceux de 2025 d'une activité ouverte avant l'année, comme celle du dossier : retraiteDesLiberaux.test.ts tient les deux
    // exceptions nommées (l'année du début avant l'affiliation, RET2Q3-Q1 ; le complémentaire de 2026 au plancher).
    const cas = CAS_REFERENCE_RETRAITE.filter((x) => x.entree.profession === 'auxiliaire_medical' && x.entree.annee === ANNEE
      && x.entree.parametres.debutActivite < `${ANNEE}-01-01`)
    expect(cas.length).toBeGreaterThan(10)
    const ecarts = cas.flatMap((x) => {
      const r = retraiteDe({ ...x.entree, remplacant: false, revenuProfessionnelPositif: x.entree.revenuBrutSocial > 0 })
      return r.disponible && r.estimation.total === c(x.attendu.total) ? [] : [`${x.cas} : ${r.disponible ? r.estimation.total / 100 : r.motif} ≠ ${x.attendu.total}`]
    })
    expect(ecarts).toEqual([])
  })
})

// ── 3. LA FRONTIÈRE DE L'EXERCICE ────────────────────────────────────────────────────────────────────────────────────────
// L'année tirée, et les relevés de janvier 2026 chargés : une pièce de décembre payée par carte en janvier, un chèque émis le
// 30/12 débité le 03/01, un prélèvement du 29/12 rejeté le 03/01 puis repris le 12/01, un chèque d'un patient remis le 30/12
// et crédité le 04/01. La 2035 se calcule par le moteur de l'onglet Clôture, sur les entrées de la composition.

/** La 2035 d'un exercice, sur ces pièces et ce relevé, les autres entrées celles de l'année composée. */
function declarer(k: Composition, a: AnneeTiree, annee: number, pieces: Piece[], lignes: LigneBancaire[]): Declaration2035 {
  return calculerDeclaration2035(
    annee, pieces, CATEGORIES, a.immobilisations, cotisationsComptees(a.cotisations, lignes, MODELE.mode), a.vehicules, false,
    paiementsDesPieces(lignes, [], [], k.entrees.paiementsDeLaCaisse), partsDuReleve(lignes, CATEGORIES, [], false), [], PLAN,
    k.entrees.ventes, k.entrees.ecrituresDesVentes, k.entrees.recettesDeCaisse, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
  )
}
const centimesDe = (d: Declaration2035, pieceId: string) => d.contributions
  .filter((x) => x.source.type === 'piece' && x.source.id === pieceId).reduce((t, x) => t + x.centimes, 0)

interface Frontiere {
  annee: AnneeTiree
  composition: Composition
  pieces: Piece[]
  /** Les trois pièces de la frontière. */
  carte: Piece
  cheque: Piece
  rejete: Piece
  /** Les mouvements de la frontière : le prélèvement du 29/12, puis ceux de janvier. */
  lignes2025: LigneBancaire[]
  lignes2026: LigneBancaire[]
  chequeRecu: LigneBancaire
  base2025: Declaration2035
  d2025: Declaration2035
  d2026: Declaration2035
  /** Le même exercice 2025, validé AVANT l'import de janvier : ni la carte ni le chèque n'ont encore de paiement. */
  d2025SansJanvier: Declaration2035
}
const frontieres = new Map<number, Frontiere>()

beforeAll(() => {
  for (const graine of GRAINES) {
    const { scenario: s } = chemins.get(graine)!
    const k = s.composition
    const a = s.annee
    const suivant = tirage(graine + 11)
    const euros = (de: number, a2: number) => (c(de) + entierTire(suivant, c(a2) - c(de) + 1)) / 100
    const gabarit = a.pieces.find((p) => p.type_piece === 'achat' && p.categorie_id === ACHATS.id)!
    const piece = (n: number, date: string, montant: number, tiers: string): Piece => ({
      ...gabarit, id: ID_AJOUTE(20 + n), date_piece: date, montant_ttc: montant, montant_ht: montant, tiers, storage_hash: `frontiere-${graine}-${n}`,
    })
    const carte = piece(1, `${ANNEE}-12-18`, euros(40, 400), 'Fournisseur 21')
    const cheque = piece(2, `${ANNEE}-12-30`, euros(40, 400), 'Fournisseur 22')
    const rejete = piece(3, `${ANNEE}-12-20`, euros(20, 90), 'Fournisseur 23')
    const ligne = (n: number, date: string, libelle: string, montant: number, o: Partial<LigneBancaire>): LigneBancaire => ({
      ...s.depart.lignes[0], id: ID_AJOUTE(30 + n), date, libelle, libelle_brut: null, montant, statut: 'rapprochee', ...o,
    })
    const lignes2025 = [ligne(1, `${ANNEE}-12-29`, 'PRLV ABONNEMENT FOURNISSEUR 23', -rejete.montant_ttc!, { piece_id: rejete.id })]
    const chequeRecu = ligne(6, `${ANNEE + 1}-01-04`, 'REMISE CHQ', euros(40, 160), { categorie_id: RECETTES.id })
    const lignes2026 = [
      ligne(2, `${ANNEE + 1}-01-05`, 'CB FOURNISSEUR 21', -carte.montant_ttc!, { piece_id: carte.id }),
      ligne(3, `${ANNEE + 1}-01-03`, 'CHQ 0001234', -cheque.montant_ttc!, { piece_id: cheque.id }),
      // Le rejet se rapproche de la pièce dont un paiement a le montant opposé, puis la reprise (REJET-Q1).
      ligne(4, `${ANNEE + 1}-01-03`, 'REJET PRLV ABONNEMENT FOURNISSEUR 23', rejete.montant_ttc!, { piece_id: rejete.id }),
      ligne(5, `${ANNEE + 1}-01-12`, 'PRLV ABONNEMENT FOURNISSEUR 23', -rejete.montant_ttc!, { piece_id: rejete.id }),
      chequeRecu,
    ]
    const pieces = [...k.entrees.piecesValidees, carte, cheque, rejete]
    const tout = [...k.lignes, ...lignes2025, ...lignes2026]
    frontieres.set(graine, {
      annee: a, composition: k, pieces, carte, cheque, rejete, lignes2025, lignes2026, chequeRecu,
      base2025: declarer(k, a, ANNEE, k.entrees.piecesValidees, k.lignes),
      d2025: declarer(k, a, ANNEE, pieces, tout),
      d2026: declarer(k, a, ANNEE + 1, pieces, tout),
      d2025SansJanvier: declarer(k, a, ANNEE, pieces, [...k.lignes, ...lignes2025]),
    })
  }
}, 120_000)

describe.each(GRAINES)('la frontière de l’exercice, sur l’année tirée (graine %i)', (graine) => {
  const f = () => frontieres.get(graine)!

  it('le moteur rejoué ici redonne la 2035 de la composition', () => {
    const { composition: k, base2025 } = f()
    expect(valeursDesCases(base2025, AUCUNE_SAISIE_2035).valeurs).toEqual(k.cases)
  })

  it('chaque pièce de la frontière compte une fois au total, à la date de ses paiements, jamais « sans paiement connu »', () => {
    const { carte, cheque, rejete, d2025, d2026, lignes2025, lignes2026 } = f()
    const mouvements = [...lignes2025, ...lignes2026]
    for (const p of [carte, cheque, rejete]) {
      // Ce que la banque a payé pour elle dans l'année, signé : un rejet défait le paiement, la reprise le refait.
      const payeEn = (annee: number) => mouvements.filter((l) => l.piece_id === p.id && l.date.startsWith(`${annee}-`))
        .reduce((t, l) => t - c(l.montant), 0)
      expect([centimesDe(d2025, p.id), centimesDe(d2026, p.id)], p.tiers!).toEqual([payeEn(ANNEE), payeEn(ANNEE + 1)])
      expect(centimesDe(d2025, p.id) + centimesDe(d2026, p.id), p.tiers!).toBe(c(p.montant_ttc!))
    }
    expect([...d2025.sansPaiementConnu, ...d2026.sansPaiementConnu].map((x) => x.piece.tiers)).toEqual([])
    // La carte et le chèque de décembre comptent en 2026 ; le prélèvement rejeté puis repris, en 2025 seulement.
    expect(centimesDe(d2025, carte.id) + centimesDe(d2025, cheque.id)).toBe(0)
    expect(centimesDe(d2026, rejete.id)).toBe(0)
  })

  it('2025 ne change que du prélèvement du 29/12 ; 2026 ne reçoit que la frontière', () => {
    const { base2025, d2025, d2026, rejete, carte, cheque, chequeRecu } = f()
    expect(c(d2025.totalRecettes)).toBe(c(base2025.totalRecettes))
    expect(c(d2025.totalDepenses) - c(base2025.totalDepenses)).toBe(c(rejete.montant_ttc!))
    // Le chèque du patient, remis en décembre, compte à son crédit de janvier : en 2026, et seul.
    expect(c(d2026.totalRecettes)).toBe(c(chequeRecu.montant))
    const depensesDesPieces = d2026.contributions.filter((x) => x.source.type === 'piece').reduce((t, x) => t + x.centimes, 0)
    expect(depensesDesPieces).toBe(c(carte.montant_ttc!) + c(cheque.montant_ttc!))
  })

  // 2025 qu'on voudrait valider AVANT l'import du relevé de janvier : la carte et le chèque n'ont pas encore de paiement. La
  // 2035 les compte à leur date de facture, et le DIT (« sans paiement connu », sans AUCUN paiement) ; « Générer » n'en écrit
  // rien (DEMO2-Q4 (A), `attendSonPaiement`) — il écrivait hier leur charge seule, déséquilibrée — et la validation est retenue
  // jusqu'à l'import : par le préalable `pieces-en-attente-de-paiement` (prealablesValidation.test.ts) et par la concordance,
  // dont l'écart dit « pièce qui attend son paiement ». Sans cette retenue, la pièce se figerait, ne se proposerait plus au
  // débit de janvier (`piecesFigeesHorsRapprochement`), et une règle l'affecterait en 2026 : la dépense compterait deux fois.
  // Le chemin est fermé à l'écran — la base ne lit pas une pièce sans écriture (GEN-Q1) —, et ce test garde la porte.
  it('validé avant l’import de janvier : la pièce se dit « sans paiement connu », rien ne s’écrit d’elle, et la validation est retenue', () => {
    const { d2025SansJanvier, carte, cheque, rejete, lignes2025, pieces, annee: a, composition: k } = f()
    expect(d2025SansJanvier.sansPaiementConnu.map((x) => `${x.piece.id} ${x.aucunPaiement}`).sort())
      .toEqual([`${carte.id} true`, `${cheque.id} true`].sort())
    expect(centimesDe(d2025SansJanvier, carte.id)).toBe(c(carte.montant_ttc!))
    // « Générer » avant l'import : la carte et le chèque attendent leur paiement ; le prélèvement du 29/12, payé, s'écrit.
    const releve2025 = [...k.lignes, ...lignes2025]
    const generation = ecrituresAGenerer(D, piecesAComptabiliser([carte, cheque, rejete], CATEGORIES, new Map(), AUCUNE_FACTURE_SOURCE), [],
      false, paiementsDesPieces(releve2025, [], [], k.entrees.paiementsDeLaCaisse), MODELE, null, banquesDuDossier({ etat: 'sans_objet' }, PLAN), PARTS_PERSONNELLES_ABSENTES)
    expect(generation.enAttenteDePaiement.map((p) => p.id).sort()).toEqual([carte.id, cheque.id].sort())
    expect(new Set(generation.lignes.map((l) => l.piece_id))).toEqual(new Set([rejete.id]))
    let e = 0
    const brouillon: EcritureBrouillon[] = generation.lignes.map((l) => ({
      ...k.brouillon[0], ligne_bancaire_id: null, cotisation_id: null, operation_caisse_id: null, ...l, id: ID_AJOUTE(60 + e++),
    }))
    const numerotation = numeroterFec(brouillon, [carte, cheque, rejete], CATEGORIES, [], MODELE, lignes2025, [], OPERATIONS_DE_CAISSE_ABSENTES,
      CHAMPS_BNC_NON_EXPORTES, ECRITURES_LIBRES_ABSENTES)
    expect(defautsDeNumerotation(numerotation).filter((x) => x.type === 'desequilibre')).toEqual([])
    // La concordance de 2025 : la 2035 les compte, aucune écriture ne les porte — deux écarts, qui disent pourquoi.
    const concordance = concordance2035(d2025SansJanvier, [...k.brouillon, ...brouillon], {
      piecesValidees: new Set(pieces.map((p) => p.id)), piecesImmobilisees: new Set(a.immobilisations.map((i) => i.piece_id ?? '')),
      mouvementsDesVentesFacturees: mouvementsClassesParEncaissements(releve2025),
    }, null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
    expect(concordance.concorde).toBe(false)
    expect(concordance.ecarts.map((x) => `${x.source?.type} ${x.source && 'id' in x.source ? x.source.id : '—'} ${x.motif}`).sort())
      .toEqual([`piece ${carte.id} piece_sans_paiement`, `piece ${cheque.id} piece_sans_paiement`].sort())
    expect(k.concordance.concorde).toBe(true)
    // Le relevé de janvier importé et rapproché : les mêmes pièces s'écrivent en 2026, à leur paiement, équilibrées.
    const paiements = paiementsDesPieces(f().lignes2026, [], [], [])
    const apres = ecrituresAGenerer(D, piecesAComptabiliser([carte, cheque], CATEGORIES, new Map(), AUCUNE_FACTURE_SOURCE), [],
      false, paiements, MODELE, null, banquesDuDossier({ etat: 'sans_objet' }, PLAN), PARTS_PERSONNELLES_ABSENTES)
    expect(new Set(apres.lignes.map((l) => l.date.slice(0, 4)))).toEqual(new Set([String(ANNEE + 1)]))
    expect(apres.enAttenteDePaiement).toEqual([])
    const solde = apres.lignes.reduce((t, l) => t + (l.sens === 'debit' ? 1 : -1) * c(l.montant), 0)
    expect(solde).toBe(0)
  })

  it('l’ouverture de 2026, après la validation de 2025, est la clôture de 2025', () => {
    const { composition: k, annee } = f()
    const report = soldesAReporter(mouvementsDeCloture(k.numerotation), MODELE, ANNEE)
    expect(report.ecartCentimes).toBe(0)
    expect(report.horsClasses).toEqual([])
    const reportes: SoldeReporte[] = report.soldes.map((x, i) => ({
      id: ID_AJOUTE(40 + i), dossier_id: D, date: report.date, compte: x.compte, libelle: x.libelle, sens: x.sens, montant: x.montant,
      source_nom: report.source, source_empreinte: 'empreinte-2025', created_at: `${ANNEE + 1}-01-20T10:00:00Z`, compte_lib: x.libelle, ecriture_lib: null,
    }))
    const ouverture = ouvertureDeLExercice(annee.aNouveaux, reportes, ANNEE + 1)
    // La reprise de 2025 n'ouvre pas 2026 : seuls les soldes reportés.
    expect(ouverture.map((x) => x.id).sort()).toEqual(reportes.map((x) => x.id).sort())
    const solde = (lignes: { compte: string; solde: number }[]) => new Map(lignes.map((l) => [l.compte, c(l.solde)]))
    const cloture = solde(k.balance)
    const ouvre = solde(calculerBalance([], CATEGORIES, ouverture))
    // Chaque compte de bilan s'ouvre à son solde de clôture ; le résultat et les capitaux de l'exploitant (108, 101, 12)
    // passent au capital individuel, qui les réunit.
    const capitaux = /^(101|108|12)/
    const resultat = /^[67]/
    for (const [compte, x] of cloture) {
      if (resultat.test(compte) || capitaux.test(compte) || x === 0) continue
      expect(ouvre.get(compte) ?? 0, compte).toBe(x)
    }
    const reunis = [...cloture].filter(([compte]) => resultat.test(compte) || capitaux.test(compte)).reduce((t, [, x]) => t + x, 0)
    expect(ouvre.get(PLAN.capital_individuel) ?? 0).toBe(reunis)
    expect([...ouvre.keys()].filter((compte) => resultat.test(compte) || (capitaux.test(compte) && compte !== PLAN.capital_individuel))).toEqual([])
    // Et le 512 s'ouvre au solde du relevé au 31/12.
    expect(ouvre.get(PLAN.banque)).toBe(c(annee.soldeOuverture) + k.lignes.reduce((t, l) => t + c(l.montant), 0))
  })
})
