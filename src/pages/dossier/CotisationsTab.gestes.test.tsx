import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CotisationsTab from './CotisationsTab'
import type { ModeleComptable } from '../../lib/engagement'
import { avis, cotisation, ecriture, faux, ligne, reinitialiser } from '../../test/cotisationsGestes'
import { AvecExercicesValides } from '../../test/exercicesValides'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { formatMoney } from '../../lib/format'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'

// « MODIFIER » ET « RÉUNIR » DANS L'ONGLET COTISATIONS (COT-Q3 et COT-Q1, 04/11/2026). Ce qu'aucun test du module
// (lib/gestesDesEcheances.test.ts) ne voit : que les gestes sont offerts sur les seules lignes qui peuvent les recevoir, et
// jamais sur une lecture partielle ; que la mise à jour RETIENT la version lue ; qu'elle part UNE fois sous le verrou du
// brouillon (deux clics dans le même `act`) ; que la réécriture suit la mise à jour ; et qu'une réunion arrêtée entre ses
// deux écritures se dit après la relecture, avec le geste qui la finit — jamais « réunies ».
vi.mock('../../lib/supabase', async () => ({ supabase: (await import('../../test/cotisationsGestes')).supabaseFaux() }))
// Le drapeau de la réunion en base (COURSES3-Q1, la préparée 192), joué dans ses deux états : baissé par défaut, comme en production.
const drapeauDeLaReunion = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/reunionDesEcheancesEnBase', async (original) => {
  const module = await original<typeof import('../../lib/reunionDesEcheancesEnBase')>()
  return { ...module, get REUNION_DES_ECHEANCES_EN_BASE_PREVUE() { return drapeauDeLaReunion.leve } }
})
// Le drapeau du retrait sur la version lue (COURSES3-Q2, la n° 215, levé le 29/12/2026, 352), joué dans ses deux états : baissé par
// défaut, l'état d'hier, levé par les tests qui le disent.
const drapeauDuRetrait = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/retraitDUneEcheanceEnBase', async (original) => {
  const module = await original<typeof import('../../lib/retraitDUneEcheanceEnBase')>()
  return { ...module, get RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU() { return drapeauDuRetrait.leve } }
})
vi.mock('../../lib/extraction', async () => (await import('../../test/cotisationsGestes')).extractionFausse())

const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }

const monter = (valides: readonly number[] = []) => render(
  <AvecExercicesValides annees={valides}><CotisationsTab dossierId="dossier-de-test" modele={TRESORERIE} exerciceReclame={2026} /></AvecExercicesValides>,
)

beforeEach(() => { reinitialiser() })
afterEach(() => { vi.restoreAllMocks(); drapeauDeLaReunion.leve = false; drapeauDuRetrait.leve = false })

const ligneDe = async (date: string) => (await screen.findByText(date)).closest('tr')!
const fenetre = () => screen.getByRole('dialog')
// La ligne se cherche HORS de l'`act` (elle paraît après la lecture) ; le clic, dedans.
const cliquer = async (ligne: HTMLElement, nom: string) => { await act(async () => { within(ligne).getByRole('button', { name: nom }).click() }) }

