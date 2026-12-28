// CE QUE LE SCRIPT ET SA PREUVE PARTAGENT (outils/demonstration/script.mts, preuve.mts) : les identifiants fixes du dossier de
// démonstration, et la lecture du dossier comme les écrans la font (en entier), passée aux vrais moteurs.
import type { ANouveau, Categorie, ControleReleveBancaire, CotisationDeclaree, EcritureBrouillon, Immobilisation, LigneBancaire, NatureImmobilisation, OperationCaisse, Piece, VehiculeDossier, ExerciceValide, SoldeReporte } from '../../src/lib/types'
import type { Emprunt as EmpruntLu } from '../../src/lib/emprunts'
import { MODELE, OUVERTURE, PLAN } from '../../src/test/repetitionTiree'
import { banquesDuDossier, type BanquesDuDossier } from '../../src/lib/banqueDuMouvement'
import type { CompteDuReleve } from '../../src/lib/importParCompte'
import { cotisationsComptees } from '../../src/lib/cotisationRapprochee'
import { acquisitionsDesBiens } from '../../src/lib/amortissements'
import { ecrituresAGenerer, piecesAComptabiliser } from '../../src/lib/ecritures'
import { paiementsDesPieces } from '../../src/lib/rattachement'
import { partsDuReleve } from '../../src/lib/partsDuReleve'
import { recettesDeCaisseDuDossier, recettesPourLesMoteurs, type CaisseLue } from '../../src/lib/recettesDeCaisse'
import { operationsDeCaisseDuDossier, operationsPourLesControles } from '../../src/lib/controlesDeLaCaisse'
import { paiementsParLaCaisseDuDossier } from '../../src/lib/paiementParLaCaisse'
import { SANS_ACOMPTE, ventesFacturees, type PartVendue } from '../../src/lib/ventesFacturees'
import { ecrituresDesVentesPourLa2035, etatsDesVentesFacturees, mouvementsClassesParEncaissements, type EncaissementDesEcritures, type FactureDesEcritures, type SourcesDesEcrituresDeVente } from '../../src/lib/ecrituresVentesFactureesEcran'
import type { LigneDeFacture } from '../../src/lib/encaissementsFactures'
import { ecrituresDesVentesFacturees } from '../../src/lib/ecrituresVentesFacturees'
import { AUCUNE_PIECE_CITEE } from '../../src/lib/facturesSources'
import { calculerDeclaration2035 } from '../../src/lib/declaration2035'
import { valeursDesCases } from '../../src/lib/cases2035'
import { AUCUNE_SAISIE_2035 } from '../../src/lib/saisies2035'
import { concordance2035, sortiesDeLaConcordance } from '../../src/lib/concordance2035'
import { prealablesDeValidation } from '../../src/lib/prealablesValidation'
import { ventesDeLaChecklist } from '../../src/lib/ventesDeLaChecklist'
import { INVENTAIRE_SANS_OBJET } from '../../src/lib/inventaireDeLaValidation'
import { AUCUNE_CONSERVATION } from '../../src/lib/departDuClient'
import { sortiesDeLaValidation, type ConditionsDesSorties } from '../../src/lib/sortiesDeLaValidation'
import { ECRITURES_LIBRES_ABSENTES } from '../../src/lib/ecrituresLibresDesExports'
import { CHAMPS_BNC_NON_EXPORTES, type ChampsBncDuFec } from '../../src/lib/fec'
import { CHAMPS_BNC_EXPORTES } from '../../src/lib/champsBncExportes'
import type { ChampsBncDeLaValidation } from '../../src/lib/prealablesValidation'
import { frontiereDeValidation, lireInstantane2035 } from '../../src/lib/validationExercice'
import { citationsSansLecture } from '../../src/lib/relevesRetenusParLeRemede'
import type { SortiesDuRegistre } from '../../src/lib/sortieDImmobilisation'
import { sortieDeLaLigne, type SortieEnBase } from '../../src/lib/sortieDImmobilisationEnBase'
import { ECRITURES_DES_SORTIES_PREVUES, ROLES_DE_LA_SORTIE } from '../../src/lib/rolesDeLaSortie'
import type { PlanComptable } from '../../src/lib/planComptable'
import type { ModeleComptable } from '../../src/lib/engagement'
import type { ConditionsLues } from '../../src/lib/sortieDImmobilisationVue'
import { VEHICULES_AU_REEL_ABSENTS } from '../../src/lib/vehiculesAuReelDeLa2035'
import { partsPersonnellesPourLesMoteurs, type PartsPersonnelles } from '../../src/lib/partsPersonnellesDesMoteurs'


