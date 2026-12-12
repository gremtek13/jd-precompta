import { describe, expect, it } from 'vitest'
import { calculerDeclaration2035 } from './declaration2035'
import { arrondirPourFormulaire, valeursDesCases } from './cases2035'
import { calculer2035SD } from './declaration2035SD'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { paiementsDesPieces } from './rattachement'
import { partsDuReleve } from './partsDuReleve'
import { cotisationsComptees } from './cotisationRapprochee'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { ANNEE, D, aLEuro, anneeTiree, categories, type AnneeTiree } from '../test/anneeBncTiree'

// UN RECALCUL INDÉPENDANT DE LA 2035 D'UN BNC EN TRÉSORERIE, NON ASSUJETTI (relecture adverse du 12/12/2026). Une année fictive
// tirée d'une graine fixe — le praticien exonéré du premier dossier réel : des honoraires au relevé, des dépenses payées dans
// l'année, l'année suivante, en deux fois à cheval sur le 31 décembre, rejetées puis reprises, un avoir, une part personnelle, un
// paiement partiel, une note de frais, les trois natures de cotisations, un bien amorti, un bien sorti, un véhicule au barème —
// recalculée ICI, en centimes entiers, sans aucune fonction du moteur ni de ses modules de calcul (seules les fonctions qui
// PRÉPARENT ses entrées, comme l'écran les prépare, sont appelées), puis confrontée case par case : au centime avant l'arrondi
// (`valeursDesCases`), à l'euro après (`arrondirPourFormulaire`), et la ligne 1 de la 2035-SD.
//
// LES RÈGLES RECALCULÉES, leurs sources :
// - recettes encaissées et dépenses payées dans l'année (CGI, art. 93, 1) ; TVA comprise pour un non-assujetti
//   (BOI-BNC-BASE-40-60-20, § 90) ; un rejet défait le paiement qu'il suit, à sa date ;
// - le reste d'un paiement partiel compte à la date de la facture (la supposition que l'application dit, `sans_paiement`) ;
// - la CSG déductible : 6,8 points des 9,7 de la CSG-CRDS (CGI, art. 154 quinquies, II), la CSG-CRDS entière hors de BK ;
// - la dotation linéaire prorata temporis en mois de 30 jours (BOI-BIC-AMT-20-20-20-10), arrêtée à la veille de la sortie ;
// - la plus-value d'un bien détenu moins de deux ans, toute à court terme (CGI, art. 39 duodecies ; BOI-BNC-BASE-30-30-10) ;
// - le barème kilométrique des revenus 2025, reconduit pour 2026 (5 CV : d × 0,357 + 1 395 de 5 001 à 20 000 km) ;
// - « ne pas porter les centimes » (2035-A-SD) ; la fraction d'euro égale à 0,50 comptée pour 1 (notice 2033-NOT-SD 2026, la
//   règle générale des tableaux fiscaux) ; chaque case alimentée arrondie seule, les totaux refaits sur les cases arrondies.
//
// L'année tirée et son recalcul vivent dans src/test/anneeBncTiree.ts, que src/lib/ecrituresDeLAnneeTiree.test.ts partage.

// Le formulaire recalculé : les cases alimentées, puis les totaux de la 2035-A et de la 2035-B (lignes 4, 7, 33 à 47, cadre 8).
function totaux(v: Map<string, number>): Map<string, number> {
  const r = new Map(v)
  const g = (c: string) => r.get(c) ?? 0
  r.set('AD', g('AA') - g('AB') - g('AC'))
  r.set('AG', g('AD') + g('AE') + g('AF'))
  r.set('BR', ['BA', 'BB', 'BC', 'BD', 'JY', 'BS', 'BV', 'BF', 'BG', 'BH', 'BJ', 'BK', 'BM', 'BN', 'BP'].reduce((s, c) => s + g(c), 0))
  r.set('CA', Math.max(0, g('AG') - g('BR')))
  r.set('CF', Math.max(0, g('BR') - g('AG')))
  r.set('CE', g('CA') + g('CB') + g('CC') + g('CD'))
  r.set('CN', g('CF') + g('CG') + g('CH') + g('CK') + g('CL') + g('CM'))
  r.set('CP', Math.max(0, g('CE') - g('CN')))
  r.set('CR', Math.max(0, g('CN') - g('CE')))
  const brut = g('CE') - g('CN') + g('BK') + g('BV') + g('DE') - g('DB')
  r.set('DD', Math.max(0, brut))
  r.set('DC', Math.max(0, -brut))
  return r
}

