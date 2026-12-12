import { cleanup, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FactureApercu from './FactureApercu'
import { formatMoney } from '../../lib/format'
import { MENTIONS_VIDES } from '../../test/factures'
import { SIREN_CLIENT, SIRET_VENDEUR, TVA_VENDEUR } from '../../test/facturesCii'
import type { DossierCii } from '../../lib/factureCii'
import type { FactureEmise, StatutTva } from '../../lib/types'

// L'APERÇU EST LE DOCUMENT QU'ON IMPRIME ET QU'ON ENVOIE (ligne 28.5, étape c4) : il imprime les mentions que la facture
// porte — le SIREN du client, la catégorie de l'opération, sa date ou sa période, l'adresse de livraison, l'option pour
// les débits, ce qu'un organisme public demande —, et seulement elles. Ses notes, internes, n'y paraissent jamais.

// Les lignes que la lecture rend : une seule par défaut, qu'un cas remplace avant de monter l'aperçu.
const faux = vi.hoisted(() => {
  const uneLigne = { id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Mission de conseil', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }
  return { uneLigne, lignes: [uneLigne] as unknown[] }
})

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'facture_lignes') throw new Error(`Table non attendue dans ce test : ${table}`)
      const requete = { select: () => requete, eq: () => requete, order: () => requete, range: async () => ({ data: faux.lignes, error: null, count: faux.lignes.length }) }
      return requete
    },
  },
}))

function validee(o: Partial<FactureEmise> = {}): FactureEmise {
  return {
    id: 'f1', dossier_id: 'd1', numero: 'F2026-0012', statut: 'validee', type: 'facture', facture_origine_id: null,
    date_emission: '2026-09-30', date_echeance: '2026-10-30', tiers_nom: 'Client Fictif SAS', tiers_adresse: null, tiers_siret: null,
    montant_ht: 100, montant_tva: 20, montant_ttc: 120, mentions_legales: null, notes: 'Client lent à payer : relancer le 10.',
    emetteur_nom: 'Atelier Démo Conseil', emetteur_siret: null, emetteur_adresse: null, superpdp_invoice_id: null,
    superpdp_dernier_statut: null, tiers_email: null, created_by: null, valide_par: null, created_at: '2026-09-30T08:00:00Z',
    validated_at: '2026-09-30T08:05:00Z', ...MENTIONS_VIDES, source_de_la_vente: false, acompte: false, date_versement_acompte: null, ...o,
  }
}

afterEach(() => { cleanup(); faux.lignes = [faux.uneLigne] })

// Les cellules « PU HT » de l'aperçu, telles qu'elles s'impriment (le texte, insécables comprises).
const prixUnitaires = () => Array.from(document.querySelectorAll('td[data-libelle="PU HT"]')).map((c) => c.textContent)

const REDEVABLE: DossierCii = { statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false }

