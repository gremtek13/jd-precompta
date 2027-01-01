import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/ecrans'
import { factureFigee } from '../../test/mentionsFigees'
import type { LettreAFacturer } from '../../lib/honorairesAFacturer'
import type { IssueDeLaFacturation, LectureDesHonoraires } from '../../lib/honorairesAFacturerLecture'
import type { LectureDeLaDesignation } from '../../lib/dossierDuCabinetLecture'
import type { FacturesDeLOnglet } from './DepotDesHonorairesCard'
import HonorairesAFacturerCard from './HonorairesAFacturerCard'

// « À FACTURER » (ligne 47, LM7). Les deux états du drapeau : baissé, rien ne se rend ni ne se lit ; levé, la carte ne vit
// que dans le dossier du cabinet, dit « Chargement… » avant ses lectures, n'offre aucun geste sur une lecture illisible ni
// sur des factures lues en partie, dit le refus avant le clic (le taux à choisir), nomme dans la confirmation le client, les
// périodes et le hors taxes, passe le geste sous un verrou (deux clics du même `act` : une facture), fait relire, et offre
// le brouillon créé. Données FICTIVES.

const etat = vi.hoisted(() => ({
  leve: true,
  designation: null as LectureDeLaDesignation | null,
  lecture: null as LectureDesHonoraires | null,
  relecture: -1,
  // Les clés des lectures demandées (le compteur et la version des factures de l'onglet).
  cles: new Set<string>(),
  lectures: 0,
  appels: [] as { elements: readonly unknown[]; taux: number }[],
  issue: { ok: true, factureId: 'f-neuve' } as IssueDeLaFacturation,
  // Non nul : le geste passe par le VRAI `facturerLesHonoraires`, devant cette réponse de la base (une coupure, un refus).
  rpc: null as null | (() => Promise<{ data: unknown; error: unknown }>),
}))

vi.mock('../../lib/honorairesAFacturer', async (original) => {
  const reel = await original<typeof import('../../lib/honorairesAFacturer')>()
  return { ...reel, get HONORAIRES_FACTURES_PREVUS() { return etat.leve } }
})
vi.mock('../../lib/format', async (original) => {
  const reel = await original<typeof import('../../lib/format')>()
  return { ...reel, aujourdHuiAParis: () => '2026-11-11' }
})
vi.mock('../../lib/dossierDuCabinetLecture', () => ({ useDesignationDuDossier: () => { etat.lectures += 1; return etat.designation } }))
vi.mock('../../lib/honorairesAFacturerLecture', async (original) => {
  const reel = await original<typeof import('../../lib/honorairesAFacturerLecture')>()
  return {
  useHonorairesAFacturer: (_d: string, cabinet: string | null, relecture: number, version: string | null) => {
    etat.lectures += 1
    etat.relecture = relecture
    etat.cles.add(`${relecture}#${version}`)
    return cabinet === null || version === null ? null : etat.lecture
  },
  facturerLesHonoraires: async (d: string, elements: Parameters<typeof reel.facturerLesHonoraires>[1], taux: number) => {
    etat.appels.push({ elements, taux })
    await new Promise((r) => setTimeout(r, 0))
    return etat.rpc === null ? etat.issue : reel.facturerLesHonoraires(d, elements, taux)
  },
  }
})
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: () => etat.rpc!() } }))

