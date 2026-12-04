import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { refusTauxPositif } from './statutTva'
import { calculerLigne, calculerTotaux } from './montantsFacture'

// FACT2-Q1 ET FACT2-Q2 (relecture adverse de la facturation, 02/12/2026) : la migration PRÉPARÉE
// `montants_et_taux_a_la_validation` refuse, à la validation d'une facture, une ligne taxée d'une franchise ou d'un exonéré
// — sous les mots que l'écran dit avant le clic (`refusTauxPositif`) — puis un en-tête qui n'est pas la somme de ses lignes
// au centime. Éprouvée sur une réplique à 277 (HISTORIQUE.md, 02/12/2026) ; ici, ses mots confrontés à ceux de l'écran.

const MIGRATION = readFileSync(
  new URL('../../supabase/schema/20261203072427_montants_et_taux_a_la_validation.sql', import.meta.url), 'utf8')

/** Le texte du `raise exception` qui suit `if new.statut_tva = '<statut>'`, ou celui du refus de l'exonéré qui suit. */
function gabarit(statut: 'franchise' | 'exonere'): string {
  const corps = MIGRATION.slice(MIGRATION.search(/create\s+function\s+public\.garder_montants_a_la_validation/i))
  const messages = [...corps.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"))
  return statut === 'franchise' ? messages[0] : messages[1]
}

/** Le taux tel que la base l'écrit : `replace(trim_scale(taux)::text, '.', ',') || chr(160) || '%'`. */
function tauxDeLaBase(taux: number): string {
  return `${String(taux).replace('.', ',')} %`
}

describe('la ligne taxée d’une franchise ou d’un exonéré : la base dit les mots de l’écran (FACT2-Q2)', () => {
  it('les deux gabarits sont lus, chacun avec un seul trou', () => {
    for (const statut of ['franchise', 'exonere'] as const) {
      expect(gabarit(statut).split('%').length - 1).toBe(1)
    }
    expect(gabarit('franchise')).toMatch(/^Un dossier en franchise en base/)
    expect(gabarit('exonere')).toMatch(/^Un dossier exonéré/)
  })

  for (const taux of [20, 10, 5.5, 2.1, 0.9, 19.6]) {
    for (const statut of ['franchise', 'exonere'] as const) {
      it(`${statut}, ${taux} % : le message de la base est celui de refusTauxPositif`, () => {
        // La base (279, en production) garde « : change son statut de TVA. » ; l'écran dit depuis le vouvoiement des refus
        // « : son statut de TVA est à changer. » (cff49731). Seule cette fin diffère ; la rejoindre demande une migration.
        const FIN_DE_LA_BASE = 'change son statut de TVA.'
        const FIN_DE_L_ECRAN = 'son statut de TVA est à changer.'
        const dite = gabarit(statut).replace('%', tauxDeLaBase(taux))
        const ecran = refusTauxPositif(statut, taux)!
        expect(dite.endsWith(FIN_DE_LA_BASE) ? dite.slice(0, -FIN_DE_LA_BASE.length) + FIN_DE_L_ECRAN : dite).toBe(ecran)
      })
    }
  }

  it('un redevable, un statut à préciser, un taux nul : l’écran ne refuse rien, et la base ne juge que la franchise et l’exonéré', () => {
    expect(refusTauxPositif('redevable', 20)).toBeNull()
    expect(refusTauxPositif(null, 20)).toBeNull()
    expect(refusTauxPositif('exonere', 0)).toBeNull()
    expect(MIGRATION).toMatch(/new\.type = 'facture' and new\.statut_tva in \('franchise', 'exonere'\)/)
    expect(MIGRATION).toMatch(/l\.taux_tva > 0\s+order by l\.ordre/)
  })
})

describe('l’en-tête, somme de ses lignes au centime : ce que l’écran envoie passe le contrôle de la base (FACT2-Q1)', () => {
  // La base recompose l'en-tête par `centimes_ligne_facture`, ligne par ligne ; l'écran l'envoie par `calculerTotaux`. Une
  // facture que l'écran forme doit donc se valider : les deux calculs, confrontés sur des lignes où l'arrondi se joue.
  const lignes = [
    { quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 },
    { quantite: 0.5, prix_unitaire_ht: 32.05, taux_tva: 20 },
    { quantite: 3, prix_unitaire_ht: 0.335, taux_tva: 5.5 },
    { quantite: 1, prix_unitaire_ht: -12.5, taux_tva: 20 },
    { quantite: 7, prix_unitaire_ht: 1.123456, taux_tva: 10 },
  ]
  // `centimes_ligne_facture` lue sur une réplique à 277 pour ces lignes, dans l'ordre (HT/TVA en centimes) : 10000/2000
  // 1603/321 101/6 -1250/-250 786/79.
  const BASE = [[10000, 2000], [1603, 321], [101, 6], [-1250, -250], [786, 79]]

  it('le HT et la TVA de chaque ligne sont ceux de la base', () => {
    lignes.forEach((l, i) => {
      const ecran = calculerLigne(l.quantite, l.prix_unitaire_ht, l.taux_tva)
      expect([Math.round(ecran.montant_ht * 100), Math.round(ecran.montant_tva * 100)]).toEqual(BASE[i])
    })
  })

  it('l’en-tête que l’écran envoie est la somme que la base recompose', () => {
    const totaux = calculerTotaux(lignes)
    const ht = BASE.reduce((s, [h]) => s + h, 0)
    const tva = BASE.reduce((s, [, t]) => s + t, 0)
    expect([Math.round(totaux.montant_ht * 100), Math.round(totaux.montant_tva * 100), Math.round(totaux.montant_ttc * 100)])
      .toEqual([ht, tva, ht + tva])
  })

  it('la migration compare l’en-tête aux lignes dans le sens du document, un avoir négatif', () => {
    expect(MIGRATION).toMatch(/v_signe integer := case when new\.type = 'avoir' then -1 else 1 end/)
    expect(MIGRATION).toMatch(/centimes_ligne_facture\(l\.quantite, l\.prix_unitaire_ht, l\.taux_tva, new\.type = 'avoir'\)/)
    expect(MIGRATION).toMatch(/when \(new\.statut = 'validee' and old\.statut is distinct from 'validee'\)/)
  })
})
