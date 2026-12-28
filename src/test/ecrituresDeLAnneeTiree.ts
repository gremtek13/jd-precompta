import { expect } from 'vitest'
import { calculerDeclaration2035, type Declaration2035 } from '../lib/declaration2035'
import { AUCUN_PAIEMENT_PAR_LA_CAISSE, paiementsDesPieces } from '../lib/rattachement'
import { partsDuReleve } from '../lib/partsDuReleve'
import { cotisationsComptees, ecritureDeLaCotisation } from '../lib/cotisationRapprochee'
import { ecritureDuPaiementPersonnel } from '../lib/cotisationPersonnelle'
import { ecritureDuMouvement } from '../lib/affectationBanque'
import { ecritureDuVirementPersonnel } from '../lib/virementPersonnel'
import { decoupageDuMouvement, ecritureDeLEcheance } from '../lib/echeanceEmprunt'
import { acquisitionsDesBiens, dotationsDuRegistre } from '../lib/amortissements'
import { ecritureDeLaSortie } from '../lib/ecrituresDeLaSortie'
import { sortieAJugerDeLaLigne } from '../lib/sortieDImmobilisation'
import { ecritureDuForfait } from '../lib/forfaitKilometrique'
import { ecrituresAGenerer, piecesAComptabiliser } from '../lib/ecritures'
import { concordance2035, sortiesDeLaConcordance, type Concordance2035 } from '../lib/concordance2035'
import type { PaiementsDesPieces } from '../lib/rattachement'
import { PLAN_PAR_DEFAUT, type PlanComptable } from '../lib/planComptable'
import { banquesDuDossier } from '../lib/banqueDuMouvement'
import { CAISSE_ABSENTE } from '../lib/recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from '../lib/ecrituresLibresDesExports'
import { VEHICULES_AU_REEL_ABSENTS } from '../lib/vehiculesAuReelDeLa2035'
import type { ModeleComptable } from '../lib/engagement'
import type { Categorie, CotisationDeclaree, EcritureBrouillon, Immobilisation, LigneBancaire, NatureImmobilisation, Piece } from '../lib/types'
import { ventesFactureesVides } from './ventesFacturees'
import { modeleDeTest } from './modeles'
import { NON_VALIDEE } from './ecritures'
import { entierTire, tirage } from './encaissementsBatterie'
import { ANNEE, D, anneeTiree, categories as CATEGORIES_DE_L_ANNEE, euros, type AnneeTiree } from './anneeBncTiree'

// LA COMPOSITION DES ÉCRITURES D'UNE ANNÉE TIRÉE (src/test/anneeBncTiree.ts) : toutes celles que l'application écrit, par ses
// compositions pures et comme ses écrans les appellent. Sortie de src/lib/ecrituresDeLAnneeTiree.test.ts (qui la confronte à la
// concordance, à la balance et au FEC) pour servir aussi src/lib/pointsDeLAnneeTiree.test.ts (les points de la Vue d'ensemble et
// les préalables de la validation). `transformer` change l'année tirée avant la composition (une année « propre », un défaut
// planté) ; `categories` remplace les catégories de l'année (une catégorie de plus pour un défaut).

export const PLAN: PlanComptable = {
  ...PLAN_PAR_DEFAUT, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000',
}
export const MODELE: ModeleComptable = { ...modeleDeTest('tresorerie'), plan: PLAN }
export const BANQUES = banquesDuDossier({ etat: 'sans_objet' }, PLAN)
export const NATURE: NatureImmobilisation = {
  id: 'n-materiel', dossier_id: null, libelle: 'Matériel', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '215400',
}
export const FIN = `${ANNEE}-12-31`
export const AUJOURDHUI = `${ANNEE + 1}-01-20`
export const c = (euros: number) => Math.round(euros * 100)

