import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SANS_ACOMPTE } from '../../lib/acomptesDesFactures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FactureFormModal from './FactureFormModal'
import { pourLEspace } from '../../lib/espaceVentes'
import { NON_BASCULE } from '../../test/factures'
import { article } from '../../test/articles'
import { contact } from '../../test/contacts'
import { versionParametres } from '../../test/parametresFacturation'
import { AUTRE_IBAN_ESSAI, BIC_ESSAI, CABINET_DU_DOSSIER, IBAN_ESSAI, factureFigee, identiteDuDossier } from '../../test/mentionsFigees'
import { SIRET_VENDEUR, TVA_VENDEUR } from '../../test/facturesCii'
import { REFUS_DE_LA_PROVENANCE, REFUS_DE_LA_VALIDATION_FIGEE } from '../../lib/mentionsFigees'
import {
  AVIS_SANS_FORME, REFUS_SANS_PENALITES, RETENUE_EN_LECTURE, RETENUE_MANDATAIRE_EN_LECTURE, RETENUE_MANDATAIRE_VIDE, retenueMandataireIllisible,
  type LectureDuMandataire,
} from '../../lib/mentionsFigeesVue'
import { MODELE_IBAN_DANS_UN_TEXTE } from '../../lib/parametresFacturation'
import { motsDuCabinet } from '../../lib/espaceVentes'
import type { EspaceVentes } from '../../lib/espaceVentes'
import type { ArticleExoneration, FactureEmise, StatutTva } from '../../lib/types'
import { mentionsLegalesParDefaut } from '../../lib/factures'
import { REFUS_SANS_ECHEANCE } from '../../lib/echeanceDeLaFacture'

// LA FACTURE FIGE SES MENTIONS, À L'ÉCRAN — LE FORMULAIRE (espace client, étape A7b ; lib/mentionsFigeesVue.ts), monté pour le
// cabinet et pour le client « Ventes », drapeau `MENTIONS_FIGEES_EXPORTEES` LEVÉ (l'état d'avant se joue dans les autres
// fichiers du formulaire, sous `vi.mock`). Un faux client qui applique les filtres ; ce que ces cas gardent, et qu'aucun calcul
// pur ne voit :
//  1. les clés neuves PARTENT : l'unité, la référence (sans les blancs de ses bords), la nature et l'article de chaque ligne, le
//     contact d'où vient le client — un article les apporte, modifiables ; un brouillon rouvert les retrouve ;
//  2. les refus neufs se disent AVANT le clic, sur la saisie telle qu'elle part : la provenance et un IBAN dans un texte grisent
//     les deux boutons ; ceux de la validation figée, la validation seule ;
//  3. la validation ATTEND ce qu'elle lit : pas revenu, lu en partie ou refusé, l'écran le dit et ne l'offre pas ;
//  4. la confirmation NOMME ce que la facture figera et imprimera — le nom avec « EI », le numéro de TVA, le RIB confirmé ou
//     qu'il n'y en a pas, les conditions, le logo — et, refusée, rien ne part ;
//  5. dans « Mes ventes », l'émetteur est le dossier : montré, plus saisi ; un brouillon reprend l'adresse du dossier ;
//  6. le verrou, drapeau levé. Données FICTIVES (IBAN de test au code banque 99999).

const faux = vi.hoisted(() => ({
  identite: null as Record<string, unknown> | null,
  versions: [] as Record<string, unknown>[],
  versionsMuettesApres: Infinity,
  articles: [] as Record<string, unknown>[],
  contacts: [] as Record<string, unknown>[],
  lignes: [] as Record<string, unknown>[],
  rpcs: [] as { nom: string; params: Record<string, unknown> }[],
  retenirDossier: false,
  dossierEnAttente: [] as (() => void)[],
  retenirFacture: false,
  factureEnAttente: [] as (() => void)[],
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq } = await import('../../test/filtresPostgrest')
  type Predicat = (ligne: Record<string, unknown>) => boolean
  return {
    supabase: {
      rpc: async (nom: string, params: Record<string, unknown>) => {
        faux.rpcs.push({ nom, params })
        if (nom !== 'enregistrer_facture') throw new Error(`Fonction non attendue dans ce test : ${nom}`)
        if (faux.retenirFacture) await new Promise<void>((r) => { faux.factureEnAttente.push(r) })
        return { data: [{ facture_id: 'f-neuve', numero: null }], error: null }
      },
      from: (table: string) => {
        const predicats: Predicat[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const source = (): Record<string, unknown>[] => {
          switch (table) {
            case 'articles': return faux.articles
            case 'contacts': return faux.contacts
            case 'parametres_facturation': return faux.versions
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
            if (table !== 'dossiers') throw new Error(`maybeSingle non attendu sur ${table}`)
            if (faux.retenirDossier) await new Promise<void>((r) => { faux.dossierEnAttente.push(r) })
            return { data: faux.identite ? filtrer([faux.identite], predicats)[0] ?? null : null, error: null }
          },
          then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => Promise.resolve().then(() => {
            const toutes = filtrer(source(), predicats)
            const muet = table === 'parametres_facturation' ? faux.versionsMuettesApres : Infinity
            return { data: toutes.slice(debut, Math.min(fin + 1, toutes.length, muet)), error: null, count: toutes.length }
          }).then(suite, echec),
        })
        return c
      },
    },
  }
})

