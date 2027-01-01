import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { describe, expect, it } from 'vitest'
import {
  arrondirPourFormulaire,
  CASES_2035,
  CASE_PAR_CODE,
  CODES_RATTACHABLES,
  CODES_TOTALISES_BR,
  POSTES_COMPTES_OBLIGATOIRES,
  POSTES_PROPOSABLES,
  POSTES_RATTACHES,
  posteRattache,
  SECONDES_CASES,
  SECONDES_CASES_ADMISES_HORS_DONT,
  CODE_CARBURANT_DEPLACEMENTS,
  carburantSousLeBareme,
  caseDuPoste,
  casesNegatives,
  doublonFraisVehicules,
  estLePosteDesCotisations,
  incoherencesDesCases,
  LIBELLE_DE_LA_LIGNE,
  posteDuFormulaire,
  partDeBKSansNature,
  repartirEnCases,
  valeursDesCases,
} from './cases2035'
import { paiementsDesPieces } from './rattachement'
import { partsDuReleve } from './partsDuReleve'
import {
  calculerDeclaration2035, POSTE_AMORTISSEMENTS, POSTE_ARRONDIS_TVA_CHARGE, POSTE_ARRONDIS_TVA_PRODUIT, POSTE_COTISATIONS,
  POSTE_CSG_DEDUCTIBLE, POSTE_INDEMNITES_KM, POSTE_VENTES_FACTUREES,
} from './declaration2035'
import { POSTE_ASSURANCE_EMPRUNT, POSTE_INTERETS_EMPRUNT } from './echeanceEmprunt'
import type { Declaration2035, LigneDeclaration } from './declaration2035'
import type { Categorie, CotisationDeclaree, LigneBancaire, Piece, VehiculeDossier, VentilationBancaire } from './types'
import { cotisationsComptees } from './cotisationRapprochee'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'

const ligne = (o: Partial<LigneDeclaration>): LigneDeclaration =>
  ({ poste: 'Achats', nature: 'depense', montant: 100, nbPieces: 1, nbMouvements: 0, nbEncaissements: 0, ...o })

const declaration = (o: Partial<Declaration2035>): Declaration2035 => ({
  annee: 2025,
  recettes: [],
  depenses: [],
  totalRecettes: 0,
  totalDepenses: 0,
  resultat: 0,
  exclusions: {
    sansPoste: [], sansDate: [], sansMontant: [], mouvementsSansPoste: [], mouvementsHorsResultat: [], exemplairesDeFacturesSources: [],
    ventesFactureesEcartees: [], fraisSansPoste: [], recettesDeCaisseSansPoste: [], recettesDeCaisseSansProduit: [],
  },
  sansPaiementConnu: [],
  indemnitesKilometriques: null,
  contributions: [],
  ventesFactureesEnExcedent: [],
  ...o,
})

describe('table des cases — fidélité au formulaire', () => {
  it('donne exactement les quinze cases qui composent le total BR', () => {
    // La liste est dérivée du tableau (cadre dépenses, ni calculée ni « dont »). Ce test la fige :
    // si une case entre ou sort du total par accident, BR devient faux sans que rien ne le dise.
    expect([...CODES_TOTALISES_BR].sort()).toEqual(
      ['BA', 'BB', 'BC', 'BD', 'BF', 'BG', 'BH', 'BJ', 'BK', 'BM', 'BN', 'BP', 'BS', 'BV', 'JY'].sort(),
    )
  })

  it('n’attribue aucun code deux fois', () => {
    expect(CASE_PAR_CODE.size).toBe(CASES_2035.length)
  })

  it('rattache chaque case « dont » à une case qui existe vraiment', () => {
    for (const c of CASES_2035.filter((c) => c.sousCaseDe)) {
      expect(CASE_PAR_CODE.has(c.sousCaseDe!), `${c.code} → ${c.sousCaseDe}`).toBe(true)
    }
  })

  it('tient BH, BJ et BM pour des totaux groupés, pas pour les lignes en face desquelles ils sont imprimés', () => {
    // Le point sur lequel une lecture rapide du PDF se trompe : BH est aligné sur « petit outillage »
    // (ligne 19) mais couvre les lignes 17 à 22, faute de quoi les lignes 17, 18, 20, 21 et 22
    // n'auraient aucune case et ne pourraient jamais entrer dans BR (ligne 33 = total lignes 8 à 32).
    expect(CASE_PAR_CODE.get('BH')?.ligne).toBe('17 à 22')
    expect(CASE_PAR_CODE.get('BJ')?.ligne).toBe('23 et 24')
    expect(CASE_PAR_CODE.get('BM')?.ligne).toBe('26 à 30')
    for (const code of ['BH', 'BJ', 'BM']) expect(CODES_TOTALISES_BR).toContain(code)
  })

  it('place les amortissements sur le 2035-B, hors du total des dépenses', () => {
    // Ligne 41 du 2035-B, pas le cadre 3 : les compter dans BR gonflerait les dépenses du cadre 3 et
    // les ferait entrer une seconde fois par la ligne 45.
    expect(CASE_PAR_CODE.get('CH')?.formulaire).toBe('2035-B')
    expect(CODES_TOTALISES_BR).not.toContain('CH')
  })
})

// LES POSTES PROPOSÉS À UNE CATÉGORIE dont le poste n'atteint aucune case (Clôture, « Postes sans case ») : chacun doit
// atteindre une case — sinon la proposition reconduirait le défaut qu'elle corrige —, et aucun ne doit atteindre une case
// que le moteur calcule lui-même, où la même charge compterait deux fois.
describe('postes proposés pour corriger une catégorie', () => {
  it('atteignent tous une case, et jamais une case calculée par le moteur', () => {
    expect(POSTES_PROPOSABLES.length).toBeGreaterThanOrEqual(40)
    for (const poste of POSTES_PROPOSABLES) {
      const code = caseDuPoste(poste)?.code
      expect(code, poste).toBeTruthy()
      expect(['CH', 'BV'], poste).not.toContain(code)
    }
    expect(POSTES_PROPOSABLES).toContain('Achats')
    expect(POSTES_PROPOSABLES).toContain('Recettes')
    expect(POSTES_PROPOSABLES).not.toContain(POSTE_INDEMNITES_KM)
    expect(POSTES_PROPOSABLES).not.toContain(POSTE_AMORTISSEMENTS)
    expect(POSTES_PROPOSABLES).not.toContain(POSTE_CSG_DEDUCTIBLE)
    expect(new Set(POSTES_PROPOSABLES).size).toBe(POSTES_PROPOSABLES.length)
  })

  // COT-Q2 : le poste des échéances de l'onglet Cotisations n'est plus proposé — un prélèvement classé ainsi garderait sa
  // CSG-CRDS en BK. Une catégorie qui le porte déjà se compte comme hier : le poste reste dans le rattachement, en BK.
  it('ne proposent plus le poste des échéances de l’onglet Cotisations, qui garde sa case', () => {
    expect(POSTES_PROPOSABLES).not.toContain(POSTE_COTISATIONS)
    expect(caseDuPoste(POSTE_COTISATIONS)?.code).toBe('BK')
    // Le poste générique et les deux contrats facultatifs restent proposés.
    for (const poste of ['Charges sociales personnelles', 'Cotisations facultatives Madelin', "Plan d'épargne retraite"]) {
      expect(POSTES_PROPOSABLES, poste).toContain(poste)
    }
    expect(estLePosteDesCotisations('cotisations sociales PERSONNELLES')).toBe(true)
    expect(estLePosteDesCotisations('Charges sociales personnelles')).toBe(false)
    expect(estLePosteDesCotisations(null)).toBe(false)
  })
})

