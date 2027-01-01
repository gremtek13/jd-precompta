import { describe, expect, it } from 'vitest'
import { ecritureDuMouvement } from './affectationBanque'
import { regleDuCompte } from './bilan'
import { valeursDesCases } from './cases2035'
import { refusCompteDeBilanAuPlan } from './compteDeBilan'
import {
  concordance2035, effetDesPrixDitsAPart, effetDesSortiesDitesAPart, ouAgir, phraseDeLEcart, sortiesDeLaConcordance,
} from './concordance2035'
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
import { CAISSE_ABSENTE, recetteDeCaisse, type RecettesDeCaisse } from './recettesDeCaisse'
import { sortieAJugerDeLaLigne, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { CONDITIONS_DES_SORTIES_SANS_OBJET } from './sortiesDeLaValidation'
import type { ANouveau, Categorie, ControleReleveBancaire, EcritureBrouillon, Immobilisation, LigneBancaire, NatureImmobilisation } from './types'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { A_NOUVEAU_NON_VALIDE, NON_VALIDEE } from '../test/ecritures'
import { piece as pieceFictive } from '../test/compositionsAuPlan'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import { SANS_FACTURE_SOURCE, ventesFactureesVides } from '../test/ventesFacturees'
import { citationsSansLecture } from './relevesRetenusParLeRemede'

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
// CE QUE LE TEST ÉTABLIT, l'état au 13/12/2026 :
// - le chemin prévu (le crédit classé au 757 par une catégorie sans poste) donne une 2035 juste, des écritures justes (le 757
//   porte le prix, le 657 la valeur nette : 1 200 − 583,33 − 416,67 = 200 € au résultat des deux côtés), aucun 462 ; depuis
//   CONC-SORTIE-Q1 (A) (12/12/2026, lib/prixDeCessionEncaisse.ts), il est RANGÉ À PART dans la limite des prix des cessions de
//   l'exercice — ni recette ni exclusion, dit sous la concordance et avant la validation, qu'il ne retient plus ; au-delà du total,
//   ou sans prix de l'exercice pour le couvrir, il la retient comme hier, sous une phrase qui dit pourquoi ;
// - le crédit rangé en recette ordinaire (706, « Recettes ») compte le prix deux fois, en AA et en CB, et rien ne le dit ;
// - au 757 sous un poste de recette : la concordance le nomme (`prix_de_cession_en_recette`) ;
// - au 462 par « compte de bilan » : accepté en trésorerie, la 2035 et la validation passent, mais le 462 reste créditeur de
//   1 200 € (« autres dettes » au bilan, reporté au 01/01/2027) et le prix manque au résultat des écritures — rien ne le dit.
// PRIXC-Q1 et PRIXC-Q2 restent au cabinet : leurs attentes changeront avec leur réponse.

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
    ouverture: OUVERTURE, frontiere: null, aujourdhui: '2026-12-10',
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
// Le relevé de 2026, contrôlé : de 0 au 1er janvier à la somme de ses mouvements au 31 décembre (1 200 € pour un seul crédit).
const releve = (lignes: readonly LigneBancaire[]): ControleReleveBancaire => {
  const somme = lignes.reduce((t, l) => t + Math.round(l.montant * 100), 0) / 100
  return {
    id: 'r-2026', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', source_fichier: null, solde_initial: 0, solde_final: somme, somme_mouvements: somme,
    ecart: 0, coherent: true, periode_debut: '2026-01-01', periode_fin: '2026-12-31', created_at: '2027-01-05T00:00:00Z',
  }
}

/** La 2035 et la concordance d'un exercice, les crédits classés comme le cabinet l'a fait, leurs écritures au compte dit. */
function calculs(annee: number, lignes: readonly LigneBancaire[], compteDuCredit: string) {
  const ecritures = [...ecritureEcriteDeLaSortie(), ...lignes.flatMap((l) => ecritureDuCredit(l, compteDuCredit))]
  const declaration = calculerDeclaration2035(
    annee, [], CATEGORIES, [ORDINATEUR], [], [], false, paiementsDesPieces([...lignes], [], [], []), partsDuReleve(lignes, CATEGORIES, [], false), [], PLAN,
    ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES, VEHICULES_AU_REEL_ABSENTS,
  )
  const concordance = concordance2035(
    declaration, ecritures, { piecesValidees: new Set(), piecesImmobilisees: new Set(), mouvementsDesVentesFacturees: new Set() },
    OUVERTURE, sortiesDeLaConcordance(SORTIES, [ORDINATEUR], PLAN, null),
  )
  return { ecritures, declaration, concordance }
}

/** Le dossier de 2026 : la 2035, la concordance et les préalables de la validation. */
function dossier(prix: LigneBancaire | readonly LigneBancaire[], compteDuCredit: string) {
  const lignes: readonly LigneBancaire[] = Array.isArray(prix) ? prix : [prix]
  const { ecritures, declaration, concordance } = calculs(2026, lignes, compteDuCredit)
  const donnees: DonneesDeValidation = {
    annee: 2026, anneeCourante: 2027, aujourdHui: '2027-03-15', modele: MODELE, assujettiTva: false,
    anneesValidees: [], lectureIncomplete: null, ecrituresLibres: ECRITURES_LIBRES_ABSENTES, notesDeFrais: { etat: 'sans_objet' }, facturesDejaPayees: { etat: 'sans_objet' },
    piecesValidees: [], piecesAValider: [], categories: CATEGORIES, immobilisations: [ORDINATEUR], natures: [NATURE], ecritures, lignes: [...lignes],
    ventilations: [], reglements: [], encaissees: [], cotisations: [], vehicules: [], emprunts: [], aNouveaux: REPRISE, soldesReportes: [],
    declarationsTva: [], periodiciteTva: 'trimestrielle', comptesBancaires: { etat: 'sans_objet' }, controlesReleves: [releve(lignes)],
    citationsDuRemede: citationsSansLecture({ etat: 'sans_objet' }, lignes, [releve(lignes)], null),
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
const avertissements = (etat: ReturnType<typeof prealablesDeValidation>) =>
  etat.prealables.filter((p) => !p.bloquant).map((p) => [p.id, p.nb, p.message, p.detail])
// Le solde d'un compte dans les écritures de l'exercice, en centimes, débit positif.
const solde = (ecritures: readonly EcritureBrouillon[], compte: string) =>
  ecritures.filter((e) => e.compte === compte).reduce((s, e) => s + (e.sens === 'debit' ? 1 : -1) * Math.round(e.montant * 100), 0)

const PRIX = 120000
const PLUS_VALUE = 61667
const RESULTAT_JUSTE = 200

describe('le prix de cession encaissé au relevé, en trésorerie (conception 63, SORTIE3-Q3)', () => {
  it('le chemin prévu, au 757 par une catégorie sans poste : la 2035 et les écritures justes, aucun 462 ; le prix rangé à part (CONC-SORTIE-Q1 (A))', () => {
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
    // La sortie se dit à part (sa valeur nette au 657), le prix aussi (au 757) : les deux font l'écart des totaux, 1 200 − 583,33.
    expect(effetDesSortiesDitesAPart(r.concordance)).toEqual({ sorties: 1, resultat: -583.33 })
    expect(effetDesPrixDitsAPart(r.concordance)).toEqual({ mouvements: 1, resultat: PRIX / 100 })
    expect(r.concordance.prixDitsAPart?.map((p) => [p.type, p.id, p.date, p.effet])).toEqual([['mouvement', 'l-prix', '2026-06-10', PRIX / 100]])
    expect(r.concordance.prixDitsAPart?.[0].libelle).not.toMatch(/ACHETEUR/)
    expect(r.concordance.ecarts).toEqual([])
    expect(r.concordance.concorde).toBe(true)
    // CONC-SORTIE-Q1 (A) : ni recette ni exclusion — le classement accepté, il ne retient plus la validation et se dit avant le clic.
    expect(r.declaration.exclusions.mouvementsSansPoste).toEqual([])
    expect(r.declaration.prixDeCessionEncaisses && [r.declaration.prixDeCessionEncaisses.etat, r.declaration.prixDeCessionEncaisses.encaisseCentimes,
      r.declaration.prixDeCessionEncaisses.totalDesPrixCentimes]).toEqual(['acceptes', PRIX, PRIX])
    expect(bloquants(r.etat)).toEqual([])
    expect(avertissements(r.etat)).toEqual([[
      'prix-de-cession-encaisses', 1,
      'mouvement du relevé rangé en « prix de cession encaissé » : ni recette ni exclusion de la 2035 — la plus ou moins-value de la sortie le porte (CB ou CK). Dans la limite des prix des cessions de l’exercice, il ne retient pas la validation.',
      '2026 : 1\u202f200,00\u00a0€ encaissés au 757000, pour 1\u202f200,00\u00a0€ de prix des cessions et des mises au rebut de l’exercice. Dans Banque, filtre « Rapprochés ».',
    ]])
    expect(r.etat.validable).toBe(true)
  })

  it('le prix encaissé en deux crédits : rangés à part ensemble, chacun sous son mouvement', () => {
    const r = dossier([credit({ categorie_id: 'c-prix', montant: 700 }), credit({ id: 'l-prix-2', date: '2026-07-10', categorie_id: 'c-prix', montant: 500 })], '757000')
    expect(r.concordance.ecarts).toEqual([])
    expect(r.concordance.prixDitsAPart?.map((p) => [p.type, p.id, p.effet])).toEqual([['mouvement', 'l-prix', 700], ['mouvement', 'l-prix-2', 500]])
    expect([r.cases.get('AA'), r.cases.get('CB'), r.cases.get('CP')]).toEqual([0, PLUS_VALUE / 100, RESULTAT_JUSTE])
    expect(bloquants(r.etat)).toEqual([])
    expect(avertissements(r.etat).map((a) => [a[0], a[1]])).toEqual([['prix-de-cession-encaisses', 2]])
  })

  it('au-delà du prix des cessions de l’exercice : aucun crédit n’est rangé, la validation retenue comme hier, la phrase dit de combien', () => {
    const r = dossier([credit({ categorie_id: 'c-prix' }), credit({ id: 'l-prix-2', date: '2026-06-20', categorie_id: 'c-prix' })], '757000')
    expect(r.declaration.exclusions.mouvementsSansPoste.map((p) => p.ligne.id)).toEqual(['l-prix', 'l-prix-2'])
    expect(r.declaration.prixDeCessionEncaisses?.etat).toBe('au_dela')
    expect(r.concordance).not.toHaveProperty('prixDitsAPart')
    expect(r.concordance.ecarts.map((e) => [e.reference.id, e.motif, e.prixDeCession])).toEqual([
      ['l-prix', 'prix_de_cession_au_dela', { encaisse: 2400, totalDesPrix: 1200 }],
      ['l-prix-2', 'prix_de_cession_au_dela', { encaisse: 2400, totalDesPrix: 1200 }],
    ])
    expect(phraseDeLEcart(r.concordance.ecarts[0])).toMatch(/font 2\u202f400,00\u00a0€ pour 1\u202f200,00\u00a0€ de prix des cessions et des mises au rebut de l’exercice : 1\u202f200,00\u00a0€ de trop\. .*il retient la validation/)
    expect(ouAgir(r.concordance.ecarts[0])).toBe('Banque')
    // CONC-SORTIE-Q2 : quand la limite ajoute le reste des prix d'autres exercices, la phrase le dit et compte le trop sur la limite.
    expect(phraseDeLEcart({ ...r.concordance.ecarts[0], prixDeCession: { encaisse: 2400, totalDesPrix: 0, reste: 1000 } }))
      .toMatch(/font 2\u202f400,00\u00a0€ pour 0,00\u00a0€ de prix des cessions et des mises au rebut de l’exercice et 1\u202f000,00\u00a0€ de prix d’autres exercices pas encore encaissés : 1\u202f400,00\u00a0€ de trop\./)
    expect(bloquants(r.etat)).toEqual(['concordance', 'exclusions-2035'])
    expect(r.etat.prealables.find((p) => p.id === 'exclusions-2035')?.detail).toMatch(/^Dont 2 mouvements de 2026 classés au 757000 sans poste au-delà des prix des cessions de l’exercice : 2\u202f400,00\u00a0€ encaissés, 1\u202f200,00\u00a0€ de trop/)
    expect(avertissements(r.etat)).toEqual([])
  })

  it('accepté, mais une écriture qui ne porte pas le prix au 757 : un écart de son motif, jamais « dit à part »', () => {
    const r = dossier(credit({ categorie_id: 'c-prix' }), '706000')
    expect(r.declaration.prixDeCessionEncaisses?.etat).toBe('acceptes')
    expect(r.concordance.prixDitsAPart).toEqual([])
    expect(r.concordance.ecarts.map((e) => [e.motif, e.declaration, e.ecritures, e.comptesEcritures])).toEqual([['non_comptee', 0, PRIX / 100, ['706000']]])
    expect(bloquants(r.etat)).toContain('concordance')
    expect(bloquants(r.etat)).not.toContain('exclusions-2035')
  })

  // CONC-SORTIE-Q2 (A), réponse du cabinet du 14/12/2026 : accepté dans l'exercice de l'encaissement, jusqu'au reste non encaissé des
  // prix de l'exercice de la sortie. Ce cas, retenu hier sous `prix_de_cession_encaisse`, est désormais dit à part en 2027.
  it('le prix d’une cession de 2026 encaissé en 2027 : accepté en 2027, dans la limite du prix de 2026 non encaissé (CONC-SORTIE-Q2)', () => {
    const janvier = credit({ id: 'l-prix-2027', date: '2027-01-10', categorie_id: 'c-prix' })
    const en2026 = calculs(2026, [janvier], '757000')
    expect(en2026.declaration).not.toHaveProperty('prixDeCessionEncaisses')
    const en2027 = calculs(2027, [janvier], '757000')
    const c = en2027.declaration.prixDeCessionEncaisses
    expect(c && [c.etat, c.encaisseCentimes, c.totalDesPrixCentimes, c.resteDesAutresExercicesCentimes, c.limiteCentimes]).toEqual(['acceptes', PRIX, 0, PRIX, PRIX])
    expect(en2027.declaration.exclusions.mouvementsSansPoste).toEqual([])
    expect(en2027.concordance.prixDitsAPart?.map((p) => [p.type, p.id, p.effet])).toEqual([['mouvement', 'l-prix-2027', PRIX / 100]])
    expect(en2027.concordance.ecarts.filter((e) => e.reference.id === 'l-prix-2027')).toEqual([])
  })

  it('encaissé en 2026 et encore en 2027 au-delà du prix : 2026 accepté comme hier, 2027 retenu sans classement (CONC-SORTIE-Q2)', () => {
    const lignes = [credit({ categorie_id: 'c-prix' }), credit({ id: 'l-prix-2027', date: '2027-01-10', categorie_id: 'c-prix' })]
    expect(calculs(2026, lignes, '757000').declaration.prixDeCessionEncaisses?.etat).toBe('acceptes')
    const en2027 = calculs(2027, lignes, '757000')
    expect(en2027.declaration).not.toHaveProperty('prixDeCessionEncaisses')
    expect(en2027.declaration.exclusions.mouvementsSansPoste.map((p) => p.ligne.id)).toEqual(['l-prix-2027'])
    expect(en2027.concordance.ecarts.filter((e) => e.reference.id === 'l-prix-2027').map((e) => e.motif)).toEqual(['prix_de_cession_encaisse'])
    expect(phraseDeLEcart(en2027.concordance.ecarts.find((e) => e.reference.id === 'l-prix-2027')!))
      .toMatch(/et du reste non encaissé de ceux des autres exercices, et aucun ne reste — une sortie qui manque au registre : il retient la validation/)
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

// CONC-SORTIE-Q3 (A), réponse du cabinet du 14/12/2026 : le prix entre aussi en espèces (une recette de caisse au 757 sans poste) ou
// par une pièce de vente (sa catégorie au 757 sans poste), réglée par un crédit du relevé. Même classement, même limite, toutes les
// sources additionnées : la 2035 ne les compte ni en recette ni en exclusion, la concordance les range à part.
describe('le prix de cession encaissé par la caisse et par une pièce de vente (CONC-SORTIE-Q3)', () => {
  const VENTE = pieceFictive({ id: 'p-prix', dossier_id: 'd1', type_piece: 'vente', categorie_id: 'c-prix', date_piece: '2026-06-05',
    montant_ht: 400, montant_tva: 0, montant_ttc: 400, tiers: 'Acheteur' })
  /** 400 € par la pièce de vente (son crédit du 10/06), le reste en espèces le 12/06 ; leurs écritures comme la base les garde. */
  function calculsToutesSources(especes: number) {
    const paiement = credit({ id: 'l-vente', piece_id: 'p-prix', montant: 400 })
    const caisse: RecettesDeCaisse = {
      etat: 'lue', dossierId: 'd1', recettes: [recetteDeCaisse({ id: 'o-prix', date: '2026-06-12', montant: especes, categorie_id: 'c-prix', taux_tva: null }, CATEGORIES, false)],
    }
    const ecritures = [
      ...ecritureEcriteDeLaSortie(),
      ligne({ piece_id: 'p-prix', ligne_bancaire_id: 'l-vente', date: '2026-06-10', compte: '757000', sens: 'credit', montant: 400 }),
      ligne({ piece_id: 'p-prix', ligne_bancaire_id: 'l-vente', date: '2026-06-10', compte: '512000', sens: 'debit', montant: 400 }),
      ligne({ operation_caisse_id: 'o-prix', date: '2026-06-12', compte: '757000', sens: 'credit', montant: especes }),
      ligne({ operation_caisse_id: 'o-prix', date: '2026-06-12', compte: '530000', sens: 'debit', montant: especes }),
    ]
    const declaration = calculerDeclaration2035(
      2026, [VENTE], CATEGORIES, [ORDINATEUR], [], [], false, paiementsDesPieces([paiement], [], [], []), partsDuReleve([paiement], CATEGORIES, [], false), [], PLAN,
      ventesFactureesVides('d1'), { etat: 'sans_bascule' }, caisse, ECRITURES_LIBRES_ABSENTES, SORTIES, VEHICULES_AU_REEL_ABSENTS,
    )
    const concordance = concordance2035(
      declaration, ecritures, { piecesValidees: new Set(['p-prix']), piecesImmobilisees: new Set(), mouvementsDesVentesFacturees: new Set() },
      OUVERTURE, sortiesDeLaConcordance(SORTIES, [ORDINATEUR], PLAN, null),
    )
    return { declaration, concordance, cases: valeursDesCases(declaration, []).valeurs }
  }

  it('400 € par la pièce et 800 € en espèces pour un prix de 1 200 € : ni recette ni exclusion, rangés à part, aucun écart', () => {
    const r = calculsToutesSources(800)
    const c = r.declaration.prixDeCessionEncaisses!
    expect([c.etat, c.encaisseCentimes, c.totalDesPrixCentimes, c.parts.length, c.recettesDeCaisse.length, c.pieces.length]).toEqual(['acceptes', PRIX, PRIX, 0, 1, 1])
    expect([r.cases.get('AA'), r.cases.get('CB'), r.cases.get('CP')]).toEqual([0, PLUS_VALUE / 100, RESULTAT_JUSTE])
    expect(r.declaration.exclusions.sansPoste).toEqual([])
    expect(r.declaration.exclusions.recettesDeCaisseSansPoste).toEqual([])
    expect(r.concordance.prixDitsAPart?.map((p) => [p.type, p.id, p.effet])).toEqual([['piece', 'p-prix', 400], ['caisse', 'o-prix', 800]])
    expect(effetDesPrixDitsAPart(r.concordance)).toEqual({ mouvements: 2, resultat: PRIX / 100 })
    expect(r.concordance.ecarts).toEqual([])
    expect(r.concordance.concorde).toBe(true)
  })

  it('900 € en espèces : 100 € de trop — la pièce et la recette restent sans poste, chacune un écart nommé à corriger où elle se reprend', () => {
    const r = calculsToutesSources(900)
    const c = r.declaration.prixDeCessionEncaisses!
    expect([c.etat, c.encaisseCentimes, c.limiteCentimes]).toEqual(['au_dela', 130000, PRIX])
    expect(r.declaration.exclusions.sansPoste.map((p) => p.id)).toEqual(['p-prix'])
    expect(r.declaration.exclusions.recettesDeCaisseSansPoste.map((x) => x.operationId)).toEqual(['o-prix'])
    expect(r.concordance.prixDitsAPart).toBeUndefined()
    const ecarts = r.concordance.ecarts.map((e) => [e.reference.type, e.motif, ouAgir(e)]).sort()
    expect(ecarts).toEqual([['caisse', 'prix_de_cession_au_dela', 'Caisse'], ['piece', 'prix_de_cession_au_dela', 'Justificatifs — fiche de la pièce']])
    const caisse = r.concordance.ecarts.find((e) => e.reference.type === 'caisse')!
    expect(phraseDeLEcart(caisse)).toMatch(/^Le prix d’une cession encaissé en espèces \(900,00.€ au 757000\)/)
    expect(phraseDeLEcart(caisse)).toMatch(/Les encaissements \(relevé, caisse et pièces de vente\) classés au 757000 sans poste font 1.300,00.€ pour 1.200,00.€ .*: 100,00.€ de trop\..* ou un encaissement qui n’est pas un prix de cession/)
  })
})

// FILET DU 01/01/2027 — ce que les tests d'hier ne voyaient pas du moteur de la 2035 (relevé adverse filet-2035-moteur#2).
describe('Filet du 01/01/2027 — le prix de cession encaissé ne compte que des pièces validées', () => {
  it('filet-2035-moteur#2 : une pièce de vente « à valider » au compte des prix n’ajoute rien au prix encaissé', () => {
    // Le crédit de 1 200 € du 10/06/2026 classé au 757 sans poste, pour la cession de 1 200 € du 01/06/2026 ; et le bon de l'acheteur,
    // 1 200 €, déposé « à valider » sous la même catégorie, sans paiement. La 2035 ne compte que les pièces validées : l'encaissé reste
    // 1 200 € (120 000 centimes), dans la limite du prix, et le crédit ne retombe pas « sans poste ».
    const prix = credit({ categorie_id: 'c-prix' })
    const bon = pieceFictive({ id: 'p-bon', dossier_id: 'd1', type_piece: 'vente', statut: 'a_valider', categorie_id: 'c-prix', date_piece: '2026-06-05',
      montant_ht: 1200, montant_tva: 0, montant_ttc: 1200, tiers: 'Acheteur' })
    const declaration = calculerDeclaration2035(
      2026, [bon], CATEGORIES, [ORDINATEUR], [], [], false, paiementsDesPieces([prix], [], [], []), partsDuReleve([prix], CATEGORIES, [], false), [], PLAN,
      ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES, VEHICULES_AU_REEL_ABSENTS,
    )
    expect(declaration.prixDeCessionEncaisses).toMatchObject({ etat: 'acceptes', encaisseCentimes: PRIX, totalDesPrixCentimes: PRIX, pieces: [] })
    expect(declaration.prixDeCessionEncaisses?.parts.map((p) => p.ligne.id)).toEqual(['l-prix'])
    expect(declaration.exclusions.mouvementsSansPoste).toEqual([])
    expect(declaration.exclusions.sansPoste).toEqual([])
  })
})
