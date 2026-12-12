import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import BilanReleveStatuts from './BilanReleveStatuts'
import type { ReleveStatuts } from '../../lib/receptionPlateforme'

// LE BILAN D'UN RELEVÉ DES STATUTS (ligne 28.5, étape d7), dans les deux espaces. Relecture adverse du câblage du 12/12/2026 : les
// numéros des factures lus en partie disaient au client le motif technique de la lecture dans la phrase (« (lecture interrompue
// après 0 ligne : JWT expired) ») ; au cabinet, la phrase et le motif entre parenthèses, au client la phrase seule, le motif en
// infobulle (PRAT-Q1). Données FICTIVES.

const releve = (o: Partial<ReleveStatuts> = {}): ReleveStatuts => ({
  hote: 'pa.exemple.fr', version: 'v1', depuis: null, issues: [], en_attente: 0, en_erreur: 0, reportes: 0, complete: true,
  ecartes: { autre_flux: 0, illisible: 0, format: 0, statut_inconnu: 0, doublons: 0 }, motif: null,
  cycle_vie_depuis: '2026-10-09T08:00:00Z', cycle_vie_lu_le: '2026-10-09T09:00:00Z', erreur_reprise: null, ...o,
})

const MOTIF = 'lecture interrompue après 0 ligne : JWT expired'

afterEach(cleanup)

describe('BilanReleveStatuts — les numéros lus en partie, dans les mots de chaque espace', () => {
  it('au cabinet : la phrase, puis le motif entre parenthèses', () => {
    render(<BilanReleveStatuts espace="cabinet" resultat={{ releve: releve(), numeros: new Map(), numerosIncomplets: MOTIF }} />)
    expect(screen.getByText(
      `Les numéros des factures n’ont pas pu être lus en entier (${MOTIF}) : les statuts sont gardés, l’onglet Factures les montre sur chaque facture.`,
    )).toBeTruthy()
  })

  it('au client : la phrase seule, le motif en infobulle', () => {
    render(<BilanReleveStatuts espace="client" resultat={{ releve: releve(), numeros: new Map(), numerosIncomplets: MOTIF }} />)
    const phrase = screen.getByText(
      'Les numéros des factures n’ont pas pu être lus en entier : les statuts sont gardés, la liste de tes factures les montre sur chacune.',
    )
    expect(phrase.getAttribute('title')).toBe(MOTIF)
    expect(document.body.textContent).not.toContain('JWT expired')
  })
})
