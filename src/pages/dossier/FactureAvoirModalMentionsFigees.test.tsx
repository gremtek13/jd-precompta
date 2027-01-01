import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SANS_ACOMPTE } from '../../lib/acomptesDesFactures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FactureAvoirModal from './FactureAvoirModal'
import { NON_BASCULE } from '../../test/factures'
import { versionParametres } from '../../test/parametresFacturation'
import { BIC_ESSAI, CABINET_DU_DOSSIER, IBAN_ESSAI, factureFigee, identiteDuDossier, quiCree } from '../../test/mentionsFigees'
import { REFUS_DE_LA_VALIDATION_FIGEE } from '../../lib/mentionsFigees'
import { REFUS_DE_LA_VALIDATION } from '../../lib/validationDeLaFacture'
import {
  RETENUE_EN_LECTURE, RETENUE_MANDATAIRE_EN_LECTURE, RETENUE_MANDATAIRE_VIDE, retenueMandataireIllisible, type LectureDuMandataire,
} from '../../lib/mentionsFigeesVue'
import { MODELE_IBAN_DANS_UN_TEXTE } from '../../lib/parametresFacturation'
import { motsDuCabinet, type EspaceVentes } from '../../lib/espaceVentes'
import type { FactureEmise } from '../../lib/types'
import { MENTIONS_DES_REGIMES, REFUS_DE_LA_MENTION_DU_DOSSIER } from '../../lib/factureInternationale'
import { MENTION_FRANCHISE } from '../../lib/statutTva'

// LA FACTURE FIGE SES MENTIONS, À L'ÉCRAN — L'AVOIR (étape A7b), créé validé, drapeau `MENTIONS_FIGEES_EXPORTEES` LEVÉ (l'état
// d'avant : FactureAvoirModal.test.tsx). Ce que ces cas gardent : ses lignes reprennent l'unité, la référence et la nature des
// lignes qu'elles créditent ; un IBAN dans sa mention légale se dit avant le clic ; il attend ce que sa validation lit — le
// dossier, ses paramètres, et les contacts quand sa facture vient d'un contact — ; il reprend l'identité de sa facture figée
// et n'est jugé ni sur l'émetteur ni sur la forme ; sa confirmation NOMME ce qu'il figera et imprimera. Données FICTIVES.

// Le drapeau de la facture internationale (e7a, préparée), joué par un accesseur : baissé pour tous les cas d'hier, levé
// dans ceux de prep-e7a#1 seulement.
const drapeauInternational = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/factureInternationale', async (original) => {
  const vrai = await original<typeof import('../../lib/factureInternationale')>()
  return { ...vrai, get FACTURE_INTERNATIONALE_EXPORTEE() { return drapeauInternational.leve } }
})

const faux = vi.hoisted(() => ({
  identite: null as Record<string, unknown> | null,
  versions: [] as Record<string, unknown>[],
  contacts: [] as Record<string, unknown>[],
  lignes: [] as Record<string, unknown>[],
  rpcs: [] as { nom: string; params: Record<string, unknown> }[],
  retenirDossier: false,
  dossierEnAttente: [] as (() => void)[],
  tables: [] as string[],
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq } = await import('../../test/filtresPostgrest')
  return {
    supabase: {
      rpc: async (nom: string, params: Record<string, unknown>) => {
        faux.rpcs.push({ nom, params })
        return { data: [{ facture_id: 'av1', numero: 'A2027-0001' }], error: null }
      },
      from: (table: string) => {
        faux.tables.push(table)
        const predicats: ((l: Record<string, unknown>) => boolean)[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const source = () => {
          switch (table) {
            case 'parametres_facturation': return faux.versions
            case 'contacts': return faux.contacts
            case 'facture_lignes': return faux.lignes
            default: throw new Error(`Table non attendue dans ce test : ${table}`)
          }
        }
        const c: Record<string, unknown> = {}
        Object.assign(c, {
          select: () => c,
          eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return c },
          order: () => c,
          range: (d: number, f: number) => { debut = d; fin = f; return c },
          maybeSingle: async () => {
            if (faux.retenirDossier) await new Promise<void>((r) => { faux.dossierEnAttente.push(r) })
            return { data: faux.identite ? filtrer([faux.identite], predicats)[0] ?? null : null, error: null }
          },
          then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => Promise.resolve().then(() => {
            const toutes = filtrer(source(), predicats)
            return { data: toutes.slice(debut, Math.min(fin + 1, toutes.length)), error: null, count: toutes.length }
          }).then(suite, echec),
        })
        return c
      },
    },
  }
})

