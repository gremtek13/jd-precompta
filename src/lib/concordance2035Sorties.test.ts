import { describe, expect, it } from 'vitest'
import { ecritureDeLaDotation } from './amortissements'
import { ecritureDuMouvement } from './affectationBanque'
import {
  concordance2035, effetDesSortiesDitesAPart, horsDesLignesDeLaSortie, LIBELLES_MOTIFS, ouAgir, phraseDeLEcart,
  SORTIES_ABSENTES_DE_LA_CONCORDANCE, sortiesDeLaConcordance, type SortiesDeLaConcordance,
} from './concordance2035'
import { calculerDeclaration2035 } from './declaration2035'
import { ecritureDeLaSortie, type ComptesDeLaSortie } from './ecrituresDeLaSortie'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { partsDuReleve } from './partsDuReleve'
import { PLAN_PAR_DEFAUT, type PlanComptable } from './planComptable'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { sortieAJugerDeLaLigne, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { Categorie, EcritureBrouillon, Immobilisation, LigneBancaire } from './types'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { NON_VALIDEE } from '../test/ecritures'
import { ventesFactureesVides } from '../test/ventesFacturees'

// LA CONCORDANCE DE LA 2035 AVEC L'ÉCRITURE D'UNE SORTIE DU REGISTRE (conception 63, § 8 et § 9). Les écritures viennent du VRAI
// compositeur (`ecritureDeLaSortie`, la règle que `ecrire_sortie_d_immobilisation` recompose) et la 2035 du vrai moteur, les sorties
// lues : une sortie écrite à jour concorde, son effet sur le résultat des écritures dit à part ; chaque cas suivant défait une chose.
// Le premier cas est celui du dossier de démonstration (outils/demonstration/, DEMO-1210G) : la table reprise de 2022, 4 352,14 €,
// cinq ans, mise au rebut le 15/10/2026 — le complément de dotation de 686,67 €, la valeur nette de 328,83 € au 657.

// Le plan par défaut ne porte pas les rôles de la sortie (ils sont facultatifs au type) : ceux du catalogue (lib/rolesDeLaSortie.ts).
const PLAN: PlanComptable = { ...PLAN_PAR_DEFAUT, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000' }
const COMPTES: ComptesDeLaSortie = {
  dotations_amortissements: PLAN.dotations_amortissements, exploitant: PLAN.exploitant,
  valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000',
}
const CONTEXTE = { piecesValidees: new Set<string>(), piecesImmobilisees: new Set<string>(), mouvementsDesVentesFacturees: new Set<string>() }

const TABLE: Immobilisation = {
  id: 'i-table', dossier_id: 'd1', piece_id: null, nature_id: 'n-mobilier', libelle: 'Table fictive reprise', valeur: 4352.14,
  date_acquisition: '2022-03-01', date_mise_en_service: '2022-03-01', duree_annees: 5, created_at: '2025-01-02T09:00:00Z',
}
const ORDINATEUR: Immobilisation = {
  id: 'i-ordi', dossier_id: 'd1', piece_id: null, nature_id: 'n-info', libelle: 'Ordinateur', valeur: 3000,
  date_acquisition: '2025-01-01', date_mise_en_service: null, duree_annees: 3, created_at: '2025-01-02T09:00:00Z',
}
const COMPTE_IMMO: Record<string, string> = { 'i-table': '215400', 'i-ordi': '218300', 'i-repris': '218300' }

const sortie = (o: Partial<SortieEnBase>): SortieEnBase => ({
  id: 's-1', dossier_id: 'd1', immobilisation_id: 'i-table', nature: 'mise_au_rebut', date_sortie: '2026-10-15', prix: 0,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
  exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: '2026-10-16T09:00:00Z', ...o,
})

let numero = 0
const ligne = (o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
  id: `e${++numero}`, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, immobilisation_id: null, vehicule_id: null,
  declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, date: '2026-10-15', compte: '000000', libelle: 'écriture', montant: 0,
  sens: 'debit', statut: 'proposee', created_at: '2026-10-16T09:00:00Z', encaissement_id: null, facture_id: null, sortie_id: null, ...o,
})

/** L'écriture d'une sortie telle que la base la garde : les lignes du compositeur, datées du jour de la sortie, sous `sortie_id`. */
function ecriteDeLaSortie(s: SortieEnBase, bien: Immobilisation, ouverture: string | null = null): EcritureBrouillon[] {
  const e = ecritureDeLaSortie({
    sortie: sortieAJugerDeLaLigne(bien, s), libelleDuBien: bien.libelle, compteImmobilisation: COMPTE_IMMO[bien.id], mode: 'tresorerie',
    ouverture, frontiere: null, aujourdhui: '2026-12-10', comptes: COMPTES,
  })
  if (e.refus !== null) throw new Error(e.refus)
  return e.lignes.map((l) => ligne({ sortie_id: s.id, date: s.date_sortie, compte: l.compte, sens: l.sens, montant: l.montant, libelle: l.libelle }))
}
/** La dotation du 31 décembre écrite au brouillon, comme `ecrire_dotation_amortissement` la garde. */
const dotationEcrite = (bien: Immobilisation, annee: number): EcritureBrouillon[] => ecritureDeLaDotation(bien, COMPTE_IMMO[bien.id], annee, null, PLAN)
  .map((l) => ligne({ immobilisation_id: bien.id, date: `${annee}-12-31`, compte: l.compte, sens: l.sens, montant: l.montant, libelle: l.libelle }))

const categories: Categorie[] = [
  { id: 'c-cession', libelle: 'Prix de cession', compte_comptable: '757000', poste_2035: null },
  { id: 'c-cession-recette', libelle: 'Prix de cession en recette', compte_comptable: '757000', poste_2035: 'Recettes' },
] as Categorie[]
const credit = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l-prix', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-07-03', libelle: 'VIR ACHETEUR', montant: 2500, statut: 'rapprochee',
  piece_id: null, cotisation_id: null, categorie_id: 'c-cession', taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
  libelle_brut: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null,
  ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-07-04T09:00:00Z',
  encaissements_de_factures: false, ...o,
})
const ecritureDuCredit = (l: LigneBancaire) => ecritureDuMouvement(l, '757000', null, PLAN)
  .map((x) => ligne({ ligne_bancaire_id: l.id, date: l.date, compte: x.compte, sens: x.sens, montant: x.montant, libelle: x.libelle }))

