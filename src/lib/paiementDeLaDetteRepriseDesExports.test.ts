import { afterEach, describe, expect, it, vi } from 'vitest'
import { anomaliesBnc, anomaliesDgfip, colonnes, desequilibresDgfip, structureBncDgfip } from '../test/fecDgfip'
import { pieceDeVente } from '../test/dossierBascule'
import { NON_VALIDEE, A_NOUVEAU_NON_VALIDE } from '../test/ecritures'
import { modeleDeTest } from '../test/modeles'
import { SANS_ECRITURE_DE_VENTE } from '../test/ventesFacturees'
import { idsMouvementsJustifiesParLeReleve } from './affectationBanque'
import { acquisitionsDesBiens } from './amortissements'
import { banquesDuDossier } from './banqueDuMouvement'
import { OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { genererFec, type EntreesDesChampsBnc } from './fec'
import type { LettrageDeLigne } from './lettrage'
import { ecritureDuPaiementDeLaDetteReprise } from './paiementDeLaDetteReprise'
import { absenceFec, rupturesPisteAudit } from './pisteAudit'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { paiementsDesPieces } from './rattachement'
import { referenceDUnePiece } from './referenceDUnePiece'
import type { ANouveau, Categorie, EcritureBrouillon, Immobilisation, LigneBancaire, ModeComptable, Piece } from './types'

// LE PAIEMENT DE LA DETTE REPRISE DANS LES EXPORTS (relecture adverse de la préparée 131, le 25/12/2026, son point 5) : les deux
// lignes que `ecrire_paiement_de_la_dette_reprise` écrit — la dette au compte du rôle face au 512 du mouvement, la pièce la facture
// du bien repris — passent au FEC d'un BNC en trésorerie au journal de banque, sous la référence et la date de la facture, en
// opération de bilan, réglées à la date du mouvement ; la piste d'audit n'y voit aucune rupture et rien ne reste hors du fichier. Le
// drapeau forcé dans ses deux états : baissé, l'écriture d'hier (au journal des achats — aucune ne s'écrit d'ailleurs sans la 131).
const drapeau = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./paiementDeLaDetteReprise', async (original) => {
  const vrai = await original<typeof import('./paiementDeLaDetteReprise')>()
  return { ...vrai, get PAIEMENT_DE_LA_DETTE_REPRISE_PREVU() { return drapeau.leve ?? vrai.PAIEMENT_DE_LA_DETTE_REPRISE_PREVU } }
})
afterEach(() => { drapeau.leve = null })

const D = 'd1'
const SANS_LETTRAGE: ReadonlyMap<string, LettrageDeLigne> = new Map()
const CATEGORIES: Categorie[] = []
const OUVERTURE = '2025-01-01'
const FACTURE: Piece = pieceDeVente({
  id: 'p9', type_piece: 'achat', tiers: 'Mobilier SA', nom_fichier: 'facture-fauteuil.pdf', date_piece: '2024-12-15', montant_ht: null,
  montant_tva: null, montant_ttc: 1200, categorie_id: null, created_at: '2024-12-16T09:00:00Z', storage_hash: 'c'.repeat(64),
})
const BIEN: Pick<Immobilisation, 'piece_id' | 'nature_id' | 'date_acquisition'> = { piece_id: 'p9', nature_id: 'n1', date_acquisition: '2024-12-15' }
const MOUVEMENT: LigneBancaire = {
  id: 'm9', dossier_id: D, compte_bancaire_id: 'cb-essai', date: '2025-01-20', montant: -1200, libelle: 'PRLV MOBILIER SA',
  libelle_brut: null, source_fichier: 'releve-janvier.csv', statut: 'rapprochee', piece_id: 'p9', cotisation_id: null, categorie_id: null,
  taux_tva: null, prelevement_personnel: false, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null,
  ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
  created_at: '2025-02-01T08:00:00Z', encaissements_de_factures: false,
} as LigneBancaire
const aNouveau = (id: string, compte: string, sens: 'debit' | 'credit', montant: number): ANouveau => ({
  id, dossier_id: D, date: OUVERTURE, compte, compte_origine: compte, libelle: 'Reprise', sens, montant, source_nom: 'balance-2024.csv',
  source_empreinte: 'a'.repeat(64), created_at: '2025-01-02T10:00:00Z', ...A_NOUVEAU_NON_VALIDE,
})
const A_NOUVEAUX = [aNouveau('an1', '512000', 'debit', 3000), aNouveau('an2', '218300', 'debit', 1200),
  aNouveau('an3', '404000', 'credit', 1200), aNouveau('an4', '101000', 'credit', 3000)]