let confirmations: string[] = []
let reponse = true

beforeEach(() => {
  faux.identite = { id: 'd1', ...identiteDuDossier() }
  faux.versions = [{ ...versionParametres({ iban: IBAN_ESSAI, bic: BIC_ESSAI, titulaire_compte: 'CAMILLE ESSAI', rib_etat: 'confirme' }) }]
  faux.contacts = []
  faux.lignes = [{ id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Séance', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20, unite: 'HUR', reference: 'SEA-01', nature: 'services', article_id: 'a1' }]
  faux.rpcs = []
  faux.retenirDossier = false
  faux.dossierEnAttente = []
  faux.tables = []
  confirmations = []
  reponse = true
  drapeauInternational.leve = false
  vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { confirmations.push(m ?? ''); return reponse })
})

afterEach(() => { cleanup(); vi.restoreAllMocks() })

// Une facture émise bien avant aujourd'hui : un avoir ne précède pas la facture qu'il corrige.
const figee = (o: Partial<FactureEmise> = {}) => factureFigee({ date_emission: '2026-01-15', date_echeance: null, ...o })

// `mandataire` : le nom du cabinet tel que l'onglet l'a lu (P4) — lu par défaut, `null` tant que la lecture n'est pas revenue.
function avoir(espace: EspaceVentes, origine: FactureEmise, mandataire: LectureDuMandataire | null) {
  const qui = espace === 'cabinet' ? { espace, mandataire, missionsDuDossier: null } as const : quiCree(espace)
  return <FactureAvoirModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]} reglageDesVentes={NON_BASCULE} {...qui} dossierId="d1" factureOrigine={origine} credite={0} onClose={() => {}} onCreated={() => {}} />
}
async function monter(espace: EspaceVentes, origine: FactureEmise = figee(), mandataire: LectureDuMandataire | null = CABINET_DU_DOSSIER) {
  const rendu = render(avoir(espace, origine, mandataire))
  await screen.findByDisplayValue('Séance')
  return rendu
}
const valider = () => screen.getByRole('button', { name: "Valider l'avoir" }) as HTMLButtonElement

