import { PARTS_DES_BIENS_DES_CONTROLES_ABSENTES } from './partProfessionnelleDesBiensDesMoteurs'
import { describe, expect, it } from 'vitest'
import { piece } from '../test/compositionsAuPlan'
import { pdfNonLuRecuParEmail, pdfNonLusRecusParEmail, LIBELLE_PDF_NON_LUS_RECUS_PAR_EMAIL } from './pdfNonLusRecusParEmail'
import { pointsDeLaChecklist } from './pointsDeLaChecklist'
import { formeDuGroupe } from './pluriel'
import type { Piece } from './types'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { CONDITIONS_DES_SORTIES_SANS_OBJET } from './sortiesDeLaValidation'
import { VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS } from './vehiculesAuReelDesMoteurs'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import { SANS_FACTURE_SOURCE } from '../test/ventesFacturees'
import { CAISSE_PAS_EN_BASE } from './controlesDeLaCaisse'
import type { ContexteDeLaChecklist, DonneesDeLaChecklist } from './pointsDeLaChecklist'

// RECEP2-Q1b (A) : un PDF reçu par e-mail qu'aucune lecture n'a lu se dit en attention dans la Vue d'ensemble.

/** La pièce que receive-email dépose sans lecture (au-delà du plafond, ou la lecture ratée) : aucun montant, aucune confiance. */
const nonLue = (o: Partial<Piece> = {}): Piece => piece({
  id: 'p-mail', source: 'email', statut: 'a_valider', storage_path: 'd-plan/1765700000000-0123456789abcdef0123456789abcdef.pdf',
  nom_fichier: 'releve-0.csv', montant_ht: null, montant_tva: null, montant_ttc: null, montant_devise: null, confiance: null,
  tiers: null, categorie_id: null, ...o,
})

describe('pdfNonLuRecuParEmail', () => {
  it.each<[string, Partial<Piece>, boolean]>([
    ['1. un PDF reçu par e-mail, jamais lu', {}, true],
    ['2. le nom de la pièce jointe ne compte pas — la clé seule (un PDF nommé « .csv »)', { nom_fichier: 'releve-0.csv' }, true],
    ['3. une clé d’avant PATIENT-Q2, qui porte le nom, en « .PDF »', { storage_path: 'd-plan/1765700000000-Facture.PDF' }, true],
    ['4. déposée par le cabinet ou le client', { source: 'upload' }, false],
    ['5. reçue par une plateforme', { source: 'plateforme' }, false],
    ['6. une image reçue par e-mail', { storage_path: 'd-plan/1765700000000-0123.jpg' }, false],
    ['7. un CSV reçu par e-mail', { storage_path: 'd-plan/1765700000000-0123.csv' }, false],
    ['8. une clé sans extension', { storage_path: 'd-plan/pdf' }, false],
    ['9. une lecture a eu lieu (une confiance rendue) : le bordereau a été cherché', { confiance: 'basse' }, false],
    ['10. un montant saisi', { montant_ttc: 12 }, false],
    ['11. un montant dans sa devise', { montant_devise: 12 }, false],
    ['12. validée', { statut: 'validee' }, false],
    ['13. un dossier « pdf » dans le chemin ne fait pas un PDF', { storage_path: 'd-plan.pdf/1765700000000-0123.png' }, false],
  ])('%s', (_cas, o, attendu) => {
    expect(pdfNonLuRecuParEmail(nonLue(o))).toBe(attendu)
  })

  it('le filtre garde l’ordre et ne garde que ce que la règle retient', () => {
    const a = nonLue({ id: 'a' })
    const b = nonLue({ id: 'b', source: 'upload' })
    const c = nonLue({ id: 'c' })
    expect(pdfNonLusRecusParEmail([a, b, c]).map((p) => p.id)).toEqual(['a', 'c'])
  })

  it('le libellé s’accorde : un PDF, deux PDF', () => {
    expect(formeDuGroupe(1, LIBELLE_PDF_NON_LUS_RECUS_PAR_EMAIL)).toMatch(/^PDF reçu par e-mail sans lecture automatique/)
    expect(formeDuGroupe(2, LIBELLE_PDF_NON_LUS_RECUS_PAR_EMAIL)).toMatch(/^PDF reçus par e-mail sans lecture automatique/)
  })
})

describe('le point de la Vue d’ensemble (RECEP2-Q1b)', () => {
  const point = (piecesAValider: Piece[]) => pointsDeLaChecklist(
    { ...donneesVides(), piecesAValider },
    CONTEXTE_VIDE,
  ).tousLesPointsATraiter.find((p) => p.id === 'pdf-non-lus-recus-par-email')

  it('compte les PDF non lus reçus par e-mail, en attention, vers les justificatifs', () => {
    const p = point([nonLue({ id: 'a' }), nonLue({ id: 'b' }), nonLue({ id: 'c', source: 'upload' })])
    expect(p?.nb).toBe(2)
    expect(p?.severite).toBe('attention')
    expect(p?.cible).toBe('pieces')
  })

  it('muet sans pièce qui le porte', () => {
    expect(point([nonLue({ confiance: 'haute' })])?.nb ?? 0).toBe(0)
  })
})

// Les données et le contexte du point, au plus court : le reste vide (les mêmes formes que pointsDeLaChecklist.test.ts).
function donneesVides(): DonneesDeLaChecklist {
  return {
    notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const },
    bordereauxDeposes: null, numerosDeSecuriteSociale: null, facturesHorsPlateforme: null, libellesARegenererEnSante: null, franchise: null, fichesHorsDeFrance: null, vehiculesAuReel: VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS, partsDesBiens: PARTS_DES_BIENS_DES_CONTROLES_ABSENTES,
    ecrituresLibres: ECRITURES_LIBRES_ABSENTES, sorties: SORTIES_ABSENTES, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET,
    piecesValidees: [], piecesAValider: [], cotisations: [], lignes: [], relevesIncoherents: [], controlesReleves: [], comptesBancaires: { etat: 'sans_objet' }, doublonsTexte: [], immobilisations: [],
    natures: [], categories: [], ecritures: [], emprunts: [], ventilations: [], ventilationsPartielles: false, reglements: [],
    reglementsPartiels: false, paiementsPartiels: false, lettragesManuels: [], vehicules: [], declarationsTva: [],
    declarationsPartielles: false, facturesEmises: [], transmissions: [], jumellesPartielles: false, info: null, infoInconnue: null,
    anneesCloturees: [], ouverture: null, ouvertureIncomplete: null, aNouveaux: [], soldesReportes: [], entreesDeLOuvertureIncompletes: null,
    ventesFacturees: null, facturesSources: SANS_FACTURE_SOURCE, caisse: CAISSE_PAS_EN_BASE, entreesDeLaCaisseIncompletes: null, entreesDeLaDas2Incompletes: null, entreesDesRapprochementsIncompletes: null,
    entreesDeLaRepriseDesBiensIncompletes: null, entreesDesCumulsApresLaValidationIncompletes: null, inventaire: { etat: 'sans_objet' }, assuranceMaladie: null,
  }
}

const CONTEXTE_VIDE: ContexteDeLaChecklist = {
  assujettiTva: true, periodiciteTva: 'trimestrielle', statutTva: 'redevable', modele: { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT },
  frontiere: null, anneesValidees: [], aujourdHui: '2026-10-24', anneeCourante: 2026, moisEcoules: 9, premierJourDuMois: '2026-10-01', premiereAnneeTenue: null, offreAssuranceMaladie: { codeNaf: null, moduleOuvert: false },
}
