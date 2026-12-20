import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fautes, fermeture, importsStatiques, lireLeDepot, RACINE, type Lecteur } from '../test/importsStatiques'

// LE PREMIER ÉCRAN DU CLIENT NE TIRE AUCUN MODULE LOURD (19/12/2026). Le morceau d'entrée allégé (coqueSansModuleLourd.test.ts),
// l'accueil du praticien (pages/ClientHome.tsx, celui de son iPhone, en 4G) coûtait encore 288 Ko gzip de plus : il importait les
// mêmes drapeaux depuis les mêmes gros modules, et ses cartes tiraient chacune une constante ou une fonction de trois lignes d'un
// module de la 2035 (les seuils de l'annexe 2035-E, par l'échéancier), des droits (par l'échéancier), des mentions figées et des
// paramètres de facturation (par l'avis d'un changement de RIB), de la banque du client (le solde lu au relevé), de l'espace des
// ventes (les cases relues à la base). Ces symboles vivent dans des feuilles que leurs modules réexportent sous le même nom ; les
// ventes de l'accueil, qui ne se montrent qu'avec la case « Ventes », se chargent à part (`lazy`, sous le squelette qu'elles
// montrent avant leur lecture). Mesuré sur le build de production : l'accueil entier 470 Ko gzip, entrée comprise, au lieu de 247.
//
// Ce garde part de pages/ClientHome.tsx et suit tous ses imports statiques (src/test/importsStatiques.ts) : aucun module lourd n'y
// entre, par aucun chemin, sans exception ; chaque feuille reste sans import.

/** Les modules que l'accueil du client ne doit pas tirer : ceux que la coque refuse, et ceux qui pesaient sur ses cartes. */
const LOURDS_DE_L_ACCUEIL_DU_CLIENT = [
  // Ceux de la coque (coqueSansModuleLourd.test.ts).
  'src/lib/encaissementsFactures.ts', 'src/lib/espaceVentes.ts', 'src/lib/banqueClient.ts', 'src/lib/caisseClient.ts',
  'src/lib/situationsPubliees.ts', 'src/lib/lettresDuClient.ts', 'src/lib/documentsEtDemandesVue.ts', 'src/lib/achatsClientVue.ts',
  'src/lib/notesDeFraisVue.ts', 'src/lib/notesDeFrais.ts', 'src/lib/analyseClient.ts', 'src/lib/tresorerieClient.ts',
  'src/lib/caisse.ts', 'src/lib/inventaire.ts', 'src/lib/droitsAcces.ts',
  // Ceux de ses cartes : l'échéancier, l'avis d'un changement de RIB, le solde.
  'src/lib/declaration2035E.ts', 'src/lib/declaration2035.ts', 'src/lib/estimation.ts', 'src/lib/cases2035.ts', 'src/lib/devis.ts',
  'src/lib/cotisationRapprochee.ts', 'src/lib/mentionsFigees.ts', 'src/lib/parametresFacturationVue.ts',
  'src/lib/adressesReception.ts', 'src/lib/factureCii.ts', 'src/lib/factureElectronique.ts',
  // Ses ventes, chargées à part : la page, l'encart « Facture électronique » et l'e-reporting qu'il tire.
  'src/pages/AccueilVentesClient.tsx', 'src/pages/dossier/EncartFactureElectronique.tsx', 'src/lib/apercuEreporting.ts',
  'src/lib/regimesEreporting.ts',
] as const

/** Les exceptions, chacune avec sa raison : aucune aujourd'hui. */
const EXCEPTIONS: Readonly<Record<string, string>> = {}

/** Les feuilles que lit l'accueil à leur place : aucun import (un `import type` s'efface), sinon elles cesseraient d'en être. */
const FEUILLES_DE_L_ACCUEIL_DU_CLIENT = [
  'src/lib/declaration2035ESeuils.ts', 'src/lib/montantDeLEcheance.ts', 'src/lib/mentionsFigeesDrapeau.ts',
  'src/lib/conseilVerificationRib.ts', 'src/lib/jourCivil.ts', 'src/lib/soldeAuReleve.ts', 'src/lib/droitsVentesDeLaBase.ts',
  // Celles de la coque, que l'accueil lit aussi.
  'src/lib/encaissementsFacturesDrapeau.ts', 'src/lib/espaceVentesDrapeau.ts', 'src/lib/banqueClientDrapeau.ts',
  'src/lib/caisseClientDrapeau.ts', 'src/lib/situationsPublieesDrapeau.ts', 'src/lib/lettresDuClientDrapeau.ts',
  'src/lib/documentsEtDemandesVueDrapeau.ts', 'src/lib/achatsClientVueDrapeau.ts', 'src/lib/notesDeFraisVueDrapeau.ts',
  'src/lib/notesDeFraisDrapeau.ts', 'src/lib/analyseClientDrapeau.ts', 'src/lib/tresorerieClientDrapeau.ts',
  'src/lib/droitsAccesParDossier.ts',
] as const

