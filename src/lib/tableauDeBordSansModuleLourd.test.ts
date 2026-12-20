import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fautes, fermeture, importsStatiques, lireLeDepot, RACINE, type Lecteur } from '../test/importsStatiques'

// LE PREMIER ÉCRAN DU CABINET NE TIRE AUCUN MODULE LOURD (20/12/2026). Le tableau de bord (pages/DossiersList.tsx) coûtait
// 518 Ko gzip, l'entrée comprise : l'alerte du chiffre d'affaires tirait le jugement de la Vue d'ensemble (l'estimation, la revue
// analytique, la révision, l'inventaire, la caisse), la carte de la réception tout le FEC pour un téléchargement, et quatre
// cartes une constante ou une fonction de quelques lignes d'un gros module : le conseil de vérification d'un RIB (les
// paramètres de facturation, les mentions figées, les encaissements), la référence d'une pièce (le FEC, par la copie des
// fichiers), la mise en forme d'un refus de la base et le SIREN d'un dossier (les encaissements, la facture électronique reçue,
// par l'adresse de réception), la fiche courante d'un achat hors de France (les encaissements, par l'e-reporting), le drapeau
// des originaux (les bornes des seaux), les colonnes d'une lettre lue sans montant (l'écran des lettres). Ces symboles vivent
// dans des feuilles que leurs modules réexportent sous le même nom ; l'alerte, qui ne rend rien avant ses propres lectures, se
// charge à part (`lazy`, sous une limite du chargement, sans rien rendre d'ici son arrivée). Mesuré sur le build de production :
// 254 Ko gzip au lieu de 518, l'entrée comprise.
//
// Ce garde part de pages/DossiersList.tsx et suit tous ses imports statiques (src/test/importsStatiques.ts) : aucun module lourd
// n'y entre, par aucun chemin, hors de l'exception nommée ; chaque feuille reste une feuille.

/** Les modules que le tableau de bord ne doit pas tirer. */
const LOURDS_DU_TABLEAU_DE_BORD = [
  // Ceux de la coque (coqueSansModuleLourd.test.ts).
  'src/lib/encaissementsFactures.ts', 'src/lib/espaceVentes.ts', 'src/lib/banqueClient.ts', 'src/lib/caisseClient.ts',
  'src/lib/situationsPubliees.ts', 'src/lib/lettresDuClient.ts', 'src/lib/documentsEtDemandesVue.ts', 'src/lib/achatsClientVue.ts',
  'src/lib/notesDeFraisVue.ts', 'src/lib/notesDeFrais.ts', 'src/lib/analyseClient.ts', 'src/lib/tresorerieClient.ts',
  'src/lib/caisse.ts', 'src/lib/inventaire.ts', 'src/lib/droitsAcces.ts',
  // L'alerte du chiffre d'affaires, chargée à part, et ce qu'elle tire.
  'src/components/HaussesDuChiffreDAffaires.tsx', 'src/lib/hausseDuChiffreDAffaires.ts', 'src/lib/hausseDuChiffreDAffairesLecture.ts',
  'src/lib/revueAnalytique.ts', 'src/lib/revision.ts', 'src/lib/estimation.ts', 'src/lib/recettesDeCaisse.ts', 'src/lib/ecritureLibre.ts',
  // Ceux que tiraient ses cartes : le FEC et la 2035, les paramètres de facturation, la facture électronique reçue, l'e-reporting,
  // les bornes des seaux, l'écran des lettres.
  'src/lib/fec.ts', 'src/lib/declaration2035.ts', 'src/lib/cases2035.ts', 'src/lib/liquidationTva.ts', 'src/lib/ecritures.ts',
  'src/lib/affectationBanque.ts', 'src/lib/validationExercice.ts', 'src/lib/ecrituresVentesFacturees.ts',
  'src/lib/parametresFacturationVue.ts', 'src/lib/parametresFacturation.ts', 'src/lib/mentionsFigees.ts', 'src/lib/contacts.ts',
  'src/lib/factureElectronique.ts', 'src/lib/piecesHorsDeFrance.ts', 'src/lib/bornesStockage.ts', 'src/lib/lettresDeMissionVue.ts',
  'src/lib/devis.ts', 'src/lib/factureCii.ts',
] as const