describe('CotisationsTab — « Modifier » une échéance', () => {
  it('pose 0 de CSG-CRDS sur une caisse de retraite : dit l’effet avant le clic, écrit en retenant la version lue, relit', async () => {
    faux.cotisations = [cotisation({ montant_appele: 1000, montant_csg_crds: null })]
    monter()
    const ligneRetraite = await ligneDe('20/03/2026')
    await act(async () => { within(ligneRetraite).getByRole('button', { name: 'Modifier' }).click() })

    fireEvent.change(within(fenetre()).getByLabelText('dont CSG-CRDS'), { target: { value: '0' } })
    expect(within(fenetre()).getByText('Une CSG-CRDS de 0 € dit que l’organisme n’en prélève pas : l’échéance n’est plus « sans ventilation ».')).toBeTruthy()
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Enregistrer' }).click() })

    expect(faux.misesAJour).toEqual([{
      valeur: { echeance: '2026-03-20', montant_appele: 1000, montant_verse: null, montant_csg_crds: 0, previsionnel: false },
      filtres: [
        'id=eq.cot-1', 'echeance=eq.2026-03-20', 'montant_appele=eq.1000', 'previsionnel=eq.false', 'paiement_personnel_le=is.null',
        'montant_verse=is.null', 'montant_csg_crds=is.null',
      ],
    }])
    expect(faux.rpcs).toEqual([])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // Un montant se lit à `textContent` (CLAUDE.md, « un montant ne se coupe pas »).
    await waitFor(() => expect((screen.getByText('20/03/2026').closest('tr')!.querySelector('[data-libelle="dont CSG-CRDS"]'))?.textContent).toBe(formatMoney(0)))
  })

  it('deux clics dans le même `act` n’écrivent qu’une fois', async () => {
    faux.cotisations = [cotisation({ montant_csg_crds: null })]
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Modifier')
    fireEvent.change(within(fenetre()).getByLabelText('dont CSG-CRDS'), { target: { value: '0' } })
    const enregistrer = within(fenetre()).getByRole('button', { name: 'Enregistrer' })
    await act(async () => { enregistrer.click(); enregistrer.click() })
    expect(faux.misesAJour).toHaveLength(1)
  })

  it('une échéance changée depuis sa lecture n’est pas écrite, et le dit', async () => {
    faux.cotisations = [cotisation({ montant_csg_crds: null })]
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Modifier')
    // Une autre session l'a changée entre la lecture et le clic.
    faux.cotisations = [cotisation({ montant_csg_crds: 120 })]
    fireEvent.change(within(fenetre()).getByLabelText('dont CSG-CRDS'), { target: { value: '0' } })
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Enregistrer' }).click() })
    expect(await within(fenetre()).findByText(
      'L’échéance n’a pas été modifiée : elle a changé depuis sa lecture, ou la base ne l’a pas laissée écrire ; relisez la liste et recommencez.',
    )).toBeTruthy()
    expect(faux.cotisations[0].montant_csg_crds).toBe(120)
  })

  // RELECTURE ADVERSE DU 12/12/2026 : la fenêtre restée ouverte après ce refus gardait la saisie tirée de l'échéance d'AVANT la
  // relecture ; le second clic, jugé contre l'échéance relue, retenait sa version neuve et écrivait l'ancienne CSG-CRDS par-dessus
  // celle de l'autre session, sans qu'on l'ait vue — alors que le message dit « relisez la liste et recommencez ».
  it('après ce refus, la fenêtre repart de l’échéance relue : le second clic n’écrase pas ce que l’autre session a écrit', async () => {
    faux.cotisations = [cotisation({ montant_csg_crds: 300 })]
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Modifier')
    faux.cotisations = [cotisation({ montant_csg_crds: 450 })]
    fireEvent.change(within(fenetre()).getByLabelText('Montant versé'), { target: { value: '790' } })
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Enregistrer' }).click() })
    await within(fenetre()).findByText(/^L’échéance n’a pas été modifiée : elle a changé depuis sa lecture/)
    expect((within(fenetre()).getByLabelText('dont CSG-CRDS') as HTMLInputElement).value).toBe('450')
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.cotisations[0].montant_csg_crds).toBe(450)
  })

  it('une échéance rapprochée : la CSG-CRDS changée réécrit l’écriture APRÈS la mise à jour, dit avant le clic', async () => {
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    faux.ecritures = [
      ecriture({ id: 'e-a' }), ecriture({ id: 'e-b', compte: '646000', sens: 'debit', montant: 1700 }),
      ecriture({ id: 'e-c', compte: '108000', sens: 'debit', montant: 300 }),
    ]
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Modifier')
    fireEvent.change(within(fenetre()).getByLabelText('Montant appelé'), { target: { value: '2000' } })
    fireEvent.change(within(fenetre()).getByLabelText('dont CSG-CRDS'), { target: { value: '750' } })
    expect(within(fenetre()).getByText(/^Son écriture est réécrite/).textContent).toBe(
      `Son écriture est réécrite dans le même geste : ${formatMoney(1250)} au 646000, ${formatMoney(750)} de CSG-CRDS au 108000, face à la banque.`,
    )
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Enregistrer' }).click() })

    expect(faux.misesAJour).toHaveLength(1)
    expect(faux.rpcs).toEqual([{
      nom: 'rapprocher_cotisation',
      args: {
        p_ligne_bancaire_id: 'l-1', p_cotisation_id: 'cot-1', p_ecritures: [
          { compte: '512000', sens: 'credit', montant: 2000, libelle: 'PRLV URSSAF' },
          { compte: '646000', sens: 'debit', montant: 1250, libelle: 'PRLV URSSAF' },
          { compte: '108000', sens: 'debit', montant: 750, libelle: 'PRLV URSSAF' },
        ],
      },
    }])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText(/n’a pas pu être réécrite/)).toBeNull()
  })

  it('la réécriture refusée laisse l’échéance modifiée, et le dit en nommant le bouton qui la réécrit', async () => {
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    faux.erreursRpc = { rapprocher_cotisation: 'JWT expired' }
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Modifier')
    fireEvent.change(within(fenetre()).getByLabelText('dont CSG-CRDS'), { target: { value: '450' } })
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Enregistrer' }).click() })
    expect(await screen.findByText(
      'L’échéance du 20/03/2026 est modifiée, mais l’écriture de son prélèvement du 21/03/2026 n’a pas pu être réécrite : JWT expired. « Écrire cette échéance », ci-dessus, la réécrit.',
    )).toBeTruthy()
    expect(faux.cotisations[0].montant_csg_crds).toBe(450)
    // L'onglet montre l'écriture à reprendre, et le bouton qui la réécrit.
    expect(screen.getByRole('button', { name: 'Écrire cette échéance' })).toBeTruthy()
  })

  // Relecture adverse de « créer un dossier et le régler » (12/12/2026) : rouge avant, « n’a pas pu être réécrite : La connexion
  // à internet s’est coupée avant la réponse… » — un échec affirmé devant une issue inconnue.
  it('la réécriture partie sans réponse : l’échéance modifiée, la réécriture peut-être faite, jamais « n’a pas pu »', async () => {
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    faux.erreursRpc = { rapprocher_cotisation: 'TypeError: Load failed' }
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Modifier')
    fireEvent.change(within(fenetre()).getByLabelText('dont CSG-CRDS'), { target: { value: '450' } })
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Enregistrer' }).click() })
    expect(await screen.findByText(
      'L’échéance du 20/03/2026 est modifiée, mais la connexion à internet s’est coupée avant la réponse de la réécriture de son '
      + 'prélèvement du 21/03/2026 : elle est peut-être faite. Relisez la liste une fois le réseau revenu ; « Écrire cette échéance », '
      + 'ci-dessus, la réécrit au besoin.',
    )).toBeTruthy()
    expect(screen.queryByText(/n’a pas pu être réécrite/)).toBeNull()
  })

  it('n’est pas offert sur une échéance figée, ni sur une lecture partielle', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1', echeance: '2025-12-20' }), cotisation({ id: 'cot-2', echeance: '2026-03-20' })]
    monter([2025])
    expect(within(await ligneDe('20/12/2025')).queryByRole('button', { name: 'Modifier' })).toBeNull()
    expect(within(await ligneDe('20/03/2026')).getByRole('button', { name: 'Modifier' })).toBeTruthy()
  })

  it('une lecture partielle n’offre aucun geste', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1' }), cotisation({ id: 'cot-2', echeance: '2026-04-20' })]
    faux.muetApres = { lignes_bancaires: 0 }
    faux.lignes = [ligne({ cotisation_id: 'autre' })]
    monter()
    await ligneDe('20/03/2026')
    expect(screen.queryByRole('button', { name: 'Modifier' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Réunir…' })).toBeNull()
  })
})