const ACCUEIL_DU_CLIENT = 'src/pages/ClientHome.tsx'

describe('le premier écran du client ne tire aucun module lourd', () => {
  const parent = fermeture(ACCUEIL_DU_CLIENT, lireLeDepot)

  it('suit l’accueil entier : ses cartes et chaque feuille (le plancher, contre un garde aveugle)', () => {
    for (const m of [
      'src/pages/EcheancierAccueil.tsx', 'src/pages/SoldeAccueil.tsx', 'src/components/AvisChangementDeRib.tsx',
      'src/lib/echeancierClient.ts', 'src/lib/changementDeRib.ts', 'src/lib/banqueClientLecture.ts', 'src/lib/depot.ts',
      'src/pages/SqueletteDesVentesDeLAccueil.tsx', ...FEUILLES_DE_L_ACCUEIL_DU_CLIENT,
    ]) expect(parent.has(m), m).toBe(true)
    expect(parent.size).toBeGreaterThanOrEqual(80)
    for (const m of [...LOURDS_DE_L_ACCUEIL_DU_CLIENT, ...FEUILLES_DE_L_ACCUEIL_DU_CLIENT]) expect(existsSync(resolve(RACINE, m)), m).toBe(true)
  })

  it('aucun module lourd n’y entre, par aucun chemin (aucune exception)', () => {
    expect(Object.keys(EXCEPTIONS)).toHaveLength(0)
    expect(fautes(parent, LOURDS_DE_L_ACCUEIL_DU_CLIENT, EXCEPTIONS)).toEqual([])
  })

  it('chaque feuille reste une feuille : aucun import', () => {
    for (const f of FEUILLES_DE_L_ACCUEIL_DU_CLIENT) expect(importsStatiques(lireLeDepot(f)!), f).toEqual([])
  })

  it('les ventes de l’accueil se chargent à part : un import statique planté se voit, avec son chemin', () => {
    const source = lireLeDepot(ACCUEIL_DU_CLIENT)!
    expect(source).toContain("lazy(chargerLesVentesDeLAccueil)")
    expect(source).toContain("const chargerLesVentesDeLAccueil = () => import('./AccueilVentesClient')")
    const plante: Lecteur = (c) => c === ACCUEIL_DU_CLIENT ? `${source}\nimport AccueilVentes from './AccueilVentesClient'\n` : lireLeDepot(c)
    expect(fautes(fermeture(ACCUEIL_DU_CLIENT, plante), LOURDS_DE_L_ACCUEIL_DU_CLIENT, EXCEPTIONS)).toEqual(expect.arrayContaining([
      'src/pages/ClientHome.tsx → src/pages/AccueilVentesClient.tsx',
      expect.stringMatching(/^src\/pages\/ClientHome\.tsx → src\/pages\/AccueilVentesClient\.tsx → .*src\/lib\/encaissementsFactures\.ts$/),
    ]))
  })

  it('une carte qui revient au gros module se voit aussi, avec son chemin', () => {
    const avis: Lecteur = (c) => c === 'src/lib/changementDeRib.ts'
      ? lireLeDepot(c)!.replace("from './mentionsFigeesDrapeau'", "from './mentionsFigees'")
      : lireLeDepot(c)
    expect(fautes(fermeture(ACCUEIL_DU_CLIENT, avis), LOURDS_DE_L_ACCUEIL_DU_CLIENT, EXCEPTIONS)).toEqual(expect.arrayContaining([
      expect.stringMatching(/src\/lib\/changementDeRib\.ts → src\/lib\/mentionsFigees\.ts$/),
    ]))
    const echeancier: Lecteur = (c) => c === 'src/lib/echeancierClient.ts'
      ? lireLeDepot(c)!.replace("from './declaration2035ESeuils'", "from './declaration2035E'")
      : lireLeDepot(c)
    expect(fautes(fermeture(ACCUEIL_DU_CLIENT, echeancier), LOURDS_DE_L_ACCUEIL_DU_CLIENT, EXCEPTIONS)).toEqual(expect.arrayContaining([
      expect.stringMatching(/src\/lib\/echeancierClient\.ts → src\/lib\/declaration2035E\.ts$/),
    ]))
    const feuille: Lecteur = (c) => c === 'src/lib/soldeAuReleve.ts' ? `import { mouvementJustifieParLeReleve } from './banqueClient'\n${lireLeDepot(c)}` : lireLeDepot(c)
    expect(fautes(fermeture(ACCUEIL_DU_CLIENT, feuille), LOURDS_DE_L_ACCUEIL_DU_CLIENT, EXCEPTIONS)).toEqual(expect.arrayContaining([
      expect.stringMatching(/src\/lib\/soldeAuReleve\.ts → src\/lib\/banqueClient\.ts$/),
    ]))
    expect(importsStatiques(feuille('src/lib/soldeAuReleve.ts')!)).toEqual(['./banqueClient'])
  })
})
