import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { modeleDuDossier, type ModeleDuDossier } from './engagement'
import {
  PLAN_DECALE, PLAN_PAR_DEFAUT, PREFIXES_DECALES, ROLES_COMPTABLES, planDeLaReponse, type LectureDuPlan, type PlanComptable,
} from './planComptable'
import type { ModeComptable } from './types'
import { LIBELLES_PAR_DEFAUT, planLuDe } from '../test/modeles'
import { ROLES_DU_CHANGE } from './rolesDuChange'
import { ROLES_DE_LA_SORTIE } from './rolesDeLaSortie'
import { autresImpotsAuDefaut, changeAuDefaut, sortieAuDefaut } from '../test/rolesDeLaBase'
import { ROLE_AUTRES_IMPOTS } from './autresImpotsDesCotisations'

// Le drapeau du change (ligne 31, lib/rolesDuChange.ts), joué par un accesseur : sans demande, l'état réel.
const drapeauDuChange = vi.hoisted(() => ({ leve: undefined as boolean | undefined }))
vi.mock('./rolesDuChange', async (original) => {
  const vrai = await original<typeof import('./rolesDuChange')>()
  return { ...vrai, get ECARTS_DE_REGLEMENT_PREVUS() { return drapeauDuChange.leve ?? vrai.ECARTS_DE_REGLEMENT_PREVUS } }
})
// Celui des écritures de la sortie d'une immobilisation (SORTIE3, lib/rolesDeLaSortie.ts), de même.
const drapeauDesSorties = vi.hoisted(() => ({ leve: undefined as boolean | undefined }))
vi.mock('./rolesDeLaSortie', async (original) => {
  const vrai = await original<typeof import('./rolesDeLaSortie')>()
  return { ...vrai, get ECRITURES_DES_SORTIES_PREVUES() { return drapeauDesSorties.leve ?? vrai.ECRITURES_DES_SORTIES_PREVUES } }
})
afterEach(() => { drapeauDuChange.leve = undefined; drapeauDesSorties.leve = undefined })

// L'ASSISTANT LIT LE PLAN DU DOSSIER (ligne 43, étape PC3b). `agent-comptable` est auto-portée : elle recopie entre les
// bornes `── DÉBUT/FIN PLAN DU DOSSIER` le catalogue des rôles (la clé, les racines, le rôle de tiers — jamais un compte
// par défaut), `planDeLaReponse` et `modeleDuDossier` avec son refus. Ce test extrait le bloc, le transpile, l'exécute, et
// le compare à src/lib/planComptable.ts et src/lib/engagement.ts sur une batterie de réponses de `plan_du_dossier` — juste,
// décalée, refusée, illisible, incomplète, d'un compte hors de son rôle, d'un préfixe faux — et de dirigeants.
//
// CE QU'UNE DÉRIVE COÛTERAIT : l'assistant répondrait sur un plan que la page refuse (un compte deviné), ou se fermerait sur
// un plan que la page lit. Des dérives plantées dans la vraie source prouvent que la garde sait encore échouer.

interface Copie {
  ROLES_DU_PLAN: readonly { role: string; racines: readonly string[]; deTiers: boolean }[]
  ROLES_DU_CHANGE: readonly { role: string; racines: readonly string[] }[]
  ROLES_DE_LA_SORTIE: readonly { role: string; racines: readonly string[] }[]
  planDeLaReponse: (r: { data: unknown; error: unknown }) => LectureDuPlan
  modeleDuDossier: (d: { mode_comptable: ModeComptable; compte_notes_de_frais: string }, planLu: LectureDuPlan) => ModeleDuDossier
}

function sourceDeployee(): string {
  return readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')
}

