import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { act, render } from '@testing-library/react'
import { useState, type ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import ConfirmationSuppression from '../components/ConfirmationSuppression'
import DevisApercu from '../pages/dossier/DevisApercu'

// LES FENÊTRES DU CABINET DEVENUES DIALOGUES (02/12/2026, après les cinq de la vente) : Super PDP, la plateforme du client, la
// transmission d'une facture, l'aperçu d'un devis, la confirmation d'une suppression, l'import d'un dossier, la catégorisation par
// fournisseur, l'ajout de documents, et les fenêtres de Financement et de Suppléments s'ouvraient sans rôle (ou, l'aperçu du devis,
// sans `aria-modal`), le focus resté derrière le voile. `useFocusDeLaFenetre` (lib/focusApresGeste.ts) le porte au titre et le rend
// au bouton d'ouverture. Rien sur Échap ni sur l'enfermement de Tab : FEN-Q1 est ouverte. Données FICTIVES.

const SRC = join(__dirname, '..')

// Chaque fichier et le nombre de ses fenêtres : un nombre, pas une présence — une fenêtre ajoutée sans le crochet se voit.
const FENETRES: Array<{ fichier: string; fenetres: number }> = [
  { fichier: 'pages/dossier/SuperPdpModal.tsx', fenetres: 1 },
  { fichier: 'pages/dossier/PlateformeClientModal.tsx', fenetres: 1 },
  { fichier: 'pages/dossier/TransmissionFactureModal.tsx', fenetres: 1 },
  { fichier: 'pages/dossier/DevisApercu.tsx', fenetres: 2 },
  { fichier: 'components/ConfirmationSuppression.tsx', fenetres: 1 },
  { fichier: 'pages/dossier/ImportDossierModal.tsx', fenetres: 1 },
  { fichier: 'pages/dossier/CategoriserTiersModal.tsx', fenetres: 1 },
  { fichier: 'pages/dossier/AjouterDocumentsModal.tsx', fenetres: 1 },
  { fichier: 'pages/dossier/FinancementTab.tsx', fenetres: 6 },
  { fichier: 'pages/dossier/SupplementsTab.tsx', fenetres: 4 },
]

const lire = (fichier: string) => readFileSync(join(SRC, fichier), 'utf-8')
// Les cartes de dialogue : la balise ouvrante entière (elle tient sur une ligne dans ces fichiers).
const cartesDeDialogue = (texte: string) => texte.match(/<div ref=\{fenetre\}[^\n]*>/g) ?? []

describe.each(FENETRES)('la fenêtre de $fichier', ({ fichier, fenetres }) => {
  const texte = lire(fichier)

  it('chaque carte porte le crochet, le rôle de dialogue, `aria-modal` et un nom', () => {
    const cartes = cartesDeDialogue(texte)
    expect(cartes).toHaveLength(fenetres)
    for (const carte of cartes) {
      expect(carte).toMatch(/ role="dialog"/)
      expect(carte).toMatch(/ aria-modal="true"/)
      expect(carte).toMatch(/ aria-(labelledby="fenetre-[a-z-]+"|label="[^"]+")/)
    }
    // Un crochet par composant qui rend une fenêtre (l'aperçu du devis en rend deux, illisible ou prêt, d'un seul composant).
    const crochets = texte.match(/const fenetre = useFocusDeLaFenetre<HTMLDivElement>\(\)/g) ?? []
    expect(crochets.length).toBe(fichier.endsWith('DevisApercu.tsx') ? 1 : fenetres)
  })

  it('le titre que nomme `aria-labelledby` existe, une fois, sur un titre de la fenêtre', () => {
    for (const carte of cartesDeDialogue(texte)) {
      const id = /aria-labelledby="([^"]+)"/.exec(carte)?.[1]
      if (id === undefined) continue
      expect(texte.split(`id="${id}"`).length - 1).toBe(1)
      expect(texte).toMatch(new RegExp(`<h2 id="${id}"`))
    }
  })
})

it('aucun identifiant de titre de fenêtre ne sert deux fois dans l’application', () => {
  const fichiers: string[] = []
  const parcourir = (dossier: string) => {
    for (const nom of readdirSync(dossier)) {
      const chemin = join(dossier, nom)
      if (statSync(chemin).isDirectory()) parcourir(chemin)
      else if (nom.endsWith('.tsx') && !nom.includes('.test.')) fichiers.push(chemin)
    }
  }
  parcourir(SRC)
  const vus = new Map<string, string>()
  let compte = 0
  for (const chemin of fichiers) {
    for (const m of readFileSync(chemin, 'utf-8').matchAll(/\bid="(fenetre-[a-z-]+)"/g)) {
      compte++
      expect(vus.get(m[1]), `${m[1]} dans ${relative(SRC, chemin)}`).toBeUndefined()
      vus.set(m[1], relative(SRC, chemin))
    }
  }
  // Le plancher : cinq fenêtres de la vente et seize ici (l'aperçu du devis garde son `aria-label`).
  expect(compte).toBeGreaterThanOrEqual(5 + 16)
})

// Le geste, éprouvé sur les deux fenêtres qui se montent sans base : un bouton l'ouvre, un autre la ferme.
function Ecran({ fenetre }: { fenetre: (fermer: () => void) => ReactNode }) {
  const [ouverte, setOuverte] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOuverte(true)}>Ouvrir</button>
      {ouverte && fenetre(() => setOuverte(false))}
    </div>
  )
}

describe('le focus des fenêtres qui se montent sans base', () => {
  it('l’aperçu d’un devis illisible : la carte prend le focus, « Fermer » le rend au bouton', () => {
    const { getByRole } = render(<Ecran fenetre={(fermer) => (
      <DevisApercu espace="cabinet" apercu={{ etat: 'illisible', motif: 'aucune ligne' }} avis={null} onClose={fermer} />
    )} />)
    const ouvrir = getByRole('button', { name: 'Ouvrir' })
    ouvrir.focus()
    act(() => { ouvrir.click() })
    const fenetre = getByRole('dialog', { name: 'Aperçu du devis' })
    expect(fenetre.getAttribute('aria-modal')).toBe('true')
    // Sans titre (un devis illisible n'en imprime pas), la carte elle-même prend le focus.
    expect(document.activeElement).toBe(fenetre)
    act(() => { getByRole('button', { name: 'Fermer' }).click() })
    expect(document.activeElement).toBe(ouvrir)
  })

  it('la confirmation d’une suppression : nommée par son titre, le champ garde le focus qu’il prend, « Annuler » le rend', () => {
    const { getByRole } = render(<Ecran fenetre={(fermer) => (
      <ConfirmationSuppression titre="Supprimer le dossier" description="Tout part." nomAttendu="TEST" boutonLabel="Supprimer"
        enCours={false} onConfirmer={() => {}} onAnnuler={fermer} />
    )} />)
    const ouvrir = getByRole('button', { name: 'Ouvrir' })
    ouvrir.focus()
    act(() => { ouvrir.click() })
    const fenetre = getByRole('dialog', { name: 'Supprimer le dossier' })
    expect(fenetre.getAttribute('aria-modal')).toBe('true')
    expect(document.activeElement).toBe(getByRole('textbox'))
    act(() => { getByRole('button', { name: 'Annuler' }).click() })
    expect(document.activeElement).toBe(ouvrir)
  })
})
