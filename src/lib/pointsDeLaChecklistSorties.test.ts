import { afterEach, describe, expect, it, vi } from 'vitest'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from './sortieDImmobilisation'
import { CONDITIONS_DES_SORTIES_SANS_OBJET } from './sortiesDeLaValidation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS } from './vehiculesAuReelDesMoteurs'
import { pointsDeLaChecklist, type ContexteDeLaChecklist, type DonneesDeLaChecklist } from './pointsDeLaChecklist'
import { SANS_FACTURE_SOURCE } from '../test/ventesFacturees'
import { CAISSE_PAS_EN_BASE } from './controlesDeLaCaisse'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import { bien, ecritureEquilibree, nature } from '../test/revision'

// LE POINT DES DOTATIONS DEVANT UN BIEN SORTI (conception 63, SORTIE6). La Vue d'ensemble reçoit les sorties de sa lecture
// (lib/checklistLecture.ts) et les passe aux dotations sous le drapeau de la migration n° 30, joué ici par un accesseur, dans ses
// deux états : baissé (l'état d'avant la migration, que le code garde) — la dotation d'hier, réclamée —, levé (le drapeau du jour
// depuis le 07/12/2026), la dotation du 31 décembre d'un bien vendu ne se réclame plus, et des sorties illisibles taisent le point.
const drapeau = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./rolesDeLaSortie', async (original) => {
  const module = await original<typeof import('./rolesDeLaSortie')>()
  return { ...module, get ECRITURES_DES_SORTIES_PREVUES() { return drapeau.leve ?? module.ECRITURES_DES_SORTIES_PREVUES } }
})
afterEach(() => { drapeau.leve = null })

const informatique = nature({ id: 'n-info', compte_immobilisation: '218300' })
const ordinateur = bien({ id: 'b1', nature_id: 'n-info', piece_id: null, valeur: 1200, date_acquisition: '2025-01-01', duree_annees: 3 })
const sortie: SortieEnBase = {
  id: 's1', dossier_id: ordinateur.dossier_id, immobilisation_id: 'b1', nature: 'cession', date_sortie: '2026-07-01', prix: 500,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
  modifiee_le: '2026-07-02T10:00:00Z',
}
const LUES: SortiesDuRegistre = { etat: 'lues', sorties: [sortie] }

function donnees(sorties: SortiesDuRegistre | null): DonneesDeLaChecklist {
  return {
    notesDeFrais: { etat: 'sans_objet' }, facturesDejaPayees: { etat: 'sans_objet' }, bordereauxDeposes: null, facturesHorsPlateforme: null, franchise: null, fichesHorsDeFrance: null,
    ecrituresLibres: ECRITURES_LIBRES_ABSENTES, sorties, vehiculesAuReel: VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS,
    // Les conditions de 151 septies, lues avec les sorties : aucune exonération gardée ici, rien à reprendre.
    conditionsDesSorties: sorties === null ? null : CONDITIONS_DES_SORTIES_SANS_OBJET,
    piecesValidees: [], piecesAValider: [], cotisations: [], lignes: [], relevesIncoherents: [], controlesReleves: [],
    comptesBancaires: { etat: 'sans_objet' }, doublonsTexte: [], immobilisations: [ordinateur], natures: [informatique], categories: [],
    ecritures: ecritureEquilibree('dot', '2025-12-31', '681100', '281830', 400, { immobilisation_id: 'b1' }),
    emprunts: [], ventilations: [], ventilationsPartielles: false, reglements: [], reglementsPartiels: false, paiementsPartiels: false,
    lettragesManuels: [], vehicules: [], declarationsTva: [], declarationsPartielles: false, facturesEmises: [], transmissions: [],
    jumellesPartielles: false, info: null, infoInconnue: null, anneesCloturees: [], ouverture: null, ouvertureIncomplete: null,
    aNouveaux: [], soldesReportes: [], entreesDeLOuvertureIncompletes: null, ventesFacturees: null, facturesSources: SANS_FACTURE_SOURCE,
    caisse: CAISSE_PAS_EN_BASE, entreesDeLaCaisseIncompletes: null, entreesDeLaDas2Incompletes: null,
    entreesDeLaRepriseDesBiensIncompletes: null, inventaire: { etat: 'sans_objet' }, assuranceMaladie: null,
  }
}

const CONTEXTE: ContexteDeLaChecklist = {
  assujettiTva: false, periodiciteTva: 'trimestrielle', statutTva: 'exonere',
  modele: { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT },
  frontiere: null, anneesValidees: [], aujourdHui: '2027-02-10', anneeCourante: 2027, moisEcoules: 1, premierJourDuMois: '2027-02-01',
  premiereAnneeTenue: null, offreAssuranceMaladie: { codeNaf: null, moduleOuvert: false },
}

const pointDesDotations = (sorties: SortiesDuRegistre | null) =>
  pointsDeLaChecklist(donnees(sorties), CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'dotations-a-ecrire')

describe('le point des dotations et les sorties du registre (SORTIE6)', () => {
  it('le drapeau de la migration n° 30 baissé : la dotation 2026 se réclame, quoi qu’on ait lu — la base l’écrit encore entière', () => {
    drapeau.leve = false
    for (const sorties of [SORTIES_ABSENTES, LUES, null]) {
      expect(pointDesDotations(sorties), JSON.stringify(sorties)).toMatchObject({ nb: 1, detail: 'Exercice : 2026.' })
    }
  })

  it('le drapeau levé : la dotation du 31 décembre d’un bien sorti ne se réclame plus ; illisibles, le point se tait', () => {
    drapeau.leve = true
    expect(pointDesDotations(LUES)?.nb).toBe(0)
    expect(pointDesDotations(null)?.nb).toBe(0)
    // Sans sortie lue, le bien n'est pas sorti : la dotation 2026 manque, comme hier.
    expect(pointDesDotations({ etat: 'lues', sorties: [] })).toMatchObject({ nb: 1, detail: 'Exercice : 2026.' })
  })
})
