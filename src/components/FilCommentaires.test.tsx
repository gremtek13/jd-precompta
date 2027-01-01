import { act, fireEvent, render, screen } from '@testing-library/react'
import { COUPURE_AVANT_LA_REPONSE } from '../lib/coupureDuReseau'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FilCommentaires from './FilCommentaires'
import type { PieceCommentaire } from '../lib/types'

// LE SEUL GESTE DESTRUCTEUR DU FIL, et le seul qu'aucun test de `src/lib` ne peut voir :
// `supprimerCommentaire` est juste — elle rend le message d'erreur de Postgres — c'est ce que
// l'ÉCRAN en fait qui décide. Trois choses se jouent ici, et chacune a déjà coûté ailleurs dans ce
// projet :
//
//   1. **Qui voit le bouton.** La policy `piece_commentaires_delete` n'ouvre la suppression qu'au
//      cabinet. Un bouton offert au client serait refusé par la base à chaque clic : un bouton qui
//      échoue toujours est pire que pas de bouton.
//   2. **Ce que l'échec devient.** Une suppression muette laisse la ligne en place sans un mot, et
//      le réflexe — recliquer — rend le même silence. C'est mot pour mot le défaut de
//      `SuperPdpModal.retirer()`, relevé au balayage du 20/09/2026.
//   3. **Ce que le parent apprend.** L'écran qui détient la liste affiche la dernière précision sur
//      la ligne d'arbitrage. Prévenu d'une suppression qui a ÉCHOUÉ, il ferait disparaître de
//      l'écran un commentaire toujours en base.
const faux = vi.hoisted(() => ({
  suppressions: [] as string[],
  echec: null as string | null,
  // Comme la base : un commentaire déjà parti, la seconde suppression ne le trouve plus (`AUCUNE_LIGNE_RETIREE`).
  partis: new Set<string>(),
  // Ce que rend l'ajout, et ce qu'il a reçu (relecture adverse du 12/12/2026).
  ajout: { ok: false, message: 'hors sujet ici' } as { ok: true; commentaire: PieceCommentaire } | { ok: false; message: string },
  ajoutsRecus: [] as { texte: string; dejaLus: readonly string[] }[],
  // Une porte que le test ouvre : l'ajout attend la réponse (un réseau lent).
  porteAjout: null as Promise<void> | null,
}))

vi.mock('../lib/commentaires', () => ({
  ajouterCommentaire: async (params: { texte: string; dejaLus: readonly string[] }) => {
    faux.ajoutsRecus.push({ texte: params.texte, dejaLus: params.dejaLus })
    await faux.porteAjout
    return faux.ajout
  },
  supprimerCommentaire: async (id: string) => {
    faux.suppressions.push(id)
    if (faux.echec) return faux.echec
    if (faux.partis.has(id)) return 'Aucune ligne retirée : déjà retirée, ou refusée.'
    faux.partis.add(id)
    return null
  },
}))

function commentaire(o: Partial<PieceCommentaire> = {}): PieceCommentaire {
  return {
    id: 'c1',
    dossier_id: 'dossier-de-test',
    piece_id: 'p1',
    document_id: null,
    auteur_id: 'u1',
    origine: 'client',
    texte: 'Four de la salle d’attente.',
    created_at: '2026-09-18T09:00:00Z',
    ...o,
  } as PieceCommentaire
}

const DEUX = [
  commentaire({ id: 'c1', texte: 'Four de la salle d’attente.' }),
  commentaire({ id: 'c2', origine: 'cabinet', texte: 'Appelé le client, il confirme.' }),
]

let confirme = true

beforeEach(() => {
  faux.suppressions = []
  faux.echec = null
  faux.partis = new Set()
  faux.ajout = { ok: false, message: 'hors sujet ici' }
  faux.ajoutsRecus = []
  faux.porteAjout = null
  confirme = true
  vi.stubGlobal('confirm', () => confirme)
})

afterEach(() => { vi.unstubAllGlobals() })

