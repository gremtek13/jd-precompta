// LE SCANNER DES CHAMPS DE NOMBRE (18/12/2026) : un montant, un taux, une quantité, un kilométrage se tapent dans un
// `ChampNombre` (components/ChampNombre.tsx) et se lisent par `lib/saisieDecimale.ts`, jamais par le navigateur ni par
// `parseFloat`. Mesuré au banc : sous un Chromium dont l'interface n'est pas en français, `<input type="number">` changeait
// « 45,90 » en 4590, sans erreur, et c'est ce nombre qui partait en base (Cotisations, « Montant appelé »).
//
// Le scanner part de TOUT fichier `.tsx` de src/ (hors tests), et y relève, commentaires retirés :
//   A. un `<input` qui porte `type="number"` ;
//   B. un `parseFloat(` dans un écran (src/pages, src/components, src/context) — la lecture qui tronque « 45,90 » en 45 ;
//   C. dans un `<input …>`, un `Number(`, `parseInt(`, `parseFloat(` ou `Math.trunc(` : la valeur d'un champ lue sans la règle.
// Une exception porte sa raison et son nombre, au fichier près ; un plancher dit que le scanner a vu quelque chose.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const RACINE = join(__dirname, '..')

type Regle = 'A' | 'B' | 'C' | 'D'
interface Faute { readonly fichier: string; readonly regle: Regle; readonly extrait: string }

// Des entiers bornés, qu'aucun séparateur ne tape : une année, un nombre de jours ou de mois, une longueur de compte. Un
// séparateur n'y a pas de sens, et le navigateur ne peut y changer qu'un « 2 026 » qu'on ne tape pas.
const RAISON_ENTIER_BORNE = 'un entier borné (année, jours, mois, longueur de compte), sans séparateur'
const EXCEPTIONS: Readonly<Record<string, { readonly A?: number; readonly C?: number; readonly raison: string }>> = {
  'pages/ClientInformations.tsx': { A: 1, raison: `les jours travaillés : ${RAISON_ENTIER_BORNE}` },
  'pages/dossier/InformationsTab.tsx': { A: 1, raison: `les jours travaillés : ${RAISON_ENTIER_BORNE}` },
  'pages/dossier/EstimationTab.tsx': { A: 3, raison: `trois années : ${RAISON_ENTIER_BORNE}` },
  'pages/dossier/ExportVersUnLogiciel.tsx': { A: 5, raison: `la longueur des comptes : ${RAISON_ENTIER_BORNE}` },
  'pages/dossier/FinancementTab.tsx': { A: 3, C: 3, raison: `les mois d'un graphique et l'année d'un prévisionnel : ${RAISON_ENTIER_BORNE}` },
}

// D. Un `<input inputMode="decimal">` qui n'est pas un `ChampNombre` : un champ texte que l'analyseur de SON module lit (relecture
// du 18/12/2026). Tous prennent la virgule et le point en décimale, aucun ne lit un point comme séparateur des milliers : la même
// saisie n'y donne jamais un autre nombre que la règle commune, mais ils n'acceptent pas tous la même chose (« 12. », « ,5 », des
// espaces hors des milliers, le « € », le signe). Comptés au fichier près : un champ neuf passe par `ChampNombre`, et chaque
// conversion fait baisser son compte.
const RAISON_ANALYSEUR_DU_MODULE = 'lu par l’analyseur de son module, qui prend la virgule ; à convertir à la règle commune'
const ANALYSEURS_DES_MODULES: Readonly<Record<string, number>> = {
  'pages/ClientAchats.tsx': 1,
  'pages/ClientCaisse.tsx': 2,
  'pages/ClientNotesDeFrais.tsx': 2,
  'pages/PaiementParMaCaisse.tsx': 2,
  'pages/dossier/AffectationDuResultatCard.tsx': 1,
  'pages/dossier/ArticleSaisieModal.tsx': 1,
  'pages/dossier/BlanchissageADomicile.tsx': 1,
  'pages/dossier/CaisseTab.tsx': 2,
  'pages/dossier/ChampsDeLaDescription.tsx': 1,
  'pages/dossier/DeductionsDuMedecin.tsx': 1,
  'pages/dossier/DevisAcompteModal.tsx': 1,
  'pages/dossier/DevisSaisieModal.tsx': 3,
  'pages/dossier/EcrituresLibresSection.tsx': 1,
  'pages/dossier/EncaissementsFactureModal.tsx': 2,
  'pages/dossier/FicheHorsDeFrance.tsx': 1,
  'pages/dossier/ImportDesFactures.tsx': 1,
  'pages/dossier/InformationsTab.tsx': 1,
  'pages/dossier/InventaireTab.tsx': 5,
  'pages/dossier/LettresDeMissionCard.tsx': 1,
  'pages/dossier/ParametresDesCotisationsCard.tsx': 1,
  'pages/dossier/ReglementParLaCaisse.tsx': 2,
  'pages/dossier/RegularisationsReprises.tsx': 2,
  'pages/dossier/RevueAnalytiqueSection.tsx': 1,
  'pages/dossier/SaisiesDuCabinet2035Card.tsx': 1,
  'pages/dossier/SortieDUnBien.tsx': 3,
  'pages/dossier/TvaTab.tsx': 1,
  'pages/dossier/VehiculesAuReel.tsx': 2,
  'pages/dossier/VehiculesCard.tsx': 1,
}

// Les commentaires retirés, sans toucher à une adresse (« https:// ») ni au texte d'une chaîne qui en contiendrait.
function sansCommentaires(texte: string): string {
  return texte
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
}

