import { TAILLE_MONTANT, formaterMontant } from './gabarit2035'
import type { FragmentTexte, Inscription, PageFormulaire } from './gabarit2035'
import { casesACocher } from './casesDeduites2035'
import type { Cadre1ARemplir } from './casesDeduites2035'
import { arrondiFiscalALEuro } from './arrondiFiscal'

// OÙ S'ÉCRIVENT LES CASES DÉDUITES DU CADRE 1 DE LA 2035-A (lib/casesDeduites2035.ts ; conception 66, § 9). Module pur : il
// reçoit la page lue par pdf.js et rend des inscriptions, que remplir2035.ts dessine.
//
// Sur le modèle 2026 (relevé le 04/12/2026), chaque code du cadre 1 est imprimé dans sa propre cellule, suivie de la case où
// va sa valeur, comme une case de montant : le PREMIER filet vertical à droite du code ferme sa cellule, le DEUXIÈME ferme
// la case. Pour AK, CV et AT la case est un carré à cocher d'une vingtaine de points (AK 308,7 → 328,5 ; CV 188,8 → 209,6 ;
// AT 493,2 → 513,9), où se pose une croix centrée ; pour DA, une cellule de montant (328,5 → 389,8), où le montant s'aligne
// à droite. Un code absent ou imprimé deux fois, une case d'une autre largeur : rien ne s'écrit, et le code est rendu
// « sans ancrage » pour que l'écran le dise — une croix dans la mauvaise case est pire qu'une case vide, qui se voit.

const CROIX = 'X'
const RETRAIT_DROITE = 4
const CASE_A_COCHER = { min: 8, max: 30 }
const CELLULE_DE_MONTANT_MIN = 40
// Le peigne de deux caractères du code du praticien et de AJ (modèle 2026 : 513,9 → 534,6 → 555,3 et 269,0 → 288,9 → 308,7).
const CELLULE_DU_PEIGNE = { min: 14, max: 30 }
const A_SAISIR = 'à saisir'
const TAILLE_A_SAISIR = 6
// « À saisir » se pose À DROITE du peigne, jamais dedans (relecture à l'œil du 05/12/2026) : à 6 points, ses 19 points de large
// ne tiennent dans aucune des deux cellules, et centré sur le peigne il était barré par le filet du milieu. Il suit le texte
// imprimé collé au peigne (« mois » après AJ), comme AH sur la 2035-E ; après le code du praticien, il va dans la marge de droite.
const RETRAIT_APRES_LE_PEIGNE = 3
const COLLE_AU_PEIGNE = 8

interface Case { gauche: number; droite: number; y: number }

function caseDuCode(page: PageFormulaire, code: string): Case | null {
  const trouves = page.fragments.filter((f: FragmentTexte) => f.texte.trim() === code)
  if (trouves.length !== 1) return null
  const fragment = trouves[0]
  const centre = fragment.y + fragment.hauteur / 2
  const xs = [...new Set(page.filets
    .filter((f) => f.x > fragment.x + fragment.largeur + 1 && f.y0 < centre && f.y1 > centre)
    .map((f) => Math.round(f.x * 10) / 10))].sort((a, b) => a - b)
  if (xs.length < 2) return null
  return { gauche: xs[0], droite: xs[1], y: fragment.y }
}

// LE PEIGNE DE DEUX CARACTÈRES à droite d'un libellé imprimé une seule fois : les trois premiers filets verticaux à droite de son
// bord, qui traversent sa ligne de base, bornent deux cellules de 14 à 30 points. Toute autre forme : null, et rien ne s'écrit.
function peigneApres(page: PageFormulaire, libelle: string): { centres: [number, number]; droite: number; y: number } | null {
  const trouves = page.fragments.filter((f: FragmentTexte) => f.texte.trim() === libelle)
  if (trouves.length !== 1) return null
  const f = trouves[0]
  const centre = f.y + Math.max(f.hauteur, 1) / 2
  const xs = [...new Set(page.filets
    .filter((v) => v.x > f.x + f.largeur && v.y0 < centre && v.y1 > centre)
    .map((v) => Math.round(v.x * 10) / 10))].sort((a, b) => a - b)
  if (xs.length < 3) return null
  const [a, b, c] = xs
  const dansLaBorne = (l: number) => l >= CELLULE_DU_PEIGNE.min && l <= CELLULE_DU_PEIGNE.max
  if (!dansLaBorne(b - a) || !dansLaBorne(c - b)) return null
  return { centres: [(a + b) / 2, (b + c) / 2], droite: c, y: f.y }
}

