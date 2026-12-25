import { describe, expect, it } from 'vitest'
import { remplacementsDesPrevisionnelles, sortDeLaProposee, type ContexteDesRemplacements, type EcheanceProposee } from './previsionnelles'
import {
  avisDuTotalDecoche, basculer, libelleDeLaCreation, lignesFigees, lignesRetenues, peutEtreLeTotal, raisonDeLaLigneFigee,
  selectionInitiale, totalDesRetenues,
} from './selectionDesEcheancesProposees'
import type { CotisationDeclaree } from './types'

// Données FICTIVES.
const appel = (date: string, montant: number, previsionnel = false): EcheanceProposee => ({ date, montant, previsionnel })

const prevue = (o: Partial<CotisationDeclaree>): CotisationDeclaree => ({
  id: 'prev', dossier_id: 'd', echeance: '2026-02-20', montant_appele: 300, montant_verse: null, montant_csg_crds: null,
  created_at: '2026-01-01T00:00:00Z', previsionnel: true, paiement_personnel_le: null, ...o,
})

// Aucun exercice validé : le jugement d'une date ouverte.
const ouverte = () => null

const contexte: ContexteDesRemplacements = { payeeParUnMouvement: () => false, paiementsLus: true, figee: () => false }

describe('les échéances proposées, une case par ligne', () => {
  it('tout coché d’emblée, sans ligne qui soit la somme des autres', () => {
    const lues = [appel('2026-03-05', 420), appel('2026-04-05', 420)]
    expect(peutEtreLeTotal(lues).size).toBe(0)
    expect(selectionInitiale(lues, ouverte)).toEqual([true, true])
  })

  it('la ligne qui égale au centime la somme des autres est décochée d’emblée', () => {
    const lues = [appel('2026-03-05', 420.1), appel('2026-04-05', 419.9), appel('2026-04-30', 840)]
    expect([...peutEtreLeTotal(lues)]).toEqual([2])
    expect(selectionInitiale(lues, ouverte)).toEqual([true, true, false])
    // Un centime d'écart : rien n'est deviné.
    expect(peutEtreLeTotal([appel('2026-03-05', 420), appel('2026-04-05', 420), appel('2026-04-30', 840.01)]).size).toBe(0)
  })

  it('deux lignes égales ne se prennent pas l’une l’autre pour un total, ni un montant nul', () => {
    expect(peutEtreLeTotal([appel('2026-03-05', 320), appel('2026-04-05', 320)]).size).toBe(0)
    expect(peutEtreLeTotal([appel('2026-03-05', 0), appel('2026-04-05', 0), appel('2026-05-05', 0)]).size).toBe(0)
  })

  it('zéro ligne : rien de retenu, un total nul, le bouton le dit', () => {
    expect(selectionInitiale([], ouverte)).toEqual([])
    expect(lignesRetenues([], [], ouverte)).toEqual([])
    expect(totalDesRetenues([])).toBe(0)
    expect(libelleDeLaCreation(0)).toBe('Aucune échéance à créer')
    expect(libelleDeLaCreation(1)).toBe('Créer 1 échéance')
    expect(libelleDeLaCreation(3)).toBe('Créer 3 échéances')
  })

  it('les retenues gardent leurs objets, et le total se compte en centimes', () => {
    const lues = [appel('2026-03-05', 0.1), appel('2026-04-05', 0.2), appel('2026-05-05', 5)]
    const cochees = basculer(selectionInitiale(lues, ouverte), 2)
    expect(cochees).toEqual([true, true, false])
    const retenues = lignesRetenues(lues, cochees, ouverte)
    expect(retenues[0]).toBe(lues[0])
    expect(retenues[1]).toBe(lues[1])
    expect(totalDesRetenues(retenues)).toBe(0.3)
    // Une sélection plus courte que la liste : la case absente vaut décochée.
    expect(lignesRetenues(lues, [true], ouverte)).toEqual([lues[0]])
  })

  it('une ligne d’un exercice validé naît décochée, ne part jamais même cochée, et dit sa raison', () => {
    const figee = (date: string) => (date.startsWith('2025') ? 'L\'exercice 2025 est validé' : null)
    const lues = [appel('2025-12-05', 300), appel('2026-01-05', 320)]
    expect(selectionInitiale(lues, figee)).toEqual([false, true])
    expect(lignesRetenues(lues, [true, true], figee)).toEqual([lues[1]])
    expect(totalDesRetenues(lignesRetenues(lues, [true, true], figee))).toBe(320)
    expect(lignesFigees(lues, figee)).toBe(1)
    expect(raisonDeLaLigneFigee('2025-12-05', figee)).toBe('L\'exercice 2025 est validé : cette échéance ne se crée plus.')
    expect(raisonDeLaLigneFigee('2026-01-05', figee)).toBeNull()
    // Toutes figées : rien ne part, le bouton le dit.
    expect(libelleDeLaCreation(lignesRetenues([lues[0]], [true], figee).length)).toBe('Aucune échéance à créer')
    // Le total probable de l'avis se juge sur toutes les lignes lues, figées comprises.
    expect(selectionInitiale([appel('2025-12-05', 420), appel('2026-01-05', 420), appel('2026-01-30', 840)], figee)).toEqual([false, true, false])
  })

  it('l’avis du total s’accorde', () => {
    expect(avisDuTotalDecoche(1)).toMatch(/^Une ligne dont .* est décochée .* Cochez-la si c’en est une\.$/)
    expect(avisDuTotalDecoche(2)).toMatch(/^Des lignes dont .* sont décochées .* Cochez-les si ce sont des échéances\.$/)
  })
})

describe('les effets de la création suivent la seule sélection', () => {
  it('une ligne décochée ne remplace pas la prévisionnelle du même mois', () => {
    const lues = [appel('2026-02-05', 320)]
    const cotisations = [prevue({})]
    expect(remplacementsDesPrevisionnelles(lignesRetenues(lues, [true], ouverte), cotisations, contexte, null).remplacements.size).toBe(1)
    expect(remplacementsDesPrevisionnelles(lignesRetenues(lues, [false], ouverte), cotisations, contexte, null).remplacements.size).toBe(0)
  })

  it('une ligne décochée ne confirme pas : la prévisionnelle de son jour peut alors se remplacer par une autre ligne', () => {
    // L'avis porte le 05/02 et le 20/02 ; la prévisionnelle du 20/02 : le 20/02 la confirme, le 05/02 s'ajoute.
    const lues = [appel('2026-02-05', 320), appel('2026-02-20', 330)]
    const cotisations = [prevue({})]
    const toutes = lignesRetenues(lues, [true, true], ouverte)
    expect(remplacementsDesPrevisionnelles(toutes, cotisations, contexte, null).remplacements.size).toBe(0)
    expect(toutes.filter((e) => sortDeLaProposee(e, cotisations, null).sort === 'confirme')).toEqual([lues[1]])
    // Le 20/02 décoché : il ne confirme plus rien, et le 05/02 remplace la prévisionnelle — jugé sur la sélection.
    const seule = lignesRetenues(lues, [true, false], ouverte)
    expect(seule.filter((e) => sortDeLaProposee(e, cotisations, null).sort === 'confirme')).toEqual([])
    const plan = remplacementsDesPrevisionnelles(seule, cotisations, contexte, null)
    expect([...plan.remplacements]).toEqual([[0, cotisations[0]]])
  })
})