// Les balises ouvrantes `<input …>`, entières : jusqu'au `>` qui n'est ni dans une accolade ni celui d'une flèche.
function balisesInput(texte: string): string[] {
  const balises: string[] = []
  const re = /<input\b/g
  for (let m = re.exec(texte); m !== null; m = re.exec(texte)) {
    let profondeur = 0
    let i = m.index + m[0].length
    for (; i < texte.length; i++) {
      const c = texte[i]
      if (c === '{') profondeur++
      else if (c === '}') profondeur--
      else if (c === '>' && profondeur === 0 && texte[i - 1] !== '=') break
    }
    balises.push(texte.slice(m.index, i + 1))
  }
  return balises
}

export function fautesDuSource(fichier: string, source: string): Faute[] {
  const texte = sansCommentaires(source)
  const fautes: Faute[] = []
  const ecran = /^(pages|components|context)\//.test(fichier)
  for (const balise of balisesInput(texte)) {
    if (/\btype=(?:"number"|\{['"]number['"]\})/.test(balise)) fautes.push({ fichier, regle: 'A', extrait: balise.slice(0, 120) })
    if (/\b(Number|parseInt|parseFloat|Math\.trunc)\(/.test(balise)) fautes.push({ fichier, regle: 'C', extrait: balise.slice(0, 120) })
    if (/\binputMode=(?:"decimal"|\{['"]decimal['"]\})/.test(balise)) fautes.push({ fichier, regle: 'D', extrait: balise.slice(0, 120) })
  }
  if (ecran) {
    for (const m of texte.matchAll(/\bparseFloat\(/g)) fautes.push({ fichier, regle: 'B', extrait: texte.slice(m.index, m.index + 80) })
  }
  return fautes
}

function fichiersTsx(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return nom === 'test' ? [] : fichiersTsx(chemin)
    return /\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : []
  })
}

describe('les champs de nombre se lisent par la règle commune, jamais par le navigateur ni par parseFloat', () => {
  const fichiers = fichiersTsx(RACINE)
  const sources = fichiers.map((f) => ({ fichier: relative(RACINE, f).split('\\').join('/'), texte: readFileSync(f, 'utf8') }))
  const fautes = sources.flatMap(({ fichier, texte }) => fautesDuSource(fichier, texte))

  it('voit l’application : des centaines de fichiers, et les champs de nombre convertis', () => {
    expect(sources.filter((s) => s.fichier.endsWith('.tsx')).length).toBeGreaterThan(200)
    const champs = sources.reduce((n, s) => n + (s.texte.match(/<ChampNombre\b/g) ?? []).length, 0)
    expect(champs).toBeGreaterThanOrEqual(50)
  })

  it('aucune faute hors des exceptions nommées, et chaque exception compte au nombre près', () => {
    const parFichier = new Map<string, { A: number; B: number; C: number; D: number; extraits: string[] }>()
    for (const f of fautes) {
      const c = parFichier.get(f.fichier) ?? { A: 0, B: 0, C: 0, D: 0, extraits: [] }
      c[f.regle]++
      c.extraits.push(`${f.regle} ${f.extrait}`)
      parFichier.set(f.fichier, c)
    }
    const ecarts: string[] = []
    for (const fichier of new Set([...parFichier.keys(), ...Object.keys(EXCEPTIONS), ...Object.keys(ANALYSEURS_DES_MODULES)])) {
      const vu = parFichier.get(fichier) ?? { A: 0, B: 0, C: 0, D: 0, extraits: [] }
      const admis = EXCEPTIONS[fichier] ?? { raison: '' }
      for (const regle of ['A', 'B', 'C', 'D'] as const) {
        const attendu = regle === 'B' ? 0 : regle === 'D' ? ANALYSEURS_DES_MODULES[fichier] ?? 0 : admis[regle] ?? 0
        if (vu[regle] !== attendu) ecarts.push(`${fichier} : règle ${regle}, ${vu[regle]} vu, ${attendu} admis\n  ${vu.extraits.join('\n  ')}`)
      }
    }
    expect(ecarts).toEqual([])
  })

  it('attrape un défaut planté : le champ numérique, parseFloat, et la valeur lue sans la règle', () => {
    const plante = [
      'export function X() {',
      '  // un commentaire qui cite <input type="number"> ne compte pas',
      '  return <input type="number" step="0.01" onChange={(e) => poser(parseFloat(e.target.value) || 0)} />',
      '}',
      'const y = <input value={t} onBlur={(e) => garder(Math.trunc(Number(e.target.value)))} />',
    ].join('\n')
    const vues = fautesDuSource('pages/dossier/Plante.tsx', plante)
    expect(vues.map((f) => f.regle).sort()).toEqual(['A', 'B', 'C', 'C'])
    // Un champ texte au pavé décimal hors de `ChampNombre` : compté, pour qu'un neuf ne naisse pas sous un analyseur de plus.
    expect(fautesDuSource('pages/Plante.tsx', '<input inputMode="decimal" value={m} onChange={(e) => poser(e.target.value)} />')
      .map((f) => f.regle)).toEqual(['D'])
    expect(RAISON_ANALYSEUR_DU_MODULE).not.toBe('')
    expect(Object.values(ANALYSEURS_DES_MODULES).reduce((a, b) => a + b, 0)).toBeGreaterThan(0)
    // Hors d'un écran, parseFloat (la lecture d'un fichier) ne se compte pas ; dans une balise, si.
    expect(fautesDuSource('lib/lecture.ts', 'const n = parseFloat(cellule)')).toEqual([])
    // Le champ de la règle commune passe.
    expect(fautesDuSource('pages/Bon.tsx', '<ChampNombre regles={MONTANT_SIGNE} value={v} onChange={(e) => poser(e.target.value)} />')).toEqual([])
  })
})