// Les deux lignes que la fonction écrit : la composition de l'écran (celle que la base recompose), sous le libellé de la banque.
const PAIEMENT: EcritureBrouillon[] = ecritureDuPaiementDeLaDetteReprise(MOUVEMENT, { banque: '512000', dette: '404000' }, 'PRLV MOBILIER SA')
  .map((l, i) => ({
    id: `e${i}`, dossier_id: D, piece_id: 'p9', ligne_bancaire_id: 'm9', date: MOUVEMENT.date, compte: l.compte, sens: l.sens, montant: l.montant,
    libelle: l.libelle, statut: 'proposee', created_at: '2025-02-01T09:00:00Z', immobilisation_id: null, vehicule_id: null,
    declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, operation_caisse_id: null, ...NON_VALIDEE,
  }) as EcritureBrouillon)

const entrees = (): EntreesDesChampsBnc => ({
  choix: { sansReglement: 'vides' }, paiements: paiementsDesPieces([MOUVEMENT], [], [], []), registre: [], factures: [], cotisations: [],
  ventilations: [], acquisitions: acquisitionsDesBiens([BIEN], [{ id: 'n1', compte_immobilisation: '218300' }], OUVERTURE), plan: PLAN_PAR_DEFAUT,
})
const fec = (mode: ModeComptable) => genererFec(PAIEMENT, [FACTURE], CATEGORIES, A_NOUVEAUX, modeleDeTest(mode), [MOUVEMENT], SANS_LETTRAGE,
  SANS_ECRITURE_DE_VENTE, OPERATIONS_DE_CAISSE_ABSENTES, { etat: 'exportes', entrees: entrees() })
const lignesHorsAN = (f: string) => colonnes(f).slice(1).filter((r) => r[0] !== 'AN')

describe('le paiement de la dette reprise au FEC d’un BNC en trésorerie', () => {
  it('drapeau levé : une écriture au journal de banque, la facture pour pièce, en opération de bilan, réglée à la date du mouvement', () => {
    drapeau.leve = true
    const f = fec('tresorerie')
    const lignes = lignesHorsAN(f)
    expect(lignes.map((r) => [r[0], r[3], r[4], r[8], r[9], r[11], r[12]])).toEqual([
      ['BQ', '20250120', '404000', referenceDUnePiece(FACTURE), '20241215', '1200,00', '0,00'],
      ['BQ', '20250120', '512000', referenceDUnePiece(FACTURE), '20241215', '0,00', '1200,00'],
    ])
    expect(new Set(lignes.map((r) => r[2])).size).toBe(1)
    // Les quatre champs : la date et le mode du règlement par le relevé, la nature d'une opération sans charge ni produit, aucun client.
    expect(lignes.map((r) => r.slice(18))).toEqual([['20250120', 'Banque', 'Opération de bilan', ''], ['20250120', 'Banque', 'Opération de bilan', '']])
    expect([anomaliesDgfip(f), desequilibresDgfip(f), structureBncDgfip(f), anomaliesBnc(f, new Set())]).toEqual([[], [], [], []])
    // Ni le nom du fichier, ni le tiers de la facture.
    expect(f).not.toContain('facture-fauteuil')
  })
  it('drapeau baissé : l’écriture d’hier, au journal des achats', () => {
    drapeau.leve = false
    expect(lignesHorsAN(fec('tresorerie')).map((r) => r[0])).toEqual(['AC', 'AC'])
  })
  it('en engagement : au journal de banque, comme le règlement d’une facture, les dix-huit colonnes d’hier', () => {
    drapeau.leve = true
    const lignes = lignesHorsAN(fec('engagement'))
    expect(lignes.map((r) => [r[0], r[4], r.length])).toEqual([['BQ', '404000', 18], ['BQ', '512000', 18]])
  })
  it('la piste d’audit : aucune rupture, rien hors du fichier', () => {
    const banques = banquesDuDossier({ etat: 'sans_objet' }, PLAN_PAR_DEFAUT)
    expect(rupturesPisteAudit(PAIEMENT, idsMouvementsJustifiesParLeReleve([MOUVEMENT]), PLAN_PAR_DEFAUT, banques)).toEqual([])
    expect(absenceFec(PAIEMENT, idsMouvementsJustifiesParLeReleve([MOUVEMENT])).nb).toBe(0)
  })
})
