import { act, fireEvent, render, screen } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import CodeNafCard from './CodeNafCard'
import { PHRASE_DE_CE_QUE_DECIDE_LE_CODE, PHRASE_DU_CODE_REMIS_A_NUL, PHRASE_DU_LIBELLE_RETIRE, REFUS_DU_CODE_NAF } from '../../lib/codeNafSaisi'

// LE CODE NAF (APE) SAISI PAR LE CABINET (relecture du 12/12/2026, lib/codeNafSaisi.ts). Ce que ce test garde, et qu'aucun test de
// src/lib ne voit : rien ne s'écrit avant le clic, une forme illisible se refuse AVANT le clic, le code part sous la forme que SIRENE
// rend (« 86.90D »), son libellé remis à nul ; vidé, la colonne part nulle sous la phrase qui le dit ; l'écriture retient la version
// du dossier lu (VERS-Q2), et la page reçoit ce que la base rend ; un dossier changé depuis se dit et se relit ; deux clics, une
// écriture. Données FICTIVES.

const faux = vi.hoisted(() => ({
  ecritures: [] as { table: string; valeurs: Record<string, unknown>; filtres: [string, unknown][]; colonnes: string }[],
  refus: null as string | null,
  // Non nul : la base retient sa réponse jusqu'à ce que le test la libère.
  retenue: null as null | Promise<void>,
  // VERS-Q1 : la version du dossier en base, que la base change à chaque mise à jour ; et les relectures demandées (VERS-Q2).
  version: '2026-12-03T08:00:00Z',
  versions: 0,
  // Vrai : la base écrit mais ne rend pas la version (une ligne rendue sans `updated_at`).
  sansVersionRendue: false,
  relectures: 0,
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      update: (valeurs: Record<string, unknown>) => {
        const filtres: [string, unknown][] = []
        const chaine = {
          eq: (colonne: string, valeur: unknown) => { filtres.push([colonne, valeur]); return chaine },
          is: (colonne: string, valeur: null) => { filtres.push([colonne, valeur]); return chaine },
          select: (colonnes: string) => ({
            maybeSingle: () => {
              faux.ecritures.push({ table, valeurs, filtres: [...filtres], colonnes })
              return (faux.retenue ?? Promise.resolve()).then(() => {
                if (faux.refus) return { data: null, error: { message: faux.refus } }
                // La version retenue (VERS-Q2) : une autre version en base, aucune ligne rendue, sans erreur.
                if (!filtres.every(([c, v]) => c === 'id' || (c === 'updated_at' && v === faux.version))) return { data: null, error: null }
                faux.versions += 1
                faux.version = `2026-12-03T10:00:${String(faux.versions).padStart(2, '0')}Z`
                // La base ne rend que les colonnes demandées : une colonne oubliée dans le `select` arriverait absente à la page.
                const ligne: Record<string, unknown> = { ...valeurs, updated_at: faux.sansVersionRendue ? undefined : faux.version }
                return { data: Object.fromEntries(colonnes.split(',').map((c) => c.trim()).map((c) => [c, ligne[c]])), error: null }
              })
            },
          }),
        }
        return chaine
      },
    }),
  },
}))

function retenue(): { promesse: Promise<void>; relacher: () => void } {
  let relacher: () => void = () => {}
  const promesse = new Promise<void>((resolve) => { relacher = resolve })
  return { promesse, relacher }
}

interface Rendue { code_naf: string | null; libelle_naf: string | null; updated_at?: string }

// Comme la page du dossier : ce que la base a écrit devient le code que la carte reçoit, et la version rendue est gardée.
// Le code changé hors de la carte (la détection en tête du dossier) : la page le pose, la carte le reçoit.
const exterieur: { poser: ((code: string | null) => void) | null } = { poser: null }

