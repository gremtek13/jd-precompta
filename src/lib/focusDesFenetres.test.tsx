import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { act, fireEvent, render } from '@testing-library/react'
import { useState, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ConfirmationSuppression from '../components/ConfirmationSuppression'
import CarteDeFenetre from '../components/CarteDeFenetre'
import DevisApercu from '../pages/dossier/DevisApercu'
import { questionDeLaFermeture, saisieDiffere, useSaisieModifiee } from './clavierDesFenetres'
import { useFocusDeLaFenetre } from './focusApresGeste'

// LES FENÊTRES DE L'APPLICATION : leur focus (02/12/2026), puis Échap et Tab (FEN-Q1 (A), réponse du cabinet du 02/12/2026 :
// « Échap ferme une fenêtre sans saisie, demande confirmation s'il y a une saisie ; Tab enfermé ; étendu à toutes les
// fenêtres »). Chaque fenêtre porte `useFocusDeLaFenetre` (lib/focusApresGeste.ts) avec ses trois paramètres sans défaut — la
// fonction de son bouton « Annuler » ou « Fermer », son écriture en cours, sa saisie modifiée —, ou la carte `CarteDeFenetre`
// qui le porte pour une fenêtre écrite dans sa page. Le scanner part de TOUT fichier d'écran. Données FICTIVES.

const SRC = join(__dirname, '..')

function fichiersDEcran(): Array<{ chemin: string; texte: string }> {
  const fichiers: Array<{ chemin: string; texte: string }> = []
  const parcourir = (dossier: string) => {
    for (const nom of readdirSync(dossier)) {
      const chemin = join(dossier, nom)
      if (statSync(chemin).isDirectory()) parcourir(chemin)
      else if (nom.endsWith('.tsx') && !nom.includes('.test.')) fichiers.push({ chemin: relative(SRC, chemin), texte: readFileSync(chemin, 'utf-8') })
    }
  }
  parcourir(SRC)
  return fichiers
}

/** La fin d'une balise ou d'un appel, au niveau de profondeur zéro (accolades et parenthèses), hors des chaînes. */
function finAuNiveau(texte: string, debut: number, fin: string): number {
  let profondeur = 0
  let guillemet: string | null = null
  for (let i = debut; i < texte.length; i++) {
    const c = texte[i]
    if (guillemet !== null) { if (c === guillemet) guillemet = null; continue }
    if (c === '"' || c === "'" || c === '`') { if (profondeur > 0 || fin === '>') guillemet = c; continue }
    if (c === '{' || c === '(') profondeur++
    else if (c === '}' || c === ')') {
      profondeur--
      if (fin === ')' && profondeur === 0 && c === ')') return i
    } else if (fin === '>' && profondeur === 0 && c === '>') return i
  }
  return texte.length
}

/** Les balises ouvrantes d'un fichier qui portent `aria-modal` ou un rôle de dialogue. */
function cartesDe(texte: string): string[] {
  const cartes: string[] = []
  for (const m of texte.matchAll(/<(div|CarteDeFenetre)\b/g)) {
    const balise = texte.slice(m.index, finAuNiveau(texte, m.index + 1, '>') + 1)
    if (/aria-modal=|role="(alert)?dialog"/.test(balise)) cartes.push(balise)
  }
  return cartes
}

/** Les appels du crochet d'un fichier, argument compris. */
function crochetsDe(texte: string): string[] {
  return [...texte.matchAll(/useFocusDeLaFenetre<[A-Za-z]+>\(/g)].map((m) => {
    const ouverture = m.index + m[0].length - 1
    return texte.slice(m.index, finAuNiveau(texte, ouverture, ')') + 1)
  })
}

/** Les fautes : chaque carte de dialogue tient le crochet (ou est une `CarteDeFenetre`), chaque appel dit ses trois paramètres. */
function fautesDesFenetres(fichiers: ReadonlyArray<{ chemin: string; texte: string }>): string[] {
  const fautes: string[] = []
  for (const { chemin, texte } of fichiers) {
    const cartes = cartesDe(texte)
    for (const carte of cartes) {
      if (!/^<div ref=\{fenetre\}\s/.test(carte) && !/^<CarteDeFenetre fermeture=\{/.test(carte)) fautes.push(`${chemin} : une carte sans le crochet — ${carte.slice(0, 90)}`)
      if (!/ role="(alert)?dialog"/.test(carte)) fautes.push(`${chemin} : une carte sans rôle de dialogue`)
      if (!/ aria-modal="true"/.test(carte)) fautes.push(`${chemin} : une carte sans aria-modal`)
      if (!/ aria-(labelledby="[a-z-]+"|label="[^"]+")/.test(carte)) fautes.push(`${chemin} : une carte sans nom`)
    }
    const crochets = crochetsDe(texte)
    // Les paramètres dits : dans chaque appel du crochet, et dans chaque `CarteDeFenetre` qui les écrit sur place (une
    // fermeture passée par son nom est typée `FermetureDeLaFenetre`, sans défaut). Une exception, comptée : le relais de
    // `CarteDeFenetre` elle-même, qui passe ce qu'elle reçoit.
    const relais = chemin.split('\\').join('/') === 'components/CarteDeFenetre.tsx'
    const ecrits = [
      ...crochets.filter((appel) => !(relais && appel === 'useFocusDeLaFenetre<HTMLDivElement>(fermeture)')),
      ...cartes.filter((c) => c.startsWith('<CarteDeFenetre fermeture={{')),
    ]
    if (relais && crochets.length - ecrits.length !== 1) fautes.push(`${chemin} : le relais attendu une fois`)
    for (const appel of ecrits) {
      for (const cle of ['fermer', 'enCours', 'saisieModifiee']) {
        if (!new RegExp(`\\b${cle}\\b`).test(appel)) fautes.push(`${chemin} : des paramètres sans « ${cle} » — ${appel.slice(0, 90)}`)
      }
    }
    const cartesAuCrochet = cartes.filter((c) => c.startsWith('<div ref={fenetre}')).length
    if (cartesAuCrochet > 0 && crochets.length === 0) fautes.push(`${chemin} : des cartes et aucun crochet`)
    // Un voile plein écran sans carte de dialogue : une fenêtre écrite sans rôle (le cas des fenêtres de l'équipe, d'hier).
    if (/position: 'fixed', inset: 0/.test(texte) && cartes.length === 0 && chemin !== join('components', 'CarteDeFenetre.tsx')) {
      fautes.push(`${chemin} : un voile plein écran sans fenêtre de dialogue`)
    }
  }
  return fautes
}

// Chaque fichier, ses cartes et ses crochets : un nombre, pas une présence — une fenêtre ajoutée se voit, et se range ici.
const FENETRES: Record<string, { cartes: number; crochets: number }> = {
  'components/ConfirmationSuppression.tsx': { cartes: 1, crochets: 1 },
  'components/EnvoyerEmailModal.tsx': { cartes: 1, crochets: 1 },
  'components/FactureAssuranceMaladie.tsx': { cartes: 1, crochets: 1 },
  'components/PaiementsAssuranceMaladie.tsx': { cartes: 1, crochets: 1 },
  // « Nouveau dossier », et la fenêtre qui dit à un membre de l'équipe que seul le chef crée un dossier (12/12/2026).
  'pages/DossiersList.tsx': { cartes: 2, crochets: 2 },
  'pages/EquipePage.tsx': { cartes: 2, crochets: 0 },
  'pages/OptionsDesCabinets.tsx': { cartes: 1, crochets: 0 },
  'pages/SuperAdminPage.tsx': { cartes: 2, crochets: 0 },
  'pages/dossier/AdresseReceptionModal.tsx': { cartes: 1, crochets: 0 },
  'pages/dossier/AjouterDocumentsModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/ArticleChoixModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/ArticleSaisieModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/CategoriserTiersModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/ConfirmationArticle.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/ContactChoixModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/ContactSaisieModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/ContactsImportModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/ContactsVue.tsx': { cartes: 1, crochets: 0 },
  'pages/dossier/DepartDuClientCard.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/DevisAcompteModal.tsx': { cartes: 1, crochets: 1 },
  // L'aperçu du devis rend deux cartes (illisible ou prêt) d'un seul composant, sous un seul crochet.
  'pages/dossier/DevisApercu.tsx': { cartes: 2, crochets: 1 },
  'pages/dossier/DevisEmailModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/DevisReponseModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/DevisSaisieModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/EncaissementsFactureModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/EreportingModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/FactureApercu.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/FactureAvoirModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/FactureFormModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/FichesLieesSection.tsx': { cartes: 1, crochets: 0 },
  'pages/dossier/FinancementTab.tsx': { cartes: 6, crochets: 6 },
  'pages/dossier/ImportDossierModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/ModifierEcheanceModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/PaiementPersonnelModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/ParametresSaisieModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/PlateformeClientModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/ReunirEcheancesModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/SuperPdpModal.tsx': { cartes: 1, crochets: 1 },
  'pages/dossier/SupplementsTab.tsx': { cartes: 4, crochets: 4 },
  'pages/dossier/TransmissionFactureModal.tsx': { cartes: 1, crochets: 1 },
}

describe('le scanner des fenêtres', () => {
  const fichiers = fichiersDEcran()

  it('aucune faute : chaque carte de dialogue tient le crochet et ses trois paramètres', () => {
    expect(fautesDesFenetres(fichiers)).toEqual([])
  })

  it('le relevé des cartes et des crochets est celui du tableau — et le plancher le dit voyant', () => {
    const releve: Record<string, { cartes: number; crochets: number }> = {}
    for (const { chemin, texte } of fichiers) {
      const cartes = cartesDe(texte).length
      if (cartes > 0) releve[chemin.split('\\').join('/')] = { cartes, crochets: crochetsDe(texte).length }
    }
    expect(releve).toEqual(FENETRES)
    // Cinquante-deux cartes : quarante-quatre sous le crochet, huit sous `CarteDeFenetre`.
    expect(Object.values(releve).reduce((n, f) => n + f.cartes, 0)).toBe(52)
  })

  // Des défauts plantés : le scanner doit les voir.
  const muter = (chemin: string, avant: string | RegExp, apres: string) => fichiers.map((f) => {
    if (f.chemin.split('\\').join('/') !== chemin) return f
    const texte = f.texte.replace(avant, apres)
    expect(texte).not.toBe(f.texte)
    return { ...f, texte }
  })

  it('mord : une carte sans le crochet', () => {
    expect(fautesDesFenetres(muter('pages/dossier/ArticleChoixModal.tsx', '<div ref={fenetre} ', '<div '))).not.toEqual([])
  })
  it('mord : un crochet sans sa saisie modifiée', () => {
    expect(fautesDesFenetres(muter('pages/dossier/FactureFormModal.tsx', /\n {4}saisieModifiee: [^\n]*/, ''))).not.toEqual([])
  })
  it('mord : une carte écrite dans sa page sans son verrou', () => {
    expect(fautesDesFenetres(muter('pages/dossier/ContactsVue.tsx', 'enCours: occupe, ', ''))).not.toEqual([])
  })
  it('mord : une carte sans aria-modal', () => {
    expect(fautesDesFenetres(muter('components/ConfirmationSuppression.tsx', ' aria-modal="true"', ''))).not.toEqual([])
  })
  it('mord : un voile plein écran sans fenêtre de dialogue (la fenêtre d’hier, sans rôle)', () => {
    const fautif = { chemin: 'pages/Essai.tsx', texte: "const voile = { position: 'fixed', inset: 0 }\n<div style={voile}><div className=\"card\"><h2>Essai</h2></div></div>" }
    expect(fautesDesFenetres([fautif])).toHaveLength(1)
  })
})

it('aucun identifiant de titre de fenêtre ne sert deux fois dans l’application', () => {
  const vus = new Map<string, string>()
  let compte = 0
  for (const { chemin, texte } of fichiersDEcran()) {
    for (const m of texte.matchAll(/\bid="(fenetre-[a-z-]+)"/g)) {
      compte++
      expect(vus.get(m[1]), `${m[1]} dans ${chemin}`).toBeUndefined()
      vus.set(m[1], chemin)
    }
  }
  // Le plancher : cinq fenêtres de la vente, seize du cabinet, et les cinq de l'équipe, du super-administrateur et d'un dossier neuf.
  expect(compte).toBeGreaterThanOrEqual(5 + 16 + 5)
})

describe('la saisie modifiée', () => {
  // FEN1-Q1 (A) : le départ se retient au premier rendu prêt, y compris quand le pré-remplissage arrive après le montage ; un
  // formulaire refermé l'oublie, et rouvert pré-rempli autrement, il retient le nouveau.
  it('retient le départ au premier rendu prêt, l’oublie quand la saisie cesse de l’être', () => {
    let rendu = false
    function Sonde({ saisie, prete }: { saisie: unknown; prete: boolean }) {
      rendu = useSaisieModifiee(saisie, prete)
      return null
    }
    const ecran = render(<Sonde saisie={{ nom: '' }} prete={false} />)
    expect(rendu).toBe(false)
    // Le pré-remplissage arrive après le montage : c'est lui, le départ.
    ecran.rerender(<Sonde saisie={{ nom: 'Super PDP' }} prete />)
    expect(rendu).toBe(false)
    ecran.rerender(<Sonde saisie={{ nom: 'Super PDP' }} prete />)
    expect(rendu).toBe(false)
    ecran.rerender(<Sonde saisie={{ nom: 'Autre' }} prete />)
    expect(rendu).toBe(true)
    // Refermé, puis rouvert sur un autre pré-remplissage : rien n'est modifié.
    ecran.rerender(<Sonde saisie={{ nom: '' }} prete={false} />)
    expect(rendu).toBe(false)
    ecran.rerender(<Sonde saisie={{ nom: 'Plateforme B' }} prete />)
    expect(rendu).toBe(false)
    ecran.rerender(<Sonde saisie={{ nom: 'Plateforme B' }} prete />)
    expect(rendu).toBe(false)
    ecran.rerender(<Sonde saisie={{ nom: 'Plateforme C' }} prete />)
    expect(rendu).toBe(true)
  })
  it('se compare par valeur, clés dans tout ordre', () => {
    expect(saisieDiffere({ a: 1, b: ['x'] }, { b: ['x'], a: 1 })).toBe(false)
    expect(saisieDiffere({ a: 1 }, { a: 2 })).toBe(true)
    expect(saisieDiffere({ a: undefined }, { a: null })).toBe(false)
  })
  it('la question nomme ce qu’on perd', () => {
    expect(questionDeLaFermeture('la facture en cours de saisie')).toBe(
      'Fermer cette fenêtre sans enregistrer ? Ce qui sera perdu : la facture en cours de saisie.')
  })
})

// ── Le clavier, éprouvé sur une fenêtre d'essai, puis sur deux fenêtres réelles ──
afterEach(() => { vi.restoreAllMocks() })

function FenetreDEssai({ enCours, onFermer, avecDesactive = false }: { enCours: boolean; onFermer: () => void; avecDesactive?: boolean }) {
  const [nom, setNom] = useState('')
  // La saisie est prête dès l'ouverture (rien à lire).
  const aChange = useSaisieModifiee({ nom }, true)
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({ fermer: onFermer, enCours, saisieModifiee: aChange ? 'le nom saisi' : null })
  return (
    <div ref={fenetre} role="dialog" aria-modal="true" aria-labelledby="fenetre-essai">
      <h2 id="fenetre-essai">Essai</h2>
      <input aria-label="Nom" value={nom} onChange={(e) => setNom(e.target.value)} />
      {avecDesactive && <button type="button" disabled>Désactivé</button>}
      <button type="button" style={{ display: 'none' }}>Caché</button>
      <button type="button" onClick={onFermer} disabled={enCours}>Annuler</button>
      <button type="button" disabled={enCours}>Enregistrer</button>
    </div>
  )
}

function Ecran({ fenetre }: { fenetre: (fermer: () => void) => ReactNode }) {
  const [ouverte, setOuverte] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOuverte(true)}>Ouvrir</button>
      <button type="button">Derrière</button>
      {ouverte && fenetre(() => setOuverte(false))}
    </div>
  )
}

function ouvrir(ecran: ReturnType<typeof render>) {
  const bouton = ecran.getByRole('button', { name: 'Ouvrir' })
  bouton.focus()
  act(() => { bouton.click() })
  return bouton
}
const touche = (key: string, shiftKey = false) => {
  act(() => { fireEvent.keyDown(document.activeElement ?? document.body, { key, shiftKey }) })
}

describe('Tab reste dans la fenêtre', () => {
  it('Tab tourne du dernier au premier, Maj+Tab du premier au dernier ; ni le désactivé, ni le caché, ni la page derrière', () => {
    const ecran = render(<Ecran fenetre={(fermer) => <FenetreDEssai enCours={false} onFermer={fermer} avecDesactive />} />)
    ouvrir(ecran)
    const nom = ecran.getByRole('textbox', { name: 'Nom' })
    const annuler = ecran.getByRole('button', { name: 'Annuler' })
    const enregistrer = ecran.getByRole('button', { name: 'Enregistrer' })
    // Le focus est au titre : Tab va au premier élément.
    expect(document.activeElement?.tagName).toBe('H2')
    touche('Tab')
    expect(document.activeElement).toBe(nom)
    touche('Tab')
    expect(document.activeElement).toBe(annuler)
    touche('Tab')
    expect(document.activeElement).toBe(enregistrer)
    touche('Tab')
    expect(document.activeElement).toBe(nom)
    touche('Tab', true)
    expect(document.activeElement).toBe(enregistrer)
  })

  it('un focus parti derrière le voile revient dans la fenêtre au Tab suivant', () => {
    const ecran = render(<Ecran fenetre={(fermer) => <FenetreDEssai enCours={false} onFermer={fermer} />} />)
    ouvrir(ecran)
    ecran.getByRole('button', { name: 'Derrière', hidden: true }).focus()
    touche('Tab')
    expect(document.activeElement).toBe(ecran.getByRole('textbox', { name: 'Nom' }))
  })
})

describe('Échap', () => {
  it('sans saisie : ferme par la fonction du bouton, sans question, et le focus revient au bouton d’ouverture', () => {
    const confirmer = vi.spyOn(window, 'confirm')
    const fermer = vi.fn()
    const ecran = render(<Ecran fenetre={(f) => <FenetreDEssai enCours={false} onFermer={() => { fermer(); f() }} />} />)
    const bouton = ouvrir(ecran)
    touche('Escape')
    expect(fermer).toHaveBeenCalledTimes(1)
    expect(confirmer).not.toHaveBeenCalled()
    expect(ecran.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(bouton)
  })

  it('avec une saisie : la question nomme ce qu’on perd ; « Annuler » garde la fenêtre, « OK » la ferme', () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const ecran = render(<Ecran fenetre={(f) => <FenetreDEssai enCours={false} onFermer={f} />} />)
    ouvrir(ecran)
    fireEvent.change(ecran.getByRole('textbox', { name: 'Nom' }), { target: { value: 'Dupont' } })
    touche('Escape')
    expect(confirmer).toHaveBeenCalledWith(questionDeLaFermeture('le nom saisi'))
    expect(ecran.getByRole('dialog')).toBeTruthy()
    confirmer.mockReturnValue(true)
    touche('Escape')
    expect(confirmer).toHaveBeenCalledTimes(2)
    expect(ecran.queryByRole('dialog')).toBeNull()
  })

  it('la saisie revenue à son départ ne demande plus rien', () => {
    const confirmer = vi.spyOn(window, 'confirm')
    const ecran = render(<Ecran fenetre={(f) => <FenetreDEssai enCours={false} onFermer={f} />} />)
    ouvrir(ecran)
    const nom = ecran.getByRole('textbox', { name: 'Nom' })
    fireEvent.change(nom, { target: { value: 'D' } })
    fireEvent.change(nom, { target: { value: '' } })
    touche('Escape')
    expect(confirmer).not.toHaveBeenCalled()
    expect(ecran.queryByRole('dialog')).toBeNull()
  })

  it('sous une écriture en cours : ignoré, sans question', () => {
    const confirmer = vi.spyOn(window, 'confirm')
    const fermer = vi.fn()
    const ecran = render(<Ecran fenetre={() => <FenetreDEssai enCours onFermer={fermer} />} />)
    ouvrir(ecran)
    touche('Escape')
    expect(fermer).not.toHaveBeenCalled()
    expect(confirmer).not.toHaveBeenCalled()
    expect(ecran.getByRole('dialog')).toBeTruthy()
  })

  it('le verrou lu au moment de la touche (une fonction) : ignoré tant qu’il tient', () => {
    let verrou = true
    const fermer = vi.fn()
    function AuVerrou() {
      const fenetre = useFocusDeLaFenetre<HTMLDivElement>({ fermer, enCours: () => verrou, saisieModifiee: null })
      return <div ref={fenetre} role="dialog" aria-modal="true" aria-label="Au verrou"><button type="button">Bouton</button></div>
    }
    render(<AuVerrou />)
    touche('Escape')
    expect(fermer).not.toHaveBeenCalled()
    verrou = false
    touche('Escape')
    expect(fermer).toHaveBeenCalledTimes(1)
  })

  it('une fenêtre ouverte dans une autre : seule celle du dessus se ferme', () => {
    const dessous = vi.fn()
    function Imbriquees() {
      // Ouverte APRÈS celle de dessous : l'écoute de dessous passe la première, et doit se taire.
      const [interieure, setInterieure] = useState(false)
      const fenetre = useFocusDeLaFenetre<HTMLDivElement>({ fermer: dessous, enCours: false, saisieModifiee: null })
      return (
        <div ref={fenetre} role="dialog" aria-modal="true" aria-label="Dessous">
          <button type="button" onClick={() => setInterieure(true)}>Ouvrir dessus</button>
          {interieure && (
            <CarteDeFenetre fermeture={{ fermer: () => setInterieure(false), enCours: false, saisieModifiee: null }}
              role="dialog" aria-modal="true" aria-label="Dessus">
              <button type="button">Dessus</button>
            </CarteDeFenetre>
          )}
        </div>
      )
    }
    const ecran = render(<Imbriquees />)
    act(() => { ecran.getByRole('button', { name: 'Ouvrir dessus' }).click() })
    // Tab tourne dans celle du dessus seule.
    touche('Tab')
    expect(document.activeElement).toBe(ecran.getByRole('button', { name: 'Dessus' }))
    touche('Tab')
    expect(document.activeElement).toBe(ecran.getByRole('button', { name: 'Dessus' }))
    touche('Escape')
    expect(ecran.queryByRole('dialog', { name: 'Dessus' })).toBeNull()
    expect(dessous).not.toHaveBeenCalled()
    touche('Escape')
    expect(dessous).toHaveBeenCalledTimes(1)
  })
})

describe('deux fenêtres réelles qui se montent sans base', () => {
  it('l’aperçu d’un devis illisible : la carte prend le focus, Échap ferme comme « Fermer », le focus revient', () => {
    const ecran = render(<Ecran fenetre={(fermer) => (
      <DevisApercu espace="cabinet" apercu={{ etat: 'illisible', motif: 'aucune ligne' }} avis={null} onClose={fermer} />
    )} />)
    const bouton = ouvrir(ecran)
    const fenetre = ecran.getByRole('dialog', { name: 'Aperçu du devis' })
    expect(document.activeElement).toBe(fenetre)
    touche('Tab')
    expect(document.activeElement).toBe(ecran.getByRole('button', { name: 'Fermer' }))
    touche('Tab')
    expect(document.activeElement).toBe(ecran.getByRole('button', { name: 'Fermer' }))
    touche('Escape')
    expect(ecran.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(bouton)
  })

  it('la confirmation d’une suppression : une pure confirmation, Échap ferme sans question même le nom tapé ; jamais pendant la suppression', () => {
    const confirmer = vi.spyOn(window, 'confirm')
    const annuler = vi.fn()
    const { rerender, getByRole } = render(
      <ConfirmationSuppression titre="Supprimer le dossier" description="Tout part." nomAttendu="TEST" boutonLabel="Supprimer"
        enCours onConfirmer={() => {}} onAnnuler={annuler} />,
    )
    expect(document.activeElement).toBe(getByRole('textbox'))
    fireEvent.change(getByRole('textbox'), { target: { value: 'TES' } })
    touche('Escape')
    expect(annuler).not.toHaveBeenCalled()
    rerender(
      <ConfirmationSuppression titre="Supprimer le dossier" description="Tout part." nomAttendu="TEST" boutonLabel="Supprimer"
        enCours={false} onConfirmer={() => {}} onAnnuler={annuler} />,
    )
    touche('Escape')
    expect(annuler).toHaveBeenCalledTimes(1)
    expect(confirmer).not.toHaveBeenCalled()
  })

  it('la confirmation d’une suppression : « Annuler » rend le focus au bouton d’ouverture', () => {
    const ecran = render(<Ecran fenetre={(fermer) => (
      <ConfirmationSuppression titre="Supprimer le dossier" description="Tout part." nomAttendu="TEST" boutonLabel="Supprimer"
        enCours={false} onConfirmer={() => {}} onAnnuler={fermer} />
    )} />)
    const bouton = ouvrir(ecran)
    expect(ecran.getByRole('dialog', { name: 'Supprimer le dossier' }).getAttribute('aria-modal')).toBe('true')
    expect(document.activeElement).toBe(ecran.getByRole('textbox'))
    act(() => { ecran.getByRole('button', { name: 'Annuler' }).click() })
    expect(document.activeElement).toBe(bouton)
  })
})
