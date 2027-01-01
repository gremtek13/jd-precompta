import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as lib_amortissements from './amortissements'
import { describe, expect, it, vi } from 'vitest'
import {
  acquisitionsDesBiens, 
  type AcquisitionDuBien,
} from './amortissements'
import { CUMUL_REPRIS_PREVU } from './cumulRepris'
import { BIEN_REPRIS_APRES_LA_VALIDATION_PREVU } from './bienReprisApresLaValidationDrapeau'
import { ECRITURES_DES_SORTIES_PREVUES } from './rolesDeLaSortie'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { EcritureBrouillon, Immobilisation, NatureImmobilisation } from './types'
import { NON_VALIDEE } from '../test/ecritures'
import { PLANS_DES_GARDES, avecLePlan, entreesSous } from '../test/copieAuPlan'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'
import type { PlanComptable } from './planComptable'

// L'ASSISTANT RECOPIE CE QUE LA CHECKLIST DIT DES DOTATIONS AUX AMORTISSEMENTS (01/10/2026, ligne 26.6, étape b).
//
// La Checklist réclame la dotation d'un exercice fini qui n'est pas écrite, et toute dotation écrite qui ne
// suit plus le registre. `agent-comptable` est auto-portée : elle recopie le calcul de la base — prorata
// temporis depuis la mise en service, le cumul arrondi au centime, en entiers — et l'état de chaque dotation
// entre les bornes `── DÉBUT/FIN AMORTISSEMENT`, et ce test les compare à `src/lib` sur une batterie commune —
// la forme de garde des blocs COTISATION, EMPRUNT et VENTILATION : extraire, transpiler, exécuter, comparer à
// une référence EXTÉRIEURE à la copie, et planter des dérives dans la vraie source pour prouver qu'il sait
// encore échouer.
//
// CE QU'UNE DÉRIVE COÛTERAIT : l'assistant répondrait « rien à signaler » sur un dossier dont le FEC n'a
// aucune dotation pendant que la 2035 en compte une en case CH — en français, à un comptable qui n'ira pas
// vérifier — ou réclamerait une dotation déjà écrite, juste au centime.

// Le drapeau de src/lib du bien oublié à la reprise (BIENREPRIS2-Q1 (B)), joué dans ses deux états : par défaut, celui du dépôt —
// la copie déployée le redit, et chaque comparaison de ce fichier la confronte à src/lib dans le MÊME état, baissé ou levé ; baissé
// ou levé le temps d'un test du bloc qui lui est consacré. `drapeau.reel` en garde la valeur réelle (simulation de la levée du
// 01/01/2027 : le défaut figé à « baissé » rendait la copie levée fausse partout, alors qu'elle suivait src/lib).
const drapeau = vi.hoisted(() => ({ leve: false, reel: null as boolean | null }))
vi.mock('./bienReprisApresLaValidationDrapeau', async (importer) => {
  const reel = await importer<typeof import('./bienReprisApresLaValidationDrapeau')>()
  drapeau.reel = reel.BIEN_REPRIS_APRES_LA_VALIDATION_PREVU
  drapeau.leve = reel.BIEN_REPRIS_APRES_LA_VALIDATION_PREVU
  return { get BIEN_REPRIS_APRES_LA_VALIDATION_PREVU() { return drapeau.leve } }
})

function sourceDeployee(): string {
  return readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')
}

// Ce que la copie reçoit de sa lecture (`lireLesSortiesDuRegistre`) : le bien et le jour d'une sortie, rien d'autre. Les
// sorties de src/lib (`SortiesDuRegistre`, la ligne entière) s'y passent telles quelles.
type SortiesDeLaCopie = { etat: 'absentes' } | { etat: 'lues'; sorties: readonly { immobilisation_id: string; date_sortie: string }[] }
type Bien = Pick<Immobilisation, 'valeur' | 'duree_annees' | 'date_acquisition' | 'date_mise_en_service' | 'cumul_repris' | 'cumul_repris_au'>
type Dotation = { immobilisation: { id: string }; annee: number; montant: number; etat: string; figee: boolean }
interface Copie {
  CUMUL_REPRIS_PREVU: boolean
  ECRITURES_DES_SORTIES_PREVUES: boolean
  BIEN_REPRIS_APRES_LA_VALIDATION_PREVU: boolean
  SORTIES_ABSENTES: SortiesDeLaCopie
  rang360: (date: string) => number
  dotationDeLExercice: (bien: Bien, annee: number) => number
  compteAmortissement: (compte: string) => string
  dotationAEcrire: (bien: Bien, annee: number, ouverture: string | null) => number
  dotationAEcrireAvecSortie: (bien: Bien, annee: number, ouverture: string | null, dateSortie: string | null) => number
  // Le plan à sa place, que la copie liée remplace (`avecLePlan`), et les sorties en dernier, comme src/lib.
  dotationsDuRegistre: (
    immobilisations: Immobilisation[], natures: NatureImmobilisation[], ecritures: EcritureBrouillon[], ouverture: string | null, anneeCourante: number,
    frontiere: string | null, plan: PlanComptable, sorties: SortiesDeLaCopie,
  ) => Dotation[]
  dotationsEnDefaut: (dotations: Dotation[], anneeCourante: number) => Dotation[]
  bienRepris: (bien: Pick<Immobilisation, 'date_acquisition'>, ouverture: string | null) => boolean
  acquisitionsDesBiens: (immobilisations: Immobilisation[], natures: NatureImmobilisation[], ouverture: string | null) => Map<string, AcquisitionDuBien>
}

