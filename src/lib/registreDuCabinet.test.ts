import ts from 'typescript'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

// L'ESPACE DU CABINET VOUVOIE (NEUF4-Q1 (A), décision du cabinet du 03/12/2026) ; l'espace du client garde son tutoiement
// (lib/resteAEnvoyer.ts). Aucun texte AFFICHÉ au cabinet ne tutoie : le relevé part de TOUS les fichiers de
// src/pages, src/components et src/lib (hors tests), par l'analyseur de TypeScript — chaque chaîne, chaque gabarit et chaque
// texte JSX, jamais un commentaire —, et refuse `tu`, `toi`, `ton`, `ta`, `tes`, `te` et `t’`/`t'` (mots entiers, majuscule
// comprise). Une exception est un fichier dont le tutoiement est VOULU, avec sa raison ET son nombre exact : une occurrence
// ajoutée ou retirée dans un fichier excepté se voit aussi, et une exception qui ne tutoie plus est une faute (elle se
// retire). Un plancher sur le nombre de fichiers lus distingue « aucune faute » d'« aveugle ».
//
// LIMITE ADMISE : le scanner lit le mot, pas la phrase. Il ne voit pas un impératif à la deuxième personne du singulier
// (« Recharge la page », « Choisis ») ni un accord (« que tu as importé » ne porte qu'un « tu »), qui ne se lisent qu'à la
// relecture d'une demande de fusion ; et il laisse passer un tutoiement écrit en morceaux (`'t' + 'es'`).
// Une chaîne d'un fichier excepté qui sert AUSSI le cabinet n'est pas couverte : les écrans des deux espaces portent un
// paramètre `espace`, et la branche du cabinet y est écrite ailleurs que dans les lignes comptées ici.

const TUTOIEMENT = /(?<![\p{L}\p{N}_])(?:tu|toi|ton|ta|tes|te)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])t['’]/giu

const PAGE_CLIENT = 'écran de l’espace client, tutoiement conservé (NEUF4-Q1 (A))'
const BRANCHE_CLIENT = 'écran des deux espaces : la branche `espace === \'client\'` tutoie, celle du cabinet est neutre ou vouvoyée (NEUF4-Q1 (A))'
const VOIX_CLIENT = 'module à la voix du client (ses libellés, ses refus, ses états), tutoiement conservé (NEUF4-Q1 (A))'
const PROMPT = 'consigne au modèle, hors de l’affichage : le texte part au modèle et ne se lit nulle part'
const SQL = 'gabarits recopiés du `raise exception` des migrations, que le test confronte : non modifiables ici (la base reste intacte)'
const SANS_ESPACE = 'écran ou module sans paramètre d’espace (connexion, mot de passe, double authentification, commentaires) : laissé tel quel, à trancher par le cabinet'

interface Source { chemin: string; texte: string }
interface Trouvaille { chemin: string; ligne: number; texte: string }

function lire(sources: readonly Source[]): Trouvaille[] {
  const trouvees: Trouvaille[] = []
  for (const { chemin, texte } of sources) {
    const sf = ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest, true, chemin.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const juger = (n: ts.Node, t: string) => {
      for (const m of t.matchAll(TUTOIEMENT)) {
        trouvees.push({ chemin, ligne: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, texte: m[0] })
      }
    }
    const visiter = (n: ts.Node): void => {
      // Le texte d'un import est un chemin, jamais un affichage ; un commentaire n'est pas un nœud de l'arbre.
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        if (!(ts.isImportDeclaration(n.parent) || ts.isExportDeclaration(n.parent))) juger(n, n.text)
      } else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isJsxText(n)) juger(n, n.text)
      ts.forEachChild(n, visiter)
    }
    visiter(sf)
  }
  return trouvees
}

// Toute la source affichée : src/pages, src/components, src/lib, hors tests, déclarations et fabriques de test.
function laSource(): Source[] {
  const racine = new URL('../../', import.meta.url)
  const sources: Source[] = []
  const parcourir = (dossier: string) => {
    for (const entree of readdirSync(new URL(dossier, racine), { withFileTypes: true })) {
      const chemin = `${dossier}${entree.name}`
      if (entree.isDirectory()) parcourir(`${chemin}/`)
      else if (/\.tsx?$/.test(entree.name) && !/\.test\.tsx?$/.test(entree.name) && !/\.d\.ts$/.test(entree.name)) {
        sources.push({ chemin, texte: readFileSync(new URL(chemin, racine), 'utf8') })
      }
    }
  }
  for (const d of ['src/pages/', 'src/components/', 'src/lib/']) parcourir(d)
  return sources
}

