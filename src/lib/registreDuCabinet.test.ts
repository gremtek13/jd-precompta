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
// LIMITE ADMISE : le scanner lit le mot, pas la phrase. L'impératif à la deuxième personne du singulier (« Recharge la page »,
// « ne demande pas ») a son propre relevé, plus bas, sur une liste fermée de formes en tête de phrase ; un impératif hors de
// cette liste ou au milieu d'une phrase (« …, ou retire la ligne »), et un accord (« que tu as importé » ne porte qu'un « tu »),
// ne se lisent qu'à la relecture d'une demande de fusion ; il laisse passer un tutoiement écrit en morceaux (`'t' + 'es'`).
// Une chaîne d'un fichier excepté qui sert AUSSI le cabinet n'est pas couverte : les écrans des deux espaces portent un
// paramètre `espace`, et la branche du cabinet y est écrite ailleurs que dans les lignes comptées ici.

const TUTOIEMENT = /(?<![\p{L}\p{N}_])(?:tu|toi|ton|ta|tes|te)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])t['’]/giu

const PAGE_CLIENT = 'écran de l’espace client, tutoiement conservé (NEUF4-Q1 (A))'
const BRANCHE_CLIENT = 'écran des deux espaces : la branche `espace === \'client\'` tutoie, celle du cabinet est neutre ou vouvoyée (NEUF4-Q1 (A))'
const VOIX_CLIENT = 'module à la voix du client (ses libellés, ses refus, ses états), tutoiement conservé (NEUF4-Q1 (A))'
const PROMPT = 'consigne au modèle, hors de l’affichage : le texte part au modèle et ne se lit nulle part'
const SQL = 'gabarits recopiés du `raise exception` des migrations, que le test confronte : non modifiables ici (la base reste intacte)'
const SANS_ESPACE = 'écran ou module sans paramètre d’espace (connexion, mot de passe, double authentification) : laissé tel quel, à trancher par le cabinet'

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
  ['src/pages/ClientAchats.tsx', 22, PAGE_CLIENT], // deux de plus le 12/12/2026 : le commentaire de la réponse perdue d'« J'ai payé »
  ['src/pages/ClientAnalyse.tsx', 11, PAGE_CLIENT],
  ['src/pages/ClientBanque.tsx', 98, PAGE_CLIENT],
  ['src/pages/ClientCaisse.tsx', 41, PAGE_CLIENT],
  ['src/pages/ClientComptes.tsx', 15, PAGE_CLIENT],
  ['src/pages/ClientDemandes.tsx', 14, PAGE_CLIENT],
  ['src/pages/ClientDocuments.tsx', 6, PAGE_CLIENT],
  ['src/pages/ClientEcheancier.tsx', 3, PAGE_CLIENT],
  ['src/pages/ClientHome.tsx', 48, PAGE_CLIENT],
  ['src/pages/ClientInformations.tsx', 12, PAGE_CLIENT],
  ['src/pages/ClientLettresDeMission.tsx', 10, PAGE_CLIENT],
  ['src/pages/ClientNotesDeFrais.tsx', 12, PAGE_CLIENT],
  ['src/pages/ClientSimulation.tsx', 7, PAGE_CLIENT],
  ['src/pages/ClientTresorerie.tsx', 6, PAGE_CLIENT],
  ['src/pages/ClientUpload.tsx', 11, PAGE_CLIENT],
  ['src/pages/ClientVentes.tsx', 10, PAGE_CLIENT],
  ['src/pages/EcheancierAccueil.tsx', 2, PAGE_CLIENT],
  ['src/pages/PaiementParMaCaisse.tsx', 16, PAGE_CLIENT],
  ['src/pages/SoldeAccueil.tsx', 2, PAGE_CLIENT],
  ['src/pages/SqueletteDesVentesDeLAccueil.tsx', 3, PAGE_CLIENT], // 19/12/2026 : le squelette des ventes de l'accueil, chargées à part
  ['src/pages/TuilesVentesClient.tsx', 6, PAGE_CLIENT],
  ['src/pages/dossier/ConnexionsClient.tsx', 29, PAGE_CLIENT],
  ['src/components/CarteEtatDuDossier.tsx', 1, PAGE_CLIENT],
  // SANS_ESPACE
  ['src/pages/InscriptionExigee.tsx', 1, SANS_ESPACE],
  ['src/pages/RetourBanque.tsx', 1, SANS_ESPACE],
  ['src/lib/doubleAuthentification.ts', 31, SANS_ESPACE],
  // BRANCHE_CLIENT
  // 4 depuis la relecture adverse du 12/12/2026 : les trois phrases d'une coupure de la clé `client` de COUPURES, choisie par
  // `estCabinet` comme le message de la session.
  ['src/lib/commentaires.ts', 4, BRANCHE_CLIENT],
  // La phrase de la clé `client` de MOTS_DES_LICENCES.adresse, choisie par l'espace de la page « Licences des composants » (HEIC-Q4).
  ['src/lib/licencesDesComposants.ts', 1, BRANCHE_CLIENT],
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
  ['src/lib/analyseClient.ts', 25, VOIX_CLIENT],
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
  ['src/lib/caisseClient.ts', 34, VOIX_CLIENT],
  // Le refus d'un import ou d'un retrait parti sans réponse, dans ses deux registres (relecture de « Ma banque », 12/12/2026).
  ['src/lib/coupureDuReseau.ts', 4, BRANCHE_CLIENT],
  ['src/lib/caisseClientLecture.ts', 7, VOIX_CLIENT],
  ['src/lib/caisseDesEncaissements.ts', 1, VOIX_CLIENT],
  ['src/lib/caseDossier.ts', 4, VOIX_CLIENT],
  ['src/lib/changementDeRib.ts', 33, VOIX_CLIENT],
  ['src/lib/codesDesClients.ts', 2, VOIX_CLIENT],
  ['src/lib/consigneDuBordereau.ts', 2, VOIX_CLIENT],
  ['src/lib/consigneDesPages.ts', 1, VOIX_CLIENT], // DEPOT-PAGES-Q1 : la consigne des pages, sous la zone de dépôt et sous la photo
  ['src/lib/envoiDuClient.ts', 5, VOIX_CLIENT], // MAIL-DEST-Q1 (A) : les refus et l'avis qu'un accès client seul reçoit
  ['src/lib/assuranceMaladieDansMaBanque.ts', 4, VOIX_CLIENT],
  ['src/lib/contactsExport.ts', 4, VOIX_CLIENT],
  ['src/lib/creationCoupee.ts', 3, VOIX_CLIENT], // 13/12/2026 : la clé `client` des trois phrases d'une création coupée que la relecture a dite absente
  ['src/lib/contactsFacture.ts', 7, VOIX_CLIENT],
  ['src/lib/contactsImportFichier.ts', 1, VOIX_CLIENT],
  ['src/lib/contactsVue.ts', 5, VOIX_CLIENT],
  ['src/lib/couvertureReleve.ts', 10, VOIX_CLIENT],
  ['src/lib/depotDesHonorairesVue.ts', 3, VOIX_CLIENT],
  ['src/lib/documentsEtDemandes.ts', 5, VOIX_CLIENT],
  ['src/lib/documentsEtDemandesLecture.ts', 6, VOIX_CLIENT],
  ['src/lib/documentsEtDemandesVue.ts', 23, VOIX_CLIENT],
  ['src/lib/droitsAcces.ts', 3, VOIX_CLIENT],
  ['src/lib/duContrePayeVue.ts', 16, VOIX_CLIENT],
  ['src/lib/echeancierClient.ts', 57, VOIX_CLIENT],
  ['src/lib/ecrituresLibresVue.ts', 2, VOIX_CLIENT],
  ['src/lib/encaissementsFactures.ts', 3, VOIX_CLIENT], // le 01/01/2027 : la phrase du mouvement non lu, pour une facture d'avant la bascule (jourc-20#1)
  ['src/lib/encartFactureElectronique.ts', 6, VOIX_CLIENT],
  ['src/lib/espaceVentes.ts', 84, VOIX_CLIENT], // le 01/01/2027 : les neuf phrases d'une facture ou d'un avoir figés réécrites au client (jourb-14#1, jourb-16#1, jourb-16#2, jourd-15#1), une pour l'échéance d'un achat, une pour la relève
  ['src/lib/especesDuClientHorsDesReprises.ts', 4, VOIX_CLIENT],
  ['src/lib/especesSurUnePieceRegleeParLeReleve.ts', 5, VOIX_CLIENT],
  ['src/lib/estimation.ts', 3, VOIX_CLIENT],
  ['src/lib/etatDuDossier.ts', 11, VOIX_CLIENT],
  ['src/lib/factureAssuranceMaladieLecture.ts', 5, VOIX_CLIENT],
  ['src/lib/factureAssuranceMaladieVue.ts', 20, VOIX_CLIENT],
  ['src/lib/gesteDuClientCoupe.ts', 20, VOIX_CLIENT], // quatre de plus le 12/12/2026 (les deux phrases d'une coupure tranchée par la relecture) après six de plus le même jour : le brouillon, la facture et l'avoir de « Mes ventes › Factures »
  ['src/lib/journalDeLEspaceClient.ts', 15, VOIX_CLIENT], // trois de plus le 18/12/2026 : la limite du journal dite sans factures ni devis à un accès sans « Ventes »
  ['src/lib/lectureDesPieces.ts', 2, VOIX_CLIENT],
  ['src/lib/lecturesDuClient.ts', 13, VOIX_CLIENT],
  ['src/lib/lettresDuClient.ts', 9, VOIX_CLIENT],
  ['src/lib/logoDesFacturesVue.ts', 9, VOIX_CLIENT],
  ['src/lib/lotsProbablementDejaImportes.ts', 5, VOIX_CLIENT],
  ['src/lib/modulesDuCabinet.ts', 3, VOIX_CLIENT],
  ['src/lib/notesDeFraisLecture.ts', 6, VOIX_CLIENT],
  ['src/lib/notesDeFraisVue.ts', 25, VOIX_CLIENT], // un de plus le 19/12/2026 : l'avis du barème du dernier millésime (KM2027-Q1), dans le formulaire du client seul
  ['src/lib/ouvertureDeMesPieces.ts', 3, VOIX_CLIENT],
  ['src/lib/paiementDeMesPieces.ts', 39, VOIX_CLIENT],
  ['src/lib/paiementsAssuranceMaladieLecture.ts', 5, VOIX_CLIENT],
  ['src/lib/paiementsAssuranceMaladieVue.ts', 24, VOIX_CLIENT],
  ['src/lib/parametresFacturationVue.ts', 20, VOIX_CLIENT],
  ['src/lib/piecesJointesEcarteesClient.ts', 25, VOIX_CLIENT], // 24 depuis PATIENT-DOC-Q1 (A) : la consigne du numéro de sécurité sociale lu ; 25 depuis mes-pieces-liste#1, le bordereau sans renvoi
  ['src/lib/previsionsPubliees.ts', 21, VOIX_CLIENT],
  ['src/lib/previsionsPublieesLecture.ts', 5, VOIX_CLIENT],
  ['src/lib/projectionDeLaSimulation.ts', 15, VOIX_CLIENT], // deux de plus le 27/12/2026 : les phrases de la borne de SIM-MOIS-Q1 ; quatre de plus le 25/12/2026 : les deux phrases de SIM-COUV-Q2 (A et B) ; trois de plus le 24/12/2026 : la phrase de l'attente du relevé (SIM-COUV-Q1) ; deux de plus, celle du dossier sans relevé contrôlé
  ['src/lib/receptionParLeClient.ts', 27, VOIX_CLIENT],
  ['src/lib/receptionPlateforme.ts', 1, VOIX_CLIENT],
  ['src/lib/recettesDeCaisse.ts', 2, VOIX_CLIENT],
  ['src/lib/refusDesBordereaux.ts', 4, VOIX_CLIENT],
  ['src/lib/refusDesNumerosDeSecuriteSociale.ts', 5, VOIX_CLIENT],
  ['src/lib/reglements.ts', 1, VOIX_CLIENT],
  ['src/lib/remplacementDesJourneesAssuranceMaladie.ts', 8, VOIX_CLIENT],
  ['src/lib/resteAEnvoyer.ts', 2, VOIX_CLIENT],
  ['src/lib/retourDuDepot.ts', 2, VOIX_CLIENT],
  ['src/lib/simulationVentesFacturees.ts', 2, VOIX_CLIENT],
  ['src/lib/situationsPublieesLecture.ts', 5, VOIX_CLIENT],
  ['src/lib/soldeDeLAccueil.ts', 8, VOIX_CLIENT],
  ['src/lib/sourceDeLaVente.ts', 14, VOIX_CLIENT],
  ['src/lib/tresorerieClient.ts', 89, VOIX_CLIENT],
  ['src/lib/tresorerieClientLecture.ts', 10, VOIX_CLIENT],
  ['src/lib/ventesDuClientLecture.ts', 4, VOIX_CLIENT],
  // PROMPT
  ['src/lib/categorisationIa.ts', 3, PROMPT],
  ['src/lib/extractionChamps.ts', 4, PROMPT],
  // SQL (la quatrième depuis le 14/12/2026 : le refus de la n° 49, CAISSE-NUM, en production depuis 318, qui ne se dit qu'au
  // client sans « Ventes »)
  ['src/lib/paiementParLaCaisse.ts', 10, SQL], // 10 depuis la préparée 74 (COURSES2-Q1) : ses deux refus neufs au client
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

// ── Les impératifs à la deuxième personne du singulier ────────────────────────────────────────────────────────────────────
//
// Le relevé des pronoms ne voit pas « Recharge la page » ni « ne demande pas au client » : deux relectures du 12/12/2026 en ont
// trouvé par hasard dans des textes du cabinet. Ce second relevé lit, dans les mêmes nœuds, une LISTE FERMÉE de formes de
// l'impératif singulier (`IMPERATIFS`, et leurs formes à trait d'union : « relis-la », « retire-le ») là où une phrase commence :
// en tête d'une chaîne qui n'est pas la suite d'une concaténation, ou après « . », « ! », « ? », « : », « ; », « ( »,
// « « », « puis » et « sinon », précédées ou non de « ne » et de leurs pronoms (« ne les importe »). Il ne lit pas « et » ni
// « ou » : « Le cabinet confirme le régime, ou corrige le statut » est un indicatif. Une forme hors de la liste passe (la liste
// part de ce que le balayage du 12/12/2026 a trouvé, plus les verbes fréquents des écrans) ; une forme qui est aussi un nom ou un
// adjectif (« Note », « Copie », « Sauvegarde », « Vide », « Passe », « Garde », « Valide ») n'y entre pas.
//
// VOUV-Q3 (A), 14/12/2026 : un second filet, hors de la tête de phrase — `FORMES_CONNUES`, une liste FERMÉE de formes qu'aucun
// indicatif ne porte, lue PARTOUT dans une chaîne, comme le fait registreDesEdgeFunctions.test.ts : toute forme à trait d'union
// d'un verbe et de son pronom (« ajoute-la », « rouvre-le », « dis-le » : `-le`, `-la`, `-les`, `-lui`, `-en`, `-y`, `-moi`, hors
// les formes en `-ez`, `-ons` et `-tes`, qui sont le vouvoiement), et les formes « réessaie », « réessaye », « recharge la page »,
// « patiente », « ressaisis », « reformule une/la/le », « colle le/la », « ramène », « renouvelle l’accord ». Un impératif qui n'est
// ni en tête de phrase ni dans cette liste (« …, ou retire la ligne ») ne se lit toujours qu'à la relecture : « retire » ou
// « corrige » sans pronom sont aussi des indicatifs, le scanner ne les devine pas.
//
// Ne sont PAS lus : les fichiers dont le tutoiement est voulu en entier (les écrans et les modules du client, les écrans sans
// espace, les consignes au modèle : leurs exceptions ci-dessus), et, partout, la branche du client d'une condition sur l'espace
// (`espace === 'client' ? … : …`, `espace === 'client' && …`). Une exception porte sa raison et son nombre exact, comme
// celles des pronoms.

const IMPERATIFS = [
  'affine', 'ajoute', 'annule', 'appelle', 'associe', 'attends', 'autorise', 'change', 'choisis', 'clique', 'coche', 'complète',
  'confirme', 'consulte', 'contacte', 'convertis', 'corrige', 'crée', 'décoche', 'défais', 'définis', 'demande', 'dépose',
  'désigne', 'dis', 'écris', 'enregistre', 'envoie', 'essaie', 'essaye', 'établis', 'fais', 'génère', 'importe', 'indique',
  'laisse', 'lis', 'mets', 'modifie', 'ouvre', 'pose', 'précise', 'prends', 'préviens', 'range', 'rapproche', 'rattache',
  'recharge', 'réduis', 'réécris', 'refais', 'regarde', 'régénère', 'relance', 'relis', 'remets', 'remplace', 'remplis', 'rends',
  'renseigne', 'renvoie', 'reprends', 'réessaie', 'réessaye', 'ressaisis', 'retire', 'réunis', 'rouvre', 'saisis',
  'sélectionne', 'supprime', 'télécharge', 'transmets', 'utilise', 'vérifie', 'vois',
] as const

const DEBUT_DE_PHRASE = String.raw`(?:^\s*|[.!?:;(«]\s*|(?<![\p{L}\p{N}_])(?:puis|sinon,?)\s+)`
const NEGATION = String.raw`(?:ne\s+(?:(?:le|la|les|lui|leur|y|en|l['’])\s*){0,3})?`
const IMPERATIF = new RegExp(
  `${DEBUT_DE_PHRASE}${NEGATION}((?:${IMPERATIFS.join('|')})(?:-(?:le|la|les|lui|leur|en|y|moi))?)(?![\\p{L}\\p{N}_’'-])`, 'giu',
)

const FORMES_CONNUES = new RegExp(
  '(?<![\\p{L}\\p{N}_-])(?:réessaie|réessaye|recharge la page|patiente|ressaisis|reformule (?:une|la|le)|colle (?:le|la)|ramène|' +
    'renouvelle l[’\\x27]accord)(?![\\p{L}\\p{N}_-])|' +
    '(?<![\\p{L}\\p{N}_-])\\p{L}+(?<!ez)(?<!ons)(?<!tes)-(?:le|la|les|lui|en|y|moi)(?![\\p{L}\\p{N}_’\\x27-])',
  'giu',
)

// La branche du client d'une condition sur l'espace : son tutoiement est voulu. La condition se lit `espace === 'client'`
// (ou `!== 'cabinet'`), ou par le booléen que les écrans des deux espaces en tirent (`client`, `auCabinet`).
const VERS_LE_CLIENT = /===\s*['"]client['"]|!==\s*['"]cabinet['"]|^!?\s*(?:client|estClient|espaceClient)$|^!\s*auCabinet$/
const VERS_LE_CABINET = /!==\s*['"]client['"]|===\s*['"]cabinet['"]|^auCabinet$|^!\s*client$/
function brancheDuClient(n: ts.Node, sf: ts.SourceFile): boolean {
  for (let enfant: ts.Node = n, p = n.parent; p; enfant = p, p = p.parent) {
    if (ts.isConditionalExpression(p)) {
      const condition = p.condition.getText(sf).trim()
      const nie = /^!\s*(?:client|estClient|espaceClient)$/.test(condition)
      if (enfant === p.whenTrue && VERS_LE_CLIENT.test(condition) && !nie) return true
      if (enfant === p.whenFalse && (VERS_LE_CABINET.test(condition) || nie)) return true
    }
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && enfant === p.right) {
      const gauche = p.left.getText(sf).trim()
      if (VERS_LE_CLIENT.test(gauche) && !/^!\s*(?:client|estClient|espaceClient)$/.test(gauche)) return true
    }
  }
  return false
}

// La tête d'une chaîne ne commence une phrase que si la chaîne ne continue pas une concaténation, ni un gabarit, ni un texte JSX.
function teteEnDebutDePhrase(n: ts.Node): boolean {
  // Le premier texte d'un élément JSX commence sa phrase ; un texte qui suit une expression ou un élément la continue.
  if (ts.isJsxText(n)) return ts.isJsxElement(n.parent) && n.parent.children[0] === n
  if (ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) return false
  const p = n.parent
  const porteur = ts.isTemplateHead(n) ? p : n
  const parent = porteur.parent
  return !(parent && ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.PlusToken && parent.right === porteur)
}

function lireLesImperatifs(sources: readonly Source[]): Trouvaille[] {
  const trouvees: Trouvaille[] = []
  for (const { chemin, texte } of sources) {
    const sf = ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest, true, chemin.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const juger = (n: ts.Node, t: string) => {
      // Un mot seul (`'retire'`, `'confirme'`) est une valeur du code, jamais une phrase.
      if (!/\s/.test(t.trim()) || brancheDuClient(n, sf)) return
      const lu = teteEnDebutDePhrase(n) ? t : `x${t}`
      const ligne = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
      // Chaque forme se compte une fois, par la position de son verbe : la tête de phrase et la liste fermée peuvent la lire toutes deux.
      const vues = new Set<number>()
      for (const m of lu.matchAll(IMPERATIF)) {
        vues.add(m.index + m[0].length - m[1].length)
        trouvees.push({ chemin, ligne, texte: m[1] })
      }
      for (const m of lu.matchAll(FORMES_CONNUES)) {
        if (!vues.has(m.index)) trouvees.push({ chemin, ligne, texte: m[0] })
      }
    }
    const visiter = (n: ts.Node): void => {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        if (!(ts.isImportDeclaration(n.parent) || ts.isExportDeclaration(n.parent))) juger(n, n.text)
      } else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isJsxText(n)) juger(n, n.text)
      ts.forEachChild(n, visiter)
    }
    visiter(sf)
  }
  return trouvees
}