export const PREFIXE = 'de300000-0000-4000-8'
export const DOSSIER = `${PREFIXE}000-000000003025`
export const COMPTE_BANCAIRE = `${PREFIXE}016-000000000001`
export const NOM_DU_DOSSIER = 'Démonstration'
// LE PLAN DU DOSSIER TEL QUE LA BASE LE REND (`plan_du_dossier`, le dossier ne règle rien) : celui des jeux d'essai, plus les trois
// rôles de la sortie d'une immobilisation (657, 757, 462 ; lib/rolesDeLaSortie.ts), que la base porte depuis la migration 312 et
// que la composition de l'écriture d'une sortie exige (DEMO-1210G). Rien d'autre n'y change : aucune écriture de 2025 ne les lit.
export const PLAN_DU_DOSSIER: PlanComptable = Object.freeze({ ...PLAN, ...Object.fromEntries(ROLES_DE_LA_SORTIE.map((r) => [r.role, r.compteDefaut])) })
export const MODELE_DU_DOSSIER: ModeleComptable = { ...MODELE, plan: PLAN_DU_DOSSIER }

// ── La lecture du dossier sur la réplique, ses identifiants tirés ramenés à leurs jetons ──────────────────────────────────
export interface Lu {
  pieces: Piece[]; categories: Categorie[]; natures: NatureImmobilisation[]; immobilisations: Immobilisation[]; vehicules: VehiculeDossier[]
  cotisations: CotisationDeclaree[]; lignes: LigneBancaire[]; brouillon: EcritureBrouillon[]; aNouveaux: ANouveau[]; caisse: OperationCaisse[]
  factures: FactureDesEcritures[]; lignesDeFacture: LigneDeFacture[]; encaissements: EncaissementDesEcritures[]; parts: PartVendue[]
  emprunts: EmpruntLu[]; controles: ControleReleveBancaire[]; comptes: CompteDuReleve[]; exercices: ExerciceValide[]; soldesReportes: SoldeReporte[]
  /** Les sorties du registre (DEMO-1210G, 10/12/2026 : la mise au rebut d'un bien en 2026), relues comme l'écran les relit
   *  (`sortieDeLaLigne`), et le début d'activité que l'exonération de l'article 151 septies demande. */
  sorties: SortieEnBase[]; debutActivite: string | null
}
export function lireLeDossier(requete: (sql: string) => string, inv: (t: string) => string): Lu {
  const t = (table: string, filtre = `dossier_id = '${DOSSIER}'`, ordre = 'id') => `'${table}', (select coalesce(json_agg(x order by ${ordre}), '[]') from ${table} x where ${filtre})`
  const json = inv(requete(`select json_build_object(${[
    t('pieces'), t('categories', `dossier_id = '${DOSSIER}' or dossier_id is null`), t('natures_immobilisation', `dossier_id = '${DOSSIER}' or dossier_id is null`),
    t('immobilisations'), t('vehicules'), t('cotisations_declarees'), t('lignes_bancaires'), t('ecritures_brouillon'), t('a_nouveaux'), t('operations_caisse'),
    t('factures_emises'), t('facture_lignes', `facture_id in (select id from factures_emises where dossier_id = '${DOSSIER}')`, 'facture_id, ordre'),
    t('encaissements_factures'), t('encaissements_factures_taux', `encaissement_id in (select id from encaissements_factures where dossier_id = '${DOSSIER}')`, 'encaissement_id, taux'),
    t('emprunts'), t('controles_releves_bancaires'), t('comptes_bancaires'), t('exercices_valides', `dossier_id = '${DOSSIER}'`, 'annee'), t('soldes_reportes'),
    t('sorties_d_immobilisations', `dossier_id = '${DOSSIER}'`, 'date_sortie, id'), t('debuts_d_activite', `dossier_id = '${DOSSIER}'`, 'dossier_id'),
  ].join(', ')})`))
  const o = JSON.parse(json) as Record<string, unknown[]>
  const parts = (o.encaissements_factures_taux as { encaissement_id: string; taux: number; montant: number }[]).map((p) => ({ ...p, dossier_id: DOSSIER }))
  return {
    pieces: o.pieces as Piece[], categories: o.categories as Categorie[], natures: o.natures_immobilisation as NatureImmobilisation[],
    immobilisations: o.immobilisations as Immobilisation[], vehicules: o.vehicules as VehiculeDossier[], cotisations: o.cotisations_declarees as CotisationDeclaree[],
    lignes: o.lignes_bancaires as LigneBancaire[], brouillon: o.ecritures_brouillon as EcritureBrouillon[], aNouveaux: o.a_nouveaux as ANouveau[],
    caisse: o.operations_caisse as OperationCaisse[], factures: o.factures_emises as FactureDesEcritures[], lignesDeFacture: o.facture_lignes as LigneDeFacture[],
    encaissements: o.encaissements_factures as EncaissementDesEcritures[], parts, emprunts: o.emprunts as EmpruntLu[],
    controles: o.controles_releves_bancaires as ControleReleveBancaire[], comptes: o.comptes_bancaires as CompteDuReleve[],
    exercices: o.exercices_valides as ExerciceValide[], soldesReportes: o.soldes_reportes as SoldeReporte[],
    sorties: o.sorties_d_immobilisations.map((l) => {
      const s = sortieDeLaLigne(l, DOSSIER)
      if (s === null) throw new Error('Une sortie du registre n’a pas la forme que la base écrit.')
      return s
    }),
    debutActivite: (o.debuts_d_activite as { date_debut: string }[])[0]?.date_debut ?? null,
  }
}
/** Les parts personnelles des pièces validées, lues avec elles (le drapeau `PART_NON_DEDUCTIBLE_PREVUE` levé), comme la Clôture
 *  et l'onglet Écritures les passent aux moteurs (`partsPersonnellesPourLesMoteurs`). */