// Le bloc AMORTISSEMENT ne lit de la fonction que `estFigee`, du bloc VALIDATION (la frontière des exercices
// validés), repris de la MÊME source.
function extraire(source: string, plan: PlanComptable): Copie {
  const debut = source.indexOf('// ── DÉBUT AMORTISSEMENT')
  const fin = source.indexOf('// ── FIN AMORTISSEMENT')
  expect(debut, 'bornes du bloc AMORTISSEMENT introuvables — garde-fou à remettre à jour').toBeGreaterThan(-1)
  expect(fin).toBeGreaterThan(debut)
  const debutValidation = source.indexOf('// ── DÉBUT VALIDATION')
  const finValidation = source.indexOf('// ── FIN VALIDATION')
  expect(debutValidation, 'bornes du bloc VALIDATION introuvables — garde-fou à remettre à jour').toBeGreaterThan(-1)
  expect(finValidation).toBeGreaterThan(debutValidation)
  const bloc = `${source.slice(debutValidation, finValidation)}\n${source.slice(debut, fin)}`
  const js = ts.transpileModule(bloc, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return avecLePlan(new Function(`${js}\nreturn { CUMUL_REPRIS_PREVU, ECRITURES_DES_SORTIES_PREVUES, BIEN_REPRIS_APRES_LA_VALIDATION_PREVU, SORTIES_ABSENTES, rang360, dotationDeLExercice, compteAmortissement, dotationAEcrire, dotationAEcrireAvecSortie, dotationsDuRegistre, dotationsEnDefaut, bienRepris, acquisitionsDesBiens }`)(), plan) as Copie
}

// LA LECTURE DU REGISTRE, telle que `points_a_traiter` l'écrit, exécutée devant un faux client qui note la table, les
// colonnes, les options et les filtres demandés — sous l'état du drapeau qu'on lui donne. Un relevé du texte ne dirait pas
// quelle branche part ; l'expression elle-même, si.
interface LectureNotee { table: string | null; colonnes: string | null; options: unknown; filtres: string[] }
function lectureDuRegistre(source: string): (prevu: boolean) => LectureNotee {
  const corps = source.slice(source.indexOf('if (nom === "points_a_traiter")'), source.indexOf('return { erreur: `Outil inconnu'))
  const tete = 'lireTout<ImmobilisationRow & { piece_id: string | null }>((d, f) =>'
  const debut = corps.indexOf(tete)
  expect(debut, 'la lecture du registre introuvable — garde-fou à remettre à jour').toBeGreaterThan(-1)
  expect(corps.indexOf('from("immobilisations")', corps.indexOf('.range(d, f)),', debut)), 'une seconde lecture du registre').toBe(-1)
  const fin = corps.indexOf('.range(d, f)),', debut) + '.range(d, f)'.length
  const expression = corps.slice(debut + 'lireTout<ImmobilisationRow & { piece_id: string | null }>('.length, fin)
  const js = ts.transpileModule(`const lecture = ${expression}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const fabrique = new Function('CUMUL_REPRIS_PREVU', 'admin', 'dossierId', `${js}\nreturn lecture`)
  return (prevu) => {
    const note: LectureNotee = { table: null, colonnes: null, options: null, filtres: [] }
    const requete = {
      select: (colonnes: string, options: unknown) => { note.colonnes = colonnes; note.options = options; return requete },
      eq: (cle: string, valeur: string) => { note.filtres.push(`eq ${cle} ${valeur}`); return requete },
      order: (cle: string) => { note.filtres.push(`order ${cle}`); return requete },
      range: (de: number, a: number) => { note.filtres.push(`range ${de} ${a}`); return requete },
    }
    const admin = { from: (table: string) => { note.table = table; return requete } }
    fabrique(prevu, admin, 'dossier-1')(0, 999)
    return note
  }
}

// Les colonnes d'hier, à l'octet près : celles que l'assistant déployé avant la migration lit.
const COLONNES_D_HIER = 'id, piece_id, nature_id, libelle, valeur, date_acquisition, date_mise_en_service, duree_annees'


const bien = (o: Partial<Immobilisation> = {}): Immobilisation => ({
  id: 'b', dossier_id: 'd', piece_id: 'p', nature_id: 'n-info', libelle: 'Ordinateur', valeur: 1200,
  date_acquisition: '2025-07-01', date_mise_en_service: null, duree_annees: 3, created_at: '2025-07-02T09:00:00Z', ...o,
})

// Les bornes qui comptent : un 31 compté comme un 30, le 28 et le 29 février, le 1er janvier et le 31 décembre,
// une mise en service qui n'est pas l'acquisition, des valeurs dont le cumul tombe sur un demi-centime.
const BIENS: Immobilisation[] = [
  bien({ id: 'b1' }),
  bien({ id: 'b2', valeur: 1000, duree_annees: 3 }),
  bien({ id: 'b3', valeur: 999.99, date_acquisition: '2024-01-31', duree_annees: 5 }),
  bien({ id: 'b4', valeur: 12000, date_acquisition: '2025-02-28', duree_annees: 5 }),
  bien({ id: 'b5', valeur: 7, date_acquisition: '2024-02-29', duree_annees: 7 }),
  bien({ id: 'b6', valeur: 0.07, date_acquisition: '2025-12-31', duree_annees: 2 }),
  bien({ id: 'b7', valeur: 1500.5, date_acquisition: '2023-01-01', duree_annees: 1 }),
  bien({ id: 'b8', valeur: 3333.33, date_acquisition: '2025-03-10', date_mise_en_service: '2025-10-15', duree_annees: 10 }),
  bien({ id: 'b9', valeur: 2500, date_acquisition: '2025-08-31', date_mise_en_service: '2025-08-31', duree_annees: 4 }),
]

// LE PLAN CONTINUÉ DEPUIS UN CUMUL REPRIS (EXP58-Q5) : les quatorze biens de la table de parité relevée en base
// (amortissements.test.ts, `TABLE_CONTINUEE` : un cumul en retard sur le registre, en avance, nul avant ou après la mise en
// service, égal à la valeur — au plan fini à la reprise compris —, de quelques centimes, d'un jour de service, à 999 999,99 €,
// un 29 février, une reprise datée d'une autre année, un plan qui finit au premier trimestre), et deux de plus, un cumul plus
// petit que la valeur d'un plan fini avant sa date (O) ou le jour même (P, zéro jour restant, porté au minimum d'un) : la base
// les refuse (`immobilisations_cumul_repris_plan`), le calcul les solde le lendemain.
const BIENS_REPRIS: Immobilisation[] = ([
  ['A', 4800, 5, '2022-03-15', 2000, '2024-12-31'],
  ['B', 1233, 3, '2023-11-30', 500, '2024-12-31'],
  ['C', 1000, 4, '2024-02-29', 0, '2024-12-31'],
  ['D', 12000, 5, '2025-07-01', 0, '2024-12-31'],
  ['E', 999999.99, 10, '2020-05-17', 432109.87, '2024-12-31'],
  ['F', 750, 2, '2023-12-31', 750, '2024-12-31'],
  ['G', 600, 1, '2023-01-01', 600, '2024-12-31'],
  ['H', 1.01, 3, '2024-07-01', 0.17, '2024-12-31'],
  ['I', 2500, 3, '2022-08-31', 2400, '2024-12-31'],
  ['J', 3333.33, 7, '2019-10-15', 1234.56, '2024-12-31'],
  ['K', 1000, 3, '2024-12-31', 0.28, '2024-12-31'],
  ['L', 5000, 5, '2021-01-01', 3900, '2024-12-31'],
  ['M', 12000, 5, '2023-07-01', 3000, '2023-12-31'],
  ['N', 1234.56, 7, '2018-03-15', 1100, '2024-12-31'],
  ['O', 1000, 1, '2023-01-01', 900, '2024-12-31'],
  ['P', 1000, 2, '2023-01-01', 999.99, '2024-12-31'],
] as const).map(([id, valeur, duree, mise, cumul, au]) =>
  bien({ id: `repris-${id}`, valeur, duree_annees: duree, date_acquisition: mise, cumul_repris: cumul, cumul_repris_au: au }))

// Les années que la comparaison balaie pour un bien : de l'année d'avant sa mise en service à deux ans après la fin du plan.
const anneesDuBien = (b: Bien) => {
  const premiere = Number(b.date_acquisition.slice(0, 4))
  const annees: number[] = []
  for (let annee = premiere - 1; annee <= premiere + b.duree_annees + 2; annee++) annees.push(annee)
  return annees
}

const NATURES: NatureImmobilisation[] = [
  { id: 'n-info', dossier_id: null, libelle: 'Matériel informatique', duree_annees_defaut: 3, ordre: 1, compte_immobilisation: '218300' },
  { id: 'n-fauteuil', dossier_id: 'd', libelle: 'Fauteuil de soins', duree_annees_defaut: 10, ordre: 2, compte_immobilisation: '215400' },
]

// Une dotation écrite telle que la base l'écrit, au 31 décembre.
function ecrite(id: string, annee: number, montant: number, o: Partial<EcritureBrouillon> = {}): EcritureBrouillon[] {
  const base = {
    dossier_id: 'd', piece_id: null, ligne_bancaire_id: null, date: `${annee}-12-31`, libelle: `Dotation ${annee}`, montant,
    statut: 'proposee' as const, immobilisation_id: id, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2026-01-02T09:00:00Z',
  }
  return [
    { ...base, id: `${id}-${annee}-d`, compte: '681100', sens: 'debit', encaissement_id: null, facture_id: null, ...o },
    { ...base, id: `${id}-${annee}-c`, compte: '281830', sens: 'credit', encaissement_id: null, facture_id: null, ...o },
  ]
}

// Un registre où chaque état se rencontre : écrite, à écrire, à réécrire (au centime près), validée qui
// diverge, à retirer (mise en service repoussée), sans nature, et un bien d'une autre nature.
const REGISTRE: Immobilisation[] = [
  bien({ id: 'r-ecrite' }),
  bien({ id: 'r-centime' }),
  bien({ id: 'r-validee' }),
  bien({ id: 'r-repoussee', date_mise_en_service: '2026-03-01' }),
  bien({ id: 'r-sans-nature', nature_id: null }),
  bien({ id: 'r-fauteuil', nature_id: 'n-fauteuil', valeur: 4800, duree_annees: 10, date_acquisition: '2024-05-15' }),
  bien({ id: 'r-ancien', valeur: 900, duree_annees: 3, date_acquisition: '2021-01-01' }),
]
const ECRITURES: EcritureBrouillon[] = [
  ...ecrite('r-ecrite', 2025, 200),
  ...ecrite('r-centime', 2025, 200.01),
  ...ecrite('r-validee', 2025, 400, { statut: 'validee' }),
  ...ecrite('r-repoussee', 2025, 200),
  ...ecrite('r-ancien', 2023, 300),
]

// UN REGISTRE REPRIS (EXP58-Q5), le dossier ouvert au 1er janvier 2025 : le cas A de la table porté par trois biens — sa
// dotation 2025 du plan continué écrite (conforme), celle du recalcul d'hier écrite (à réécrire), son cumul daté d'un autre jour
// que le 31 décembre 2024 (sans écriture) — et un bien amorti à la reprise (F) dont la dotation 2025 d'hier est restée.
const CAS_A = { valeur: 4800, duree_annees: 5, date_acquisition: '2022-03-15', cumul_repris: 2000, cumul_repris_au: '2024-12-31' }
const REGISTRE_REPRIS: Immobilisation[] = [
  bien({ id: 'q-continue', ...CAS_A }),
  bien({ id: 'q-hier', ...CAS_A }),
  bien({ id: 'q-solde', valeur: 750, duree_annees: 2, date_acquisition: '2023-12-31', cumul_repris: 750, cumul_repris_au: '2024-12-31' }),
  bien({ id: 'q-autre-jour', ...CAS_A, cumul_repris_au: '2023-12-31' }),
]
const ECRITURES_REPRISES: EcritureBrouillon[] = [
  ...ecrite('q-continue', 2025, 1269.52),
  ...ecrite('q-hier', 2025, 960),
  ...ecrite('q-solde', 2025, 373.96),
]

// LES SORTIES DU REGISTRE (SORTIE5) : un registre dont des biens sortent — l'année d'une dotation proposée écrite (à retirer),
// celle d'une dotation validée (validée), un 1er janvier, un 31 décembre, après l'exercice en cours, après une dotation conforme,
// un bien d'avant l'ouverture —, un bien qui ne sort pas, et la sortie d'un bien absent du registre, qui ne compte pour rien.
const REGISTRE_SORTI: Immobilisation[] = [
  bien({ id: 's-annee' }), bien({ id: 's-validee' }), bien({ id: 's-1er-janvier' }), bien({ id: 's-31-decembre' }),
  bien({ id: 's-plus-tard' }), bien({ id: 's-apres-ecrite' }), bien({ id: 's-reste' }),
  bien({ id: 's-repris', valeur: 900, duree_annees: 3, date_acquisition: '2024-01-01' }),
]
const ECRITURES_SORTIES: EcritureBrouillon[] = [
  ...ecrite('s-annee', 2026, 400),
  ...ecrite('s-validee', 2025, 200, { statut: 'validee' }),
  ...ecrite('s-apres-ecrite', 2025, 200),
  ...ecrite('s-reste', 2025, 200),
]
const sortieEnBase = (immobilisation_id: string, date_sortie: string): SortieEnBase => ({
  id: `sortie-${immobilisation_id}`, dossier_id: 'd', immobilisation_id, nature: 'cession', date_sortie, prix: 100,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
  exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: '2026-01-02T09:00:00Z',
})
const SORTIES_DU_REGISTRE: SortieEnBase[] = [
  sortieEnBase('s-annee', '2026-07-01'), sortieEnBase('s-validee', '2025-10-01'), sortieEnBase('s-1er-janvier', '2026-01-01'),
  sortieEnBase('s-31-decembre', '2025-12-31'), sortieEnBase('s-plus-tard', '2028-03-01'), sortieEnBase('s-apres-ecrite', '2026-06-30'),
  sortieEnBase('s-repris', '2026-05-01'), sortieEnBase('absent-du-registre', '2025-03-01'),
]
const LUES: SortiesDuRegistre = { etat: 'lues', sorties: SORTIES_DU_REGISTRE }
const LUES_PAR_LA_COPIE: SortiesDeLaCopie = {
  etat: 'lues', sorties: SORTIES_DU_REGISTRE.map(({ immobilisation_id, date_sortie }) => ({ immobilisation_id, date_sortie })),
}

const etats = (d: Dotation[]) => d.map((x) => [x.immobilisation.id, x.annee, x.montant, x.etat, x.figee])
// Les frontières de validation sous lesquelles les deux copies sont comparées : aucune, puis 2024 et 2025 validés.
const FRONTIERES = [null, '2024-12-31', '2025-12-31'] as const

describe.each(PLANS_DES_GARDES)('agent-comptable / bloc AMORTISSEMENT (copie déployée), sous le %s', (_plan, plan) => {
  // Sous chaque plan : la copie extraite sous lui, et ses entrées comme celles de src/lib portées sous lui (`entreesSous`).
  const deployee = entreesSous(extraire(sourceDeployee(), plan), plan)
  const { acquisitionsDesBiens, bienRepris, compteAmortissement, dotationAEcrire, dotationAEcrireAvecSortie, dotationDeLExercice, dotationsDuRegistre, dotationsEnDefaut, rang360 } = entreesSous(lib_amortissements, plan)
  it('n’est pas la fonction de src/lib elle-même', () => {
    // Sans ce garde, comparer la copie à src/lib pourrait comparer src/lib à elle-même.
    expect(deployee.dotationDeLExercice).not.toBe(dotationDeLExercice)
  })

  it('rend le même rang et la même dotation de chaque exercice, au centime', () => {
    for (const date of ['2025-01-01', '2025-01-31', '2025-02-28', '2024-02-29', '2025-03-01', '2025-12-31', '2026-07-15']) {
      expect(deployee.rang360(date), date).toBe(rang360(date))
    }
    for (const b of BIENS) {
      const premiere = Number(b.date_acquisition.slice(0, 4))
      for (let annee = premiere - 1; annee <= premiere + b.duree_annees + 1; annee++) {
        expect(deployee.dotationDeLExercice(b, annee), `${b.id} ${annee}`).toBe(dotationDeLExercice(b, annee))
      }
    }
  })

  // LE PLAN CONTINUÉ : le calcul lit le cumul de tout bien qui en porte un, sans drapeau, comme src/lib — les années d'avant
  // le cumul comprises (le cumul réparti sur les jours en service), et celles d'après la fin du plan.
  it('rend la même dotation d’un bien qui porte un cumul repris, de chaque exercice, au centime', () => {
    for (const b of BIENS_REPRIS) {
      for (const annee of anneesDuBien(b)) {
        expect(deployee.dotationDeLExercice(b, annee), `${b.id} ${annee}`).toBe(dotationDeLExercice(b, annee))
      }
      for (const ouverture of [null, '2025-01-01', '2024-01-01']) {
        for (const annee of [2023, 2024, 2025, 2026]) {
          expect(deployee.dotationAEcrire(b, annee, ouverture), `${b.id} ${annee} / ${ouverture}`).toBe(dotationAEcrire(b, annee, ouverture))
        }
      }
    }
    // Et la batterie exerce bien le plan continué : sans quoi l'égalité ne prouverait rien de lui. Le cas A de la table :
    // 1 269,52 € en 2025, au lieu des 960 € du recalcul depuis la mise en service ; un cumul nul d'un bien mis en service
    // après lui (D) rend le calcul d'hier.
    const a = BIENS_REPRIS.find((b) => b.id === 'repris-A')!
    expect(deployee.dotationDeLExercice(a, 2025)).toBe(1269.52)
    expect(deployee.dotationDeLExercice({ ...a, cumul_repris: null, cumul_repris_au: null }, 2025)).toBe(960)
    const d = BIENS_REPRIS.find((b) => b.id === 'repris-D')!
    expect(deployee.dotationDeLExercice(d, 2026)).toBe(deployee.dotationDeLExercice({ ...d, cumul_repris: null, cumul_repris_au: null }, 2026))
  })

  it('rend les mêmes dotations d’un registre repris, dans le même état, et réclame les mêmes', () => {
    for (const anneeCourante of [2025, 2026, 2027]) {
      for (const f of [null, '2025-12-31'] as const) {
        const attendu = dotationsDuRegistre(REGISTRE_REPRIS, NATURES, ECRITURES_REPRISES, '2025-01-01', anneeCourante, f, plan, SORTIES_ABSENTES)
        const copie = deployee.dotationsDuRegistre(REGISTRE_REPRIS, NATURES, ECRITURES_REPRISES, '2025-01-01', anneeCourante, f, plan, SORTIES_ABSENTES)
        expect(etats(copie), `${anneeCourante} / ${f}`).toEqual(etats(attendu))
        expect(etats(deployee.dotationsEnDefaut(copie, anneeCourante)), `${anneeCourante} / ${f}`)
          .toEqual(etats(dotationsEnDefaut(attendu, anneeCourante)))
      }
    }
    // Et le registre exerce le plan continué : la dotation du plan continué écrite est conforme, celle du recalcul d'hier
    // est à réécrire, celle d'un bien amorti à la reprise est à retirer, et un cumul daté d'un autre jour se calcule encore.
    const en2025 = new Map(dotationsDuRegistre(REGISTRE_REPRIS, NATURES, ECRITURES_REPRISES, '2025-01-01', 2026, null, plan, SORTIES_ABSENTES)
      .filter((x) => x.annee === 2025).map((x) => [x.immobilisation.id, [x.montant, x.etat]]))
    expect(Object.fromEntries(en2025)).toEqual({
      'q-continue': [1269.52, 'ecrite'], 'q-hier': [1269.52, 'a_reecrire'], 'q-solde': [0, 'a_retirer'],
      'q-autre-jour': [dotationDeLExercice(REGISTRE_REPRIS[3], 2025), 'a_ecrire'],
    })
  })

  it('tire le même compte d’amortissement du compte d’immobilisation', () => {
    // Le sixième chiffre significatif compris (218311 → 2818311), que la copie tronquait comme src/lib.
    for (const compte of ['218300', '215400', '205000', '211000', '213100', '218400', '218310', '218311', '218319', '205011']) {
      expect(deployee.compteAmortissement(compte), compte).toBe(compteAmortissement(compte))
    }
  })

  it('n’écrit rien avant l’ouverture d’un dossier repris, comme src/lib', () => {
    for (const ouverture of [null, '2025-01-01', '2026-01-01']) {
      for (const annee of [2024, 2025, 2026]) {
        expect(deployee.dotationAEcrire(BIENS[0], annee, ouverture), `${annee} / ${ouverture}`).toBe(dotationAEcrire(BIENS[0], annee, ouverture))
      }
    }
  })

  it('rend les mêmes dotations du registre, dans le même état, et réclame les mêmes', () => {
    for (const ouverture of [null, '2026-01-01']) {
      for (const anneeCourante of [2025, 2026, 2027]) {
        for (const f of FRONTIERES) {
          const attendu = dotationsDuRegistre(REGISTRE, NATURES, ECRITURES, ouverture, anneeCourante, f, plan, SORTIES_ABSENTES)
          const copie = deployee.dotationsDuRegistre(REGISTRE, NATURES, ECRITURES, ouverture, anneeCourante, f, plan, SORTIES_ABSENTES)
          expect(etats(copie), `${ouverture} / ${anneeCourante} / ${f}`).toEqual(etats(attendu))
          expect(etats(deployee.dotationsEnDefaut(copie, anneeCourante)), `${ouverture} / ${anneeCourante} / ${f}`)
            .toEqual(etats(dotationsEnDefaut(attendu, anneeCourante)))
        }
      }
    }
    // Et la frontière décide : un exercice validé ne réclame plus sa dotation, même validée et divergente.
    const reclamees = (f: string | null) => etats(dotationsEnDefaut(dotationsDuRegistre(REGISTRE, NATURES, ECRITURES, null, 2026, f, plan, SORTIES_ABSENTES), 2026))
    expect(reclamees(null).some(([, annee]) => annee === 2025)).toBe(true)
    expect(reclamees('2025-12-31').some(([, annee]) => (annee as number) <= 2025)).toBe(false)
    // Et le registre exerce bien chaque état : sans quoi l'égalité ci-dessus ne prouverait rien de lui.
    const tous = new Set(dotationsDuRegistre(REGISTRE, NATURES, ECRITURES, null, 2026, null, plan, SORTIES_ABSENTES).map((d) => d.etat))
    expect([...tous].sort()).toEqual(['a_ecrire', 'a_reecrire', 'a_retirer', 'ecrite', 'validee'])
  })

  // LES SORTIES DU REGISTRE (SORTIE5) : la copie reçoit ce que sa lecture rend — le bien et le jour —, src/lib la ligne entière.
  it('rend les mêmes dotations d’un registre dont des biens sortent, dans le même état, et réclame les mêmes', () => {
    for (const ouverture of [null, '2026-01-01']) {
      for (const anneeCourante of [2025, 2026, 2027]) {
        for (const f of FRONTIERES) {
          const attendu = dotationsDuRegistre(REGISTRE_SORTI, NATURES, ECRITURES_SORTIES, ouverture, anneeCourante, f, plan, LUES)
          const copie = deployee.dotationsDuRegistre(REGISTRE_SORTI, NATURES, ECRITURES_SORTIES, ouverture, anneeCourante, f, plan, LUES_PAR_LA_COPIE)
          expect(etats(copie), `${ouverture} / ${anneeCourante} / ${f}`).toEqual(etats(attendu))
          expect(etats(deployee.dotationsEnDefaut(copie, anneeCourante)), `${ouverture} / ${anneeCourante} / ${f}`)
            .toEqual(etats(dotationsEnDefaut(attendu, anneeCourante)))
        }
      }
    }
    for (const b of [...REGISTRE_SORTI, ...BIENS_REPRIS.slice(0, 4)]) {
      for (const dateSortie of [null, '2024-01-01', '2025-01-01', '2025-12-31', '2026-07-01', '2027-02-28']) {
        for (const annee of [2023, 2024, 2025, 2026, 2027, 2028]) {
          for (const ouverture of [null, '2025-01-01', '2026-01-01']) {
            expect(deployee.dotationAEcrireAvecSortie(b, annee, ouverture, dateSortie), `${b.id} ${annee} / ${dateSortie} / ${ouverture}`)
              .toBe(dotationAEcrireAvecSortie(b, annee, ouverture, dateSortie))
          }
        }
      }
    }
    // Et la batterie exerce les sorties : sans quoi l'égalité ne prouverait rien d'elles. L'année de la sortie n'a plus de
    // dotation du 31 décembre (écrite, elle est à retirer ; validée, elle reste), ni les suivantes ; celles d'avant restent.
    const en = (sorties: SortiesDuRegistre) => Object.fromEntries(
      dotationsDuRegistre(REGISTRE_SORTI, NATURES, ECRITURES_SORTIES, null, 2026, null, plan, sorties).map((x) => [`${x.immobilisation.id} ${x.annee}`, [x.montant, x.etat]]))
    expect(en(LUES)).toEqual({
      's-annee 2025': [200, 'a_ecrire'], 's-annee 2026': [0, 'a_retirer'],
      's-validee 2025': [0, 'validee'],
      's-1er-janvier 2025': [200, 'a_ecrire'],
      's-plus-tard 2025': [200, 'a_ecrire'], 's-plus-tard 2026': [400, 'a_ecrire'],
      's-apres-ecrite 2025': [200, 'ecrite'],
      's-reste 2025': [200, 'ecrite'], 's-reste 2026': [400, 'a_ecrire'],
      's-repris 2024': [300, 'a_ecrire'], 's-repris 2025': [300, 'a_ecrire'],
    })
    // Sans elles, la dotation du 31 décembre de l'année de la sortie serait conforme, et celle d'un bien sorti réclamée.
    expect(en(SORTIES_ABSENTES)['s-annee 2026']).toEqual([400, 'ecrite'])
    expect(en(SORTIES_ABSENTES)['s-31-decembre 2026']).toEqual([400, 'a_ecrire'])
  })

  // L'ÉCRITURE D'ACQUISITION : la facture d'un bien s'écrit sur le compte de sa nature — ou rien. Un bien d'une
  // nature partagée, d'une nature du dossier, sans nature, d'une nature inconnue, sans facture, et, pour un
  // dossier repris, acquis la veille de l'ouverture, le jour même, et longtemps avant sans nature.
  it('rend la même acquisition de chaque bien, avec ou sans ouverture', () => {
    const apres = '2026-03-01'
    const biens = [
      bien({ id: 'b1', piece_id: 'p1', date_acquisition: apres }),
      bien({ id: 'b2', piece_id: 'p2', nature_id: 'n-fauteuil', date_acquisition: apres }),
      bien({ id: 'b3', piece_id: 'p3', nature_id: null, date_acquisition: apres }),
      bien({ id: 'b4', piece_id: 'p4', nature_id: 'n-inconnue', date_acquisition: apres }),
      bien({ id: 'b5', piece_id: null }),
      bien({ id: 'b6', piece_id: 'p6', date_acquisition: '2025-12-31' }),
      bien({ id: 'b7', piece_id: 'p7', date_acquisition: '2026-01-01' }),
      bien({ id: 'b8', piece_id: 'p8', date_acquisition: '2019-06-01', nature_id: null }),
    ]
    for (const ouverture of [null, '2026-01-01']) {
      const attendu = acquisitionsDesBiens(biens, NATURES, ouverture)
      expect([...deployee.acquisitionsDesBiens(biens, NATURES, ouverture)], String(ouverture)).toEqual([...attendu])
    }
    // Et la batterie exerce bien chaque cas : sans quoi l'égalité ne prouverait rien.
    const motifs = [...acquisitionsDesBiens(biens, NATURES, '2026-01-01')].map(([p, a]) => [p, a.compte ?? a.motif])
    expect(motifs).toEqual([
      ['p1', '218300'], ['p2', '215400'], ['p3', 'sans_nature'], ['p4', 'sans_nature'],
      ['p6', 'repris'], ['p7', '218300'], ['p8', 'repris'],
    ])
    expect(deployee.bienRepris(bien({ date_acquisition: '2025-12-31' }), '2026-01-01')).toBe(bienRepris(bien({ date_acquisition: '2025-12-31' }), '2026-01-01'))
  })
})

describe('agent-comptable / points_a_traiter lit le registre et ses dotations', () => {
  const source = sourceDeployee()
  const corps = source.slice(source.indexOf('if (nom === "points_a_traiter")'), source.indexOf('return { erreur: `Outil inconnu'))

  it('lit le registre, les natures, les dotations écrites et l’ouverture, sous le même refus de lecture partielle', () => {
    expect(corps).toMatch(/from\("immobilisations"\)\.select\("id, piece_id, nature_id, libelle, valeur, date_acquisition, date_mise_en_service, duree_annees"[^)]*\)\.eq\("dossier_id", dossierId\)\.order\("id"\)/)
    // Celles du cabinet comprises, comme les catégories : sinon un bien d'une nature partagée paraîtrait sans nature.
    expect(corps).toMatch(/from\("natures_immobilisation"\)\.select\("id, compte_immobilisation"[^)]*\)\.or\(`dossier_id\.eq\.\$\{dossierId\},dossier_id\.is\.null`\)\.order\("id"\)/)
    expect(corps).toMatch(/from\("ecritures_brouillon"\)\.select\("date, compte, libelle, sens, montant, piece_id, ligne_bancaire_id, statut, immobilisation_id[,"]/)
    expect(corps).toMatch(/from\("a_nouveaux"\)\.select\("id, date"[^)]*\)\.eq\("dossier_id", dossierId\)\.order\("date"\)\.order\("id"\)/)
    expect(corps).toMatch(/rReglements, rCotisations, rNatures, rANouveaux, rVehicules, rValides, rLettrages, rDeclarations\]\s*\.filter\(\(r\) => !r\.complete\)/)
  })

  // LE DRAPEAU DU CUMUL REPRIS (EXP58-Q5) : la constante de la copie redit celle de src/lib/cumulRepris.ts, et la lecture du
  // registre se joue sous SES DEUX ÉTATS. Baissé, les colonnes d'hier à l'octet près — l'assistant se déploie avant la
  // migration sans qu'une colonne absente fasse refuser la lecture (et taire la Checklist) ; levé, les deux colonnes neuves,
  // sous les noms que la migration leur donne.
  it('lit le cumul repris sous le drapeau de src/lib, et sous lui seul', () => {
    expect([...source.matchAll(/^const CUMUL_REPRIS_PREVU = (true|false)$/gm)].length, 'la constante du cumul repris de l’assistant').toBe(1)
    expect(extraire(source, PLANS_DES_GARDES[0][1]).CUMUL_REPRIS_PREVU).toBe(CUMUL_REPRIS_PREVU)
    const lire = lectureDuRegistre(source)
    const filtres = ['eq dossier_id dossier-1', 'order id', 'range 0 999']
    expect(lire(false)).toEqual({ table: 'immobilisations', colonnes: COLONNES_D_HIER, options: { count: 'exact' }, filtres })
    expect(lire(true)).toEqual({
      table: 'immobilisations', colonnes: `${COLONNES_D_HIER}, cumul_repris, cumul_repris_au`, options: { count: 'exact' }, filtres,
    })
    // Les deux colonnes sont celles que la migration ajoute — préparée, ou dans l'export une fois collée.
    const migration = fichiersPrepares().find((f) => /_cumul_repris_des_biens\.sql$/.test(f.chemin))?.texte
      ?? fichiersDuSchema().find((f) => /_cumul_repris_des_biens\.sql$/.test(f.chemin))!.texte
    expect(migration).toContain('alter table public.immobilisations add column cumul_repris numeric;')
    expect(migration).toContain('alter table public.immobilisations add column cumul_repris_au date;')
  })

  // LA CONSTANTE DES SORTIES (SORTIE5) : elle redit celle de src/lib/rolesDeLaSortie.ts, et se lève avec elle, la n° 30 en base.
  it('redit le drapeau des écritures des sorties de src/lib, une seule fois', () => {
    expect([...source.matchAll(/^const ECRITURES_DES_SORTIES_PREVUES = (true|false)$/gm)].length, 'la constante des sorties de l’assistant').toBe(1)
    expect(extraire(source, PLANS_DES_GARDES[0][1]).ECRITURES_DES_SORTIES_PREVUES).toBe(ECRITURES_DES_SORTIES_PREVUES)
    // Et l'absence se dit comme src/lib la dit : figée, sans sortie.
    const absentes = extraire(source, PLANS_DES_GARDES[0][1]).SORTIES_ABSENTES
    expect(absentes).toEqual(SORTIES_ABSENTES)
    expect(Object.isFrozen(absentes)).toBe(true)
  })

  // LA CONSIGNE DES SORTIES : levée, le modèle apprend qu'un bien sorti n'a plus de dotation du 31 décembre — sans quoi il dirait
  // manquante celle que l'écriture de la sortie porte. Baissée, la phrase d'hier, à l'octet près (un gabarit vide).
  it('dit au modèle, sous la même constante, qu’un bien sorti n’a plus de dotation du 31 décembre', () => {
    expect(source).toContain('${ECRITURES_DES_SORTIES_PREVUES ? " Un bien sorti du registre (cédé, mis au rebut, repris par l\'exploitant) n\'a plus de dotation au 31 décembre l\'année de sa sortie ni après : l\'écriture de sa sortie porte la dotation de cette année, jusqu\'à la veille." : ""} Ce n\'est pas une anomalie.')
    expect(source.split('Un bien sorti du registre (cédé').length - 1).toBe(1)
  })

  // LA CONSIGNE : levé, le modèle apprend qu'une dotation d'un bien repris continue depuis le cumul de l'ancien tableau — sans
  // quoi il prendrait pour une anomalie une dotation qui ne vaut pas le prorata depuis la mise en service. Baissé, la phrase
  // d'hier, à l'octet près.
  it('dit au modèle, sous le même drapeau, que la dotation d’un bien repris continue depuis son cumul', () => {
    expect(source).toMatch(/en case CH de la 2035\.\$\{CUMUL_REPRIS_PREVU \? " Celle d'un bien repris qui porte le cumul de son ancien tableau d'amortissement continue depuis lui : la valeur nette restante répartie sur la durée qui reste du plan\." : ""\}\$\{ECRITURES_DES_SORTIES_PREVUES \? "[^"]*" : ""\} Ce n'est pas une anomalie\./)
    expect(source.split('Celle d\'un bien repris qui porte le cumul').length - 1).toBe(1)
  })

  it('rend le point de la Checklist, l’exercice en cours lu dans le fuseau du cabinet', () => {
    expect(corps).toContain('const anneeCourante = Number(aujourdHuiCabinet().slice(0, 4))')
    expect(corps).toContain('const ouverture = rANouveaux.lignes[0]?.date ?? null')
    expect(corps).toContain('const lectureDesSorties = await lireLesSortiesDuRegistre(ctx.appelant, dossierId)')
    expect(corps).toMatch(/const dotationsManquantes = "motif" in lectureDesSorties \? \[\] : dotationsEnDefaut\(\s*dotationsDuRegistre\(rImmobilisations\.lignes, rNatures\.lignes, ecrituresTyped, ouverture, anneeCourante, frontiere, plan, lectureDesSorties\.sorties\),\s*anneeCourante,\s*\)/)
    // Illisibles, la clé se dit indisponible, jamais un zéro (la règle de la caisse) ; lues ou absentes, le nombre.
    expect(corps).toMatch(/const sortiesIllisibles = "motif" in lectureDesSorties\s*\? `indisponible : les sorties du registre n'ont pas pu être lues \(\$\{lectureDesSorties\.motif\}\) — la dotation du 31 décembre d'un bien sorti y paraîtrait à écrire`\s*: null/)
    expect(corps).toMatch(/dotations_aux_amortissements_a_ecrire_ou_qui_ne_suivent_plus_le_registre: sortiesIllisibles \?\? dotationsManquantes\.length/)
    expect(corps.split('dotationsDuRegistre(').length - 1, 'un seul appel des dotations dans points_a_traiter').toBe(1)
  })

  // L'ACQUISITION : sans cette phrase, le modèle prendrait la facture d'un bien sur un compte de classe 2 — ou
  // celle d'un bien repris, qui ne s'écrit pas du tout — pour une anomalie à signaler.
  it('dit au modèle où s’écrit la facture d’un bien, et que celle d’un bien repris ne s’écrit pas', () => {
    expect(source).toMatch(/La facture d'un BIEN IMMOBILISÉ[^\n]*s'écrit sur le compte d'immobilisation de sa nature[^\n]*sa TVA au \$\{plan\.tva_immobilisations\}[^\n]*Celle d'un bien acquis avant l'ouverture d'un dossier repris ne s'écrit pas : la balance reprise porte déjà sa valeur\. Rien de cela n'est une anomalie\./)
    expect(source).toMatch(/\$\{plan\.fournisseurs\} Fournisseurs \(\$\{plan\.fournisseurs_immobilisations\} Fournisseurs d'immobilisations pour celle d'un bien\)/)
  })

  it('dit au modèle qu’une dotation s’écrit sans pièce, au 31 décembre, et l’annonce dans l’outil', () => {
    expect(source).toMatch(/Une DOTATION AUX AMORTISSEMENTS s'écrit au 31 décembre de son exercice, sans pièce ni mouvement : le \$\{plan\.dotations_amortissements\} au débit, le compte d'amortissement du bien \(28…\) au crédit[^\n]*Ce n'est pas une anomalie\./)
    expect(source).toMatch(/dotations aux amortissements à écrire \(exercice fini\) ou qui ne suivent plus le registre/)
  })
})