function declaration(annee: number, biens: Immobilisation[], sorties: SortiesDuRegistre, releve: LigneBancaire[] = []) {
  return calculerDeclaration2035(
    annee, [], categories, biens, [], [], false, new Map(), partsDuReleve(releve, categories, [], false), [], PLAN,
    ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, sorties, VEHICULES_AU_REEL_ABSENTS,
  )
}

/** La 2035 et la concordance d'un exercice, sur les MÊMES sorties lues, comme l'écran de Clôture. */
function concorder(annee: number, biens: Immobilisation[], sorties: SortieEnBase[], ecritures: EcritureBrouillon[], o: {
  releve?: LigneBancaire[]; ouverture?: string | null; plan?: PlanComptable; concordance?: SortiesDeLaConcordance
} = {}) {
  const lues: SortiesDuRegistre = { etat: 'lues', sorties }
  const d = declaration(annee, biens, lues, o.releve)
  return {
    d,
    c: concordance2035(d, ecritures, CONTEXTE, o.ouverture ?? null, o.concordance ?? sortiesDeLaConcordance(lues, biens, o.plan ?? PLAN, null)),
  }
}
const motifs = (c: ReturnType<typeof concordance2035>) => c.ecarts.map((e) => [e.cle, e.motif, e.declaration, e.ecritures])