function Hote({ depart, rendus }: { depart: string | null; rendus: Rendue[] }) {
  const [code, setCode] = useState(depart)
  const [version, setVersion] = useState(faux.version)
  useEffect(() => { exterieur.poser = setCode }, [])
  return (
    <CodeNafCard
      dossierId="d1"
      codeNaf={code}
      versionDuDossier={version}
      onCodeNafUpdated={(rendue) => {
        rendus.push(rendue)
        setCode(rendue.code_naf)
        if (rendue.updated_at) setVersion(rendue.updated_at)
      }}
      onDossierARelire={() => { faux.relectures += 1; setVersion(faux.version) }}
    />
  )
}

function monter(depart: string | null) {
  faux.ecritures = []
  faux.refus = null
  faux.retenue = null
  faux.version = '2026-12-03T08:00:00Z'
  faux.versions = 0
  faux.sansVersionRendue = false
  faux.relectures = 0
  const rendus: Rendue[] = []
  exterieur.poser = null
  render(<Hote depart={depart} rendus={rendus} />)
  return { rendus }
}

const enregistrer = () => screen.getByRole('button', { name: /^Enregistr/ }) as HTMLButtonElement
const champ = () => screen.getByLabelText('Code NAF (APE)') as HTMLInputElement
const saisir = (valeur: string) => { fireEvent.change(champ(), { target: { value: valeur } }) }

