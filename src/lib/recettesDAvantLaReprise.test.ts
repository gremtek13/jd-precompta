import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  anneesDAvantLaReprise, anneesDeLEcran, estGelee, lireLaSaisieDesRecettes, motifDesRecettesDAvantLaReprise,
  RECETTES_D_AVANT_LA_REPRISE_PREVUES, recetteDeLaLigne, recettesAvecCellesDAvantLaReprise, REFUS_SANS_PREMIERE_ANNEE,
  refusDeLAnneeValidee, refusDuGel, refusDuGeste, refusHorsDesDeuxAnnees, type LectureDesRecettesDAvantLaReprise,
  type RecetteDAvantLaReprise,
} from './recettesDAvantLaReprise'
import { conditionsDe151Septies } from './sortieDImmobilisationVue'
import { propositionDe151Septies } from './sortieDImmobilisation'
import { indiceSql } from '../test/schema'

// LES RECETTES D'AVANT LA REPRISE (SORTIE151-Q1 (A)) : la règle du module, confrontée au texte de la préparée n° 68, à son retour, à
// son essai et au tableau du banc des préparées ; le drapeau baissé tant que la migration n'est pas dans l'export. Données FICTIVES.

const RACINE = new URL('../../', import.meta.url).pathname
const NOM = '20261220161700_recettes_d_avant_la_reprise.sql'
const MIGRATION = readFileSync(`${RACINE}supabase/preparees/${NOM}`, 'utf8')
const RETOUR = readFileSync(`${RACINE}supabase/preparees/retour/20261220161800_retour_recettes_d_avant_la_reprise.sql`, 'utf8')
const ESSAI = readFileSync(`${RACINE}supabase/essais/recettesDAvantLaReprise.sql`, 'utf8')
const TABLEAU = JSON.parse(readFileSync(`${RACINE}outils/preparees/tableau.json`, 'utf8')) as {
  ordre_de_la_chaine: string[]; preparees: { no: string; fichier: string; retour: string; essais: string[] }[]
}

/** Le corps de la garde, tel que la base le garde (`prosrc` : le texte entre les dollars), et son empreinte. */
function empreinteDeLaGarde(): string {
  const debut = indiceSql(MIGRATION, 'create function public.garder_recettes_d_avant_la_reprise()')
  expect(debut).toBeGreaterThanOrEqual(0)
  const ouvre = MIGRATION.indexOf('$$', debut) + 2
  const ferme = MIGRATION.indexOf('$$;', ouvre)
  return createHash('md5').update(MIGRATION.slice(ouvre, ferme).replace(/\r/g, ''), 'utf8').digest('hex')
}

/** Un refus de la garde (`raise exception '…'`), ses `%` remplacés dans l'ordre par les valeurs dites. */
function refusDeLaGarde(debut: string, ...valeurs: (string | number)[]): string {
  const m = new RegExp(`raise exception '(${debut.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^']*(?:''[^']*)*)'`).exec(MIGRATION)
  expect(m, debut).not.toBeNull()
  let texte = m![1].replace(/''/g, "'")
  for (const v of valeurs) texte = texte.replace('%', String(v))
  expect(texte).not.toContain('%')
  return texte
}

const ligne = (annee: number, centimes: number, partiel: Partial<RecetteDAvantLaReprise> = {}): RecetteDAvantLaReprise => ({
  id: `r-${annee}`, dossier_id: 'd1', annee, recettes_centimes: centimes, cree_par: null, cree_le: '2026-12-20T10:00:00Z',
  modifiee_le: '2026-12-20T10:00:00Z', ...partiel,
})
const lues = (premiere: number | null, lignes: RecetteDAvantLaReprise[]): Extract<LectureDesRecettesDAvantLaReprise, { etat: 'lues' }> =>
  ({ dossierId: 'd1', etat: 'lues', premiereAnneeTenue: premiere, lignes })