// Les fichiers dont le tutoiement est voulu EN ENTIER : ceux des exceptions des pronoms, hors des écrans des deux espaces (lus,
// leur branche du client écartée) et des gabarits de la base (lus, ci-dessous).
const TUTOIEMENT_VOULU = new Set(EXCEPTIONS.filter(([, , raison]) => raison !== BRANCHE_CLIENT && raison !== SQL).map(([chemin]) => chemin))

const SQL_IMPERATIF = 'refus recopié du `raise exception` d’une fonction de la base, que son test confronte au texte exporté : '
  + 'il se vouvoiera par la migration des refus qui tutoient (VOUV-Q1 et Q2 (A)), pas ici'
const DESCRIPTION = 'indicatif à la troisième personne : la pastille ou l’infobulle dit ce que le bouton ou la ligne fait, ce n’est pas un ordre'
const NOM = 'un nom en tête de libellé (« Demande « … » », « Relance des clients du client »), pas un verbe'
const BRANCHE_CLIENT_SANS_CONDITION = 'texte du client sous une condition qui ne nomme pas l’espace (`onAdresseUpdated` : seul l’écran du client ne la passe pas)'
const AU_CLIENT = 'texte que seul le client lit (`aideDuClient`, `finDuRetraitDuClient`), sans pronom : tutoiement voulu'

