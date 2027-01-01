import { describe, expect, it } from 'vitest'
import { dernierJourDuMois, type ControleAnalyse, type MouvementAnalyse } from './analyseDeMaBanque'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { projectionAnnuelle } from './estimation'
import { motsDuCabinet } from './espaceVentes'
import { comptesCouverts } from './hausseDuChiffreDAffaires'
import type { CompteDuReleve } from './importParCompte'
import {
  aLaDateDeLaBorne, comptesDeLaProjection, dernierJourCouvertDeLaProjection, phraseDeLaBorneAuCabinet, type CompteDeLaProjection,
} from './projectionAttendLeReleve'
import { aCeJourOuALaBorne, phraseDeLaBorneAuClient } from './projectionDeLaSimulation'
import { cotisationsComptees } from './cotisationRapprochee'
import type { CotisationDeclaree, Piece } from './types'
import { recettesFactureesVides } from '../test/ventesFacturees'

// SIM-MOIS-Q1 (A), tranchée par le cabinet le 27/12/2026 : « Ma simulation » et la projection de l'Estimation annualisaient du 1er
// janvier au jour même ; en trésorerie, le mois en cours sans relevé n'a aucune recette, et la projection sortait trop basse — le
// 28 février, janvier importé (10 000 €), février sans relevé : 62 069 € projetés au lieu de 120 000 €. Elles comptent et
// annualisent désormais jusqu'au dernier jour couvert par un relevé contrôlé, sur chaque compte attendu. Les relevés sont FIDÈLES
// (leur somme est celle de leurs mouvements), pour que la relecture des contrôles (`COUVERTURE_RELUE_PREVUE`, levé) les tienne.
// Données FICTIVES.

const mvt = (compte: string, date: string, montant = 100): MouvementAnalyse => ({ id: `${compte}-${date}-${montant}`, date, montant, compte_bancaire_id: compte })

/** Des relevés fidèles d'un compte, chaînés au matin, sur les périodes données. */
function releves(compte: string, periodes: readonly (readonly [string, string])[], mouvements: readonly MouvementAnalyse[]): ControleAnalyse[] {
  let solde = 100_000
  return periodes.map(([debut, fin], i) => {
    const somme = mouvements.filter((m) => m.compte_bancaire_id === compte && m.date >= debut && m.date <= fin)
      .reduce((s, m) => s + Math.round(m.montant * 100), 0)
    const k: ControleAnalyse = {
      id: `${compte}-${i}`, coherent: true, periode_debut: debut, periode_fin: fin, solde_initial: solde / 100,
      solde_final: (solde + somme) / 100, somme_mouvements: somme / 100, convention_du_solde: 'matin', compte_bancaire_id: compte,
    }
    solde += somme
    return k
  })
}
const mois = (m: string) => [`${m}-01`, dernierJourDuMois(m)] as const

const compte = (o: Partial<CompteDuReleve> & Pick<CompteDuReleve, 'id' | 'libelle'>): CompteDuReleve => ({
  principal: false, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null, ...o,
})
const PRINCIPAL = compte({ id: 'cb-1', libelle: 'Courant', principal: true })
const LIVRET = compte({ id: 'cb-2', libelle: 'Livret' })

/** Les comptes de la projection, composés comme `lireLesMoisRecusDuReleve` (lib/exportParPeriodeLecture.ts), sans la base. */
function comptes(lus: readonly CompteDuReleve[], lignes: readonly MouvementAnalyse[], controles: readonly ControleAnalyse[]): CompteDeLaProjection[] {
  const c = comptesCouverts({ etat: 'lus', comptes: lus }, lignes, controles)
  if (!c.ok) throw new Error(c.motif)
  return comptesDeLaProjection(c.comptes.map((k, i) => ({ ...k, nom: lus.length > 1 ? lus[i].libelle : null })))
}

// Le dossier de la fiche : le principal reçoit janvier 2027 (un mouvement le 10), rien de février.
const JANVIER = [mvt('cb-1', '2027-01-10', 10_000)]
const SEUL_JANVIER = comptes([PRINCIPAL], JANVIER, releves('cb-1', [mois('2027-01')], JANVIER))