describe('la préparée n° 68 et le drapeau', () => {
  it('le drapeau est baissé tant que la migration n’est pas dans l’export, et la migration n’est qu’à un endroit', () => {
    const exportee = readdirSync(`${RACINE}supabase/schema/`).some((n) => /^\d{14}_recettes_d_avant_la_reprise\.sql$/.test(n))
    expect(exportee).toBe(false)
    expect(RECETTES_D_AVANT_LA_REPRISE_PREVUES).toBe(exportee)
    expect(existsSync(`${RACINE}supabase/preparees/${NOM}`)).toBe(true)
  })

  it('le banc des préparées la porte, son retour et son essai nommés, avant le talon de la chaîne', () => {
    const entree = TABLEAU.preparees.find((p) => p.no === '68')
    expect(entree?.fichier).toBe(NOM)
    expect(entree?.retour).toBe('20261220161800_retour_recettes_d_avant_la_reprise.sql')
    expect(entree?.essais).toContain('recettesDAvantLaReprise')
    // Avant le talon (C7, toujours le dernier) ; la 69 (22/12/2026) se joue entre elles.
    const chaine = TABLEAU.ordre_de_la_chaine
    expect(chaine.at(-1)).toBe('20')
    expect(chaine.indexOf('68')).toBeGreaterThan(-1)
    expect(chaine.indexOf('68')).toBeLessThan(chaine.indexOf('20'))
  })

  it('la garde de fin et le retour vérifient l’empreinte du corps que la migration pose', () => {
    const empreinte = empreinteDeLaGarde()
    expect(MIGRATION).toContain(`is distinct from '${empreinte}' then`)
    expect(RETOUR).toContain(`is distinct from '${empreinte}' then`)
  })

  it('ni suppression ni retrait dans la migration (elle s’applique par l’outil) ; le retour, qui détruit, le dit et se colle', () => {
    expect(MIGRATION.toLowerCase()).not.toMatch(/\bdrop\b|\bdelete\s+from\b|\btruncate\b/)
    expect(MIGRATION).toContain("À APPLIQUER PAR L'OUTIL")
    expect(RETOUR).toContain('À COLLER')
    expect(RETOUR).toContain('drop table public.recettes_d_avant_la_reprise;')
  })

  it('la policy du cabinet seul, `to authenticated` ; la porte en clair, hors de tout bloc ; la restrictive sous condition', () => {
    expect(MIGRATION).toContain('create policy recettes_d_avant_la_reprise_cabinet on public.recettes_d_avant_la_reprise\n'
      + '  for all to authenticated using (public.admin_du_dossier(dossier_id)) with check (public.admin_du_dossier(dossier_id));')
    expect(MIGRATION.match(/create policy/gi)).toHaveLength(2)
    expect(MIGRATION).toMatch(/\ncreate trigger _acces_avant_les_gardes before insert or update on public\.recettes_d_avant_la_reprise\n/i)
    expect(MIGRATION).toContain("if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then")
    expect(MIGRATION).toContain('revoke execute on function public.garder_recettes_d_avant_la_reprise() from public, anon, authenticated;')
  })

  it('l’essai se dit EN ATTENTE sans la migration, et attend les refus mêmes du module', () => {
    expect(ESSAI).toContain("'0. EN ATTENTE de la migration recettes_d_avant_la_reprise (SORTIE151-Q1 (A))'")
    expect(ESSAI).toContain(`'23514 ${refusHorsDesDeuxAnnees(2025)}'`)
    expect(ESSAI).toContain(`'23514 ${refusHorsDesDeuxAnnees(2026)}'`)
    expect(ESSAI).toContain(`'23514 ${REFUS_SANS_PREMIERE_ANNEE.replace(/'/g, "''")}'`)
    expect(ESSAI).toContain(`'23514 ${refusDeLAnneeValidee(2024).replace(/'/g, "''")}'`)
    expect(ESSAI).toContain(`'23514 ${refusDuGel(2022, 'poser')}'`)
    expect(ESSAI).toContain(`'23514 ${refusDuGel(2022, 'corriger')}'`)
    expect(ESSAI).toContain(`'23514 ${refusDuGel(2022, 'retirer')}'`)
    expect(ESSAI).toContain(`'23514 ${refusDuGel(2023, 'corriger')}'`)
  })
})