describe('CotisationsTab — « Réunir » deux échéances', () => {
  const mensualite = cotisation({ id: 'cot-1', echeance: '2026-03-20', montant_appele: 800, montant_csg_crds: 300 })
  const regularisation = cotisation({ id: 'cot-2', echeance: '2026-03-15', montant_appele: 1200, montant_csg_crds: 450 })

  async function ouvrirEtChoisir() {
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Réunir…')
    fireEvent.click(within(fenetre()).getByLabelText(new RegExp('^15/03/2026')))
  }

  it('nomme le résultat avant le clic, porte la gardée à la somme PUIS retirez l’autre, et la liste n’en porte plus qu’une', async () => {
    faux.cotisations = [mensualite, regularisation]
    faux.documents = [avis({ attached_to_cotisation_id: 'cot-2' })]
    await ouvrirEtChoisir()
    // La gardée se nomme avec son montant dans le titre (relecture au navigateur du 18/12/2026).
    expect(within(fenetre()).getByRole('heading').textContent?.replace(/[\u202f\u00a0]/g, ' '))
      .toBe(`Réunir à l’échéance du 20/03/2026 (${formatMoney(800).replace(/[\u202f\u00a0]/g, ' ')})`)
    expect(within(fenetre()).getByText(/^L’échéance du 20\/03\/2026 est gardée, à sa date, et portée à/).textContent).toBe(
      `L’échéance du 20/03/2026 est gardée, à sa date, et portée à ${formatMoney(2000)} appelés, dont ${formatMoney(750)} de CSG-CRDS. `
      + `Celle du 15/03/2026 (${formatMoney(1200)} appelés, dont ${formatMoney(450)} de CSG-CRDS) est retirée : aucun mouvement ne la paie. `
      + 'Son avis « regul.pdf » redevient non rattaché. '
      + 'Ne réunissez que deux échéances d’un même organisme qu’un même prélèvement paie : l’application ne connaît pas l’organisme d’une échéance.',
    )
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })

    expect(faux.misesAJour.map((m) => m.valeur)).toEqual([
      { echeance: '2026-03-20', montant_appele: 2000, montant_verse: null, montant_csg_crds: 750, previsionnel: false },
    ])
    expect(faux.misesAJour[0].filtres).toContain('id=eq.cot-1')
    expect(faux.rpcs).toEqual([{ nom: 'supprimer_echeance_cotisation', args: { p_cotisation_id: 'cot-2' } }])
    await waitFor(() => expect(screen.queryByText('15/03/2026')).toBeNull())
    expect((await ligneDe('20/03/2026')).querySelector('[data-libelle="Appelé"]')?.textContent).toBe(formatMoney(2000))
    expect(screen.queryByText(/Réunion inachevée/)).toBeNull()
  })

  it('deux clics dans le même `act` ne réunissent qu’une fois', async () => {
    faux.cotisations = [mensualite, regularisation]
    await ouvrirEtChoisir()
    const reunirBouton = within(fenetre()).getByRole('button', { name: 'Réunir' })
    await act(async () => { reunirBouton.click(); reunirBouton.click() })
    expect(faux.misesAJour).toHaveLength(1)
    expect(faux.rpcs).toHaveLength(1)
  })

  it('le retrait refusé : la réunion est dite inachevée après la relecture, avec le geste qui la finit — jamais « réunies »', async () => {
    faux.cotisations = [mensualite, regularisation]
    faux.erreursRpc = { supprimer_echeance_cotisation: 'JWT expired' }
    await ouvrirEtChoisir()
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })

    expect((await screen.findByText(/^Réunion inachevée/)).textContent).toBe(
      `Réunion inachevée : l’échéance du 20/03/2026 porte déjà ${formatMoney(2000)} appelés, dont ${formatMoney(750)} de CSG-CRDS, `
      + `mais celle du 15/03/2026 (${formatMoney(1200)} appelés, dont ${formatMoney(450)} de CSG-CRDS) n’a pas pu être retirée : JWT expired. `
      + `Tant qu’elle reste, ses ${formatMoney(1200)} comptent deux fois. Retirez l’échéance du 15/03/2026 pour finir.`,
    )
    expect(screen.queryByText(/réunies/)).toBeNull()
    // L'état est celui que la base porte, relu : les deux échéances, la gardée à la somme, l'autre marquée.
    expect((await ligneDe('20/03/2026')).querySelector('[data-libelle="Appelé"]')?.textContent).toBe(formatMoney(2000))
    expect((await screen.findByText('À retirer : réunie à l’échéance du 20/03/2026')).closest('tr')?.textContent).toContain('15/03/2026')

    // Le geste qui finit : il confirme ce qu'il retire, puis la liste n'en porte plus qu'une, et l'avis se tait.
    faux.erreursRpc = {}
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => { screen.getByRole('button', { name: 'Retirer l’échéance du 15/03/2026' }).click() })
    await waitFor(() => expect(screen.queryByText(/Réunion inachevée/)).toBeNull())
    expect(screen.queryByText('15/03/2026')).toBeNull()
  })

  it('le retrait parti sans réponse : la réunion se dit inachevée sans « n’a pas pu être retirée » ni l’anglais du navigateur', async () => {
    faux.cotisations = [mensualite, regularisation]
    faux.erreursRpc = { supprimer_echeance_cotisation: 'TypeError: Failed to fetch' }
    await ouvrirEtChoisir()
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
    const avis = (await screen.findByText(/^Réunion inachevée/)).textContent ?? ''
    expect(avis).toContain('la connexion à internet s’est coupée avant la réponse sur son retrait, qui est peut-être fait')
    expect(avis).not.toMatch(/n’a pas pu être retirée|Failed to fetch/)
  })

  it('la gardée refusée : rien n’est réuni, et rien n’est retiré', async () => {
    faux.cotisations = [mensualite, regularisation]
    faux.erreurMiseAJour = 'permission denied for table cotisations_declarees'
    await ouvrirEtChoisir()
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
    expect(await within(fenetre()).findByText(
      'Rien n’a été réuni : l’échéance du 20/03/2026 n’a pas été modifiée — permission denied for table cotisations_declarees.',
    )).toBeTruthy()
    expect(faux.rpcs).toEqual([])
    expect(faux.cotisations).toHaveLength(2)
  })

  // RELECTURE ADVERSE DU 12/12/2026 (lot 5) : la mise à jour de la gardée partie sans réponse a pu s'écrire. La fenêtre restait
  // ouverte sur la même paire : le clic suivant, jugé sur la gardée relue (déjà à la somme), la sommait une SECONDE fois — et retirait
  // l'autre —, une cotisation comptée deux fois en BK. L'onglet relit donc la gardée : à la somme, il finit le geste ; inchangée, il le
  // dit net et laisse recommencer ; illisible ou autrement changée, il ferme la fenêtre et dit l'incertitude.
  it('la gardée partie sans réponse, ÉCRITE : la relecture le voit, le geste se finit — jamais une seconde somme', async () => {
    faux.cotisations = [mensualite, regularisation]
    faux.erreurMiseAJour = 'TypeError: Failed to fetch'
    faux.reponsePerdue = true
    await ouvrirEtChoisir()
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
    await waitFor(() => expect(screen.queryByText('15/03/2026')).toBeNull())
    expect(faux.misesAJour).toHaveLength(1)
    expect(faux.rpcs).toEqual([{ nom: 'supprimer_echeance_cotisation', args: { p_cotisation_id: 'cot-2' } }])
    expect(faux.cotisations.map((c) => c.montant_appele)).toEqual([2000])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('la gardée partie sans réponse, NON écrite : la relecture le dit net, et la fenêtre laisse recommencer', async () => {
    faux.cotisations = [mensualite, regularisation]
    faux.erreurMiseAJour = 'TypeError: Failed to fetch'
    await ouvrirEtChoisir()
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
    const phrase = await within(fenetre()).findByText(/^Rien n’a été réuni : la connexion à internet s’est coupée avant la réponse, mais la relecture montre que l’échéance du 20\/03\/2026 n’a pas changé/)
    expect(phrase.textContent).not.toMatch(/Failed to fetch/)
    expect(faux.rpcs).toEqual([])
    expect(faux.cotisations.map((c) => c.montant_appele)).toEqual([800, 1200])
  })

  it('la gardée partie sans réponse, la relecture coupée aussi : la phrase dit qu’elle porte peut-être la somme, et la fenêtre se ferme', async () => {
    faux.cotisations = [mensualite, regularisation]
    faux.erreurMiseAJour = 'TypeError: Failed to fetch'
    faux.reponsePerdue = true
    // La relecture de la gardée, juste après la mise à jour, ne revient pas non plus.
    faux.apresMiseAJour = () => { faux.lectureUniqueCoupee = true }
    await ouvrirEtChoisir()
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
    expect(await screen.findByText(/^La connexion à internet s’est coupée avant la réponse : l’échéance du 20\/03\/2026 porte peut-être déjà la somme des deux ; si c’est le cas, retirez celle du 15\/03\/2026\./)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Failed to fetch|Rien n’a été réuni/)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(faux.rpcs).toEqual([])
  })

  // RELECTURE ADVERSE DU 12/12/2026 : la gardée retenait sa version, la retirée non — `supprimer_echeance_cotisation` n'en prend
  // pas. Changée par une autre session pendant que la fenêtre était ouverte, elle était sommée sur ses montants d'AVANT, puis
  // retirée avec ses montants neufs, que la confirmation n'avait pas nommés.
  it('l’échéance à retirer changée depuis la lecture : rien n’est réuni, ni porté à la somme ni retiré', async () => {
    faux.cotisations = [mensualite, regularisation]
    await ouvrirEtChoisir()
    faux.cotisations = faux.cotisations.map((c) => (c.id === 'cot-2' ? { ...c, montant_appele: 1500 } : c))
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
    expect(await screen.findByText(/^Rien n’a été réuni : l’échéance du 15\/03\/2026 — elle a changé depuis la lecture de la liste/)).toBeTruthy()
    expect(faux.misesAJour).toEqual([])
    expect(faux.rpcs).toEqual([])
    expect(faux.cotisations.map((c) => c.montant_appele)).toEqual([800, 1500])
  })

  it('changée entre la gardée et son retrait : elle n’est pas retirée, et la réunion se dit inachevée', async () => {
    faux.cotisations = [mensualite, regularisation]
    faux.apresMiseAJour = () => {
      faux.apresMiseAJour = null
      faux.cotisations = faux.cotisations.map((c) => (c.id === 'cot-2' ? { ...c, montant_csg_crds: 500 } : c))
    }
    await ouvrirEtChoisir()
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
    expect((await screen.findByText(/^Réunion inachevée/)).textContent).toContain('n’a pas pu être retirée : elle a changé depuis la lecture de la liste')
    expect(faux.rpcs).toEqual([])
    expect(faux.cotisations).toHaveLength(2)
  })

  it('n’est offert que sur une échéance qui a une candidate : ni rapprochée, ni seule de son sens', async () => {
    faux.cotisations = [mensualite, regularisation, cotisation({ id: 'cot-3', echeance: '2026-05-20', montant_appele: -500 })]
    faux.lignes = [ligne({ id: 'l-9', cotisation_id: 'cot-2', date: '2026-03-16', montant: -1200 })]
    monter()
    // cot-2 rapprochée : cot-1 n'a plus de candidate du même sens ; cot-3, un remboursement, non plus.
    for (const date of ['20/03/2026', '15/03/2026', '20/05/2026']) {
      expect(within(await ligneDe(date)).queryByRole('button', { name: 'Réunir…' })).toBeNull()
    }
  })
})

