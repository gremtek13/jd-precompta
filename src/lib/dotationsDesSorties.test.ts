import { describe, expect, it, vi } from 'vitest'

// La lecture des sorties importe le client ; ces tests n'en appellent rien (le drapeau baissé, ou une lecture déjà faite).
vi.mock('./supabase', () => ({ supabase: {} }))

import { dotationsDuRegistre, dotationsEnDefaut } from './amortissements'
import { valeursDesCases } from './cases2035'
import { calculerDeclaration2035 } from './declaration2035'
import { ecritureDeLaSortie } from './ecrituresDeLaSortie'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { SORTIES_ABSENTES, sortieAJugerDeLaLigne, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { SORTIES_SANS_OBJET, sortiesDesDotations } from './sortiesDeLaValidation'
import { sortiesPourLesDotations } from './sortiesDImmobilisationsLecture'
import type { EcritureBrouillon, Immobilisation, NatureImmobilisation } from './types'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { NON_VALIDEE } from '../test/ecritures'
import { ventesFactureesVides } from '../test/ventesFacturees'

// LES DOTATIONS DU REGISTRE D'UN BIEN QUI SORT (conception 63, SORTIE5). L'exemple du BOFiP (BOI-BNC-BASE-30-20, § 90), celui de
// sortieDImmobilisationVue.test.ts : un véhicule de 30 000 €, mis en service le 11/12/2020, cinq ans, revendu le 01/06/2023. Sa
// dotation 2023 jusqu'à la veille vaut 2 500 € (150 jours), portée par l'écriture de la sortie ; celle du 31/12/2023 et des années
// qui suivent ne s'écrit plus — la règle de `ecrire_dotation_amortissement` remplacée par la migration préparée n° 30.
const PLAN = PLAN_PAR_DEFAUT
const VEHICULE: Immobilisation = {
  id: 'v-1', dossier_id: 'd1', piece_id: 'piece-1', nature_id: 'n-vehicule', libelle: 'Véhicule',
  valeur: 30_000, date_acquisition: '2020-12-10', date_mise_en_service: '2020-12-11', duree_annees: 5,
  created_at: '2020-12-10T09:00:00Z',
}
const AUTRE: Immobilisation = { ...VEHICULE, id: 'v-2', libelle: 'Ordinateur', valeur: 1_200, duree_annees: 3, date_acquisition: '2022-03-01', date_mise_en_service: null }
const NATURE: NatureImmobilisation = {
  id: 'n-vehicule', dossier_id: null, libelle: 'Véhicule', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '218200',
}
const SORTIE: SortieEnBase = {
  id: 's-1', dossier_id: 'd1', immobilisation_id: 'v-1', nature: 'cession', date_sortie: '2023-06-01', prix: 18_000,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: 9_900, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
  modifiee_le: '2023-06-02T10:00:00Z',
}
const LUES: SortiesDuRegistre = { etat: 'lues', sorties: [SORTIE] }

const ligne = (o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
  id: 'e', dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, immobilisation_id: 'v-1', vehicule_id: null, declaration_tva_id: null,
  cotisation_id: null, ...NON_VALIDEE, date: '2023-12-31', compte: PLAN.dotations_amortissements, libelle: 'Dotation', montant: 0,
  sens: 'debit', statut: 'proposee', created_at: '2024-01-05T10:00:00Z', encaissement_id: null, facture_id: null, ...o,
})
const dotationEcrite = (annee: number, montant: number, o: Partial<EcritureBrouillon> = {}): EcritureBrouillon[] => [
  ligne({ id: `d-${annee}`, date: `${annee}-12-31`, montant, sens: 'debit', ...o }),
  ligne({ id: `c-${annee}`, date: `${annee}-12-31`, montant, sens: 'credit', compte: '281820', ...o }),
]
const etats = (r: ReturnType<typeof dotationsDuRegistre>) => r.map((d) => [d.immobilisation.id, d.annee, d.etat, d.montant, d.refus, d.figee])