describe('rattachement poste → case', () => {
  it('rattache les neuf catégories par défaut du produit', () => {
    const attendu: [string, string][] = [
      ['Recettes', 'AA'],
      ['Achats', 'BA'],
      ['Loyers et charges locatives', 'BF'],
      ['Honoraires ne constituant pas des rétrocessions', 'BH'],
      ["Primes d'assurance", 'BH'],
      ['Frais de déplacement', 'BJ'],
      ['Frais de réception, de représentation', 'BM'],
      ['Frais financiers', 'BN'],
      ['Divers', 'BM'],
    ]
    for (const [poste, code] of attendu) {
      expect(caseDuPoste(poste)?.code, poste).toBe(code)
    }
  })

  it('rattache aussi les postes du moteur qui ne viennent pas d’une catégorie', () => {
    expect(caseDuPoste(POSTE_AMORTISSEMENTS)?.code).toBe('CH')
    expect(caseDuPoste(POSTE_COTISATIONS)?.code).toBe('BK')
    // L'arrondi de la liquidation de la TVA (lib/liquidationTva.ts) : un produit en gains divers, une charge en frais
    // divers de gestion — chacun dans le cadre de sa nature.
    expect(caseDuPoste(POSTE_ARRONDIS_TVA_PRODUIT)).toMatchObject({ code: 'AF', cadre: 'recettes' })
    expect(caseDuPoste(POSTE_ARRONDIS_TVA_CHARGE)).toMatchObject({ code: 'BM', cadre: 'depenses' })
  })

  it('ignore accents, casse et ponctuation du libellé saisi', () => {
    // Le poste est un champ libre tapé par le cabinet : « frais de reception de representation » doit
    // trouver la même case que le libellé officiel, sinon le rattachement dépend du clavier.
    expect(caseDuPoste('frais de reception de representation')?.code).toBe('BM')
    expect(caseDuPoste('  PRIMES D’ASSURANCE  ')?.code).toBe('BH')
  })

  it('ne rattache aucun poste à une case « dont »', () => {
    // Une case « dont » ne s'additionne pas : un poste qui y atterrirait sortirait du total sans que
    // rien ne le signale. Cotisations syndicales (ligne 29) doit donc viser BM, pas BY.
    expect(caseDuPoste('Cotisations syndicales et professionnelles')?.code).toBe('BM')
    for (const poste of ['Cotisations syndicales et professionnelles', POSTE_COTISATIONS, 'Location de matériel et de mobilier']) {
      expect(caseDuPoste(poste)?.sousCaseDe, poste).toBeUndefined()
    }
  })

  it('ne rattache aucun poste à une case calculée, une case « dont » ou une case du cadre 8', () => {
    // Sur la liste ENTIÈRE des rattachements, pas sur trois postes choisis. Une case calculée est
    // écrasée par son calcul, une case « dont » ne s'additionne pas, et le cadre 8 n'entre pas dans le
    // résultat : dans les trois cas, le montant d'un poste disparaîtrait de la déclaration.
    expect(CODES_RATTACHABLES.size).toBeGreaterThan(20)
    for (const code of CODES_RATTACHABLES) {
      const c = CASE_PAR_CODE.get(code)
      expect(c, code).toBeDefined()
      expect(c?.calculee, code).toBeUndefined()
      expect(c?.sousCaseDe, code).toBeUndefined()
      expect(c?.cadre, code).not.toBe('travailleursIndependants')
    }
  })

  it('laisse « Honoraires » tout court sans case', () => {
    // Recette ligne 1 chez le praticien, dépense ligne 21 chez celui qui les paie : trancher tout
    // seul reviendrait à choisir le sens d'un montant à pile ou face.
    expect(caseDuPoste('Honoraires')).toBeNull()
  })

  it('rend null sur un poste inconnu plutôt qu’une case au hasard', () => {
    expect(caseDuPoste('Poste maison inventé')).toBeNull()
  })
})

describe('répartition d’une déclaration dans les cases', () => {
  it('additionne dans une seule case les postes qui la partagent', () => {
    // Le cas concret du produit : « Honoraires ne constituant pas des rétrocessions » et
    // « Primes d'assurance » sont deux catégories mais un seul encadré du formulaire.
    const { cases } = repartirEnCases(declaration({
      depenses: [
        ligne({ poste: 'Honoraires ne constituant pas des rétrocessions', montant: 300, nbPieces: 21, nbMouvements: 2 }),
        ligne({ poste: "Primes d'assurance", montant: 200, nbPieces: 3, nbMouvements: 1 }),
      ],
    }))
    expect(cases).toHaveLength(1)
    expect(cases[0].case.code).toBe('BH')
    expect(cases[0].montant).toBe(500)
    expect(cases[0].nbPieces).toBe(24)
    // Les mouvements du relevé se comptent à part : leur preuve est le relevé, pas une pièce.
    expect(cases[0].nbMouvements).toBe(3)
    expect(cases[0].postes).toHaveLength(2)
  })

  // Les encaissements des ventes facturées aussi (étape VF7d) : leur preuve est le registre.
  it('additionne les encaissements des postes d’une case', () => {
    const { cases } = repartirEnCases(declaration({
      recettes: [
        // Le poste des ventes facturées d'abord : la case part de SES encaissements.
        ligne({ poste: POSTE_VENTES_FACTUREES, nature: 'recette', montant: 500, nbPieces: 0, nbMouvements: 0, nbEncaissements: 3 }),
        ligne({ poste: 'Recettes', nature: 'recette', montant: 300, nbPieces: 2, nbMouvements: 1, nbEncaissements: 0 }),
        ligne({ poste: 'Recettes', nature: 'recette', montant: 1, nbPieces: 0, nbMouvements: 0, nbEncaissements: 4 }),
      ],
      depenses: [],
    }))
    expect(cases.map((c) => [c.case.code, c.nbPieces, c.nbMouvements, c.nbEncaissements])).toEqual([['AA', 2, 1, 7]])
  })

  it('LA CSG DÉDUCTIBLE ATTERRIT EN BV, SÉPARÉE DE LA LIGNE 25', () => {
    // Sans ce test, retirer le rattachement `POSTE_CSG_DEDUCTIBLE → BV` laissait TOUT vert : le
    // moteur calculait bien les 680 €, et ils tombaient dans `postesSansCase` sans que rien ne le
    // vérifie — donc absents du formulaire, sur la case même que ce chantier existe pour remplir.
    const { cases, postesSansCase } = repartirEnCases(declaration({
      depenses: [
        ligne({ poste: POSTE_COTISATIONS, montant: 4030 }),
        ligne({ poste: POSTE_CSG_DEDUCTIBLE, montant: 680 }),
      ],
    }))
    expect(postesSansCase).toHaveLength(0)
    expect(cases.find((c) => c.case.code === 'BV')?.montant).toBe(680)
    // Et surtout PAS fondues dans la même case : BK et BV entrent toutes deux dans le total des
    // lignes 8 à 32, donc la CSG comptée dans les deux serait déduite deux fois.
    expect(cases.find((c) => c.case.code === 'BK')?.montant).toBe(4030)
  })

  it('remonte un poste sans case au lieu de le perdre', () => {
    const { cases, postesSansCase } = repartirEnCases(declaration({
      depenses: [ligne({ poste: 'Achats' }), ligne({ poste: 'Poste maison', montant: 42 })],
    }))
    expect(cases).toHaveLength(1)
    expect(postesSansCase).toHaveLength(1)
    expect(postesSansCase[0].raison).toBe('aucune case connue')
    expect(postesSansCase[0].ligne.montant).toBe(42)
  })

  it('refuse de mettre une dépense dans une case de recettes', () => {
    // Le rattachement se fait sur un libellé, le sens vient du type de pièce. Une dépense classée
    // « Recettes » compterait deux fois à l'envers dans le résultat.
    const { cases, postesSansCase } = repartirEnCases(declaration({
      depenses: [ligne({ poste: 'Recettes', montant: 100 })],
    }))
    expect(cases).toHaveLength(0)
    expect(postesSansCase[0].raison).toBe('case du mauvais sens')
    expect(postesSansCase[0].codeRefuse).toBe('AA')
  })

  it('rend les cases dans l’ordre du formulaire, pas dans l’ordre des montants', () => {
    const { cases } = repartirEnCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 10 })],
      depenses: [ligne({ poste: 'Frais financiers', montant: 9000 }), ligne({ poste: 'Achats', montant: 50 })],
    }))
    expect(cases.map((c) => c.case.code)).toEqual(['AA', 'BA', 'BN'])
  })
})

