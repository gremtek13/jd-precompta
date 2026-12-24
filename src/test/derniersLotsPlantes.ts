// LES DERNIERS LOTS PLANTÉS DANS L'ANNÉE TIRÉE (24/12/2026), partagés par le contre-calcul de la 2035 (src/lib/contreCalcul2035.test.ts)
// et le FEC à vingt-deux champs de ces mêmes années (src/lib/fecVingtDeuxChampsDesDerniersLots.test.ts). Chaque cas plante dans
// l'année tirée ce que les lots de décembre ont ajouté aux moteurs, et rend les options de `composer` ; `faits` dit ce que le cabinet
// donne de plus au contre-calcul (les lignes des comptes s'y ajoutent à celles du test).
import { ACHATS, type AnneeTiree, type Classement, type MouvementTire, type Options } from './repetitionTiree'
import type { EcritureLibreDesExports } from '../lib/ecrituresLibresDesExports'
import type { Categorie, Immobilisation, VehiculeDossier } from '../lib/types'
import type { SortieEnBase } from '../lib/sortieDImmobilisationEnBase'
import type { BienDuRegistre, CodeDeLigne, FaitsHorsDuFec } from '../../outils/fec/contreCalcul2035.mjs'

// Les lignes du formulaire des comptes de l'application, pour un FEC à dix-huit champs, qui ne dit pas la ligne : un FAIT de
// classement, que le cabinet donne au contre-calcul comme il le donnerait à un confrère. Chacune citée au formulaire [F].
export const LIGNES_DES_COMPTES: Record<string, CodeDeLigne> = {
  '606100': 'BA', // ligne 8, « Achats »
  '613200': 'BF', // ligne 15, « Loyer et charges locatives »
  '616100': 'BH', // ligne 22, « Primes d'assurances » (la responsabilité civile professionnelle du dossier « Démonstration »)
  '616800': 'BH', // ligne 22, « Primes d'assurances » (l'assurance d'un emprunt)
  '635110': 'JY', // ligne 12, « Contribution économique territoriale » (la CFE du dossier « Démonstration »)
  '625110': 'BJ', // ligne 23, le forfait du barème (cadre 7)
  '627000': 'BN', // ligne 31, « Frais financiers » : la notice, renvoi (14), « notamment » les intérêts — les frais bancaires y sont un choix
  '628000': 'BM', // ligne 30, « Autres frais divers de gestion »
  '628100': 'BY', // ligne 29, « Cotisations syndicales et professionnelles », dont BY de BM (la cotisation ordinale du dossier « Démonstration »)
  '646000': 'BK', // ligne 25, « Charges sociales personnelles », hors CSG-CRDS (renvoi (13))
  '661100': 'BN', // ligne 31, les intérêts d'emprunt (renvoi (14))
  '681100': 'CH', // ligne 41, la dotation, renvoi (20)
  '706000': 'AA', // ligne 1, « Recettes encaissées »
}

export const vehiculesAuBareme = (vs: readonly VehiculeDossier[], annee: number) => vs.filter((v) => v.annee === annee && v.bareme === 'bnc').map((v) => ({
  designation: v.modele ?? undefined, type: v.type, puissance: v.puissance_fiscale, km: v.km_professionnel, electrique: v.motorisation === 'electrique',
}))
/** Le registre, et la sortie de chaque bien sorti, telle que la base la garde : les faits que outils/repetition/enBase.mts lit. */
export const registre = (biens: readonly Immobilisation[], sorties: readonly SortieEnBase[] = []): BienDuRegistre[] => biens.map((b) => {
  const s = sorties.find((x) => x.immobilisation_id === b.id)
  return {
    designation: b.libelle, valeur: b.valeur, miseEnService: b.date_mise_en_service ?? b.date_acquisition, duree: b.duree_annees,
    acquisition: b.date_acquisition,
    ...(s ? { sortie: {
      date: s.date_sortie, prix: s.prix, quotePart: { numerateur: s.quote_part_numerateur, denominateur: s.quote_part_denominateur },
      ...(s.exoneration_numerateur !== null && s.exoneration_denominateur !== null ? { exoneration: { numerateur: s.exoneration_numerateur, denominateur: s.exoneration_denominateur } } : {}),
    } } : {}),
  }
})