describe('FactureApercu — les mentions imprimées', () => {
  it('imprime les mentions que la facture porte', async () => {
    render(<FactureApercu espace="cabinet" facture={validee({
      type_client: 'organisme_public', tiers_siren: SIREN_CLIENT, nature_operation: 'mixte', periode_debut: '2026-09-01',
      periode_fin: '2026-09-30', livraison_adresse: '3 quai des Essais', livraison_code_postal: '1000', livraison_ville: 'Bruxelles',
      livraison_pays: 'BE', option_debits: true, code_service: 'SERVICE-ACHATS', numero_engagement: 'EJ-42',
    })} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Mission de conseil')
    for (const texte of [
      'SIREN du client : 987 654 324',
      'Opérations : Livraisons de biens et prestations de services',
      'Période : du 01/09/2026 au 30/09/2026',
      'Adresse de livraison : 3 quai des Essais, 1000 Bruxelles, BE',
      'TVA : Option pour le paiement de la taxe d’après les débits',
      'Code service : SERVICE-ACHATS',
      'Numéro d’engagement : EJ-42',
    ]) expect(screen.getByText(texte)).toBeTruthy()
  })

  it('une facture d’avant n’imprime aucune mention à la place de celles qu’elle n’a pas, et jamais ses notes', async () => {
    render(<FactureApercu espace="cabinet" facture={validee()} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Mission de conseil')
    expect(screen.queryByText(/SIREN du client|Opérations :|Période :|Adresse de livraison|Code service/)).toBeNull()
    expect(screen.queryByText(/relancer/)).toBeNull()
  })

  // CGI, ann. II, art. 242 nonies A, I, 2° : le numéro de TVA de l'émetteur, celui que porte la facture électronique.
  it('le numéro de TVA de l’émetteur : un redevable, un dossier qui a coché sa case ; aucun sinon', async () => {
    const cas: [StatutTva | null, boolean, string | null][] = [
      ['redevable', false, TVA_VENDEUR], ['franchise', true, TVA_VENDEUR], ['exonere', true, TVA_VENDEUR],
      ['franchise', false, null], ['exonere', false, null], [null, false, null],
    ]
    for (const [statut_tva, numero_tva_attribue, attendu] of cas) {
      render(<FactureApercu espace="cabinet" facture={validee({ emetteur_siret: SIRET_VENDEUR })}
        dossier={{ statut_tva, article_exoneration: null, numero_tva_attribue }} onClose={() => {}} />)
      await screen.findByText('Mission de conseil')
      const imprime = screen.queryByText(/^N° TVA intracommunautaire/)?.textContent ?? null
      expect(imprime, `${statut_tva} ${numero_tva_attribue}`).toBe(attendu && `N° TVA intracommunautaire ${attendu}`)
      cleanup()
    }
  })
})

// L'IMPRESSION NE DÉFAIT PAS UN STYLE EN LIGNE (08/10/2026). Un attribut `style` l'emporte sur toute règle de feuille, `@media
// print` comprise : le `display: flex` posé en ligne sur la rangée des boutons faisait imprimer « Fermer » et « Imprimer /
// Enregistrer en PDF » sur chaque facture, depuis le premier commit (08/09/2026) ; le voile `fixed`, la hauteur maximale et le
// défilement de la carte, en ligne eux aussi, la faisaient imprimer tronquée et recopiée sur chaque page. jsdom ne rend pas
// l'impression, mais il voit CE défaut-là — un attribut `style` — et, dans la feuille, l'ORDRE des règles : celles de l'écran,
// du même poids que le bloc d'impression, doivent le précéder pour que celui-ci gagne sans `!important`.
describe('FactureApercu — la mise en page de l’écran ne s’impose pas à l’impression', () => {
  it('la rangée des boutons, la carte et le voile ne portent aucun style en ligne', async () => {
    render(<FactureApercu espace="cabinet" facture={validee()} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Mission de conseil')
    const carte = document.querySelector<HTMLElement>('.facture-imprimable')!
    const actions = carte.querySelector<HTMLElement>('.facture-imprimable-actions')!
    // Le défaut d'origine : un `display` en ligne sur la rangée des boutons.
    expect(actions.style.display, 'rangée des boutons').toBe('')
    expect(actions.getAttribute('style'), 'rangée des boutons').toBeNull()
    expect(carte.getAttribute('style'), 'carte').toBeNull()
    expect(carte.parentElement!.getAttribute('style'), 'voile').toBeNull()
    expect(carte.parentElement!.className).toBe('facture-apercu-voile')
  })

  it('index.css pose la mise en page de l’écran avant le bloc d’impression, qui cache la rangée des boutons', () => {
    // Pas de `new URL('../../index.css', import.meta.url)` : Vite l'écrit en URL d'asset (« /src/index.css »), qui n'existe pas
    // sur le disque, et dans jsdom `URL` n'est de toute façon pas celui de Node.
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../index.css'), 'utf8')
    // Le bloc lui-même (« @media print { »), non les commentaires qui en parlent.
    const impression = css.indexOf('@media print {')
    expect(impression, 'bloc d’impression introuvable').toBeGreaterThan(-1)
    for (const regle of ['.facture-apercu-voile {', '.facture-imprimable {', '.facture-imprimable-actions {']) {
      const ecran = css.indexOf(regle)
      expect(ecran, `${regle} (écran) introuvable`).toBeGreaterThan(-1)
      expect(ecran, `${regle} doit précéder le bloc d’impression`).toBeLessThan(impression)
    }
    expect(css.slice(impression)).toMatch(/\.facture-imprimable-actions \{ display: none; \}/)
  })
})

// UN TAUX SE LIT À LA FRANÇAISE (08/10/2026) : « 5,5 % » — virgule décimale, et non « 5.5 % » — avec une espace INSÉCABLE, sans
// quoi « 0 % » passait sur deux lignes (« 0 » puis « % ») dans une colonne étroite, à l'écran comme à l'impression. Le texte
// se lit sur `textContent`, non sur `getByText` : son normaliseur remplace l'espace insécable par une espace ordinaire.
describe('FactureApercu — le taux de TVA imprimé', () => {
  it('s’écrit avec une virgule décimale et une espace insécable', async () => {
    faux.lignes = [
      { ...faux.uneLigne, id: 'l1', designation: 'Mission de conseil', taux_tva: 20 },
      { ...faux.uneLigne, id: 'l2', ordre: 1, designation: 'Livret imprimé', taux_tva: 5.5 },
      { ...faux.uneLigne, id: 'l3', ordre: 2, designation: 'Débours', taux_tva: 0 },
    ]
    render(<FactureApercu espace="cabinet" facture={validee()} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Livret imprimé')
    const taux = [...document.querySelectorAll('td[data-libelle="TVA"]')].map((c) => c.textContent)
    expect(taux).toEqual(['20\u00a0%', '5,5\u00a0%', '0\u00a0%'])
  })
})

// LE PRIX UNITAIRE D'UNE LIGNE NE S'ARRONDIT JAMAIS EN SILENCE (espace client, étape A2b). Un article peut porter six décimales
// (BT-146, règle G1.16) et la ligne de facture le prend tel quel : l'aperçu, qui est le document qu'on imprime et qu'on envoie,
// disait « 0,12 € » un prix de 0,123456 €. Un MONTANT (total HT, total TTC de la ligne) reste, lui, au centime.
describe('FactureApercu — le prix unitaire, jamais arrondi en silence', () => {
  const lignesDe = (...prix: number[]) => prix.map((p, i) => ({
    id: `l${i + 1}`, facture_id: 'f1', ordre: i, designation: `Ligne ${i + 1}`, quantite: 1, prix_unitaire_ht: p, taux_tva: 20,
  }))

  it('une facture AU CENTIME s’imprime EXACTEMENT comme avant : chaque prix unitaire est celui de `formatMoney`, au caractère près', async () => {
    const prix = [100, 85.5, 0.01, 349.9, 1234.5, 12345678.9, 0]
    faux.lignes = lignesDe(...prix)
    render(<FactureApercu espace="cabinet" facture={validee()} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Ligne 1')
    expect(prixUnitaires()).toEqual(prix.map((p) => formatMoney(p)))
  })

  it('un prix à six décimales s’imprime sans arrondi, deux décimales au moins', async () => {
    faux.lignes = lignesDe(0.123456, 1.5, 12.34567, 0.000001)
    render(<FactureApercu espace="cabinet" facture={validee()} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Ligne 1')
    expect(prixUnitaires().map((t) => t?.replace(/[\u00a0\u202f]/g, ' '))).toEqual(['0,123456 €', '1,50 €', '12,34567 €', '0,000001 €'])
  })

  it('la quantité s’imprime à la française : virgule, sans arrondi, sans zéros de fin, milliers insécables', async () => {
    faux.lignes = [
      { id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Une', quantite: 1.5, prix_unitaire_ht: 10, taux_tva: 0 },
      { id: 'l2', facture_id: 'f1', ordre: 1, designation: 'Deux', quantite: 1234.5, prix_unitaire_ht: 10, taux_tva: 0 },
      { id: 'l3', facture_id: 'f1', ordre: 2, designation: 'Trois', quantite: 0.333333, prix_unitaire_ht: 10, taux_tva: 0 },
      { id: 'l4', facture_id: 'f1', ordre: 3, designation: 'Quatre', quantite: 2, prix_unitaire_ht: 10, taux_tva: 0 },
    ]
    render(<FactureApercu espace="cabinet" facture={validee()} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Une')
    const qtes = [...document.querySelectorAll('tbody td[data-libelle="Qté"]')].map((t) => t.textContent)
    expect(qtes).toEqual(['1,5', '1\u202f234,5', '0,333333', '2'])
  })

  it('les montants de la ligne restent au centime : le prix unitaire seul gagne des décimales', async () => {
    faux.lignes = [{ id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Pièce', quantite: 1000, prix_unitaire_ht: 0.123456, taux_tva: 0 }]
    render(<FactureApercu espace="cabinet" facture={validee()} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Pièce')
    const ligne = document.querySelector('tbody tr')!
    expect(ligne.querySelector('td[data-libelle="Total HT"]')?.textContent).toBe(formatMoney(123.46))
    expect(ligne.querySelector('td[data-libelle="Total TTC"]')?.textContent).toBe(formatMoney(123.46))
  })
})

// LA REMISE D'UNE LIGNE À L'APERÇU (RL3 ; RL-Q5 (A)) : sous la ligne remisée, « Remise (motif) » et son montant, la colonne du HT
// portant le net ; une ligne sans remise s'imprime comme hier, sans rien sous elle. Données FICTIVES.
describe('FactureApercu — la remise d’une ligne', () => {
  it('une ligne remisée imprime sa remise et son motif sous la désignation, et son HT net', async () => {
    faux.lignes = [{ ...faux.uneLigne, quantite: 3, prix_unitaire_ht: 60, remise_centimes: 1500, remise_motif: 'Fidélité' }]
    render(<FactureApercu espace="cabinet" facture={validee({ montant_ht: 165, montant_tva: 33, montant_ttc: 198 })} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Mission de conseil')
    const remise = document.querySelector('[data-remise]')
    expect(remise?.textContent).toBe(`Remise (Fidélité) : − ${formatMoney(15)}`)
    expect(document.body.textContent).toContain(formatMoney(165))
  })

  it('une ligne sans remise n’imprime rien sous elle', async () => {
    faux.lignes = [{ ...faux.uneLigne, remise_centimes: null, remise_motif: null }]
    render(<FactureApercu espace="cabinet" facture={validee()} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Mission de conseil')
    expect(document.querySelector('[data-remise]')).toBeNull()
  })
})