describe('SIM-MOIS-Q1 : le dernier jour couvert par un relevé contrôlé', () => {
  it('le cas de la fiche : le 28 février, janvier reçu, février sans relevé — la fin de janvier', () => {
    expect(dernierJourCouvertDeLaProjection('2027-02-28', 'tresorerie', SEUL_JANVIER)).toBe('2027-01-31')
  })

  it('le jour du dernier solde lu dans le mois en cours : un relevé de février arrêté au 15', () => {
    const lignes = [...JANVIER, mvt('cb-1', '2027-02-03', 500)]
    const c = comptes([PRINCIPAL], lignes, releves('cb-1', [mois('2027-01'), ['2027-02-01', '2027-02-15']], lignes))
    expect(dernierJourCouvertDeLaProjection('2027-02-20', 'tresorerie', c)).toBe('2027-02-15')
  })

  it('jamais après le jour même : un relevé dont le solde est daté du 28 février, lu le 20', () => {
    const c = comptes([PRINCIPAL], JANVIER, releves('cb-1', [mois('2027-01'), mois('2027-02')], JANVIER))
    expect(dernierJourCouvertDeLaProjection('2027-02-20', 'tresorerie', c)).toBe('2027-02-20')
  })

  it('plusieurs comptes : le jour couvert par TOUS les comptes attendus, le plus petit', () => {
    const lignes = [...JANVIER, mvt('cb-2', '2027-01-12', 50)]
    const controles = [
      ...releves('cb-1', [mois('2027-01'), ['2027-02-01', '2027-02-20']], lignes),
      ...releves('cb-2', [mois('2027-01'), ['2027-02-01', '2027-02-10']], lignes),
    ]
    expect(dernierJourCouvertDeLaProjection('2027-02-25', 'tresorerie', comptes([PRINCIPAL, LIVRET], lignes, controles))).toBe('2027-02-10')
  })

  it('un compte sans relevé contrôlé n’est pas attendu (SIM-COUV-Q2 (A)) : il ne borne rien', () => {
    const lignes = [...JANVIER, mvt('cb-2', '2027-01-12', 50), mvt('cb-2', '2027-02-12', 50)]
    const controles = releves('cb-1', [mois('2027-01'), ['2027-02-01', '2027-02-20']], lignes)
    expect(dernierJourCouvertDeLaProjection('2027-02-25', 'tresorerie', comptes([PRINCIPAL, LIVRET], lignes, controles))).toBe('2027-02-20')
  })

  it('un compte clos dans le mois, couvert jusqu’à sa clôture, ne borne rien', () => {
    const clos = compte({ id: 'cb-2', libelle: 'Livret', clos_le: '2027-02-05' })
    const lignes = [...JANVIER, mvt('cb-2', '2027-01-12', 50)]
    const controles = [
      ...releves('cb-1', [mois('2027-01'), ['2027-02-01', '2027-02-20']], lignes),
      ...releves('cb-2', [mois('2027-01'), ['2027-02-01', '2027-02-05']], lignes),
    ]
    expect(dernierJourCouvertDeLaProjection('2027-02-25', 'tresorerie', comptes([PRINCIPAL, clos], lignes, controles))).toBe('2027-02-20')
  })

  it('un compte contrôlé pour la première fois après le 1er du mois en cours n’est pas encore attendu : il ne borne rien', () => {
    const ajoute = compte({ id: 'cb-2', libelle: 'Livret', ouvert_le: '2027-02-10' })
    const lignes = [...JANVIER, mvt('cb-2', '2027-02-12', 50)]
    const controles = [
      ...releves('cb-1', [mois('2027-01'), ['2027-02-01', '2027-02-20']], lignes),
      ...releves('cb-2', [['2027-02-10', '2027-02-14']], lignes),
    ]
    expect(dernierJourCouvertDeLaProjection('2027-02-25', 'tresorerie', comptes([PRINCIPAL, ajoute], lignes, controles))).toBe('2027-02-20')
  })

  it('en janvier, sans le relevé du mois : la veille du 1er janvier, rien de l’année n’est couvert', () => {
    const decembre = [mvt('cb-1', '2026-12-10')]
    const c = comptes([PRINCIPAL], decembre, releves('cb-1', [mois('2026-12')], decembre))
    expect(dernierJourCouvertDeLaProjection('2027-01-20', 'tresorerie', c)).toBe('2026-12-31')
  })

  it('nulle en engagement, et sans aucun relevé contrôlé : la projection d’hier, jusqu’au jour même', () => {
    expect(dernierJourCouvertDeLaProjection('2027-02-28', 'engagement', SEUL_JANVIER)).toBeNull()
    expect(dernierJourCouvertDeLaProjection('2027-02-28', 'tresorerie', comptes([PRINCIPAL], JANVIER, []))).toBeNull()
    expect(dernierJourCouvertDeLaProjection('2027-02-28', 'tresorerie', [])).toBeNull()
  })
})