// ── Les faits d'une année tirée, et la sortie d'un bien telle que la base la garde ─────────────────────────────────────────
/** Les faits d'une année tirée : la CSG-CRDS des échéances PAYÉES dans l'année (le relevé, ou le compte personnel). */
export function faitsDeLAnneeTiree(a: AnneeTiree, annee: number, sorties: readonly SortieEnBase[] = []): FaitsHorsDuFec {
  const payeeLe = new Map<string, string>()
  for (const m of a.mouvements) if (m.classement.type === 'cotisation') payeeLe.set(m.classement.cotisationId, m.date)
  const csg = a.cotisations.filter((k) => {
    const le = k.paiement_personnel_le ?? payeeLe.get(k.id)
    return le !== undefined && le.startsWith(String(annee))
    // Une échéance remboursée (son montant négatif) rend sa CSG-CRDS : elle se retranche de ce qui est payé dans l'année, comme
    // l'application la compte dans le sens de l'échéance (`csgDansLeSensDe`, lib/cotisationRapprochee.ts) ; le décompte de
    // l'Urssaf l'imprime en positif (24/12/2026 : comptée en plus, BV dépassait de deux fois sa part déductible).
  }).reduce((s, k) => s + ((k.montant_verse ?? k.montant_appele) < 0 ? -1 : 1) * Math.round((k.montant_csg_crds ?? 0) * 100), 0)
  return {
    exercice: annee, csgCrdsPayee: csg / 100, lignesDesComptes: LIGNES_DES_COMPTES,
    bareme: { option: true, compte: '625110', vehicules: vehiculesAuBareme(a.vehicules, annee) },
    immobilisations: registre(a.immobilisations, sorties),
  }
}
export const sortie = (bien: Immobilisation, n: number, o: { date: string; prix: number; nature?: SortieEnBase['nature']; qp?: [number, number]; exo?: [number, number] }): SortieEnBase => ({
  id: `00000000-0000-4000-8063-${String(n).padStart(12, '0')}`, dossier_id: bien.dossier_id, immobilisation_id: bien.id, nature: o.nature ?? 'cession',
  date_sortie: o.date, prix: o.prix, quote_part_numerateur: o.qp?.[0] ?? 1, quote_part_denominateur: o.qp?.[1] ?? 1, base_deductible: null,
  annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: o.exo?.[0] ?? null, exoneration_denominateur: o.exo?.[1] ?? null,
  modifiee_le: '2026-01-10T10:00:00Z',
})

// Ce que les lots de décembre ont ajouté aux moteurs, planté dans l'année tirée (graines 1 et 2) et composé par les vrais
// moteurs (`composer`, ses options des derniers lots) : la 2035 de l'application et le contre-calcul sur son FEC, case par case,
// au centime et à l'euro. L'année tirée porte déjà la note de frais, l'achat payé par la caisse, l'échéance payée du compte
// personnel, la régularisation, le bien repris, l'emprunt, le virement personnel et les crédits de l'assurance maladie associés.
const cat = (n: number, code: string, libelle: string, compte: string, poste: string): Categorie => ({
  id: `00000000-0000-4000-8024-${String(n).padStart(12, '0')}`, dossier_id: D_TIRE, code, libelle, ordre: 200 + n, compte_comptable: compte, poste_2035: poste,
})
export const D_TIRE = '00000000-0000-4000-8000-000000003025'
export const CATEGORIES_DES_DONT = {
  ordre: cat(1, 'ordre', 'Cotisation ordinale', '628100', 'Cotisations syndicales et professionnelles'), // BM dont BY
  collaboration: cat(2, 'collab', 'Redevance de collaboration', '613600', 'Redevances de collaboration'), // BG dont BW
  madelin: cat(3, 'madelin', 'Madelin', '646500', 'Cotisations facultatives Madelin'), // BK dont BZ
  per: cat(4, 'per', 'PER', '646600', "Plan d'épargne retraite"), // BK dont BU
  ij: cat(5, 'ij', 'Indemnités journalières', '758100', 'Indemnités journalières'), // AF et DB
  debours: cat(6, 'debours', 'Débours', '622800', 'Débours'), // AB
  retro: cat(7, 'retro', 'Rétrocessions', '622200', 'Honoraires rétrocédés'), // AC
  generique: cat(8, 'csp', 'Charges sociales personnelles', '646800', 'Charges sociales personnelles'), // BK sans nature
}
export const LIGNES_DES_DONT: Record<string, CodeDeLigne> = {
  '628100': 'BY', '613600': 'BW', '646500': 'BZ', '646600': 'BU', '758100': 'IJ', '622800': 'AB', '622200': 'AC', '646800': 'BK', '637800': 'BS',
}
const mvt = (date: string, libelle: string, montant: number, classement: Classement): MouvementTire => ({ date, libelle, montant, classement })
/** Une écriture libre telle que la base la garde, numérotée dans l'exercice. */
const libre = (numero: number, date: string, lignes: EcritureLibreDesExports['lignes'], o: Partial<EcritureLibreDesExports> = {}): EcritureLibreDesExports => ({
  id: `00000000-0000-4000-8025-${String(numero).padStart(12, '0')}`, dossier_id: D_TIRE, exercice: 2025, numero, date, libelle: `Écriture libre ${numero}`,
  lignes, avec_extourne: false, piece_citee_id: null, version: 1, cree_par: 'cabinet', cree_le: `${date}T10:00:00Z`, modifie_par: null, modifie_le: null, ...o,
})
const ligneLibre = (compte: string, sens: 'debit' | 'credit', centimes: number, poste: string | null = null) => ({ compte, sens, centimes, poste_2035: poste, compte_lib: null })