describe('FilCommentaires — retrait d’un commentaire', () => {
  it('le client ne peut pas retirer : aucun bouton, alors que le fil est bien affiché', () => {
    // L'ancre est le TEXTE du commentaire : sans elle, un composant qui n'aurait rien rendu du tout
    // ferait passer ce test pour une raison fausse (le piège déjà nommé pour ChecklistTab).
    render(
      <FilCommentaires
        dossierId="dossier-de-test"
        cible={{ type: 'piece', id: 'p1' }}
        commentaires={DEUX}
        estCabinet={false}
        onAjout={() => {}}
      />,
    )
    expect(screen.getByText('Four de la salle d’attente.')).toBeTruthy()
    expect(screen.queryAllByRole('button', { name: 'Retirer' })).toHaveLength(0)
  })

  it('le cabinet retire CE commentaire-là, et le parent en est prévenu', async () => {
    const prevenu: string[] = []
    render(
      <FilCommentaires
        dossierId="dossier-de-test"
        cible={{ type: 'piece', id: 'p1' }}
        commentaires={DEUX}
        estCabinet
        onAjout={() => {}}
        onSuppression={(id) => prevenu.push(id)}
      />,
    )
    const boutons = screen.getAllByRole('button', { name: 'Retirer' })
    expect(boutons).toHaveLength(2)

    // Le SECOND, pas le premier : un câblage qui retirerait toujours la première ligne du fil
    // passerait un test posé sur un commentaire unique.
    await act(async () => { boutons[1].click() })

    expect(faux.suppressions).toEqual(['c2'])
    expect(prevenu).toEqual(['c2'])
  })

  it('un refus de la base se dit, et le parent n’est PAS prévenu', async () => {
    faux.echec = 'new row violates row-level security policy'
    const prevenu: string[] = []
    render(
      <FilCommentaires
        dossierId="dossier-de-test"
        cible={{ type: 'piece', id: 'p1' }}
        commentaires={DEUX}
        estCabinet
        onAjout={() => {}}
        onSuppression={(id) => prevenu.push(id)}
      />,
    )
    await act(async () => { screen.getAllByRole('button', { name: 'Retirer' })[0].click() })

    // La RAISON rendue par Postgres doit arriver jusqu'à l'écran, pas un « échec » générique :
    // c'est elle qui distingue un refus de droits d'une panne réseau.
    expect(screen.getByText(/pas été retiré/)).toBeTruthy()
    expect(screen.getByText(/row-level security policy/)).toBeTruthy()
    // Le plus important des deux : prévenu, le parent retirerait de l'écran un commentaire qui est
    // toujours en base — et personne ne le saurait avant le prochain rechargement.
    expect(prevenu).toEqual([])
  })

  // UNE CONNEXION COUPÉE (12/12/2026) : la suppression a pu partir ; « n'a pas été retiré » serait peut-être faux. La phrase dit
  // l'issue inconnue, sans l'anglais du moteur, et le parent n'est pas prévenu (rien n'est sûr).
  it('une connexion coupée dit l’issue inconnue, jamais « n’a pas été retiré » ni l’anglais du moteur', async () => {
    faux.echec = COUPURE_AVANT_LA_REPONSE
    const prevenu: string[] = []
    render(
      <FilCommentaires
        dossierId="dossier-de-test"
        cible={{ type: 'piece', id: 'p1' }}
        commentaires={DEUX}
        estCabinet
        onAjout={() => {}}
        onSuppression={(id) => prevenu.push(id)}
      />,
    )
    await act(async () => { screen.getAllByRole('button', { name: 'Retirer' })[0].click() })
    expect(screen.getByText(COUPURE_AVANT_LA_REPONSE)).toBeTruthy()
    expect(screen.queryByText(/pas été retiré|Failed to fetch|Load failed/)).toBeNull()
    expect(prevenu).toEqual([])
  })

  it('une confirmation refusée n’appelle rien du tout', async () => {
    confirme = false
    const prevenu: string[] = []
    render(
      <FilCommentaires
        dossierId="dossier-de-test"
        cible={{ type: 'piece', id: 'p1' }}
        commentaires={DEUX}
        estCabinet
        onAjout={() => {}}
        onSuppression={(id) => prevenu.push(id)}
      />,
    )
    await act(async () => { screen.getAllByRole('button', { name: 'Retirer' })[0].click() })

    expect(faux.suppressions).toEqual([])
    expect(prevenu).toEqual([])
  })

  it('deux clics du même rendu ne retirent qu’une fois, et ne disent pas un refus d’un commentaire bien parti', async () => {
    // Le retrait lit la ligne retirée (`AUCUNE_LIGNE_RETIREE`) : sans verrou, le second envoi ne la trouvait plus, et le fil
    // disait « n'a pas été retiré » d'un commentaire que le premier venait de retirer.
    const prevenu: string[] = []
    render(
      <FilCommentaires
        dossierId="dossier-de-test"
        cible={{ type: 'piece', id: 'p1' }}
        commentaires={DEUX}
        estCabinet
        onAjout={() => {}}
        onSuppression={(id) => prevenu.push(id)}
      />,
    )
    const bouton = screen.getAllByRole('button', { name: 'Retirer' })[1]
    await act(async () => { bouton.click(); bouton.click() })

    expect(screen.queryByText(/pas été retiré/)).toBeNull()
    expect(faux.suppressions).toEqual(['c2'])
    expect(prevenu).toEqual(['c2'])
  })
})