describe('dotationsDuRegistre — un bien sorti du registre (SORTIE5)', () => {
  it('aucune dotation du 31 décembre l’année de la sortie ni après ; avant, celles d’hier', () => {
    const hier = etats(dotationsDuRegistre([VEHICULE], [NATURE], [], null, 2026, null, PLAN, SORTIES_ABSENTES))
    expect(hier.map((x) => [x[1], x[3]])).toEqual([[2020, 333.33], [2021, 6000], [2022, 6000], [2023, 6000], [2024, 6000], [2025, 5666.67]])
    const avec = etats(dotationsDuRegistre([VEHICULE], [NATURE], [], null, 2026, null, PLAN, LUES))
    expect(avec).toEqual(hier.filter((x) => (x[1] as number) < 2023))
  })

  it('la dotation 2023 déjà écrite est « à retirer », sans refus : la base retire sur une liste vide, nature ou non', () => {
    const r = dotationsDuRegistre([{ ...VEHICULE, nature_id: null }], [], dotationEcrite(2023, 6000), null, 2026, null, PLAN, LUES)
      .filter((d) => d.annee === 2023)
    expect(r.map((d) => [d.etat, d.montant, d.attendues, d.refus])).toEqual([['a_retirer', 0, [], null]])
    // Sans les sorties, la même dotation est « écrite »… et le bien sans nature n'aurait pas pu l'écrire.
    expect(dotationsDuRegistre([VEHICULE], [NATURE], dotationEcrite(2023, 6000), null, 2026, null, PLAN, SORTIES_ABSENTES)
      .find((d) => d.annee === 2023)?.etat).toBe('ecrite')
  })

  it('validée, elle reste « validee » ; figée par la validation, rien ne se réclame', () => {
    const validee = dotationEcrite(2023, 6000, { statut: 'validee' })
    const r = dotationsDuRegistre([VEHICULE], [NATURE], validee, null, 2026, '2023-12-31', PLAN, LUES).filter((d) => d.annee === 2023)
    expect(r.map((d) => [d.etat, d.figee])).toEqual([['validee', true]])
    expect(dotationsEnDefaut(r, 2026)).toEqual([])
  })

  it('rien ne se réclame l’année de la sortie : le préalable `dotations-a-ecrire` ne la retient plus', () => {
    // Les années d'avant écrites, rien en 2023.
    const ecrites = [...dotationEcrite(2020, 333.33), ...dotationEcrite(2021, 6000), ...dotationEcrite(2022, 6000)]
    expect(dotationsEnDefaut(dotationsDuRegistre([VEHICULE], [NATURE], ecrites, null, 2026, null, PLAN, LUES), 2026)).toEqual([])
    expect(dotationsEnDefaut(dotationsDuRegistre([VEHICULE], [NATURE], ecrites, null, 2026, null, PLAN, SORTIES_ABSENTES), 2026)
      .map((d) => d.annee)).toEqual([2023, 2024, 2025])
  })

  it('une sortie n’atteint que son bien', () => {
    const avec = dotationsDuRegistre([VEHICULE, AUTRE], [NATURE], [], null, 2026, null, PLAN, LUES).filter((d) => d.immobilisation.id === 'v-2')
    const sans = dotationsDuRegistre([VEHICULE, AUTRE], [NATURE], [], null, 2026, null, PLAN, SORTIES_ABSENTES).filter((d) => d.immobilisation.id === 'v-2')
    expect(avec).toEqual(sans)
  })
})

describe('l’absence se dit : le calcul d’hier, au caractère près', () => {
  // La référence EXTÉRIEURE d'hier est la copie de l'assistant, que agentComptableAmortissement.test.ts compare à
  // `dotationsDuRegistre(…, SORTIES_ABSENTES)` sur sa batterie ; ici, lues vides ou d'un autre bien = absentes.
  const registres = [[VEHICULE], [VEHICULE, AUTRE], [{ ...VEHICULE, nature_id: null }]]
  const brouillons = [[], dotationEcrite(2023, 6000), dotationEcrite(2023, 6000, { statut: 'validee' }), dotationEcrite(2019, 10)]
  it.each([null, '2021-01-01', '2024-01-01'])('ouverture %s', (ouverture) => {
    for (const registre of registres) for (const brouillon of brouillons) for (const frontiere of [null, '2022-12-31']) {
      const absentes = dotationsDuRegistre(registre, [NATURE], brouillon, ouverture, 2026, frontiere, PLAN, SORTIES_ABSENTES)
      expect(dotationsDuRegistre(registre, [NATURE], brouillon, ouverture, 2026, frontiere, PLAN, { etat: 'lues', sorties: [] })).toEqual(absentes)
      const ailleurs = { ...SORTIE, immobilisation_id: 'inconnu' }
      expect(dotationsDuRegistre(registre, [NATURE], brouillon, ouverture, 2026, frontiere, PLAN, { etat: 'lues', sorties: [ailleurs] })).toEqual(absentes)
    }
  })
})