describe('les refus, aux mots de la garde', () => {
  it('chaque refus du module est celui de la base, au caractère près', () => {
    expect(REFUS_SANS_PREMIERE_ANNEE).toBe(refusDeLaGarde("Les recettes d''avant la reprise ne se saisissent que"))
    expect(refusHorsDesDeuxAnnees(2025)).toBe(refusDeLaGarde('Seules les recettes', 2023, 2024))
    expect(refusDeLAnneeValidee(2024)).toBe(refusDeLaGarde("L''exercice % est validé", 2024))
    expect(refusDuGel(2023, 'poser')).toBe(refusDeLaGarde('Les recettes de % ne se saisissent plus', 2023, 2024, 2025))
    expect(refusDuGel(2023, 'corriger')).toBe(refusDeLaGarde('Les recettes de % ne changent plus', 2023, 2024, 2025))
    expect(refusDuGel(2023, 'retirer')).toBe(refusDeLaGarde('Les recettes de % ne se retirent plus', 2023, 2024, 2025))
  })

  it('le gel : les DEUX exercices qui lisent l’année validés, jamais le premier seul', () => {
    expect(estGelee(2024, null)).toBe(false)
    expect(estGelee(2024, 2025)).toBe(false)
    expect(estGelee(2024, 2026)).toBe(true)
    expect(estGelee(2023, 2025)).toBe(true)
    // Et la garde dit la même frontière : l'année plus deux, au plus la dernière année validée.
    expect(MIGRATION).toContain('if v_frontiere is not null and new.annee + 2 <= extract(year from v_frontiere) then')
    expect(MIGRATION).toContain('if v_frontiere is not null and old.annee + 2 <= extract(year from v_frontiere) then')
  })

  it('l’ordre de la garde : le gel, puis (sauf pour un retrait) la première année, la fenêtre, l’exercice validé', () => {
    expect(refusDuGeste('poser', 2023, 2025, [])).toBeNull()
    expect(refusDuGeste('poser', 2024, 2025, [])).toBeNull()
    expect(refusDuGeste('poser', 2022, 2025, [])).toBe(refusHorsDesDeuxAnnees(2025))
    expect(refusDuGeste('poser', 2025, 2025, [])).toBe(refusHorsDesDeuxAnnees(2025))
    expect(refusDuGeste('poser', 2024, null, [])).toBe(REFUS_SANS_PREMIERE_ANNEE)
    expect(refusDuGeste('poser', 2024, 2025, [2024])).toBe(refusDeLAnneeValidee(2024))
    expect(refusDuGeste('poser', 2022, 2024, [2024])).toBe(refusDuGel(2022, 'poser'))
    expect(refusDuGeste('corriger', 2022, 2024, [2024])).toBe(refusDuGel(2022, 'corriger'))
    expect(refusDuGeste('retirer', 2022, 2024, [2024])).toBe(refusDuGel(2022, 'retirer'))
    // Une ligne sortie de la fenêtre (la première année tenue avancée) se retire encore ; elle ne se corrige plus.
    expect(refusDuGeste('retirer', 2023, 2026, [])).toBeNull()
    expect(refusDuGeste('corriger', 2023, 2026, [])).toBe(refusHorsDesDeuxAnnees(2026))
  })
})

