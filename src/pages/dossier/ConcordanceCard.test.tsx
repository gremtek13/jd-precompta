import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import '../../test/ecrans'
import ConcordanceCard from './ConcordanceCard'
import type { Concordance2035 } from '../../lib/concordance2035'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'

// LA CARTE DE CONCORDANCE (relecture adverse de l'onglet Clôture, 12/12/2026) : ce qu'aucun calcul pur ne voit — les mots qui
// disent ce qu'est le chiffre de la troisième colonne, et la précision d'un exercice validé, même quand tout concorde.

const concordance = (o: Partial<Concordance2035> = {}): Concordance2035 => ({
  annee: 2026, anterieurALOuverture: false,
  // Le cas de la relecture : un ordinateur de 3 000 €, cédé le 01/06/2026 pour 1 200 € — la 2035 porte CP = 200 € (la
  // plus-value en CB), et la différence de ses lignes, sans la plus-value, −416,67 €.
  declaration: { recettes: 0, depenses: 416.67, resultat: -416.67 },
  ecritures: { recettes: 0, depenses: 416.67, resultat: -416.67 },
  csgDeductible: 0, ecarts: [], concorde: true,
  ...o,
})

const texte = () => (document.body.textContent ?? '').replace(/[  ]/g, ' ')

describe('la carte de concordance', () => {
  it('ne nomme pas « Résultat » la différence des lignes, qui laisse les plus et moins-values hors d’elle', () => {
    render(<ConcordanceCard concordance={concordance()} comptesPartages={[]} lectureIncomplete={null} ouverture={null}
      figePar={null} plan={PLAN_PAR_DEFAUT} />)
    expect(screen.queryByRole('columnheader', { name: 'Résultat' })).toBeNull()
    expect(screen.getByRole('columnheader', { name: 'Recettes − dépenses des lignes' })).toBeTruthy()
    const cellules = [...document.querySelectorAll('tbody td')].map((td) => td.getAttribute('data-libelle'))
    expect(cellules).toEqual([null, 'Recettes', 'Dépenses', 'Recettes − dépenses des lignes', null, 'Recettes', 'Dépenses', 'Recettes − dépenses des lignes'])
    expect(texte()).toContain('ce n’est pas le bénéfice (CP) ni le déficit (CR) du formulaire')
    expect(texte()).toContain('ni les plus-values (CB) ni les moins-values (CK)')
  })

  it('un exercice validé qui concorde dit que la comparaison est recalculée aujourd’hui', () => {
    render(<ConcordanceCard concordance={concordance()} comptesPartages={[]} lectureIncomplete={null} ouverture={null}
      figePar="L'exercice 2026 est validé" plan={PLAN_PAR_DEFAUT} />)
    expect(texte()).toContain('La 2035 se retrouve dans les écritures')
    expect(texte()).toContain('recalculée aujourd’hui')
    expect(texte()).toContain('la 2035 qui fait foi est celle qui a été validée')
  })

  it('dit le prix d’une cession rangé à part sous son mouvement, et rien sans lui (CONC-SORTIE-Q1 (A))', () => {
    render(<ConcordanceCard comptesPartages={[]} lectureIncomplete={null} ouverture={null} figePar={null} plan={PLAN_PAR_DEFAUT}
      concordance={concordance({ prixDitsAPart: [{ cle: 'mouvement:l-prix', type: 'mouvement', id: 'l-prix', libelle: 'Crédit du relevé du 10/06/2026', date: '2026-06-10', effet: 1200 }] })} />)
    expect(texte()).toContain('Crédit du relevé du 10/06/2026 (10/06/2026) : 1 200,00 €. Le prix d’une cession encaissé au relevé, rangé en « prix de cession encaissé »')
    expect(texte()).toContain('Ce n’est pas un écart')
  })
  it('sans prix rangé à part, la carte d’hier', () => {
    render(<ConcordanceCard concordance={concordance({ prixDitsAPart: [] })} comptesPartages={[]} lectureIncomplete={null} ouverture={null}
      figePar={null} plan={PLAN_PAR_DEFAUT} />)
    expect(texte()).not.toContain('prix de cession encaissé')
  })
  it('un exercice ouvert qui concorde ne parle pas de recalcul', () => {
    render(<ConcordanceCard concordance={concordance()} comptesPartages={[]} lectureIncomplete={null} ouverture={null}
      figePar={null} plan={PLAN_PAR_DEFAUT} />)
    expect(texte()).not.toContain('recalculée aujourd’hui')
  })
})