const nues = <T extends object>(l: readonly T[]) => l.map((x) => ({ ...x }) as Record<string, unknown>)
const RIB_CONFIRME = versionParametres({
  iban: IBAN_ESSAI, bic: BIC_ESSAI, titulaire_compte: 'CAMILLE ESSAI', rib_etat: 'confirme',
  escompte: 'Pas d’escompte pour paiement anticipé.',
})
const SEANCE = article({ id: 'a1', designation: 'Séance d’essai', reference: 'SEA-01', unite: 'HUR', nature: 'services', prix_unitaire_ht: 60, taux_tva: 0 })
const AUBERT = contact({ id: 'c1', nom: 'Aubert SAS' })

let confirmations: string[] = []
let reponseConfirmation = true

beforeEach(() => {
  // « Aujourd'hui » : les dates de ces jeux d'essai sont de novembre 2027, et la validation d'une facture refuse une date à venir
  // (rang 17 de la garde, dit avant le clic) : le jour de Paris est posé APRÈS elles. Seule `Date` est figée.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-11-20T10:00:00Z'))
  faux.identite = { id: 'd1', ...identiteDuDossier() }
  faux.versions = nues([RIB_CONFIRME])
  faux.versionsMuettesApres = Infinity
  faux.articles = nues([SEANCE])
  faux.contacts = nues([AUBERT])
  faux.lignes = []
  faux.rpcs = []
  faux.retenirDossier = false
  faux.dossierEnAttente = []
  faux.retenirFacture = false
  faux.factureEnAttente = []
  confirmations = []
  reponseConfirmation = true
  vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { confirmations.push(m ?? ''); return reponseConfirmation })
})

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

type Options = {
  facture?: FactureEmise | null; dossierAdresse?: string | null; dossierSiret?: string | null
  statutTva?: StatutTva; articleExoneration?: ArticleExoneration | null
  // Le nom du cabinet, tel que l'onglet l'a lu (P4) : lu par défaut ; `null` tant que la lecture n'est pas revenue.
  mandataire?: LectureDuMandataire | null
}

function formulaire(espace: EspaceVentes, o: Options = {}) {
  const mandataire = o.mandataire === undefined ? CABINET_DU_DOSSIER : o.mandataire
  const commun = {
    dossierId: 'd1', dossierNom: 'Nom interne du dossier', dossierSiret: o.dossierSiret === undefined ? SIRET_VENDEUR : o.dossierSiret,
    dossierAdresse: o.dossierAdresse === undefined ? '1 rue des Essais\n69000 Lyon' : o.dossierAdresse,
    statutTva: o.statutTva ?? 'redevable', articleExoneration: o.articleExoneration ?? null, numeroTvaAttribue: false, tvaSurDebits: false,
    reglageDesVentes: NON_BASCULE, facture: o.facture ?? null, onClose: () => {}, onSaved: () => {},
  }
  return espace === 'cabinet'
    ? <FactureFormModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]} espace="cabinet" onAdresseUpdated={() => {}} mandataire={mandataire} missionsDuDossier={null} {...commun} />
    : <FactureFormModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]} espace="client" {...commun} />
}

function monter(espace: EspaceVentes, o: Options = {}) {
  return render(formulaire(espace, o))
}

const ligneDuFormulaire = (i = 0) => document.querySelectorAll('tbody tr')[i] as HTMLElement
const designation = (i = 0) => ligneDuFormulaire(i).querySelector('input') as HTMLInputElement
const champ = (nom: string, i = 0) => screen.getByLabelText(`${nom}, ligne ${i + 1}`) as HTMLInputElement | HTMLSelectElement
const valider = () => screen.getByRole('button', { name: 'Valider la facture' }) as HTMLButtonElement
const brouillon = () => screen.getByRole('button', { name: 'Enregistrer le brouillon' }) as HTMLButtonElement
const envoi = () => faux.rpcs.filter((r) => r.nom === 'enregistrer_facture').at(-1)!.params

async function remplir() {
  // Ce que la validation lit est revenu : le formulaire ne retient plus la validation.
  await screen.findAllByRole('button', { name: /^Choisir un article, ligne/ })
  fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Patient fictif' } })
  fireEvent.change(designation(), { target: { value: 'Séance' } })
  fireEvent.change(ligneDuFormulaire().querySelectorAll('input')[2], { target: { value: '60' } })
  await waitFor(() => expect(valider().disabled).toBe(false))
}