describe('les deux années et la fusion avec les 2035 validées', () => {
  it('les deux années qui précèdent la première année tenue ; aucune sans elle', () => {
    expect(anneesDAvantLaReprise(2025)).toEqual([2023, 2024])
    expect(anneesDAvantLaReprise(null)).toEqual([])
  })

  it('une saisie complète les recettes des seules deux années, une 2035 validée faisant foi sur la sienne, même illisible', () => {
    const validees = new Map<number, number | null>([[2025, 8_000_000], [2024, null]])
    const fusion = recettesAvecCellesDAvantLaReprise(validees, lues(2025, [ligne(2023, 5_000_000), ligne(2024, 1), ligne(2021, 9)]))
    expect([...fusion.entries()].sort()).toEqual([[2023, 5_000_000], [2024, null], [2025, 8_000_000]])
    // La table reçue n'a pas bougé.
    expect([...validees.keys()].sort()).toEqual([2024, 2025])
  })

  it('sans première année tenue, illisibles ou absentes : rien de plus', () => {
    const validees = new Map<number, number | null>([[2025, 8_000_000]])
    expect([...recettesAvecCellesDAvantLaReprise(validees, lues(null, [ligne(2023, 5)])).keys()]).toEqual([2025])
    expect([...recettesAvecCellesDAvantLaReprise(validees, { dossierId: 'd1', etat: 'illisibles', motif: 'x' }).keys()]).toEqual([2025])
    expect([...recettesAvecCellesDAvantLaReprise(validees, { dossierId: 'd1', etat: 'absentes' }).keys()]).toEqual([2025])
    expect(motifDesRecettesDAvantLaReprise({ dossierId: 'd1', etat: 'illisibles', motif: 'refusée' }))
      .toBe('les recettes d’avant la reprise : refusée')
    expect(motifDesRecettesDAvantLaReprise(lues(2025, []))).toBeNull()
  })

  it('le cas de la fiche : repris en 2025, une sortie de 2025 et une de 2026 se proposent avec les recettes saisies', () => {
    const recettes = recettesAvecCellesDAvantLaReprise(new Map([[2025, 7_000_000]]),
      lues(2025, [ligne(2023, 6_000_000), ligne(2024, 8_000_000)]))
    const conditions = { debutActivite: '2019-01-01', recettes, motif: null }
    const de2025 = propositionDe151Septies(2025, 0, 1_000_000, conditionsDe151Septies(2025, conditions))
    const de2026 = propositionDe151Septies(2026, 0, 1_000_000, conditionsDe151Septies(2026, conditions))
    expect(de2025.proposee).toBe(true)
    expect(de2026.proposee).toBe(true)
    // Sans la saisie, la proposition se tait (le constat de la fiche).
    const sans = { debutActivite: '2019-01-01', recettes: new Map([[2025, 7_000_000]]), motif: null }
    expect(propositionDe151Septies(2026, 0, 1_000_000, conditionsDe151Septies(2026, sans)).proposee).toBe(false)
  })
})

describe('la forme d’une ligne, la saisie et l’écran', () => {
  it('une ligne d’une autre forme ou d’un autre dossier n’est pas lue', () => {
    const l = ligne(2024, 5)
    expect(recetteDeLaLigne(l, 'd1')).toEqual(l)
    expect(recetteDeLaLigne({ ...l, dossier_id: 'd2' }, 'd1')).toBeNull()
    expect(recetteDeLaLigne({ ...l, recettes_centimes: -1 }, 'd1')).toBeNull()
    expect(recetteDeLaLigne({ ...l, recettes_centimes: 1.5 }, 'd1')).toBeNull()
    expect(recetteDeLaLigne({ ...l, annee: 1997 }, 'd1')).toBeNull()
    expect(recetteDeLaLigne({ ...l, modifiee_le: null }, 'd1')).toBeNull()
    expect(recetteDeLaLigne(null, 'd1')).toBeNull()
  })

  it('la saisie : virgule ou point, au centime, jamais négative ni vide', () => {
    expect(lireLaSaisieDesRecettes('45 000,50')).toEqual({ etat: 'lue', centimes: 4_500_050 })
    expect(lireLaSaisieDesRecettes('45000.5')).toEqual({ etat: 'lue', centimes: 4_500_050 })
    expect(lireLaSaisieDesRecettes('').etat).toBe('refusee')
    expect(lireLaSaisieDesRecettes('-3').etat).toBe('refusee')
    expect(lireLaSaisieDesRecettes('10 000 000 000').etat).toBe('refusee')
  })

  it('l’écran : les deux années, la ligne de chacune et le refus de chaque geste', () => {
    const annees = anneesDeLEcran(lues(2024, [ligne(2022, 5)]), [2024])
    expect(annees.map((a) => [a.annee, a.ligne?.recettes_centimes ?? null, a.refusDeLaSaisie, a.refusDuRetrait])).toEqual([
      [2022, 5, refusDuGel(2022, 'corriger'), refusDuGel(2022, 'retirer')],
      [2023, null, null, null],
    ])
    expect(anneesDeLEcran(lues(null, [ligne(2022, 5)]), [])).toEqual([])
  })
})