// UNE PRÉCISION ENVOYÉE PENDANT UNE COUPURE (relecture adverse du 12/12/2026) : la saisie restait, et un second envoi la doublait.
// Le fil montré part avec l'envoi (lib/commentaires.ts relit le fil et y distingue la précision qui vient de partir) ; retrouvée,
// elle s'ajoute et la saisie se vide ; à renvoyer ou peut-être envoyée, la saisie reste et la phrase le dit.
describe('FilCommentaires — un envoi sous une coupure', () => {
  function monter(onAjout: (c: PieceCommentaire) => void = () => {}) {
    render(
      <FilCommentaires dossierId="dossier-de-test" cible={{ type: 'piece', id: 'p1' }} commentaires={DEUX} estCabinet
        onSuppression={() => {}} onAjout={onAjout} />,
    )
    const saisie = screen.getByRole('textbox') as HTMLTextAreaElement
    fireEvent.change(saisie, { target: { value: 'Le four' } })
    return saisie
  }

  it('le fil montré part avec l’envoi ; la précision retrouvée s’ajoute et la saisie se vide', async () => {
    const ajoutes: string[] = []
    faux.ajout = { ok: true, commentaire: commentaire({ id: 'c3', texte: 'Le four' }) }
    const saisie = monter((c) => ajoutes.push(c.id))
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })
    expect(faux.ajoutsRecus).toEqual([{ texte: 'Le four', dejaLus: ['c1', 'c2'] }])
    expect(ajoutes).toEqual(['c3'])
    expect(saisie.value).toBe('')
  })

  // commentaires-notes#2 : le champ restait modifiable pendant l'envoi, et la réponse vidait tout — le complément tapé pendant
  // l'attente disparaissait sans avoir été enregistré.
  it('pendant l’envoi, la saisie et le bouton se disent en cours ; un complément n’est jamais effacé sans être parti', async () => {
    let ouvrir = () => {}
    faux.porteAjout = new Promise<void>((r) => { ouvrir = r })
    faux.ajout = { ok: true, commentaire: commentaire({ id: 'c3', texte: 'Le four' }) }
    const saisie = monter()
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })
    expect(saisie.disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Envoi…' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(saisie, { target: { value: 'Le four — acheté chez un fournisseur fictif' } })
    await act(async () => { ouvrir() })
    expect(faux.ajoutsRecus.map((a) => a.texte)).toEqual(['Le four'])
    expect(saisie.disabled).toBe(false)
    // Ce qui a été tapé pendant l'attente n'est pas parti : la réponse ne l'efface pas.
    expect(saisie.value).toBe('Le four — acheté chez un fournisseur fictif')
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeTruthy()
  })

  it('« peut-être envoyée » : la saisie reste, et la phrase se dit', async () => {
    faux.ajout = { ok: false, message: 'La connexion à internet s’est coupée avant la réponse : la précision est peut-être envoyée.' }
    const saisie = monter()
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })
    expect(saisie.value).toBe('Le four')
    expect(screen.getByText(/la précision est peut-être envoyée/)).toBeTruthy()
  })

  // jour-20#1 (GESTES-Q1) : le bouton « Ajouter », désactivé pendant l'envoi, perd le focus sous Chromium ; rien ne le rendait,
  // même sur un échec.
  it('le focus perdu pendant l’envoi se rend au message d’un échec, et au champ après un succès', async () => {
    let ouvrir = () => {}
    faux.porteAjout = new Promise<void>((r) => { ouvrir = r })
    faux.ajout = { ok: false, message: 'La précision n’a pas été ajoutée.' }
    const saisie = monter()
    const bouton = screen.getByRole('button', { name: 'Ajouter' })
    bouton.focus()
    // jsdom ne retire pas le focus d'un élément désactivé, ni ne le rend par `blur()` : la perte se joue avant le rendu.
    await act(async () => { bouton.click(); bouton.blur() })
    expect(document.activeElement).toBe(document.body)
    await act(async () => { ouvrir() })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(document.activeElement).toBe(screen.getByText('La précision n’a pas été ajoutée.'))

    faux.porteAjout = new Promise<void>((r) => { ouvrir = r })
    faux.ajout = { ok: true, commentaire: commentaire({ id: 'c3', texte: 'Le four' }) }
    await act(async () => { const b = screen.getByRole('button', { name: 'Ajouter' }); b.focus(); b.click(); b.blur() })
    expect(document.activeElement).toBe(document.body)
    await act(async () => { ouvrir() })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(document.activeElement).toBe(saisie)
  })
})

// jourd-22#1 : le fil ne porte aucun repère de focus permanent, ni sur son champ ni sur un échec resté affiché : un écran qui
// l'englobe (la fiche d'une pièce) rend le focus de ses propres gestes à son message, sinon à son titre, jamais au fil.
describe('FilCommentaires — aucun repère de focus permanent', () => {
  it('ni au repos, ni après un échec resté affiché', async () => {
    faux.ajout = { ok: false, message: 'La précision n’a pas été ajoutée.' }
    render(
      <FilCommentaires dossierId="dossier-de-test" cible={{ type: 'piece', id: 'p1' }} commentaires={DEUX} estCabinet
        onSuppression={() => {}} onAjout={() => {}} />,
    )
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Le four' } })
    expect(document.body.querySelector('[data-focus-apres-geste]')).toBeNull()
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })
    expect(screen.getByText('La précision n’a pas été ajoutée.')).toBeTruthy()
    expect(document.body.querySelector('[data-focus-apres-geste]')).toBeNull()
  })
})