/** Les exceptions, chacune avec sa raison. */
const EXCEPTIONS: Readonly<Record<string, string>> = {
  'src/lib/factureCii.ts': 'les deux validateurs du SIRET de « Nouveau dossier » (`sirenValide`, `siretValide`, par lib/siretDuDossier.ts) '
    + 'vivent dans le bloc que plateforme-agreee et superpdp-emit recopient au caractère près : les sortir changerait ces copies',
}

/** Les feuilles que lit le tableau de bord à leur place : aucun import (un `import type` s'efface), sinon elles cesseraient d'en être. */
const FEUILLES_DU_TABLEAU_DE_BORD = [
  'src/lib/conseilVerificationRib.ts', 'src/lib/remplirModele.ts', 'src/lib/sirenDuDossier.ts', 'src/lib/originauxDesImportsDrapeau.ts',
  'src/lib/colonnesSansMontant.ts', 'src/lib/ficheHorsDeFranceCourante.ts',
] as const

/** Une feuille qui garde un import léger, déjà porté par la coque : celui-là seul. */
const FEUILLES_AVEC_LEUR_IMPORT: Readonly<Record<string, readonly string[]>> = {
  'src/lib/referenceDUnePiece.ts': ['./format'],
}

const TABLEAU_DE_BORD = 'src/pages/DossiersList.tsx'

