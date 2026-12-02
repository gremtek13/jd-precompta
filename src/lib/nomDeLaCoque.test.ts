import { describe, expect, it } from 'vitest'
import { NOM_DE_L_APPLICATION, nomDeLaCoque } from './nomDeLaCoque'

// NEUF3-Q4 (A), 02/12/2026 : le nom du cabinet dans la coque, dès qu'il est lu, côté cabinet ; rien d'affirmé avant ;
// le client garde la règle d'hier (le nom avec le logo seulement).
describe('le nom de la coque', () => {
  const sansLogo = { nom: 'Cabinet Neuf', logoUrl: null }
  const avecLogo = { nom: 'Cabinet Neuf', logoUrl: 'https://stockage.exemple.test/logo.png' }

  it('pas encore lue, ou illisible : la marque de l’application, pour tous', () => {
    expect(nomDeLaCoque('cabinet', null)).toBe(NOM_DE_L_APPLICATION)
    expect(nomDeLaCoque('client', null)).toBe(NOM_DE_L_APPLICATION)
    expect(nomDeLaCoque(null, null)).toBe(NOM_DE_L_APPLICATION)
  })

  it('côté cabinet, le nom lu, avec ou sans logo', () => {
    expect(nomDeLaCoque('cabinet', sansLogo)).toBe('Cabinet Neuf')
    expect(nomDeLaCoque('cabinet', avecLogo)).toBe('Cabinet Neuf')
  })

  it('côté client, comme hier : le nom avec le logo seulement', () => {
    expect(nomDeLaCoque('client', sansLogo)).toBe(NOM_DE_L_APPLICATION)
    expect(nomDeLaCoque('client', avecLogo)).toBe('Cabinet Neuf')
  })

  it('un nom vide ou absent n’affirme rien', () => {
    expect(nomDeLaCoque('cabinet', { nom: '   ', logoUrl: null })).toBe(NOM_DE_L_APPLICATION)
    const lue: { nom: unknown; logoUrl: null } = { nom: null, logoUrl: null }
    expect(nomDeLaCoque('cabinet', JSON.parse(JSON.stringify(lue)))).toBe(NOM_DE_L_APPLICATION)
  })
})
