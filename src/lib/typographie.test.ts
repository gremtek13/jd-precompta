import { describe, expect, it } from 'vitest'
import { typo, typoOuRien } from './typographie'

describe('typo', () => {
  it('lie les guillemets français à leur mot', () => {
    expect(typo('le badge « Date impossible » ici')).toBe('le badge « Date impossible » ici')
  })
  it('lie « : » et « % » avec une insécable, « ; ? ! » avec une fine', () => {
    expect(typo('Total : 12 % ; vraiment ? oui !')).toBe('Total : 12 % ; vraiment ? oui !')
  })
  it('ne touche ni une heure, ni une adresse, ni un texte déjà lié', () => {
    expect(typo('à 10:30 sur https://a.fr')).toBe('à 10:30 sur https://a.fr')
    expect(typo(typo('« a » : b'))).toBe(typo('« a » : b'))
  })
  it('ne change pas les mots', () => {
    const t = '« À valider » : 3 pièces ? Oui ; 10 %'
    expect(typo(t).replace(/[  ]/g, ' ')).toBe(t)
  })
  it("typoOuRien laisse passer l'absence", () => {
    expect(typoOuRien(undefined)).toBeUndefined()
    expect(typoOuRien(null)).toBeUndefined()
    expect(typoOuRien('« a »')).toBe('« a »')
  })
})