describe('CodeNafCard — poser ou corriger le code NAF du dossier, au cabinet', () => {
  it('dit ce que le code décide, montre le code enregistré, et n’écrit rien tant que rien ne change', () => {
    monter('86.90D')
    expect(screen.getByText(PHRASE_DE_CE_QUE_DECIDE_LE_CODE)).toBeTruthy()
    expect(PHRASE_DE_CE_QUE_DECIDE_LE_CODE).toMatch(/division 86 .* ouvre les paiements de l’assurance maladie/)
    expect(champ().value).toBe('86.90D')
    expect(enregistrer().disabled).toBe(true)
    // La même forme sans le point, ou en minuscule, est le même code : rien à écrire.
    saisir(' 86.90d ')
    expect(enregistrer().disabled).toBe(true)
    expect(faux.ecritures).toHaveLength(0)
  })

  it('une forme illisible se refuse AVANT le clic, et rien ne part', async () => {
    monter(null)
    for (const saisie of ['86', '869D', '86.90', '8690DD', 'A6.90D', '86-90D']) {
      saisir(saisie)
      expect(enregistrer().disabled, saisie).toBe(true)
      expect(champ().getAttribute('aria-invalid'), saisie).toBe('true')
      expect(screen.getByText(REFUS_DU_CODE_NAF), saisie).toBeTruthy()
      await act(async () => { fireEvent.click(enregistrer()) })
    }
    expect(faux.ecritures).toHaveLength(0)
    saisir('8621z')
    expect(enregistrer().disabled).toBe(false)
    expect(champ().getAttribute('aria-invalid')).toBe('false')
    expect(screen.queryByText(REFUS_DU_CODE_NAF)).toBeNull()
  })

  it('un code saisi part normalisé (« 86.21Z »), son libellé remis à nul, par UNE écriture qui retient la version lue', async () => {
    const { rendus } = monter(null)
    saisir('8621z')
    // Le libellé de SIRENE ne suit pas un code saisi : la phrase le dit avant le clic.
    expect(screen.getByText(PHRASE_DU_LIBELLE_RETIRE)).toBeTruthy()
    expect(faux.ecritures).toHaveLength(0)
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures).toEqual([{
      table: 'dossiers', valeurs: { code_naf: '86.21Z', libelle_naf: null },
      filtres: [['id', 'd1'], ['updated_at', '2026-12-03T08:00:00Z']],
      colonnes: 'code_naf, libelle_naf, updated_at',
    }])
    expect(rendus).toEqual([{ code_naf: '86.21Z', libelle_naf: null, updated_at: '2026-12-03T10:00:01Z' }])
    expect(champ().value).toBe('86.21Z')
    expect(screen.getByText('Enregistré ✓')).toBeTruthy()
    expect(faux.relectures).toBe(0)
  })

  it('un code enregistré d’avant, sans son point, se réécrit sous la forme que le reste de l’application lit', async () => {
    const { rendus } = monter('8690D')
    saisir('8690D')
    expect(enregistrer().disabled).toBe(false)
    await act(async () => { enregistrer().click() })
    expect(rendus.map((r) => r.code_naf)).toEqual(['86.90D'])
  })

  it('vidé, le code part nul sous la phrase qui dit ce que cela change', async () => {
    const { rendus } = monter('86.90D')
    saisir('  ')
    expect(screen.getByText(PHRASE_DU_CODE_REMIS_A_NUL)).toBeTruthy()
    expect(PHRASE_DU_CODE_REMIS_A_NUL).toMatch(/ne s’offriront plus par le code/)
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures[0].valeurs).toEqual({ code_naf: null, libelle_naf: null })
    expect(rendus.map((r) => r.code_naf)).toEqual([null])
    expect(champ().value).toBe('')
  })

  it('un code changé ailleurs (la détection en tête du dossier) remet la saisie sur lui', () => {
    monter(null)
    saisir('86.21Z')
    act(() => { exterieur.poser?.('86.23Z') })
    expect(champ().value).toBe('86.23Z')
    expect(enregistrer().disabled).toBe(true)
  })

  it('un dossier changé entre-temps se refuse par sa version, se dit, et se relit ; l’essai suivant passe', async () => {
    const { rendus } = monter(null)
    faux.version = '2026-12-03T09:00:00Z'
    saisir('86.90D')
    await act(async () => { enregistrer().click() })
    expect(rendus).toEqual([])
    expect(screen.getByText(/Le code NAF n’a pas été enregistré : le dossier a changé depuis sa lecture.*Il est relu/)).toBeTruthy()
    expect(faux.relectures).toBe(1)
    expect(champ().value).toBe('86.90D')
    await act(async () => { enregistrer().click() })
    expect(rendus.map((r) => r.code_naf)).toEqual(['86.90D'])
  })

  it('un refus de la base se dit dans ses mots, rien n’est rendu à la page, et un nouvel essai part', async () => {
    const { rendus } = monter(null)
    faux.refus = 'permission denied for table dossiers'
    saisir('86.90D')
    await act(async () => { enregistrer().click() })
    expect(screen.getByText(/permission denied for table dossiers/)).toBeTruthy()
    expect(rendus).toEqual([])
    faux.refus = null
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures).toHaveLength(2)
    expect(rendus.map((r) => r.code_naf)).toEqual(['86.90D'])
  })

  // L'écriture a pu aboutir et changer la version du dossier : sans relecture, la page gardait l'ancienne, et l'essai suivant était
  // refusé « changé depuis » d'un code qu'il venait d'écrire. Un refus rendu de la base ne relit rien (relecture adverse du 13/12/2026).
  it('une connexion coupée fait relire le dossier ; un refus rendu non', async () => {
    monter(null)
    saisir('86.90D')
    faux.refus = 'permission denied for table dossiers'
    await act(async () => { enregistrer().click() })
    expect(faux.relectures).toBe(0)
    faux.refus = 'TypeError: Load failed'
    await act(async () => { enregistrer().click() })
    expect(faux.relectures).toBe(1)
  })

  it('écrit sans que la base rende sa version, la page relit le dossier', async () => {
    const { rendus } = monter(null)
    faux.sansVersionRendue = true
    saisir('86.90D')
    await act(async () => { enregistrer().click() })
    expect(rendus.map((r) => r.code_naf)).toEqual(['86.90D'])
    expect(faux.relectures).toBe(1)
  })

  it('deux clics dans le même rendu : une écriture ; le bouton se grise en vol, puis le verrou se relâche', async () => {
    const { rendus } = monter(null)
    saisir('86.90D')
    const reponse = retenue()
    faux.retenue = reponse.promesse
    await act(async () => { fireEvent.click(enregistrer()); fireEvent.click(enregistrer()) })
    expect(faux.ecritures).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toHaveProperty('disabled', true)
    expect(champ().disabled).toBe(true)
    await act(async () => { reponse.relacher() })
    expect(rendus.map((r) => r.code_naf)).toEqual(['86.90D'])
    faux.retenue = null
    saisir('86.21Z')
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures).toHaveLength(2)
  })
})
