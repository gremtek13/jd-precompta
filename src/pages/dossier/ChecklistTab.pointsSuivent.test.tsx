import { PARTS_DES_BIENS_DES_CONTROLES_ABSENTES } from '../../lib/partProfessionnelleDesBiensDesMoteurs'
import { VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS } from '../../lib/vehiculesAuReelDesMoteurs'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { SORTIES_ABSENTES } from '../../lib/sortieDImmobilisation'
import { CONDITIONS_DES_SORTIES_SANS_OBJET } from '../../lib/sortiesDeLaValidation'
import { ECRITURES_LIBRES_ABSENTES } from '../../lib/ecrituresLibresDesExports'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import ChecklistTab from './ChecklistTab'
import { ExercicesValidesProvider } from '../../context/ExercicesValidesContext'
import { AnneeProvider, useAnnee } from '../../context/AnneeContext'
import type { PrealableDeValidation } from '../../lib/prealablesValidation'
import type { LectureDeLaChecklist } from '../../lib/checklistLecture'
import type { ModeleComptable } from '../../lib/engagement'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import type { InformationsDossier, Piece } from '../../lib/types'
import { SANS_FACTURE_SOURCE } from '../../test/ventesFacturees'
import { NATURES_ET_SEUILS_PROPRES_PREVUS } from '../../lib/franchiseParNature'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'

// LES POINTS DE LA VUE D'ENSEMBLE SUIVENT LEURS DONNÉES, ET SEULEMENT ELLES (le banc de charge, 27/11/2026 ;
// pages/dossier/ChecklistTab.tsx). `pointsDeLaChecklist` se calcule dans un `useMemo` : un rendu sans donnée neuve ne le relance
// pas, et une relecture qui change une donnée le relance — l'écran la suit, jamais une valeur d'avant. Le câblage des points
// est gardé par ChecklistTab.test.tsx ; ici, la lecture du dossier est posée par le cas, les cartes qui lisent à part sont
// doublées, et le calcul des points est compté. Données FICTIVES.

const D = 'dossier-de-test'

// `infoEnBase` : la ligne des informations en base, que la coche met à jour — distincte de la lecture que l'écran reçoit.
const etat = vi.hoisted(() => ({ lecture: null as unknown, lectures: 0, calculs: 0, majs: [] as unknown[], infoEnBase: null as Record<string, unknown> | null, recettes: [] as unknown[], fiches: [] as unknown[], lectureDesFiches: null as unknown }))