// RELECTURE ADVERSE DU 28/11/2026 : un geste parti d'une liste lue avant qu'une autre session change le rapprochement d'une
// échéance. `rapprocher_cotisation` n'exige pas que le mouvement paie DÉJÀ l'échéance : « Écrire » et la réécriture de
// « Modifier » RÉTABLISSAIENT un rapprochement annulé depuis ; `supprimer_echeance_cotisation` ne prend pas de version : « Retirer »
// et la seconde écriture de « Réunir » défaisaient un rapprochement posé depuis, que la confirmation n'avait pas nommé.
describe('CotisationsTab — le rapprochement relu avant chaque geste qui en dépend', () => {
  const annule = () => { faux.lignes = faux.lignes.map((l) => ({ ...l, statut: 'non_rapprochee', cotisation_id: null })) }

  it('« Écrire cette échéance » ne rétablit pas un rapprochement annulé depuis la lecture', async () => {
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    monter()
    const bouton = await screen.findByRole('button', { name: 'Écrire cette échéance' })
    annule()
    await act(async () => { bouton.click() })
    expect(faux.rpcs).toEqual([])
    expect(alerte).toHaveBeenCalledWith(expect.stringContaining(
      'l’échéance du 20/03/2026 ne s’écrit pas : son rapprochement du prélèvement du 21/03/2026 a changé depuis la lecture de la liste',
    ))
    expect(faux.lignes[0].cotisation_id).toBeNull()
  })

  it('« Modifier » n’écrit rien quand le mouvement qui la paie a changé depuis la lecture', async () => {
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Modifier')
    fireEvent.change(within(fenetre()).getByLabelText('dont CSG-CRDS'), { target: { value: '450' } })
    annule()
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Enregistrer' }).click() })
    expect(await within(fenetre()).findByText(/^L’échéance n’a pas été modifiée : son rapprochement du prélèvement du 21\/03\/2026 a changé/)).toBeTruthy()
    expect(faux.misesAJour).toEqual([])
    expect(faux.rpcs).toEqual([])
  })

  it('« Retirer » ne défait pas un rapprochement posé depuis la lecture, que la confirmation n’a pas nommé', async () => {
    faux.cotisations = [cotisation()]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const ligneEcheance = await ligneDe('20/03/2026')
    faux.lignes = [ligne()]
    await cliquer(ligneEcheance, 'Retirer')
    expect(await screen.findByText(/^L’échéance n’a pas été retirée : un mouvement la paie depuis la lecture de la liste/)).toBeTruthy()
    expect(faux.rpcs).toEqual([])
    expect(faux.cotisations).toHaveLength(1)
  })

  it('« Réunir » s’arrête avant toute écriture quand l’échéance à retirer est rapprochée depuis', async () => {
    faux.cotisations = [
      cotisation({ id: 'cot-1', echeance: '2026-03-20', montant_appele: 800, montant_csg_crds: 300 }),
      cotisation({ id: 'cot-2', echeance: '2026-03-15', montant_appele: 1200, montant_csg_crds: 450 }),
    ]
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Réunir…')
    fireEvent.click(within(fenetre()).getByLabelText(/^15\/03\/2026/))
    faux.lignes = [ligne({ cotisation_id: 'cot-2', montant: -1200 })]
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
    expect(await screen.findByText(/^Rien n’a été réuni : l’échéance du 15\/03\/2026 — un mouvement la paie depuis la lecture/)).toBeTruthy()
    expect(faux.misesAJour).toEqual([])
    expect(faux.rpcs).toEqual([])
  })
})

