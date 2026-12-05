import * as pdfjsLib from 'pdfjs-dist'
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ancragesDesCases, planDeRemplissage } from './gabarit2035'
import type { EnteteDeclaration, FiletHorizontal, FiletVertical, FragmentTexte, Inscription, PageFormulaire } from './gabarit2035'
import { planDeLaLigne23, planDuCadre7 } from './gabaritCadre7'
import type { Cadre7ARemplir } from './cadre7'
import { planDeRemplissage2035E } from './gabarit2035E'
import type { EnteteAnnexe2035E } from './gabarit2035E'
import { mentionDeLAnnexe2035E } from './saisies2035E'
import type { CadreMonoSaisi } from './saisies2035E'
import { mentionDuPdf, modeleDuFormulaire } from './modeles2035'
import { planDuCadre1 } from './gabaritCadre1'
import type { Cadre1ARemplir } from './casesDeduites2035'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker

// Remplissage du formulaire 2035 officiel. Coquille volontairement mince autour des deux
// bibliothèques PDF : pdf.js pour LIRE le formulaire vierge (où sont les cases), pdf-lib pour ÉCRIRE
// par-dessus. Toute la géométrie et toutes les décisions vivent dans gabarit2035.ts, qui est testé —
// ici il ne reste que de la plomberie, qu'aucun test ne pourrait exécuter (pdf.js touche au DOM dès
// l'import).
//
// Le modèle vierge est servi depuis public/formulaires/ plutôt que demandé à l'utilisateur : « un
// bouton, un cerfa rempli » ne marche pas si on commence par réclamer un PDF.

// Le millésime est dans le nom : quand la DGFiP publiera l'édition suivante, on ajoutera un fichier
// au lieu d'écraser celui avec lequel les déclarations passées ont été produites. Le modèle de chaque exercice se lit dans
// lib/modeles2035.ts (étape 2035S6) : l'exercice N se remplit sur le millésime N + 1, et sans le sien sur le dernier livré, sous un avertissement
// écrit en tête de chaque page remplie (2035S-Q5, (B)).

// Les deux premières pages portent la 2035-A et la 2035-B ; la troisième, l'annexe 2035-E, ne se lit que quand elle est
// due. Les deux dernières (2035-F et 2035-G, capital et filiales d'une société) ne sont pas alimentées ; les lire
// coûterait du temps pour rien.
const PAGES_LUES = 2
const PAGE_2035E = 3
// Les lignes rouges que la marge du haut tient au-dessus du formulaire (14 points du bord, puis 9 par ligne) : au-delà, elles
// chevauchent l'en-tête imprimé (« Formulaire obligatoire », le titre).
const LIGNES_DE_LA_MARGE_DU_HAUT = 2

// pdf.js type le contenu d'une page comme une union « fragment de texte | balise de structure ».
// Seuls les fragments portent une position ; les balises n'ont pas de `str`, d'où le tri avant usage.
interface ItemTexte {
  str: string
  transform: number[]
  width: number
  height: number
}

// Extrait d'une page ce dont la géométrie a besoin : les fragments de texte (qui portent les codes
// de case) et les filets verticaux (qui délimitent les cases). Exportée pour la liasse 2033 (remplir2033.ts), qui lit ses
// pages de la même façon.
export async function lirePage(doc: pdfjsLib.PDFDocumentProxy, numero: number): Promise<PageFormulaire> {
  const page = await doc.getPage(numero)

  const fragments: FragmentTexte[] = (await page.getTextContent()).items
    .filter((i) => 'str' in i)
    .map((i) => {
      const t = i as ItemTexte
      return { texte: t.str, x: t.transform[4], y: t.transform[5], largeur: t.width, hauteur: t.height }
    })

  // Les cases du formulaire ne sont pas des rectangles pleins mais des traits. pdf.js rend chaque
  // tracé avec sa boîte englobante : un filet vertical est un tracé sans largeur et avec de la
  // hauteur. Le seuil de 2 points absorbe l'épaisseur du trait lui-même.
  const operations = await page.getOperatorList()
  const filets: FiletVertical[] = []
  // Et les filets horizontaux, de même (sans hauteur, avec de la largeur) : les lignes du cadre 7 n'ont qu'eux pour se situer.
  const filetsHorizontaux: FiletHorizontal[] = []
  for (let i = 0; i < operations.fnArray.length; i++) {
    if (operations.fnArray[i] !== pdfjsLib.OPS.constructPath) continue
    const boite = operations.argsArray[i][2] as number[] | undefined
    if (!boite) continue
    const [x0, y0, x1, y1] = boite
    if (x1 - x0 <= 2 && y1 - y0 > 4) filets.push({ x: (x0 + x1) / 2, y0, y1 })
    else if (y1 - y0 <= 2 && x1 - x0 > 4) filetsHorizontaux.push({ y: (y0 + y1) / 2, x0, x1 })
  }

  return { fragments, filets, filetsHorizontaux }
}