describe('valeurs des cases — l’addition du formulaire', () => {
  it('calcule AD, AG et BR à partir des cases alimentées', () => {
    const { valeurs } = valeursDesCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 10_000 })],
      depenses: [ligne({ poste: 'Achats', montant: 1000 }), ligne({ poste: 'Loyers et charges locatives', montant: 500 })],
    }), AUCUNE_SAISIE_2035)
    expect(valeurs.get('AD')).toBe(10_000)
    expect(valeurs.get('AG')).toBe(10_000)
    expect(valeurs.get('BR')).toBe(1500)
  })

  it('déduit les débours et les rétrocessions — des DÉPENSES, comptées en positif — du montant net des recettes', () => {
    // Relecture du 31/10/2026 : ce que reçoivent les lignes 2 et 3 est de l'argent versé, que le moteur range en dépense.
    const d = declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 10_000 })],
      depenses: [
        ligne({ poste: 'Débours', nature: 'depense', montant: 400 }),
        ligne({ poste: 'Honoraires rétrocédés', nature: 'depense', montant: 600 }),
      ],
    })
    const { valeurs, postesSansCase } = valeursDesCases(d, AUCUNE_SAISIE_2035)
    expect(postesSansCase).toEqual([])
    expect(valeurs.get('AA')).toBe(10_000)
    expect(valeurs.get('AB')).toBe(400)
    expect(valeurs.get('AC')).toBe(600)
    expect(valeurs.get('AD')).toBe(9000)
    expect(valeurs.get('AG')).toBe(9000)
    // Retranchées des recettes, elles n'entrent pas AUSSI au total des dépenses.
    expect(valeurs.get('BR')).toBe(0)
    expect(valeurs.get('CA')).toBe(9000)
  })

  it('refuse une RECETTE sous le poste des débours ou des rétrocessions : la retrancher l’ôterait du résultat', () => {
    const { valeurs, postesSansCase } = valeursDesCases(declaration({
      recettes: [
        ligne({ poste: 'Recettes', nature: 'recette', montant: 10_000 }),
        ligne({ poste: 'Débours', nature: 'recette', montant: 400 }),
        ligne({ poste: 'Honoraires rétrocédés', nature: 'recette', montant: 600 }),
      ],
    }), AUCUNE_SAISIE_2035)
    expect(postesSansCase.map((p) => [p.ligne.poste, p.raison, p.codeRefuse])).toEqual([
      ['Débours', 'case du mauvais sens', 'AB'],
      ['Honoraires rétrocédés', 'case du mauvais sens', 'AC'],
    ])
    expect(valeurs.get('AB')).toBe(0)
    expect(valeurs.get('AC')).toBe(0)
    expect(valeurs.get('AD')).toBe(10_000)
  })

  it('remplit l’excédent ou l’insuffisance, jamais les deux', () => {
    const benefice = valeursDesCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 10_000 })],
      depenses: [ligne({ poste: 'Achats', montant: 4000 })],
    }), AUCUNE_SAISIE_2035).valeurs
    expect(benefice.get('CA')).toBe(6000)
    expect(benefice.get('CF')).toBe(0)

    const deficit = valeursDesCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 1000 })],
      depenses: [ligne({ poste: 'Achats', montant: 4000 })],
    }), AUCUNE_SAISIE_2035).valeurs
    expect(deficit.get('CA')).toBe(0)
    expect(deficit.get('CF')).toBe(3000)
  })

  it('fait descendre les amortissements dans le résultat par la ligne 45, pas par BR', () => {
    const { valeurs } = valeursDesCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 10_000 })],
      depenses: [ligne({ poste: 'Achats', montant: 1000 }), ligne({ poste: POSTE_AMORTISSEMENTS, montant: 2000 })],
    }), AUCUNE_SAISIE_2035)
    expect(valeurs.get('BR')).toBe(1000)
    expect(valeurs.get('CH')).toBe(2000)
    expect(valeurs.get('CA')).toBe(9000)
    expect(valeurs.get('CN')).toBe(2000)
    expect(valeurs.get('CP')).toBe(7000)
    expect(valeurs.get('CR')).toBe(0)
  })

  it('remplit le déficit quand les charges dépassent les recettes', () => {
    const { valeurs } = valeursDesCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 1000 })],
      depenses: [ligne({ poste: 'Achats', montant: 1200 }), ligne({ poste: POSTE_AMORTISSEMENTS, montant: 500 })],
    }), AUCUNE_SAISIE_2035)
    expect(valeurs.get('CF')).toBe(200)
    expect(valeurs.get('CN')).toBe(700)
    expect(valeurs.get('CP')).toBe(0)
    expect(valeurs.get('CR')).toBe(700)
  })

  it('met un zéro dans toutes les cases, y compris celles qu’aucun poste n’alimente', () => {
    // Le PDF a besoin d'une valeur par case : un trou laisserait une case blanche là où le
    // formulaire attend un chiffre.
    const { valeurs } = valeursDesCases(declaration({}), AUCUNE_SAISIE_2035)
    for (const c of CASES_2035) expect(valeurs.get(c.code), c.code).toBe(0)
  })
})

describe('une case « dont » ne peut pas dépasser sa porteuse', () => {
  it('signale BW supérieure à BG', () => {
    // Notice 2035-NOT-SD, note (9) : BG porte le total des locations « y compris ces redevances »,
    // BW en isole la part « redevances de collaboration ». BW > BG est donc contradictoire.
    const [i] = incoherencesDesCases(new Map([['BW', 850], ['BG', 0]]))
    expect(i.porteuse.code).toBe('BG')
    expect(i.sousCases.map((c) => c.code)).toEqual(['BW'])
    expect(i.totalSousCases).toBe(850)
    expect(i.montantPorteuse).toBe(0)
  })

  it('additionne les sous-cases d’une même porteuse avant de comparer', () => {
    // BT, BZ et BU sont trois parts disjointes de BK : chacune passe seule, leur somme non.
    expect(incoherencesDesCases(new Map([['BT', 5000], ['BZ', 4000], ['BU', 3000], ['BK', 12_000]]))).toEqual([])
    const [i] = incoherencesDesCases(new Map([['BT', 5000], ['BZ', 4000], ['BU', 3000], ['BK', 11_000]]))
    expect(i.porteuse.code).toBe('BK')
    expect(i.totalSousCases).toBe(12_000)
  })

  it('accepte une sous-case égale à sa porteuse', () => {
    // Un praticien dont toute la location est une redevance de collaboration : BW = BG, c'est valide.
    expect(incoherencesDesCases(new Map([['BW', 850], ['BG', 850]]))).toEqual([])
  })

  it('ne dit rien quand aucune sous-case n’est renseignée', () => {
    // Le cas normal : le moteur ne remplit jamais une case « dont ». Une porteuse seule est valide.
    expect(incoherencesDesCases(new Map([['BG', 9000], ['BK', 14_800]]))).toEqual([])
    expect(incoherencesDesCases(new Map())).toEqual([])
  })

  it('ne se déclenche pas sur un écart d’arrondi', () => {
    expect(incoherencesDesCases(new Map([['BW', 850.004], ['BG', 850]]))).toEqual([])
  })
})

describe('arrondi à l’euro — le formulaire doit s’additionner', () => {
  it('recalcule les totaux à partir des cases arrondies', () => {
    // Trois cases à 0,50 € : arrondies indépendamment elles font 1 + 1 + 1 = 3, alors que la somme
    // exacte arrondie ferait 2. Le formulaire imprimé doit tomber juste colonne par colonne, donc
    // c'est bien 3 qu'on attend — un contrôleur qui additionne la colonne doit retrouver le total.
    const valeurs = new Map<string, number>([['BA', 0.5], ['BF', 0.5], ['BN', 0.5]])
    const arrondies = arrondirPourFormulaire(valeurs, 2025)
    expect(arrondies.get('BA')).toBe(1)
    expect(arrondies.get('BR')).toBe(3)
  })

  it('ne laisse aucun centime dans une case', () => {
    const { valeurs } = valeursDesCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 10_000.49 })],
      depenses: [ligne({ poste: 'Achats', montant: 1234.56 })],
    }), AUCUNE_SAISIE_2035)
    const arrondies = arrondirPourFormulaire(valeurs, 2025)
    for (const [code, montant] of arrondies) expect(Number.isInteger(montant), `${code} = ${montant}`).toBe(true)
    expect(arrondies.get('AA')).toBe(10_000)
    expect(arrondies.get('BA')).toBe(1235)
    expect(arrondies.get('CA')).toBe(8765)
  })
  it('arrondit une case négative comme sa valeur absolue, 0,50 € compté pour 1 (2035-ARRONDI-Q2)', () => {
    // Avant : `Math.round(-12.5)` imprimait −12, quand la 2033 imprime −13.
    const arrondies = arrondirPourFormulaire(new Map<string, number>([['BA', -12.5], ['BF', 3.5], ['BN', -0.49]]), 2025)
    expect(arrondies.get('BA')).toBe(-13)
    expect(arrondies.get('BF')).toBe(4)
    expect(Object.is(arrondies.get('BN'), 0)).toBe(true)
    expect(arrondies.get('BR')).toBe(-9)
  })
})

describe('bout en bout depuis les pièces', () => {
  const categories = [
    { id: 'c-hono', poste_2035: 'Honoraires ne constituant pas des rétrocessions' },
    { id: 'c-assur', poste_2035: "Primes d'assurance" },
    { id: 'c-vente', poste_2035: 'Recettes' },
  ] as Categorie[]
  const piece = (o: Partial<Piece>): Piece =>
    ({ statut: 'validee', type_piece: 'achat', date_piece: '2025-06-15', montant_ht: 100, montant_ttc: 120, ...o }) as Piece

  it('conduit des pièces validées jusqu’aux cases du formulaire', () => {
    // Le vrai chemin : pièce → catégorie → poste → case. Le tester d'un bout à l'autre attrape les
    // ruptures de contrat entre le moteur et ce rattachement, qu'aucun des deux ne verrait seul.
    const d = calculerDeclaration2035(2025, [
      piece({ id: 'a', categorie_id: 'c-hono', montant_ht: 800 }),
      piece({ id: 'b', categorie_id: 'c-assur', montant_ht: 200 }),
      piece({ id: 'c', categorie_id: 'c-vente', type_piece: 'vente', montant_ht: 5000 }),
    ], categories, [], [], [], true, new Map(), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)

    const { valeurs, postesSansCase } = valeursDesCases(d, AUCUNE_SAISIE_2035)
    expect(postesSansCase).toEqual([])
    expect(valeurs.get('AA')).toBe(5000)
    expect(valeurs.get('BH')).toBe(1000)
    expect(valeurs.get('BR')).toBe(1000)
    expect(valeurs.get('CP')).toBe(4000)
  })

  it('une vente rangée dans une catégorie de dépense n’entre pas dans sa case : elle est dite du mauvais sens', () => {
    // Le moteur tenait ses lignes par libellé : la vente fusionnait avec la dépense du même poste, et
    // `cadreCompatible` ne voyait plus qu'une ligne — de dépense si l'achat venait d'abord, et les 300 € de
    // recette entraient alors en BH, déduits au lieu d'être imposés. Dans les deux ordres, puisque c'était
    // le premier venu qui donnait sa nature à la ligne.
    const achat = piece({ id: 'a', categorie_id: 'c-hono', montant_ht: 800 })
    const vente = piece({ id: 'v', categorie_id: 'c-hono', type_piece: 'vente', montant_ht: 300 })
    for (const pieces of [[achat, vente], [vente, achat]]) {
      const { valeurs, postesSansCase } = valeursDesCases(calculerDeclaration2035(2025, pieces, categories, [], [], [], true, new Map(), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS), AUCUNE_SAISIE_2035)
      expect(valeurs.get('BH')).toBe(800)
      expect(valeurs.get('AA')).toBe(0)
      expect(postesSansCase.map((p) => [p.ligne.nature, p.ligne.montant, p.raison, p.codeRefuse]))
        .toEqual([['recette', 300, 'case du mauvais sens', 'BH']])
    }
  })
})

