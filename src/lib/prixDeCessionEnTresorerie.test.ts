import { describe, expect, it } from 'vitest'
import { ecritureDuMouvement } from './affectationBanque'
import { regleDuCompte } from './bilan'
import { valeursDesCases } from './cases2035'
import { refusCompteDeBilanAuPlan } from './compteDeBilan'
import { concordance2035, effetDesSortiesDitesAPart, ouAgir, phraseDeLEcart, sortiesDeLaConcordance } from './concordance2035'
import { calculerDeclaration2035 } from './declaration2035'
import { ecritureDeLaSortie } from './ecrituresDeLaSortie'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import type { ModeleComptable } from './engagement'
import { AUCUNE_PIECE_CITEE } from './facturesSources'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { AUCUNE_CONSERVATION } from './departDuClient'
import { INVENTAIRE_SANS_OBJET } from './inventaireDeLaValidation'
import { OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { partsDuReleve } from './partsDuReleve'
import { PLAN_PAR_DEFAUT, type PlanComptable } from './planComptable'
import { prealablesDeValidation, type DonneesDeValidation } from './prealablesValidation'
import { paiementsDesPieces } from './rattachement'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { sortieAJugerDeLaLigne, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { CONDITIONS_DES_SORTIES_SANS_OBJET } from './sortiesDeLaValidation'
import type { ANouveau, Categorie, ControleReleveBancaire, EcritureBrouillon, Immobilisation, LigneBancaire, NatureImmobilisation } from './types'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { A_NOUVEAU_NON_VALIDE, NON_VALIDEE } from '../test/ecritures'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import { SANS_FACTURE_SOURCE, ventesFactureesVides } from '../test/ventesFacturees'

// LE PRIX DE CESSION ENCAISSÉ PAR LE RELEVÉ, DANS UN DOSSIER BNC EN TRÉSORERIE (conception 63, § 8 : SORTIE3-Q3 ; la relecture
// adverse de la sortie, 10/12/2026). De bout en bout, au niveau des modules, par les VRAIS moteurs : le compositeur de l'écriture
// de la sortie, la 2035, la concordance et les préalables de la validation, avec le report des soldes qu'ils calculent.
//
// Le dossier fictif : un ordinateur de 3 000 €, trois ans, acquis le 01/01/2024 (2024 et 2025 validés, leurs soldes reportés au
// 01/01/2026), cédé 1 200 € le 01/06/2026 ; le crédit de 1 200 € au relevé le 10/06/2026. Les chiffres attendus, à la main
// (30/360, le cumul arrondi) : amortissements pratiqués jusqu'au 31/05/2026, 3 000 × 870 / 1 080 = 2 416,67 €, dont 416,67 € en 2026
// (CH, à la veille) ; valeur nette 583,33 € ; plus-value 616,67 €, à court terme en entier (moins que les amortissements, BOI-BNC-
// BASE-30-20, § 90 et § 100), en CB. Le prix n'est pas une recette (2035-A, ligne 6 exclue) : AA reste nul.
//
// CE QUE LE TEST ÉTABLIT, l'état au 10/12/2026 :
// - le chemin prévu (le crédit classé au 757 par une catégorie sans poste) donne une 2035 juste, des écritures justes (le 757
//   porte le prix, le 657 la valeur nette : 1 200 − 583,33 − 416,67 = 200 € au résultat des deux côtés), aucun 462 — mais il
//   RETIENT la validation deux fois, `exclusions-2035` et `concordance` (`prix_de_cession_encaisse`) : CONC-SORTIE-Q1, au cabinet ;
// - le crédit rangé en recette ordinaire (706, « Recettes ») compte le prix deux fois, en AA et en CB, et rien ne le dit ;
// - au 757 sous un poste de recette : la concordance le nomme (`prix_de_cession_en_recette`) ;
// - au 462 par « compte de bilan » : accepté en trésorerie, la 2035 et la validation passent, mais le 462 reste créditeur de
//   1 200 € (« autres dettes » au bilan, reporté au 01/01/2027) et le prix manque au résultat des écritures — rien ne le dit.
// Quand CONC-SORTIE-Q1 sera tranchée, les attentes du premier cas changent avec elle.

const PLAN: PlanComptable = { ...PLAN_PAR_DEFAUT, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000' }
const MODELE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }

const NATURE: NatureImmobilisation = { id: 'n-info', dossier_id: null, libelle: 'Matériel informatique', duree_annees_defaut: 3, ordre: 1, compte_immobilisation: '218300' }
const ORDINATEUR: Immobilisation = {
  id: 'i-ordi', dossier_id: 'd1', piece_id: 'p-ordi', nature_id: 'n-info', libelle: 'Ordinateur', valeur: 3000,
  date_acquisition: '2024-01-01', date_mise_en_service: null, duree_annees: 3, created_at: '2024-01-02T09:00:00Z',
}
const CESSION: SortieEnBase = {
  id: 's-ordi', dossier_id: 'd1', immobilisation_id: 'i-ordi', nature: 'cession', date_sortie: '2026-06-01', prix: 1200,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
  exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: '2026-06-02T09:00:00Z',
}
const SORTIES: SortiesDuRegistre = { etat: 'lues', sorties: [CESSION] }

const PRIX_SANS_POSTE: Categorie = { id: 'c-prix', dossier_id: 'd1', code: 'prix_de_cession', libelle: 'Prix de cession', ordre: 50, compte_comptable: '757000', poste_2035: null }
const PRIX_EN_RECETTE: Categorie = { id: 'c-prix-recette', dossier_id: 'd1', code: 'prix_recette', libelle: 'Prix de cession (recette)', ordre: 51, compte_comptable: '757000', poste_2035: 'Recettes' }
const HONORAIRES: Categorie = { id: 'c-honoraires', dossier_id: null, code: 'recettes', libelle: 'Honoraires encaissés', ordre: 2, compte_comptable: '706000', poste_2035: 'Recettes' }
const CATEGORIES = [PRIX_SANS_POSTE, PRIX_EN_RECETTE, HONORAIRES]

const credit = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l-prix', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-06-10', libelle: 'VIR ACHETEUR ORDINATEUR', montant: 1200,
  statut: 'rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
  source_fichier: 'releve-2026.csv', libelle_brut: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null,
  ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-06-11T09:00:00Z',
  encaissements_de_factures: false, ...o,
})