// LES ÉCARTS VOULUS de la concordance, et leur raison :
// - `echeance_sans_paiement` : une échéance de cotisation de l'année sans prélèvement ni paiement personnel, que la 2035 compte à
//   son échéance (la supposition qu'elle dit) et que rien n'écrit ;
// - `piece_sans_date` : une pièce sans date de facture payée en partie ; le reste, que rien ne date, est écrit au jour du dépôt
//   et la 2035 l'ôte (GEN-Q2 : la validation retient l'écriture déséquilibrée).
export const ECARTS_VOULUS = new Set(['echeance_sans_paiement', 'piece_sans_date'])

export interface Composition {
  a: AnneeTiree
  categories: Categorie[]
  lignes: LigneBancaire[]
  cotisations: CotisationDeclaree[]
  immobilisations: Immobilisation[]
  validees: Piece[]
  paiements: PaiementsDesPieces
  sorties: Extract<Parameters<typeof sortiesDeLaConcordance>[0], { etat: 'lues' }>
  declaration: Declaration2035
  brouillon: EcritureBrouillon[]
  concordance: Concordance2035
  /** Le reste d'une pièce payée en partie (GEN-Q2), en centimes signés au débit, par pièce. */
  restes: Map<string, number>
  /** Le solde attendu du compte de l'exploitant (crédit positif), en centimes, recalculé de l'année seule. */
  exploitant: number
  /** Les mouvements dont aucune écriture ne s'écrit : ceux d'une pièce à valider. */
  sansEcriture: Set<string>
  /** Les sorties que le module refuse, sans écriture. */
  sortiesRefusees: string[]
}

export function contexte(validees: Piece[], immobilisations: Immobilisation[]) {
  return {
    piecesValidees: new Set(validees.map((p) => p.id)), piecesImmobilisees: new Set(immobilisations.map((i) => i.piece_id ?? '')),
    mouvementsDesVentesFacturees: new Set<string>(),
  }
}