const piece = (o: Partial<Piece>): Piece => ({
  id: 'p', dossier_id: 'd1', nom_fichier: 'x.pdf', statut: 'validee', type_piece: 'vente',
  date_piece: '2027-01-10', montant_ht: null, montant_tva: null, montant_ttc: 10_000,
  categorie_id: null, created_at: '2027-01-10T00:00:00Z', ...o,
} as Piece)
const cotisation = (o: Partial<CotisationDeclaree>): CotisationDeclaree =>
  ({ id: 'c', dossier_id: 'd1', echeance: '2027-01-05', montant_appele: 300, montant_verse: null, ...o } as CotisationDeclaree)

const projeter = (pieces: Piece[], cotis: CotisationDeclaree[], jour: string, borne: string | null) => projectionAnnuelle(
  pieces, cotisationsComptees(cotis, [], 'tresorerie'), jour, false, new Map(), 'tresorerie', [], recettesFactureesVides(),
  CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, borne,
)

describe('SIM-MOIS-Q1 : la projection annualise jusqu’au dernier jour couvert', () => {
  it('le cas de la fiche : 10 000 € de janvier ramenés à 12 mois font 120 000 €, au lieu des 62 069 € d’hier', () => {
    const hier = projeter([piece({})], [], '2027-02-28', null)
    expect(hier.moisEcoules).toBeCloseTo(58 / 30, 10)
    expect(Math.round(hier.caProjete as number)).toBe(62_069)
    expect(hier.couvertJusquAu).toBeNull()
    const borne = projeter([piece({})], [], '2027-02-28', dernierJourCouvertDeLaProjection('2027-02-28', 'tresorerie', SEUL_JANVIER))
    expect(borne).toMatchObject({ moisEcoules: 1, ca: 10_000, caProjete: 120_000, couvertJusquAu: '2027-01-31' })
  })

  it('les recettes et les échéances d’après la borne ne comptent pas : la même période pour les deux', () => {
    const p = projeter(
      [piece({}), piece({ id: 'fev', date_piece: '2027-02-10', montant_ttc: 4_000 })],
      [cotisation({}), cotisation({ id: 'fev', echeance: '2027-02-05' })], '2027-02-28', '2027-01-31',
    )
    expect(p).toMatchObject({ ca: 10_000, cotis: 300, caProjete: 120_000, cotisationsProjetees: 3_600 })
  })

  it('le jour du dernier solde lu : un mois et demi couvert au 15 février', () => {
    const p = projeter([piece({}), piece({ id: 'fev', date_piece: '2027-02-10', montant_ttc: 5_000 })], [], '2027-02-20', '2027-02-15')
    expect(p.moisEcoules).toBeCloseTo(1.5, 10)
    expect(p.caProjete).toBeCloseTo(120_000, 6)
    expect(p.couvertJusquAu).toBe('2027-02-15')
  })

  // diff-16#1 : le 20 mars, le relevé de mars pas encore là, la borne tombe le 28 février ; en 30/360 elle valait 58/30 mois, et la
  // projection surestimait de 3,4 % tout le mois de mars. Une borne au dernier jour d'un mois compte ce mois en entier.
  it('une borne au dernier jour de février : deux mois pleins, 20 000 € ramenés à 120 000 €', () => {
    const fevrier = [piece({}), piece({ id: 'fev', date_piece: '2027-02-10', montant_ttc: 10_000 })]
    const p = projeter(fevrier, [cotisation({}), cotisation({ id: 'fev', echeance: '2027-02-05' })], '2027-03-20', '2027-02-28')
    expect(p).toMatchObject({ moisEcoules: 2, ca: 20_000, caProjete: 120_000, cotis: 600, cotisationsProjetees: 3_600, couvertJusquAu: '2027-02-28' })
    // L'année bissextile : le 29 février aussi.
    const bissextile = projeter(fevrier.map((x) => ({ ...x, date_piece: x.date_piece!.replace('2027', '2028') })), [], '2028-03-20', '2028-02-29')
    expect(bissextile).toMatchObject({ moisEcoules: 2, ca: 20_000, caProjete: 120_000 })
    // Une borne au milieu d'un mois garde le 30/360 : le 15 février, un mois et demi (le cas plus haut).
    expect(projeter(fevrier, [], '2027-03-20', '2027-02-27').moisEcoules).toBeCloseTo(57 / 30, 10)
  })

  it('une borne au jour même ou après lui : le calcul d’hier, la date dite', () => {
    const hier = projeter([piece({})], [], '2027-02-20', null)
    for (const borne of ['2027-02-20', '2027-02-28']) {
      const p = projeter([piece({})], [], '2027-02-20', borne)
      expect(p.caProjete).toBe(hier.caProjete)
      expect(p.couvertJusquAu).toBe('2027-02-20')
    }
  })

  it('en janvier, rien de l’année couvert : les montants « à date » d’hier, rien de projeté, même le 31', () => {
    const p = projeter([piece({ date_piece: '2027-01-10', montant_ttc: 800 })], [cotisation({})], '2027-01-31', '2026-12-31')
    expect(p).toMatchObject({ ca: 800, cotis: 300, moisEcoules: 0, caProjete: null, cotisationsProjetees: null, couvertJusquAu: '2026-12-31' })
    // Hier, le 31 janvier valait un mois : 800 € × 12.
    expect(projeter([piece({ date_piece: '2027-01-10', montant_ttc: 800 })], [], '2027-01-31', null).caProjete).toBe(9_600)
  })

  it('moins d’un mois couvert en janvier : rien de projeté, la borne dite', () => {
    const p = projeter([piece({ date_piece: '2027-01-10', montant_ttc: 800 })], [], '2027-01-28', '2027-01-20')
    expect(p).toMatchObject({ ca: 800, caProjete: null, couvertJusquAu: '2027-01-20' })
  })
})