for (const espace of ['cabinet', 'client'] as const) {
  describe(`l’avoir d’une facture qui a figé ses mentions (${espace})`, () => {
    it('ses lignes reprennent l’unité, la référence et la nature des lignes créditées — jamais l’article', async () => {
      await monter(espace)
      await waitFor(() => expect(valider().disabled).toBe(false))
      await act(async () => { valider().click() })
      const envoi = faux.rpcs.find((r) => r.nom === 'enregistrer_facture')!.params
      expect(envoi.p_lignes).toEqual([{ designation: 'Séance', quantite: -1, prix_unitaire_ht: 100, taux_tva: 20, unite: 'HUR', reference: 'SEA-01', nature: 'services' }])
      expect(envoi.p_valider).toBe(true)
    })

    it('sa confirmation NOMME ce qu’il figera et imprimera : l’identité de sa facture, le RIB confirmé du jour ; refusée, rien ne part', async () => {
      await monter(espace, figee({ denomination_imprimee: 'Ancienne Dénomination EI' }))
      await waitFor(() => expect(valider().disabled).toBe(false))
      reponse = false
      await act(async () => { valider().click() })
      expect(faux.rpcs).toEqual([])
      // FACT-CONFIRM-Q1 (A) : la tête nomme l'avoir (le client de sa facture, son TTC en valeur absolue, sa date).
      expect(confirmations[0]).toMatch(/^Avoir à Client Fictif SAS, 120,00\s€ TTC, daté du \d{2}\/\d{2}\/\d{4}\.\n\nValidé, l’avoir figera et imprimera :/)
      expect(confirmations[0]).toContain('– le nom « Ancienne Dénomination EI »')
      expect(confirmations[0]).toContain('– le RIB FR76 9999 9000 0100 0000 0000 600, BIC ESSAFR10, au nom de CAMILLE ESSAI')
      if (espace === 'client') expect(motsDuCabinet(confirmations[0])).toEqual([])
    })

    it('il n’est jugé ni sur l’émetteur ni sur la forme : le dossier sans SIRET ni adresse, il se valide', async () => {
      faux.identite = { id: 'd1', ...identiteDuDossier({ siret: null, adresse: null, forme_juridique: null }) }
      await monter(espace)
      await waitFor(() => expect(valider().disabled).toBe(false))
    })

    it('avant que ce qu’il lit revienne, il ne se valide pas, et l’écran le dit', async () => {
      faux.retenirDossier = true
      await monter(espace)
      expect(screen.getByText(RETENUE_EN_LECTURE)).toBeTruthy()
      expect(valider().disabled).toBe(true)
      await act(async () => { faux.dossierEnAttente.forEach((r) => r()) })
      await waitFor(() => expect(valider().disabled).toBe(false))
    })

    it('un IBAN dans sa mention légale : dit avant le clic, rien ne part', async () => {
      await monter(espace)
      fireEvent.change(screen.getByLabelText('Mentions légales'), { target: { value: `Rembourser sur ${IBAN_ESSAI}` } })
      expect(await screen.findByText(MODELE_IBAN_DANS_UN_TEXTE.replace('%', 'la mention légale'))).toBeTruthy()
      expect(valider().disabled).toBe(true)
    })

    it('sa facture vient d’un contact que la liste lue retrouve : il se valide, sur la liste LUE', async () => {
      faux.contacts = [{ id: 'c1', dossier_id: 'd1', nom: 'Aubert SAS', efface_le: null, retire_le: null, cree_le: '2026-01-01T00:00:00Z' }]
      await monter(espace, figee({ contact_id: 'c1' }))
      await waitFor(() => expect(valider().disabled).toBe(false))
      expect(faux.tables).toContain('contacts')
    })

    it('sa facture vient d’un contact : les contacts sont lus, et un contact absent du dossier refuse la validation', async () => {
      faux.contacts = []
      await monter(espace, figee({ contact_id: 'c1' }))
      expect(await screen.findByText(REFUS_DE_LA_VALIDATION_FIGEE.find((r) => r.cle === 'contact_garde')!.modele)).toBeTruthy()
      expect(valider().disabled).toBe(true)
      expect(faux.tables).toContain('contacts')
    })
  })
}

it('une facture sans contact : les contacts ne sont pas lus', async () => {
  await monter('cabinet')
  await waitFor(() => expect(valider().disabled).toBe(false))
  expect(faux.tables).not.toContain('contacts')
})