// La constante du change de l'assistant (ligne 31) : déclarée en tête du bloc copié de src/lib/ecritures.ts, hors des bornes
// de ce bloc-ci, qui la lit. Une ligne exactement, `true` ou `false`.
const LIGNE_DU_CHANGE = /^const ECARTS_DE_REGLEMENT_PREVUS = (true|false)$/gm
function constanteDuChange(source: string): boolean {
  const trouvees = [...source.matchAll(LIGNE_DU_CHANGE)]
  expect(trouvees.length, 'la constante `ECARTS_DE_REGLEMENT_PREVUS` de l’assistant est introuvable, ambiguë ou d’une autre forme').toBe(1)
  return trouvees[0][1] === 'true'
}

// La constante de la part « autres impôts » de l'assistant (EXP58-Q6) : déclarée en tête du bloc COTISATION, hors des bornes
// de ce bloc-ci, qui la lit aussi. Une ligne exactement, `true` ou `false`.
const LIGNE_DES_AUTRES_IMPOTS = /^const AUTRES_IMPOTS_DES_COTISATIONS_PREVUS = (true|false)$/gm
function constanteDesAutresImpots(source: string): boolean {
  const trouvees = [...source.matchAll(LIGNE_DES_AUTRES_IMPOTS)]
  expect(trouvees.length, 'la constante `AUTRES_IMPOTS_DES_COTISATIONS_PREVUS` de l’assistant est introuvable, ambiguë ou d’une autre forme').toBe(1)
  return trouvees[0][1] === 'true'
}

// La constante des écritures des sorties de l'assistant (SORTIE3) : déclarée en tête du bloc AMORTISSEMENT, hors des bornes de ce
// bloc-ci, qui la lit depuis le 07/12/2026 (les trois rôles de la sortie d'une immobilisation). Une ligne exactement.
const LIGNE_DES_SORTIES = /^const ECRITURES_DES_SORTIES_PREVUES = (true|false)$/gm
function constanteDesSorties(source: string): boolean {
  const trouvees = [...source.matchAll(LIGNE_DES_SORTIES)]
  expect(trouvees.length, 'la constante `ECRITURES_DES_SORTIES_PREVUES` de l’assistant est introuvable, ambiguë ou d’une autre forme').toBe(1)
  return trouvees[0][1] === 'true'
}

/** Le bloc, les constantes du change, des autres impôts et des sorties de la source jointes en tête — ou réécrites dans l'état
 *  demandé. */
