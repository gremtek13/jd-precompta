import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CHAMP_DU_CHEF_CONFIRME, MARQUEUR_DU_CHEF_A_CONFIRMER, chefAConfirmerDe, chefAConfirmerDuRefus, corpsDeLaSuppression,
  descriptionDeLaSuppressionAvecSonChef,
} from './suppressionDuCabinet'

// CABNEUF-Q1 (A) : ce que « Comptes master » lit du refus de `delete-cabinet`, et ce qu'il envoie au second appel ; les deux noms
// de champ confrontés à la source de la fonction.
const FONCTION = readFileSync(new URL('../../supabase/functions/delete-cabinet/index.ts', import.meta.url), 'utf8')

describe('le chef à confirmer', () => {
  it('ne se lit que d’un texte de la forme d’une adresse, sur un objet', () => {
    expect(chefAConfirmerDe({ chefAConfirmer: 'chef@cabinet.invalid' })).toBe('chef@cabinet.invalid')
    for (const corps of [null, undefined, 'chef@cabinet.invalid', [], {}, { chefAConfirmer: true }, { chefAConfirmer: '' },
      { chefAConfirmer: 'sans arobase' }, { chefAConfirmer: 'deux mots@x.y' }, { chefAConfirmer: 42 }]) {
      expect(chefAConfirmerDe(corps), JSON.stringify(corps)).toBeNull()
    }
  })

  it('se lit de la copie d’un refus ; une copie absente ou illisible n’en nomme aucun', async () => {
    expect(await chefAConfirmerDuRefus(new Response(JSON.stringify({ error: 'x', chefAConfirmer: 'a@b.c' })))).toBe('a@b.c')
    expect(await chefAConfirmerDuRefus(new Response('pas du JSON'))).toBeNull()
    expect(await chefAConfirmerDuRefus(null)).toBeNull()
  })

  it('le corps ne porte la confirmation qu’au second appel', () => {
    expect(corpsDeLaSuppression('c1', null)).toEqual({ cabinetId: 'c1' })
    expect(corpsDeLaSuppression('c1', 'a@b.c')).toEqual({ cabinetId: 'c1', chefConfirme: 'a@b.c' })
  })

  it('la confirmation nomme le cabinet et l’adresse du chef', () => {
    const texte = descriptionDeLaSuppressionAvecSonChef('Cabinet Vide', 'chef@cabinet.invalid')
    expect(texte).toContain('« Cabinet Vide »')
    expect(texte).toContain('chef@cabinet.invalid')
  })

  it('les deux champs sont ceux de la fonction', () => {
    expect(FONCTION).toContain(`${MARQUEUR_DU_CHEF_A_CONFIRMER}: chef.email,`)
    expect(FONCTION).toContain(`(corps as { ${CHAMP_DU_CHEF_CONFIRME}?: unknown }).${CHAMP_DU_CHEF_CONFIRME}`)
  })
})