describe('la concordance lit l’écriture de la sortie d’un bien (conception 63)', () => {
  const REBUT = sortie({})

  it('le cas de la démonstration : la mise au rebut écrite à jour concorde, la valeur nette dite à part', () => {
    const brouillon = [...dotationEcrite(TABLE, 2025), ...ecriteDeLaSortie(REBUT, TABLE)]
    expect(brouillon.filter((l) => l.sortie_id).map((l) => [l.compte, l.sens, l.montant])).toEqual([
      ['681100', 'debit', 686.67], ['281540', 'credit', 686.67], ['281540', 'debit', 4023.31], ['657000', 'debit', 328.83], ['215400', 'credit', 4352.14],
    ])
    const { d, c } = concorder(2026, [TABLE], [REBUT], brouillon)
    expect(d.contributions.map((x) => [x.source.type, x.compte, x.centimes])).toEqual([['bien', '681100', 68667]])
    expect(c.ecarts).toEqual([])
    expect(c.concorde).toBe(true)
    expect(c.sortiesDitesAPart).toEqual([{ cle: 'sortie:s-1', sortieId: 's-1', libelle: 'Mise au rebut — Table fictive reprise', date: '2026-10-15', effet: -328.83 }])
    expect(effetDesSortiesDitesAPart(c)).toEqual({ sorties: 1, resultat: -328.83 })
    // Les deux résultats s'écartent de la valeur nette, et d'elle seule : la moins-value va en CK.
    expect(Math.round((c.ecritures.resultat - c.declaration.resultat) * 100)).toBe(-32883)
    expect(d.plusEtMoinsValues?.report2035B).toEqual({ case: 'CK', montant: 32883 })
  })

  it('sans les sorties, la concordance d’hier : les trois écarts relevés sur la démonstration le 10/12/2026', () => {
    const brouillon = [...dotationEcrite(TABLE, 2025), ...ecriteDeLaSortie(REBUT, TABLE)]
    const { c } = concorder(2026, [TABLE], [REBUT], brouillon, { concordance: SORTIES_ABSENTES_DE_LA_CONCORDANCE })
    expect(c.ecarts.map((e) => [e.reference.type, e.motif, e.declaration, e.ecritures])).toEqual([
      ['bien', 'sans_ecriture', -686.67, 0], ['ecriture', 'sans_justificatif', 0, -686.67], ['ecriture', 'sans_justificatif', 0, -328.83],
    ])
    expect(c).not.toHaveProperty('sortiesDitesAPart')
  })

  it('une cession avec plus-value, en trésorerie : la valeur nette au 657, le prix au relevé, la plus-value en CB', () => {
    const cession = sortie({ id: 's-2', immobilisation_id: 'i-ordi', nature: 'cession', date_sortie: '2026-07-01', prix: 2500 })
    const brouillon = ecriteDeLaSortie(cession, ORDINATEUR)
    // En trésorerie, ni le 462 ni le 757 dans l'écriture : le prix entre par le relevé (SORTIE3-Q3).
    expect(brouillon.map((l) => [l.compte, l.sens, l.montant])).toEqual([
      ['681100', 'debit', 500], ['281830', 'credit', 500], ['281830', 'debit', 1500], ['657000', 'debit', 1500], ['218300', 'credit', 3000],
    ])
    const { d, c } = concorder(2026, [ORDINATEUR], [cession], brouillon)
    expect(c.ecarts).toEqual([])
    expect(c.sortiesDitesAPart?.map((s) => [s.libelle, s.effet])).toEqual([['Cession — Ordinateur', -1500]])
    expect(d.plusEtMoinsValues?.report2035B).toEqual({ case: 'CB', montant: 100000 })
  })

  it('une cession avec moins-value : le même 657, la moins-value en CK ; la quote-part ne joue que dans la 2035', () => {
    const cession = sortie({ id: 's-3', immobilisation_id: 'i-ordi', nature: 'cession', date_sortie: '2026-07-01', prix: 1000, quote_part_numerateur: 2, quote_part_denominateur: 3 })
    const { d, c } = concorder(2026, [ORDINATEUR], [cession], ecriteDeLaSortie(cession, ORDINATEUR))
    expect(c.ecarts).toEqual([])
    expect(c.sortiesDitesAPart?.map((s) => s.effet)).toEqual([-1500])
    expect(d.plusEtMoinsValues?.report2035B).toEqual({ case: 'CK', montant: 33333 })
  })

  it('le prix encaissé au relevé et classé au 757 sans poste : rangé à part, pas une recette (CONC-SORTIE-Q1 (A)) ; avec un poste, compté deux fois', () => {
    const cession = sortie({ id: 's-2', immobilisation_id: 'i-ordi', nature: 'cession', date_sortie: '2026-07-01', prix: 2500 })
    const prix = credit({})
    const sansPoste = concorder(2026, [ORDINATEUR], [cession], [...ecriteDeLaSortie(cession, ORDINATEUR), ...ecritureDuCredit(prix)], { releve: [prix] })
    expect(sansPoste.d.totalRecettes).toBe(0)
    expect(motifs(sansPoste.c)).toEqual([])
    expect(sansPoste.c.prixDitsAPart?.map((p) => [p.cle, p.effet])).toEqual([['mouvement:l-prix', 2500]])
    // Le même crédit l'année d'un retrait seul : aucun prix à encaisser, la valeur vénale est dans l'écriture de la sortie.
    const retrait = sortie({ id: 's-5', immobilisation_id: 'i-ordi', nature: 'retrait', date_sortie: '2026-07-01', prix: 2500 })
    const sansPrix = concorder(2026, [ORDINATEUR], [retrait], [...ecriteDeLaSortie(retrait, ORDINATEUR), ...ecritureDuCredit(prix)], { releve: [prix] })
    expect(motifs(sansPrix.c)).toEqual([['mouvement:l-prix', 'prix_de_cession_encaisse', 0, 2500]])
    expect(sansPrix.c).not.toHaveProperty('prixDitsAPart')
    expect(phraseDeLEcart(sansPrix.c.ecarts[0])).toMatch(/plus ou moins-value de la sortie \(CB ou CK\)\. Il ne se range en « prix de cession encaissé » que dans la limite/)
    expect(ouAgir(sansPrix.c.ecarts[0])).toBe('Banque')
    const enRecette = credit({ categorie_id: 'c-cession-recette' })
    const deuxFois = concorder(2026, [ORDINATEUR], [cession], [...ecriteDeLaSortie(cession, ORDINATEUR), ...ecritureDuCredit(enRecette)], { releve: [enRecette] })
    expect(deuxFois.d.totalRecettes).toBe(2500)
    // L'écriture porte ce que la 2035 compte : sans la règle, la source concorderait.
    expect(motifs(deuxFois.c)).toEqual([['mouvement:l-prix', 'prix_de_cession_en_recette', 2500, 2500]])
    expect(LIBELLES_MOTIFS.prix_de_cession_en_recette).toBe('prix de cession compté en recette')
  })

  it('une reprise dans le patrimoine privé : la valeur vénale au 757, face à l’exploitant, dite avec la valeur nette', () => {
    const retrait = sortie({ id: 's-4', immobilisation_id: 'i-ordi', nature: 'retrait', date_sortie: '2026-07-01', prix: 1800 })
    const brouillon = ecriteDeLaSortie(retrait, ORDINATEUR)
    expect(brouillon.filter((l) => /^7/.test(l.compte)).map((l) => [l.compte, l.sens, l.montant])).toEqual([['757000', 'credit', 1800]])
    const { c } = concorder(2026, [ORDINATEUR], [retrait], brouillon)
    expect(c.ecarts).toEqual([])
    expect(c.sortiesDitesAPart?.map((s) => [s.libelle, s.effet])).toEqual([['Reprise dans le patrimoine privé — Ordinateur', 300]])
  })

  it('un bien repris avec son cumul : le plan continué depuis l’ancien tableau, la valeur nette de la composition', () => {
    const repris: Immobilisation = {
      ...ORDINATEUR, id: 'i-repris', libelle: 'Échographe repris', valeur: 6000, date_acquisition: '2022-07-01', duree_annees: 5,
      cumul_repris: 2000, cumul_repris_au: '2024-12-31',
    }
    const rebut = sortie({ id: 's-5', immobilisation_id: 'i-repris', date_sortie: '2026-04-01' })
    const brouillon = ecriteDeLaSortie(rebut, repris, '2025-01-01')
    const { c } = concorder(2026, [repris], [rebut], brouillon, { ouverture: '2025-01-01' })
    expect(c.ecarts).toEqual([])
    const nette = brouillon.find((l) => l.compte === '657000')!.montant
    expect(c.sortiesDitesAPart?.map((s) => s.effet)).toEqual([-nette])
    // Daté d'un autre jour que la veille de l'ouverture, le cumul ne se compose pas : la sortie ne s'écrit pas.
    const malDate = { ...repris, cumul_repris_au: '2023-12-31' }
    const refusee = concorder(2026, [malDate], [rebut], [], { ouverture: '2025-01-01' }).c
    expect(refusee.ecarts.map((e) => [e.motif, e.libelle, e.date])).toEqual([['sortie_refusee', 'Mise au rebut — Échographe repris', '2026-04-01']])
    expect(ouAgir(refusee.ecarts[0])).toBe('Immobilisations')
  })

  it('une sortie pas écrite : un écart nommé par le bien et le jour, et la dotation du 31 décembre écrite à sa place', () => {
    const { c } = concorder(2026, [TABLE], [REBUT], [])
    expect(motifs(c)).toEqual([['sortie:s-1', 'sortie_a_ecrire', -1015.5, 0]])
    expect(c.ecarts[0].libelle).toBe('Mise au rebut — Table fictive reprise')
    expect(c.ecarts[0].date).toBe('2026-10-15')
    expect(c.ecarts[0].comptesDeclaration).toEqual(['681100', '657000'])
    expect(phraseDeLEcart(c.ecarts[0])).toMatch(/« Écrire la sortie »/)
    expect(ouAgir(c.ecarts[0])).toBe('Immobilisations')
    expect(c.concorde).toBe(false)
    expect(c.sortiesDitesAPart).toEqual([])
    // L'ancienne façon : la dotation entière au 31/12/2026, que la base refuse désormais et qui ne se doit plus.
    const dHier = concorder(2026, [TABLE], [REBUT], dotationEcrite(TABLE, 2026)).c
    expect(dHier.ecarts.map((e) => [e.cle, e.motif])).toEqual([['sortie:s-1', 'sortie_a_ecrire'], ['bien:i-table', 'dotation_apres_la_sortie']])
    expect(ouAgir(dHier.ecarts[1])).toBe('Immobilisations')
    expect(phraseDeLEcart(dHier.ecarts[1])).toMatch(/À retirer/)
  })

  it('une écriture périmée — le prix d’un retrait changé, la valeur du bien corrigée — est à réécrire', () => {
    const retrait = sortie({ id: 's-4', immobilisation_id: 'i-ordi', nature: 'retrait', date_sortie: '2026-07-01', prix: 1800 })
    const ecriteHier = ecriteDeLaSortie(retrait, ORDINATEUR)
    const prixChange = concorder(2026, [ORDINATEUR], [{ ...retrait, prix: 2000 }], ecriteHier).c
    expect(motifs(prixChange)).toEqual([['sortie:s-4', 'sortie_a_reecrire', 0, -200]])
    expect(phraseDeLEcart(prixChange.ecarts[0])).toMatch(/« Réécrire la sortie »/)
    const valeurCorrigee = concorder(2026, [{ ...ORDINATEUR, valeur: 3600 }], [retrait], ecriteHier).c
    expect(valeurCorrigee.ecarts.map((e) => e.motif)).toEqual(['sortie_a_reecrire'])
    // Une ligne de plus sur le 657, compensée au 757 : le total est le même, les comptes non — jamais un net à l'aveugle.
    const compensee = [...ecriteHier, ligne({ sortie_id: 's-4', date: '2026-07-01', compte: '657000', sens: 'debit', montant: 100 }),
      ligne({ sortie_id: 's-4', date: '2026-07-01', compte: '757000', sens: 'credit', montant: 100 })]
    expect(concorder(2026, [ORDINATEUR], [retrait], compensee).c.ecarts.map((e) => e.motif)).toEqual(['sortie_a_reecrire'])
  })

  it('deux biens sortis : chacun rapproché du sien, jamais l’un compensé par l’autre', () => {
    const rebut = REBUT
    const cession = sortie({ id: 's-2', immobilisation_id: 'i-ordi', nature: 'cession', date_sortie: '2026-07-01', prix: 2500 })
    const ensemble = [...ecriteDeLaSortie(rebut, TABLE), ...ecriteDeLaSortie(cession, ORDINATEUR)]
    expect(concorder(2026, [TABLE, ORDINATEUR], [rebut, cession], ensemble).c.ecarts).toEqual([])
    // La valeur nette de la table portée par l'écriture de l'ordinateur, et inversement : chaque total d'écriture change, la somme
    // non. Les deux sorties sont à réécrire.
    const croisees = ensemble.map((l) => (l.compte === '657000' ? { ...l, sortie_id: l.sortie_id === 's-1' ? 's-2' : 's-1' } : l))
    expect(concorder(2026, [TABLE, ORDINATEUR], [rebut, cession], croisees).c.ecarts.map((e) => [e.cle, e.motif]).sort())
      .toEqual([['sortie:s-1', 'sortie_a_reecrire'], ['sortie:s-2', 'sortie_a_reecrire']])
  })

  it('l’année suivante : rien à dire de la sortie, et une dotation écrite après elle est un écart', () => {
    const brouillon = [...dotationEcrite(TABLE, 2025), ...ecriteDeLaSortie(REBUT, TABLE)]
    const { d, c } = concorder(2027, [TABLE], [REBUT], brouillon)
    expect(d.contributions).toEqual([])
    expect(c.ecarts).toEqual([])
    expect(c.sortiesDitesAPart).toEqual([])
    const apres = concorder(2027, [TABLE], [REBUT], [...brouillon, ...dotationEcrite(TABLE, 2027)]).c
    expect(apres.ecarts.map((e) => [e.cle, e.motif])).toEqual([['bien:i-table', 'dotation_apres_la_sortie']])
    // L'année d'avant, la dotation entière, comme hier.
    expect(concorder(2025, [TABLE], [REBUT], brouillon).c.ecarts).toEqual([])
  })

  it('l’écriture d’une sortie datée d’un autre exercice que la sortie (reportée depuis) est à réécrire', () => {
    const ecriteEn2026 = ecriteDeLaSortie(REBUT, TABLE)
    const reportee = { ...REBUT, date_sortie: '2027-01-15' }
    const c2026 = concorder(2026, [TABLE], [reportee], ecriteEn2026).c
    expect(c2026.ecarts.map((e) => [e.cle, e.motif])).toEqual([['sortie:s-1', 'sortie_a_reecrire'], ['bien:i-table', 'sans_ecriture']])
  })

  it('un plan qui ne porte pas le 657 : aucune sortie ne concorde, elle ne s’écrit pas', () => {
    const sansRoles: PlanComptable = PLAN_PAR_DEFAUT
    const { c } = concorder(2026, [TABLE], [REBUT], ecriteDeLaSortie(REBUT, TABLE), { plan: sansRoles })
    expect(c.ecarts.map((e) => e.motif)).toEqual(['sortie_refusee'])
  })
})