export function partsDuDossier(validees: readonly Piece[]): PartsPersonnelles {
  const parts = partsPersonnellesPourLesMoteurs(validees)
  if (parts === null) throw new Error('La part personnelle des pièces n’a pas été lue.')
  return parts
}
/** Les sorties que les moteurs reçoivent (`sortiesPourLesMoteurs` d'une lecture entière). */
export const sortiesDuDossier = (lu: Lu): SortiesDuRegistre => ({ etat: 'lues', sorties: lu.sorties })
/** Les conditions de l'article 151 septies, comme `lireLesSortiesDImmobilisations` les lit : le début d'activité, et la case AD
 *  des 2035 validées telles que leur instantané les porte, en centimes. */
export function conditionsDuDossier(lu: Lu): ConditionsLues {
  const recettes = new Map<number, number | null>()
  for (const e of lu.exercices) {
    const ad = lireInstantane2035((e as { declaration?: unknown }).declaration)?.cases.AD
    recettes.set(e.annee, typeof ad === 'number' && Number.isFinite(ad) && ad >= 0 ? Math.round(ad * 100) : null)
  }
  return { debutActivite: lu.debutActivite, recettes, motif: lu.debutActivite === null ? 'le début d’activité n’est pas en base' : null }
}
export function moteurs(lu: Lu) {
  const banques: BanquesDuDossier = banquesDuDossier({ etat: 'lus', comptes: lu.comptes }, PLAN)
  const caisseLue: CaisseLue = { dossierId: DOSSIER, enBase: true, lignes: lu.caisse, complete: true, motif: null }
  const recettesDeCaisse = recettesPourLesMoteurs(recettesDeCaisseDuDossier(caisseLue, DOSSIER, lu.categories, false))
  const operationsDeCaisse = operationsPourLesControles(operationsDeCaisseDuDossier(caisseLue, DOSSIER))
  const paiementsDeLaCaisse = paiementsParLaCaisseDuDossier(caisseLue, DOSSIER)
  if (recettesDeCaisse === null || operationsDeCaisse === null || paiementsDeLaCaisse === null) throw new Error('La caisse de la base ne se lit pas.')
  const paiements = paiementsDesPieces(lu.lignes, [], [], paiementsDeLaCaisse)
  const partsReleve = partsDuReleve(lu.lignes, lu.categories, [], false)
  const comptees = cotisationsComptees(lu.cotisations, lu.lignes, MODELE.mode)
  const ventes = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, dossierId: DOSSIER, factures: lu.factures, lignes: lu.lignesDeFacture, encaissements: lu.encaissements, parts: lu.parts, acomptes: SANS_ACOMPTE })
  const sourcesEcritures: SourcesDesEcrituresDeVente = {
    piecesCitees: AUCUNE_PIECE_CITEE, dossierId: DOSSIER, factures: lu.factures, lignes: lu.lignesDeFacture, encaissements: lu.encaissements, parts: lu.parts,
    mouvements: lu.lignes, exemplaires: [], reprises: [],
  }
  const pourLa2035 = ecrituresDesVentesPourLa2035({
    dossierId: DOSSIER, ventesParLesFactures: true, facturesSources: ventes.sources, lecture: { dossierId: DOSSIER, etat: 'lue', sources: sourcesEcritures },
    mode: MODELE.mode, plan: PLAN, banques,
  })
  const composition = ecrituresDesVentesFacturees({
    sources: { dossierId: DOSSIER, factures: lu.factures, lignes: lu.lignesDeFacture, encaissements: lu.encaissements, parts: lu.parts },
    mouvements: lu.lignes, comptesDeContrepartie: new Map(), exemplaires: [], mode: MODELE.mode, plan: PLAN, banques,
  })
  const acquisitions = acquisitionsDesBiens(lu.immobilisations, lu.natures, OUVERTURE)
  const validees = lu.pieces.filter((p) => p.statut === 'validee')
  // La frontière de l'onglet Écritures (`useExercicesValides`) : le 31 décembre du dernier exercice validé, nulle avant.
  const frontiere = frontiereDeValidation(lu.exercices.map((e) => e.annee))
  const partsPersonnelles = partsDuDossier(validees)
  const generation = ecrituresAGenerer(DOSSIER, piecesAComptabiliser(validees, lu.categories, acquisitions, ventes.sources), lu.brouillon, false, paiements, MODELE, frontiere, banques, partsPersonnelles)
  return { banques, paiements, partsReleve, comptees, ventes, sourcesEcritures, pourLa2035, composition, generation, validees, operationsDeCaisse, frontiere, acquisitions, partsPersonnelles }
}
/** Les quatre champs d'un BNC que la validation porte, comme useClotureDuDossier.ts les bâtit (FEC22c2) : le drapeau
 *  `CHAMPS_BNC_EXPORTES` baissé, la demande d'hier ; levé (04/12/2026), les entrées lues en entier — le registre des
 *  encaissements (le dossier a basculé), les factures sans fiche client (aucun code, EXP58-Q2), les échéances, les biens. */
