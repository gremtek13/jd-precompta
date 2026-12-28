import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// UN FICHIER DÉPOSÉ SANS RÉPONSE DU STOCKAGE, DANS RECEVOIR_ACHAT (relecture adverse du 26/12/2026, plateforme-agreee#1). Le critère
// de l'échec passager du stockage est celui de receive-email (éprouvé par receiveEmailRejeu.test.ts) ; plateforme-agreee, auto-portée,
// le recopie. Ce garde compare les deux corps à l'octet près (le mot `export` mis à part, que seule receive-email porte) : une copie
// qui dériverait retirerait, ou laisserait, un fichier que l'autre fonction jugerait autrement. Le comportement se joue en HTTP
// (auteurDesConnexionsHttp.test.ts, RECEPTION_DEPOT_SANS_REPONSE).
const source = (slug: string) => readFileSync(new URL(`../../supabase/functions/${slug}/index.ts`, import.meta.url), 'utf8')

function corps(texte: string, nom: string): string {
  const debut = texte.search(new RegExp(`^(export )?function ${nom}\\(`, 'm'))
  expect(debut, `${nom} introuvable`).toBeGreaterThan(-1)
  const fin = texte.indexOf('\n}\n', debut)
  expect(fin).toBeGreaterThan(debut)
  return texte.slice(debut, fin + 2).replace(/^export /, '')
}

describe('plateforme-agreee recopie le critère de l’échec passager du stockage de receive-email', () => {
  it.each(['statutPassager', 'echecPassagerDuStockage'])('%s, à l’octet près', (nom) => {
    expect(corps(source('plateforme-agreee'), nom)).toBe(corps(source('receive-email'), nom))
  })

  it('recevoir_achat retire sur l’échec passager des deux dépôts, et seulement là', () => {
    const texte = source('plateforme-agreee')
    expect(texte).toContain('const restes = echecPassagerDuStockage(erreurOriginal) ? await retirerDeposes(c.admin, [cheminOriginal]) : 0')
    expect(texte).toContain('await retirerDeposes(c.admin, echecPassagerDuStockage(error) ? [cheminOriginal, cheminLisible] : [cheminOriginal])')
  })
})
