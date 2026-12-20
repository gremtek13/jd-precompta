import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { refusDesCitations, type CitationsDesMouvements } from './remedeDuReleve'

// LE REMÈDE D'UN RELEVÉ DEVANT LA GARDE DE LA PRÉPARÉE 62 (`mouvement_lie_ne_se_supprime_pas`, MOUV-SUPPR-Q1). La garde refusera
// la suppression d'un mouvement « lié » ; l'écran du remède (REL-BQ1-Q10 (A), levé le 20/12/2026) ne doit jamais offrir un retrait
// qu'elle refuserait : chaque raison de son jugement a son pendant à l'écran, sur la ligne (le statut, le virement personnel) ou par
// la lecture EN ENTIER de la table qu'elle interroge (lib/remedeDuReleveLecture.ts). Le texte de la migration fait foi : une raison
// neuve dans son jugement fait échouer ce test tant que l'écran ne la lit pas.
const RACINE = new URL('../../', import.meta.url).pathname
const LA_62 = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => /^\d{14}_mouvement_lie_ne_se_supprime_pas\.sql$/.test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_62[0]), 'utf8').replace(/--.*$/gm, '')
const JUGEMENT = /v_raison := case\n[\s\S]*?\n {2}end;/.exec(MIGRATION)?.[0] ?? ''
const LECTURE = readFileSync(resolve(RACINE, 'src/lib/remedeDuReleveLecture.ts'), 'utf8')
const REMEDE = readFileSync(resolve(RACINE, 'src/lib/remedeDuReleve.ts'), 'utf8')

describe('le remède d’un relevé, au moins aussi strict que la garde de la préparée 62', () => {
  it('la migration est là, une seule, et son jugement se lit', () => {
    expect(LA_62).toHaveLength(1)
    expect(JUGEMENT.match(/\bwhen\b/g)).toHaveLength(7)
  })

  it('chaque table que la garde interroge, l’écran la lit en entier avant d’offrir le retrait', () => {
    const tables = [...JUGEMENT.matchAll(/from public\.(\w+)/g)].map((m) => m[1])
    expect(tables).toEqual(['ecritures_brouillon', 'encaissements_factures', 'ventilations_bancaires', 'reglements_groupes',
      'paiements_assurance_maladie_mouvements'])
    for (const table of tables) {
      expect(LECTURE, table).toMatch(new RegExp(`supabase\\.from\\('${table}'\\)\\s*\\.select\\('ligne_bancaire_id', \\{ count: 'exact' \\}\\)`))
    }
  })

  it('les deux raisons de la ligne même : le statut « rapprochee » et le virement personnel, jugés et filtrés', () => {
    expect(JUGEMENT).toContain("when old.statut = 'rapprochee' then")
    expect(JUGEMENT).toContain('when old.prelevement_personnel then')
    expect(REMEDE).toContain("l.statut === 'rapprochee' || l.prelevement_personnel")
    expect(LECTURE).toContain(".eq('statut', mouvement.statut)")
    expect(LECTURE).toContain(".eq('prelevement_personnel', false)")
  })

  it('une ventilation ou un règlement groupé lus retiennent le retrait, dit avant le clic', () => {
    const vide = (): CitationsDesMouvements => ({
      encaissements: new Set(), ecritures: new Set(), precisions: new Set(), justificatifs: new Set(), assuranceMaladie: new Set(),
      ventilations: new Set(), reglementsGroupes: new Set(),
    })
    expect(refusDesCitations('m', vide())).toBeNull()
    expect(refusDesCitations('m', { ...vide(), ventilations: new Set(['m']) })).toBe('Ce mouvement est ventilé : annulez d’abord sa ventilation.')
    expect(refusDesCitations('m', { ...vide(), reglementsGroupes: new Set(['m']) }))
      .toBe('Ce mouvement règle plusieurs pièces : annulez d’abord ce règlement groupé.')
  })
})