// Chaque exception : le fichier, le nombre EXACT d'occurrences, sa raison.
const EXCEPTIONS: ReadonlyArray<readonly [string, number, string]> = [
  // PAGE_CLIENT
  ['src/pages/AccueilVentesClient.tsx', 1, PAGE_CLIENT],
  ['src/pages/ClientAchats.tsx', 20, PAGE_CLIENT],
  ['src/pages/ClientAnalyse.tsx', 11, PAGE_CLIENT],
  ['src/pages/ClientBanque.tsx', 98, PAGE_CLIENT],
  ['src/pages/ClientCaisse.tsx', 40, PAGE_CLIENT],
  ['src/pages/ClientComptes.tsx', 14, PAGE_CLIENT],
  ['src/pages/ClientDemandes.tsx', 11, PAGE_CLIENT],
  ['src/pages/ClientDocuments.tsx', 6, PAGE_CLIENT],
  ['src/pages/ClientEcheancier.tsx', 3, PAGE_CLIENT],
  ['src/pages/ClientHome.tsx', 49, PAGE_CLIENT],
  ['src/pages/ClientInformations.tsx', 8, PAGE_CLIENT],
  ['src/pages/ClientLettresDeMission.tsx', 10, PAGE_CLIENT],
  ['src/pages/ClientNotesDeFrais.tsx', 12, PAGE_CLIENT],
  ['src/pages/ClientSimulation.tsx', 7, PAGE_CLIENT],
  ['src/pages/ClientTresorerie.tsx', 6, PAGE_CLIENT],
  ['src/pages/ClientUpload.tsx', 11, PAGE_CLIENT],
  ['src/pages/ClientVentes.tsx', 10, PAGE_CLIENT],
  ['src/pages/EcheancierAccueil.tsx', 2, PAGE_CLIENT],
  ['src/pages/PaiementParMaCaisse.tsx', 16, PAGE_CLIENT],
  ['src/pages/SoldeAccueil.tsx', 2, PAGE_CLIENT],
  ['src/pages/TuilesVentesClient.tsx', 6, PAGE_CLIENT],
  ['src/pages/dossier/ConnexionsClient.tsx', 29, PAGE_CLIENT],
  ['src/components/CarteEtatDuDossier.tsx', 1, PAGE_CLIENT],
  // SANS_ESPACE
  ['src/pages/InscriptionExigee.tsx', 1, SANS_ESPACE],
  ['src/pages/RetourBanque.tsx', 1, SANS_ESPACE],
  ['src/lib/commentaires.ts', 1, SANS_ESPACE],
  ['src/lib/doubleAuthentification.ts', 26, SANS_ESPACE],
  // BRANCHE_CLIENT
  ['src/pages/dossier/AdresseReceptionModal.tsx', 12, BRANCHE_CLIENT],
  ['src/pages/dossier/ArticleChoixModal.tsx', 1, BRANCHE_CLIENT],
  ['src/pages/dossier/ArticlesVue.tsx', 6, BRANCHE_CLIENT],
  ['src/pages/dossier/BilanReleveStatuts.tsx', 1, BRANCHE_CLIENT],
  ['src/pages/dossier/ContactsImportModal.tsx', 8, BRANCHE_CLIENT],
  ['src/pages/dossier/ContactsVue.tsx', 16, BRANCHE_CLIENT],
  ['src/pages/dossier/DevisSaisieModal.tsx', 1, BRANCHE_CLIENT],
  ['src/pages/dossier/DevisVue.tsx', 6, BRANCHE_CLIENT],
  ['src/pages/dossier/EncaissementsFactureModal.tsx', 13, BRANCHE_CLIENT],
  ['src/pages/dossier/EncartFactureElectronique.tsx', 1, BRANCHE_CLIENT],
  ['src/pages/dossier/FactureFormModal.tsx', 21, BRANCHE_CLIENT],
  ['src/pages/dossier/FacturesTab.tsx', 12, BRANCHE_CLIENT],
  ['src/pages/dossier/ParametresVue.tsx', 2, BRANCHE_CLIENT],
  ['src/pages/dossier/PlateformeClientModal.tsx', 20, BRANCHE_CLIENT],
  ['src/pages/dossier/ReglementsSection.tsx', 5, BRANCHE_CLIENT],
  ['src/pages/dossier/SuperPdpModal.tsx', 10, BRANCHE_CLIENT],
  ['src/pages/dossier/TransmissionFactureModal.tsx', 6, BRANCHE_CLIENT],
  ['src/components/FactureAssuranceMaladie.tsx', 8, BRANCHE_CLIENT],
  ['src/components/PaiementsAssuranceMaladie.tsx', 16, BRANCHE_CLIENT],
  // VOIX_CLIENT
  ['src/lib/achatsClientLecture.ts', 6, VOIX_CLIENT],
  ['src/lib/achatsClientVue.ts', 15, VOIX_CLIENT],
  ['src/lib/achatsReglesParLeReleve.ts', 3, VOIX_CLIENT],
  ['src/lib/adresseCollecte.ts', 5, VOIX_CLIENT],
  ['src/lib/analyseClient.ts', 22, VOIX_CLIENT],
  ['src/lib/analyseClientLecture.ts', 2, VOIX_CLIENT],
  ['src/lib/analyseDeMaBanque.ts', 12, VOIX_CLIENT],
  ['src/lib/apercuEreporting.ts', 7, VOIX_CLIENT],
  ['src/lib/associationsAssuranceMaladieVue.ts', 2, VOIX_CLIENT],
  ['src/lib/auteurDesConnexions.ts', 10, VOIX_CLIENT],
  ['src/lib/avoirDUneFactureReprise.ts', 1, VOIX_CLIENT],
  ['src/lib/banqueClient.ts', 23, VOIX_CLIENT],
  ['src/lib/banqueClientLecture.ts', 3, VOIX_CLIENT],
  ['src/lib/banqueClientParCompte.ts', 2, VOIX_CLIENT],
  ['src/lib/caisse.ts', 29, VOIX_CLIENT],
  ['src/lib/caisseClient.ts', 30, VOIX_CLIENT],
  // Le refus d'un import ou d'un retrait parti sans réponse, dans ses deux registres (relecture de « Ma banque », 12/12/2026).
  ['src/lib/coupureDuReseau.ts', 4, BRANCHE_CLIENT],
  ['src/lib/caisseClientLecture.ts', 7, VOIX_CLIENT],
  ['src/lib/caisseDesEncaissements.ts', 1, VOIX_CLIENT],
  ['src/lib/caseDossier.ts', 4, VOIX_CLIENT],
  ['src/lib/changementDeRib.ts', 33, VOIX_CLIENT],
  ['src/lib/codesDesClients.ts', 2, VOIX_CLIENT],
  ['src/lib/consigneDuBordereau.ts', 2, VOIX_CLIENT],
  ['src/lib/assuranceMaladieDansMaBanque.ts', 4, VOIX_CLIENT],
  ['src/lib/contactsExport.ts', 4, VOIX_CLIENT],
  ['src/lib/contactsFacture.ts', 7, VOIX_CLIENT],
  ['src/lib/contactsImportFichier.ts', 1, VOIX_CLIENT],
  ['src/lib/contactsVue.ts', 5, VOIX_CLIENT],
  ['src/lib/couvertureReleve.ts', 10, VOIX_CLIENT],
  ['src/lib/depotDesHonorairesVue.ts', 3, VOIX_CLIENT],
  ['src/lib/documentsEtDemandes.ts', 5, VOIX_CLIENT],
  ['src/lib/documentsEtDemandesLecture.ts', 6, VOIX_CLIENT],
  ['src/lib/documentsEtDemandesVue.ts', 18, VOIX_CLIENT],
  ['src/lib/droitsAcces.ts', 3, VOIX_CLIENT],
  ['src/lib/duContrePayeVue.ts', 16, VOIX_CLIENT],
  ['src/lib/echeancierClient.ts', 53, VOIX_CLIENT],
  ['src/lib/ecrituresLibresVue.ts', 2, VOIX_CLIENT],
  ['src/lib/encaissementsFactures.ts', 1, VOIX_CLIENT],
  ['src/lib/encartFactureElectronique.ts', 6, VOIX_CLIENT],
  ['src/lib/espaceVentes.ts', 65, VOIX_CLIENT],
  ['src/lib/especesDuClientHorsDesReprises.ts', 4, VOIX_CLIENT],
  ['src/lib/estimation.ts', 3, VOIX_CLIENT],
  ['src/lib/etatDuDossier.ts', 9, VOIX_CLIENT],
  ['src/lib/factureAssuranceMaladieLecture.ts', 5, VOIX_CLIENT],
  ['src/lib/factureAssuranceMaladieVue.ts', 20, VOIX_CLIENT],
  ['src/lib/journalDeLEspaceClient.ts', 12, VOIX_CLIENT],
  ['src/lib/lectureDesPieces.ts', 2, VOIX_CLIENT],
  ['src/lib/lecturesDuClient.ts', 12, VOIX_CLIENT],
  ['src/lib/lettresDuClient.ts', 9, VOIX_CLIENT],
  ['src/lib/lettresDuClientLecture.ts', 2, VOIX_CLIENT],
  ['src/lib/logoDesFacturesVue.ts', 9, VOIX_CLIENT],
  ['src/lib/lotsProbablementDejaImportes.ts', 5, VOIX_CLIENT],
  ['src/lib/modulesDuCabinet.ts', 2, VOIX_CLIENT],
  ['src/lib/notesDeFraisLecture.ts', 6, VOIX_CLIENT],
  ['src/lib/notesDeFraisVue.ts', 24, VOIX_CLIENT],
  ['src/lib/ouvertureDeMesPieces.ts', 3, VOIX_CLIENT],
  ['src/lib/paiementDeMesPieces.ts', 39, VOIX_CLIENT],
  ['src/lib/paiementsAssuranceMaladieLecture.ts', 5, VOIX_CLIENT],
  ['src/lib/paiementsAssuranceMaladieVue.ts', 22, VOIX_CLIENT],
  ['src/lib/parametresFacturationVue.ts', 19, VOIX_CLIENT],
  ['src/lib/piecesJointesEcarteesClient.ts', 21, VOIX_CLIENT],
  ['src/lib/previsionsPubliees.ts', 25, VOIX_CLIENT],
  ['src/lib/previsionsPublieesLecture.ts', 5, VOIX_CLIENT],
  ['src/lib/projectionDeLaSimulation.ts', 4, VOIX_CLIENT],
  ['src/lib/receptionParLeClient.ts', 26, VOIX_CLIENT],
  ['src/lib/receptionPlateforme.ts', 1, VOIX_CLIENT],
  ['src/lib/recettesDeCaisse.ts', 2, VOIX_CLIENT],
  ['src/lib/refusDesBordereaux.ts', 4, VOIX_CLIENT],
  ['src/lib/reglements.ts', 1, VOIX_CLIENT],
  ['src/lib/remplacementDesJourneesAssuranceMaladie.ts', 8, VOIX_CLIENT],
  ['src/lib/resteAEnvoyer.ts', 2, VOIX_CLIENT],
  ['src/lib/retourDuDepot.ts', 2, VOIX_CLIENT],
  ['src/lib/simulationVentesFacturees.ts', 2, VOIX_CLIENT],
  ['src/lib/situationsPublieesLecture.ts', 5, VOIX_CLIENT],
  ['src/lib/soldeDeLAccueil.ts', 8, VOIX_CLIENT],
  ['src/lib/sourceDeLaVente.ts', 14, VOIX_CLIENT],
  ['src/lib/tresorerieClient.ts', 64, VOIX_CLIENT],
  ['src/lib/tresorerieClientLecture.ts', 10, VOIX_CLIENT],
  ['src/lib/ventesDuClientLecture.ts', 4, VOIX_CLIENT],
  // PROMPT
  ['src/lib/categorisationIa.ts', 3, PROMPT],
  ['src/lib/extractionChamps.ts', 4, PROMPT],
  // SQL
  ['src/lib/paiementParLaCaisse.ts', 3, SQL],
]