describe('CotisationsTab — la réunion inachevée et l’ajout (relecture adverse du 28/11/2026)', () => {
  it('l’échéance qu’une réunion inachevée doit retirer ne se réunit plus : la gardée porte déjà sa somme', async () => {
    faux.cotisations = [
      cotisation({ id: 'cot-1', echeance: '2026-03-20', montant_appele: 800, montant_csg_crds: 300 }),
      cotisation({ id: 'cot-2', echeance: '2026-03-15', montant_appele: 1200, montant_csg_crds: 450 }),
    ]
    faux.erreursRpc = { supprimer_echeance_cotisation: 'JWT expired' }
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Réunir…')
    fireEvent.click(within(fenetre()).getByLabelText(/^15\/03\/2026/))
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
    await screen.findByText(/^Réunion inachevée/)
    // Ni la gardée (sa seule candidate est la retirée), ni la retirée n'offrent « Réunir… » : la somme compterait une fois de plus.
    expect(within(await ligneDe('20/03/2026')).queryByRole('button', { name: 'Réunir…' })).toBeNull()
    expect(within(await ligneDe('15/03/2026')).queryByRole('button', { name: 'Réunir…' })).toBeNull()
  })

  it('« Ajouter » refuse avant le clic une CSG-CRDS plus forte que l’échéance, comme « Modifier »', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    fireEvent.change(screen.getByLabelText('Échéance'), { target: { value: '2026-04-20' } })
    fireEvent.change(screen.getByLabelText('Montant appelé'), { target: { value: '800' } })
    fireEvent.change(screen.getByLabelText('dont CSG-CRDS'), { target: { value: '900' } })
    expect(screen.getByText(/^La CSG-CRDS \(/).textContent).toBe(`La CSG-CRDS (${formatMoney(900)}) dépasse le montant de l’échéance (${formatMoney(800)}).`)
    const ajouter = screen.getByRole('button', { name: 'Ajouter' })
    expect(ajouter.hasAttribute('disabled')).toBe(true)
    await act(async () => { fireEvent.submit(ajouter.closest('form')!) })
    expect(faux.cotisations).toEqual([])
  })
})

// RELECTURE ADVERSE DU 02/12/2026 : l'échéance du 31/12 d'un exercice validé, payée par le prélèvement de janvier suivant. Elle
// n'est pas figée (la date du mouvement fait foi) et « Retirer » s'offrait ; `supprimer_echeance_cotisation` défait le
// rapprochement puis supprime, et la garde juge alors sa date à elle : 23514, après le clic (éprouvé sur une réplique). Le
// refus se dit désormais avant, à la place du bouton, sous les mots de la base (`refusDuRetrait`).
describe('CotisationsTab — retirer une échéance d’un exercice validé payée l’année suivante', () => {
  it('le refus de la base se dit avant le clic, et rien ne part', async () => {
    faux.cotisations = [cotisation({ id: 'cot-dec', echeance: '2025-12-31', montant_appele: 300, montant_csg_crds: 0 })]
    faux.lignes = [ligne({ id: 'l-jan', cotisation_id: 'cot-dec', statut: 'rapprochee', date: '2026-01-05', montant: -300 })]
    monter([2025])
    const rangee = await ligneDe('31/12/2025')
    expect(within(rangee).queryByRole('button', { name: 'Retirer' })).toBeNull()
    expect(rangee.textContent).toContain('L\'exercice 2025 est validé : cette échéance ne se supprime plus.')
    expect(faux.rpcs).toEqual([])
  })
})

