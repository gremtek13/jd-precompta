import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as module from './factureElectronique'
import { executerModule } from '../test/compilationSeparee'

// LA COPIE DES TYPES DE DOCUMENT (BT-3) DANS superpdp-sync (superpdp-sync#2, relecture adverse du 01/01/2027). Un avoir rendu
// par Super PDP s'importait comme une facture, ses montants tels que rendus, en confiance « haute ». La fonction lit désormais
// le type du document (`en_invoice.type_code`) contre les deux listes de src/lib/factureElectronique.ts — celles de la norme
// EN 16931 (BR-CL-01, UNTDID 1001) que l'application applique à une facture électronique lue —, copiées entre des bornes (la
// fonction est auto-portée). Le bloc est-il AU CARACTÈRE PRÈS celui de src/lib, exécuté seul rend-il les mêmes listes, une
// mutation se voit-elle, et la fonction s'en sert-elle pour les montants et la confiance qu'elle écrit ? Le comportement en
// HTTP (un avoir, un type inconnu ou absent : sans montants, en confiance « basse ») : contratsFonctions.ts, TYPE_DU_DOCUMENT.

const FONCTION = readFileSync(new URL('../../supabase/functions/superpdp-sync/index.ts', import.meta.url), 'utf8')
const SOURCE = readFileSync(new URL('./factureElectronique.ts', import.meta.url), 'utf8')

function blocDe(source: string, ou: string): string {
  const debut = '// ── DÉBUT COPIE typesDeDocument '
  const fin = '// ── FIN COPIE typesDeDocument '
  const d = source.indexOf(debut)
  const f = source.indexOf(fin)
  expect(d, `bornes du bloc introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(debut, d + 1), `le bloc est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

type Copie = Pick<typeof module, 'TYPES_AVOIR' | 'TYPES_FACTURE'>

describe('la copie des types de document dans superpdp-sync', () => {
  it('au caractère près le bloc de src/lib', () => {
    expect(blocDe(FONCTION, 'superpdp-sync')).toBe(blocDe(SOURCE, 'factureElectronique.ts'))
  })

  it('exécutée seule, elle rend les listes du module — et le garde mord', () => {
    const copie = executerModule<Copie>(blocDe(FONCTION, 'superpdp-sync'))
    expect([...copie.TYPES_AVOIR]).toEqual([...module.TYPES_AVOIR])
    expect([...copie.TYPES_FACTURE]).toEqual([...module.TYPES_FACTURE])
    // Ni l'avoir (381) ni la facture (380) ne se perdent, et les deux listes restent disjointes.
    expect(copie.TYPES_AVOIR.has('381') && copie.TYPES_FACTURE.has('380')).toBe(true)
    expect([...copie.TYPES_AVOIR].filter((t) => copie.TYPES_FACTURE.has(t))).toEqual([])
    const mutee = executerModule<Copie>(blocDe(FONCTION, 'superpdp-sync').replace("'381', ", ''))
    expect([...mutee.TYPES_AVOIR]).not.toEqual([...module.TYPES_AVOIR])
  })

  it('superpdp-sync s’en sert : l’avoir d’abord, les montants et la confiance « haute » d’une facture seule', () => {
    const horsBloc = FONCTION.replace(blocDe(FONCTION, 'superpdp-sync'), '')
    expect(horsBloc).not.toMatch(/const TYPES_(?:AVOIR|FACTURE)\b/)
    const avoir = horsBloc.indexOf('if (bt3 !== null && TYPES_AVOIR.has(bt3)) return { nature: "avoir", bt3 }')
    const facture = horsBloc.indexOf('if (bt3 !== null && TYPES_FACTURE.has(bt3)) return { nature: "facture", bt3 }')
    expect(avoir).toBeGreaterThan(-1)
    expect(facture).toBeGreaterThan(avoir)
    expect(horsBloc).toContain('const totaux = type.nature === "facture" ? inv.totals : undefined')
    expect(horsBloc).toContain('confiance: type.nature === "facture" ? "haute" : "basse",')
    // Plus aucun montant lu hors de `totaux` : un avoir n'a pas de chemin vers la pièce.
    expect(horsBloc).not.toMatch(/inv\.totals\?\.total_(?:without_vat|with_vat|vat_amount)\s*\?\s*Number/)
  })
})