describe('l’espace du cabinet vouvoie', () => {
  let sources: Source[] = []
  let trouvees: Trouvaille[] = []
  beforeAll(() => {
    sources = laSource()
    trouvees = lire(sources)
    // Le relevé lit toute la source une fois : sur une machine chargée, les dix secondes par défaut d'un crochet n'y suffisent pas.
  }, 120_000)

  it('le relevé part de tous les fichiers affichés, et n’est pas aveugle (plancher)', () => {
    expect(sources.length).toBeGreaterThan(700)
    expect(sources.some((s) => s.chemin === 'src/pages/dossier/BanqueTab.tsx')).toBe(true)
    expect(sources.some((s) => s.chemin === 'src/components/Layout.tsx')).toBe(true)
    expect(sources.some((s) => s.chemin === 'src/lib/importReleve.ts')).toBe(true)
  })

  it('aucun tutoiement hors des fichiers exceptés, et chaque exception garde son nombre exact', () => {
    const parFichier = new Map<string, Trouvaille[]>()
    for (const t of trouvees) parFichier.set(t.chemin, [...(parFichier.get(t.chemin) ?? []), t])
    const exceptes = new Map(EXCEPTIONS.map(([chemin, nombre]) => [chemin, nombre] as const))
    const fautes: string[] = []
    for (const [chemin, liste] of parFichier) {
      const permis = exceptes.get(chemin)
      if (permis === undefined) fautes.push(...liste.map((t) => `${chemin}:${t.ligne} « ${t.texte} »`))
      else if (liste.length !== permis) fautes.push(`${chemin} : ${liste.length} occurrences, ${permis} permises`)
    }
    for (const [chemin, nombre] of exceptes) {
      if (!parFichier.has(chemin)) fautes.push(`${chemin} : exception de ${nombre} qui ne tutoie plus — la retirer`)
    }
    expect(fautes).toEqual([])
  })

  it('chaque exception existe dans la source, une seule fois, avec une raison', () => {
    const chemins = new Set(sources.map((s) => s.chemin))
    const vus = new Set<string>()
    for (const [chemin, nombre, raison] of EXCEPTIONS) {
      expect(chemins.has(chemin), chemin).toBe(true)
      expect(vus.has(chemin), `${chemin} deux fois`).toBe(false)
      vus.add(chemin)
      expect(nombre, chemin).toBeGreaterThan(0)
      expect(raison.length, chemin).toBeGreaterThan(20)
    }
  })

  it('les écrans du cabinet seuls ne sont jamais exceptés', () => {
    for (const [chemin] of EXCEPTIONS) {
      expect(chemin, chemin).not.toMatch(/^src\/pages\/dossier\/(Banque|Ecritures|Cloture|Cotisations|Estimation|Pieces|Revision|Tva|Bilan|Balance)[A-Za-z]*Tab\.tsx$/)
    }
  })

  it('défaut planté : un tutoiement dans une chaîne, un gabarit ou du JSX est vu ; un commentaire, un import et un mot voisin non', () => {
    const planter = (texte: string) => lire([{ chemin: 'src/pages/Plante.tsx', texte }]).map((t) => t.texte)
    expect(planter('const a = "Recharge la page, tu verras"')).toEqual(['tu'])
    expect(planter('const a = `Voici ton dossier ${x} et ta pièce`')).toEqual(['ton', 'ta'])
    expect(planter('export const F = () => <p>Ce que tu attends, t’as vu ?</p>')).toEqual(['tu', 't’'])
    expect(planter('const a = \'Ton compte\'')).toEqual(['Ton'])
    expect(planter('// tu peux\n/* ton cabinet */\nconst a = 1')).toEqual([])
    expect(planter('import x from \'./ta\'\nconst b = "attendu, tutoyer, toit, métal, tes_t"')).toEqual([])
    expect(planter('const c = "vous avez déposé votre pièce"')).toEqual([])
  })

  it('défaut planté : le comptage d’une exception se lit — une occurrence de plus ou de moins est une faute', () => {
    const [chemin, nombre] = EXCEPTIONS[0]
    const texte = readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8')
    const reel = lire([{ chemin, texte }]).length
    expect(reel).toBe(nombre)
    const plus = lire([{ chemin, texte: `${texte}\nexport const planteAjoutee = 'ton cabinet'\n` }]).length
    expect(plus).toBe(nombre + 1)
  })
})
