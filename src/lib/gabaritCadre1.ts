import { TAILLE_MONTANT, formaterMontant } from './gabarit2035'
import type { FragmentTexte, Inscription, PageFormulaire } from './gabarit2035'
import { casesACocher } from './casesDeduites2035'
import type { Cadre1ARemplir } from './casesDeduites2035'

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

export function planDuCadre1(
  page: PageFormulaire, numeroDePage: number, cadre: Cadre1ARemplir,
): { inscriptions: Inscription[]; codesSansAncrage: string[] } {
  const inscriptions: Inscription[] = []
  const codesSansAncrage: string[] = []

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
  if (da !== null && Math.round(da) !== 0) {
    const c = caseDuCode(page, 'DA')
    if (!c || c.droite - c.gauche < CELLULE_DE_MONTANT_MIN) codesSansAncrage.push('DA')
    else {
      inscriptions.push({
        page: numeroDePage, texte: formaterMontant(da), x: c.droite - RETRAIT_DROITE, y: c.y, alignement: 'droite',
        taille: TAILLE_MONTANT,
      })
    }
  }

  return { inscriptions, codesSansAncrage }
}