describe('le barème kilométrique arrive en case BJ', () => {
  const vehicule = (o: Partial<VehiculeDossier>): VehiculeDossier =>
    ({
      id: 'v', annee: 2025, type: 'voiture', puissance_fiscale: 6, motorisation: 'thermique',
      km_professionnel: 4000, ...o,
    }) as VehiculeDossier

  it('porte le « total A » du cadre 7 ligne 23, comme le dit le formulaire', () => {
    // Le bas du 2035-B : « Total A à reporter ligne 23 de l'annexe 2035 A ». Ligne 23 = BJ.
    const d = calculerDeclaration2035(2025, [], [], [], [], [vehicule({})], true, new Map(), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)
    const { valeurs, postesSansCase } = valeursDesCases(d, AUCUNE_SAISIE_2035)
    expect(postesSansCase).toEqual([])
    expect(valeurs.get('BJ')).toBe(2660)
    // Et il compte bien dans le total des dépenses : une case BJ remplie mais hors de BR ne
    // déduirait rien du tout.
    expect(valeurs.get('BR')).toBe(2660)
  })

  it('s’additionne aux autres frais de déplacement de la ligne 24', () => {
    // BJ est un total groupé sur deux lignes : le forfait véhicule ligne 23, le train et l'hôtel
    // ligne 24. Les deux coexistent, et la case doit porter leur somme.
    const categories = [{ id: 'c-depl', poste_2035: 'Autres frais de déplacements' }] as Categorie[]
    const piece = {
      id: 'train', statut: 'validee', type_piece: 'achat', date_piece: '2025-04-02',
      montant_ht: 340, montant_ttc: 340, categorie_id: 'c-depl',
    } as Piece
    const d = calculerDeclaration2035(2025, [piece], categories, [], [], [vehicule({})], true, new Map(), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)
    expect(valeursDesCases(d, AUCUNE_SAISIE_2035).valeurs.get('BJ')).toBe(2660 + 340)
  })
})

describe('doublonFraisVehicules — le forfait et le réel ne cohabitent pas', () => {
  it('signale des frais de véhicule au réel à côté du barème', () => {
    // Les deux tombent dans BJ, donc la même dépense y est comptée deux fois — et la case n'affiche
    // qu'un total qui ne dit pas de quoi il est fait. Note (12) de la notice.
    const doublon = doublonFraisVehicules(declaration({
      depenses: [
        ligne({ poste: POSTE_INDEMNITES_KM, montant: 2660, nbPieces: 0 }),
        ligne({ poste: 'Frais de véhicules', montant: 1200, nbPieces: 7 }),
      ],
    }))
    expect(doublon?.montantIndemnites).toBe(2660)
    expect(doublon?.totalPostes).toBe(1200)
    expect(doublon?.postes.map((p) => p.poste)).toEqual(['Frais de véhicules'])
  })

  it('ne crie pas au loup sur les autres frais de déplacements', () => {
    // Train, hôtel, taxi : la ligne 24 cohabite tout à fait légitimement avec le forfait, qui ne
    // couvre que le véhicule. Un avertissement qui se trompe souvent finit par ne plus être lu.
    expect(doublonFraisVehicules(declaration({
      depenses: [
        ligne({ poste: POSTE_INDEMNITES_KM, montant: 2660 }),
        ligne({ poste: 'Autres frais de déplacements', montant: 340 }),
      ],
    }))).toBeNull()
  })

  it('ne dit rien d’un forfait nul', () => {
    // Un véhicule déclaré sans trajet professionnel ne déduit rien : il ne fait donc double emploi
    // avec rien. Signaler ce cas enverrait le cabinet chercher un doublon qui n'existe pas.
    expect(doublonFraisVehicules(declaration({
      depenses: [
        ligne({ poste: POSTE_INDEMNITES_KM, montant: 0 }),
        ligne({ poste: 'Frais de véhicules', montant: 1200 }),
      ],
    }))).toBeNull()
  })

  it('ne dit rien sans barème kilométrique', () => {
    // Des frais de véhicule au réel tout seuls, c'est le régime réel : parfaitement régulier.
    expect(doublonFraisVehicules(declaration({
      depenses: [ligne({ poste: 'Frais de véhicules', montant: 1200 })],
    }))).toBeNull()
  })

  it('reconnaît le poste malgré l’accent, le pluriel et la casse', () => {
    // Le poste est un texte libre recopié par le cabinet. Comparer brut laisserait passer le
    // doublon sur « FRAIS DE VEHICULE », qui est pourtant le même.
    for (const poste of ['FRAIS DE VEHICULE', 'frais de véhicules', 'Carburant']) {
      expect(doublonFraisVehicules(declaration({
        depenses: [ligne({ poste: POSTE_INDEMNITES_KM, montant: 2660 }), ligne({ poste, montant: 900 })],
      }))?.totalPostes).toBe(900)
    }
  })

  it('additionne plusieurs postes au réel', () => {
    expect(doublonFraisVehicules(declaration({
      depenses: [
        ligne({ poste: POSTE_INDEMNITES_KM, montant: 2660 }),
        ligne({ poste: 'Frais de véhicules', montant: 1200 }),
        ligne({ poste: 'Carburant', montant: 800.5 }),
      ],
    }))?.totalPostes).toBe(2000.5)
  })
})