export interface Remplissage2035 {
  pdf: Uint8Array
  // Cases pour lesquelles un montant existait mais dont la position n'a pas pu être déduite du
  // formulaire. Vide en temps normal ; non vide, c'est que le millésime du modèle a changé et que le
  // repérage doit être revu. Jamais silencieux : un montant absent d'une déclaration ne se voit pas.
  codesSansAncrage: string[]
  // De même pour les lignes de l'annexe 2035-E, à part : leurs codes ne disent pas d'eux-mêmes de quelle page ils sont.
  codesSansAncrage2035E: string[]
  // Le cadre 7 de la 2035-B (lib/gabaritCadre7.ts) : les véhicules restés sans ligne — au-delà des lignes du formulaire, ou
  // tous quand le cadre n'a pas été repéré (`cadre7Repere` faux) —, à dire à l'écran. Vides et vrai sans cadre à remplir.
  vehiculesSansLigne: string[]
  cadre7Repere: boolean
  // La case « évaluation forfaitaire » et la cellule de la ligne 23 (CADRE7-Q4) : faux quand un cadre 7 était à reporter et
  // qu'elles n'ont pas été retrouvées sur la page 1 — à dire à l'écran. Vrai sans cadre à remplir.
  ligne23Reperee: boolean
}

// La page qui porte le cadre 7 : la 2035-B.
const PAGE_2035B = 2

// L'annexe 2035-E à porter sur la page 3 : ses lignes à l'euro (`calculer2035E(...).lignes`) et son en-tête.
export interface Annexe2035EARemplir {
  // `null` : une ligne « à saisir » (lib/saisies2035E.ts), qui porte « à saisir » en rouge dans sa case, jamais écrite 0.
  valeurs: ReadonlyMap<string, number | null>
  // Les codes des lignes encore à saisir, que la page 3 nomme en rouge (`mentionDeLAnnexe2035E`) ; vide, rien ne s'écrit et
  // le PDF est celui d'avant. Sans valeur par défaut : un appelant qui l'oublierait tairait ce qui manque.
  aSaisir: readonly string[]
  // Le cadre des mono-établissements tel que la saisie le dit (AH non dit, BK manquant : « à saisir » ; coché : dit en tête,
  // non imprimé) ; `null`, aucune saisie (drapeau baissé) : rien. Sans valeur par défaut, comme `aSaisir`.
  cadre: CadreMonoSaisi | null
  entete: EnteteAnnexe2035E
}