describe('ce que l’écriture d’une sortie porte en plus de la 2035, confronté au compositeur', () => {
  // `horsDesLignesDeLaSortie` redit, en comptes de résultat, la règle de `ecritureDeLaSortie` en trésorerie : la valeur nette du bien
  // entier jusqu'à la veille au 657, la valeur vénale d'un retrait au 757. Un balayage de dates, de natures et de prix.
  const comptes = { valeurNette: COMPTES.valeur_des_immobilisations_cedees, produits: COMPTES.produits_des_cessions }
  const natures = ['cession', 'mise_au_rebut', 'retrait'] as const
  const dates = ['2025-01-01', '2025-02-28', '2025-03-01', '2026-06-30', '2026-12-31', '2027-12-31', '2028-06-15']
  it.each(natures.flatMap((nature) => dates.flatMap((date) => [0, 123.45, 5000].map((prix) => ({ nature, date, prix })))))(
    '$nature le $date à $prix €', ({ nature, date, prix }) => {
      const s = sortie({ immobilisation_id: 'i-ordi', nature, date_sortie: date, prix })
      const composee = ecritureDeLaSortie({
        sortie: sortieAJugerDeLaLigne(ORDINATEUR, s), libelleDuBien: 'x', compteImmobilisation: '218300', mode: 'tresorerie', ouverture: null, frontiere: null,
        aujourdhui: '2030-01-01', comptes: COMPTES,
      })
      if (composee.refus !== null) throw new Error(composee.refus)
      const attendu = new Map<string, number>()
      for (const l of composee.lignes) {
        if (l.compte !== '657000' && l.compte !== '757000') continue
        attendu.set(l.compte, (attendu.get(l.compte) ?? 0) + Math.round(l.montant * 100) * (l.sens === 'credit' ? 1 : -1))
      }
      expect(horsDesLignesDeLaSortie(s, ORDINATEUR, null, null, comptes)).toEqual(attendu)
    })
})