// ── Cadre 8 du 2035-B : le revenu brut social ────────────────────────────────────────────────────
// Notice 2035-NOT-SD 2026, renvoi (26) : CE − CN + BK + BV (+ exonérations de la ligne 43) + DE − DB.
// Autrement dit le résultat fiscal, auquel on rend les charges sociales personnelles et la CSG
// déductible. L'Urssaf applique ensuite son abattement de 26 % : il ne doit apparaître nulle part ici.
describe('cadre 8 — le revenu brut social des travailleurs indépendants', () => {
  const cotisation = (o: Partial<CotisationDeclaree> = {}): CotisationDeclaree => ({
    id: 'c-1', dossier_id: 'd-1', echeance: '2025-03-05',
    montant_appele: 10_000, montant_verse: 10_000, montant_csg_crds: null,
    previsionnel: false, created_at: '2025-03-05T09:00:00Z', paiement_personnel_le: null, ...o,
  })

  it('porte quatre cases au 2035-B, à partir des revenus 2025 : DE et DB saisies, DC et DD calculées', () => {
    const cadre8 = CASES_2035.filter((c) => c.cadre === 'travailleursIndependants')
    // Dans l'ordre imprimé : c'est l'ordre d'affichage de l'écran.
    expect(cadre8.map((c) => c.code)).toEqual(['DE', 'DB', 'DC', 'DD'])
    for (const c of cadre8) {
      expect(c.formulaire, c.code).toBe('2035-B')
      expect(c.depuisExercice, c.code).toBe(2025)
    }
    expect(CASE_PAR_CODE.get('DE')?.saisieCabinet).toBe(true)
    expect(CASE_PAR_CODE.get('DB')?.saisieCabinet).toBe(true)
    expect(CASE_PAR_CODE.get('DC')?.calculee).toBeTruthy()
    expect(CASE_PAR_CODE.get('DD')?.calculee).toBeTruthy()
    // Aucune autre case ne dépend d'un exercice : le filtre de l'écran ne doit rien cacher d'autre.
    expect(CASES_2035.filter((c) => c.depuisExercice !== undefined).map((c) => c.code)).toEqual(['DE', 'DB', 'DC', 'DD'])
  })

  it('rend au résultat les charges sociales personnelles et la CSG déductible, pas les amortissements', () => {
    const { valeurs } = valeursDesCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 80_000 })],
      depenses: [
        ligne({ poste: 'Achats', montant: 16_500 }),
        ligne({ poste: POSTE_COTISATIONS, montant: 12_000 }),
        ligne({ poste: POSTE_CSG_DEDUCTIBLE, montant: 1500 }),
        ligne({ poste: POSTE_AMORTISSEMENTS, montant: 2000 }),
      ],
    }), AUCUNE_SAISIE_2035)
    expect(valeurs.get('CP')).toBe(48_000)
    // 48 000 + 12 000 (BK) + 1 500 (BV) — et surtout pas l'abattement de 26 % de l'Urssaf.
    expect(valeurs.get('DD')).toBe(61_500)
    expect(valeurs.get('DC')).toBe(0)
  })

  it('reste positif sur un déficit fiscal que les seules cotisations ont creusé', () => {
    // Le déficit fiscal n'est pas un revenu social négatif : les cotisations, retranchées pour le
    // fisc, reviennent dans l'assiette sociale. Lire CR pour remplir DC serait faux.
    const { valeurs } = valeursDesCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 10_000 })],
      depenses: [ligne({ poste: POSTE_COTISATIONS, montant: 12_000 })],
    }), AUCUNE_SAISIE_2035)
    expect(valeurs.get('CR')).toBe(2000)
    expect(valeurs.get('DD')).toBe(10_000)
    expect(valeurs.get('DC')).toBe(0)
  })

  it('porte un revenu négatif en DC, sans signe, et laisse DD à zéro', () => {
    // Deux cases exclusives pour un seul montant, comme CP et CR : la case dit déjà « négatif ».
    const { valeurs } = valeursDesCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 1000 })],
      depenses: [ligne({ poste: 'Achats', montant: 5000 }), ligne({ poste: POSTE_COTISATIONS, montant: 500 })],
    }), AUCUNE_SAISIE_2035)
    expect(valeurs.get('CR')).toBe(4500)
    expect(valeurs.get('DC')).toBe(4000)
    expect(valeurs.get('DD')).toBe(0)
  })

  it('ne dépend pas de la ventilation de la CSG-CRDS', () => {
    // Le cas de toute la production aujourd'hui : aucune cotisation ventilée. Non ventilée, la
    // CSG-CRDS reste entière en BK ; ventilée, sa part déductible passe en BV et le reste sort de la
    // déclaration. Le résultat fiscal change (290 € de moins déduits), le revenu brut social non.
    const categories = [{ id: 'c-rec', poste_2035: 'Recettes' }] as Categorie[]
    const recette = { id: 'r', statut: 'validee', type_piece: 'vente', date_piece: '2025-06-15', montant_ht: 50_000, montant_ttc: 50_000, categorie_id: 'c-rec' } as Piece
    const avec = (montant_csg_crds: number | null) =>
      valeursDesCases(calculerDeclaration2035(2025, [recette], categories, [], cotisationsComptees([cotisation({ montant_csg_crds })], [], 'tresorerie'), [], true, new Map(), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS), AUCUNE_SAISIE_2035).valeurs

    const brute = avec(null)
    const ventilee = avec(970)
    expect(brute.get('BK')).toBe(10_000)
    expect(brute.get('BV')).toBe(0)
    expect(ventilee.get('BK')).toBe(9030)
    expect(ventilee.get('BV')).toBe(680)
    expect(brute.get('CP')).toBe(40_000)
    expect(ventilee.get('CP')).toBe(40_290)
    expect(brute.get('DD')).toBe(50_000)
    expect(ventilee.get('DD')).toBe(50_000)
  })

  it('rajoute DE et retranche DB', () => {
    // Aucun écran ne les saisit encore (plus-values exonérées, intéressement, indemnités journalières
    // comptées en gains divers…) : c'est le seul endroit où un signe inversé ne se verrait pas.
    const arrondies = arrondirPourFormulaire(new Map([['AA', 10_000], ['DE', 300], ['DB', 1000]]), 2025)
    expect(arrondies.get('CP')).toBe(10_000)
    expect(arrondies.get('DD')).toBe(9300)
  })

  it('reste vide avant les revenus 2025, que le formulaire de ces années ne demande pas', () => {
    const avant = valeursDesCases(declaration({
      annee: 2024,
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 80_000 })],
      depenses: [ligne({ poste: POSTE_COTISATIONS, montant: 12_000 })],
    }), AUCUNE_SAISIE_2035).valeurs
    expect(avant.get('CP')).toBe(68_000)
    expect(avant.get('DD')).toBe(0)
    expect(avant.get('DC')).toBe(0)
    // Et symétriquement : la même déclaration en 2025 le remplit. Sans ce garde, « vide avant 2025 »
    // serait satisfait par un calcul qui ne remplit jamais rien.
    const apres = valeursDesCases(declaration({
      annee: 2025,
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 80_000 })],
      depenses: [ligne({ poste: POSTE_COTISATIONS, montant: 12_000 })],
    }), AUCUNE_SAISIE_2035).valeurs
    expect(apres.get('DD')).toBe(80_000)
  })

  it('se recalcule sur les cases arrondies, pour que le formulaire s’additionne', () => {
    // Résultat 7 765,44 plus BK 1 000,49 : 8 765,93 au centime, donc 8 766 arrondi d'un bloc. Mais le
    // formulaire imprime AA 10 000, BA 1 235 et BK 1 000 : un contrôleur qui refait le renvoi (26)
    // sur les cases imprimées trouve 8 765, et c'est ce que DD doit porter.
    const { valeurs } = valeursDesCases(declaration({
      recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 10_000.49 })],
      depenses: [ligne({ poste: 'Achats', montant: 1234.56 }), ligne({ poste: POSTE_COTISATIONS, montant: 1000.49 })],
    }), AUCUNE_SAISIE_2035)
    expect(valeurs.get('DD')).toBe(8765.93)
    const arrondies = arrondirPourFormulaire(valeurs, 2025)
    expect(arrondies.get('CP')).toBe(7765)
    expect(arrondies.get('DD')).toBe(8765)
    expect(arrondies.get('DC')).toBe(0)
    // L'exercice passé à l'arrondi décide lui aussi : avant 2025, rien n'est écrit au cadre 8.
    expect(arrondirPourFormulaire(valeurs, 2024).get('DD')).toBe(0)
  })
})

// UNE CASE NÉGATIVE NE SE DÉPOSE PAS : un poste que ses remboursements font passer sous zéro garde son signe
// (lib/declaration2035.ts), et quand il emporte sa case, l'écran le dit avec les postes qui la font.
describe('casesNegatives', () => {
  it('rend une case que ses postes font passer sous zéro, avec ces postes', () => {
    const d = declaration({ depenses: [ligne({ poste: 'Frais financiers', montant: -3 })] })
    expect(casesNegatives(d).map((c) => [c.case.code, c.montant, c.postes])).toEqual([['BN', -3, ['Frais financiers']]])
  })

  it('se tait sur un poste négatif qu’une case positive absorbe', () => {
    // Des honoraires payés et une prime d'assurance remboursée, tous deux en BH : la case reste juste.
    const d = declaration({
      depenses: [
        ligne({ poste: 'Honoraires ne constituant pas des rétrocessions', montant: 500 }),
        ligne({ poste: "Primes d'assurance", montant: -30 }),
      ],
    })
    expect(casesNegatives(d)).toEqual([])
    expect(valeursDesCases(d, AUCUNE_SAISIE_2035).valeurs.get('BH')).toBe(470)
  })

  it('se tait sur une case que ses postes ramènent à zéro : zéro n’est pas négatif', () => {
    const d = declaration({
      depenses: [
        ligne({ poste: 'Honoraires ne constituant pas des rétrocessions', montant: 30 }),
        ligne({ poste: "Primes d'assurance", montant: -30 }),
      ],
    })
    expect(casesNegatives(d)).toEqual([])
  })

  it('une recette négative aussi', () => {
    const d = declaration({ recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: -40 })] })
    expect(casesNegatives(d).map((c) => c.case.code)).toEqual(['AA'])
  })
})