for (const espace of ['cabinet', 'client'] as const) {
  describe(`le formulaire d’une facture qui fige ses mentions (${espace})`, () => {
    it('une ligne saisie à la main choisit son unité, sa référence et sa nature ; elles partent, la référence sans ses blancs', async () => {
      monter(espace)
      await remplir()
      fireEvent.change(champ('Unité'), { target: { value: 'DAY' } })
      fireEvent.change(champ('Référence'), { target: { value: '  JOUR-1 ' } })
      fireEvent.change(champ('Nature'), { target: { value: 'services' } })
      await act(async () => { brouillon().click() })
      expect(envoi().p_lignes).toEqual([{
        designation: 'Séance', quantite: 1, prix_unitaire_ht: 60, taux_tva: 20, unite: 'DAY', reference: 'JOUR-1', nature: 'services', article_id: null,
      }])
      expect((envoi().p_facture as Record<string, unknown>).contact_id).toBeNull()
      expect(envoi().p_valider).toBe(false)
    })

    it('un article apporte son unité, sa référence et sa nature, modifiables, et la ligne part avec lui', async () => {
      monter(espace)
      await remplir()
      fireEvent.click(screen.getByRole('button', { name: 'Choisir un article, ligne 1' }))
      const fenetre = await screen.findByRole('dialog', { name: 'Choisir un article' })
      fireEvent.click(within(fenetre).getByRole('button', { name: /Séance d’essai/ }))
      // La ligne déjà saisie se remplace après la confirmation qui nomme ce qui part.
      const remplacer = screen.queryByRole('button', { name: 'Remplacer' })
      if (remplacer) fireEvent.click(remplacer)
      expect(champ('Unité').value).toBe('HUR')
      expect(champ('Référence').value).toBe('SEA-01')
      expect(champ('Nature').value).toBe('services')
      fireEvent.change(champ('Unité'), { target: { value: 'LS' } })
      await act(async () => { brouillon().click() })
      expect(envoi().p_lignes).toEqual([expect.objectContaining({ unite: 'LS', reference: 'SEA-01', nature: 'services', article_id: 'a1' })])
    })

    it('le contact d’où vient le client part avec la facture', async () => {
      monter(espace)
      await remplir()
      fireEvent.click(screen.getByRole('button', { name: 'Choisir un client' }))
      const fenetre = await screen.findByRole('dialog', { name: 'Choisir un client' })
      fireEvent.click(within(fenetre).getByRole('button', { name: /Aubert SAS/ }))
      const remplacer = screen.queryByRole('button', { name: 'Remplacer' })
      if (remplacer) fireEvent.click(remplacer)
      await act(async () => { brouillon().click() })
      expect((envoi().p_facture as Record<string, unknown>).contact_id).toBe('c1')
    })

    it('la confirmation NOMME ce que la facture figera et imprimera ; refusée, rien ne part ; acceptée, la validation part', async () => {
      monter(espace)
      await remplir()
      reponseConfirmation = false
      await act(async () => { valider().click() })
      expect(faux.rpcs).toEqual([])
      const texte = confirmations[0]
      // FACT-CONFIRM-Q1 (A) : la tête nomme la facture, son client, son total TTC et sa date, avant ce qui se fige.
      expect(texte).toMatch(/^Facture à Patient fictif, 72,00\s€ TTC, datée du \d{2}\/\d{2}\/\d{4}\.\n\nValidée, la facture figera et imprimera :/)
      expect(texte).toContain('– le nom « Camille Essai EI »')
      expect(texte).toContain(`– le numéro de TVA ${TVA_VENDEUR}`)
      expect(texte).toContain('– le RIB FR76 9999 9000 0100 0000 0000 600, BIC ESSAFR10, au nom de CAMILLE ESSAI')
      expect(texte).toContain('– les conditions de paiement (moyen préféré : virement ; escompte : « Pas d’escompte pour paiement anticipé. »)')
      expect(texte).toContain('– aucun logo')
      if (espace === 'client') expect(motsDuCabinet(texte)).toEqual([])
      reponseConfirmation = true
      await act(async () => { valider().click() })
      expect(envoi().p_valider).toBe(true)
    })

    it('une facture qui ne pourrait pas partir : UNE confirmation, ce qu’on perd d’abord, puis ce qui se fige, puis la question', async () => {
      monter(espace)
      await remplir()
      // Une entreprise sans SIREN : la plateforme ne la recevrait pas. Son adresse saisie, que la base exige depuis le
      // 08/11/2026 (JJ-Q4, `ADRESSE_DU_CLIENT_EXIGEE` levé) : sans elle, la validation serait retenue avant toute confirmation.
      fireEvent.change(document.querySelector('#type-client')!, { target: { value: 'assujetti' } })
      fireEvent.change(document.querySelector('#tiers-adresse')!, { target: { value: '5 avenue de l’Essai, 69001 Lyon' } })
      // Son échéance, que l'écran exige à la validation (lib/echeanceDeLaFacture.ts, FAC-061).
      fireEvent.change(document.querySelector('#date-echeance')!, { target: { value: '2027-01-15' } })
      reponseConfirmation = false
      await act(async () => { valider().click() })
      expect(confirmations).toHaveLength(1)
      const texte = confirmations[0]
      const perte = texte.indexOf('ne pourra pas partir par une plateforme agréée')
      const fige = texte.indexOf('Validée, la facture figera et imprimera :')
      expect(perte).toBeGreaterThan(-1)
      expect(fige).toBeGreaterThan(perte)
      expect(texte.endsWith('La valider quand même ?')).toBe(true)
    })

    it('un RIB seulement proposé : « aucun RIB confirmé : la facture n’en imprimera pas »', async () => {
      faux.versions = nues([versionParametres({ iban: AUTRE_IBAN_ESSAI, rib_etat: 'propose' })])
      monter(espace)
      await remplir()
      reponseConfirmation = false
      await act(async () => { valider().click() })
      expect(confirmations[0]).toContain('– aucun RIB confirmé : la facture n’en imprimera pas')
      expect(confirmations[0]).not.toContain('FR60')
    })

    it('avant que ce qu’elle lit revienne, la validation n’est pas offerte et l’écran le dit ; le brouillon s’enregistre', async () => {
      faux.retenirDossier = true
      monter(espace)
      await screen.findAllByRole('button', { name: /^Choisir un article, ligne/ })
      fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Patient fictif' } })
      fireEvent.change(designation(), { target: { value: 'Séance' } })
      expect(screen.getByText(RETENUE_EN_LECTURE)).toBeTruthy()
      expect(valider().disabled).toBe(true)
      // Seconde ceinture : un clic forcé ne valide rien.
      await act(async () => { fireEvent.click(valider()) })
      expect(faux.rpcs).toEqual([])
      expect(brouillon().disabled).toBe(false)
      await act(async () => { faux.dossierEnAttente.forEach((r) => r()) })
      await waitFor(() => expect(valider().disabled).toBe(false))
    })

    it('des paramètres lus en partie : l’écran le dit, la validation n’est pas offerte', async () => {
      faux.versions = nues([versionParametres({ id: 'v1' }), versionParametres({ id: 'v2', remplace_id: 'v1' })])
      faux.versionsMuettesApres = 1
      monter(espace)
      await screen.findAllByRole('button', { name: /^Choisir un article, ligne/ })
      fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Patient fictif' } })
      fireEvent.change(designation(), { target: { value: 'Séance' } })
      // Le motif dans la phrase au cabinet ; au client, dans l'infobulle seule (PRAT-Q1 (A), 02/12/2026).
      const phrase = await screen.findByText(/Ce que la validation figera n’a pas pu être lu entier/)
      const motif = /les paramètres de facturation ne sont lus qu’en partie/
      if (espace === 'cabinet') expect(phrase.textContent).toMatch(motif)
      else {
        expect(phrase.textContent).not.toMatch(motif)
        expect(phrase.getAttribute('title')).toMatch(motif)
        expect(document.body.textContent).not.toMatch(motif)
      }
      expect(valider().disabled).toBe(true)
      expect(brouillon().disabled).toBe(false)
    })

    it('un IBAN dans la désignation d’une ligne : dit avant le clic, et rien ne part — ni brouillon, ni validation', async () => {
      monter(espace)
      await remplir()
      fireEvent.change(designation(), { target: { value: `Séance — virement au ${IBAN_ESSAI}` } })
      expect(screen.getByText(MODELE_IBAN_DANS_UN_TEXTE.replace('%', 'la désignation de la ligne 1'))).toBeTruthy()
      expect(brouillon().disabled).toBe(true)
      expect(valider().disabled).toBe(true)
    })

    it('une référence de plus de cent caractères : refusée avant le clic, sous les mots de la base', async () => {
      monter(espace)
      await remplir()
      fireEvent.change(champ('Référence'), { target: { value: 'R'.repeat(101) } })
      const refus = REFUS_DE_LA_PROVENANCE.find((r) => r.cle === 'reference')!.modele.replace('%', '1')
      expect(screen.getByText(refus)).toBeTruthy()
      expect(brouillon().disabled).toBe(true)
    })

    it('l’entrepreneur individuel sans « EI » : la validation refusée pour TOUT auteur, avant le clic ; le brouillon passe', async () => {
      faux.identite = { id: 'd1', ...identiteDuDossier({ denomination_imprimee: 'Camille Essai' }) }
      monter(espace)
      await screen.findAllByRole('button', { name: /^Choisir un article, ligne/ })
      fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Patient fictif' } })
      fireEvent.change(designation(), { target: { value: 'Séance' } })
      const refus = REFUS_DE_LA_VALIDATION_FIGEE.find((r) => r.cle === 'entrepreneur_individuel')!.modele
      expect(await screen.findByText(refus)).toBeTruthy()
      expect(valider().disabled).toBe(true)
      expect(brouillon().disabled).toBe(false)
    })

    it('un brouillon rouvert retrouve l’unité, la référence, la nature et l’article de ses lignes, et le contact de son client', async () => {
      faux.lignes = [{ id: 'l1', facture_id: 'b1', ordre: 0, designation: 'Séance d’essai', quantite: 1, prix_unitaire_ht: 60, taux_tva: 20, unite: 'HUR', reference: 'SEA-01', nature: 'services', article_id: 'a1' }]
      monter(espace, { facture: factureFigee({ id: 'b1', statut: 'brouillon', numero: null, mentions_figees: false, contact_id: 'c1', emetteur_adresse: '1 rue des Essais\n69000 Lyon' }) })
      await screen.findAllByRole('button', { name: /^Choisir un article, ligne/ })
      expect(champ('Référence').value).toBe('SEA-01')
      expect(screen.getByText(/Article : SEA-01 — Séance d’essai/)).toBeTruthy()
      await act(async () => { brouillon().click() })
      expect(envoi().p_lignes).toEqual([expect.objectContaining({ unite: 'HUR', reference: 'SEA-01', nature: 'services', article_id: 'a1' })])
      expect((envoi().p_facture as Record<string, unknown>).contact_id).toBe('c1')
    })

    it('le verrou, drapeau levé : deux puis trois clics du même rendu, une seule validation', async () => {
      faux.retenirFacture = true
      monter(espace)
      await remplir()
      const bouton = valider()
      await act(async () => { bouton.click(); bouton.click(); bouton.click() })
      expect(faux.rpcs.filter((r) => r.nom === 'enregistrer_facture')).toHaveLength(1)
      await act(async () => { faux.factureEnAttente.forEach((r) => r()) })
    })
  })
}