// Le drapeau de la nature « taxable » (la 43, en production depuis le 10/12/2026, 310), joué dans ses deux états par un accesseur :
// levé, un dossier exonéré lit ses recettes comme un dossier en franchise, et passer d'un statut qui les lit à un autre relit.
const drapeauTaxable = vi.hoisted(() => ({ leve: true }))
vi.mock('../../lib/franchiseDesRecettesTaxables', async (original) => {
  const vrai = await original<typeof import('../../lib/franchiseDesRecettesTaxables')>()
  return { ...vrai, get NATURE_TAXABLE_PREVUE() { return drapeauTaxable.leve } }
})
vi.mock('../../lib/checklistLecture', () => ({
  lireLaChecklist: (...args: unknown[]) => { etat.lectures++; cloture.lecturesDeLaChecklist.push(args); return Promise.resolve(etat.lecture) },
}))
// LE CROCHET DE CLÔTURE DANS LA VUE D'ENSEMBLE (VUE-SEV-Q2 (A)) : monté sous un exercice choisi seulement ; ses préalables posés par
// le cas, exercice par exercice (« en cours » sinon), et les lectures qu'on lui passe gardées — ce sont celles de la Vue d'ensemble.
const cloture = vi.hoisted(() => ({
  prealables: new Map<number, unknown>(), chargees: [] as unknown[], lecturesDeLaChecklist: [] as unknown[][], montages: 0, partagees: 0,
}))
vi.mock('./useClotureDuDossier', () => ({
  useClotureDuDossier: () => {
    cloture.montages++
    return {
      chargerAvec: (lectures: unknown) => { cloture.chargees.push(lectures); return Promise.resolve() },
      prealablesDeLExercice: (annee: number) => cloture.prealables.get(annee) ?? { etat: 'en_cours' },
    }
  },
}))
vi.mock('../../lib/lecturesPartageesDuDossier', async (original) => {
  const vrai = await original<typeof import('../../lib/lecturesPartageesDuDossier')>()
  return { ...vrai, lireLesLecturesPartagees: (dossierId: string) => ({ dossierId, numero: ++cloture.partagees }) }
})
// Les recettes d'un dossier en franchise (TVA-179 à TVA-182) : 42 000 € encaissés le 03/08/2026, au-delà du seuil de 41 250 €.
vi.mock('../../lib/seuilsDeLaFranchiseLecture', () => ({
  lireLesSourcesDeLaFranchise: (...args: unknown[]) => {
    etat.recettes.push(args)
    return Promise.resolve({ etat: 'lues', dossierId: args[0], chiffreDAffaires: (debut: string, fin: string) => (debut <= '2026-08-03' && fin >= '2026-08-03' ? 4_200_000 : 0), debutActivite: { etat: 'lu', date: null }, soinsRembourses: () => 0 })
  },
}))
// Le drapeau des natures de recette levé (préparée 39), l'écran lit la franchise par nature : les mêmes 42 000 €, en une recette du
// relevé rangée sous une catégorie de recette, aucune case ni nature posée (le jugement d'hier, à l'octet).
vi.mock('../../lib/franchiseParNatureLecture', async () => {
  const { ventesFactureesVides } = await import('../../test/ventesFacturees')
  const { ECRITURES_LIBRES_ABSENTES: absentes } = await import('../../lib/ecrituresLibresDesExports')
  return {
    lireLaFranchiseParNature: (...args: unknown[]) => {
      etat.recettes.push(args)
      const dossierId = args[0] as string
      const categorie = { id: 'c-rec', dossier_id: dossierId, code: 'rec', libelle: 'Recettes', ordre: 1, compte_comptable: '706000', poste_2035: 'Recettes' }
      const ligne = {
        id: 'l-rec', dossier_id: dossierId, compte_bancaire_id: 'cb', date: '2026-08-03', libelle: 'VIR', montant: 42_000, statut: 'rapprochee',
        piece_id: null, cotisation_id: null, categorie_id: 'c-rec', taux_tva: null, prelevement_personnel: false, source_fichier: null,
        libelle_brut: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
        reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-08-03T09:00:00Z',
        encaissements_de_factures: false,
      }
      return Promise.resolve({
        etat: 'par_nature', dossierId,
        recettes: {
          etat: 'lues', dossierId, mouvementsDesSoins: new Set(), assujettiTva: false, debutActivite: { etat: 'lu', date: null },
          sources: {
            dossierId, piecesDeVente: [], lignes: [ligne], ventilations: [], reglements: [], categories: [categorie],
            ventesFacturees: ventesFactureesVides(dossierId), encaissees: [],
            caisse: { dossierId, enBase: false, lignes: [], complete: false, motif: 'la caisse n’est pas en base' }, ecrituresLibres: absentes,
          },
        },
        natures: { etat: 'lues', dossierId, seuilsPropres: false, natures: [] },
      })
    },
  }
})
// Les fiches des achats hors de France (TVACMP-Q2 (B)) : lues avec le reste, quel que soit le statut ; aucune d'emblée.
vi.mock('../../lib/piecesHorsDeFranceLecture', () => ({
  lireFichesHorsDeFrance: (...args: unknown[]) => {
    etat.fiches.push(args)
    return Promise.resolve(etat.lectureDesFiches ?? { fiches: [], taux: [], motif: null })
  },
}))
vi.mock('../../lib/pointsDeLaChecklist', async (original) => {
  const vrai = await original<typeof import('../../lib/pointsDeLaChecklist')>()
  return {
    ...vrai,
    pointsDeLaChecklist: (...args: Parameters<typeof vrai.pointsDeLaChecklist>) => { etat.calculs++; return vrai.pointsDeLaChecklist(...args) },
  }
})
// Les cartes qui font leur propre lecture : hors de ce que ce test garde.
vi.mock('./EncartFactureElectronique', () => ({ default: () => null }))
vi.mock('./CarteEspaceClient', () => ({ default: () => null }))
vi.mock('./AlerteHausseDuChiffreDAffaires', () => ({ default: () => null }))
vi.mock('../../components/AvisChangementDeRib', () => ({ default: () => null }))
vi.mock('../../lib/changementDeRibLecture', () => ({ useDernierChangementDeRib: () => null }))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    // La coche retient sa valeur lue (audit du 28/11/2026) : ses filtres s'appliquent à la ligne en base, et la ligne écrite
    // se rend.
    from: () => ({
      update: (valeur: unknown) => {
        const filtres: [string, unknown][] = []
        const chaine = {
          eq: (colonne: string, v: unknown) => { filtres.push([colonne, v]); return chaine },
          select: () => chaine,
          maybeSingle: () => {
            const info = etat.infoEnBase
            const visee = info !== null && filtres.every(([c, v]) => info[c] === v)
            if (visee) { etat.majs.push(valeur); Object.assign(info, valeur) }
            return Promise.resolve({ data: visee ? { id: info.id } : null, error: null })
          },
        }
        return chaine
      },
    }),
  },
}))
afterEach(() => { cleanup(); cloture.prealables.clear(); cloture.chargees = []; cloture.lecturesDeLaChecklist = []; cloture.montages = 0; cloture.partagees = 0; drapeauTaxable.leve = true; etat.lecture = null; etat.lectures = 0; etat.calculs = 0; etat.majs = []; etat.infoEnBase = null; etat.recettes = []; etat.fiches = []; etat.lectureDesFiches = null })