export async function remplir2035(
  valeurs: Map<string, number>,
  entete: EnteteDeclaration,
  // L'annexe quand elle est due, sinon null : sa page reste alors vierge. Sans valeur par défaut — un appelant qui
  // l'oublierait déposerait une liasse sans son annexe, et ce n'est pas à la compilation de le lui taire.
  annexe2035E: Annexe2035EARemplir | null,
  // L'exercice déclaré : il choisit le millésime du formulaire (lib/modeles2035.ts). Sans valeur par défaut — un appelant
  // qui l'oublierait imprimerait ses chiffres sous l'en-tête d'une autre année, le défaut que l'étape 2035S6 corrige.
  annee: number,
  // Le cadre 7 de la 2035-B (`cadre7DeLExercice`), ou null : le cadre reste vierge — aucun véhicule au barème, ou le paquet
  // d'archive, qui ne porte que ce que la validation a scellé. Sans valeur par défaut, comme l'annexe.
  cadre7: Cadre7ARemplir | null,
  // Les cases déduites du cadre 1 de la 2035-A (lib/casesDeduites2035.ts : AK, CV ou AT, DA), ou null : le cadre reste vierge
  // — drapeau `CASES_DEDUITES_PREVUES` baissé, ou un exercice validé, que l'instantané ne scelle pas avec ce cadre. Sans valeur
  // par défaut, comme le cadre 7.
  cadre1: Cadre1ARemplir | null,
): Promise<Remplissage2035> {
  const modeleDeLExercice = modeleDuFormulaire(annee)
  // Sans son millésime, le dernier livré (avec sa mention, plus bas) ; aucun modèle du tout ne se voit que si l'application n'en livre plus.
  if (!modeleDeLExercice) throw new Error(`Formulaire 2035 des revenus ${annee} absent de l’application`)
  const reponse = await fetch(modeleDeLExercice.chemin)
  if (!reponse.ok) throw new Error(`Formulaire 2035 introuvable (${reponse.status})`)
  const modele = await reponse.arrayBuffer()

  // pdf.js consomme (« detach ») le tampon qu'on lui passe : sans copie, pdf-lib recevrait ensuite un
  // ArrayBuffer vidé. Bug silencieux et déroutant, d'où la copie explicite.
  const doc = await pdfjsLib.getDocument({ data: modele.slice(0) }).promise
  const pages: PageFormulaire[] = []
  for (let n = 1; n <= Math.min(PAGES_LUES, doc.numPages); n++) pages.push(await lirePage(doc, n))

  const { inscriptions, codesSansAncrage } = planDeRemplissage(ancragesDesCases(pages), valeurs, entete, pages)
  // « À saisir », dessiné en rouge : distinct au premier regard d'un montant porté (bleu) comme du formulaire (noir).
  const aSaisir: Inscription[] = []
  // Le cadre 1 sur la page 1 seule : ses codes (AK, CV, AT, DA, AJ, le code du praticien) ne sont pas ceux des cases de montant,
  // et une case non repérée se dit comme un montant sans ancrage.
  if (cadre1) {
    const plan = planDuCadre1(pages[0] ?? { fragments: [], filets: [] }, 1, cadre1)
    inscriptions.push(...plan.inscriptions)
    aSaisir.push(...plan.aSaisir)
    codesSansAncrage.push(...plan.codesSansAncrage)
  }

  // La page 3 se repère SEULE, avec ses propres codes : lue avec les deux premières, son « BK » (les effectifs) se
  // confondrait avec celui de la ligne 25 (gabarit2035E.ts).
  // Un modèle sans troisième page se lit comme une page vide : aucune ancre, et chaque ligne non nulle est dite.
  let codesSansAncrage2035E: string[] = []
  let page3: PageFormulaire | null = null
  if (annexe2035E) {
    page3 = doc.numPages >= PAGE_2035E ? await lirePage(doc, PAGE_2035E) : { fragments: [], filets: [] }
    const plan = planDeRemplissage2035E(page3, PAGE_2035E, annexe2035E.valeurs, annexe2035E.entete, annexe2035E.cadre)
    inscriptions.push(...plan.inscriptions)
    aSaisir.push(...plan.aSaisir)
    codesSansAncrage2035E = plan.codesSansAncrage
  }

  // pdf-lib n'est chargé qu'ici : c'est 300 Ko dont l'écran n'a besoin qu'au clic sur « remplir ».
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const pdf = await PDFDocument.load(modele)
  const police = await pdf.embedFont(StandardFonts.Helvetica)
  const feuilles = pdf.getPages()

  // Une valeur qui déborderait de sa zone (`largeurMax`, l'en-tête) : la police se réduit jusqu'à 5,5 points, puis le texte se
  // coupe, marqué « … » — la règle de remplir2035SD.ts. Sans `largeurMax`, ou qui tient, le texte s'écrit tel quel.
  const ajuster = (i: Inscription): { texte: string; taille: number } => {
    if (i.largeurMax === undefined) return { texte: i.texte, taille: i.taille }
    const largeurMax = Math.max(i.largeurMax, 10)
    let taille = i.taille
    while (taille > 5.5 && police.widthOfTextAtSize(i.texte, taille) > largeurMax) taille -= 0.5
    let texte = i.texte
    while (texte.length > 1 && police.widthOfTextAtSize(texte, taille) > largeurMax) texte = `${texte.slice(0, -2)}…`
    return { texte, taille }
  }
  const dessiner = (i: Inscription, couleur: ReturnType<typeof rgb>) => {
    const feuille = feuilles[i.page - 1]
    if (!feuille) return
    const { texte, taille } = ajuster(i)
    const largeur = police.widthOfTextAtSize(texte, taille)
    const x = i.alignement === 'droite' ? i.x - largeur
      : i.alignement === 'centre' ? i.x - largeur / 2
      : i.x
    feuille.drawText(texte, { x, y: i.y, size: taille, font: police, color: couleur })
  }
  // Bleu foncé plutôt que noir : sur une relecture papier, ce qui a été porté par l'application
  // se distingue immédiatement de ce qui était imprimé sur le formulaire.
  // Le cadre 7 se place après le chargement de la police : ses textes se mesurent pour tenir entre les filets de leur cellule.
  let vehiculesSansLigne: string[] = []
  let cadre7Repere = true
  if (cadre7 && pages[PAGE_2035B - 1]) {
    const plan = planDuCadre7(pages[PAGE_2035B - 1], PAGE_2035B, cadre7, (texte, taille) => police.widthOfTextAtSize(texte, taille))
    inscriptions.push(...plan.inscriptions)
    aSaisir.push(...plan.aSaisir)
    vehiculesSansLigne = plan.vehiculesSansLigne
    cadre7Repere = plan.repere
  } else if (cadre7) {
    vehiculesSansLigne = cadre7.lignes.map((l) => l.nom)
    cadre7Repere = false
  }
  // La ligne 23 de la 2035-A (CADRE7-Q4) : la case de l'évaluation forfaitaire cochée et le total A, dès qu'un cadre 7 existe.
  let ligne23Reperee = true
  if (cadre7) {
    const plan = pages[0] ? planDeLaLigne23(pages[0], 1, cadre7) : null
    ligne23Reperee = plan?.repere ?? false
    if (plan) {
      inscriptions.push(...plan.inscriptions)
      aSaisir.push(...plan.aSaisir)
    }
  }

  for (const i of inscriptions) dessiner(i, rgb(0, 0, 0.6))
  for (const i of aSaisir) dessiner(i, rgb(0.75, 0, 0))

  // Le millésime qui n'est pas le bon se dit sur le papier lui-même, en rouge, dans la marge du haut des pages remplies.
  const mention = mentionDuPdf(annee)
  if (mention.length > 0) {
    for (const numero of new Set([...inscriptions, ...aSaisir].map((i) => i.page))) {
      const feuille = feuilles[numero - 1]
      if (!feuille) continue
      const haut = feuille.getHeight()
      mention.forEach((ligne, k) => {
        feuille.drawText(ligne, { x: 28, y: haut - 14 - k * 9, size: 7, font: police, color: rgb(0.75, 0, 0) })
      })
    }
  }

  // Les lignes de l'annexe encore à saisir se disent sur SA page, sous la mention du millésime quand il y en a une. La marge du
  // haut n'en tient que deux (relecture à l'œil du 05/12/2026 : la troisième chevauchait « Formulaire obligatoire » et le titre
  // de l'annexe) ; les suivantes vont sous le dernier cadre de la page, dans le blanc du bas, au même pas.
  const avertissementAnnexe = annexe2035E ? mentionDeLAnnexe2035E(annexe2035E.aSaisir, annexe2035E.cadre?.etat === 'coche') : []
  const pageAnnexe = feuilles[PAGE_2035E - 1]
  if (avertissementAnnexe.length > 0 && pageAnnexe) {
    const haut = pageAnnexe.getHeight()
    const basDuFormulaire = Math.min(
      ...(page3?.fragments ?? []).map((f) => f.y), ...(page3?.filets ?? []).map((f) => f.y0), haut / 2,
    )
    let enBas = 0
    avertissementAnnexe.forEach((ligne, k) => {
      const rang = mention.length + k
      const y = rang < LIGNES_DE_LA_MARGE_DU_HAUT ? haut - 14 - rang * 9 : basDuFormulaire - 12 - (enBas++) * 9
      pageAnnexe.drawText(ligne, { x: 28, y, size: 7, font: police, color: rgb(0.75, 0, 0) })
    })
  }

  return { pdf: await pdf.save(), codesSansAncrage, codesSansAncrage2035E, vehiculesSansLigne, cadre7Repere, ligne23Reperee }
}