// LA LECTURE DES SORTIES, AU JETON DE L'APPELANT (`lireLesSortiesDuRegistre`). Exécutée sur sa vraie source, avec les blocs
// PAGINATION et AMORTISSEMENT et un faux client, la constante réécrite AVANT la transpilation : sous ses deux états, quel que soit
// celui du dépôt.
const D = 'dossier-1'
type SortieLue = { immobilisation_id?: unknown; dossier_id: string; date_sortie?: unknown }
interface FauxAppelant { appels: string[]; client: unknown }
const fauxAppelant = (lignes: readonly SortieLue[], o: { count?: number | null; error?: string } = {}): FauxAppelant => {
  const appels: string[] = []
  const requete = {
    select: (c: string, opt: unknown) => { appels.push(`select ${c} ${JSON.stringify(opt)}`); return requete },
    eq: (c: string, v: string) => { appels.push(`eq ${c} ${v}`); return requete },
    order: (c: string) => { appels.push(`order ${c}`); return requete },
    range: (a: number, b: number) => Promise.resolve(o.error ? { data: null, error: { message: o.error }, count: null }
      : { data: lignes.slice(a, b + 1), error: null, count: o.count === undefined ? lignes.length : o.count }),
  }
  return { appels, client: { from: (t: string) => { appels.push(`from ${t}`); return requete } } }
}
type LireLesSorties = (appelant: unknown, dossierId: string) => Promise<{ sorties: SortiesDeLaCopie } | { motif: string }>
function bornesDu(source: string, nom: string): string {
  const debut = source.indexOf(`// ── DÉBUT ${nom}`)
  const fin = source.indexOf(`// ── FIN ${nom}`)
  expect(debut, `bornes du bloc ${nom} introuvables`).toBeGreaterThan(-1)
  expect(fin).toBeGreaterThan(debut)
  return source.slice(debut, fin)
}
function lectureDesSorties(source: string, levee: boolean): LireLesSorties {
  const ligne = /^const ECRITURES_DES_SORTIES_PREVUES = (true|false)$/m.exec(source)
  expect(ligne, 'la constante des sorties introuvable').not.toBeNull()
  const debut = source.indexOf('async function lireLesSortiesDuRegistre(')
  expect(debut, 'la lecture des sorties introuvable').toBeGreaterThan(-1)
  const fonction = source.slice(debut, source.indexOf('\n}\n', debut) + 2)
  const bloc = bornesDu(source, 'AMORTISSEMENT').replace(ligne![0], `const ECRITURES_DES_SORTIES_PREVUES = ${levee}`)
  const js = ts.transpileModule(`${bornesDu(source, 'PAGINATION')}\n${bloc}\n${fonction}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return new Function(`${js}\nreturn lireLesSortiesDuRegistre`)() as LireLesSorties
}
const LUE = { immobilisation_id: 'b1', dossier_id: D, date_sortie: '2026-07-01' }
// Ce que la lecture levée demande, dans l'ordre : la table, trois colonnes, le dossier, un tri total par la clé primaire.
const LECTURE_LEVEE = ['from sorties_d_immobilisations', 'select immobilisation_id, dossier_id, date_sortie {"count":"exact"}', `eq dossier_id ${D}`, 'order id']
const lectureAttendueDesSorties = async (lire: (levee: boolean) => LireLesSorties) => {
  const baissee = fauxAppelant([LUE])
  expect(await lire(false)(baissee.client, D)).toEqual({ sorties: SORTIES_ABSENTES })
  expect(baissee.appels).toEqual([])
  const levee = fauxAppelant([LUE, { ...LUE, immobilisation_id: 'b2', date_sortie: '2025-12-31' }])
  expect(await lire(true)(levee.client, D)).toEqual({ sorties: { etat: 'lues', sorties: [
    { immobilisation_id: 'b1', date_sortie: '2026-07-01' }, { immobilisation_id: 'b2', date_sortie: '2025-12-31' },
  ] } })
  expect(levee.appels).toEqual(LECTURE_LEVEE)
}

describe('agent-comptable / la lecture des sorties du registre (copie déployée)', () => {
  it('lit au jeton de l’appelant, jamais par le client du service, et rien qui nomme', () => {
    const source = sourceDeployee()
    const debut = source.indexOf('async function lireLesSortiesDuRegistre(')
    const corps = source.slice(debut, source.indexOf('\n}\n', debut))
    expect(corps).toContain('appelant.from("sorties_d_immobilisations").select("immobilisation_id, dossier_id, date_sortie", { count: "exact" })')
    expect(corps).not.toMatch(/\badmin\b/)
    expect(corps).not.toMatch(/nature|prix|motif_|libelle/)
  })

  it('baissée, rien ne part et les sorties sont absentes ; levée, le bien et le jour de chaque sortie du dossier', async () => {
    await lectureAttendueDesSorties((levee) => lectureDesSorties(sourceDeployee(), levee))
  })

  it('levée, illisible plutôt que deviné : lue en partie, sans total, d’un autre dossier, sans son bien ou son jour', async () => {
    const lire = lectureDesSorties(sourceDeployee(), true)
    for (const f of [
      fauxAppelant([LUE], { error: 'refusé' }),
      fauxAppelant([LUE], { count: 2 }),
      fauxAppelant([LUE], { count: null }),
      fauxAppelant([{ ...LUE, dossier_id: 'autre' }]),
      fauxAppelant([{ ...LUE, immobilisation_id: null }]),
      fauxAppelant([{ dossier_id: D, date_sortie: '2026-07-01' }]),
      fauxAppelant([{ ...LUE, date_sortie: '01/07/2026' }]),
      fauxAppelant([{ ...LUE, date_sortie: null }]),
    ]) {
      expect(await lire(f.client, D)).toEqual({ motif: expect.any(String) })
    }
    // Et une lecture vide, entière, n'est pas illisible : aucune sortie.
    expect(await lire(fauxAppelant([]).client, D)).toEqual({ sorties: { etat: 'lues', sorties: [] } })
  })
})

describe.each(PLANS_DES_GARDES)('le garde-fou du bloc AMORTISSEMENT sait encore échouer, sous le %s', (_plan, plan) => {
  // Sous chaque plan : la copie extraite sous lui, et ses entrées comme celles de src/lib portées sous lui (`entreesSous`).
  const { compteAmortissement, dotationDeLExercice, dotationsDuRegistre, dotationsEnDefaut } = entreesSous(lib_amortissements, plan)
  const planter = (...remplacements: [string, string][]) => {
    let source = sourceDeployee()
    for (const [avant, apres] of remplacements) {
      expect(source.split(avant).length - 1, `motif à planter introuvable ou ambigu : ${avant}`).toBe(1)
      source = source.replace(avant, apres)
    }
    return entreesSous(extraire(source, plan), plan)
  }
  // Une dérive doit faire échouer une ASSERTION, pas lever pour une autre raison (voir le bloc EMPRUNT).
  const echoue = (f: () => void) => {
    let erreur: unknown = null
    try { f() } catch (e) { erreur = e }
    expect((erreur as Error | null)?.name, `la dérive n'a pas fait échouer une assertion : ${String(erreur)}`).toBe('AssertionError')
    expect(String(erreur), 'un motif introuvable n’est pas une dérive attrapée').not.toMatch(/motif à planter introuvable|introuvable ou ambigu/)
  }
  const memesDotations = (copie: Copie) => {
    for (const b of BIENS) {
      const premiere = Number(b.date_acquisition.slice(0, 4))
      for (let annee = premiere; annee <= premiere + b.duree_annees; annee++) {
        expect(copie.dotationDeLExercice(b, annee), `${b.id} ${annee}`).toBe(dotationDeLExercice(b, annee))
      }
    }
  }
  const memeRegistre = (copie: Copie, anneeCourante = 2026, ouverture: string | null = null, frontiere: string | null = null) => {
    const attendu = dotationsDuRegistre(REGISTRE, NATURES, ECRITURES, ouverture, anneeCourante, frontiere, plan, SORTIES_ABSENTES)
    const rendu = copie.dotationsDuRegistre(REGISTRE, NATURES, ECRITURES, ouverture, anneeCourante, frontiere, plan, SORTIES_ABSENTES)
    expect(etats(rendu)).toEqual(etats(attendu))
    expect(etats(copie.dotationsEnDefaut(rendu, anneeCourante))).toEqual(etats(dotationsEnDefaut(attendu, anneeCourante)))
  }

  it('attrape un bien sans nature à qui l’on prêterait un compte', () => {
    const derivee = planter(['(bien.nature_id ? compteParNature.get(bien.nature_id) : undefined) ?? null', 'compteParNature.get(bien.nature_id ?? \'\') ?? "218000"'])
    const biens = [bien({ id: 'b3', piece_id: 'p3', nature_id: null })]
    echoue(() => expect([...derivee.acquisitionsDesBiens(biens, NATURES, null)]).toEqual([...acquisitionsDesBiens(biens, NATURES, null)]))
  })

  it('attrape l’acquisition d’un bien repris qu’on écrirait encore', () => {
    const derivee = planter(['    if (bienRepris(bien, ouverture)) {\n      acquisitions.set(bien.piece_id, { compte: null, motif: "repris" })\n      continue\n    }\n', ''])
    const biens = [bien({ id: 'b6', piece_id: 'p6', date_acquisition: '2025-12-31' })]
    echoue(() => expect([...derivee.acquisitionsDesBiens(biens, NATURES, '2026-01-01')]).toEqual([...acquisitionsDesBiens(biens, NATURES, '2026-01-01')]))
  })

  it('attrape un bien acquis le jour de l’ouverture qu’on tiendrait pour repris', () => {
    const derivee = planter(['  return ouverture != null && bien.date_acquisition < ouverture', '  return ouverture != null && bien.date_acquisition <= ouverture'])
    const biens = [bien({ id: 'b7', piece_id: 'p7', date_acquisition: '2026-01-01' })]
    echoue(() => expect([...derivee.acquisitionsDesBiens(biens, NATURES, '2026-01-01')]).toEqual([...acquisitionsDesBiens(biens, NATURES, '2026-01-01')]))
  })

  it('attrape une annuité arrondie vers le bas au lieu du demi-centime vers le haut', () => {
    const derivee = planter(['(2n * BigInt(Math.round(bien.valeur * 100)) * jours + 360n * duree) / (720n * duree)', '(BigInt(Math.round(bien.valeur * 100)) * jours) / (360n * duree)'])
    echoue(() => memesDotations(derivee))
  })

  it('attrape un 31 compté comme un 31', () => {
    const derivee = planter(['Math.min(Number(date.slice(8, 10)), 30) - 1', 'Number(date.slice(8, 10)) - 1'])
    echoue(() => memesDotations(derivee))
  })

  it('attrape une mise en service ignorée', () => {
    const derivee = planter(['  return bien.date_mise_en_service ?? bien.date_acquisition\n}\n\n// Le rang d\'un jour en mois de trente jours, le 31 compté comme le 30 — `rang_360` en base.\nfunction rang360', '  return bien.date_acquisition\n}\n\n// Le rang d\'un jour en mois de trente jours, le 31 compté comme le 30 — `rang_360` en base.\nfunction rang360'])
    echoue(() => memesDotations(derivee))
  })

  const COMPTE_DE_LA_COPIE = '  return `28${compteImmobilisation.slice(1)}`.replace(/0+$/, "").padEnd(6, "0")\n}\n\nconst dateDeLaDotation'

  it('attrape un compte d’amortissement décalé d’un chiffre', () => {
    const derivee = planter([COMPTE_DE_LA_COPIE, '  return `28${compteImmobilisation.slice(2)}`.replace(/0+$/, "").padEnd(6, "0")\n}\n\nconst dateDeLaDotation'])
    echoue(() => expect(derivee.compteAmortissement('218300')).toBe(compteAmortissement('218300')))
    // Et le registre le voit : une dotation écrite sur le bon compte n'y serait plus conforme.
    echoue(() => memeRegistre(derivee))
  })

  // Le défaut corrigé le 09/10/2026 : `28` et les chiffres 2 à 5 du compte du bien. Il ne se voit que sur un sixième
  // chiffre significatif — les comptes des natures communes finissent tous par un zéro.
  it('attrape le sixième chiffre tronqué', () => {
    const derivee = planter([COMPTE_DE_LA_COPIE, '  return `28${compteImmobilisation.slice(1, 5)}`\n}\n\nconst dateDeLaDotation'])
    expect(derivee.compteAmortissement('218300')).toBe(compteAmortissement('218300'))
    echoue(() => expect(derivee.compteAmortissement('218311')).toBe(compteAmortissement('218311')))
  })

  // `padEnd` complète sans jamais tronquer ; une longueur fixée par `slice` rendrait le défaut par l'autre bout.
  it('attrape un compte complété ET coupé à six chiffres', () => {
    const derivee = planter([COMPTE_DE_LA_COPIE, '  return `28${compteImmobilisation.slice(1)}`.replace(/0+$/, "").padEnd(6, "0").slice(0, 6)\n}\n\nconst dateDeLaDotation'])
    echoue(() => expect(derivee.compteAmortissement('218311')).toBe(compteAmortissement('218311')))
  })

  it('attrape un exercice repris dans les à-nouveaux dont la dotation serait réclamée', () => {
    const derivee = planter(['  if (ouverture && dateDeLaDotation(annee) < ouverture) return 0\n', ''])
    echoue(() => memeRegistre(derivee, 2026, '2026-01-01'))
  })

  it('attrape la dotation de l’exercice en cours réclamée', () => {
    const derivee = planter(['(d.etat !== "a_ecrire" || d.annee < anneeCourante)', '(d.etat !== "a_ecrire" || d.annee <= anneeCourante)'])
    echoue(() => memeRegistre(derivee))
  })

  it('attrape une dotation validée qu’on proposerait de réécrire', () => {
    const derivee = planter(['      else if (presentes.some((e) => e.statut !== "proposee")) etat = "validee"\n', ''])
    echoue(() => memeRegistre(derivee))
  })

  it('attrape une conformité qui tolérerait un centime', () => {
    // Le motif porte la date de la DOTATION : le bloc FORFAIT a la même comparaison au centime, sur la sienne.
    const derivee = planter(['e.date === dateDeLaDotation(annee)\n      && Math.round(e.montant * 100) === Math.round(a.montant * 100))', 'e.date === dateDeLaDotation(annee)\n      && Math.abs(e.montant - a.montant) < 0.05)'])
    echoue(() => memeRegistre(derivee))
  })

  // LA FRONTIÈRE DE VALIDATION : un exercice validé ne réclame plus sa dotation.
  it('attrape une dotation figée réclamée', () => {
    const derivee = planter(['dotations.filter((d) => !d.figee && d.etat !== "ecrite"', 'dotations.filter((d) => d.etat !== "ecrite"'])
    echoue(() => memeRegistre(derivee, 2026, null, '2025-12-31'))
  })

  it('attrape une dotation jamais figée', () => {
    const derivee = planter(['figee: estFigee(dateDeLaDotation(annee), frontiere) })', 'figee: false })'])
    echoue(() => memeRegistre(derivee, 2026, null, '2025-12-31'))
  })

  // LE PLAN CONTINUÉ (EXP58-Q5) : chaque dérive se juge sur la batterie des biens repris et sur le registre repris.
  const memesDotationsReprises = (copie: Copie) => {
    for (const b of BIENS_REPRIS) {
      for (const annee of anneesDuBien(b)) expect(copie.dotationDeLExercice(b, annee), `${b.id} ${annee}`).toBe(dotationDeLExercice(b, annee))
    }
  }
  const memeRegistreRepris = (copie: Copie) => {
    const attendu = dotationsDuRegistre(REGISTRE_REPRIS, NATURES, ECRITURES_REPRISES, '2025-01-01', 2026, null, plan, SORTIES_ABSENTES)
    expect(etats(copie.dotationsDuRegistre(REGISTRE_REPRIS, NATURES, ECRITURES_REPRISES, '2025-01-01', 2026, null, plan, SORTIES_ABSENTES))).toEqual(etats(attendu))
  }

  it('attrape un cumul repris ignoré, le plan recalculé depuis la mise en service', () => {
    const derivee = planter(['  if (bien.cumul_repris == null || bien.cumul_repris_au == null) return null\n', '  return null\n'])
    echoue(() => memesDotationsReprises(derivee))
    echoue(() => memeRegistreRepris(derivee))
    // Le calcul d'hier, lui, ne bouge pas : la dérive ne se voit que sur un bien qui porte un cumul.
    memesDotations(derivee)
  })

  it('attrape un plan continué qui repartirait du jour même du cumul', () => {
    const derivee = planter(['  const debut = Math.max(rangDuCumul + 1, service)', '  const debut = Math.max(rangDuCumul, service)'])
    echoue(() => memesDotationsReprises(derivee))
  })

  it('attrape une valeur nette restante répartie sur toute la durée, et non sur ce qui en reste', () => {
    const derivee = planter(['  const restants = Math.max(service + 360 * bien.duree_annees - debut, 1)', '  const restants = Math.max(360 * bien.duree_annees, 1)'])
    echoue(() => memesDotationsReprises(derivee))
  })

  it('attrape un cumul continué arrondi vers le bas au lieu du demi-centime vers le haut', () => {
    const derivee = planter(['* joursApres + BigInt(restants)) / (2n * BigInt(restants))', '* joursApres) / (2n * BigInt(restants))'])
    echoue(() => memesDotationsReprises(derivee))
  })

  it('attrape les années d’avant le cumul qu’on ne répartirait plus', () => {
    const derivee = planter(['    return (2n * repris.centimes * joursAvant + BigInt(enService)) / (2n * BigInt(enService))', '    return 0n'])
    echoue(() => memesDotationsReprises(derivee))
  })

  // LE DRAPEAU ET LA LECTURE : sous chacun de ses deux états, la branche qui part.
  const sourcePlantee = (...remplacements: [string, string][]) => {
    let source = sourceDeployee()
    for (const [avant, apres] of remplacements) {
      expect(source.split(avant).length - 1, `motif à planter introuvable ou ambigu : ${avant}`).toBe(1)
      source = source.replace(avant, apres)
    }
    return source
  }
  const lectureAttendue = (lire: (prevu: boolean) => LectureNotee) => {
    expect(lire(false).colonnes).toBe(COLONNES_D_HIER)
    expect(lire(true).colonnes).toBe(`${COLONNES_D_HIER}, cumul_repris, cumul_repris_au`)
  }

  it('attrape la constante de la copie qui ne suit plus celle de src/lib', () => {
    const actuelle = /^const CUMUL_REPRIS_PREVU = (true|false)$/m.exec(sourceDeployee())![0]
    const inverse = actuelle.endsWith('true') ? 'const CUMUL_REPRIS_PREVU = false' : 'const CUMUL_REPRIS_PREVU = true'
    echoue(() => expect(extraire(sourcePlantee([actuelle, inverse]), plan).CUMUL_REPRIS_PREVU).toBe(CUMUL_REPRIS_PREVU))
  })

  it('attrape la lecture levée qui ne demanderait pas le cumul repris', () => {
    const source = sourcePlantee([`select("${COLONNES_D_HIER}, cumul_repris, cumul_repris_au", `, `select("${COLONNES_D_HIER}", `])
    echoue(() => lectureAttendue(lectureDuRegistre(source)))
  })

  it('attrape la lecture baissée qui demanderait déjà les colonnes neuves', () => {
    const source = sourcePlantee([`: admin.from("immobilisations").select("${COLONNES_D_HIER}", `, `: admin.from("immobilisations").select("${COLONNES_D_HIER}, cumul_repris", `])
    echoue(() => lectureAttendue(lectureDuRegistre(source)))
  })

  it('attrape la lecture aux branches inversées', () => {
    const source = sourcePlantee(['        CUMUL_REPRIS_PREVU\n          ? admin.from("immobilisations")', '        !CUMUL_REPRIS_PREVU\n          ? admin.from("immobilisations")'])
    echoue(() => lectureAttendue(lectureDuRegistre(source)))
  })

  it('attrape une dotation écrite hors des exercices du calcul, qu’on ne verrait plus', () => {
    const derivee = planter(['    for (const e of sesEcritures) annees.add(Number(e.date.slice(0, 4)))\n', ''])
    echoue(() => memeRegistre(derivee))
  })

  // LES SORTIES DU REGISTRE (SORTIE5) : chaque dérive se juge sur le registre dont des biens sortent ; le calcul d'hier, sur le
  // registre sans sortie, ne la voit pas — elle ne se voit que sur un bien sorti.
  const memeRegistreSorti = (copie: Copie) => {
    for (const anneeCourante of [2026, 2027]) {
      const attendu = dotationsDuRegistre(REGISTRE_SORTI, NATURES, ECRITURES_SORTIES, null, anneeCourante, null, plan, LUES)
      expect(etats(copie.dotationsDuRegistre(REGISTRE_SORTI, NATURES, ECRITURES_SORTIES, null, anneeCourante, null, plan, LUES_PAR_LA_COPIE)))
        .toEqual(etats(attendu))
    }
  }
  const echoueEnAttente = async (f: () => Promise<void>) => {
    let erreur: unknown = null
    try { await f() } catch (e) { erreur = e }
    expect((erreur as Error | null)?.name, `la dérive n'a pas fait échouer une assertion : ${String(erreur)}`).toBe('AssertionError')
    expect(String(erreur), 'un motif introuvable n’est pas une dérive attrapée').not.toMatch(/motif à planter introuvable|introuvable ou ambigu/)
  }

  it('attrape la dotation du 31 décembre de l’année de la sortie qu’on compterait encore', () => {
    const derivee = planter(['  if (dateSortie != null && annee >= Number(dateSortie.slice(0, 4))) return 0', '  if (dateSortie != null && annee > Number(dateSortie.slice(0, 4))) return 0'])
    echoue(() => memeRegistreSorti(derivee))
    memeRegistre(derivee)
  })

  it('attrape des sorties lues que les dotations ignoreraient', () => {
    const derivee = planter([
      '      const montant = dotationAEcrireAvecSortie(bien, annee, ouverture, sortieParBien.get(bien.id) ?? null)',
      '      const montant = dotationAEcrire(bien, annee, ouverture)',
    ])
    echoue(() => memeRegistreSorti(derivee))
    memeRegistre(derivee)
  })

  it('attrape la constante des sorties de la copie qui ne suivrait plus celle de src/lib', () => {
    const actuelle = /^const ECRITURES_DES_SORTIES_PREVUES = (true|false)$/m.exec(sourceDeployee())![0]
    const inverse = actuelle.endsWith('true') ? 'const ECRITURES_DES_SORTIES_PREVUES = false' : 'const ECRITURES_DES_SORTIES_PREVUES = true'
    echoue(() => expect(planter([actuelle, inverse]).ECRITURES_DES_SORTIES_PREVUES).toBe(ECRITURES_DES_SORTIES_PREVUES))
  })

  it('attrape la lecture des sorties aux branches inversées', async () => {
    const source = sourcePlantee(['  if (!ECRITURES_DES_SORTIES_PREVUES) return { sorties: SORTIES_ABSENTES }', '  if (ECRITURES_DES_SORTIES_PREVUES) return { sorties: SORTIES_ABSENTES }'])
    await echoueEnAttente(() => lectureAttendueDesSorties((levee) => lectureDesSorties(source, levee)))
  })

  it('attrape la lecture des sorties qui demanderait aussi leur prix, ou plus le dossier', async () => {
    const prix = sourcePlantee(['.select("immobilisation_id, dossier_id, date_sortie", ', '.select("immobilisation_id, dossier_id, date_sortie, prix", '])
    await echoueEnAttente(() => lectureAttendueDesSorties((levee) => lectureDesSorties(prix, levee)))
    const sansDossier = sourcePlantee(['      .eq("dossier_id", dossierId).order("id").range(debut, fin))\n  if (!lus.complete) return { motif: lus.motif ?? "lecture incomplète" }\n  if (lus.lignes.some((l) => l.dossier_id !== dossierId)) return { motif: "une ligne rendue n\'est pas de ce dossier" }\n  if (lus.lignes.some((l) => typeof l.immobilisation_id',
      '      .order("id").range(debut, fin))\n  if (!lus.complete) return { motif: lus.motif ?? "lecture incomplète" }\n  if (lus.lignes.some((l) => l.dossier_id !== dossierId)) return { motif: "une ligne rendue n\'est pas de ce dossier" }\n  if (lus.lignes.some((l) => typeof l.immobilisation_id'])
    await echoueEnAttente(() => lectureAttendueDesSorties((levee) => lectureDesSorties(sansDossier, levee)))
  })

  it('attrape une sortie d’un autre dossier qu’on garderait', async () => {
    const source = sourcePlantee(['  if (lus.lignes.some((l) => l.dossier_id !== dossierId)) return { motif: "une ligne rendue n\'est pas de ce dossier" }\n  if (lus.lignes.some((l) => typeof l.immobilisation_id', '  if (lus.lignes.some((l) => typeof l.immobilisation_id'])
    await echoueEnAttente(async () => {
      expect(await lectureDesSorties(source, true)(fauxAppelant([{ ...LUE, dossier_id: 'autre' }]).client, D)).toEqual({ motif: expect.any(String) })
    })
  })
})