// COTISR-Q1 (B), écrite sur la recommandation le 02/12/2026 : rapprocher ou défaire le rapprochement d'une échéance datée d'un
// exercice validé, avec un mouvement d'un exercice ouvert, la fait changer d'exercice de compte — dit sur la ligne, avant le clic de
// l'onglet Banque, sans rien refuser.
describe('CotisationsTab — l’échéance qui changerait d’exercice de compte (COTISR-Q1)', () => {
  it('payée en janvier, datée du 31/12 d’un exercice validé : défaite, elle reviendrait dans l’exercice validé', async () => {
    faux.cotisations = [cotisation({ id: 'cot-dec', echeance: '2025-12-31', montant_appele: 300, montant_csg_crds: 0 })]
    faux.lignes = [ligne({ id: 'l-jan', cotisation_id: 'cot-dec', statut: 'rapprochee', date: '2026-01-05', montant: -300 })]
    monter([2025])
    const rangee = await ligneDe('31/12/2025')
    expect(rangee.textContent).toContain('cette échéance compte pourtant dans l’exercice ouvert du prélèvement du 05/01/2026')
    expect(rangee.textContent).toContain('Ce rapprochement défait dans l’onglet Banque, elle reviendra dans l’exercice validé et ne se supprimera plus.')
    expect(faux.rpcs).toEqual([])
  })
  it('que rien ne paie, datée d’un exercice validé : rapprochée d’un mouvement d’un exercice ouvert, elle changerait d’exercice', async () => {
    faux.cotisations = [cotisation({ id: 'cot-dec', echeance: '2025-12-31', montant_appele: 300, montant_csg_crds: 0 })]
    faux.lignes = []
    monter([2025])
    const rangee = await ligneDe('31/12/2025')
    expect(rangee.textContent).toContain('elle changera d’exercice de compte et comptera à la date de ce mouvement')
  })
  it('un exercice ouvert : rien ne se dit', async () => {
    faux.cotisations = [cotisation({ id: 'cot-dec', echeance: '2025-12-31', montant_appele: 300, montant_csg_crds: 0 })]
    faux.lignes = [ligne({ id: 'l-jan', cotisation_id: 'cot-dec', statut: 'rapprochee', date: '2026-01-05', montant: -300 })]
    monter([])
    const rangee = await ligneDe('31/12/2025')
    expect(rangee.textContent).not.toContain('changera d’exercice')
    expect(rangee.textContent).not.toContain('reviendra dans l’exercice validé')
  })
})

// RELECTURE ADVERSE DU 12/12/2026 : le rattachement d'un avis ne retenait rien de ce qu'il avait lu — un avis rattaché depuis à
// une autre échéance par une autre session y était déplacé sans un mot — et ne lisait pas la ligne écrite.
describe('CotisationsTab — rattacher et détacher un avis', () => {
  it('un avis rattaché ailleurs depuis la lecture n’est pas déplacé, et le refus se dit', async () => {
    faux.cotisations = [cotisation()]
    faux.documents = [avis()]
    monter()
    const choix = within(await ligneDe('20/03/2026')).getByRole('combobox')
    faux.documents = [avis({ attached_to_cotisation_id: 'cot-autre' })]
    await act(async () => { fireEvent.change(choix, { target: { value: 'doc-1' } }) })
    expect(await screen.findByText(/^Le document n’a pas été rattaché : il a changé depuis la lecture/)).toBeTruthy()
    expect(faux.documents[0].attached_to_cotisation_id).toBe('cot-autre')
  })

  it('rattache, puis détache, en lisant la ligne écrite', async () => {
    faux.cotisations = [cotisation()]
    faux.documents = [avis()]
    monter()
    const choix = within(await ligneDe('20/03/2026')).getByRole('combobox')
    await act(async () => { fireEvent.change(choix, { target: { value: 'doc-1' } }) })
    await waitFor(() => expect(faux.documents[0].attached_to_cotisation_id).toBe('cot-1'))
    const detacher = await screen.findByRole('button', { name: 'Détacher' })
    await act(async () => { detacher.click() })
    await waitFor(() => expect(faux.documents[0].attached_to_cotisation_id).toBeNull())
    expect(faux.misesAJour.map((m) => m.filtres)).toEqual([
      ['id=eq.doc-1', 'attached_to_cotisation_id=is.null'], ['id=eq.doc-1', 'attached_to_cotisation_id=eq.cot-1'],
    ])
  })
})