const CASES_CALCULEES = ['AD', 'AG', 'BR', 'CA', 'CF', 'CE', 'CN', 'CP', 'CR', 'DD', 'DC']
const DONT = ['BT', 'BZ', 'BY']

function laDeclaration(a: AnneeTiree) {
  return calculerDeclaration2035(
    ANNEE, a.pieces, categories, a.immobilisations, cotisationsComptees(a.cotisations, a.lignes, 'tresorerie'), a.vehicules, false,
    paiementsDesPieces(a.lignes, [], [], []), partsDuReleve(a.lignes, categories, [], false), [], PLAN_PAR_DEFAUT, ventesFactureesVides(D),
    { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, { etat: 'lues', parPiece: a.parts },
    { etat: 'lues', sorties: a.sorties }, VEHICULES_AU_REEL_ABSENTS,
  )
}

const GRAINES = Array.from({ length: 60 }, (_, i) => 20261212 + i * 7919)

describe('la 2035 d’un BNC exonéré en trésorerie, recalculée de façon indépendante', () => {
  it.each(GRAINES)('graine %i : chaque case au centime, puis à l’euro, et la ligne 1 de la 2035-SD', (graine) => {
    const a = anneeTiree(graine)
    const declaration = laDeclaration(a)
    // Rien d'écarté : chaque pièce de l'année a une catégorie à poste, un montant et une date.
    expect(declaration.exclusions.sansPoste).toEqual([])
    expect(declaration.exclusions.sansMontant).toEqual([])
    expect(declaration.exclusions.partsNonPartagees).toEqual([])
    expect(declaration.plusEtMoinsValues?.refus).toEqual([])

    const { valeurs, postesSansCase } = valeursDesCases(declaration, AUCUNE_SAISIE_2035)
    expect(postesSansCase).toEqual([])
    const attendu = totaux(a.attendu)

    // AU CENTIME, avant l'arrondi : chaque case que le recalcul connaît, et toutes les autres à zéro.
    for (const [code, centimes] of valeurs) {
      expect.soft(Math.round(centimes * 100), `case ${code}`).toBe(attendu.get(code) ?? 0)
    }
    // Le résultat du moteur, celui que l'écran montre : le bénéfice avant les plus-values (CE − CN sans CB ni CK, CH compris).
    const g = (c: string) => attendu.get(c) ?? 0
    expect(Math.round(declaration.resultat * 100)).toBe(g('AG') - g('BR') - g('CH'))

    // À L'EURO : chaque case alimentée arrondie seule (0,50 compté pour 1), les totaux refaits sur les cases arrondies.
    const formulaire = arrondirPourFormulaire(valeurs, ANNEE)
    const alimentees = new Map([...a.attendu].map(([c, x]) => [c, aLEuro(x)]))
    const attenduALEuro = totaux(alimentees)
    for (const [code, euro] of formulaire) {
      if (DONT.includes(code)) continue
      expect.soft(euro, `case ${code} à l’euro`).toBe(attenduALEuro.get(code) ?? 0)
    }
    // Les « dont » : leur arrondi ou l'euro en dessous (l'ajustement qui les garde sous leur porteuse), et jamais au-dessus d'elle.
    for (const code of DONT) {
      expect([aLEuro(a.attendu.get(code) ?? 0), aLEuro(a.attendu.get(code) ?? 0) - 1]).toContain(formulaire.get(code))
    }
    expect((formulaire.get('BT') ?? 0) + (formulaire.get('BZ') ?? 0)).toBeLessThanOrEqual(formulaire.get('BK') ?? 0)
    expect(formulaire.get('BY') ?? 0).toBeLessThanOrEqual(formulaire.get('BM') ?? 0)
    for (const code of CASES_CALCULEES) expect(formulaire.has(code)).toBe(true)

    // LA LIGNE 1 DE LA 2035-SD : CP ou CR de la 2035-B imprimée.
    const sd = calculer2035SD({ annee: ANNEE, formulaire, immobilisations: a.immobilisations, assujettiTva: false, vehiculesSousLeBareme: 0, sorties: { etat: 'lues', sorties: a.sorties } })
    expect(sd.benefice).toBe(attenduALEuro.get('CP'))
    expect(sd.deficit).toBe(attenduALEuro.get('CR'))
  })
})