describe('SIM-MOIS-Q1 : les mots, sous le chiffre', () => {
  it('au cabinet, vouvoyé : les mois couverts, le dernier jour, et ce qui attend son relevé', () => {
    expect(phraseDeLaBorneAuCabinet(2027, '2027-01-31', 1, true)).toBe('D’après les 1,0 mois du 1er janvier au 31/01/2027, dernier jour '
      + 'couvert par un relevé contrôlé sur chaque compte bancaire attendu, ramenés à 12 mois — une règle simple, pas une prévision fine. '
      + 'Ce qui est encaissé ou payé après ce jour attend son relevé.')
    expect(phraseDeLaBorneAuCabinet(2027, '2026-12-31', 0, false)).toBe('Aucun jour de 2027 n’est encore couvert par un relevé contrôlé : '
      + 'la projection attend le relevé de janvier.')
    expect(phraseDeLaBorneAuCabinet(2027, '2027-01-20', 19 / 30, false)).toBe('Moins d’un mois de 2027 est couvert par un relevé contrôlé '
      + '(jusqu’au 20/01/2027) : la projection attend la fin janvier.')
    expect(aLaDateDeLaBorne(2027, '2027-01-31')).toBe('au 31/01/2027')
    expect(aLaDateDeLaBorne(2027, '2026-12-31')).toBe('à date')
    expect(aLaDateDeLaBorne(2027, null)).toBe('à date')
  })

  it('au client, tutoyé, aucun mot du cabinet', () => {
    const phrases = [
      phraseDeLaBorneAuClient(2027, '2027-01-31', 1, true), phraseDeLaBorneAuClient(2027, '2026-12-31', 0, false),
      phraseDeLaBorneAuClient(2027, '2027-01-20', 19 / 30, false),
    ]
    expect(phrases[0]).toBe('D’après les 1,0 mois du 1er janvier au 31/01/2027, le dernier jour couvert par un relevé contrôlé, ramenés '
      + 'à 12 mois — une règle simple, pas une prévision fine. Ce qui est encaissé ou payé après ce jour attend son relevé.')
    expect(phrases[1]).toBe('Aucun jour de 2027 n’est encore couvert par un relevé contrôlé : ta projection s’affichera avec le relevé de janvier.')
    for (const p of phrases) expect(motsDuCabinet(p)).toEqual([])
    expect(aCeJourOuALaBorne(2027, '2027-02-15')).toBe('au 15/02/2027')
    expect(aCeJourOuALaBorne(2027, '2026-12-31')).toBe('à ce jour')
    expect(aCeJourOuALaBorne(2027, null)).toBe('à ce jour')
  })
})

