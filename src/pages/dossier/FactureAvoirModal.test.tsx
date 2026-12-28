import { CABINET_DU_DOSSIER, quiCree } from '../../test/mentionsFigees'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SANS_ACOMPTE } from '../../lib/acomptesDesFactures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FactureAvoirModal from './FactureAvoirModal'
import { MENTIONS_VIDES, NON_BASCULE } from '../../test/factures'
import { ANNEES_ILLISIBLES, FRONTIERE_JUGEE_PAR_LA_BASE } from '../../lib/encaissementsFactures'
import { motsDuCabinet } from '../../lib/espaceVentes'
import {
  confirmationDeLaSource, phraseDeLAvoirDAvant, phraseDuReglageIllisible, reglageDesVentes, type ReglageDesVentes,
} from '../../lib/sourceDeLaVente'
import type { EspaceVentes } from '../../lib/espaceVentes'
import type { FactureEmise } from '../../lib/types'
import { LIBELLE_MOTIF_AVOIR } from '../../lib/droitsAcces'
import { PHRASE_DE_RETARD } from '../../lib/mentionsFacture'
import { MOTS_DES_REMISES } from '../../lib/remiseParLigne'

// L'ÉTAT D'AVANT L'ÉTAPE A7B, éprouvé tant que son code existe (CLAUDE.md, « Tests ») : le drapeau `MENTIONS_FIGEES_EXPORTEES`
// baissé, la fenêtre n'envoie ni ne lit rien de neuf. Ce que le drapeau levé change se joue dans
// FactureAvoirModalMentionsFigees.test.tsx.
vi.mock('../../lib/mentionsFigees', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/mentionsFigees')>()), MENTIONS_FIGEES_EXPORTEES: false,
}))
// La remise d'une ligne (RL3), baissée comme dans src/lib/remiseParLigne.ts : ses deux états se jouent (le dernier bloc).
const drapeauDesRemises = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/remiseParLigne', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/remiseParLigne')>()),
  get REMISES_DES_LIGNES_PREVUES() { return drapeauDesRemises.leve },
}))


// L'AVOIR S'ENREGISTRE D'UN SEUL TENANT PAR LA BASE (ligne 28.5, étape c ; migration mentions_de_la_facture).
//
// L'écran le faisait en trois allers-retours — un numéro de la série « A » consommé par
// `attribuer_numero_facture`, l'avoir inséré validé, puis ses lignes —, si bien qu'un échec au milieu
// laissait un numéro perdu ou un avoir sans lignes. Il passe désormais par `enregistrer_facture`, qui
// fait les trois dans une transaction et reprend de la facture d'origine ses parties : ce test vérifie
// qu'il n'écrit plus RIEN directement (le faux client refuse toute table autre que la lecture des
// lignes), et ce qu'il envoie.
//
// Le verrou d'exécution reste (CLAUDE.md, « un verrou d'exécution est un `useRef`, jamais un état
// React ») : un doublon serait un second avoir sur la même facture, et la base ne le refuse que s'il
// dépasse ce qui reste à créditer.
const faux = vi.hoisted(() => ({
  appelsRpc: [] as { nom: string; params: Record<string, unknown> }[],
  // La promesse du premier appel reste EN ATTENTE : c'est la fenêtre réelle pendant laquelle un clic
  // surnuméraire arrive. La résoudre tout de suite supprimerait la fenêtre que le verrou ferme.
  resoudreRpc: null as null | ((v: unknown) => void),
  // Mise à true, la lecture des lignes de la facture d'origine ÉCHOUE — ce qui n'est pas la même
  // chose que « cette facture n'a pas de lignes », et c'est tout l'objet du dernier bloc de tests.
  lectureLignesRefusee: false,
  lignes: [] as { designation: string; quantite: number; prix_unitaire_ht: number; taux_tva: number }[],
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'facture_lignes') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                then: (resolve: (v: unknown) => void) =>
                  Promise.resolve(faux.lectureLignesRefusee
                    ? { data: null, error: { message: 'JWT expired' } }
                    : { data: faux.lignes, error: null },
                  ).then(resolve),
              }),
            }),
          }),
        }
      }
      // Volontairement bruyant : l'avoir ne s'écrit plus que par la fonction de la base.
      throw new Error(`Table non attendue dans ce test : ${table}`)
    },
    rpc: (nom: string, params: Record<string, unknown>) => {
      faux.appelsRpc.push({ nom, params })
      return new Promise((resolve) => { faux.resoudreRpc = resolve })
    },
  },
}))

// La lecture de ce que l'avoir d'une facture reprise demande : illisible, sous un motif de la base (PRAT-Q1, suite) ; elle ne se
// lit que pour une facture reprise.
vi.mock('../../lib/avoirDUneFactureRepriseLecture', () => ({
  lireCeQueLAvoirDUneRepriseDemande: async (_dossierId: string, factureId: string) =>
    ({ etat: 'illisible', factureId, motif: 'motif de la base' }),
}))

