import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CHAMP_DU_CHEF_CONFIRME, MARQUEUR_DU_CHEF_A_CONFIRMER, chefAConfirmerDe, chefAConfirmerDuRefus, corpsDeLaSuppression,
  descriptionDeLaSuppressionAvecSonChef, phraseDesReglesDuCabinet, REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE,
} from './suppressionDuCabinet'
import { migrationRangee } from '../test/schema'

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

// Relecture adverse du 25/12/2026 : la confirmation nomme les règles apprises « pour tout le cabinet » — tant que la préparée n° 101
// n'est pas collée, elles retiennent le cabinet ; collée, elles partent avec lui. Les deux états joués (ici, et sur l'écran par
// SuperAdminPage.test.tsx).
describe('les règles apprises « pour tout le cabinet », dites par la confirmation', () => {
  // prep-101#1 (01/01/2027) : rien ne forçait la levée du drapeau ; la 101 collée et rangée, drapeau baissé, la confirmation
  // annonçait un refus pendant que la suppression passait et emportait les règles. Le drapeau suit désormais le rangement de son
  // fichier dans supabase/schema/ : levé dans le même commit, ou ce test tombe (outils/preparees/tableau.json, la 101,
  // « drapeaux_au_rangement »).
  it('le drapeau de la préparée n° 101 suit son rangement dans l’export : baissé tant qu’elle n’y est pas, levé dans le même commit', () => {
    expect(REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE).toBe(migrationRangee('regles_du_cabinet_avec_lui'))
  })
  it('elles retiennent le cabinet (101 pas collée) : comptées, accordées, leur remède nommé', () => {
    expect(phraseDesReglesDuCabinet({ etat: 'lue', nombre: 1 }, false))
      .toBe('1 règle de catégorie apprise « pour tout le cabinet » le retient encore en base : tant qu’elle reste, la suppression est '
        + 'refusée, et aucun écran ne la retire. Elle se retire depuis le tableau de bord de Supabase (table tiers_categories_cabinet, '
        + 'celles de ce cabinet).')
    expect(phraseDesReglesDuCabinet({ etat: 'lue', nombre: 3 }, false))
      .toBe('3 règles de catégorie apprises « pour tout le cabinet » le retiennent encore en base : tant qu’elles restent, la suppression '
        + 'est refusée, et aucun écran ne les retire. Elles se retirent depuis le tableau de bord de Supabase (table '
        + 'tiers_categories_cabinet, celles de ce cabinet).')
  })
  it('elles partent avec lui (101 collée)', () => {
    expect(phraseDesReglesDuCabinet({ etat: 'lue', nombre: 1 }, true))
      .toBe('Part aussi avec lui, sans retour : 1 règle de catégorie apprise « pour tout le cabinet ».')
    expect(phraseDesReglesDuCabinet({ etat: 'lue', nombre: 2 }, true))
      .toBe('Partent aussi avec lui, sans retour : 2 règles de catégorie apprises « pour tout le cabinet ».')
  })
  it('aucune, seulement lue ; illisible, jamais zéro ; en cours, rien d’affirmé', () => {
    for (const leve of [false, true]) {
      expect(phraseDesReglesDuCabinet({ etat: 'lue', nombre: 0 }, leve)).toBe('Il n’a appris aucune règle de catégorie « pour tout le cabinet ».')
      expect(phraseDesReglesDuCabinet({ etat: 'en_cours' }, leve)).toBe('Ses règles de catégorie apprises « pour tout le cabinet » se comptent…')
      expect(phraseDesReglesDuCabinet({ etat: 'illisible', motif: 'compte refusé' }, leve))
        .toMatch(/^Ses règles de catégorie apprises « pour tout le cabinet » n’ont pas pu être comptées \(compte refusé\) : s’il en a, /)
    }
    expect(phraseDesReglesDuCabinet({ etat: 'illisible', motif: 'x' }, false)).toMatch(/elles le retiennent en base, et la suppression sera refusée\.$/)
    expect(phraseDesReglesDuCabinet({ etat: 'illisible', motif: 'x' }, true)).toMatch(/elles partent avec lui, sans retour\.$/)
  })
})