describe('une sortie qui ne se compose pas, ou d’avant l’ouverture', () => {
  const comptes = { valeurNette: '657000', produits: '757000' }
  it('une sortie que ses refus retiennent ne dit rien de ses lignes (nulle)', () => {
    // Datée avant l'acquisition, ou d'une quote-part impossible : le compositeur refuserait, la concordance ne devine pas.
    expect(horsDesLignesDeLaSortie(sortie({ immobilisation_id: 'i-ordi', date_sortie: '2024-12-31' }), ORDINATEUR, null, null, comptes)).toBeNull()
    expect(horsDesLignesDeLaSortie(sortie({ immobilisation_id: 'i-ordi', quote_part_numerateur: 3, quote_part_denominateur: 2 }), ORDINATEUR, null, null, comptes))
      .toBeNull()
  })
  it('une sortie d’avant l’ouverture est dans les à-nouveaux : rien de plus à écrire', () => {
    expect(horsDesLignesDeLaSortie(sortie({ immobilisation_id: 'i-ordi', date_sortie: '2025-06-30' }), ORDINATEUR, '2026-01-01', null, comptes))
      .toEqual(new Map())
  })
})

// FILET DU 01/01/2027 — ce que les tests d'hier ne voyaient pas de la concordance d'une sortie (relevé adverse
// filet-2035-concordance#1 à #4). L'ORDINATEUR : 3 000 €, trois ans depuis le 01/01/2025, 1 000 € par an, 500 € au 30/06/2026.
describe('Filet du 01/01/2027 — la concordance d’une sortie', () => {
  const comptes = { valeurNette: '657000', produits: '757000' }

  it('filet-2035-concordance#1 : un compte que seule la composition attend (le 757 d’un retrait) se confronte aussi à l’écrit', () => {
    // Cession écrite le 01/07/2026 (681100 D 500, 657000 D 1 500), puis changée en reprise dans le patrimoine privé à 1 800 € sans
    // « Réécrire la sortie ». La composition attend 657000 −1 500 € et 757000 +1 800 € ; l'écrit ne porte pas le 757.
    // La 2035 : la dotation jusqu'à la veille, −500 €, plus l'attendu (+300 €) = −200 € ; l'écrit : −500 − 1 500 = −2 000 €.
    const cession = sortie({ id: 's-4', immobilisation_id: 'i-ordi', nature: 'cession', date_sortie: '2026-07-01', prix: 2500 })
    const { c } = concorder(2026, [ORDINATEUR], [{ ...cession, nature: 'retrait', prix: 1800 }], ecriteDeLaSortie(cession, ORDINATEUR))
    expect(motifs(c)).toEqual([['sortie:s-4', 'sortie_a_reecrire', -200, -2000]])
    expect(c.concorde).toBe(false)
    expect(c.sortiesDitesAPart).toEqual([])
    // Une sortie du 1er janvier jamais écrite : aucune dotation jusqu'à la veille, rien de déclaré ni d'écrit ; la valeur nette,
    // 3 000 − 1 000 = 2 000 €, que seule la composition attend au 657, manque au brouillon.
    const premierJanvier = sortie({ id: 's-6', immobilisation_id: 'i-ordi', date_sortie: '2026-01-01' })
    const jamaisEcrite = concorder(2026, [ORDINATEUR], [premierJanvier], []).c
    expect(motifs(jamaisEcrite)).toEqual([['sortie:s-6', 'sortie_a_ecrire', -2000, 0]])
    expect(jamaisEcrite.concorde).toBe(false)
  })

  it('filet-2035-concordance#2 : une sortie datée du jour même de l’ouverture s’écrit, comme le compositeur l’écrit', () => {
    // Le compositeur ne tient dans les à-nouveaux qu'une sortie STRICTEMENT avant l'ouverture (ecrituresDeLaSortie.ts). Le rebut du
    // 01/01/2026, ouverture 01/01/2026 : la valeur nette au 31/12/2025, 3 000 − 1 000 = 2 000 €, au 657.
    const rebut = sortie({ immobilisation_id: 'i-ordi', date_sortie: '2026-01-01' })
    expect(horsDesLignesDeLaSortie(rebut, ORDINATEUR, '2026-01-01', null, comptes)).toEqual(new Map([['657000', -200000]]))
    const composee = ecritureDeLaSortie({
      sortie: sortieAJugerDeLaLigne(ORDINATEUR, rebut), libelleDuBien: 'x', compteImmobilisation: '218300', mode: 'tresorerie',
      ouverture: '2026-01-01', frontiere: null, aujourdhui: '2030-01-01', comptes: COMPTES,
    })
    if (composee.refus !== null) throw new Error(composee.refus)
    expect(composee.lignes.filter((l) => /^[67]/.test(l.compte)).map((l) => [l.compte, l.sens, l.montant])).toEqual([['657000', 'debit', 2000]])
  })

  it('filet-2035-concordance#3 : la dotation du 31/12 d’un bien sorti le 31/12 se dit « dotation d’un bien sorti », à retirer', () => {
    // La table mise au rebut le 31/12/2026, sa dotation entière du 31/12/2026 déjà écrite : 4 352,14 / 5 = 870,428, soit 870,43 €.
    // « Au plus tard le 31 décembre de l'exercice » : le 31 lui-même en est.
    const c = concorder(2026, [TABLE], [sortie({ date_sortie: '2026-12-31' })], dotationEcrite(TABLE, 2026)).c
    const ecart = c.ecarts.find((e) => e.cle === 'bien:i-table')
    expect(ecart).toMatchObject({ motif: 'dotation_apres_la_sortie', ecritures: -870.43 })
    expect(phraseDeLEcart(ecart!)).toMatch(/À retirer/)
  })

  it('filet-2035-concordance#4 : le rebut d’un bien entièrement amorti n’est pas une sortie « dite à part » pour 0,00 €', () => {
    // Amorti de 3 × 1 000 € à fin 2027 : au 15/06/2028, valeur nette nulle, aucune dotation en 2028, rien au 657 ni au 757.
    const { c } = concorder(2028, [ORDINATEUR], [sortie({ immobilisation_id: 'i-ordi', date_sortie: '2028-06-15' })], [])
    expect(c.ecarts).toEqual([])
    expect(c.sortiesDitesAPart).toEqual([])
    expect(effetDesSortiesDitesAPart(c)).toBeNull()
  })
})