export function composer(graine: number, transformer: (a: AnneeTiree) => AnneeTiree = (x) => x, categories: Categorie[] = CATEGORIES_DE_L_ANNEE): Composition {
  const a = transformer(anneeTiree(graine))
  // De quoi l'année n'a pas : une échéance payée du compte personnel, et un virement personnel — tirés à part, l'année intacte.
  const suivant = tirage(graine ^ 0x5bd1e995)
  const entre = (x: number, y: number) => x + entierTire(suivant, y - x + 1)
  const deux = (n: number) => String(n).padStart(2, '0')
  const m = entre(20_000, 300_000)
  const csg = entre(1, Math.floor(m * 0.4))
  const impots = entre(0, 1) === 0 ? 0 : entre(1, Math.min(20_000, m - csg - 1))
  const echeancePerso: CotisationDeclaree = {
    id: 'cot-perso', dossier_id: D, echeance: `${ANNEE}-${deux(entre(1, 11))}-05`, montant_appele: euros(m), montant_verse: null,
    montant_csg_crds: euros(csg), montant_autres_impots: impots ? euros(impots) : null, previsionnel: false,
    created_at: '2026-01-01T00:00:00Z', paiement_personnel_le: `${ANNEE}-${deux(entre(1, 12))}-${deux(entre(1, 28))}`,
  } as CotisationDeclaree
  const virement = entre(10_000, 500_000)
  const lignes: LigneBancaire[] = [...a.lignes, {
    ...a.lignes[0], id: 'l-perso', date: `${ANNEE}-${deux(entre(1, 12))}-${deux(entre(1, 28))}`, montant: -euros(virement),
    statut: 'ignoree', prelevement_personnel: true, categorie_id: null, piece_id: null, cotisation_id: null, emprunt_id: null,
    emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, libelle: 'VIR PERSONNEL',
  }]
  const cotisations = [...a.cotisations, echeancePerso]
  // La sortie du bien, sous chacune de ses trois natures, et la quote-part professionnelle d'un bien mixte (qui ne joue que dans la
  // 2035, SORTIE-Q2 (A)) ; une mise au rebut qui ne rapporte rien.
  const nature = (['cession', 'mise_au_rebut', 'retrait'] as const)[entre(0, 2)]
  const quart = entre(1, 4)
  const sortiesTirees = a.sorties.map((x) => ({
    ...x, nature, quote_part_numerateur: quart, quote_part_denominateur: 4, prix: nature === 'mise_au_rebut' && entre(0, 1) === 0 ? 0 : x.prix,
  }))
  const immobilisations = a.immobilisations.map((b) => ({ ...b, nature_id: NATURE.id }))
  const validees = a.pieces.filter((p) => p.statut === 'validee')
  const parts = { etat: 'lues' as const, parPiece: a.parts }
  const sorties = { etat: 'lues' as const, sorties: sortiesTirees }
  const paiements = paiementsDesPieces(lignes, [], [], AUCUN_PAIEMENT_PAR_LA_CAISSE)
  const ventes = ventesFactureesVides(D)
  const declaration = calculerDeclaration2035(
    ANNEE, a.pieces, categories, immobilisations, cotisationsComptees(cotisations, lignes, 'tresorerie'), a.vehicules, false,
    paiements, partsDuReleve(lignes, categories, [], false), [], PLAN, ventes, { etat: 'sans_bascule' }, CAISSE_ABSENTE,
    ECRITURES_LIBRES_ABSENTES, parts, sorties, VEHICULES_AU_REEL_ABSENTS,
  )

  // LE BROUILLON, geste par geste.
  let n = 0
  const brouillon: EcritureBrouillon[] = []
  const ecrire = (x: Pick<EcritureBrouillon, 'date' | 'compte' | 'libelle' | 'montant' | 'sens'> & Partial<EcritureBrouillon>) => {
    brouillon.push({
      ...NON_VALIDEE, id: `e-${n++}`, dossier_id: D, statut: 'proposee', created_at: `${ANNEE + 1}-01-10T10:00:00Z`, piece_id: null,
      ligne_bancaire_id: null, immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null,
      encaissement_id: null, facture_id: null, operation_caisse_id: null, sortie_id: null, ...x,
    })
  }
  // « Générer les écritures manquantes » (EcrituresTab) : les pièces validées, l'acquisition d'un bien à sa nature.
  const generation = ecrituresAGenerer(D, piecesAComptabiliser(validees, categories, acquisitionsDesBiens(immobilisations, [NATURE], null), ventes.sources),
    [], false, paiements, MODELE, null, BANQUES, parts)
  expect(generation.partsRetenues).toEqual([])
  expect(generation.banquesInconnues).toEqual([])
  for (const l of generation.lignes) ecrire(l)
  // Chaque mouvement du relevé, par la composition de son geste.
  const categorieDe = new Map(categories.map((k) => [k.id, k]))
  const cotisationDe = new Map(cotisations.map((k) => [k.id, k]))
  for (const l of lignes) {
    const composees = l.prelevement_personnel ? ecritureDuVirementPersonnel(l, MODELE)
      : l.categorie_id ? ecritureDuMouvement(l, categorieDe.get(l.categorie_id)!.compte_comptable!, null, PLAN)
        : l.cotisation_id ? ecritureDeLaCotisation(l, cotisationDe.get(l.cotisation_id)!, 'tresorerie', PLAN)
          : l.emprunt_id ? ecritureDeLEcheance(l, decoupageDuMouvement(l)!, PLAN)
            : []
    for (const k of composees) ecrire({ date: l.date, ...k, ligne_bancaire_id: l.id })
  }
  // L'échéance payée du compte personnel, à la date saisie.
  for (const k of cotisations.filter((x) => x.paiement_personnel_le)) {
    for (const l of ecritureDuPaiementPersonnel(k, MODELE)) ecrire({ date: k.paiement_personnel_le!, ...l, cotisation_id: k.id })
  }
  // Les dotations que le registre attend (ImmobilisationsTab), puis l'écriture de chaque sortie.
  for (const d of dotationsDuRegistre(immobilisations, [NATURE], [], null, ANNEE, null, PLAN, sorties)) {
    expect(d.refus).toBeNull()
    for (const k of d.attendues ?? []) ecrire({ date: `${d.annee}-12-31`, ...k, immobilisation_id: d.immobilisation.id })
  }
  const sortiesRefusees: string[] = []
  for (const s of sortiesTirees) {
    const bien = immobilisations.find((b) => b.id === s.immobilisation_id)!
    const e = ecritureDeLaSortie({
      sortie: sortieAJugerDeLaLigne(bien, s), libelleDuBien: bien.libelle, compteImmobilisation: NATURE.compte_immobilisation,
      mode: 'tresorerie', ouverture: null, frontiere: null, aujourdhui: AUJOURDHUI,
      comptes: {
        dotations_amortissements: PLAN.dotations_amortissements, exploitant: PLAN.exploitant,
        valeur_des_immobilisations_cedees: PLAN.valeur_des_immobilisations_cedees!, produits_des_cessions: PLAN.produits_des_cessions!,
        creances_sur_cessions: PLAN.creances_sur_cessions!,
      },
    })
    // Une sortie que le module refuse ne s'écrit pas (l'écran ne l'offre pas) : comptée, pour que l'appelant le sache.
    if (e.refus !== null) { sortiesRefusees.push(s.id); continue }
    for (const k of e.lignes) ecrire({ date: s.date_sortie, ...k, sortie_id: s.id })
  }
  for (const v of a.vehicules) for (const k of ecritureDuForfait(v, MODELE, null) ?? []) ecrire({ date: FIN, ...k, vehicule_id: v.id })

  // CE QUE L'ANNÉE DIT, sans l'application : le reste de chaque pièce payée en partie (GEN-Q2), et ce que porte l'exploitant.
  const payeDe = new Map<string, number>()
  for (const l of lignes) if (l.piece_id) payeDe.set(l.piece_id, (payeDe.get(l.piece_id) ?? 0) - c(l.montant))
  const restes = new Map<string, number>()
  for (const p of validees) {
    if (!payeDe.has(p.id)) continue
    const reste = c(p.montant_ttc!) - payeDe.get(p.id)!
    if (reste !== 0) restes.set(p.id, reste)
  }
  const sansEcriture = new Set(lignes.filter((l) => l.piece_id && !validees.some((p) => p.id === l.piece_id)).map((l) => l.id))
  let exploitant = 0
  for (const l of lignes) {
    const k = l.cotisation_id ? cotisationDe.get(l.cotisation_id)! : null
    if (k?.montant_csg_crds) exploitant -= Math.sign(-l.montant) * c(k.montant_csg_crds)
    if (l.prelevement_personnel) exploitant -= c(-l.montant)
  }
  exploitant += m - csg // le paiement personnel : l'échéance moins sa CSG-CRDS, l'apport net
  for (const p of validees) {
    const perso = a.parts.get(p.id)
    // La part personnelle d'une pièce payée en entier, sur toutes ses dates : l'exploitant la porte au débit, au centime.
    if (perso !== undefined && !restes.has(p.id)) exploitant -= perso
    if (p.type_piece === 'note_frais') exploitant += c(p.montant_ttc!)
  }
  exploitant += a.attendu.get('BJ') ?? 0
  // Le retrait d'un bien : sa valeur vénale au débit de l'exploitant, face au 757 (BOI-BNC-BASE-30-10, § 90).
  for (const x of sortiesTirees) if (x.nature === 'retrait') exploitant -= c(x.prix)
  const concordance = concordance2035(declaration, brouillon, contexte(validees, immobilisations), null,
    sortiesDeLaConcordance(sorties, immobilisations, PLAN, null))
  return { a, categories, lignes, cotisations, immobilisations, validees, paiements, sorties, declaration, brouillon, concordance, restes, exploitant, sansEcriture, sortiesRefusees }
}