describe('« Mes ventes » : l’émetteur est le dossier, et le client ne valide que ce que le cabinet a réglé', () => {
  it('l’adresse de l’émetteur est montrée, plus saisie ; un brouillon reprend celle du dossier', async () => {
    faux.lignes = [{ id: 'l1', facture_id: 'b1', ordre: 0, designation: 'Séance', quantite: 1, prix_unitaire_ht: 60, taux_tva: 20 }]
    monter('client', { facture: factureFigee({ id: 'b1', statut: 'brouillon', numero: null, mentions_figees: false, emetteur_adresse: 'Ancienne adresse' }) })
    await screen.findAllByRole('button', { name: /^Choisir un article, ligne/ })
    expect(document.querySelector('#emetteur-adresse')).toBeNull()
    expect(screen.getByText('Émetteur')).toBeTruthy()
    await act(async () => { brouillon().click() })
    expect((envoi().p_facture as Record<string, unknown>).emetteur_adresse).toBe('1 rue des Essais\n69000 Lyon')
    expect((envoi().p_facture as Record<string, unknown>).emetteur_siret).toBe(SIRET_VENDEUR)
  })

  it('un dossier sans adresse : la phrase dit que le cabinet doit l’enregistrer, le brouillon passe, la validation est refusée', async () => {
    faux.identite = { id: 'd1', ...identiteDuDossier({ adresse: null }) }
    monter('client', { dossierAdresse: null })
    await remplirSansAttendre()
    expect(screen.getByText(/Ton cabinet n’a pas encore enregistré l’adresse de ton activité : ton brouillon s’enregistre/)).toBeTruthy()
    expect(screen.queryByText(/saisis-la ici/)).toBeNull()
    const refus = REFUS_DE_LA_VALIDATION_FIGEE.find((r) => r.cle === 'adresse_a_poser')!.modele
    expect(await screen.findByText(refus)).toBeTruthy()
    expect(valider().disabled).toBe(true)
    expect(brouillon().disabled).toBe(false)
  })

  it('sans forme juridique : refusée au client ; au cabinet, offerte, et l’écran le lui dit', async () => {
    faux.identite = { id: 'd1', ...identiteDuDossier({ forme_juridique: null, denomination_imprimee: 'Société Essai' }) }
    monter('client')
    await remplirSansAttendre()
    expect(await screen.findByText(REFUS_DE_LA_VALIDATION_FIGEE.find((r) => r.cle === 'forme_a_regler')!.modele)).toBeTruthy()
    expect(valider().disabled).toBe(true)
    cleanup()
    monter('cabinet')
    await remplir()
    expect(screen.getByText(AVIS_SANS_FORME)).toBeTruthy()
    expect(valider().disabled).toBe(false)
  })

  it('le SIRET et l’adresse du dossier changés depuis la lecture de la page : refusés avant le clic', async () => {
    faux.identite = { id: 'd1', ...identiteDuDossier({ adresse: '9 rue nouvelle' }) }
    monter('client')
    await remplirSansAttendre()
    expect(await screen.findByText(REFUS_DE_LA_VALIDATION_FIGEE.find((r) => r.cle === 'adresse_du_dossier')!.modele)).toBeTruthy()
    expect(valider().disabled).toBe(true)
  })
})