const factureOrigine: FactureEmise = {
  id: 'f1',
  dossier_id: 'd1',
  numero: 'F2026-0001',
  statut: 'validee',
  type: 'facture',
  facture_origine_id: null,
  date_emission: '2026-09-01',
  date_echeance: null,
  tiers_nom: 'Client Test',
  tiers_adresse: null,
  tiers_siret: null,
  montant_ht: 100,
  montant_tva: 20,
  montant_ttc: 120,
  mentions_legales: 'Mentions de la facture',
  notes: null,
  emetteur_nom: 'Cabinet Test',
  emetteur_siret: null,
  emetteur_adresse: null,
  superpdp_invoice_id: null,
  superpdp_dernier_statut: null,
  tiers_email: null,
  created_by: null,
  valide_par: null,
  created_at: '2026-09-01T00:00:00Z',
  validated_at: '2026-09-01T00:00:00Z',
  source_de_la_vente: false,
  acompte: false,
  date_versement_acompte: null,
  ...MENTIONS_VIDES,
}

const UNE_LIGNE = [{ designation: 'Consultation', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }]

async function monter(
  { credite = 0, lignes = UNE_LIGNE, origine = factureOrigine, reglage = NON_BASCULE, espace = 'cabinet', onCreated = () => {} }:
    { credite?: number | null; lignes?: typeof UNE_LIGNE; origine?: FactureEmise; reglage?: ReglageDesVentes; espace?: EspaceVentes;
      onCreated?: () => void | Promise<unknown> } = {},
) {
  faux.appelsRpc = []
  faux.resoudreRpc = null
  faux.lectureLignesRefusee = false
  faux.lignes = lignes
  render(
    <FactureAvoirModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]}
      {...quiCree(espace)} dossierId="d1" factureOrigine={origine} credite={credite} reglageDesVentes={reglage} onClose={() => {}} onCreated={onCreated}
    />,
  )
  // Les lignes se chargent de façon asynchrone (useEffect) avant que le bouton ne devienne utile —
  // affichées dans des `<input>`, donc `findByDisplayValue` et non `findByText`.
  await screen.findByDisplayValue(lignes[0].designation)
  return screen.getByRole('button', { name: "Valider l'avoir" }) as HTMLButtonElement
}

describe('FactureAvoirModal — l’avoir passe par la base, d’un seul tenant', () => {
  it('envoie l’avoir validé, ses montants et ses lignes négatifs, et rien d’autre', async () => {
    const bouton = await monter()
    fireEvent.change(document.querySelector('#avoir-date')!, { target: { value: '2026-10-07' } })
    fireEvent.change(document.querySelector('#avoir-motif')!, { target: { value: '  Remise accordée ' } })
    await act(async () => { bouton.click() })

    expect(faux.appelsRpc).toHaveLength(1)
    expect(faux.appelsRpc[0]).toEqual({
      nom: 'enregistrer_facture',
      params: {
        p_dossier_id: 'd1',
        p_facture_id: null,
        p_facture: {
          type: 'avoir', facture_origine_id: 'f1', date_emission: '2026-10-07',
          notes: 'Remise accordée', mentions_legales: 'Mentions de la facture',
          montant_ht: -100, montant_tva: -20, montant_ttc: -120,
        },
        p_lignes: [{ designation: 'Consultation', quantite: -1, prix_unitaire_ht: 100, taux_tva: 20 }],
        p_valider: true,
      },
    })
  })

  // L'EN-TÊTE EST LE TOTAL DES LIGNES QUI PARTENT. Il comptait toutes les lignes affichées, dont celle
  // dont on a effacé la désignation : l'avoir aurait crédité 220 € en en-tête pour 120 € de lignes. Une
  // ligne écartée en mettant sa quantité à zéro ne le montrerait pas — elle ne pèse rien dans un total.
  it('ne compte pas dans ses totaux une ligne qu’il ne crédite pas, et le dit', async () => {
    const bouton = await monter({
      lignes: [
        { designation: 'Consultation', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 },
        { designation: 'Déplacement', quantite: 1, prix_unitaire_ht: 100, taux_tva: 0 },
      ],
      origine: { ...factureOrigine, montant_ht: 200, montant_tva: 20, montant_ttc: 220 },
    })
    expect(screen.queryByText(/n’est pas créditée/)).toBeNull()
    fireEvent.change(document.querySelectorAll('tbody tr')[1].querySelector('input')!, { target: { value: '' } })
    expect(screen.getByText(/Une ligne n’est pas créditée/)).toBeTruthy()
    // Le total AFFICHÉ aussi : l'opérateur valide ce qu'il lit.
    const totalAffiche = screen.getByText('Total TTC crédité').parentElement!.querySelector('strong')!.textContent
    expect(totalAffiche).toMatch(/^120,00\s€$/)

    await act(async () => { bouton.click() })
    const params = faux.appelsRpc[0].params as { p_facture: Record<string, unknown>; p_lignes: unknown[] }
    expect(params.p_facture).toMatchObject({ montant_ht: -100, montant_tva: -20, montant_ttc: -120 })
    expect(params.p_lignes).toEqual([{ designation: 'Consultation', quantite: -1, prix_unitaire_ht: 100, taux_tva: 20 }])
  })
})