function piece(o: Partial<Piece> & Pick<Piece, 'id'>): Piece {
  return {
    dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/p.pdf`, nom_fichier: 'p.pdf', storage_hash: 'e',
    date_piece: '2026-03-02', tiers: 'Fournisseur fictif', montant_ht: null, montant_tva: null, montant_ttc: 40, devise: 'EUR',
    montant_devise: null, taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
    vente_hors_des_factures: false, created_at: '2026-03-02T09:00:00Z', updated_at: '2026-03-02T09:00:00Z', ...o,
  }
}

const INFO: InformationsDossier = {
  id: 'i1', dossier_id: D, vehicule_type: 'aucun', vehicule_libelle: null, jours_travailles_an: null, tickets_restaurant: true,
  justificatif_tickets_restaurant_recu: false, cheques_vacances: false, justificatif_cheques_vacances_recu: false, notes: null,
  updated_at: '2026-01-01T10:00:00Z',
}

function lecture(o: Partial<LectureDeLaChecklist>): LectureDeLaChecklist {
  return {
    notesDeFrais: { etat: 'sans_objet' }, facturesDejaPayees: { etat: 'sans_objet' }, bordereauxDeposes: null, numerosDeSecuriteSociale: null, facturesHorsPlateforme: null, libellesARegenererEnSante: null, franchise: null, fichesHorsDeFrance: null, vehiculesAuReel: VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS, partsDesBiens: PARTS_DES_BIENS_DES_CONTROLES_ABSENTES, ecrituresLibres: ECRITURES_LIBRES_ABSENTES, sorties: SORTIES_ABSENTES, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET,
    piecesValidees: [], piecesAValider: [], cotisations: [], lignes: [], relevesIncoherents: [], controlesReleves: [],
    comptesBancaires: { etat: 'sans_objet' }, doublonsTexte: [], immobilisations: [], natures: [], categories: [], ecritures: [],
    emprunts: [], ventilations: [], ventilationsPartielles: false, reglements: [], reglementsPartiels: false, paiementsPartiels: false,
    lettragesManuels: [], vehicules: [], declarationsTva: [], declarationsPartielles: false, facturesEmises: [], transmissions: [],
    jumellesPartielles: false, info: INFO, infoInconnue: null, anneesCloturees: [], ouverture: null, ouvertureIncomplete: null,
    aNouveaux: [], soldesReportes: [], entreesDeLOuvertureIncompletes: null, ventesFacturees: null, facturesSources: SANS_FACTURE_SOURCE,
    caisse: { dossierId: D, enBase: false, lignes: [], complete: false, motif: null }, entreesDeLaCaisseIncompletes: null, entreesDeLaDas2Incompletes: null, entreesDesRapprochementsIncompletes: null,
    entreesDeLaRepriseDesBiensIncompletes: null, entreesDesCumulsApresLaValidationIncompletes: null, inventaire: { etat: 'sans_objet' }, assuranceMaladie: null,
    lectureIncomplete: null, piecesIncompletes: null, piecesAValiderIncompletes: null, ecrituresIncompletes: null, releveIncomplet: null, inventaireIncomplet: null, clotureInconnue: null, soldesReportesIncomplets: null,
    ventesIncompletes: null, ...o,
  }
}

const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
// Un contexte qui ne change pas d'un rendu à l'autre, comme celui de la page du dossier (DossierDetail) : ce sont les seules
// données de l'onglet qui décident de ses calculs.
const AUCUN_EXERCICE_VALIDE = [] as const
const relire = async () => {}

function arbre(statutTva: 'exonere' | 'franchise' | 'redevable' | null = 'exonere') {
  return (
    <ExercicesValidesProvider exercices={AUCUN_EXERCICE_VALIDE} relire={relire}>
      <ChecklistTab
        premiereAnneeTenue={null} premiereAnneeTenueLue={undefined} dossierId={D} assujettiTva={false} periodiciteTva="trimestrielle" statutTva={statutTva} modele={TRESORERIE}
        ventesParLesFactures={false} codeNaf="86.90D" onNavigate={() => {}}
      />
    </ExercicesValidesProvider>
  )
}

const SANS_CATEGORIE = /pièces? validées? sans catégorie/

describe('ChecklistTab — les points suivent leurs données, et seulement elles', () => {
  it('un rendu sans donnée neuve ne recalcule pas les points ; la relecture qui range la pièce les recalcule, et l’écran la suit', async () => {
    etat.lecture = lecture({ piecesValidees: [piece({ id: 'p1' })] })
    etat.infoEnBase = { ...INFO }
    const { rerender } = render(arbre())
    expect(await screen.findByText(SANS_CATEGORIE)).toBeTruthy()
    const apresLaLecture = etat.calculs
    expect(apresLaLecture).toBeGreaterThan(0)

    // La page du dossier qui se redessine, les mêmes réglages et la même lecture : aucun calcul de plus.
    rerender(arbre())
    rerender(arbre())
    expect(screen.getByText(SANS_CATEGORIE)).toBeTruthy()
    expect(etat.calculs).toBe(apresLaLecture)

    // Une relecture — celle qui suit la coche d'un justificatif — rend la pièce rangée dans une catégorie : le point part.
    etat.lecture = lecture({
      piecesValidees: [piece({ id: 'p1', categorie_id: 'c1' })], info: { ...INFO, justificatif_tickets_restaurant_recu: true },
      categories: [{ id: 'c1', dossier_id: D, code: 'fournitures', libelle: 'Fournitures', ordre: 1, compte_comptable: '606400', poste_2035: 'Fournitures, travaux et services extérieurs' }],
    })
    const coche = screen.getByTitle('Cliquer pour marquer comme reçu/non reçu')
    await act(async () => { coche.click() })
    expect(etat.majs).toEqual([{ justificatif_tickets_restaurant_recu: true }])
    await waitFor(() => expect(screen.queryByText(SANS_CATEGORIE)).toBeNull())
    expect(etat.lectures).toBe(2)
    expect(etat.calculs).toBeGreaterThan(apresLaLecture)
  })

  // Un réglage du dossier qui change sans relecture (le statut de TVA, posé dans l'onglet TVA) : les points le suivent au rendu
  // même — une dépendance oubliée du calcul laisserait l'écran sur l'ancien statut.
  // Le drapeau de la 43 levé, un dossier exonéré lit ses recettes et le quitter relit : le cas part alors d'un dossier redevable,
  // qui ne les lit pas plus qu'un statut à préciser ; baissé, l'état d'hier, d'un dossier exonéré.
  it.each([true, false])('un réglage du dossier qui change recalcule les points, sans relecture (nature « taxable » levée : %s)', async (leve) => {
    drapeauTaxable.leve = leve
    etat.lecture = lecture({})
    const { rerender } = render(arbre(leve ? 'redevable' : 'exonere'))
    await screen.findByText(/Paramétrage/)
    expect(screen.queryByText(/Statut de TVA à préciser/)).toBeNull()
    rerender(arbre(null))
    expect(screen.getByText(/Statut de TVA à préciser/)).toBeTruthy()
    expect(etat.lectures).toBe(1)
  })

  // TVA-179 à TVA-182 : un dossier en franchise lit ses recettes avec le reste, et la Vue d'ensemble dit le seuil dépassé ; un autre
  // statut ne les lit pas, et passer de l'un à l'autre relit.
  // Le drapeau de la 43 levé, un dossier exonéré lit aussi ses recettes : le cas part alors d'un statut à préciser ; baissé, d'un
  // dossier exonéré, comme hier.
  it.each([true, false])('un dossier en franchise lit ses recettes et dit le seuil dépassé ; un autre statut ne les lit pas (nature « taxable » levée : %s)', async (leve) => {
    drapeauTaxable.leve = leve
    // Le jour fixé : les seuils de 2027 ne sont pas dans la table, et l'essai ne doit pas vieillir.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-04T10:00:00Z'))
    onTestFinished(() => { vi.useRealTimers() })
    etat.lecture = lecture({})
    const { rerender } = render(arbre(leve ? null : 'exonere'))
    await screen.findByText(/Paramétrage/)
    expect(etat.recettes).toEqual([])
    expect(screen.queryByText(/seuil de la franchise en base dépassé/)).toBeNull()
    rerender(arbre('franchise'))
    expect(await screen.findByText(/seuil de la franchise en base dépassé/)).toBeTruthy()
    // TVA-181, TVA-182 : le détail dit le jour du dépassement et les recettes encaissées depuis, au centime.
    expect(screen.getByText(/Recettes encaissées du 03\/08\/2026 au 04\/12\/2026 inclus : 42\s000,00\s€ ; celles de prestations rendues avant le 03\/08\/2026/u)).toBeTruthy()
    expect(etat.recettes).toEqual([NATURES_ET_SEUILS_PROPRES_PREVUS ? [D, false] : [D, false, 'tresorerie']])
    expect(etat.lectures).toBe(2)
  })

  // TVACMP-Q2 (B) : un dossier exonéré lit ses fiches des achats hors de France, et la Vue d'ensemble dit le service à autoliquider,
  // avec sa TVA au taux normal ; les fiches se lisent quel que soit le statut, et le point le suit sans relecture.
  it('les fiches hors de France se lisent une fois ; le point se tait sous un statut à préciser et parle, sans relecture, exonéré', async () => {
    // Le drapeau de la 43 baissé : passer à exonéré ne relit rien ; levé, voir le cas suivant.
    drapeauTaxable.leve = false
    etat.lecture = lecture({ piecesValidees: [piece({ id: 'x', montant_ttc: 50 })] })
    etat.lectureDesFiches = {
      fiches: [{
        id: 'f1', dossier_id: D, piece_id: 'x', remplace_id: null, numero: 'INV-1', date_facture: '2026-03-02', type_document: '380',
        facture_origine_numero: null, facture_origine_date: null, devise: 'EUR', pays: 'IE', schema_identifiant: '0223',
        identifiant: 'IE0000000T', nature: 'services', autoliquidation: true, date_operation: null, periode_debut: null, periode_fin: null,
        cree_par: null, cree_le: '2026-03-03T10:00:00Z', retire_le: null, retire_par: null,
      }],
      taux: [], motif: null,
    }
    const { rerender } = render(arbre(null))
    await screen.findByText(/Paramétrage/)
    expect(screen.queryByText(/achat de services à un fournisseur établi hors de France/)).toBeNull()
    rerender(arbre('exonere'))
    expect(screen.getByText(/achat de services à un fournisseur établi hors de France/)).toBeTruthy()
    expect(screen.getByText(/TVA de 10,00\s€ au taux normal/u)).toBeTruthy()
    expect(etat.fiches).toEqual([[D]])
    expect(etat.lectures).toBe(1)
  })

  // Le drapeau de la 43 levé (310) : un dossier exonéré lit ses recettes pour le point des recettes taxables, et passer d'un statut à
  // préciser à exonéré relit donc, fiches comprises ; le point parle après cette relecture.
  it('la nature « taxable » levée : passer d’un statut à préciser à exonéré relit, et le point des fiches hors de France parle', async () => {
    etat.lecture = lecture({ piecesValidees: [piece({ id: 'x', montant_ttc: 50 })] })
    etat.lectureDesFiches = {
      fiches: [{
        id: 'f1', dossier_id: D, piece_id: 'x', remplace_id: null, numero: 'INV-1', date_facture: '2026-03-02', type_document: '380',
        facture_origine_numero: null, facture_origine_date: null, devise: 'EUR', pays: 'IE', schema_identifiant: '0223',
        identifiant: 'IE0000000T', nature: 'services', autoliquidation: true, date_operation: null, periode_debut: null, periode_fin: null,
        cree_par: null, cree_le: '2026-03-03T10:00:00Z', retire_le: null, retire_par: null,
      }],
      taux: [], motif: null,
    }
    const { rerender } = render(arbre(null))
    await screen.findByText(/Paramétrage/)
    expect(screen.queryByText(/achat de services à un fournisseur établi hors de France/)).toBeNull()
    expect(etat.recettes).toEqual([])
    rerender(arbre('exonere'))
    expect(await screen.findByText(/achat de services à un fournisseur établi hors de France/)).toBeTruthy()
    expect(etat.recettes).toEqual([NATURES_ET_SEUILS_PROPRES_PREVUS ? [D, false] : [D, false, 'tresorerie']])
    expect(etat.fiches).toEqual([[D], [D]])
    expect(etat.lectures).toBe(2)
  })
})

// VUE-SEV-Q1 (A), VUE-SEV-Q2 (A) : sous un exercice choisi, la tuile « Anomalies » compte les préalables bloquants de cet exercice tels
// que Clôture les juge (le crochet de Clôture, ici doublé), et les lectures que les deux comptent partent une fois.
describe('ChecklistTab — la tuile « Anomalies » compte les préalables de l’exercice affiché', () => {
  const bloquant = (id: string) => ({ id, bloquant: true, message: id }) as unknown as PrealableDeValidation
  function ChoixDeLExercice() {
    const { setAnnee } = useAnnee()
    return (
      <>
        <button type="button" onClick={() => setAnnee(2026)}>2026</button>
        <button type="button" onClick={() => setAnnee('toutes')}>Toutes</button>
      </>
    )
  }
  function sousUnExercice() {
    return (
      <ExercicesValidesProvider exercices={AUCUN_EXERCICE_VALIDE} relire={relire}>
        <AnneeProvider defaut={2025}>
          <ChoixDeLExercice />
          {arbre().props.children}
        </AnneeProvider>
      </ExercicesValidesProvider>
    )
  }
  const tuile = () => screen.getByText('Anomalies').closest('.kpi') as HTMLElement

  it('cinq préalables bloquants pour 2025 : la tuile les dit, au rouge ; 2026 validé, puis « Toutes », elle suit l’en-tête', async () => {
    etat.lecture = lecture({})
    cloture.prealables.set(2025, { etat: 'lus', bloquants: ['a', 'b', 'c', 'd', 'e'].map(bloquant), attentions: [] })
    cloture.prealables.set(2026, { etat: 'valide' })
    render(sousUnExercice())
    await screen.findByText(/Paramétrage/)
    expect(tuile().textContent).toMatch(/5 points qui bloquent la validation de 2025/)
    expect(tuile().className).toContain('kpi-danger')

    // Une lecture que deux écrans comptent part une fois : celles que la Vue d'ensemble lit sont celles qu'elle passe à Clôture.
    expect(cloture.partagees).toBe(1)
    expect(cloture.chargees).toHaveLength(1)
    expect(cloture.lecturesDeLaChecklist[0][3]).toBe(cloture.chargees[0])

    await act(async () => { screen.getByRole('button', { name: '2026' }).click() })
    expect(tuile().textContent).toMatch(/l’exercice 2026 est validé/)
    expect(tuile().textContent).not.toMatch(/bloque/)

    await act(async () => { screen.getByRole('button', { name: 'Toutes' }).click() })
    expect(tuile().textContent).not.toMatch(/bloque/)
    expect(tuile().className).not.toContain('kpi-danger')
    // Changer d'exercice ne relit rien : les préalables de chaque exercice viennent de la même lecture.
    expect(cloture.partagees).toBe(1)
  })

  it('les préalables pas encore revenus : « … », ni rouge ni vert, même sans anomalie', async () => {
    etat.lecture = lecture({})
    render(sousUnExercice())
    await screen.findByText(/Paramétrage/)
    expect(tuile().querySelector('.kpi-detail')?.textContent).toBe('…')
    expect(tuile().className).not.toContain('kpi-ok')
    expect(tuile().className).not.toContain('kpi-danger')
  })

  it('lus en partie : la tuile le dit, sans compte', async () => {
    etat.lecture = lecture({})
    cloture.prealables.set(2025, { etat: 'incomplete', motif: 'les pièces : lecture incomplète' })
    render(sousUnExercice())
    await screen.findByText(/Paramétrage/)
    expect(tuile().textContent).toMatch(/préalables de 2025 lus en partie/)
    expect(tuile().className).toContain('kpi-neutral')
  })

  it('hors d’un exercice choisi, le crochet de Clôture ne se monte pas et la Vue d’ensemble lit les siennes', async () => {
    etat.lecture = lecture({})
    render(arbre())
    await screen.findByText(/Paramétrage/)
    expect(cloture.montages).toBe(0)
    expect(cloture.partagees).toBe(0)
    expect(cloture.lecturesDeLaChecklist[0][3]).toBeNull()
  })
})