export interface CasPlante {
  nom: string
  planter: (a: AnneeTiree) => Options
  /** Les faits de plus que le cabinet donne au contre-calcul. */
  faits?: (a: AnneeTiree, cases: Record<string, number>) => Partial<FaitsHorsDuFec>
  /** Les cases que le cas doit remplir, pour qu'un cas vide ne prouve rien. */
  remplit: string[]
}
export const CAS_PLANTES: CasPlante[] = [
  {
    nom: 'une pièce à part non déductible (un repas, PARTND), une autre à usage mixte, l’achat payé par la caisse, la note de frais',
    planter: (a) => {
      const [p1, p2] = a.pieces.filter((p) => p.type_piece === 'achat' && p.categorie_id === ACHATS.id && p.montant_ttc! > 50)
      // Et la même part sur l'achat payé en espèces par la caisse, et sur la note de frais de l'exploitant (comptée à sa date).
      const especes = a.pieces.find((x) => x.tiers === 'Fournisseur 7')!
      return { partsPersonnelles: new Map([[p1.id, Math.round(p1.montant_ttc! * 100 * 0.3)], [p2.id, Math.round(p2.montant_ttc! * 100) - 1234],
        [especes.id, 1_001], [a.noteDeFrais.id, Math.round(a.noteDeFrais.montant_ttc! * 50)]]) }
    },
    remplit: ['BA'],
  },
  {
    nom: 'un prélèvement rejeté puis repris, rapproché de sa pièce',
    planter: (a) => {
      const p = a.pieces.find((x) => x.type_piece === 'achat' && x.categorie_id === ACHATS.id && x.date_piece! < '2025-10-01')!
      a.mouvements.push(mvt('2025-10-20', 'REJET PRLV FOURNISSEUR', p.montant_ttc!, { type: 'piece', pieceId: p.id }),
        mvt('2025-11-04', 'PRLV FOURNISSEUR REPRESENTE', -p.montant_ttc!, { type: 'piece', pieceId: p.id }))
      return {}
    },
    remplit: ['BA'],
  },
  {
    nom: 'la CFP et la CURPS d’une échéance de l’Urssaf en BS, payée du relevé et du compte personnel',
    planter: (a) => {
      const mai = a.cotisations.find((k) => k.organisme === 'urssaf' && k.echeance === '2025-05-05')!
      const octobre = a.cotisations.find((k) => k.paiement_personnel_le !== null)!
      mai.montant_autres_impots = 116.37
      octobre.montant_autres_impots = 24.5
      return {}
    },
    faits: () => ({ cfpCurpsEnBS: true }),
    remplit: ['BS', 'BK', 'BT'],
  },
  {
    nom: 'les cases « dont » (BY, BW, BZ, BU, DB), les débours et les rétrocessions (AB, AC), une charge sociale sans nature',
    planter: (a) => {
      a.categoriesEnPlus = Object.values(CATEGORIES_DES_DONT)
      const k = CATEGORIES_DES_DONT
      a.mouvements.push(
        mvt('2025-05-12', 'PRLV ORDRE', -320.5, { type: 'categorie', categorie: k.ordre }),
        mvt('2025-07-11', 'VIR REDEVANCE', -451.49, { type: 'categorie', categorie: k.collaboration }),
        mvt('2025-09-15', 'PRLV MADELIN', -600.5, { type: 'categorie', categorie: k.madelin }),
        mvt('2025-09-16', 'PRLV PER', -250.5, { type: 'categorie', categorie: k.per }),
        mvt('2025-10-14', 'VIR IJ', 900.49, { type: 'categorie', categorie: k.ij }),
        mvt('2025-11-13', 'DEBOURS PATIENT', -40.5, { type: 'categorie', categorie: k.debours }),
        mvt('2025-11-14', 'VIR RETROCESSION', -1200.5, { type: 'categorie', categorie: k.retro }),
        mvt('2025-12-10', 'PRLV PREVOYANCE', -75.5, { type: 'categorie', categorie: k.generique }),
      )
      return {}
    },
    faits: () => ({ bkSansNature: 75.5 }),
    remplit: ['BY', 'BW', 'BZ', 'BU', 'DB', 'AB', 'AC', 'BT'],
  },
  {
    nom: 'un mouvement ventilé : un achat et une part personnelle',
    planter: (a) => {
      a.mouvements.push(mvt('2025-07-18', 'CB MAGASIN', -300.37, { type: 'ventile', parts: [{ categorie: ACHATS, montant: -200.25 }, { categorie: null, montant: -100.12 }] }))
      return {}
    },
    remplit: ['BA'],
  },
  {
    nom: 'trois écritures libres : une sous un poste, une hors de la 2035, une qui contre-passe la première',
    planter: () => ({ ecrituresLibres: [
      libre(1, '2025-06-30', [ligneLibre('606100', 'debit', 15_050, 'Achats'), ligneLibre('108000', 'credit', 15_050)]),
      libre(2, '2025-09-30', [ligneLibre('658900', 'debit', 5_000), ligneLibre('108000', 'credit', 5_000)]),
      libre(3, '2025-11-30', [ligneLibre('606100', 'credit', 15_050, 'Achats'), ligneLibre('108000', 'debit', 15_050)], { contre_passe_id: '00000000-0000-4000-8025-000000000001' }),
      libre(4, '2025-12-15', [ligneLibre('706000', 'credit', 30_049, 'Recettes'), ligneLibre('108000', 'debit', 30_049)]),
      // Hors de la 2035 sur un compte que les achats emploient aussi : le classement par compte ne la dit pas, l'écriture si.
      libre(5, '2025-12-20', [ligneLibre('606100', 'debit', 8_000), ligneLibre('108000', 'credit', 8_000)]),
    ] }),
    faits: () => ({ lignesDesComptes: { '658900': 'hors' }, piecesHorsDeLa2035: ['EL2025-0005'] }),
    remplit: ['BA', 'AA'],
  },
  {
    nom: 'une voiture particulière du registre aux frais réels, au-delà du plafond (CC reçue de l’application)',
    planter: (a) => {
      a.vehicules = []
      a.immobilisations.push({ id: '00000000-0000-4000-8007-000000000009', dossier_id: D_TIRE, piece_id: null, nature_id: a.immobilisations[0].nature_id,
        libelle: 'Voiture fictive', valeur: 42_000, date_acquisition: '2025-02-01', date_mise_en_service: '2025-02-01', duree_annees: 5, created_at: '2025-02-02T10:00:00Z' })
      return { vehiculesAuReel: [{ id: '00000000-0000-4000-8026-000000000001', dossier_id: D_TIRE, annee: 2025, immobilisation_id: '00000000-0000-4000-8007-000000000009',
        libelle: null, genre: 'voiture_particuliere', norme_co2: 'wltp', co2: 150, premiere_mise_en_circulation: '2025-02-01', part_pro_numerateur: 3, part_pro_denominateur: 4,
        loyer_non_deductible: null, loyers_de_l_annee: null, location_debut: null, location_fin: null, cree_par: null, cree_le: '2025-12-31T10:00:00Z', modifiee_le: '2025-12-31T10:00:00Z' }] }
    },
    faits: (_a, cases) => ({ saisies: { CC: cases.CC } }),
    remplit: ['CC', 'CH'],
  },
  {
    nom: 'une régularisation remboursée par l’Urssaf (un crédit du relevé), sa CSG-CRDS comprise',
    planter: (a) => {
      const k = { ...a.cotisations[0], id: '00000000-0000-4000-8003-000000000099', echeance: '2025-09-22', montant_appele: -300.4, montant_verse: -300.4,
        montant_csg_crds: 90.35, annee_payee: 2024, nature: 'regularisation' as const, paiement_personnel_le: null, created_at: '2025-09-22T08:00:00Z' }
      a.cotisations.push(k)
      a.mouvements.push(mvt('2025-09-24', 'VIR URSSAF REMBOURSEMENT', 300.4, { type: 'cotisation', cotisationId: k.id }))
      return {}
    },
    remplit: ['BK', 'BV'],
  },
]