// LE MANDAT DE FACTURATION (étape P4) : l'avoir que le cabinet valide imprimera « Avoir établi par <cabinet> au nom et pour le compte
// de <nom légal> », et sa confirmation le NOMME ; le nom du cabinet pas encore revenu, illisible ou vide, la validation n'est pas
// offerte. Chez le client « Ventes », aucun mandataire.
describe('le mandat de facturation (P4) — l’avoir', () => {
  it('le cabinet valide : la confirmation NOMME « Avoir établi par … », avec le nom légal de la facture corrigée', async () => {
    await monter('cabinet', figee({ denomination_imprimee: 'Ancienne Dénomination EI' }))
    await waitFor(() => expect(valider().disabled).toBe(false))
    reponse = false
    await act(async () => { valider().click() })
    expect(confirmations[0]).toContain('– la mention « Avoir établi par Cabinet Fictif & Associés au nom et pour le compte de Ancienne Dénomination EI »')
    expect(faux.rpcs).toEqual([])
  })

  it('le client « Ventes » : aucune mention du mandat dans la confirmation, rien qui retienne', async () => {
    await monter('client')
    await waitFor(() => expect(valider().disabled).toBe(false))
    reponse = false
    await act(async () => { valider().click() })
    expect(confirmations[0]).not.toContain('Avoir établi par')
    expect(screen.queryByText(RETENUE_MANDATAIRE_EN_LECTURE)).toBeNull()
  })

  it('le nom du cabinet pas encore revenu : l’avoir ne se valide pas, l’écran le dit, un clic forcé ne part pas ; il revient, il se valide', async () => {
    const { rerender } = await monter('cabinet', figee(), null)
    expect(await screen.findByText(RETENUE_MANDATAIRE_EN_LECTURE)).toBeTruthy()
    expect(valider().disabled).toBe(true)
    await act(async () => { fireEvent.click(valider()) })
    expect(faux.rpcs).toEqual([])
    expect(confirmations).toEqual([])
    rerender(avoir('cabinet', figee(), CABINET_DU_DOSSIER))
    await waitFor(() => expect(valider().disabled).toBe(false))
    expect(screen.queryByText(RETENUE_MANDATAIRE_EN_LECTURE)).toBeNull()
  })

  it('un nom illisible ou vide : l’avoir ne se valide pas, sous ses mots, jamais un nom deviné', async () => {
    await monter('cabinet', figee(), { etat: 'illisible', motif: 'accès refusé' })
    expect(await screen.findByText(retenueMandataireIllisible('accès refusé'))).toBeTruthy()
    expect(valider().disabled).toBe(true)
    cleanup()
    await monter('cabinet', figee(), { etat: 'lu', nom: ' ' })
    expect(await screen.findByText(RETENUE_MANDATAIRE_VIDE)).toBeTruthy()
    expect(valider().disabled).toBe(true)
  })
})

// LA MENTION DE TVA DE L'AVOIR (relecture adverse du 27/11/2026) : la garde des factures (`garder_factures_validees`, rang 16)
// exige d'un AVOIR comme d'une facture la mention de TVA du statut qu'il fige — celui de sa facture quand elle a figé ses
// mentions, celui du dossier sinon (`enregistrer_facture`). La fenêtre ne la jugeait pas : la mention effacée, ou celle d'une
// facture d'avant écrite sous un autre statut, ne se refusait qu'au clic. Dite avant le clic, sous les mots de la base.
const EXONERATION_SOINS = 'Exonération de TVA, art. 261, 4, 1° du CGI.'
const refusMention = (mention: string) => REFUS_DE_LA_VALIDATION.find((r) => r.cle === 'mention_tva_absente')!.modele.replace('%', mention)