describe('FactureAvoirModal — le mandat de facturation (OEC9-Q4 (C))', () => {
  it('le cabinet sans lettre qui porte le mandat : l’avis sous la date, à ses mots, et l’avoir reste offert', async () => {
    faux.lignes = UNE_LIGNE
    faux.lectureLignesRefusee = false
    render(
      <FactureAvoirModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]}
        espace="cabinet" mandataire={CABINET_DU_DOSSIER} missionsDuDossier={{ etat: 'lue', dossierClientId: 'd1', lettres: [] }}
        dossierId="d1" factureOrigine={factureOrigine} credite={0} reglageDesVentes={NON_BASCULE} onClose={() => {}} onCreated={() => {}}
      />,
    )
    await screen.findByDisplayValue(UNE_LIGNE[0].designation)
    const avis = document.querySelector('[data-avis="mandat-de-facturation"]')
    expect(avis?.textContent).toMatch(/Facturation au nom et pour le compte du client.*L’avoir se valide quand même\.$/)
    expect(screen.getByRole('button', { name: "Valider l'avoir" })).toBeTruthy()
  })

  it('au client : aucun avis du mandat', async () => {
    await monter({ espace: 'client' })
    expect(document.querySelector('[data-avis="mandat-de-facturation"]')).toBeNull()
  })
})

// mes-ventes#1 (relecture du 26/12/2026) : la fenêtre disait « série "A" » au cabinet, qui numérote ses avoirs en MA<année>-.
describe('FactureAvoirModal — la série de l’avoir, selon qui le valide', () => {
  it('au cabinet mandataire, MA<année>- ; au client, A<année>-', async () => {
    await monter()
    expect(document.body.textContent).toContain('(sa propre série, MA<année>- sauf modèle de numérotation posé, indépendante des factures)')
    expect(document.body.textContent).not.toContain('série "A"')
    cleanup()
    await monter({ espace: 'client' })
    expect(document.body.textContent).toContain('(sa propre série, A<année>- sauf modèle de numérotation posé, indépendante des factures)')
  })
})