// Chaque exception : le fichier, le nombre EXACT d'impératifs lus, sa raison.
const EXCEPTIONS_IMPERATIFS: ReadonlyArray<readonly [string, number, string]> = [
  // SQL_IMPERATIF
  ['src/lib/affectationBanque.ts', 2, SQL_IMPERATIF],
  ['src/lib/compteDeBilan.ts', 3, SQL_IMPERATIF],
  ['src/lib/cotisationPersonnelle.ts', 1, SQL_IMPERATIF],
  ['src/lib/cotisationRapprochee.ts', 1, SQL_IMPERATIF],
  ['src/lib/echeanceEmprunt.ts', 1, SQL_IMPERATIF],
  ['src/lib/hausseDuChiffreDAffaires.ts', 2, SQL_IMPERATIF],
  ['src/lib/lettrage.ts', 2, SQL_IMPERATIF],
  ['src/lib/liquidationTva.ts', 1, SQL_IMPERATIF],
  ['src/lib/parametresDesCotisations.ts', 1, SQL_IMPERATIF],
  ['src/lib/reglagesDExport.ts', 1, SQL_IMPERATIF],
  ['src/lib/reglementGroupe.ts', 4, SQL_IMPERATIF],
  ['src/lib/sensDesReglesIgnorees.ts', 1, SQL_IMPERATIF],
  ['src/lib/situationsPubliees.ts', 1, SQL_IMPERATIF],
  ['src/lib/validationDeLaFacture.ts', 1, SQL_IMPERATIF],
  ['src/lib/ventilationBanque.ts', 3, SQL_IMPERATIF],
  ['src/lib/paiementParLaCaisse.ts', 8, SQL_IMPERATIF], // 8 depuis la préparée 74 : « dis-le », « vérifie » de ses refus au client
  // DESCRIPTION
  ['src/pages/dossier/CaisseTab.tsx', 1, DESCRIPTION],
  ['src/pages/dossier/DocumentsTab.tsx', 1, DESCRIPTION],
  ['src/pages/dossier/PiecesTab.tsx', 1, DESCRIPTION],
  ['src/pages/dossier/EncaissementsFactureModal.tsx', 1, DESCRIPTION],
  ['src/lib/affectationEcran.ts', 1, DESCRIPTION],
  ['src/lib/previsionnelles.ts', 3, DESCRIPTION],
  ['src/lib/revisionPreuves.ts', 1, DESCRIPTION],
  ['src/lib/ventesJumelles.ts', 1, DESCRIPTION],
  // NOM
  ['src/pages/dossier/DemandesAuClient.tsx', 1, NOM],
  ['src/lib/lettresDeMissionVue.ts', 1, NOM],
  // BRANCHE_CLIENT, hors d'une condition sur l'espace
  ['src/pages/dossier/FactureFormModal.tsx', 2, BRANCHE_CLIENT_SANS_CONDITION], // 2 depuis VOUV-Q3 (A) : « demande-lui » s'ajoute à « saisis-la »
  // AU_CLIENT
  ['src/lib/correctionDuPaiement.ts', 4, AU_CLIENT], // 4 depuis VOUV-Q3 (A) : les deux « retire-le » des phrases du client
  ['src/lib/coupureDuReseau.ts', 2, 'la clé `client` de GESTES_COUPES, que seul l’espace du praticien lit : tutoiement voulu'],
  ['src/lib/commentaires.ts', 3, 'la clé `client` de COUPURES, choisie par `estCabinet` (relecture adverse du 12/12/2026) : tutoiement voulu'],
]