async function remplirSansAttendre() {
  await screen.findAllByRole('button', { name: /^Choisir un article, ligne/ })
  fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Patient fictif' } })
  fireEvent.change(designation(), { target: { value: 'Séance' } })
}

// ── A7B-Q2 (réponse du cabinet du 30/10/2026, relue le 31/10/2026) : la mention légale proposée suit les paramètres ──────
// Quand les paramètres de facturation en vigueur disent les conditions de retard — à un professionnel, de leur texte des
// pénalités — ou que le client est un particulier, la mention proposée ne garde que la TVA. Sans paramètres, tant que leur
// lecture n'est pas revenue, pour un client « à préciser », ou une entreprise sans texte des pénalités : la phrase d'hier.
// Une saisie, même vide, est la sienne : la lecture qui revient ne la remplace pas ; un brouillon rouvert garde la sienne.
const mentionsLegales = () => screen.getByLabelText('Mentions légales') as HTMLTextAreaElement
const PHRASE_D_HIER = mentionsLegalesParDefaut('redevable', null, false)
const relacherLaLecture = async () => { await act(async () => { faux.dossierEnAttente.forEach((r) => r()) }) }
const typeDuClient = (type: string) => { fireEvent.change(document.querySelector('#type-client')!, { target: { value: type } }) }
const PENALITES = 'Pénalités de retard : trois fois le taux d’intérêt légal.'

