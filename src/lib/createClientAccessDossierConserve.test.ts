import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { executerModule } from '../test/compilationSeparee'

// UN DOSSIER CONSERVÉ, DANS CREATE-CLIENT-ACCESS (relecture adverse du 26/12/2026, creation-des-acces#1). La fonction redit, avant
// tout compte créé, le refus de la garde `garder_dossier_conserve` sur `memberships`, et le reconnaît après l'insertion. Ce garde
// confronte ses mots à l'export : le gabarit du `raise` et l'argument du déclencheur de `memberships`.
const fonction = readFileSync(new URL('../../supabase/functions/create-client-access/index.ts', import.meta.url), 'utf8')
const migration = readFileSync(new URL('../../supabase/schema/20261203180500_depart_du_client.sql', import.meta.url), 'utf8')

function extraire(nom: string): string {
  const debut = fonction.indexOf(`function ${nom}(`)
  expect(debut, `${nom} introuvable`).toBeGreaterThan(-1)
  return fonction.slice(debut, fonction.indexOf('\n}\n', debut) + 2)
}
const { refusDUnDossierConserve, jourDuRefusDUnDossierConserve } = executerModule<{
  refusDUnDossierConserve: (jusquAu: string) => string
  jourDuRefusDUnDossierConserve: (message: unknown) => string | null
}>(`export ${extraire('refusDUnDossierConserve')}\nexport ${extraire('jourDuRefusDUnDossierConserve')}`)

describe('create-client-access : le refus d’un dossier conservé, aux mots de la base', () => {
  it('le gabarit du raise et l’argument du déclencheur de memberships, composés, sont la phrase de la fonction', () => {
    const gabarit = /raise exception '(Ce dossier est conservé jusqu’au % : %\. La conservation se lève dans l’onglet Informations\.)'/.exec(migration)?.[1]
    const argument = /on public\.memberships\s+for each row execute function public\.garder_dossier_conserve\('([^']+)'\)/.exec(migration)?.[1]
    expect(gabarit).toBeDefined()
    expect(argument).toBe('aucun accès client ne s’y pose plus')
    const base = gabarit!.replace('%', '31/12/2036').replace('%', argument!)
    expect(refusDUnDossierConserve('31/12/2036')).toBe(base)
    expect(jourDuRefusDUnDossierConserve(base)).toBe('31/12/2036')
  })

  it('reconnaît ce refus seul : ni celui d’une autre table, ni une autre garde de memberships', () => {
    expect(jourDuRefusDUnDossierConserve('Ce dossier est conservé jusqu’au 31/12/2036 : aucune pièce ne s’y dépose plus. La conservation se lève dans l’onglet Informations.')).toBeNull()
    expect(jourDuRefusDUnDossierConserve('Ce dossier est déjà conservé jusqu’au 31/12/2036.')).toBeNull()
    expect(jourDuRefusDUnDossierConserve(null)).toBeNull()
  })
})
