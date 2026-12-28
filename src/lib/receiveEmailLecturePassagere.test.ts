import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// RECEP-PASSAGER-Q1 (A), 27/12/2026 : receive-email reconnaît une panne passagère de la lecture au code qu'extract-piece rend
// (`lecture_passagere`), et le plafond des pages, qui reste un dépôt sans lecture, au sien (`plafond_des_pages`). Les deux
// fonctions sont auto-portées : chacune écrit le code, et une faute de frappe d'un côté rendrait chaque panne en dépôt sans
// lecture (ou chaque plafond en rejeu) sans que rien ne le dise. Les scénarios HTTP (contratsFonctions.ts, « une panne
// passagère ») jouent les deux sources ensemble ; ce test confronte les deux constantes.
const source = (slug: string) => readFileSync(new URL(`../../supabase/functions/${slug}/index.ts`, import.meta.url), 'utf8')
const constante = (texte: string, nom: string) => {
  const m = new RegExp(`^const ${nom} = "([a-z_]+)"$`, 'm').exec(texte)
  expect(m, nom).not.toBeNull()
  return m![1]
}

describe('receive-email lit les codes d’extract-piece (RECEP-PASSAGER-Q1 (A))', () => {
  const lecture = source('extract-piece')
  const reception = source('receive-email')

  it('le code de la lecture passagère est le même des deux côtés', () => {
    expect(constante(reception, 'CODE_DE_LA_LECTURE_PASSAGERE')).toBe(constante(lecture, 'CODE_DE_LA_LECTURE_PASSAGERE'))
  })

  it('le code du plafond des pages est le même des deux côtés', () => {
    expect(constante(reception, 'CODE_DU_PLAFOND_DES_PAGES')).toBe(constante(lecture, 'CODE_DU_PLAFOND_DES_PAGES'))
  })
})