describe('l’espace du cabinet vouvoie : les impératifs', () => {
  let sources: Source[] = []
  let trouvees: Trouvaille[] = []
  beforeAll(() => {
    sources = laSource()
    trouvees = lireLesImperatifs(sources.filter((s) => !TUTOIEMENT_VOULU.has(s.chemin)))
  }, 120_000)

  it('le relevé lit les fichiers du cabinet, et n’est pas aveugle (plancher)', () => {
    expect(sources.length - TUTOIEMENT_VOULU.size).toBeGreaterThan(600)
    expect(TUTOIEMENT_VOULU.has('src/pages/dossier/BanqueTab.tsx')).toBe(false)
    expect(TUTOIEMENT_VOULU.has('src/pages/ClientBanque.tsx')).toBe(true)
    expect(TUTOIEMENT_VOULU.has('src/pages/dossier/FactureFormModal.tsx')).toBe(false)
    // Les exceptions comptent : la source les porte encore.
    expect(trouvees.length).toBeGreaterThanOrEqual(EXCEPTIONS_IMPERATIFS.reduce((s, [, n]) => s + n, 0))
  })

  it('aucun impératif tutoyé hors des fichiers exceptés, et chaque exception garde son nombre exact', () => {
    const parFichier = new Map<string, Trouvaille[]>()
    for (const t of trouvees) {
      const liste = parFichier.get(t.chemin)
      if (liste) liste.push(t)
      else parFichier.set(t.chemin, [t])
    }
    const exceptes = new Map(EXCEPTIONS_IMPERATIFS.map(([chemin, nombre]) => [chemin, nombre] as const))
    const fautes: string[] = []
    for (const [chemin, liste] of parFichier) {
      const permis = exceptes.get(chemin)
      if (permis === undefined) fautes.push(...liste.map((t) => `${chemin}:${t.ligne} « ${t.texte} »`))
      else if (liste.length !== permis) fautes.push(`${chemin} : ${liste.length} impératifs, ${permis} permis — ${liste.map((t) => `${t.ligne} « ${t.texte} »`).join(', ')}`)
    }
    for (const [chemin, nombre] of exceptes) {
      if (!parFichier.has(chemin)) fautes.push(`${chemin} : exception de ${nombre} qui ne tutoie plus — la retirer`)
    }
    expect(fautes).toEqual([])
  })

  it('chaque exception existe dans la source, une seule fois, hors des fichiers au tutoiement voulu, avec une raison', () => {
    const chemins = new Set(sources.map((s) => s.chemin))
    const vus = new Set<string>()
    for (const [chemin, nombre, raison] of EXCEPTIONS_IMPERATIFS) {
      expect(chemins.has(chemin), chemin).toBe(true)
      expect(TUTOIEMENT_VOULU.has(chemin), chemin).toBe(false)
      expect(vus.has(chemin), `${chemin} deux fois`).toBe(false)
      vus.add(chemin)
      expect(nombre, chemin).toBeGreaterThan(0)
      expect(raison.length, chemin).toBeGreaterThan(20)
    }
  })

  it('défaut planté : un impératif en tête de phrase est vu, dans une chaîne, un gabarit ou du JSX', () => {
    const planter = (texte: string) => lireLesImperatifs([{ chemin: 'src/pages/Plante.tsx', texte }]).map((t) => t.texte)
    expect(planter('const a = "Rien ne s’offre. Recharge la page."')).toEqual(['Recharge'])
    expect(planter('const a = "Elle a la forme d’un bordereau : ne demande pas au client de la renvoyer"')).toEqual(['demande'])
    expect(planter('const a = `La base n’a pas rendu l’adresse ${x} : relis-la avant de recommencer.`')).toEqual(['relis-la'])
    expect(planter('export const F = () => <p>Bac à sable. Ne les importe que dans un dossier d’essai ; puis choisis le mois.</p>')).toEqual(['importe', 'choisis'])
    expect(planter('const a = "Saisis le montant"')).toEqual(['Saisis'])
  })

  it('défaut planté : ni un indicatif, ni la suite d’une concaténation, ni un vouvoiement, ni la branche du client ne sont vus', () => {
    const planter = (texte: string) => lireLesImperatifs([{ chemin: 'src/pages/Plante.tsx', texte }]).map((t) => t.texte)
    expect(planter('const a = "Le cabinet confirme le régime, ou corrige le statut, et retire son écriture."')).toEqual([])
    expect(planter('const a = "Les situations ne se publient ni ne se " + "retire avant leur relecture."')).toEqual([])
    expect(planter('const a = "Rechargez la page : relisez-la, puis choisissez le mois."')).toEqual([])
    expect(planter('const a = espace === \'client\' ? \'Laisse vide.\' : \'Laissez vide.\'')).toEqual([])
    expect(planter('const a = espace !== \'client\' ? \'Laissez vide.\' : \'Laisse vide.\'')).toEqual([])
    expect(planter('export const F = () => <p>{espace === \'client\' && \'Recharge la page.\'}</p>')).toEqual([])
    expect(planter('export const F = () => <p>{x} retire la ligne</p>')).toEqual([])
    expect(planter('// Recharge la page.\nconst a = 1')).toEqual([])
    expect(planter('const a = "Note de frais ; Copie des fichiers ; Sauvegarde ; Vide : recalculé"')).toEqual([])
  })

  // VOUV-Q3 (A) : la liste fermée de formes, lue partout dans une chaîne, hors de la tête de phrase.
  it('défaut planté : une forme de la liste fermée est vue au milieu d’une phrase, jamais comptée deux fois', () => {
    const planter = (texte: string) => lireLesImperatifs([{ chemin: 'src/pages/Plante.tsx', texte }]).map((t) => t.texte)
    expect(planter('const a = "L’adresse manque, ajoute-la dans l’onglet Informations."')).toEqual(['ajoute-la'])
    expect(planter('const a = "La lecture a échoué ; si cela dure, rouvre-le puis réessaie."')).toEqual(['réessaie', 'rouvre-le'])
    expect(planter('const a = "Ce relevé est partiel, recharge la page avant de continuer."')).toEqual(['recharge la page'])
    expect(planter('export const F = () => <p>Rien ne part {x} : dis-lui de la renvoyer, ou patiente.</p>')).toEqual(['dis-lui', 'patiente'])
    expect(planter('const a = `Le ${x} manque : retire-le.`')).toEqual(['retire-le'])
    // Une forme en tête de phrase lue par les deux relevés ne compte qu'une fois.
    expect(planter('const a = "Fermé. Ajoute-la ici."')).toEqual(['Ajoute-la'])
  })

  it('défaut planté : le vouvoiement, un nom composé, une classe de style et la branche du client ne sont pas vus', () => {
    const planter = (texte: string) => lireLesImperatifs([{ chemin: 'src/pages/Plante.tsx', texte }]).map((t) => t.texte)
    expect(planter('const a = "L’adresse manque : ajoutez-la, rouvrez-le, faites-le, dites-le, ou réessayez."')).toEqual([])
    expect(planter('const a = "btn btn-qui-passe-a-la-ligne table-empilable-en-carte"')).toEqual([])
    expect(planter('const a = "Le relevé est peut-être incomplet, vis-à-vis du solde, c’est-à-dire partiel."')).toEqual([])
    expect(planter('const a = espace === \'client\' ? \'Il manque une adresse, ajoute-la ici.\' : \'Elle manque, ajoutez-la ici.\'')).toEqual([])
    expect(planter('const a = "Elle réessaiera plus tard, le cabinet patientera."')).toEqual([])
  })

  it('défaut planté : le comptage d’une exception se lit — un impératif de plus est une faute', () => {
    const [chemin, nombre] = EXCEPTIONS_IMPERATIFS[0]
    const texte = readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8')
    expect(lireLesImperatifs([{ chemin, texte }]).length).toBe(nombre)
    expect(lireLesImperatifs([{ chemin, texte: `${texte}\nexport const planteAjoute = 'Rien ne part : recharge la page.'\n` }]).length).toBe(nombre + 1)
  })
})