const K = 'k0000000-0000-4000-8000-00000000000a'
const C = 'c0000000-0000-4000-8000-00000000000c'
const designee = (actuel: string | null = K): LectureDeLaDesignation => ({
  etat: 'lue', dossierId: K, cabinetId: 'cab', dossierActuel: actuel, nomDeLActuel: 'Cabinet fictif', actuelPorteUneFactureValidee: true, actuelPorteDesFichesLiees: false, actuelPorteDesLettres: false,
  porteUnAccesClient: false, porteUneFactureEnMandataire: false,
})
const lettre: LettreAFacturer = {
  id: 'l1', remplace_id: null, dossier_client_id: C, date_effet: '2026-10-01', fin_initiale: '2026-12-31', reconduction_tacite: true,
  proposee_le: '2026-09-01', acceptee_le: '2026-09-05', refusee_le: null, retiree_le: null, fin_au: null, premier_exercice: 2026,
  honoraires: [
    { forme: 'forfait', libelle: 'Tenue mensuelle', montant_ht: 150, periodicite: 'mois' },
    { forme: 'tache', libelle: 'Déclaration 2035', montant_ht: 600, livrable: 'declaration_2035' },
  ],
}
const lue = (liens: Extract<LectureDesHonoraires, { etat: 'lue' }>['liens'] = []): LectureDesHonoraires => ({
  etat: 'lue', dossierId: K, lettres: [lettre], liens, avoirsRepris: [], dossiers: [{ id: C, nom: 'Client fictif' }],
})
const lues = (motif: string | null = null, factures = [factureFigee({ id: 'f1', dossier_id: K, montant_ttc: 180 })]): FacturesDeLOnglet => ({ factures, motif })
const texte = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const bouton = () => screen.queryByRole('button', { name: /^Facturer/ })
const choisirLeTaux = (valeur: string) => fireEvent.change(screen.getByLabelText('Taux de TVA des honoraires'), { target: { value: valeur } })