// LES SECONDES CASES (étape 2035S1, le 01/11/2026). Un poste rejoint toujours une porteuse ; un « dont » ne lui est
// qu'AJOUTÉ — BY, BW, BZ, BU —, comme DB derrière AF pour les indemnités journalières ; BT vient des échéances de l'onglet
// Cotisations. Sources : la notice 2035-NOT-SD 2026, p. 1 (BZ, BU), renvois (9) (BW), (13) (BT), (25) (DB).
describe('les secondes cases qu’un poste alimente aussi', () => {
  const contribution = (id: string, centimes: number, ligneId: string | null): Declaration2035['contributions'][number] => ({
    source: {
      type: 'cotisation', id, cotisation: { id } as CotisationDeclaree, paiementPersonnel: null, refus: null,
      ligne: ligneId === null ? null : ({ id: ligneId } as NonNullable<Extract<Declaration2035['contributions'][number]['source'], { type: 'cotisation' }>['ligne']>),
    },
    poste: POSTE_COTISATIONS, nature: 'depense', compte: '646000', centimes,
  })

  it('chaque seconde case est un « dont » de sa porteuse, ou DB derrière AF — jamais une porteuse ni une case calculée', () => {
    expect([...SECONDES_CASES.values()].map((s) => s.aussi).sort()).toEqual(['BU', 'BW', 'BY', 'BZ', 'DB'])
    for (const [poste, { porteuse, aussi }] of SECONDES_CASES) {
      expect(caseDuPoste(poste)?.code, poste).toBe(porteuse)
      const c = CASE_PAR_CODE.get(aussi)
      expect(c, poste).toBeDefined()
      expect(c?.calculee, poste).toBeUndefined()
      expect(CODES_RATTACHABLES.has(aussi), poste).toBe(false)
      const horsDont = SECONDES_CASES_ADMISES_HORS_DONT.some((a) => a.porteuse === porteuse && a.aussi === aussi)
      expect(c?.sousCaseDe === porteuse || horsDont, `${poste} : ${porteuse} → ${aussi}`).toBe(true)
    }
  })

  it('les quatre postes neufs ont leur case, et sont proposés aux catégories sans case', () => {
    for (const [poste, code] of [
      ['Redevances de collaboration', 'BG'], ['Cotisations facultatives Madelin', 'BK'], ["Plan d'épargne retraite", 'BK'],
      ['Indemnités journalières', 'AF'],
    ] as const) {
      expect(caseDuPoste(poste)?.code, poste).toBe(code)
      expect(POSTES_PROPOSABLES, poste).toContain(poste)
    }
  })

  // Les listes fermées de FEC22b et du filet les portent depuis le 01/11/2026 (champsBncFiges.test.ts les confronte) : la
  // NatOp de leurs lignes porte la nature et le poste, comme celle des autres postes — sous la nature de leur cadre seule.
  it('dans les listes du FEC, comme les autres postes : leur poste se lit sous la nature de leur cadre, et sous elle seule', () => {
    for (const [poste, nature, autre] of [
      ['Redevances de collaboration', 'depense', 'recette'], ['Cotisations facultatives Madelin', 'depense', 'recette'],
      ["Plan d'épargne retraite", 'depense', 'recette'], ['Indemnités journalières', 'recette', 'depense'],
    ] as const) {
      expect(POSTES_RATTACHES, poste).toContain(poste)
      expect(posteRattache(poste, nature), poste).toBe(poste)
      expect(posteRattache(poste, autre), poste).toBeNull()
    }
    // Aucun poste que Clôture propose n'est tenu hors de la liste que la base copie.
    expect(POSTES_PROPOSABLES.filter((p) => !POSTES_RATTACHES.includes(p))).toEqual([])
    expect(posteRattache('Cotisations syndicales et professionnelles', 'depense')).toBe('Cotisations syndicales et professionnelles')
  })

  it('ajoute le montant à la seconde case sans le retirer de la porteuse, et ne compte pas deux fois', () => {
    const d = declaration({
      depenses: [
        ligne({ poste: 'Cotisations syndicales et professionnelles', montant: 180 }),
        ligne({ poste: 'Fournitures de bureau', montant: 20 }),
        ligne({ poste: 'Redevances de collaboration', montant: 2_400 }),
        ligne({ poste: 'Location de matériel et de mobilier', montant: 600 }),
        ligne({ poste: 'Cotisations facultatives Madelin', montant: 1_200 }),
        ligne({ poste: "Plan d'épargne retraite", montant: 800 }),
      ],
    })
    const { valeurs } = valeursDesCases(d, AUCUNE_SAISIE_2035)
    expect(['BM', 'BY', 'BG', 'BW', 'BK', 'BZ', 'BU'].map((c) => valeurs.get(c))).toEqual([200, 180, 3_000, 2_400, 2_000, 1_200, 800])
    // BR, la somme des porteuses : les « dont » n'y entrent pas.
    expect(valeurs.get('BR')).toBe(5_200)
    expect(repartirEnCases(d).secondes.map((s) => s.case.code)).toEqual(['BW', 'BZ', 'BU', 'BY'])
    expect(repartirEnCases(d).cases.map((s) => s.case.code)).toEqual(['BG', 'BK', 'BM'])
    expect(incoherencesDesCases(valeurs)).toEqual([])
    // BK n'est faite que du Madelin et du plan d'épargne retraite : rien n'en reste sans nature.
    expect(partDeBKSansNature(valeurs)).toBe(0)
  })

  it('BT ne compte que les échéances de l’onglet Cotisations, jamais une catégorie au même poste ni le poste générique', () => {
    const d = declaration({
      depenses: [
        // La ligne du poste porte 9 000 € d'échéances et 500 € d'une catégorie que le cabinet a nommée comme le poste.
        ligne({ poste: POSTE_COTISATIONS, montant: 9_500 }),
        ligne({ poste: 'Charges sociales personnelles', montant: 1_200 }),
      ],
      contributions: [
        contribution('c1', 600_000, 'prlv-1'), contribution('c2', 300_000, null),
        { source: { type: 'piece', id: 'p1', piece: { id: 'p1' } as Piece }, poste: POSTE_COTISATIONS, nature: 'depense', compte: '646100', centimes: 50_000 },
      ],
    })
    const { valeurs } = valeursDesCases(d, AUCUNE_SAISIE_2035)
    expect(valeurs.get('BK')).toBe(10_700)
    expect(valeurs.get('BT')).toBe(9_000)
    expect(partDeBKSansNature(valeurs)).toBe(1_700)
    expect(repartirEnCases(d).secondes).toEqual([expect.objectContaining({ montant: 9_000, nbMouvements: 1, postes: [POSTE_COTISATIONS] })])
    // 2035S-Q2, (A) : aucun poste compté obligatoire en plus des échéances.
    expect(POSTES_COMPTES_OBLIGATOIRES).toEqual([])
  })

  it('BT depuis le moteur : les échéances, leur CSG-CRDS sortie comme de BK', () => {
    const cotisations: CotisationDeclaree[] = [{
      id: 'c1', dossier_id: 'd1', echeance: '2025-03-05', montant_appele: 1_000, montant_verse: null, montant_csg_crds: 97,
      created_at: '2025-01-05T09:00:00Z', previsionnel: false, paiement_personnel_le: null,
    }]
    const d = calculerDeclaration2035(
      2025, [], [], [], cotisationsComptees(cotisations, [], 'tresorerie'), [], false, paiementsDesPieces([], [], [], []),
      partsDuReleve([], [], [], false), [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
    )
    const { valeurs } = valeursDesCases(d, AUCUNE_SAISIE_2035)
    expect(valeurs.get('BK')).toBe(903)
    expect(valeurs.get('BT')).toBe(903)
    expect(valeurs.get('BV')).toBe(68)
    expect(partDeBKSansNature(valeurs)).toBe(0)
  })

  it('DB ne se remplit qu’à partir des revenus 2025 ; avant, les indemnités journalières restent en AF seulement', () => {
    const ij = ligne({ poste: 'Indemnités journalières', nature: 'recette', montant: 1_500 })
    expect(valeursDesCases(declaration({ annee: 2025, recettes: [ij] }), AUCUNE_SAISIE_2035).valeurs.get('DB')).toBe(1_500)
    const avant = valeursDesCases(declaration({ annee: 2024, recettes: [ij] }), AUCUNE_SAISIE_2035).valeurs
    expect(avant.get('AF')).toBe(1_500)
    expect(avant.get('DB')).toBe(0)
  })

  it('une indemnité journalière en dépense est du mauvais sens : ni AF, ni DB', () => {
    const { valeurs, postesSansCase } = valeursDesCases(declaration({ depenses: [ligne({ poste: 'Indemnités journalières', montant: 100 })] }), AUCUNE_SAISIE_2035)
    expect(postesSansCase.map((p) => p.raison)).toEqual(['case du mauvais sens'])
    expect(valeurs.get('DB')).toBe(0)
  })

  it('une seconde case négative se dit, même quand sa porteuse reste positive', () => {
    const d = declaration({
      depenses: [ligne({ poste: POSTE_COTISATIONS, montant: -200 }), ligne({ poste: 'Cotisations facultatives Madelin', montant: 1_200 })],
      contributions: [contribution('c1', -20_000, null)],
    })
    expect(casesNegatives(d).map((c) => [c.case.code, c.montant])).toEqual([['BT', -200]])
  })

  it('à l’euro, les « dont » d’une porteuse ne la dépassent pas : l’euro que l’arrondi ajoute se retire du plus relevé', () => {
    // BT 9 000,60 € (relevé de 40 centimes) et BZ 1 200,70 € (de 30) : 9 001 + 1 201 = 10 202 sur un BK de 10 201.
    const arrondies = arrondirPourFormulaire(new Map([['BK', 10_201.3], ['BT', 9_000.6], ['BZ', 1_200.7]]), 2025)
    expect([arrondies.get('BK'), arrondies.get('BT'), arrondies.get('BZ')]).toEqual([10_201, 9_000, 1_201])
    // Sans dépassement, chacun garde son arrondi.
    const justes = arrondirPourFormulaire(new Map([['BK', 10_200.8], ['BT', 9_000.4], ['BZ', 1_200.4]]), 2025)
    expect([justes.get('BK'), justes.get('BT'), justes.get('BZ')]).toEqual([10_201, 9_000, 1_200])
    // Une incohérence au centime (une saisie contradictoire) n'est pas touchée : `incoherencesDesCases` la dit.
    const contradictoire = arrondirPourFormulaire(new Map([['BK', 100], ['BT', 150.6]]), 2025)
    expect(contradictoire.get('BT')).toBe(151)
  })
})

// VEH-Q1 (relecture du 03/11/2026, D2 ; écrite sur la recommandation le 04/11/2026) : la catégorie COMMUNE « Carburant /
// déplacements » porte le poste « Frais de déplacement », que `doublonFraisVehicules` laisse passer à dessein. L'année où le
// barème est retenu, chacune de ses dépenses que la 2035 compte se nomme — sa date, son montant, sa catégorie —, qu'elle
// vienne d'une pièce, d'un mouvement affecté ou de la part d'un mouvement ventilé. Typés sans `as` : le compilateur confronte
// chaque champ à la table.
describe('carburantSousLeBareme — le carburant sous le barème kilométrique', () => {
  const CARBURANT: Categorie = {
    id: 'c-carb', dossier_id: null, code: CODE_CARBURANT_DEPLACEMENTS, libelle: 'Carburant / déplacements', ordre: 40,
    compte_comptable: '625100', poste_2035: 'Frais de déplacement',
  }
  // Une catégorie du dossier au même compte et au même poste : un billet de train n'est pas le carburant.
  const TRAIN: Categorie = { ...CARBURANT, id: 'c-train', dossier_id: 'd1', code: 'train', libelle: 'Train' }
  const pieceCarb = (id: string, o: Partial<Piece> = {}): Piece => ({
    id, dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: `d1/${id}.pdf`, nom_fichier: `${id}.pdf`,
    storage_hash: null, date_piece: '2025-03-10', tiers: 'STATION FICTIVE', montant_ht: null, montant_tva: null, montant_ttc: 110,
    devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null, categorie_id: 'c-carb',
    sous_dossier_id: null, type_piece: 'achat', statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null,
    flux_id: null, lisible_path: null, identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null,
    facture_id: null, vente_hors_des_factures: false, created_at: '2025-03-10T09:00:00Z', updated_at: '2025-03-10T09:00:00Z', ...o,
  })
  const mouvement = (id: string, o: Partial<LigneBancaire> = {}): LigneBancaire => ({
    id, dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2025-05-12', libelle: 'CB STATION FICTIVE', montant: -80, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
    compte_bilan: null, declaration_tva_id: null, id_externe: null, source_fichier: 'releve-2025.pdf', libelle_brut: null,
    created_at: '2025-06-01T09:00:00Z', encaissements_de_factures: false, ...o,
  })
  const ventilation = (id: string, o: Partial<VentilationBancaire>): VentilationBancaire => ({
    id, dossier_id: 'd1', ligne_bancaire_id: 'l-vent', categorie_id: 'c-carb', part_personnelle: false, montant: -30, taux_tva: null,
    created_at: '2025-06-01T09:00:00Z', ...o,
  })
  const VOITURE: VehiculeDossier = {
    id: 'v1', dossier_id: 'd1', annee: 2025, type: 'voiture', puissance_fiscale: 5, motorisation: 'thermique', km_professionnel: 12000,
    modele: null, bareme: 'bnc', carburant: null, inscrit_immobilisations: false, amortissements_a_reintegrer: null,
    created_at: '2025-01-02T09:00:00Z', updated_at: '2025-01-02T09:00:00Z',
  }

  function calculer(o: { pieces?: Piece[]; lignes?: LigneBancaire[]; ventilations?: VentilationBancaire[]; vehicules?: VehiculeDossier[] }) {
    const categories = [CARBURANT, TRAIN]
    const lignes = o.lignes ?? []
    const ventilations = o.ventilations ?? []
    const declaration = calculerDeclaration2035(
      2025, o.pieces ?? [], categories, [], [], o.vehicules ?? [VOITURE], false, paiementsDesPieces(lignes, [], [], []),
      partsDuReleve(lignes, categories, ventilations, false), [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' },
      CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
    )
    return carburantSousLeBareme(declaration, categories, ventilations, false)
  }

  it('nomme la pièce, le mouvement affecté et la part ventilée de la catégorie, sous le barème', () => {
    const r = calculer({
      pieces: [pieceCarb('p1')],
      lignes: [
        mouvement('l-p1', { piece_id: 'p1', date: '2025-03-11', montant: -110 }),
        mouvement('l-aff', { categorie_id: 'c-carb', date: '2025-05-12', montant: -80 }),
        mouvement('l-vent', { ventilee: true, date: '2025-07-01', montant: -50 }),
      ],
      ventilations: [ventilation('v-carb', { montant: -30 }), ventilation('v-train', { categorie_id: 'c-train', montant: -20 })],
    })
    expect(r?.montantIndemnites).toBe(5679)
    expect(r?.depenses).toEqual([
      { date: '2025-03-10', montant: 110, categorie: 'Carburant / déplacements', origine: 'piece' },
      { date: '2025-05-12', montant: 80, categorie: 'Carburant / déplacements', origine: 'mouvement' },
      { date: '2025-07-01', montant: 30, categorie: 'Carburant / déplacements', origine: 'mouvement' },
    ])
    expect(r?.total).toBe(220)
  })

  it('jamais un libellé bancaire ni un tiers : la date, le montant, la catégorie', () => {
    const r = calculer({ pieces: [pieceCarb('p1')], lignes: [mouvement('l-aff', { categorie_id: 'c-carb' })] })
    expect(r?.depenses).toHaveLength(2)
    expect(JSON.stringify(r)).not.toMatch(/STATION FICTIVE/)
  })

  it('se tait sans barème : le carburant est alors une charge', () => {
    expect(calculer({ pieces: [pieceCarb('p1')], vehicules: [] })).toBeNull()
  })

  it('se tait sur une autre catégorie du même poste — le garde symétrique', () => {
    expect(calculer({ pieces: [pieceCarb('p1', { categorie_id: 'c-train' })] })).toBeNull()
  })

  it('reste invisible à `doublonFraisVehicules`, qui ne regarde que les frais de véhicule', () => {
    const categories = [CARBURANT]
    const declaration = calculerDeclaration2035(
      2025, [pieceCarb('p1')], categories, [], [], [VOITURE], false, paiementsDesPieces([], [], [], []), [], [], PLAN_PAR_DEFAUT,
      ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
    )
    expect(doublonFraisVehicules(declaration)).toBeNull()
    expect(carburantSousLeBareme(declaration, categories, [], false)?.depenses).toHaveLength(1)
  })
})

// UN POSTE, UNE ORTHOGRAPHE DANS LE FEC (relevé par FEC22f, 13/11/2026) : la NatOp d'une ligne dit le libellé de sa ligne du
// formulaire, d'où qu'elle vienne — une catégorie (son poste lu par `posteRattache`, donc l'un de `POSTES_RATTACHES`) ou le
// moteur (ses constantes, toutes dans la même liste). Le RELEVÉ porte sur la liste ENTIÈRE, sous les deux natures.
describe('le libellé de la ligne : un poste se dit d’une seule façon dans le FEC', () => {
  // Les libellés des lignes que BH, BJ et BM totalisent, recopiés du formulaire 2035-A-SD 2026 (public/formulaires/2035-sd-2026.pdf,
  // lignes 17 à 22, 23 et 24, 26 à 30), chacun avec sa case porteuse.
  const LIGNES_DES_TOTAUX: ReadonlyMap<string, string> = new Map([
    ['Entretien et réparations', 'BH'], ['Personnel intérimaire', 'BH'], ['Petit outillage', 'BH'],
    ['Chauffage, eau, gaz, électricité', 'BH'], ['Honoraires ne constituant pas les rétrocessions', 'BH'], ["Primes d'assurances", 'BH'],
    ['Frais de véhicules', 'BJ'], ['Autres frais de déplacements', 'BJ'],
    ['Frais de réception, de représentation et de congrès', 'BM'],
    ['Fournitures de bureau, frais de documentation, de correspondance et de téléphone', 'BM'],
    ["Frais d'actes et de contentieux", 'BM'], ['Cotisations syndicales et professionnelles', 'BM'], ['Autres frais divers de gestion', 'BM'],
  ])
  // Les libellés retenus qui ne sont pas l'imprimé, chacun avec sa raison — leur nombre est tenu au libellé près.
  const ECARTS_A_L_IMPRIME: ReadonlyMap<string, string> = new Map([
    ['Charges sociales sur salaires', 'ligne 10 sans « (parts patronale et ouvrière) » : la liste fermée de la base n’a que lui (FEC22F-Q2)'],
    ['Honoraires ne constituant pas des rétrocessions', 'ligne 21, « des » quand le formulaire 2026 imprime « les » : la liste fermée de la base n’a que lui (FEC22F-Q2)'],
    ['Frais de déplacements', 'le poste de « Carburant / déplacements », ligne 23 ou 24 selon la dépense : sans ligne sûre (FEC22F-Q2)'],
  ])
  const POSTES_DU_MOTEUR = [
    POSTE_AMORTISSEMENTS, POSTE_COTISATIONS, POSTE_CSG_DEDUCTIBLE, POSTE_INDEMNITES_KM, POSTE_VENTES_FACTUREES,
    POSTE_ARRONDIS_TVA_PRODUIT, POSTE_ARRONDIS_TVA_CHARGE, POSTE_INTERETS_EMPRUNT, POSTE_ASSURANCE_EMPRUNT,
  ]
  const GROUPEES = new Set(['BH', 'BJ', 'BM'])
  const seconde = (poste: string) => SECONDES_CASES.get(poste)?.aussi ?? ''

  // Chaque libellé que la NatOp peut porter, avec les postes qui y mènent, rangé par ce qu'il vise : la case porteuse et la
  // seconde case.
  function releve(): Map<string, Map<string, string[]>> {
    const parCible = new Map<string, Map<string, string[]>>()
    for (const poste of POSTES_RATTACHES) {
      for (const nature of ['recette', 'depense'] as const) {
        const dit = posteDuFormulaire(poste, nature)
        if (dit === null) continue
        const cible = `${caseDuPoste(dit)?.code}${seconde(dit) ? `+${seconde(dit)}` : ''}`
        const libelles = parCible.get(cible) ?? new Map<string, string[]>()
        libelles.set(dit, [...(libelles.get(dit) ?? []), poste])
        parCible.set(cible, libelles)
      }
    }
    return parCible
  }

  it('le moteur passe par la même table : chacune de ses constantes est un poste rattaché', () => {
    expect(POSTES_DU_MOTEUR.filter((p) => !POSTES_RATTACHES.includes(p))).toEqual([])
  })

  it('un synonyme mène à un libellé retenu, de la même case et de la même seconde case, que la base accepte', () => {
    for (const [synonyme, libelle] of LIBELLE_DE_LA_LIGNE) {
      expect(POSTES_RATTACHES, synonyme).toContain(synonyme)
      expect(POSTES_RATTACHES, libelle).toContain(libelle)
      expect(LIBELLE_DE_LA_LIGNE.has(libelle), libelle).toBe(false)
      expect(caseDuPoste(libelle)?.code, synonyme).toBe(caseDuPoste(synonyme)?.code)
      expect(seconde(libelle), synonyme).toBe(seconde(synonyme))
    }
  })

  it('nul exactement quand le rattachement l’est, sous les deux natures, et la casse du cabinet ne compte pas', () => {
    for (const poste of [...POSTES_RATTACHES, 'Honoraires', 'Inconnu']) {
      for (const nature of ['recette', 'depense'] as const) {
        expect(posteDuFormulaire(poste, nature) === null, `${poste} (${nature})`).toBe(posteRattache(poste, nature) === null)
      }
    }
    expect(posteDuFormulaire('  RECETTES ', 'recette')).toBe(POSTE_VENTES_FACTUREES)
    expect(posteDuFormulaire(POSTE_VENTES_FACTUREES, 'recette')).toBe(POSTE_VENTES_FACTUREES)
    expect(posteDuFormulaire('Recettes', 'depense')).toBeNull()
  })

  it('une case à ligne propre ne se dit que d’un libellé, celui de l’imprimé ; une ligne de BH, BJ ou BM, du sien', () => {
    const fautes: string[] = []
    for (const [cible, libelles] of releve()) {
      const porteuse = cible.split('+')[0]
      if (!GROUPEES.has(porteuse) && libelles.size !== 1) {
        fautes.push(`${cible} : ${[...libelles].map(([l, p]) => `« ${l} » (${p.join(', ')})`).join(' / ')}`)
      }
      for (const libelle of libelles.keys()) {
        const imprime = GROUPEES.has(porteuse) ? LIGNES_DES_TOTAUX.get(libelle) === porteuse : CASE_PAR_CODE.get(porteuse)?.libelle === libelle
        // Une ligne qui alimente une seconde case porte le libellé de son poste : la « dont » imprime le sien.
        if (!imprime && !ECARTS_A_L_IMPRIME.has(libelle) && cible === porteuse) fautes.push(`${cible} : « ${libelle} » n’est pas l’imprimé`)
      }
    }
    expect(fautes).toEqual([])
  })

  it('les écarts à l’imprimé sont ceux-là, et chacun est un libellé que la NatOp porte encore', () => {
    const portes = new Set([...releve().values()].flatMap((l) => [...l.keys()]))
    expect([...ECARTS_A_L_IMPRIME.keys()].filter((l) => !portes.has(l))).toEqual([])
    const nonImprimes = [...portes].filter((l) => {
      const code = caseDuPoste(l)?.code ?? ''
      return seconde(l) === '' && (GROUPEES.has(code) ? LIGNES_DES_TOTAUX.get(l) !== code : CASE_PAR_CODE.get(code)?.libelle !== l)
    })
    expect(nonImprimes.sort()).toEqual([...ECARTS_A_L_IMPRIME.keys()].sort())
  })

  it('la case AA ne se dit plus que du libellé de la ligne 1, pour une catégorie comme pour une vente facturée', () => {
    expect(releve().get('AA')).toEqual(new Map([[POSTE_VENTES_FACTUREES, ['Recettes', POSTE_VENTES_FACTUREES]]]))
  })
})

// FILET DU 01/01/2027 — ce que les tests d'hier ne voyaient pas dans les cases « dont » et leur arrondi (relevé adverse
// filet-2035-cases#1 à #4). Chaque attendu recalculé à la main, au centime.
describe('Filet du 01/01/2027 — les cases « dont », leur porteuse et l’arrondi', () => {
  it('filet-2035-cases#1 : un « dont » qui dépasse sa porteuse de plus d’un centime, même de moins d’un euro, se dit', () => {
    // Notice 2035-NOT-SD, renvoi (13) : BT est une part de BK. Une échéance Urssaf de 1 000,00 € (BT) et un remboursement de
    // 0,60 € classé sous « Charges sociales personnelles » : BK = 999,40. 1 000,00 > 999,40 + 0,01 : l'incohérence se dit ;
    // le centime de tolérance est celui du module (« une saisie contradictoire, pas un arrondi »), pas un euro.
    expect(incoherencesDesCases(new Map([['BT', 1000], ['BK', 999.4]])).map((i) => [i.porteuse.code, i.totalSousCases, i.montantPorteuse]))
      .toEqual([['BK', 1000, 999.4]])
    // Deux centimes au-delà (850,02 contre 850,00, renvoi (9)) : au-delà de la tolérance d'un centime.
    expect(incoherencesDesCases(new Map([['BW', 850.02], ['BG', 850]])).map((i) => i.porteuse.code)).toEqual(['BG'])
  })

  it('filet-2035-cases#2 : une porteuse négative sans aucun « dont » n’est pas une incohérence (la case négative se dit ailleurs)', () => {
    // Un avoir de 45 € de fournitures sans achat du poste dans l'exercice : BM = −45, BY = 0. Rien à comparer : 0 « dont ».
    expect(incoherencesDesCases(new Map([['BM', -45], ['BK', -120], ['BG', -10]]))).toEqual([])
    // Par le moteur : la case négative est BM, et seule elle se dit ; aucune « dont » incohérente à côté.
    const d = declaration({ depenses: [ligne({ poste: 'Fournitures de bureau', montant: -45 })] })
    expect(casesNegatives(d).map((c) => [c.case.code, c.montant])).toEqual([['BM', -45]])
    expect(incoherencesDesCases(valeursDesCases(d, AUCUNE_SAISIE_2035).valeurs)).toEqual([])
  })

  it('filet-2035-cases#3 : des postes décimaux qui s’annulent dans une case la laissent à zéro, pas à un bruit négatif', () => {
    // BH : 10,10 + 20,20 − 30,30. En virgule flottante, dans l'ordre de l'addition, −3,55e−15 ; au centime, zéro.
    // Zéro n'est pas négatif : aucune « case négative » ne retient la validation d'un exercice juste.
    const d = declaration({
      depenses: [
        ligne({ poste: 'Honoraires ne constituant pas des rétrocessions', montant: 10.1 }),
        ligne({ poste: "Primes d'assurance", montant: 20.2 }),
        ligne({ poste: 'Entretien et réparations', montant: -30.3 }),
      ],
    })
    expect(10.1 + 20.2 - 30.3).toBeLessThan(0) // le bruit existe bien : le test n'est pas aveugle
    expect(casesNegatives(d)).toEqual([])
    const { cases } = repartirEnCases(d)
    expect(cases.map((c) => c.case.code)).toEqual(['BH'])
    expect(Math.abs(cases[0].montant)).toBe(0)
  })

  it('filet-2035-cases#4 : à égalité de relèvement, l’euro de trop se retire du premier « dont » dans l’ordre du formulaire', () => {
    // L'exemple du commentaire du module : BK 10 201,20, BT 9 000,60, BZ 1 200,60. Arrondis : 10 201, 9 001, 1 201 ; un euro de
    // « dont » de trop (9 001 + 1 201 − 10 201 = 1), au centime 9 000,60 + 1 200,60 = 10 201,20 ≤ 10 201,20. BT et BZ sont
    // relevés tous deux de 40 centimes : l'ordre du formulaire (BT, ligne 25, avant BZ) départage, BT perd l'euro.
    const a = arrondirPourFormulaire(new Map([['BK', 10_201.2], ['BT', 9_000.6], ['BZ', 1_200.6]]), 2025)
    expect([a.get('BK'), a.get('BT'), a.get('BZ')]).toEqual([10_201, 9_000, 1_201])
  })
})