function extraire(
  source: string, change: boolean = constanteDuChange(source), autresImpots: boolean = constanteDesAutresImpots(source),
  sorties: boolean = constanteDesSorties(source),
): Copie {
  const debut = source.indexOf('// ── DÉBUT PLAN DU DOSSIER')
  const fin = source.indexOf('// ── FIN PLAN DU DOSSIER')
  expect(debut, 'bornes du bloc PLAN DU DOSSIER introuvables — garde-fou à remettre à jour').toBeGreaterThan(-1)
  expect(fin).toBeGreaterThan(debut)
  const bloc = `const ECARTS_DE_REGLEMENT_PREVUS = ${change}\nconst AUTRES_IMPOTS_DES_COTISATIONS_PREVUS = ${autresImpots}\n`
    + `const ECRITURES_DES_SORTIES_PREVUES = ${sorties}\n${source.slice(debut, fin)}`
  const js = ts.transpileModule(bloc, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return new Function(`${js}\nreturn { ROLES_DU_PLAN, ROLES_DU_CHANGE, ROLES_DE_LA_SORTIE, planDeLaReponse, modeleDuDossier }`)() as Copie
}

const deployee = extraire(sourceDeployee())

/** La réponse de `plan_du_dossier` pour un plan : une ligne par rôle du catalogue, dans son ordre, comme la base la rend —
 *  et, depuis la migration `autres_impots_des_cotisations` (19/11/2026, EXP58-Q6), le rôle des autres impôts, à son défaut ;
 *  depuis `ecritures_des_sorties` (n° 30, 07/12/2026), les trois rôles de la sortie d'une immobilisation, à leur défaut. */
function reponse(plan: PlanComptable, prefixes: Readonly<Record<string, string>>): { data: unknown; error: unknown } {
  return {
    data: [
      ...ROLES_COMPTABLES.map((r) => ({
        role: r.role, compte: plan[r.role], libelle: r.libelleDefaut,
        prefixe_auxiliaire: r.prefixeAuxiliaireDefaut === null ? null : prefixes[r.role], origine: 'application',
      })),
      { role: ROLE_AUTRES_IMPOTS.role, compte: ROLE_AUTRES_IMPOTS.compteDefaut, libelle: ROLE_AUTRES_IMPOTS.libelleDefaut, prefixe_auxiliaire: null, origine: 'application' },
      ...ROLES_DE_LA_SORTIE.map((r) => ({ role: r.role, compte: r.compteDefaut, libelle: r.libelleDefaut, prefixe_auxiliaire: null, origine: 'application' })),
    ],
    error: null,
  }
}
const PREFIXES_DU_CATALOGUE = Object.fromEntries(ROLES_COMPTABLES.flatMap((r) => (r.prefixeAuxiliaireDefaut ? [[r.role, r.prefixeAuxiliaireDefaut]] : [])))
/** La même, avec les deux rôles du change à leur défaut : ce que la base rend depuis `ecarts_de_reglement` (12/11/2026). */
function reponseDeLaBase(plan: PlanComptable, prefixes: Readonly<Record<string, string>>): { data: unknown; error: unknown } {
  return { data: [...(reponse(plan, prefixes).data as unknown[]), ...ROLES_DU_CHANGE.map((r) => ({
    role: r.role, compte: r.compteDefaut, libelle: r.libelleDefaut, prefixe_auxiliaire: null, origine: 'application',
  }))], error: null }
}
/** Le plan que la lecture rend : le drapeau du change levé, ses deux comptes en plus ; celui des autres impôts levé, le sien. */
const avecLeChange = (plan: PlanComptable): PlanComptable => ({ ...plan, ...changeAuDefaut(), ...autresImpotsAuDefaut(), ...sortieAuDefaut() })
const SANS_CHANGE = reponse(PLAN_PAR_DEFAUT, PREFIXES_DU_CATALOGUE)
const JUSTE = reponseDeLaBase(PLAN_PAR_DEFAUT, PREFIXES_DU_CATALOGUE)
const DECALEE = reponseDeLaBase(PLAN_DECALE, PREFIXES_DECALES)
const lignes = (r: { data: unknown }) => r.data as Record<string, unknown>[]
const avec = (r: { data: unknown }, f: (l: Record<string, unknown>[]) => unknown[]) => ({ data: f(lignes(r).map((l) => ({ ...l }))), error: null })
const changer = (role: string, champs: Record<string, unknown>) => (ls: Record<string, unknown>[]) =>
  ls.map((l) => (l.role === role ? { ...l, ...champs } : l))

const REPONSES: [string, { data: unknown; error: unknown }][] = [
  ['le plan par défaut', JUSTE],
  ['le plan décalé', DECALEE],
  ['un refus de la base', { data: null, error: { code: '42501', message: 'Accès refusé à ce dossier.' } }],
  ['un refus sans message', { data: null, error: { code: '42501' } }],
  ['une réponse qui n’est pas une liste', { data: { role: 'banque' }, error: null }],
  ['une réponse vide', { data: [], error: null }],
  ['une ligne nulle', avec(JUSTE, (ls) => [...ls, null])],
  ['un rôle sans compte', avec(JUSTE, changer('banque', { compte: null }))],
  ['un rôle absent', avec(JUSTE, (ls) => ls.filter((l) => l.role !== 'caisse'))],
  ['un rôle deux fois', avec(JUSTE, (ls) => [...ls, { ...ls[0] }])],
  ['un compte de cinq chiffres', avec(JUSTE, changer('banque', { compte: '51210' }))],
  ['un compte hors des racines du rôle', avec(JUSTE, changer('banque', { compte: '445660' }))],
  ['un compte sous la seconde racine de son rôle', avec(JUSTE, changer('ventes_de_biens', { compte: '701000' }))],
  ['un libellé absent de la ligne', avec(JUSTE, (ls) => ls.map((l) => (l.role === 'clients' ? { role: l.role, compte: l.compte, prefixe_auxiliaire: 'C' } : l)))],
  ['un libellé qui n’est pas un texte', avec(JUSTE, changer('clients', { libelle: 3 }))],
  ['un rôle de tiers sans préfixe', avec(JUSTE, changer('fournisseurs', { prefixe_auxiliaire: null }))],
  ['un préfixe sur un rôle qui n’est pas de tiers', avec(JUSTE, changer('banque', { prefixe_auxiliaire: 'B' }))],
  ['un préfixe en minuscules', avec(JUSTE, changer('clients', { prefixe_auxiliaire: 'c' }))],
  ['deux rôles de tiers au même préfixe', avec(JUSTE, changer('clients', { prefixe_auxiliaire: 'F' }))],
  ['un rôle que l’application ignore', avec(JUSTE, (ls) => [...ls, { role: 'nouveau_role', compte: '999999', libelle: null, prefixe_auxiliaire: null, origine: 'application' }])],
  ['un libellé réglé par le dossier', avec(JUSTE, changer('banque', { libelle: 'Banque populaire' }))],
]

// Ce que la copie rend d'une réponse : la lecture de src/lib, sauf le motif d'un refus de la base, sous son code seul (la règle
// du lot 4, 25/12/2026 : le motif part dans la réponse de la fonction, jamais le message de la base).
function parLaFonction(r: { data: unknown; error: unknown }): ReturnType<typeof planDeLaReponse> {
  const attendu = planDeLaReponse(r)
  if (!r.error) return attendu
  const code = (r.error as { code?: unknown }).code
  return { ...attendu, motif: `plan comptable refusé : ${typeof code === 'string' ? `code ${code}` : 'raison inconnue'}` } as ReturnType<typeof planDeLaReponse>
}

describe('agent-comptable / bloc PLAN DU DOSSIER (copie déployée)', () => {
  it('n’est pas la fonction de src/lib elle-même', () => {
    expect(deployee.planDeLaReponse).not.toBe(planDeLaReponse)
    expect(deployee.modeleDuDossier).not.toBe(modeleDuDossier)
  })

  it('tient le catalogue des rôles de src/lib : chaque rôle, dans l’ordre, ses racines, et s’il est de tiers — sans compte par défaut', () => {
    expect(deployee.ROLES_DU_PLAN.map((r) => ({ ...r, racines: [...r.racines] })))
      .toEqual(ROLES_COMPTABLES.map((r) => ({ role: r.role, racines: [...r.racines], deTiers: r.prefixeAuxiliaireDefaut !== null })))
    expect(JSON.stringify(deployee.ROLES_DU_PLAN)).not.toMatch(/\d{6}/)
  })

  it('lit chaque réponse comme src/lib : le même plan, ou le même motif — un refus de la base sous son code seul', () => {
    // Le seul écart de la copie (règle du lot 4, 25/12/2026) : l'écran dit le message de la base (`messageErreur`), la fonction,
    // dont le motif part dans sa réponse, le code seul — jamais le message.
    for (const [nom, r] of REPONSES) expect(deployee.planDeLaReponse(r), nom).toEqual(parLaFonction(r))
    expect(deployee.planDeLaReponse(REPONSES[2][1]).motif).toBe('plan comptable refusé : code 42501')
    expect(JSON.stringify(REPONSES.map(([, r]) => deployee.planDeLaReponse(r)))).not.toContain('Accès refusé à ce dossier.')
  })

  it('la batterie exerce bien ce qui décide : deux plans lus, et un motif par réponse fautive', () => {
    const lus = REPONSES.map(([, r]) => planDeLaReponse(r))
    expect(lus.filter((l) => l.plan !== null).length).toBe(5)
    expect(planDeLaReponse(DECALEE).plan).toEqual(avecLeChange(PLAN_DECALE))
    expect(lus.filter((l) => l.motif !== null).length).toBe(REPONSES.length - 5)
    // Treize motifs distincts : « illisible » nu en couvre plusieurs (une liste qui n'en est pas une, une ligne nulle…).
    expect(new Set(lus.flatMap((l) => (l.motif === null ? [] : [l.motif]))).size).toBe(13)
  })

  it('juge le compte du dirigeant comme src/lib, sous chaque plan, dans chaque modèle', () => {
    for (const plan of [PLAN_PAR_DEFAUT, PLAN_DECALE]) {
      const lu = plan === PLAN_PAR_DEFAUT ? planDeLaReponse(JUSTE) : planDeLaReponse(DECALEE)
      expect(lu.plan).toEqual(avecLeChange(plan))
      for (const mode of ['tresorerie', 'engagement'] as const) {
        for (const compte of [plan.associe, plan.exploitant, plan.autres_debiteurs_crediteurs, plan.banque, '455000', '108000', '467000']) {
          const dossier = { mode_comptable: mode, compte_notes_de_frais: compte }
          const attendu = modeleDuDossier(dossier, lu.plan === null ? planLuDe(plan) : lu)
          expect(deployee.modeleDuDossier(dossier, lu), `${mode}, ${compte}`).toEqual(attendu)
        }
      }
    }
    // La batterie voit un refus et un modèle sous chaque plan.
    const refus = modeleDuDossier({ mode_comptable: 'engagement', compte_notes_de_frais: '455000' }, planLuDe(PLAN_DECALE))
    expect(refus.refus).toContain('(455000)')
    expect(modeleDuDossier({ mode_comptable: 'engagement', compte_notes_de_frais: PLAN_DECALE.associe }, planLuDe(PLAN_DECALE)).modele?.libelles)
      .toEqual(LIBELLES_PAR_DEFAUT)
  })
})

describe('le garde-fou du bloc PLAN DU DOSSIER sait encore échouer', () => {
  // Le contrôle de l'ancre est SOUPLE (`expect.soft`) : levé dans la fermeture d'`echoue`, il passait pour la dérive
  // attrapée — son message dit « expected » —, et une ancre disparue ne faisait rougir aucun test (relecture adverse du
  // 27/11/2026). Souple, il met le test en faute sans lever.
  function planter(avant: string, apres: string): Copie {
    const source = sourceDeployee()
    expect.soft(source.split(avant).length - 1, `motif à planter introuvable ou ambigu : ${avant}`).toBe(1)
    return extraire(source.replace(avant, apres))
  }
  const memesLectures = (copie: Copie) => {
    for (const [nom, r] of REPONSES) expect(copie.planDeLaReponse(r), nom).toEqual(parLaFonction(r))
  }
  const memesModeles = (copie: Copie) => {
    for (const r of [JUSTE, DECALEE]) {
      const lu = planDeLaReponse(r)
      for (const compte of ['455000', '455100', '108000', '512000']) {
        const dossier = { mode_comptable: 'engagement' as const, compte_notes_de_frais: compte }
        expect(copie.modeleDuDossier(dossier, lu)).toEqual(modeleDuDossier(dossier, lu as Exclude<LectureDuPlan, { plan: null }>))
      }
    }
  }
  // Une dérive doit faire échouer une ASSERTION de la comparaison, jamais une erreur d'exécution ni le contrôle d'une ancre.
  const echoue = (f: () => void) => {
    let erreur: unknown = null
    try { f() } catch (e) { erreur = e }
    expect((erreur as Error | null)?.name, `la dérive n'a pas fait échouer une assertion : ${String(erreur)}`).toBe('AssertionError')
    expect(String(erreur), 'un motif introuvable n’est pas une dérive attrapée').not.toMatch(/motif à planter introuvable|introuvable ou ambigu/)
  }

  it('attrape un rôle oublié du catalogue', () => {
    echoue(() => memesLectures(planter('  { role: "caisse", racines: ["53"], deTiers: false },\n', '')))
  })

  it('attrape une racine mal recopiée', () => {
    echoue(() => memesLectures(planter('{ role: "ventes_de_biens", racines: ["701", "707"]', '{ role: "ventes_de_biens", racines: ["707"]')))
  })

  it('attrape un rôle de tiers qui ne l’est plus', () => {
    echoue(() => memesLectures(planter('const ROLES_DE_TIERS: readonly RoleDeTiers[] = ["fournisseurs", "fournisseurs_immobilisations", "clients"]',
      'const ROLES_DE_TIERS: readonly RoleDeTiers[] = ["fournisseurs", "clients"]')))
  })

  it('attrape une lecture qui admet un rôle deux fois', () => {
    echoue(() => memesLectures(planter('    if (lus.has(role)) return { plan: null, motif: `plan comptable illisible : le rôle « ${role} » y paraît deux fois` }\n', '')))
  })

  it('attrape une lecture qui ne juge plus la racine du compte', () => {
    echoue(() => memesLectures(planter('if (!FORME_COMPTE_DE_ROLE.test(compte) || !sousUneRacineDuRole(role, compte)) {', 'if (!FORME_COMPTE_DE_ROLE.test(compte)) {')))
  })

  it('attrape une lecture qui admet deux tiers au même préfixe', () => {
    echoue(() => memesLectures(planter('  if (new Set(Object.values(prefixes)).size !== ROLES_DE_TIERS.length) {', '  if (false) {')))
  })

  it('attrape un dirigeant jugé sur deux rôles seulement', () => {
    echoue(() => memesModeles(planter('const ROLES_DU_DIRIGEANT = ["associe", "exploitant", "autres_debiteurs_crediteurs"] as const',
      'const ROLES_DU_DIRIGEANT = ["associe", "exploitant"] as const')))
  })

  it('attrape un modèle qui ne juge plus le compte du dirigeant', () => {
    echoue(() => memesModeles(planter('  if (roleDuDirigeant(plan, dossier.compte_notes_de_frais) === null) {', '  if (false) {')))
  })

  it('et il ne crie PAS au loup sur la copie réellement déployée', () => {
    memesLectures(deployee)
    memesModeles(deployee)
  })
})

// LES DEUX RÔLES DU CHANGE (ligne 31, 31-changeFrais) : la constante de l'assistant suit `ECARTS_DE_REGLEMENT_PREVUS` de
// src/lib/rolesDuChange.ts, et dans CHACUN des deux états — l'application par l'accesseur, la copie par sa constante
// réécrite —, chaque réponse se lit de même, celles qui portent les deux rôles comprises.
describe('agent-comptable / bloc PLAN DU DOSSIER et les deux rôles du change (ligne 31)', () => {
  const avecChange = (pertes: Record<string, unknown> = {}, gains: Record<string, unknown> = {}) => avec(SANS_CHANGE, (ls) => [...ls,
    { role: 'pertes_de_change', compte: '656000', libelle: 'Pertes de change', prefixe_auxiliaire: null, origine: 'application', ...pertes },
    { role: 'gains_de_change', compte: '756000', libelle: 'Gains de change', prefixe_auxiliaire: null, origine: 'application', ...gains }])
  const REPONSES_DU_CHANGE: [string, { data: unknown; error: unknown }][] = [
    ['sans les deux rôles', SANS_CHANGE],
    ['avec les deux rôles, à leur défaut', avecChange()],
    ['sous leurs secondes racines', avecChange({ compte: '666100' }, { compte: '766100' })],
    ['une perte hors de ses racines', avecChange({ compte: '657000' })],
    ['un gain de cinq chiffres', avecChange({}, { compte: '75600' })],
    ['un préfixe sur une perte', avecChange({ prefixe_auxiliaire: 'PC' })],
    ['le gain seul', avec(SANS_CHANGE, (ls) => [...ls, { role: 'gains_de_change', compte: '756000', libelle: null, prefixe_auxiliaire: null, origine: 'application' }])],
    ...REPONSES,
  ]

  it('la constante de l’assistant est dans l’état du drapeau de l’application', async () => {
    const { ECARTS_DE_REGLEMENT_PREVUS } = await import('./rolesDuChange')
    expect(constanteDuChange(sourceDeployee()),
      'la constante `ECARTS_DE_REGLEMENT_PREVUS` de l’assistant et celle de src/lib/rolesDuChange.ts ne sont pas dans le même état : les lever ensemble, puis redéployer l’assistant')
      .toBe(ECARTS_DE_REGLEMENT_PREVUS)
  })

  it('recopie les deux rôles et leurs racines', () => {
    expect(deployee.ROLES_DU_CHANGE.map((r) => ({ role: r.role, racines: [...r.racines] })))
      .toEqual(ROLES_DU_CHANGE.map((r) => ({ role: r.role, racines: [...r.racines] })))
  })

  for (const leve of [false, true]) {
    it(`lit chaque réponse comme src/lib, le drapeau ${leve ? 'levé' : 'baissé'}`, () => {
      drapeauDuChange.leve = leve
      const copie = extraire(sourceDeployee(), leve)
      for (const [nom, r] of REPONSES_DU_CHANGE) expect(copie.planDeLaReponse(r), nom).toEqual(parLaFonction(r))
      // Le témoin : levé, les deux rôles se lisent au plan, et leur absence est un motif ; baissé, ils sont ignorés.
      const lu = planDeLaReponse(avecChange({ compte: '666100' }))
      expect(lu.plan?.pertes_de_change).toBe(leve ? '666100' : undefined)
      expect(planDeLaReponse(SANS_CHANGE).motif === null).toBe(!leve)
    })
  }

  it('attrape une copie qui ne juge plus la racine d’un rôle du change, ou qui ne les exige plus', () => {
    drapeauDuChange.leve = true
    const source = sourceDeployee()
    const racine = '{ role: "pertes_de_change", racines: ["656", "666"] }'
    // Souples comme celui de `planter` : une ancre absente met le test en faute sans lever (derivesPlanteesDansLesFermetures).
    expect.soft(source.split(racine).length - 1).toBe(1)
    const derivee = extraire(source.replace(racine, '{ role: "pertes_de_change", racines: ["65", "666"] }'), true)
    expect(derivee.planDeLaReponse(avecChange({ compte: '657000' }))).not.toEqual(planDeLaReponse(avecChange({ compte: '657000' })))
    const oubli = 'const duChange = ECARTS_DE_REGLEMENT_PREVUS ? ROLES_DU_CHANGE : []'
    expect.soft(source.split(oubli).length - 1).toBe(1)
    const sansExigence = extraire(source.replace(oubli, 'const duChange = ECARTS_DE_REGLEMENT_PREVUS ? [] : []'), true)
    expect(sansExigence.planDeLaReponse(SANS_CHANGE)).not.toEqual(planDeLaReponse(SANS_CHANGE))
  })
})

// LES TROIS RÔLES DE LA SORTIE D'UNE IMMOBILISATION (SORTIE3, la migration n° 30) : la constante de l'assistant suit
// `ECRITURES_DES_SORTIES_PREVUES` de src/lib/rolesDeLaSortie.ts, et dans CHACUN des deux états — l'application par l'accesseur,
// la copie par sa constante réécrite —, chaque réponse se lit de même, celles qui les portent hors de leurs racines comprises.
describe('agent-comptable / bloc PLAN DU DOSSIER et les trois rôles de la sortie d’une immobilisation (SORTIE3)', () => {
  const sansSortie = avec(JUSTE, (ls) => ls.filter((l) => !ROLES_DE_LA_SORTIE.some((r) => r.role === l.role)))
  const REPONSES_DE_LA_SORTIE: [string, { data: unknown; error: unknown }][] = [
    ['avec les trois rôles, à leur défaut', JUSTE],
    ['sans les trois rôles', sansSortie],
    ['sans la créance sur cession', avec(JUSTE, (ls) => ls.filter((l) => l.role !== 'creances_sur_cessions'))],
    ['une valeur cédée hors de sa racine', avec(JUSTE, changer('valeur_des_immobilisations_cedees', { compte: '675000' }))],
    ['un produit de cinq chiffres', avec(JUSTE, changer('produits_des_cessions', { compte: '75700' }))],
    ['une créance sous un sous-compte', avec(JUSTE, changer('creances_sur_cessions', { compte: '462100' }))],
    ['un préfixe sur une créance', avec(JUSTE, changer('creances_sur_cessions', { prefixe_auxiliaire: 'CS' }))],
    ...REPONSES,
  ]

  it('la constante de l’assistant est dans l’état du drapeau de l’application', async () => {
    const { ECRITURES_DES_SORTIES_PREVUES } = await import('./rolesDeLaSortie')
    expect(constanteDesSorties(sourceDeployee()),
      'la constante `ECRITURES_DES_SORTIES_PREVUES` de l’assistant et celle de src/lib/rolesDeLaSortie.ts ne sont pas dans le même état : les lever ensemble, puis redéployer l’assistant')
      .toBe(ECRITURES_DES_SORTIES_PREVUES)
  })

  it('recopie les trois rôles et leurs racines', () => {
    expect(deployee.ROLES_DE_LA_SORTIE.map((r) => ({ role: r.role, racines: [...r.racines] })))
      .toEqual(ROLES_DE_LA_SORTIE.map((r) => ({ role: r.role, racines: [...r.racines] })))
  })

  for (const leve of [false, true]) {
    it(`lit chaque réponse comme src/lib, le drapeau ${leve ? 'levé' : 'baissé'}`, () => {
      drapeauDesSorties.leve = leve
      const copie = extraire(sourceDeployee(), undefined, undefined, leve)
      for (const [nom, r] of REPONSES_DE_LA_SORTIE) expect(copie.planDeLaReponse(r), nom).toEqual(parLaFonction(r))
      // Le témoin : levé, les trois rôles se lisent au plan, et leur absence est un motif ; baissé, ils sont ignorés.
      const lu = planDeLaReponse(avec(JUSTE, changer('creances_sur_cessions', { compte: '462100' })))
      expect(lu.plan?.creances_sur_cessions).toBe(leve ? '462100' : undefined)
      expect(planDeLaReponse(sansSortie).motif === null).toBe(!leve)
    })
  }

  it('attrape une copie qui ne juge plus la racine d’un rôle de la sortie, ou qui ne les exige plus', () => {
    drapeauDesSorties.leve = true
    const source = sourceDeployee()
    const racine = '{ role: "valeur_des_immobilisations_cedees", racines: ["657"] }'
    // Souples comme celui de `planter` : une ancre absente met le test en faute sans lever (derivesPlanteesDansLesFermetures).
    expect.soft(source.split(racine).length - 1).toBe(1)
    const horsRacine = avec(JUSTE, changer('valeur_des_immobilisations_cedees', { compte: '675000' }))
    const derivee = extraire(source.replace(racine, '{ role: "valeur_des_immobilisations_cedees", racines: ["6"] }'), undefined, undefined, true)
    expect(derivee.planDeLaReponse(horsRacine)).not.toEqual(planDeLaReponse(horsRacine))
    const oubli = 'const deLaSortie = ECRITURES_DES_SORTIES_PREVUES ? ROLES_DE_LA_SORTIE : []'
    expect.soft(source.split(oubli).length - 1).toBe(1)
    const sansExigence = extraire(source.replace(oubli, 'const deLaSortie = ECRITURES_DES_SORTIES_PREVUES ? [] : []'), undefined, undefined, true)
    expect(sansExigence.planDeLaReponse(sansSortie)).not.toEqual(planDeLaReponse(sansSortie))
  })
})