let confirmer: ReturnType<typeof vi.spyOn>
let relues: number
let ouverts: string[]
const carte = (l: FacturesDeLOnglet = lues()) => (
  <HonorairesAFacturerCard dossierId={K} lues={l} onFacturee={() => { relues += 1 }} ouvrirLeBrouillon={(id) => { ouverts.push(id) }} />
)
beforeEach(() => {
  etat.leve = true; etat.designation = designee(); etat.lecture = lue(); etat.lectures = 0; etat.appels = []
  etat.issue = { ok: true, factureId: 'f-neuve' }
  etat.rpc = null
  etat.cles = new Set()
  relues = 0; ouverts = []
  confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => { confirmer.mockRestore() })

describe('drapeau baissé', () => {
  it('ne rend rien et ne lit rien', () => {
    etat.leve = false
    const { container } = render(carte())
    expect(container.textContent).toBe('')
    expect(etat.lectures).toBe(0)
  })
})

describe('drapeau levé', () => {
  it('ne vit que dans le dossier du cabinet', () => {
    etat.designation = designee('autre')
    const { container } = render(carte())
    expect(container.textContent).toBe('')
  })

  it('dit « Chargement… » avant ses lectures, et n’affirme rien', () => {
    etat.lecture = null
    const { unmount } = render(carte())
    expect(texte()).toContain('Chargement…')
    expect(bouton()).toBeNull()
    unmount()
    etat.lecture = lue()
    render(carte(null))
    expect(texte()).toContain('Chargement…')
    expect(texte()).not.toContain('Aucune lettre')
    expect(bouton()).toBeNull()
  })

  it('n’offre aucun geste sur une lecture illisible, sur des factures lues en partie, ni sous une désignation illisible', () => {
    etat.lecture = { etat: 'illisible', dossierId: K, motif: 'refus fictif' }
    const premier = render(carte())
    expect(texte()).toContain('refus fictif')
    expect(bouton()).toBeNull()
    premier.unmount()
    etat.lecture = lue()
    const second = render(carte(lues('lecture interrompue')))
    expect(texte()).toContain('lecture interrompue')
    expect(bouton()).toBeNull()
    second.unmount()
    etat.designation = { etat: 'illisible', dossierId: K, motif: 'désignation refusée' }
    render(carte())
    expect(texte()).toContain('désignation refusée')
    expect(bouton()).toBeNull()
  })

  it('une lettre d’effet au 15 octobre : octobre au prorata, « 17 jours sur 31 », dit à l’écran et dans la confirmation (LM7-Q4 (C))', async () => {
    etat.lecture = { ...lue(), lettres: [{ ...lettre, date_effet: '2026-10-15' }] } as LectureDesHonoraires
    render(carte())
    expect(texte()).toContain('Tenue mensuelle — octobre 2026, du 15/10/2026 au 31/10/2026 (17 jours sur 31)')
    expect(texte().replace(/[\u00a0\u202f]/g, ' ')).toContain('82,26 € HT — au prorata : 17 jours sur 31 du forfait de 150,00 € HT')
    choisirLeTaux('20')
    await act(async () => {
      fireEvent.click(bouton()!)
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(etat.appels[0].elements).toMatchObject([{ lettre_id: 'l1', ligne: 1, periode_debut: '2026-10-15', periode_fin: '2026-10-31' }])
    const question = String(confirmer.mock.calls[0][0]).replace(/[\u00a0\u202f]/g, ' ')
    expect(question).toContain('(17 jours sur 31) : 82,26 € HT (au prorata du forfait de 150,00 € HT)')
    expect(question).toContain('se facture au prorata de ses jours, arrondi au centime')
  })

  it('range par client et par lettre ; le forfait échu coché, la tâche à cocher ; le refus dit avant le clic', () => {
    render(carte())
    expect(texte()).toContain('Client fictif')
    expect(texte()).toContain('Tenue mensuelle — octobre 2026')
    expect(texte()).not.toContain('novembre 2026')
    expect(texte()).toContain('Déclaration 2035 — exercice 2026')
    expect((screen.getByRole('checkbox', { name: /octobre 2026/ }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('checkbox', { name: /exercice 2026/ }) as HTMLInputElement).checked).toBe(false)
    expect((bouton() as HTMLButtonElement).disabled).toBe(true)
    expect(texte()).toContain('Le taux de TVA des honoraires est de 20 %')
    choisirLeTaux('20')
    fireEvent.click(screen.getByRole('checkbox', { name: /octobre 2026/ }))
    expect(texte()).toContain('Cochez au moins une période ou une tâche à facturer.')
    expect((bouton() as HTMLButtonElement).disabled).toBe(true)
  })

  it('facture sur un clic confirmé qui nomme le client, les périodes et le HT ; deux clics du même act : une facture, puis la relecture et le brouillon', async () => {
    render(carte())
    choisirLeTaux('20')
    fireEvent.click(screen.getByRole('checkbox', { name: /exercice 2026/ }))
    const avant = etat.relecture
    await act(async () => {
      fireEvent.click(bouton()!)
      fireEvent.click(bouton()!)
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(etat.appels).toHaveLength(1)
    expect(etat.appels[0].taux).toBe(20)
    expect(etat.appels[0].elements).toMatchObject([
      { lettre_id: 'l1', ligne: 1, periode_debut: '2026-10-01', periode_fin: '2026-10-31' },
      { lettre_id: 'l1', ligne: 2, periode_debut: '2026-01-01', periode_fin: '2026-12-31' },
    ])
    const question = String(confirmer.mock.calls[0][0]).replace(/ | /g, ' ')
    expect(question).toContain('« Client fictif »')
    expect(question).toContain('Tenue mensuelle — octobre 2026 : 150,00 € HT')
    expect(question).toContain('Total : 750,00 € HT')
    expect(etat.relecture).toBe(avant + 1)
    expect(relues).toBe(1)
    expect(texte()).toContain('Brouillon de facture créé pour « Client fictif »')
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le brouillon' }))
    expect(ouverts).toEqual(['f-neuve'])
  })

  it('un clic non confirmé ne facture rien ; un refus de la base se dit et ne relit pas l’onglet', async () => {
    confirmer.mockReturnValue(false)
    render(carte())
    choisirLeTaux('0')
    fireEvent.click(bouton()!)
    expect(etat.appels).toHaveLength(0)
    confirmer.mockReturnValue(true)
    etat.issue = { ok: false, message: 'La lettre n’est pas en vigueur pour cette période.', peutEtreCreee: false }
    await act(async () => { fireEvent.click(bouton()!); await new Promise((r) => setTimeout(r, 5)) })
    expect(texte()).toContain('La lettre n’est pas en vigueur pour cette période.')
    expect(relues).toBe(0)
  })

  it('une période facturée se dit avec sa facture ; un avoir total la rend à facturer, et le dit', () => {
    const lien = { facture_id: 'f1', lettre_id: 'l1', ligne: 1, periode_debut: '2026-10-01', periode_fin: '2026-10-31', facturation: 1 }
    etat.lecture = lue([lien])
    const f1 = factureFigee({ id: 'f1', dossier_id: K, montant_ttc: 180, numero: 'F2026-0007' })
    const premier = render(carte(lues(null, [f1])))
    expect(screen.queryByRole('checkbox', { name: /octobre 2026/ })).toBeNull()
    expect(texte()).toContain('Tenue mensuelle — octobre 2026 — Facturée par la facture F2026-0007')
    premier.unmount()
    const avoir = factureFigee({ id: 'a1', dossier_id: K, type: 'avoir', montant_ttc: -180, facture_origine_id: 'f1', numero: 'A2026-0001' })
    render(carte(lues(null, [f1, avoir])))
    expect(screen.getByRole('checkbox', { name: /octobre 2026/ })).toBeTruthy()
    expect(texte()).toContain('Redevenue à facturer : la facture F2026-0007 a été créditée en entier par un avoir.')
    expect(texte()).toContain('créditée en entier par un avoir : à facturer de nouveau')
  })

  // Relecture adverse du 12/12/2026 (LM7R-Q1 (A)) : octobre facturé ENTIER sous la lettre, puis un avenant d'effet au 15
  // octobre. Les jours du 15 au 31 sont déjà facturés dans la chaîne : l'avenant ne les offre pas (la base les refuserait), il
  // offre ses mois suivants ; la lettre d'avant dit ses jours facturés après sa fin, sans rien retenir.
  it('un jour de forfait déjà facturé par une autre version de la chaîne n’est pas offert à l’avenant (LM7R-Q1 (A))', () => {
    const avenant: LettreAFacturer = {
      ...lettre, id: 'l1b', remplace_id: 'l1', date_effet: '2026-10-15', proposee_le: '2026-10-01', acceptee_le: '2026-10-05',
      honoraires: [{ forme: 'forfait', libelle: 'Tenue mensuelle (avenant)', montant_ht: 160, periodicite: 'mois' }],
    }
    etat.lecture = { ...(lue([{ facture_id: 'f1', lettre_id: 'l1', ligne: 1, periode_debut: '2026-10-01', periode_fin: '2026-10-31', facturation: 1 }]) as Extract<LectureDesHonoraires, { etat: 'lue' }>),
      lettres: [{ ...lettre, date_effet: '2026-09-01' }, avenant] }
    render(carte(lues(null, [factureFigee({ id: 'f1', dossier_id: K, montant_ttc: 180, numero: 'F2026-0007' })])))
    expect(screen.queryByRole('checkbox', { name: /Tenue mensuelle \(avenant\) — octobre 2026/ })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: /octobre 2026/ })).toBeNull()
    expect(texte()).toContain('Tenue mensuelle — octobre 2026 — Facturée par la facture F2026-0007')
  })

  it('une période facturée après la fin de la lettre se dit, hors du repli, sans rien retenir (LM7R-Q2 (A))', () => {
    etat.lecture = { ...(lue([{ facture_id: 'f1', lettre_id: 'l1', ligne: 1, periode_debut: '2026-10-01', periode_fin: '2026-10-31', facturation: 1 }]) as Extract<LectureDesHonoraires, { etat: 'lue' }>),
      lettres: [{ ...lettre, fin_au: '2026-10-15', retiree_le: '2026-10-10' }] }
    render(carte(lues(null, [factureFigee({ id: 'f1', dossier_id: K, montant_ttc: 180, numero: 'F2026-0007' })])))
    const alerte = screen.getByText(/^La facture F2026-0007 facture du 16\/10\/2026 au 31\/10\/2026, après la fin de la lettre au 15\/10\/2026/)
    expect(alerte.closest('details')).toBeNull()
    expect(texte()).toContain('un avoir de ces jours est à faire.')
  })

  // Relecture adverse du 12/12/2026 : la réponse de `facturer_honoraires` perdue (« Load failed » au téléphone, « Failed to
  // fetch » ailleurs). La base a peut-être créé le brouillon et posé ses liens : la carte le dit en français, relit ses liens ET
  // fait relire la liste de l'onglet (le brouillon y entre, sinon « une facture qui n'est pas dans la liste lue ») ; refaire le
  // geste, la base le refuserait (« Cette période est déjà facturée »), jamais une seconde facture.
  it('une réponse perdue : le brouillon peut-être créé se dit, la carte et la liste de l’onglet se relisent', async () => {
    for (const reponse of [
      () => Promise.resolve({ data: null, error: { message: 'TypeError: Load failed', details: '', hint: '', code: '' } }),
      () => Promise.reject(new TypeError('Failed to fetch')),
    ]) {
      etat.rpc = reponse
      relues = 0
      const { unmount } = render(carte())
      choisirLeTaux('20')
      const avant = etat.relecture
      await act(async () => { fireEvent.click(bouton()!); await new Promise((r) => setTimeout(r, 5)) })
      expect(texte()).not.toMatch(/Load failed|Failed to fetch|n’a pas pu être créée/)
      expect(texte()).toContain('le brouillon de la facture d’honoraires est peut-être créé')
      expect(etat.relecture).toBe(avant + 1)
      expect(relues).toBe(1)
      unmount()
    }
  })

  it('un refus rendu par la base ne relit pas la liste de l’onglet : rien n’a été créé', async () => {
    etat.rpc = () => Promise.resolve({ data: null, error: { message: 'Cette période est déjà facturée : une facture qui n’est pas créditée en entier la couvre.', code: '23514', details: '', hint: '' } })
    render(carte())
    choisirLeTaux('20')
    await act(async () => { fireEvent.click(bouton()!); await new Promise((r) => setTimeout(r, 5)) })
    expect(texte()).toContain('Cette période est déjà facturée')
    expect(relues).toBe(0)
  })

  // Relecture adverse du 12/12/2026 : un brouillon d'honoraires supprimé dans la liste de l'onglet emporte ses liens (`on delete
  // cascade`). La carte ne relisait ses liens qu'après son propre geste : elle disait encore octobre « facturé par une facture qui
  // n’est pas dans la liste lue », sans le reproposer. Une facture qui sort ou entre dans la liste relit les liens ; une relecture
  // de la même liste, non.
  it('une facture qui sort de la liste de l’onglet relit les liens ; la même liste relue, non', () => {
    const brouillon = factureFigee({ id: 'f1', dossier_id: K, montant_ttc: 180, statut: 'brouillon', numero: null })
    const autre = factureFigee({ id: 'f2', dossier_id: K, montant_ttc: 90, numero: 'F2026-0002' })
    const { rerender } = render(carte(lues(null, [brouillon, autre])))
    const avant = etat.cles.size
    rerender(carte(null))
    rerender(carte(lues(null, [autre, brouillon])))
    expect(etat.cles.size).toBe(avant)
    rerender(carte(lues(null, [autre])))
    expect(etat.cles.size).toBe(avant + 1)
  })

  it('ne lit rien tant que la liste de l’onglet n’a jamais été lue', () => {
    render(carte(null))
    expect(texte()).toContain('Chargement…')
    expect([...etat.cles].every((c) => c.endsWith('#null'))).toBe(true)
  })
})