let numero = 0
const ligne = (o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
  id: `e${++numero}`, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, immobilisation_id: null, vehicule_id: null,
  declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, date: '2026-06-01', compte: '000000', libelle: 'écriture', montant: 0,
  sens: 'debit', statut: 'proposee', created_at: '2026-06-02T09:00:00Z', encaissement_id: null, facture_id: null, sortie_id: null, ...o,
})

/** L'écriture de la sortie telle que `ecrire_sortie_d_immobilisation` la garde : les lignes du compositeur, sous `sortie_id`. */
function ecritureEcriteDeLaSortie(): EcritureBrouillon[] {
  const e = ecritureDeLaSortie({
    sortie: sortieAJugerDeLaLigne(ORDINATEUR, CESSION), libelleDuBien: ORDINATEUR.libelle, compteImmobilisation: '218300', mode: 'tresorerie',
    ouverture: OUVERTURE, aujourdhui: '2026-12-10',
    comptes: { dotations_amortissements: PLAN.dotations_amortissements, exploitant: PLAN.exploitant, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000' },
  })
  if (e.refus !== null) throw new Error(e.refus)
  return e.lignes.map((l) => ligne({ sortie_id: CESSION.id, date: CESSION.date_sortie, compte: l.compte, sens: l.sens, montant: l.montant, libelle: l.libelle }))
}
/** L'écriture du crédit, sur le compte de sa catégorie ou son compte de bilan, comme les fonctions du relevé la gardent. */
const ecritureDuCredit = (l: LigneBancaire, compte: string) => ecritureDuMouvement(l, compte, null, PLAN)
  .map((x) => ligne({ ligne_bancaire_id: l.id, date: l.date, compte: x.compte, sens: x.sens, montant: x.montant, libelle: x.libelle }))

// La balance reprise au 01/01/2026 (le dossier s'ouvre en 2026, IMMO-Q2 : le bien acquis avant l'ouverture s'inscrit sans écriture
// d'acquisition) : le bien et ses deux dotations, face au capital, la banque à zéro.
const reprise = (id: string, compte: string, libelle: string, sens: 'debit' | 'credit', montant: number): ANouveau => ({
  id, dossier_id: 'd1', date: '2026-01-01', compte, compte_origine: compte.slice(0, 3), libelle, sens, montant, source_nom: 'balance-2025.csv',
  source_empreinte: 'a'.repeat(64), ...A_NOUVEAU_NON_VALIDE, created_at: '2026-01-15T00:00:00Z',
})
const REPRISE = [
  reprise('an1', '218300', 'Matériel de bureau et informatique', 'debit', 3000),
  reprise('an2', '281830', 'Amortissements du matériel de bureau et informatique', 'credit', 2000),
  reprise('an3', '101000', 'Capital individuel', 'credit', 1000),
]
const OUVERTURE = '2026-01-01'
// Le relevé de 2026, contrôlé : de 0 au 1er janvier à 1 200 € au 31 décembre.
const RELEVE: ControleReleveBancaire = {
  id: 'r-2026', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', source_fichier: null, solde_initial: 0, solde_final: 1200, somme_mouvements: 1200,
  ecart: 0, coherent: true, periode_debut: '2026-01-01', periode_fin: '2026-12-31', created_at: '2027-01-05T00:00:00Z',
}

/** Le dossier de 2026, le crédit classé comme le cabinet l'a fait : la 2035, la concordance et les préalables de la validation. */
function dossier(prix: LigneBancaire, compteDuCredit: string) {
  const lignes = [prix]
  const ecritures = [...ecritureEcriteDeLaSortie(), ...ecritureDuCredit(prix, compteDuCredit)]
  const declaration = calculerDeclaration2035(
    2026, [], CATEGORIES, [ORDINATEUR], [], [], false, paiementsDesPieces(lignes, [], [], []), partsDuReleve(lignes, CATEGORIES, [], false), [], PLAN,
    ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES, VEHICULES_AU_REEL_ABSENTS,
  )
  const concordance = concordance2035(
    declaration, ecritures, { piecesValidees: new Set(), piecesImmobilisees: new Set(), mouvementsDesVentesFacturees: new Set() },
    OUVERTURE, sortiesDeLaConcordance(SORTIES, [ORDINATEUR], PLAN),
  )
  const donnees: DonneesDeValidation = {
    annee: 2026, anneeCourante: 2027, aujourdHui: '2027-03-15', modele: MODELE, assujettiTva: false,
    anneesValidees: [], lectureIncomplete: null, ecrituresLibres: ECRITURES_LIBRES_ABSENTES, notesDeFrais: { etat: 'sans_objet' }, facturesDejaPayees: { etat: 'sans_objet' },
    piecesValidees: [], piecesAValider: [], categories: CATEGORIES, immobilisations: [ORDINATEUR], natures: [NATURE], ecritures, lignes,
    ventilations: [], reglements: [], encaissees: [], cotisations: [], vehicules: [], emprunts: [], aNouveaux: REPRISE, soldesReportes: [],
    declarationsTva: [], periodiciteTva: 'trimestrielle', comptesBancaires: { etat: 'sans_objet' }, controlesReleves: [RELEVE],
    doublonsTexte: [], facturesEmises: [], transmissions: [], facturesSources: SANS_FACTURE_SOURCE, piecesCitees: AUCUNE_PIECE_CITEE,
    etatsDesVentes: { etat: 'sans_objet' }, ventesDeLaChecklist: { etat: 'sans_objet' }, operationsDeCaisse: OPERATIONS_DE_CAISSE_ABSENTES,
    champsBnc: { etat: 'non_exportes' }, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION,
    sorties: { etat: 'lues', sorties: [CESSION] }, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET,
    declaration, concordance,
  }
  const etat = prealablesDeValidation(donnees)
  const cases = valeursDesCases(declaration, []).valeurs
  return { ecritures, declaration, concordance, etat, cases }
}

const bloquants = (etat: ReturnType<typeof prealablesDeValidation>) => etat.prealables.filter((p) => p.bloquant).map((p) => p.id)
// Le solde d'un compte dans les écritures de l'exercice, en centimes, débit positif.
const solde = (ecritures: readonly EcritureBrouillon[], compte: string) =>
  ecritures.filter((e) => e.compte === compte).reduce((s, e) => s + (e.sens === 'debit' ? 1 : -1) * Math.round(e.montant * 100), 0)

const PRIX = 120000
const PLUS_VALUE = 61667
const RESULTAT_JUSTE = 200

describe('le prix de cession encaissé au relevé, en trésorerie (conception 63, SORTIE3-Q3)', () => {
  it('le chemin prévu, au 757 par une catégorie sans poste : la 2035 et les écritures justes, aucun 462 ; la validation retenue (CONC-SORTIE-Q1)', () => {
    const r = dossier(credit({ categorie_id: 'c-prix' }), '757000')
    // L'écriture de la sortie en trésorerie : la dotation jusqu'à la veille, l'actif soldé, la valeur nette au 657 — ni 462 ni 757.
    expect(r.ecritures.filter((e) => e.sortie_id).map((e) => [e.compte, e.sens, e.montant])).toEqual([
      ['681100', 'debit', 416.67], ['281830', 'credit', 416.67], ['281830', 'debit', 2416.67], ['657000', 'debit', 583.33], ['218300', 'credit', 3000],
    ])
    expect(r.ecritures.filter((e) => e.ligne_bancaire_id).map((e) => [e.compte, e.sens, e.montant])).toEqual([['757000', 'credit', 1200], ['512000', 'debit', 1200]])
    // La 2035 : le prix hors de AA, la dotation à la veille en CH, la plus-value à court terme en CB.
    expect([r.cases.get('AA'), r.cases.get('CH'), r.cases.get('CB'), r.cases.get('CK'), r.cases.get('CP')]).toEqual([0, 416.67, PLUS_VALUE / 100, 0, RESULTAT_JUSTE])
    expect(r.declaration.plusEtMoinsValues?.report2035B).toEqual({ case: 'CB', montant: PLUS_VALUE })
    // Les écritures font le même résultat : 1 200 au 757 − 583,33 au 657 − 416,67 de dotation.
    expect(r.concordance.ecritures.resultat).toBe(RESULTAT_JUSTE)
    // Aucun 462 : le solde est nul, et le report des soldes ne le porte pas ; le 757 et le 657, comptes de résultat, passent au 101.
    expect(solde(r.ecritures, '462000')).toBe(0)
    expect(r.etat.report?.resultat).toBe(RESULTAT_JUSTE)
    expect(r.etat.report?.soldes.map((x) => [x.compte, x.sens, x.montant])).toEqual([['101000', 'credit', 1200], ['512000', 'debit', 1200]])
    // La sortie se dit à part (sa valeur nette au 657) ; le prix est un écart nommé, à agir dans Banque, qui dit qu'il retient.
    expect(effetDesSortiesDitesAPart(r.concordance)).toEqual({ sorties: 1, resultat: -583.33 })
    expect(r.concordance.ecarts.map((e) => [e.motif, e.declaration, e.ecritures])).toEqual([['prix_de_cession_encaisse', 0, PRIX / 100]])
    expect(ouAgir(r.concordance.ecarts[0])).toBe('Banque')
    expect(phraseDeLEcart(r.concordance.ecarts[0])).toMatch(/il la retient, comme une catégorie sans poste/)
    // ÉTAT AU 10/12/2026 : le chemin prévu retient la validation DEUX FOIS — le mouvement sans poste et l'écart de la concordance.
    // C'est CONC-SORTIE-Q1 (au cabinet) ; sa réponse changera ces deux attentes.
    expect(r.declaration.exclusions.mouvementsSansPoste.map((p) => p.ligne.id)).toEqual(['l-prix'])
    expect(bloquants(r.etat)).toEqual(['concordance', 'exclusions-2035'])
    expect(r.etat.validable).toBe(false)
  })

  it('le prix rangé en recette ordinaire (706, « Recettes ») : compté deux fois, en AA et en CB, et rien ne le dit', () => {
    const r = dossier(credit({ categorie_id: 'c-honoraires' }), '706000')
    expect([r.cases.get('AA'), r.cases.get('CB'), r.cases.get('CP')]).toEqual([PRIX / 100, PLUS_VALUE / 100, RESULTAT_JUSTE + PRIX / 100])
    // ÉTAT AU 10/12/2026 (PRIXC-Q2, au cabinet) : ni écart, ni préalable ; la 2035 porterait 1 400 € au lieu de 200 €.
    expect(r.concordance.ecarts).toEqual([])
    expect(bloquants(r.etat)).toEqual([])
    expect(r.etat.prealables.filter((p) => !p.bloquant)).toEqual([])
  })

  it('le prix au 757 sous un poste de recette : la concordance le nomme et retient la validation', () => {
    const r = dossier(credit({ categorie_id: 'c-prix-recette' }), '757000')
    expect([r.cases.get('AA'), r.cases.get('CB')]).toEqual([PRIX / 100, PLUS_VALUE / 100])
    expect(r.concordance.ecarts.map((e) => [e.motif, e.declaration, e.ecritures])).toEqual([['prix_de_cession_en_recette', PRIX / 100, PRIX / 100]])
    expect(phraseDeLEcart(r.concordance.ecarts[0])).toMatch(/Sa catégorie ne doit pas porter de poste de recette/)
    expect(bloquants(r.etat)).toEqual(['concordance'])
  })

  it('le prix au 462 par « compte de bilan » : accepté en trésorerie, la 2035 juste, mais le 462 reste créditeur et le prix manque au FEC', () => {
    // L'écran et la base (`refus_compte_de_bilan`, dont `refusCompteDeBilan` redit les refus) reçoivent le 462 en trésorerie.
    expect(refusCompteDeBilanAuPlan('462000', 'tresorerie', PLAN.exploitant, PLAN)).toBeNull()
    const r = dossier(credit({ compte_bilan: '462000' }), '462000')
    expect([r.cases.get('AA'), r.cases.get('CB'), r.cases.get('CP')]).toEqual([0, PLUS_VALUE / 100, RESULTAT_JUSTE])
    // Rien ne débite le 462 en trésorerie (la sortie n'y écrit pas le prix) : il garde 1 200 € au crédit, que le bilan range en
    // « autres dettes » et que le report porte au 01/01/2027 ; le résultat des écritures perd le prix (−1 000 € au lieu de 200 €).
    expect(solde(r.ecritures, '462000')).toBe(-PRIX)
    expect(regleDuCompte('462000', true).crediteur).toEqual({ cote: 'passif', rubrique: 'autres-dettes' })
    expect(r.concordance.ecritures.resultat).toBe(RESULTAT_JUSTE - PRIX / 100)
    expect(r.etat.report?.resultat).toBe(RESULTAT_JUSTE - PRIX / 100)
    expect(r.etat.report?.soldes.map((x) => [x.compte, x.sens, x.montant])).toEqual([['462000', 'credit', 1200], ['512000', 'debit', 1200]])
    // ÉTAT AU 10/12/2026 (PRIXC-Q1, au cabinet) : ni écart, ni préalable — la concordance ne compare que les comptes de résultat,
    // et l'effet dit à part (la valeur nette) explique encore l'écart de ses totaux.
    expect(r.concordance.ecarts).toEqual([])
    expect(effetDesSortiesDitesAPart(r.concordance)).toEqual({ sorties: 1, resultat: -583.33 })
    expect(bloquants(r.etat)).toEqual([])
  })
})