// Le premier point libre à droite du peigne, sur sa ligne : après son filet de droite, ou après le texte imprimé qui le suit de près.
function apresLePeigne(page: PageFormulaire, p: { droite: number; y: number }): number {
  const fin = page.fragments
    .filter((f) => Math.abs(f.y - p.y) < 3 && f.x >= p.droite - 1 && f.x < p.droite + COLLE_AU_PEIGNE)
    .reduce((max, f) => Math.max(max, f.x + f.largeur), p.droite)
  return fin + RETRAIT_APRES_LE_PEIGNE
}

// Le libellé de la case du code (modèle 2026 : « Code activité pour les » puis « praticiens médicaux » sur la ligne du dessous) ;
// la case se lit à droite de la première ligne, sur sa ligne de base.
const LIBELLE_DU_CODE = 'Code activité pour les'

export function planDuCadre1(
  page: PageFormulaire, numeroDePage: number, cadre: Cadre1ARemplir,
): { inscriptions: Inscription[]; aSaisir: Inscription[]; codesSansAncrage: string[] } {
  const inscriptions: Inscription[] = []
  const aSaisir: Inscription[] = []
  const codesSansAncrage: string[] = []

  // Le code du praticien (NOT-061) : un caractère par cellule (« C », puis le chiffre) ; « à saisir » en rouge à droite du
  // peigne quand la profession ne le décide pas (lib/casesDeduites2035.ts, `codeDuPraticien`).
  if (cadre.codeDuPraticien !== null) {
    const p = peigneApres(page, LIBELLE_DU_CODE)
    // Le libellé court sur deux lignes : le texte se pose entre leurs lignes de base, au milieu de la case.
    const suite = p ? page.fragments.find((f) => f.texte.trim() === 'praticiens médicaux' && f.y < p.y && f.y > p.y - 15) : undefined
    const y = p ? (suite ? (p.y + suite.y) / 2 : p.y) : 0
    if (!p) codesSansAncrage.push('code du praticien médical')
    else if (cadre.codeDuPraticien === 'a_saisir') {
      aSaisir.push({ page: numeroDePage, texte: A_SAISIR, x: apresLePeigne(page, p), y, alignement: 'gauche', taille: TAILLE_A_SAISIR })
    } else {
      const [lettre, chiffre] = cadre.codeDuPraticien
      inscriptions.push(
        { page: numeroDePage, texte: lettre, x: p.centres[0], y, alignement: 'centre', taille: TAILLE_MONTANT },
        { page: numeroDePage, texte: chiffre, x: p.centres[1], y, alignement: 'centre', taille: TAILLE_MONTANT },
      )
    }
  }

  // AJ, « pour … mois » (NOT-060) : jamais un nombre, « à saisir » en rouge l'année d'un début d'activité.
  if (cadre.dureeDeLaPeriode === 'a_saisir') {
    const p = peigneApres(page, 'AJ')
    if (!p) codesSansAncrage.push('AJ')
    else aSaisir.push({ page: numeroDePage, texte: A_SAISIR, x: apresLePeigne(page, p), y: p.y, alignement: 'gauche', taille: TAILLE_A_SAISIR })
  }

  for (const code of casesACocher(cadre)) {
    const c = caseDuCode(page, code)
    const largeur = c ? c.droite - c.gauche : 0
    if (!c || largeur < CASE_A_COCHER.min || largeur > CASE_A_COCHER.max) {
      codesSansAncrage.push(code)
      continue
    }
    inscriptions.push({
      page: numeroDePage, texte: CROIX, x: (c.gauche + c.droite) / 2, y: c.y, alignement: 'centre', taille: TAILLE_MONTANT,
    })
  }

  const da = cadre.montantDesImmobilisations
  if (da !== null && arrondiFiscalALEuro(da) !== 0) {
    const c = caseDuCode(page, 'DA')
    if (!c || c.droite - c.gauche < CELLULE_DE_MONTANT_MIN) codesSansAncrage.push('DA')
    else {
      inscriptions.push({
        page: numeroDePage, texte: formaterMontant(da), x: c.droite - RETRAIT_DROITE, y: c.y, alignement: 'droite',
        taille: TAILLE_MONTANT,
      })
    }
  }

  return { inscriptions, aSaisir, codesSansAncrage }
}