// LE BIEN OUBLIÉ À LA REPRISE, INSCRIT APRÈS LA VALIDATION (BIENREPRIS2-Q1 (B), la préparée n° 142). Le cas de son essai : 6 000 €,
// cinq ans depuis le 01/07/2022, un dossier ouvert le 01/01/2025, inscrit après la validation de 2025 avec 3 600 € de cumul au
// 31/12/2025. Levés des deux côtés, aucune dotation de 2025 (dans le cumul), 1 600 € en 2026, 800 € en 2027 ; baissés, le calcul
// d'hier : 1 028,57 € répartis sur 2025. La copie se joue sous chaque état, sa constante remplacée dans le texte extrait.
describe.each(PLANS_DES_GARDES)('agent-comptable / bloc AMORTISSEMENT : le bien oublié à la reprise, sous le %s', (_plan, plan) => {
  const OUBLIE: Immobilisation = {
    id: 'oublie', dossier_id: 'd', piece_id: null, nature_id: 'n-info', libelle: 'Bien oublié', valeur: 6000,
    date_acquisition: '2022-07-01', date_mise_en_service: '2022-07-01', duree_annees: 5, created_at: '2026-01-05T10:00:00Z',
    cumul_repris: 3600, cumul_repris_au: '2025-12-31',
  }
  const LIGNE = /^const BIEN_REPRIS_APRES_LA_VALIDATION_PREVU = (true|false)$/m
  const copieSous = (leve: boolean, ...remplacements: [string, string][]) => {
    let source = sourceDeployee()
    for (const [avant, apres] of remplacements) {
      expect(source.split(avant).length - 1, `motif à planter introuvable ou ambigu : ${avant}`).toBe(1)
      source = source.replace(avant, apres)
    }
    return entreesSous(extraire(source.replace(LIGNE, `const BIEN_REPRIS_APRES_LA_VALIDATION_PREVU = ${leve}`), plan), plan)
  }
  const { dotationAEcrire, dotationsDuRegistre, dotationsEnDefaut } = entreesSous(lib_amortissements, plan)
  const memesDotations = (copie: Copie, leve: boolean) => {
    drapeau.leve = leve
    try {
      for (const annee of [2024, 2025, 2026, 2027, 2028]) {
        expect(copie.dotationAEcrire(OUBLIE, annee, '2025-01-01'), `${annee}`).toBe(dotationAEcrire(OUBLIE, annee, '2025-01-01'))
      }
      for (const anneeCourante of [2026, 2027]) {
        const attendu = dotationsDuRegistre([OUBLIE], NATURES, [], '2025-01-01', anneeCourante, '2025-12-31', plan, SORTIES_ABSENTES)
        const rendu = copie.dotationsDuRegistre([OUBLIE], NATURES, [], '2025-01-01', anneeCourante, '2025-12-31', plan, SORTIES_ABSENTES)
        expect(etats(rendu), `${anneeCourante}`).toEqual(etats(attendu))
        expect(etats(copie.dotationsEnDefaut(rendu, anneeCourante))).toEqual(etats(dotationsEnDefaut(attendu, anneeCourante)))
      }
    } finally { drapeau.leve = drapeau.reel! }
  }
  const echoue = (f: () => void) => {
    let erreur: unknown = null
    try { f() } catch (e) { erreur = e }
    expect((erreur as Error | null)?.name, `la dérive n'a pas fait échouer une assertion : ${String(erreur)}`).toBe('AssertionError')
    expect(String(erreur), 'un motif introuvable n’est pas une dérive attrapée').not.toMatch(/motif à planter introuvable|introuvable ou ambigu/)
  }

  it('redit le drapeau de src/lib, une seule fois, et baissé comme lui', () => {
    expect([...sourceDeployee().matchAll(new RegExp(LIGNE.source, 'gm'))].length, 'la constante de l’assistant').toBe(1)
    expect(drapeau.reel).toBe(false)
    expect(BIEN_REPRIS_APRES_LA_VALIDATION_PREVU).toBe(false)
    expect(extraire(sourceDeployee(), plan).BIEN_REPRIS_APRES_LA_VALIDATION_PREVU).toBe(drapeau.reel)
  })

  it('rend les mêmes dotations que src/lib dans les deux états, aux chiffres de l’essai de la n° 142', () => {
    memesDotations(copieSous(false), false)
    memesDotations(copieSous(true), true)
    const montants = (copie: Copie) => [2025, 2026, 2027].map((a) => copie.dotationAEcrire(OUBLIE, a, '2025-01-01'))
    expect(montants(copieSous(false))).toEqual([1028.57, 1600, 800])
    expect(montants(copieSous(true))).toEqual([0, 1600, 800])
    // Levé, le registre ne réclame rien de 2025, couvert par le cumul : seules 2026 et 2027 restent à écrire.
    const rendu = copieSous(true).dotationsDuRegistre([OUBLIE], NATURES, [], '2025-01-01', 2027, '2025-12-31', plan, SORTIES_ABSENTES)
    expect(rendu.map((d) => [d.annee, d.montant, d.etat])).toEqual([[2026, 1600, 'a_ecrire'], [2027, 800, 'a_ecrire']])
  })

  it('attrape la constante de la copie qui ne suivrait plus celle de src/lib', () => {
    echoue(() => memesDotations(copieSous(true), false))
    echoue(() => memesDotations(copieSous(false), true))
  })

  it('attrape l’exercice du jour du cumul qu’on compterait encore', () => {
    echoue(() => memesDotations(copieSous(true, ['&& dateDeLaDotation(annee) <= bien.cumul_repris_au!', '&& dateDeLaDotation(annee) < bien.cumul_repris_au!']), true))
  })

  it('attrape la règle qu’on ne lirait pas, ou qu’on lirait sans le drapeau', () => {
    echoue(() => memesDotations(copieSous(true, ['  if (dotationDansLeCumulRepris(bien, annee)) return 0\n', '']), true))
    echoue(() => memesDotations(copieSous(false, ['  return BIEN_REPRIS_APRES_LA_VALIDATION_PREVU && cumulReprisDuBien(bien) !== null', '  return cumulReprisDuBien(bien) !== null']), false))
  })
})