for (const espace of ['cabinet', 'client'] as const) {
  describe(`la mention légale proposée suit les paramètres du dossier, A7B-Q2 (${espace})`, () => {
    // FACT-Q1 (B), 27/11/2026 : un particulier n'attend pas la lecture des paramètres — les pénalités et les 40 € sont celles
    // des professionnels (C. com., art. L441-10 et D441-5).
    it('des paramètres en vigueur, un particulier : la TVA seule, avant même le retour de la lecture, et c’est elle qui part', async () => {
      faux.retenirDossier = true
      monter(espace)
      await remplirSansAttendre()
      expect(PHRASE_D_HIER).toMatch(/trois fois le taux d'intérêt légal/)
      expect(mentionsLegales().value).toBe(PHRASE_D_HIER)
      typeDuClient('non_assujetti')
      expect(mentionsLegales().value).toBe('')
      await relacherLaLecture()
      await waitFor(() => expect(valider().disabled).toBe(false))
      // Un redevable n'a pas de mention de TVA : rien ne se propose.
      expect(mentionsLegales().value).toBe('')
      await act(async () => { brouillon().click() })
      expect((envoi().p_facture as Record<string, unknown>).mentions_legales).toBeNull()
    })

    it('un dossier exonéré qui a des paramètres, un patient : la mention de son exonération, seule', async () => {
      monter(espace, { statutTva: 'exonere', articleExoneration: 'cgi_261_4_1' })
      await remplirSansAttendre()
      typeDuClient('non_assujetti')
      await waitFor(() => expect(mentionsLegales().value).toBe('Exonération de TVA, art. 261, 4, 1° du CGI.'))
    })

    // La relecture du 31/10/2026 : sans le texte des pénalités dans les paramètres, une facture à une entreprise n'en
    // imprimerait aucun taux (C. com., art. L441-9, I) ; un client « à préciser » peut en être une.
    it('des paramètres en vigueur, un client « à préciser » ou une entreprise sans texte des pénalités : la phrase d’hier reste', async () => {
      monter(espace)
      await remplirSansAttendre()
      await waitFor(() => expect(valider().disabled).toBe(false))
      expect(mentionsLegales().value).toBe(PHRASE_D_HIER)
      typeDuClient('assujetti')
      expect(mentionsLegales().value).toBe(PHRASE_D_HIER)
      typeDuClient('etranger')
      expect(mentionsLegales().value).toBe(PHRASE_D_HIER)
      // Le particulier : la TVA seule — un redevable n'en a pas.
      typeDuClient('non_assujetti')
      expect(mentionsLegales().value).toBe('')
    })

    it('des paramètres qui portent le texte des pénalités, une entreprise : la TVA seule — la facture figée les imprime', async () => {
      faux.versions = nues([versionParametres({ ...RIB_CONFIRME, penalites: PENALITES })])
      monter(espace)
      await remplirSansAttendre()
      typeDuClient('assujetti')
      await waitFor(() => expect(mentionsLegales().value).toBe(''))
    })

    it('une entreprise, ni texte des pénalités dans les paramètres ni mot des pénalités dans les mentions : la validation se refuse, avant le clic', async () => {
      monter(espace)
      await remplirSansAttendre()
      typeDuClient('assujetti')
      // L'adresse d'une entreprise, que la base exige depuis le 08/11/2026 (JJ-Q4), et son échéance, que l'écran exige
      // (FAC-061) : seul le refus des pénalités reste à juger.
      fireEvent.change(document.querySelector('#tiers-adresse')!, { target: { value: '5 avenue de l’Essai, 69001 Lyon' } })
      fireEvent.change(document.querySelector('#date-echeance')!, { target: { value: '2027-01-15' } })
      await waitFor(() => expect(mentionsLegales().value).toBe(PHRASE_D_HIER))
      fireEvent.change(mentionsLegales(), { target: { value: 'Paiement à réception.' } })
      await waitFor(() => expect(valider().disabled).toBe(true))
      expect(screen.getByText(pourLEspace(espace, REFUS_SANS_PENALITES))).toBeTruthy()
      // Le brouillon reste enregistrable ; un mot des pénalités rend la validation.
      expect(brouillon().disabled).toBe(false)
      fireEvent.change(mentionsLegales(), { target: { value: 'Pénalités de retard : trois fois le taux légal.' } })
      await waitFor(() => expect(valider().disabled).toBe(false))
      // Un particulier : rien de tel.
      fireEvent.change(mentionsLegales(), { target: { value: 'Paiement à réception.' } })
      typeDuClient('non_assujetti')
      await waitFor(() => expect(valider().disabled).toBe(false))
    })

    // FAC-061 et FAC-127 (C. com., art. L441-9 et L441-10, I ; lib/echeanceDeLaFacture.ts) : la date de règlement d'une
    // facture à une entreprise s'exige à la validation, pour tout auteur ; au-delà de soixante jours, un avis seul.
    it('une entreprise sans date d’échéance : la validation se refuse, avant le clic ; l’échéance la rend, au-delà de soixante jours un avis seul', async () => {
      monter(espace)
      await remplirSansAttendre()
      typeDuClient('assujetti')
      fireEvent.change(document.querySelector('#tiers-adresse')!, { target: { value: '5 avenue de l’Essai, 69001 Lyon' } })
      fireEvent.change(document.querySelector('#date-emission')!, { target: { value: '2026-12-01' } })
      fireEvent.change(document.querySelector('#date-echeance')!, { target: { value: '' } })
      await waitFor(() => expect(mentionsLegales().value).toBe(PHRASE_D_HIER))
      await waitFor(() => expect(valider().disabled).toBe(true))
      const refus = screen.getAllByRole('alert').map((a) => a.textContent)
      expect(refus).toContain(REFUS_SANS_ECHEANCE)
      // DIT UNE FOIS (le banc du 18/12/2026 le lisait deux fois) : le refus qui tient le bouton, et l'aperçu de transmission
      // n'y ajoute pas celui des fonctions qui transmettent, il y renvoie d'une ligne.
      expect(screen.getAllByText(/L441-9/)).toHaveLength(1)
      expect(screen.queryByText(/La date d’échéance est à indiquer/)).toBeNull()
      screen.getByText('porter sa date d’échéance, comme le formulaire le signale plus bas.')
      // Le brouillon reste enregistrable sans échéance.
      expect(brouillon().disabled).toBe(false)
      // Un clic sur la validation grisée n'envoie rien.
      await act(async () => { fireEvent.click(valider()) })
      expect(faux.rpcs.filter((r) => r.nom === 'enregistrer_facture')).toHaveLength(0)
      // Le soixantième jour : la validation rendue, aucun avis.
      fireEvent.change(document.querySelector('#date-echeance')!, { target: { value: '2027-01-30' } })
      await waitFor(() => expect(valider().disabled).toBe(false))
      expect(screen.queryAllByRole('alert').map((a) => a.textContent)).not.toContain(REFUS_SANS_ECHEANCE)
      expect(screen.queryByText(/L441-10/)).toBeNull()
      // Le soixante et unième : l'avis, la validation toujours offerte.
      fireEvent.change(document.querySelector('#date-echeance')!, { target: { value: '2027-01-31' } })
      const avis = await screen.findByText(/L441-10/)
      expect(avis.getAttribute('role')).toBe('status')
      expect(motsDuCabinet(avis.textContent ?? '')).toEqual([])
      expect(valider().disabled).toBe(false)
      // Un particulier, sans échéance : rien ne se retient, aucun avis.
      fireEvent.change(document.querySelector('#date-echeance')!, { target: { value: '' } })
      typeDuClient('non_assujetti')
      await waitFor(() => expect(valider().disabled).toBe(false))
      expect(screen.queryAllByRole('alert').map((a) => a.textContent)).not.toContain(REFUS_SANS_ECHEANCE)
    })

    // FACT-ECH2-Q1 (A) : l'échéance avant la date d'émission se dit sous les dates, jamais refusée ; la validation part.
    it('une échéance avant l’émission : un avis sous les dates, la validation offerte et partie sur un oui', async () => {
      monter(espace)
      await remplirSansAttendre()
      typeDuClient('assujetti')
      fireEvent.change(document.querySelector('#tiers-adresse')!, { target: { value: '5 avenue de l’Essai, 69001 Lyon' } })
      fireEvent.change(document.querySelector('#date-emission')!, { target: { value: '2026-12-01' } })
      fireEvent.change(document.querySelector('#date-echeance')!, { target: { value: '2026-12-01' } })
      await waitFor(() => expect(valider().disabled).toBe(false))
      expect(document.querySelector('[data-avis="echeance-anterieure"]')).toBeNull()
      fireEvent.change(document.querySelector('#date-echeance')!, { target: { value: '2026-11-15' } })
      const avis = await waitFor(() => {
        const a = document.querySelector('[data-avis="echeance-anterieure"]')
        expect(a).not.toBeNull()
        return a!
      })
      expect(avis.getAttribute('role')).toBe('status')
      expect(motsDuCabinet(avis.textContent ?? '')).toEqual([])
      expect(valider().disabled).toBe(false)
      reponseConfirmation = true
      await act(async () => { valider().click() })
      await waitFor(() => expect(faux.rpcs.filter((r) => r.nom === 'enregistrer_facture')).toHaveLength(1))
    })

    it('un dossier exonéré dont la mention a été retirée : la validation se refuse, avant le clic ; la remettre la rend', async () => {
      monter(espace, { statutTva: 'exonere', articleExoneration: 'cgi_261_4_1' })
      await remplirSansAttendre()
      typeDuClient('non_assujetti')
      await waitFor(() => expect(mentionsLegales().value).toBe('Exonération de TVA, art. 261, 4, 1° du CGI.'))
      fireEvent.change(mentionsLegales(), { target: { value: '' } })
      await waitFor(() => expect(valider().disabled).toBe(true))
      expect(screen.getByText(/La facture ne se valide pas sans la mention « Exonération de TVA, art\. 261, 4, 1° du CGI\. »/)).toBeTruthy()
      expect(brouillon().disabled).toBe(false)
      await act(async () => { screen.getByRole('button', { name: 'Ajouter la mention' }).click() })
      await waitFor(() => expect(valider().disabled).toBe(false))
    })

    it('la franchise citée sur un dossier qui n’y est pas : la validation se refuse, avant le clic', async () => {
      monter(espace)
      await remplirSansAttendre()
      typeDuClient('non_assujetti')
      fireEvent.change(mentionsLegales(), { target: { value: 'TVA non applicable, art. 293 B du CGI.' } })
      await waitFor(() => expect(valider().disabled).toBe(true))
      expect(screen.getByText(/La facture ne se valide pas avec la mention de la franchise en base/)).toBeTruthy()
    })

    it('aucun paramètre : la phrase d’hier, et c’est elle qui part', async () => {
      faux.versions = []
      faux.retenirDossier = true
      monter(espace)
      await remplirSansAttendre()
      await relacherLaLecture()
      await waitFor(() => expect(valider().disabled).toBe(false))
      expect(mentionsLegales().value).toBe(PHRASE_D_HIER)
      await act(async () => { brouillon().click() })
      expect((envoi().p_facture as Record<string, unknown>).mentions_legales).toBe(PHRASE_D_HIER)
    })

    it('aucun paramètre, un particulier : la mention de TVA seule, sans la phrase des pénalités, et c’est elle qui part (FACT-Q1)', async () => {
      faux.versions = []
      monter(espace, { statutTva: 'exonere', articleExoneration: 'cgi_261_4_1' })
      await remplirSansAttendre()
      await waitFor(() => expect(valider().disabled).toBe(false))
      expect(mentionsLegales().value).toBe(mentionsLegalesParDefaut('exonere', 'cgi_261_4_1', false))
      typeDuClient('non_assujetti')
      expect(mentionsLegales().value).toBe('Exonération de TVA, art. 261, 4, 1° du CGI.')
      // Un professionnel, puis un client « à préciser » : la phrase d'hier revient, la mention n'ayant pas été touchée.
      typeDuClient('assujetti')
      expect(mentionsLegales().value).toMatch(/trois fois le taux d'intérêt légal/)
      typeDuClient('non_assujetti')
      await act(async () => { brouillon().click() })
      expect((envoi().p_facture as Record<string, unknown>).mentions_legales).toBe('Exonération de TVA, art. 261, 4, 1° du CGI.')
    })

    it('une mention saisie, ou vidée, avant le retour de la lecture reste la sienne', async () => {
      for (const saisie of ['Ma mention.', '']) {
        faux.retenirDossier = true
        faux.dossierEnAttente = []
        monter(espace)
        await remplirSansAttendre()
        fireEvent.change(mentionsLegales(), { target: { value: saisie } })
        await relacherLaLecture()
        await waitFor(() => expect(valider().disabled).toBe(false))
        expect(mentionsLegales().value).toBe(saisie)
        cleanup()
      }
    })

    it('un brouillon rouvert garde sa mention, même la phrase d’hier, sur un dossier qui a des paramètres', async () => {
      monter(espace, { facture: factureFigee({ id: 'b1', statut: 'brouillon', numero: null, mentions_figees: false, mentions_legales: PHRASE_D_HIER, emetteur_adresse: '1 rue des Essais\n69000 Lyon' }) })
      // La lecture revenue : la validation offerte.
      await remplirSansAttendre()
      fireEvent.change(ligneDuFormulaire().querySelectorAll('input')[2], { target: { value: '60' } })
      await waitFor(() => expect(valider().disabled).toBe(false))
      expect(mentionsLegales().value).toBe(PHRASE_D_HIER)
    })
  })
}

// LE MANDAT DE FACTURATION (étape P4) : quand le cabinet valide, la facture imprimera « Facture établie par <cabinet> au nom et pour
// le compte de <nom légal> », et la confirmation le NOMME. Le nom du cabinet est lu par l'onglet comme la base le lit ; tant qu'il
// n'est pas revenu, ou s'il est illisible ou vide, la validation du cabinet n'est pas offerte, et l'écran le dit. Le client « Ventes »
// n'a aucun mandataire : rien ne change pour lui.
describe('le mandat de facturation (P4) — le formulaire', () => {
  const MENTION = 'la mention « Facture établie par Cabinet Fictif & Associés au nom et pour le compte de Camille Essai EI »'

  it('le cabinet valide : la confirmation NOMME la mention, avec le nom légal que la facture imprime', async () => {
    monter('cabinet')
    await remplir()
    reponseConfirmation = false
    await act(async () => { valider().click() })
    expect(confirmations[0]).toContain(`– ${MENTION}`)
    // Dans l'ordre du papier : sous le numéro de TVA, avant les conditions de paiement.
    expect(confirmations[0].indexOf('le numéro de TVA')).toBeLessThan(confirmations[0].indexOf(MENTION))
    expect(confirmations[0].indexOf(MENTION)).toBeLessThan(confirmations[0].indexOf('les conditions de paiement'))
  })

  it('le client « Ventes » valide : aucune mention du mandat, ni dans la confirmation ni dans ce qui retient', async () => {
    monter('client')
    await remplir()
    reponseConfirmation = false
    await act(async () => { valider().click() })
    expect(confirmations[0]).not.toContain('Facture établie par')
    expect(confirmations[0]).not.toContain('la mention')
    expect(screen.queryByText(RETENUE_MANDATAIRE_EN_LECTURE)).toBeNull()
  })

  it('le nom du cabinet pas encore revenu : la validation n’est pas offerte, l’écran le dit ; le brouillon s’enregistre ; il revient, elle l’est', async () => {
    const { rerender } = monter('cabinet', { mandataire: null })
    await screen.findAllByRole('button', { name: /^Choisir un article, ligne/ })
    fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Patient fictif' } })
    fireEvent.change(designation(), { target: { value: 'Séance' } })
    fireEvent.change(ligneDuFormulaire().querySelectorAll('input')[2], { target: { value: '60' } })
    // Ce que la validation lit (le dossier, les paramètres) est revenu : seul le nom du cabinet manque.
    expect(await screen.findByText(RETENUE_MANDATAIRE_EN_LECTURE)).toBeTruthy()
    expect(valider().disabled).toBe(true)
    await act(async () => { fireEvent.click(valider()) })
    expect(faux.rpcs).toEqual([])
    expect(confirmations).toEqual([])
    expect(brouillon().disabled).toBe(false)
    rerender(formulaire('cabinet', { mandataire: CABINET_DU_DOSSIER }))
    await waitFor(() => expect(valider().disabled).toBe(false))
    expect(screen.queryByText(RETENUE_MANDATAIRE_EN_LECTURE)).toBeNull()
  })

  it('un nom illisible ou vide : la validation n’est pas offerte, sous ses mots, jamais un nom deviné', async () => {
    for (const [mandataire, mots] of [
      [{ etat: 'illisible', motif: 'accès refusé' }, retenueMandataireIllisible('accès refusé')],
      [{ etat: 'lu', nom: '  ' }, RETENUE_MANDATAIRE_VIDE],
    ] as const satisfies readonly (readonly [LectureDuMandataire, string])[]) {
      monter('cabinet', { mandataire })
      await screen.findAllByRole('button', { name: /^Choisir un article, ligne/ })
      fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Patient fictif' } })
      fireEvent.change(designation(), { target: { value: 'Séance' } })
      expect(await screen.findByText(mots)).toBeTruthy()
      expect(valider().disabled).toBe(true)
      expect(brouillon().disabled).toBe(false)
      cleanup()
    }
  })
})