for (const espace of ['cabinet', 'client'] as const) {
  describe(`la mention de TVA de l’avoir, dite avant le clic (${espace})`, () => {
    it('sa facture figée exonérée : la mention effacée se refuse avant le clic, rendue elle se valide', async () => {
      await monter(espace, figee({ statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', numero_tva_imprime: null, mentions_legales: EXONERATION_SOINS }))
      await waitFor(() => expect(valider().disabled).toBe(false))
      fireEvent.change(screen.getByLabelText('Mentions légales'), { target: { value: '' } })
      expect(await screen.findByText(refusMention(EXONERATION_SOINS))).toBeTruthy()
      expect(valider().disabled).toBe(true)
      fireEvent.change(screen.getByLabelText('Mentions légales'), { target: { value: `  ${EXONERATION_SOINS}\nAutre texte` } })
      await waitFor(() => expect(valider().disabled).toBe(false))
    })

    it('sa facture figée en franchise : la mention du 293 B effacée se refuse', async () => {
      await monter(espace, figee({ statut_tva: 'franchise', numero_tva_imprime: null, mentions_legales: 'TVA non applicable, art. 293 B du CGI.' }))
      await waitFor(() => expect(valider().disabled).toBe(false))
      fireEvent.change(screen.getByLabelText('Mentions légales'), { target: { value: 'Avoir sur facture.' } })
      expect(await screen.findByText(refusMention('TVA non applicable, art. 293 B du CGI.'))).toBeTruthy()
      expect(valider().disabled).toBe(true)
    })

    it('une facture d’avant : le statut du DOSSIER juge l’avoir, et la mention qu’elle portait ne suffit plus', async () => {
      faux.identite = { id: 'd1', ...identiteDuDossier({ statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1' }) }
      await monter(espace, figee({ mentions_figees: false, statut_tva: null, article_exoneration: null, mentions_legales: 'TVA non applicable, art. 293 B du CGI.' }))
      expect(await screen.findByText(refusMention(EXONERATION_SOINS))).toBeTruthy()
      expect(valider().disabled).toBe(true)
    })

    it('un redevable : aucune mention exigée', async () => {
      await monter(espace, figee({ mentions_legales: null }))
      await waitFor(() => expect(valider().disabled).toBe(false))
    })
  })
}

// prep-e7a#1 (relecture adverse des préparées du 01/01/2027) : l'avoir d'une facture que la TVA française ne taxe pas reprend
// son régime (la garde d'e7a le recopie), et la base ne lui exige pas la mention de TVA du dossier — elle la REFUSE s'il la
// porte (refus 3 bis ; l'essai factureInternationale.sql, contrôles 61 et M61). La fenêtre l'exigeait quand même : plus
// aucun avoir possible à l'écran pour une telle facture d'un dossier en franchise ou exonéré. Drapeau baissé, rien ne change.
const AUTOLIQUIDATION = MENTIONS_DES_REGIMES.autoliquidation_ue as string
const refusDuDossier = (mention: string) =>
  REFUS_DE_LA_MENTION_DU_DOSSIER.replace('%', mention).replace('%', 'une autoliquidation par le client')
const internationale = (o: Partial<FactureEmise> = {}) => figee({
  type_client: 'etranger', montant_tva: 0, montant_ttc: 100, numero_tva_attribue: true, client_pays: 'DE',
  client_numero_tva: 'DE123456789', regime_international: 'autoliquidation_ue', mentions_legales: AUTOLIQUIDATION, ...o,
})
const A_ZERO = [{ id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Séance', quantite: 1, prix_unitaire_ht: 100, taux_tva: 0, unite: 'HUR', reference: 'SEA-01', nature: 'services', article_id: 'a1' }]

for (const espace of ['cabinet', 'client'] as const) {
  describe(`l’avoir d’une facture hors de la TVA française : la mention du dossier ni exigée ni admise (${espace}, prep-e7a#1)`, () => {
    for (const [statut, o] of [
      ['franchise', { statut_tva: 'franchise' }],
      ['exonéré', { statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1' }],
    ] as const) {
      it(`un dossier ${statut}, drapeau levé : l’avoir sans la mention du dossier se valide ; avec elle, le refus de la base avant le clic`, async () => {
        drapeauInternational.leve = true
        faux.lignes = A_ZERO
        await monter(espace, internationale(o))
        await waitFor(() => expect(valider().disabled).toBe(false))
        const mention = statut === 'franchise' ? MENTION_FRANCHISE : EXONERATION_SOINS
        fireEvent.change(screen.getByLabelText('Mentions légales'), { target: { value: `${AUTOLIQUIDATION}\n${mention}` } })
        expect(await screen.findByText(refusDuDossier(mention))).toBeTruthy()
        expect(valider().disabled).toBe(true)
        fireEvent.change(screen.getByLabelText('Mentions légales'), { target: { value: AUTOLIQUIDATION } })
        await waitFor(() => expect(valider().disabled).toBe(false))
        await act(async () => { valider().click() })
        expect(faux.rpcs.find((r) => r.nom === 'enregistrer_facture')?.params.p_valider).toBe(true)
      })
    }

    it('drapeau baissé, la même facture se juge comme hier : la mention de la franchise exigée', async () => {
      faux.lignes = A_ZERO
      await monter(espace, internationale({ statut_tva: 'franchise' }))
      expect(await screen.findByText(refusMention(MENTION_FRANCHISE))).toBeTruthy()
      expect(valider().disabled).toBe(true)
    })

    it('une opération taxable en France, drapeau levé : la mention du dossier reste exigée', async () => {
      drapeauInternational.leve = true
      faux.lignes = A_ZERO
      await monter(espace, internationale({ statut_tva: 'franchise', regime_international: 'taxable_en_france', client_numero_tva: null }))
      expect(await screen.findByText(refusMention(MENTION_FRANCHISE))).toBeTruthy()
      expect(valider().disabled).toBe(true)
    })
  })
}