describe('CotisationsTab — « Réunir » d’un seul tenant, en base (COURSES3-Q1, la préparée 192, drapeau levé)', () => {
  // Les deux échéances telles que `select('*')` les rend : leurs onze colonnes, la description et la part comprises.
  const decrite = { organisme: null, annee_payee: null, nature: null, part_regularisation: null, montant_autres_impots: null }
  const mensualite = cotisation({ id: 'cot-1', echeance: '2026-03-20', montant_appele: 800, montant_csg_crds: 300, ...decrite })
  const regularisation = cotisation({ id: 'cot-2', echeance: '2026-03-15', montant_appele: 1200, montant_csg_crds: 450, ...decrite })
  const lue = (c: typeof mensualite) => ({
    echeance: c.echeance, montant_appele: c.montant_appele, montant_verse: c.montant_verse, montant_csg_crds: c.montant_csg_crds,
    previsionnel: c.previsionnel, paiement_personnel_le: c.paiement_personnel_le, ...decrite,
  })
  const reunie = { echeance: '2026-03-20', montant_appele: 2000, montant_verse: null, montant_csg_crds: 750, previsionnel: false, ...decrite }

  async function reunirLesDeux() {
    drapeauDeLaReunion.leve = true
    faux.cotisations = [mensualite, regularisation]
    faux.documents = [avis({ attached_to_cotisation_id: 'cot-2' })]
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Réunir…')
    fireEvent.click(within(fenetre()).getByLabelText(new RegExp('^15/03/2026')))
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
  }

  it('un seul appel, les deux versions lues et la somme nommée ; ni mise à jour ni retrait du navigateur ; la liste relue', async () => {
    await reunirLesDeux()
    expect(faux.rpcs).toEqual([{ nom: 'reunir_echeances_de_cotisation', args: {
      p_dossier_id: 'dossier-de-test', p_gardee_id: 'cot-1', p_retiree_id: 'cot-2',
      p_gardee_lue: lue(mensualite), p_retiree_lue: lue(regularisation), p_reunie: reunie,
    } }])
    expect(faux.misesAJour).toEqual([])
    await waitFor(() => expect(screen.queryByText('15/03/2026')).toBeNull())
    expect((await ligneDe('20/03/2026')).querySelector('[data-libelle="Appelé"]')?.textContent).toBe(formatMoney(2000))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText(/Réunion inachevée|Rien n’a été réuni/)).toBeNull()
  })

  it('deux clics dans le même `act` n’appellent la fonction qu’une fois', async () => {
    drapeauDeLaReunion.leve = true
    faux.cotisations = [mensualite, regularisation]
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Réunir…')
    fireEvent.click(within(fenetre()).getByLabelText(new RegExp('^15/03/2026')))
    const bouton = within(fenetre()).getByRole('button', { name: 'Réunir' })
    await act(async () => { bouton.click(); bouton.click() })
    expect(faux.rpcs).toHaveLength(1)
  })

  it('le refus de la base se dit dans la fenêtre — « Rien n’a été réuni » —, et la liste relue porte les deux échéances', async () => {
    faux.erreursRpc = { reunir_echeances_de_cotisation: 'L\'échéance du 15/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.' }
    await reunirLesDeux()
    expect(await within(fenetre()).findByText(/^Rien n’a été réuni/)).toHaveProperty('textContent',
      'Rien n’a été réuni : l\'échéance du 15/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.')
    expect(faux.cotisations.map((c) => c.id)).toEqual(['cot-1', 'cot-2'])
    expect(screen.queryByText(/Réunion inachevée/)).toBeNull()
  })

  it('une réponse perdue, rien de fait : la relecture le montre, et la fenêtre dit qu’on peut recommencer', async () => {
    faux.erreursRpc = { reunir_echeances_de_cotisation: 'TypeError: Failed to fetch' }
    await reunirLesDeux()
    expect((await within(fenetre()).findByText(/^Rien n’a été réuni/)).textContent).toMatch(
      /la relecture montre les deux échéances telles que vous les aviez lues\. Vous pouvez recommencer\.$/)
    expect(faux.rpcs).toHaveLength(1)
  })

  it('une réponse perdue, la réunion faite : la relecture le montre, sans un mot d’erreur ni « inachevée »', async () => {
    faux.erreursRpc = { reunir_echeances_de_cotisation: 'TypeError: Failed to fetch' }
    faux.reunionFaiteAvantLErreur = true
    await reunirLesDeux()
    await waitFor(() => expect(screen.queryByText('15/03/2026')).toBeNull())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText(/Rien n’a été réuni|Réunion inachevée|peut-être/)).toBeNull()
  })

  it('une réponse perdue et une relecture coupée : l’issue reste incertaine, dite au-dessus du tableau, la fenêtre fermée', async () => {
    faux.erreursRpc = { reunir_echeances_de_cotisation: 'TypeError: Failed to fetch' }
    faux.reunionFaiteAvantLErreur = true
    drapeauDeLaReunion.leve = true
    faux.cotisations = [mensualite, regularisation]
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Réunir…')
    fireEvent.click(within(fenetre()).getByLabelText(new RegExp('^15/03/2026')))
    faux.lectureUniqueCoupee = true
    await act(async () => { within(fenetre()).getByRole('button', { name: 'Réunir' }).click() })
    expect((await screen.findByText(/la réunion est peut-être faite/)).textContent).toMatch(/^La connexion à internet s’est coupée avant la réponse/)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('CotisationsTab — « Retirer » sur la version lue et le mouvement lu, en base (COURSES3-Q2 et Q3, la préparée 215)', () => {
  // L'échéance telle que `select('*')` la rend : ses onze colonnes, la description et la part comprises.
  const decrite = { organisme: null, annee_payee: null, nature: null, part_regularisation: null, montant_autres_impots: null }
  const mensualite = cotisation({ id: 'cot-1', echeance: '2026-03-20', montant_appele: 800, montant_csg_crds: 300, ...decrite })
  const lue = {
    echeance: '2026-03-20', montant_appele: 800, montant_verse: null, montant_csg_crds: 300, previsionnel: false,
    paiement_personnel_le: null, ...decrite,
  }
  const appele = (rangee: HTMLElement) => rangee.querySelector('[data-libelle="Appelé"]')?.textContent

  it('le drapeau baissé : l’appel d’hier, l’identifiant seul', async () => {
    faux.cotisations = [mensualite]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Retirer')
    expect(faux.rpcs).toEqual([{ nom: 'supprimer_echeance_cotisation', args: { p_cotisation_id: 'cot-1' } }])
    await waitFor(() => expect(screen.queryByText('20/03/2026')).toBeNull())
  })

  it('le drapeau levé : un seul appel, le dossier, l’échéance, sa version lue et « aucun mouvement » ; la liste relue ne la porte plus', async () => {
    drapeauDuRetrait.leve = true
    faux.cotisations = [mensualite]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const rangee = await ligneDe('20/03/2026')
    await act(async () => { const b = within(rangee).getByRole('button', { name: 'Retirer' }); b.click(); b.click() })
    expect(faux.rpcs).toEqual([{ nom: 'retirer_echeance_de_cotisation', args: {
      p_dossier_id: 'dossier-de-test', p_cotisation_id: 'cot-1', p_lue: lue, p_mouvement_lu: null,
    } }])
    await waitFor(() => expect(screen.queryByText('20/03/2026')).toBeNull())
    expect(screen.queryByText(/Rien n’a été retiré/)).toBeNull()
  })

  it('rapprochée d’un prélèvement que la liste a lu : il part avec elle, nommé ; la base le reçoit, sans relecture de l’onglet', async () => {
    drapeauDuRetrait.leve = true
    faux.cotisations = [mensualite]
    faux.lignes = [ligne({ id: 'l-7', cotisation_id: 'cot-1', date: '2026-03-21', montant: -1100 })]
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Retirer')
    expect(confirmation.mock.calls[0][0]).toContain('Le prélèvement du 21/03/2026')
    expect(faux.rpcs).toEqual([{ nom: 'retirer_echeance_de_cotisation', args: {
      p_dossier_id: 'dossier-de-test', p_cotisation_id: 'cot-1', p_lue: lue, p_mouvement_lu: 'l-7',
    } }])
    await waitFor(() => expect(screen.queryByText('20/03/2026')).toBeNull())
    expect(faux.lignes.map((l) => [l.id, l.statut, l.cotisation_id])).toEqual([['l-7', 'non_rapprochee', null]])
  })

  it('rapprochée par une autre session depuis la lecture : rien n’est retiré, le prélèvement dit par la base, la liste relue', async () => {
    drapeauDuRetrait.leve = true
    faux.cotisations = [mensualite]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const rangee = await ligneDe('20/03/2026')
    faux.lignes = [ligne({ id: 'l-7', cotisation_id: 'cot-1', date: '2026-03-21', montant: -1100 })]
    await cliquer(rangee, 'Retirer')
    expect((await screen.findByText(/^Rien n’a été retiré/)).textContent).toBe(
      'Rien n’a été retiré : l\'échéance du 20/03/2026 est rapprochée du prélèvement du 21/03/2026, que la liste n\'a pas lu : relisez-la, puis recommencez.')
    expect(faux.rpcs.map((r) => r.args.p_mouvement_lu)).toEqual([null])
    expect(faux.cotisations.map((c) => c.id)).toEqual(['cot-1'])
    expect(faux.lignes.map((l) => [l.id, l.statut, l.cotisation_id])).toEqual([['l-7', 'rapprochee', 'cot-1']])
  })

  it('le rapprochement lu défait depuis la lecture : rien n’est retiré, la base le dit', async () => {
    drapeauDuRetrait.leve = true
    faux.cotisations = [mensualite]
    faux.lignes = [ligne({ id: 'l-7', cotisation_id: 'cot-1', date: '2026-03-21', montant: -1100 })]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const rangee = await ligneDe('20/03/2026')
    faux.lignes = [ligne({ id: 'l-7', cotisation_id: null, statut: 'non_rapprochee', date: '2026-03-21', montant: -1100 })]
    await cliquer(rangee, 'Retirer')
    expect((await screen.findByText(/^Rien n’a été retiré/)).textContent).toBe(
      'Rien n’a été retiré : l\'échéance du 20/03/2026 n\'est plus rapprochée du prélèvement du 21/03/2026 que la liste a lu : relisez-la, puis recommencez.')
    expect(faux.rpcs.map((r) => r.args.p_mouvement_lu)).toEqual(['l-7'])
    expect(faux.cotisations.map((c) => c.id)).toEqual(['cot-1'])
  })

  it('les paiements lus en partie : rien ne part, la raison à la place du bouton ; le drapeau baissé, le bouton d’hier', async () => {
    faux.cotisations = [mensualite]
    faux.muetApres = { lignes_bancaires: 0 }
    faux.lignes = [ligne({ cotisation_id: 'autre' })]
    drapeauDuRetrait.leve = true
    const premier = monter()
    const rangee = await ligneDe('20/03/2026')
    expect(within(rangee).queryByRole('button', { name: 'Retirer' })).toBeNull()
    expect(within(rangee).getByText(/^Retrait suspendu : les paiements des échéances n’ont pas pu être lus en entier \(.+\) ; rechargez la page\.$/))
      .toBeTruthy()
    expect(faux.rpcs).toEqual([])
    premier.unmount()
    drapeauDuRetrait.leve = false
    monter()
    expect(within(await ligneDe('20/03/2026')).getByRole('button', { name: 'Retirer' })).toBeTruthy()
  })

  it('portée à 1 500 € par une autre session depuis la lecture : rien n’est retiré, la raison de la base dite, la liste relue', async () => {
    drapeauDuRetrait.leve = true
    faux.cotisations = [mensualite]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const rangee = await ligneDe('20/03/2026')
    expect(appele(rangee)).toBe(formatMoney(800))
    faux.cotisations = [{ ...mensualite, montant_appele: 1500 }]
    await cliquer(rangee, 'Retirer')
    expect((await screen.findByText(/^Rien n’a été retiré/)).textContent).toBe(
      'Rien n’a été retiré : l\'échéance du 20/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.')
    expect(faux.cotisations.map((c) => c.id)).toEqual(['cot-1'])
    await waitFor(async () => expect(appele(await ligneDe('20/03/2026'))).toBe(formatMoney(1500)))
  })

  it('partie depuis la lecture : rien n’est retiré, la raison dite, et la liste relue ne la porte plus', async () => {
    drapeauDuRetrait.leve = true
    faux.cotisations = [mensualite]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const rangee = await ligneDe('20/03/2026')
    faux.cotisations = []
    await cliquer(rangee, 'Retirer')
    expect((await screen.findByText(/^Rien n’a été retiré/)).textContent).toBe(
      'Rien n’a été retiré : l\'échéance du 20/03/2026 a été retirée depuis la lecture de la liste : relisez la liste.')
    await waitFor(() => expect(screen.queryByText('20/03/2026')).toBeNull())
  })

  it('une réponse perdue : « peut-être fait », jamais l’anglais du navigateur, et la liste relue tranche', async () => {
    drapeauDuRetrait.leve = true
    faux.cotisations = [mensualite]
    faux.erreursRpc = { retirer_echeance_de_cotisation: 'TypeError: Failed to fetch' }
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    await cliquer(await ligneDe('20/03/2026'), 'Retirer')
    expect((await screen.findByText(/le retrait est peut-être fait/)).textContent).not.toMatch(/Failed to fetch|Rien n’a été retiré/)
    expect(faux.rpcs.map((r) => r.nom)).toEqual(['retirer_echeance_de_cotisation'])
  })
})