// Filet du 01/01/2027 (filet-projection#2) : un compte dont le premier relevé contrôlé commence le 1er du mois en cours attend ce
// mois-ci (le mois en cours ÉGAL à son premier mois attendu) : il borne. Sans lui, la borne tombe au jour même : la projection
// annualise sur cinq jours que rien ne couvre (un faux bas), et l'écran affirme une couverture que rien n'a importée.
describe('Filet du 01/01/2027 — dernierJourCouvertDeLaProjection : le premier relevé contrôlé au 1er du mois en cours', () => {
  it('janvier importé sans solde, février contrôlé du 01 au 15 : la borne est le 15 février, pas le 20', () => {
    const lignes = [...JANVIER, mvt('cb-1', '2027-02-03', 5_000)]
    const c = comptes([PRINCIPAL], lignes, releves('cb-1', [['2027-02-01', '2027-02-15']], lignes))
    expect(c[0].premierJourControle).toBe('2027-02-01')
    expect(dernierJourCouvertDeLaProjection('2027-02-20', 'tresorerie', c)).toBe('2027-02-15')
  })

  it('un second compte contrôlé pour la première fois du 01 au 10 mars borne encore, le principal allant au 18', () => {
    const lignes = [...JANVIER, mvt('cb-2', '2027-03-05', 50)]
    const controles = [
      ...releves('cb-1', [mois('2027-01'), mois('2027-02'), ['2027-03-01', '2027-03-18']], lignes),
      ...releves('cb-2', [['2027-03-01', '2027-03-10']], lignes),
    ]
    expect(dernierJourCouvertDeLaProjection('2027-03-20', 'tresorerie', comptes([PRINCIPAL, LIVRET], lignes, controles))).toBe('2027-03-10')
  })
})

// Filet du 01/01/2027 (relevé adverse des mutations survivantes, lot F09) : ce que les tests d'avant ne voyaient pas.
describe('Filet du 01/01/2027 — une borne égale au jour même, un 28 février', () => {
  // filet-estimation#3 : une borne au jour même n'est pas « bornée » (le commentaire de `projectionAnnuelle` : la convention du
  // jour même reste le 30/360) — le 28 février vaut 58/30 mois, même couvert jusqu'à ce jour. 20 000 € × 12 × 30 / 58.
  it('couvert jusqu’au 28/02/2027 et lu ce jour-là : 58/30 mois, le calcul d’hier, la borne dite', () => {
    const fevrier = [piece({}), piece({ id: 'fev', date_piece: '2027-02-10', montant_ttc: 10_000 })]
    const p = projeter(fevrier, [], '2027-02-28', '2027-02-28')
    expect(p.moisEcoules).toBeCloseTo(58 / 30, 10)
    expect(p.ca).toBe(20_000)
    expect(p.caProjete).toBe(projeter(fevrier, [], '2027-02-28', null).caProjete)
    expect(p.caProjete).toBeCloseTo(124_137.93, 2)
    expect(p.couvertJusquAu).toBe('2027-02-28')
  })
})