describe('la preuve chiffrée : la ligne des dotations de 2023 au brouillon égale la case CH', () => {
  const declaration = (sorties: SortiesDuRegistre) => calculerDeclaration2035(
    2023, [], [], [VEHICULE], [], [], false, new Map(), [], [], PLAN, ventesFactureesVides('d1'), { etat: 'sans_bascule' },
    CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, sorties, VEHICULES_AU_REEL_ABSENTS,
  )
  const centimesAuCompteDesDotations = (lignes: readonly { compte: string; sens: string; montant: number }[]) =>
    lignes.filter((l) => l.compte === PLAN.dotations_amortissements).reduce((t, l) => t + (l.sens === 'debit' ? 1 : -1) * Math.round(l.montant * 100), 0)

  it('CH 2 500 € = le complément de l’écriture de la sortie (2 500 €) + la dotation du 31/12 (0 €) ; sans les sorties, 2 500 + 6 000', () => {
    const ch = valeursDesCases(declaration(LUES), AUCUNE_SAISIE_2035).valeurs.get('CH')
    expect(ch).toBe(2_500)
    const sortie = ecritureDeLaSortie({
      sortie: sortieAJugerDeLaLigne(VEHICULE, SORTIE), libelleDuBien: VEHICULE.libelle, compteImmobilisation: NATURE.compte_immobilisation,
      mode: 'tresorerie', ouverture: null, frontiere: null, aujourdhui: '2026-12-04',
      comptes: { dotations_amortissements: PLAN.dotations_amortissements, exploitant: PLAN.exploitant, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000' },
    })
    if (sortie.refus !== null) throw new Error(sortie.refus)
    const duRegistre = (s: SortiesDuRegistre) => dotationsDuRegistre([VEHICULE], [NATURE], [], null, 2026, null, PLAN, s)
      .filter((d) => d.annee === 2023).flatMap((d) => d.attendues ?? [])
    expect(centimesAuCompteDesDotations(sortie.lignes)).toBe(250_000)
    expect(centimesAuCompteDesDotations([...sortie.lignes, ...duRegistre(LUES)])).toBe(Math.round(ch! * 100))
    // L'oubli qu'on corrige : sans les sorties, le registre réclamait 6 000 € de plus au 31/12, que la base refuse.
    expect(centimesAuCompteDesDotations([...sortie.lignes, ...duRegistre(SORTIES_ABSENTES)])).toBe(850_000)
  })
})

describe('ce que les appelants passent', () => {
  it('la validation : les sorties lues, sinon leur absence (sans objet, ou une lecture partielle qui suspend déjà)', () => {
    expect(sortiesDesDotations({ etat: 'lues', sorties: [SORTIE] })).toEqual(LUES)
    expect(sortiesDesDotations(SORTIES_SANS_OBJET)).toBe(SORTIES_ABSENTES)
    expect(sortiesDesDotations(null)).toBe(SORTIES_ABSENTES)
  })

  it('l’onglet : l’absence tant que la migration n° 30 n’est pas en base ; nulles sur une lecture partielle ou d’un autre dossier', () => {
    const lues = { dossierId: 'd1', etat: 'lues' as const, sorties: [SORTIE], conditions: { debutActivite: null, recettes: new Map(), motif: null } }
    expect(sortiesPourLesDotations(lues, 'd1', false)).toBe(SORTIES_ABSENTES)
    expect(sortiesPourLesDotations(lues, 'd1', true)).toEqual(LUES)
    expect(sortiesPourLesDotations(lues, 'd2', true)).toBeNull()
    expect(sortiesPourLesDotations({ dossierId: 'd1', etat: 'illisibles', motif: 'x' }, 'd1', true)).toBeNull()
    expect(sortiesPourLesDotations(null, 'd1', true)).toBeNull()
    expect(sortiesPourLesDotations({ dossierId: 'd1', etat: 'absentes' }, 'd1', true)).toEqual(SORTIES_ABSENTES)
  })
})