export function champsDeLaValidation(lu: Lu): ChampsBncDeLaValidation {
  if (CHAMPS_BNC_EXPORTES === null) return { etat: 'non_exportes' }
  return {
    etat: 'exportes',
    entrees: {
      choix: CHAMPS_BNC_EXPORTES, registre: lu.encaissements,
      factures: lu.factures.map((f) => ({ id: f.id, numero: f.numero, statut: f.statut, tiers_siret: f.tiers_siret, source_de_la_vente: f.source_de_la_vente, codeDuClient: null })),
      cotisations: lu.cotisations, ventilations: [], acquisitions: acquisitionsDesBiens(lu.immobilisations, lu.natures, OUVERTURE), plan: PLAN,
    },
  }
}
/** Les mêmes, pour la numérotation de l'onglet Écritures (un exercice ouvert), avec les paiements des pièces. */
export function champsDuFec(lu: Lu, m: ReturnType<typeof moteurs>): ChampsBncDuFec {
  const c = champsDeLaValidation(lu)
  return c.etat === 'non_exportes' ? CHAMPS_BNC_NON_EXPORTES : { etat: 'exportes', entrees: { ...c.entrees, paiements: m.paiements } }
}
export function pourLa2035Pret(p: ReturnType<typeof ecrituresDesVentesPourLa2035>) {
  if (p.etat !== 'pret') throw new Error(`Les écritures des ventes ne sont pas prêtes : ${p.etat}`)
  return p.ecritures
}
/** La 2035 d'un exercice comme la Clôture la calcule ; `parts` : celles du dossier, ou leur absence pour la comparer (preuve.mts). */
export function declarationDe(an: number, lu: Lu, m: ReturnType<typeof moteurs>, parts: PartsPersonnelles) {
  return calculerDeclaration2035(an, m.validees, lu.categories, lu.immobilisations, m.comptees, lu.vehicules, false, m.paiements, m.partsReleve, [], PLAN, m.ventes, pourLa2035Pret(m.pourLa2035), recettesPourLesMoteurs(recettesDeCaisseDuDossier({ dossierId: DOSSIER, enBase: true, lignes: lu.caisse, complete: true, motif: null }, DOSSIER, lu.categories, false))!, ECRITURES_LIBRES_ABSENTES, parts, sortiesDuDossier(lu), VEHICULES_AU_REEL_ABSENTS)
}
export function ecranDeValidation(an: number, anneesValidees: number[], lu: Lu, aujourdHui: string) {
  const m = moteurs(lu)
  const declaration = declarationDe(an, lu, m, m.partsPersonnelles)
  const valeurs = valeursDesCases(declaration, AUCUNE_SAISIE_2035).valeurs
  const concordance = concordance2035(declaration, lu.brouillon, {
    piecesValidees: new Set(m.validees.map((x) => x.id)), piecesImmobilisees: new Set(lu.immobilisations.map((i) => i.piece_id ?? '')),
    mouvementsDesVentesFacturees: mouvementsClassesParEncaissements(lu.lignes),
  }, null, sortiesDeLaConcordance(sortiesDuDossier(lu), lu.immobilisations, PLAN_DU_DOSSIER, frontiereDeValidation(anneesValidees)))
  // L'émetteur que la facture a figé (le SIRET du dossier depuis DEMO-DONNEES), lu tel quel, comme la Checklist le lit.
  const facturesEmises = lu.factures.map((f) => ({ ...f, emetteur_siret: (f as { emetteur_siret?: string | null }).emetteur_siret ?? null, superpdp_invoice_id: null }))
  const etat = prealablesDeValidation({
    notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const }, annee: an, anneeCourante: Number(aujourdHui.slice(0, 4)), aujourdHui, modele: MODELE_DU_DOSSIER, assujettiTva: false, anneesValidees,
    lectureIncomplete: null, ecrituresLibres: ECRITURES_LIBRES_ABSENTES, piecesValidees: m.validees, piecesAValider: lu.pieces.filter((p) => p.statut === 'a_valider'),
    categories: lu.categories, immobilisations: lu.immobilisations, natures: lu.natures, ecritures: lu.brouillon, lignes: lu.lignes, ventilations: [], reglements: [], encaissees: [],
    cotisations: lu.cotisations, vehicules: lu.vehicules, emprunts: lu.emprunts, aNouveaux: lu.aNouveaux, soldesReportes: lu.soldesReportes, declarationsTva: [], periodiciteTva: 'mensuelle',
    comptesBancaires: { etat: 'lus', comptes: lu.comptes }, controlesReleves: lu.controles, doublonsTexte: [], facturesEmises, transmissions: [], facturesSources: m.ventes.sources,
    piecesCitees: m.ventes.piecesCitees,
    etatsDesVentes: etatsDesVentesFacturees({ sources: m.sourcesEcritures, brouillon: lu.brouillon, mode: MODELE.mode, plan: PLAN, banques: m.banques, anneesValidees, ventesParLesFactures: true }),
    ventesDeLaChecklist: ventesDeLaChecklist({ dossierId: DOSSIER, etat: 'lue' as const, sources: m.sourcesEcritures }, null), operationsDeCaisse: m.operationsDeCaisse, champsBnc: champsDeLaValidation(lu),
    declaration, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION, sorties: sortiesDeLaValidation(sortiesDuDossier(lu), ECRITURES_DES_SORTIES_PREVUES),
    conditionsDesSorties: { etat: 'lues', conditions: conditionsDuDossier(lu) } satisfies ConditionsDesSorties, concordance,
    // Ce qui cite les mouvements en trop (VALID-RELEVE-Q2 (A)) : l'outil ne lit pas la base ; aucune quand rien n'est à citer, sinon nul (pas lu).
    citationsDuRemede: citationsSansLecture({ etat: 'lus', comptes: lu.comptes }, lu.lignes, lu.controles, frontiereDeValidation(anneesValidees)),
  })
  return { m, declaration, valeurs, etat, concordance }
}