describe('le premier écran du cabinet ne tire aucun module lourd', () => {
  const parent = fermeture(TABLEAU_DE_BORD, lireLeDepot)

  it('suit le tableau de bord entier : ses cartes et chaque feuille (le plancher, contre un garde aveugle)', () => {
    for (const m of [
      'src/components/ReceptionDesDossiers.tsx', 'src/components/RibsAConfirmer.tsx', 'src/components/CopieDesFichiers.tsx',
      'src/components/DossiersSansLettreDuCabinet.tsx', 'src/components/LimiteDuChargement.tsx', 'src/lib/copieDesFichiers.ts',
      'src/lib/copieDesFichiersLecture.ts', 'src/lib/adressesReception.ts', 'src/lib/regimesEreporting.ts',
      'src/lib/lettresDeMissionLecture.ts', 'src/lib/missionsDuClient.ts', 'src/lib/siretDuDossier.ts',
      ...FEUILLES_DU_TABLEAU_DE_BORD, ...Object.keys(FEUILLES_AVEC_LEUR_IMPORT),
    ]) expect(parent.has(m), m).toBe(true)
    expect(parent.size).toBeGreaterThanOrEqual(80)
    for (const m of [...LOURDS_DU_TABLEAU_DE_BORD, ...FEUILLES_DU_TABLEAU_DE_BORD, ...Object.keys(FEUILLES_AVEC_LEUR_IMPORT)]) {
      expect(existsSync(resolve(RACINE, m)), m).toBe(true)
    }
  })

  it('aucun module lourd n’y entre, par aucun chemin, hors de l’exception nommée — qui y entre encore', () => {
    expect(fautes(parent, LOURDS_DU_TABLEAU_DE_BORD, EXCEPTIONS)).toEqual([])
    // Une exception qui ne sert plus se retire : elle tairait un retour.
    for (const m of Object.keys(EXCEPTIONS)) expect(parent.has(m), m).toBe(true)
    expect(Object.keys(EXCEPTIONS)).toHaveLength(1)
  })

  it('chaque feuille reste une feuille', () => {
    for (const f of FEUILLES_DU_TABLEAU_DE_BORD) expect(importsStatiques(lireLeDepot(f)!), f).toEqual([])
    for (const [f, imports] of Object.entries(FEUILLES_AVEC_LEUR_IMPORT)) expect(importsStatiques(lireLeDepot(f)!), f).toEqual(imports)
  })

  it('l’alerte du chiffre d’affaires se charge à part : un import statique planté se voit, avec son chemin', () => {
    const source = lireLeDepot(TABLEAU_DE_BORD)!
    expect(source).toContain('lazy(chargerLesHausses)')
    expect(source).toContain("const chargerLesHausses = () => import('../components/HaussesDuChiffreDAffaires')")
    const plante: Lecteur = (c) => c === TABLEAU_DE_BORD ? `${source}\nimport Hausses from '../components/HaussesDuChiffreDAffaires'\n` : lireLeDepot(c)
    expect(fautes(fermeture(TABLEAU_DE_BORD, plante), LOURDS_DU_TABLEAU_DE_BORD, EXCEPTIONS)).toEqual(expect.arrayContaining([
      'src/pages/DossiersList.tsx → src/components/HaussesDuChiffreDAffaires.tsx',
      expect.stringMatching(/^src\/pages\/DossiersList\.tsx → src\/components\/HaussesDuChiffreDAffaires\.tsx → .*src\/lib\/revision\.ts$/),
    ]))
  })

  it('une carte qui revient au gros module se voit aussi, avec son chemin', () => {
    const remplacer = (fichier: string, avant: string, apres: string): Lecteur => (c) => {
      if (c !== fichier) return lireLeDepot(c)
      const source = lireLeDepot(c)!
      expect(source).toContain(avant)
      return source.replace(avant, apres)
    }
    const cas: [string, string, string, RegExp][] = [
      ['src/components/ReceptionDesDossiers.tsx', "import { telechargerLeTexte } from '../lib/telechargement'",
        "import { telechargerTexte as telechargerLeTexte } from '../lib/fec'", /ReceptionDesDossiers\.tsx → src\/lib\/fec\.ts$/],
      ['src/components/RibsAConfirmer.tsx', "from '../lib/conseilVerificationRib'", "from '../lib/parametresFacturationVue'",
        /RibsAConfirmer\.tsx → src\/lib\/parametresFacturationVue\.ts$/],
      ['src/lib/copieDesFichiers.ts', "from './referenceDUnePiece'", "from './fec'", /copieDesFichiers\.ts → src\/lib\/fec\.ts$/],
      ['src/lib/adressesReception.ts', "from './remplirModele'", "from './encaissementsFactures'",
        /adressesReception\.ts → src\/lib\/encaissementsFactures\.ts$/],
      ['src/lib/adressesReception.ts', "from './sirenDuDossier'", "from './factureElectronique'",
        /adressesReception\.ts → src\/lib\/factureElectronique\.ts$/],
      ['src/lib/regimesEreporting.ts', "from './ficheHorsDeFranceCourante'", "from './piecesHorsDeFrance'",
        /regimesEreporting\.ts → src\/lib\/piecesHorsDeFrance\.ts$/],
      ['src/lib/copieDesFichiersLecture.ts', "from './originauxDesImportsDrapeau'", "from './bornesStockage'",
        /copieDesFichiersLecture\.ts → src\/lib\/bornesStockage\.ts$/],
      ['src/lib/missionsDuClient.ts', "import { COLONNES_SANS_MONTANT } from './colonnesSansMontant'",
        "import { COLONNES_SANS_MONTANT } from './lettresDeMissionVue'", /missionsDuClient\.ts → src\/lib\/lettresDeMissionVue\.ts$/],
    ]
    for (const [fichier, avant, apres, attendu] of cas) {
      expect(fautes(fermeture(TABLEAU_DE_BORD, remplacer(fichier, avant, apres)), LOURDS_DU_TABLEAU_DE_BORD, EXCEPTIONS), fichier)
        .toEqual(expect.arrayContaining([expect.stringMatching(attendu)]))
    }
    const feuille: Lecteur = (c) => c === 'src/lib/remplirModele.ts' ? `import { euroCommeLaBase } from './encaissementsFactures'\n${lireLeDepot(c)}` : lireLeDepot(c)
    expect(fautes(fermeture(TABLEAU_DE_BORD, feuille), LOURDS_DU_TABLEAU_DE_BORD, EXCEPTIONS)).toEqual(expect.arrayContaining([
      expect.stringMatching(/src\/lib\/remplirModele\.ts → src\/lib\/encaissementsFactures\.ts$/),
    ]))
    expect(importsStatiques(feuille('src/lib/remplirModele.ts')!)).toEqual(['./encaissementsFactures'])
  })
})