describe('FactureAvoirModal — ce que la base refuserait se dit avant le clic', () => {
  it('une facture déjà créditée en entier refuse l’avoir, sans rien envoyer', async () => {
    const bouton = await monter({ credite: 120 })
    expect(screen.getByText(/D'autres avoirs ont déjà crédité 120,00/)).toBeTruthy()
    expect(screen.getByText(/Cet avoir créditerait 120,00\s€ : la facture F2026-0001 n'a plus que 0,00\s€ à créditer\./)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.appelsRpc).toHaveLength(0)
  })

  it('une facture créditée en partie laisse créditer ce qui reste, et pas plus', async () => {
    const bouton = await monter({ credite: 40 })
    expect(screen.getByText(/il en reste\s+80,00/)).toBeTruthy()
    expect(bouton.disabled).toBe(true)

    // 100 € HT à 20 % font 120 € ; 66,67 € HT en font 80 € — exactement ce qui reste.
    fireEvent.change(screen.getByRole('textbox', { name: 'Prix unitaire HT, ligne 1' }), { target: { value: '66.67' } })
    expect(screen.queryByText(/Cet avoir créditerait/)).toBeNull()
    expect(bouton.disabled).toBe(false)
    await act(async () => { bouton.click() })
    expect(faux.appelsRpc).toHaveLength(1)
  })

  it('un avoir daté avant sa facture est refusé', async () => {
    const bouton = await monter()
    fireEvent.change(document.querySelector('#avoir-date')!, { target: { value: '2026-08-31' } })
    expect(screen.getByText("Un avoir ne précède pas la facture qu'il corrige (émise le 01/09/2026).")).toBeTruthy()
    expect(bouton.disabled).toBe(true)
  })

  it('sans ligne créditée, l’avoir est refusé', async () => {
    const bouton = await monter()
    fireEvent.change(screen.getByRole('textbox', { name: 'Quantité, ligne 1' }), { target: { value: '0' } })
    expect(screen.getByText('Au moins une ligne avec une quantité doit rester à créditer.')).toBeTruthy()
    expect(bouton.disabled).toBe(true)
  })

  // LISTE LUE EN PARTIE : on ne sait pas ce que les autres avoirs ont crédité. L'écran le dit et laisse
  // la base juger — un plafond calculé sur une liste incomplète refuserait ou laisserait passer à tort.
  it('quand ce qui a été crédité n’est pas connu, il le dit et laisse la base juger', async () => {
    const bouton = await monter({ credite: null })
    expect(screen.getByText(/n'a pas été lue en entier/)).toBeTruthy()
    expect(bouton.disabled).toBe(false)
    await act(async () => { bouton.click() })
    expect(faux.appelsRpc).toHaveLength(1)
  })

  // LE GARDE SYMÉTRIQUE : sans lui, « l'écran refuse » serait satisfait par un écran qui refuse toujours.
  it('une facture que rien n’a créditée se crédite sans mise en garde', async () => {
    const bouton = await monter()
    expect(screen.queryByText(/D'autres avoirs/)).toBeNull()
    expect(screen.queryByText(/lue en entier/)).toBeNull()
    expect(bouton.disabled).toBe(false)
  })
})

describe('FactureAvoirModal — le verrou de création d’un avoir', () => {
  it("n'envoie qu'un seul avoir quand on clique deux fois de suite", async () => {
    const bouton = await monter()

    // LES DEUX CLICS DANS LE MÊME `act` : deux `fireEvent.click`/`.click()` successifs ouvrent
    // chacun leur `act`, qui rend le composant en sortant — le second tomberait sur un bouton déjà
    // re-rendu avec `saving` à jour, et le test resterait vert avec le défaut réinstallé (CLAUDE.md).
    await act(async () => { bouton.click(); bouton.click() })

    expect(faux.appelsRpc).toHaveLength(1)
  })

  // IL FAUT TROIS CLICS pour distinguer un verrou posé avant le `try` d'un verrou posé dedans : si
  // la vérification/pose du verrou vivait DANS le `try`, le `return` du deuxième clic sortirait par
  // le `finally`, qui relâcherait le verrou du PREMIER — encore en cours — et le troisième clic
  // repartirait pour un second avoir (CLAUDE.md, motif déjà vu sur FichePiece.save et consorts).
  it('un troisième clic n’envoie pas de second avoir', async () => {
    const bouton = await monter()
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.appelsRpc).toHaveLength(1)
  })

  it('relâche le verrou sur un échec, pour laisser réessayer', async () => {
    const bouton = await monter()
    await act(async () => { bouton.click() })
    expect(faux.appelsRpc).toHaveLength(1)

    // La base refuse : `enregistrerFacture` lève, `valider` l'attrape et son `finally` doit relâcher
    // le verrou — sinon la modale resterait bloquée jusqu'à sa réouverture.
    await act(async () => { faux.resoudreRpc?.({ data: null, error: { message: 'Facture d’origine introuvable dans ce dossier.' } }) })
    expect(screen.getByText(/Facture d’origine introuvable/)).toBeTruthy()

    await act(async () => { screen.getByRole('button', { name: "Valider l'avoir" }).click() })
    expect(faux.appelsRpc).toHaveLength(2)
  })
})

// UNE LECTURE REFUSÉE N'EST PAS « RIEN À CRÉDITER » (22/09/2026).
//
// L'erreur de cette lecture était jetée : `lignes` restait vide, et cet écran n'ayant aucun bouton
// « + Ligne », le tableau s'affichait vide SOUS un paragraphe qui annonce « les lignes ci-dessous
// sont pré-remplies pour un avoir total ». « Valider l'avoir » répondait alors « Au moins une ligne
// avec une quantité doit rester à créditer » — un reproche à l'opérateur pour une panne de lecture.
//
// Aucun test de `src/lib` ne peut le voir : il n'y a pas de calcul ici, seulement un écran qui
// affirme ou n'affirme pas.
describe('FactureAvoirModal — une lecture refusée ne passe pas pour « rien à créditer »', () => {
  it('dit qu’on n’a pas lu, et ne propose pas de valider', async () => {
    faux.appelsRpc = []
    faux.lectureLignesRefusee = true
    render(
      <FactureAvoirModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]} {...quiCree('cabinet')} dossierId="d1" factureOrigine={factureOrigine} credite={0} reglageDesVentes={NON_BASCULE} onClose={() => {}} onCreated={() => {}} />,
    )
    // La phrase d'abord, le message de la base entre parenthèses : il ne la remplace plus (PRAT3-Q1).
    expect(await screen.findByText(/^Les lignes de la facture d'origine n'ont pas pu être lues \(JWT expired\)\. Un avoir ne peut pas/)).toBeTruthy()
    expect(screen.getByText(/on ne l'a pas lue/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: "Valider l'avoir" })).toBeNull()
    expect(faux.appelsRpc).toHaveLength(0)
  })

  it('au client, la phrase seule, le message de la base en infobulle (PRAT-Q1, PRAT3-Q1)', async () => {
    faux.appelsRpc = []
    faux.lectureLignesRefusee = true
    render(
      <FactureAvoirModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]} {...quiCree('client')} dossierId="d1" factureOrigine={factureOrigine} credite={0} reglageDesVentes={NON_BASCULE} onClose={() => {}} onCreated={() => {}} />,
    )
    const phrase = await screen.findByText(/^Les lignes de la facture d'origine n'ont pas pu être lues\. Un avoir ne peut pas/)
    expect(phrase.getAttribute('title')).toBe('JWT expired')
    expect(document.body.textContent).not.toContain('JWT expired')
    expect(screen.queryByRole('button', { name: "Valider l'avoir" })).toBeNull()
  })

  // LE GARDE SYMÉTRIQUE, sans lequel « l'écran refuse de valider » serait satisfait par un écran qui
  // ne valide JAMAIS — et les trois tests du verrou ci-dessus passeraient encore, puisqu'ils
  // comptent des appels et non des boutons.
  it('mais laisse valider quand la lecture a réussi', async () => {
    const bouton = await monter()
    expect(bouton).toBeTruthy()
    expect(screen.queryByText(/on ne l'a pas lue/)).toBeNull()
  })
})

// LE MOTIF D'UN AVOIR N'EST PLUS UNE NOTE INTERNE (espace client, étape P2) : il est rangé dans les notes de l'avoir
// (`creerAvoir`), que lit le client qui porte la case « Ventes » dès la migration ventes_du_client. Le libellé le dit
// au-dessus du champ, condition du cabinet à son accord du 10/10/2026.
describe('FactureAvoirModal — le motif se dit lu par le client qui porte la case « Ventes »', () => {
  it('le libellé du champ le dit, au-dessus du champ, et le motif part dans les notes de l’avoir', async () => {
    const bouton = await monter()
    const champ = screen.getByLabelText(LIBELLE_MOTIF_AVOIR) as HTMLInputElement
    expect(champ.id).toBe('avoir-motif')
    const libelle = document.querySelector('label[for="avoir-motif"]') as HTMLLabelElement
    expect(libelle.textContent).toBe(LIBELLE_MOTIF_AVOIR)
    expect(libelle.compareDocumentPosition(champ) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryAllByLabelText(/interne/i)).toEqual([])
    fireEvent.change(champ, { target: { value: 'Erreur de quantité' } })
    await act(async () => { bouton.click() })
    expect((faux.appelsRpc[0].params as { p_facture: Record<string, unknown> }).p_facture).toMatchObject({ notes: 'Erreur de quantité' })
  })
})

// L'AVOIR D'UN DOSSIER BASCULÉ (chantier EC-Q3, étape VF8c). Un avoir prend la source de la facture qu'il corrige : celui d'une
// facture d'avant la bascule n'est pas source, rien ne le refuse et l'écran le dit ; celui d'une facture source ne se valide
// pas au-delà de la frontière d'un exercice validé (au cabinet ; chez le client, la base la juge) et se confirme.
describe('FactureAvoirModal — l’avoir d’un dossier basculé', () => {
  const BASCULE = reglageDesVentes({ ventes_par_les_factures: true, mode_comptable: 'tresorerie' }, [2026])
  const BASCULE_CLIENT = reglageDesVentes({ ventes_par_les_factures: true, mode_comptable: 'tresorerie' }, ANNEES_ILLISIBLES)
  const SOURCE: FactureEmise = { ...factureOrigine, source_de_la_vente: true, nature_operation: 'services' }
  // « Aujourd'hui » : cet avoir est daté de fin 2026 et de janvier 2027, et la validation refuse une date à venir (rang 17 de la
  // garde, dit avant le clic) : le jour de Paris est posé APRÈS ces dates. Seule `Date` est figée.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-02-01T10:00:00Z'))
  })
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

  for (const espace of ['cabinet', 'client'] as const) {
    it(`${espace} : l’avoir d’une facture d’avant la bascule se valide comme hier, sans confirmation, et l’écran le dit`, async () => {
      const confirmer = vi.spyOn(window, 'confirm')
      const bouton = await monter({ espace, reglage: espace === 'client' ? BASCULE_CLIENT : BASCULE })
      screen.getByText(phraseDeLAvoirDAvant(espace))
      expect(bouton.disabled).toBe(false)
      await act(async () => { bouton.click() })
      expect(confirmer).not.toHaveBeenCalled()
      expect(faux.appelsRpc).toHaveLength(1)
    })
  }

  it('cabinet : l’avoir d’une facture source, daté dans un exercice validé, est refusé avant le clic sous la phrase de la base', async () => {
    const bouton = await monter({ reglage: BASCULE, origine: SOURCE })
    fireEvent.change(document.querySelector('#avoir-date')!, { target: { value: '2026-12-31' } })
    screen.getByText("L'exercice 2026 est validé : une facture source de sa vente, ou son avoir, ne s'y valide plus.")
    expect(bouton.disabled).toBe(true)
    fireEvent.change(document.querySelector('#avoir-date')!, { target: { value: '2027-01-04' } })
    expect(screen.queryByText(/ne s'y valide plus/)).toBeNull()
    expect(bouton.disabled).toBe(false)
  })

  it('l’avoir d’une facture source se confirme : refusé, rien ne part ; le client, tutoyé, la frontière jugée par la base', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const bouton = await monter({ espace: 'client', reglage: BASCULE_CLIENT, origine: SOURCE })
    screen.getByText(FRONTIERE_JUGEE_PAR_LA_BASE)
    await act(async () => { bouton.click() })
    const phrase = confirmer.mock.calls[0][0] as string
    // FACT-CONFIRM-Q1 (A) : la tête nomme l'avoir, son client, son total TTC et sa date.
    expect(phrase).toMatch(/^Avoir à .+, .+ TTC, daté du \d{2}\/\d{2}\/\d{4}\.\n\n/)
    expect(phrase.slice(phrase.indexOf('\n\n') + 2)).toBe(`${confirmationDeLaSource('client', 'avoir', null)}\n\nLe valider ?`)
    expect(motsDuCabinet(phrase)).toEqual([])
    expect(faux.appelsRpc).toHaveLength(0)
    confirmer.mockReturnValue(true)
    await act(async () => { bouton.click() })
    expect(faux.appelsRpc).toHaveLength(1)
  })

  it('le réglage illisible : la phrase, aucune validation', async () => {
    const bouton = await monter({ reglage: reglageDesVentes(null, [2026]) })
    screen.getByText(phraseDuReglageIllisible('cabinet', 'rien n’en a été lu'))
    expect(bouton.disabled).toBe(true)
  })
})

// FACT-Q4 (A), réponse du cabinet du 27/11/2026 : l'avoir d'un particulier propose la mention de sa facture sans la phrase des
// pénalités et de l'indemnité de 40 € (la règle de FACT-Q1) ; elle reste modifiable ; un professionnel garde la mention telle quelle.
describe('FactureAvoirModal — la mention proposée à l’avoir d’un particulier (FACT-Q4)', () => {
  const AVEC_LA_PHRASE = `Paiement à réception.\n${PHRASE_DE_RETARD}`
  const champ = () => document.querySelector('#avoir-mentions') as HTMLTextAreaElement

  for (const espace of ['cabinet', 'client'] as const) {
    it(`${espace} : un particulier, sans la phrase ; la mention se modifie et part telle que saisie`, async () => {
      const bouton = await monter({ espace, origine: { ...factureOrigine, type_client: 'non_assujetti', mentions_legales: AVEC_LA_PHRASE } })
      expect(champ().value).toBe('Paiement à réception.')
      fireEvent.change(document.querySelector('#avoir-motif')!, { target: { value: 'Remise accordée' } })
      fireEvent.change(champ(), { target: { value: `Paiement à réception.\nMerci.` } })
      await act(async () => { bouton.click() })
      expect(faux.appelsRpc).toHaveLength(1)
      expect((faux.appelsRpc[0].params.p_facture as { mentions_legales: string }).mentions_legales).toBe('Paiement à réception.\nMerci.')
    })
  }

  it('un professionnel : la mention de la facture, inchangée', async () => {
    await monter({ origine: { ...factureOrigine, type_client: 'assujetti', mentions_legales: AVEC_LA_PHRASE } })
    expect(champ().value).toBe(AVEC_LA_PHRASE)
  })

  it('une facture d’avant, sans type de client, garde aussi sa phrase', async () => {
    await monter({ origine: { ...factureOrigine, type_client: null, mentions_legales: AVEC_LA_PHRASE } })
    expect(champ().value).toBe(AVEC_LA_PHRASE)
  })
})

// PRAT-Q1 (A), suite : la retenue de l'avoir d'une facture reprise dont la lecture est illisible — au client, le motif de la base
// sort de la phrase pour l'infobulle ; au cabinet, la phrase entière, comme hier.
describe('la retenue de l’avoir d’une facture reprise illisible, dite à chaque espace', () => {
  it.each([
    ['cabinet', true],
    ['client', false],
  ] as const)('%s : la phrase, le motif dedans au cabinet seul, en infobulle au client', async (espace, motifDansLaPhrase) => {
    const bouton = await monter({ espace, origine: { ...factureOrigine, statut: 'importee' as FactureEmise['statut'], numero: 'ANC-0042' } })
    const retenue = await screen.findByText(/ce que son avoir demande n’a pas pu être lu/)
    expect((retenue.textContent ?? '').includes('motif de la base')).toBe(motifDansLaPhrase)
    if (espace === 'client') expect(retenue.getAttribute('title')).toBe('motif de la base')
    else expect(retenue.getAttribute('title')).toBeNull()
    expect(bouton.disabled).toBe(true)
  })
})

// LA REMISE D'UNE LIGNE REPRISE PAR L'AVOIR (RL-Q4 (A)) : entière quand la ligne l'est, au prorata d'une quantité créditée en
// partie, montrée et modifiable ; le drapeau baissé, rien ne la lit ni ne la renvoie.
describe('FactureAvoirModal — la remise d’une ligne reprise (RL3)', () => {
  const REMISEE = [{ designation: 'Séance', quantite: 3, prix_unitaire_ht: 60, taux_tva: 20, remise_centimes: 1500, remise_motif: 'Fidélité' }]
  const origine = { ...factureOrigine, montant_ht: 165, montant_tva: 33, montant_ttc: 198 }
  afterEach(() => { drapeauDesRemises.leve = false })

  it('baissé : aucune colonne, et la ligne part sans clé de remise, comme hier', async () => {
    // La base d'aujourd'hui n'a pas la colonne : la remise n'est ni lue ni comptée, l'avoir crédite le brut, comme hier.
    const bouton = await monter({ lignes: REMISEE, origine: { ...factureOrigine, montant_ht: 180, montant_tva: 36, montant_ttc: 216 } })
    expect(screen.queryByText('Remise reprise')).toBeNull()
    fireEvent.change(document.querySelector('#avoir-motif')!, { target: { value: 'Annulation' } })
    await act(async () => { bouton.click() })
    const params = faux.appelsRpc[0].params as { p_lignes: unknown[] }
    expect(params.p_lignes).toEqual([{ designation: 'Séance', quantite: -3, prix_unitaire_ht: 60, taux_tva: 20 }])
  })

  it('levé : la remise reprise entière, puis au prorata d’une quantité créditée en partie, et les totaux nets', async () => {
    drapeauDesRemises.leve = true
    const bouton = await monter({ lignes: REMISEE, origine })
    expect(screen.getByText('Remise reprise')).toBeTruthy()
    const montant = screen.getByLabelText('Remise reprise en euros, ligne 1') as HTMLInputElement
    expect(montant.value).toBe('15,00')
    fireEvent.change(document.querySelectorAll('tbody tr')[0].querySelectorAll('input')[1], { target: { value: '1' } })
    // 15,00 € × 1/3 : 5,00 €.
    expect(montant.value).toBe('5,00')
    fireEvent.change(document.querySelector('#avoir-motif')!, { target: { value: 'Une séance annulée' } })
    await act(async () => { bouton.click() })
    const params = faux.appelsRpc[0].params as { p_facture: Record<string, unknown>; p_lignes: unknown[] }
    expect(params.p_lignes).toEqual([
      { designation: 'Séance', quantite: -1, prix_unitaire_ht: 60, taux_tva: 20, remise_centimes: 500, remise_motif: 'Fidélité' },
    ])
    // 60,00 − 5,00 = 55,00 € HT ; TVA 11,00 € ; en négatif.
    expect(params.p_facture).toMatchObject({ montant_ht: -55, montant_tva: -11, montant_ttc: -66 })
  })

  // avoir#1 et facture-calcul#1 (relecture du 26/12/2026) : le refus d'une remise reprise nommait la ligne par son rang parmi
  // celles qui partent ; une ligne écartée avant elle (quantité 0) la faisait dire « Ligne 1 » de la ligne affichée en 2.
  it('le refus d’une remise reprise nomme la ligne affichée, même quand une ligne écartée la précède', async () => {
    drapeauDesRemises.leve = true
    const DEUX = [
      { designation: 'Frais', quantite: 1, prix_unitaire_ht: 10, taux_tva: 20 },
      { ...REMISEE[0] },
    ]
    await monter({ lignes: DEUX, origine: { ...origine, montant_ht: 175, montant_tva: 35, montant_ttc: 210 } })
    const champs = document.querySelectorAll('tbody tr')[0].querySelectorAll('input')
    fireEvent.change(champs[1], { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Motif de la remise, ligne 2'), { target: { value: '' } })
    expect(document.body.textContent).toContain(MOTS_DES_REMISES.ensemble(2))
    expect(document.body.textContent).not.toContain(MOTS_DES_REMISES.ensemble(1))
  })

  // avoir#2 : trois avoirs d'une séance chacun, sur une facture de trois séances remisée de 10,00 € (taux 0 %) — la remise au
  // prorata, 3,33 €, laisse au dernier un centime de trop, et le refus du plafond ne disait pas pourquoi.
  it('le dernier de plusieurs avoirs partiels : le refus du plafond dit l’arrondi de la remise proposée', async () => {
    drapeauDesRemises.leve = true
    const SANS_TVA = [{ designation: 'Séance', quantite: 3, prix_unitaire_ht: 60, taux_tva: 0, remise_centimes: 1000, remise_motif: 'Fidélité' }]
    await monter({ lignes: SANS_TVA, credite: 113.34, origine: { ...factureOrigine, montant_ht: 170, montant_tva: 0, montant_ttc: 170 } })
    fireEvent.change(document.querySelectorAll('tbody tr')[0].querySelectorAll('input')[1], { target: { value: '1' } })
    expect((screen.getByLabelText('Remise reprise en euros, ligne 1') as HTMLInputElement).value).toBe('3,33')
    const texte = (document.body.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
    expect(texte).toContain('Cet avoir créditerait 56,67 €')
    expect(texte).toContain('La remise reprise proposée au prorata (ligne 1) est arrondie au centime')
    // Retouchée à 3,34 €, l'avoir solde la facture : plus de refus.
    fireEvent.change(screen.getByLabelText('Remise reprise en euros, ligne 1'), { target: { value: '3,34' } })
    expect(document.body.textContent).not.toContain('Cet avoir créditerait')
  })

  // avoir#3 : une remise au prorata qui s'arrondit à 0,00 € était refusée par l'écran lui-même (« un centime au moins »).
  it('une remise au prorata qui s’arrondit à zéro : la ligne part sans remise, et l’écran le dit', async () => {
    drapeauDesRemises.leve = true
    const PETITE = [{ designation: 'Séance', quantite: 300, prix_unitaire_ht: 1, taux_tva: 0, remise_centimes: 1, remise_motif: 'Arrondi' }]
    const bouton = await monter({ lignes: PETITE, origine: { ...factureOrigine, montant_ht: 299.99, montant_tva: 0, montant_ttc: 299.99 } })
    fireEvent.change(document.querySelectorAll('tbody tr')[0].querySelectorAll('input')[1], { target: { value: '1' } })
    expect(document.body.textContent).not.toContain(MOTS_DES_REMISES.montant(1))
    expect((document.body.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')).toContain('La remise au prorata s’arrondit à 0,00 € : la ligne part sans remise.')
    // La quantité rendue : la remise et le motif de la facture reviennent.
    fireEvent.change(document.querySelectorAll('tbody tr')[0].querySelectorAll('input')[1], { target: { value: '300' } })
    expect((screen.getByLabelText('Remise reprise en euros, ligne 1') as HTMLInputElement).value).toBe('0,01')
    expect((screen.getByLabelText('Motif de la remise, ligne 1') as HTMLInputElement).value).toBe('Arrondi')
    fireEvent.change(document.querySelectorAll('tbody tr')[0].querySelectorAll('input')[1], { target: { value: '1' } })
    fireEvent.change(document.querySelector('#avoir-motif')!, { target: { value: 'Une séance' } })
    await act(async () => { bouton.click() })
    const params = faux.appelsRpc[0].params as { p_lignes: unknown[] }
    expect(params.p_lignes).toEqual([{ designation: 'Séance', quantite: -1, prix_unitaire_ht: 1, taux_tva: 0 }])
  })
})

// RELECTURE ADVERSE DU 12/12/2026 : la réponse d'`enregistrer_facture` perdue (« Load failed » au téléphone, « Failed to fetch »
// ailleurs). La base a peut-être créé l'avoir sous son numéro : la fenêtre recopiait la phrase commune de la coupure, ne relisait
// pas la liste, et offrait encore « Valider l'avoir » — un second clic créait un second avoir sur la même facture (la base ne le
// refuse que s'il dépasse ce qui reste à créditer). Elle dit l'avoir peut-être créé, aux mots de l'espace, relit la liste avant de
// relâcher son verrou, et retient le geste. Un refus rendu reste dit comme avant, le geste offert.
describe('FactureAvoirModal — une réponse perdue', () => {
  for (const espace of ['cabinet', 'client'] as const) {
    it(`${espace} : l’avoir dit peut-être créé, la liste relue, « Valider l’avoir » retenu`, async () => {
      const relectures: string[] = []
      const bouton = await monter({ espace, onCreated: () => { relectures.push('liste') } })
      await act(async () => { bouton.click() })
      await act(async () => { faux.resoudreRpc!({ data: null, error: { message: 'TypeError: Load failed' } }) })
      const dit = document.querySelector('.error-text')?.textContent ?? ''
      expect(dit).toContain(espace === 'cabinet' ? 'l’avoir est peut-être créé' : 'ton avoir est peut-être créé')
      expect(dit).not.toMatch(/Load failed/)
      expect(relectures).toEqual(['liste'])
      expect(bouton.disabled).toBe(true)
      await act(async () => { bouton.click() })
      expect(faux.appelsRpc).toHaveLength(1)
    })
  }

  it('un refus rendu : dit comme avant, rien relu, le geste reste offert', async () => {
    const relectures: string[] = []
    const bouton = await monter({ onCreated: () => { relectures.push('liste') } })
    await act(async () => { bouton.click() })
    await act(async () => { faux.resoudreRpc!({ data: null, error: { message: 'Cet avoir dépasse ce qui reste à créditer.' } }) })
    expect(document.querySelector('.error-text')?.textContent).toBe('Cet avoir dépasse ce qui reste à créditer.')
    expect(relectures).toEqual([])
    expect(bouton.disabled).toBe(false)
  })
})
