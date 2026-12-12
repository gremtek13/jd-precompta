import { beforeAll, describe, expect, it } from 'vitest'
import { calculerDeclaration2035, type Declaration2035 } from './declaration2035'
import { paiementsDesPieces } from './rattachement'
import { partsDuReleve } from './partsDuReleve'
import { cotisationsComptees, ecritureDeLaCotisation } from './cotisationRapprochee'
import { ecritureDuPaiementPersonnel } from './cotisationPersonnelle'
import { ecritureDuMouvement } from './affectationBanque'
import { ecritureDuVirementPersonnel } from './virementPersonnel'
import { decoupageDuMouvement, ecritureDeLEcheance } from './echeanceEmprunt'
import { acquisitionsDesBiens, dotationsDuRegistre } from './amortissements'
import { ecritureDeLaSortie } from './ecrituresDeLaSortie'
import { sortieAJugerDeLaLigne } from './sortieDImmobilisation'
import { ecritureDuForfait } from './forfaitKilometrique'
import { calculerBalance, ecrituresAGenerer, piecesAComptabiliser } from './ecritures'
import { concordance2035, sortiesDeLaConcordance, type Concordance2035 } from './concordance2035'
import { CHAMPS_BNC_NON_EXPORTES, formaterFec, numeroterFec, type ChampsBncDuFec } from './fec'
import { CHAMPS_BNC_EXPORTES } from './champsBncExportes'
import type { PaiementsDesPieces } from './rattachement'
import { OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { PLAN_PAR_DEFAUT, type PlanComptable } from './planComptable'
import { banquesDuDossier } from './banqueDuMouvement'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import type { ModeleComptable } from './engagement'
import type { CotisationDeclaree, EcritureBrouillon, Immobilisation, LigneBancaire, NatureImmobilisation, Piece } from './types'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { modeleDeTest } from '../test/modeles'
import { NON_VALIDEE } from '../test/ecritures'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { ANNEE, D, anneeTiree, categories, euros, type AnneeTiree } from '../test/anneeBncTiree'
import { controlerLeFec } from '../../outils/fec/controleur.mjs'

// LES ÉCRITURES D'UNE ANNÉE TIRÉE, CONFRONTÉES À SA 2035 (relecture adverse du 12/12/2026, l'autre moitié de la chaîne de
// src/lib/declaration2035Recalcul.test.ts). Pour la même année fictive d'un BNC en trésorerie, non assujetti (src/test/
// anneeBncTiree.ts), plus une échéance payée du compte personnel et un virement personnel, on COMPOSE toutes les écritures que
// l'application écrit, par ses compositions pures et comme ses écrans les appellent : « Générer » (les pièces, leur part
// personnelle, la note de frais, l'acquisition d'un bien), chaque mouvement du relevé (une catégorie, une cotisation, une
// échéance d'emprunt, un virement personnel), le paiement depuis le compte personnel, les dotations du registre, la sortie d'un
// bien, le forfait kilométrique. Puis :
//   (a) chaque écriture s'équilibre au centime — sauf, nommées, celles que GEN-Q2 laisse (le reste d'une pièce payée en partie,
//       écrit seul à la date de sa facture : déséquilibré du reste exactement, et la validation le retient) ;
//   (b) la concordance de la 2035 ne rend aucun écart, hors des écarts voulus (`ECARTS_VOULUS`) ;
//   (c) la balance s'équilibre (au reste GEN-Q2 près), le 512 vaut le relevé écrit, le compte de l'exploitant porte exactement la
//       CSG-CRDS, les parts personnelles, la note de frais, le forfait, le paiement depuis le compte personnel et le virement ;
//   (d) le FEC de l'exercice, sans les pièces que la validation retient, passe le contrôleur indépendant (outils/fec/controleur.mjs) ;
//   (e) une écriture retirée au hasard fait paraître dans la concordance exactement son écart, et rien d'autre ne bouge.

const PLAN: PlanComptable = {
  ...PLAN_PAR_DEFAUT, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000',
}
const MODELE: ModeleComptable = { ...modeleDeTest('tresorerie'), plan: PLAN }
const BANQUES = banquesDuDossier({ etat: 'sans_objet' }, PLAN)
const NATURE: NatureImmobilisation = {
  id: 'n-materiel', dossier_id: null, libelle: 'Matériel', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '215400',
}
const FIN = `${ANNEE}-12-31`
const AUJOURDHUI = `${ANNEE + 1}-01-20`
const c = (euros: number) => Math.round(euros * 100)

// LES ÉCARTS VOULUS de la concordance, et leur raison :
// - `echeance_sans_paiement` : une échéance de cotisation de l'année sans prélèvement ni paiement personnel, que la 2035 compte à
//   son échéance (la supposition qu'elle dit) et que rien n'écrit ;
// - `piece_sans_date` : une pièce sans date de facture payée en partie ; le reste, que rien ne date, est écrit au jour du dépôt
//   et la 2035 l'ôte (GEN-Q2 : la validation retient l'écriture déséquilibrée).
const ECARTS_VOULUS = new Set(['echeance_sans_paiement', 'piece_sans_date'])

interface Composition {
  a: AnneeTiree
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
}

function contexte(validees: Piece[], immobilisations: Immobilisation[]) {
  return {
    piecesValidees: new Set(validees.map((p) => p.id)), piecesImmobilisees: new Set(immobilisations.map((i) => i.piece_id ?? '')),
    mouvementsDesVentesFacturees: new Set<string>(),
  }
}

function composer(graine: number): Composition {
  const a = anneeTiree(graine)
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
  const paiements = paiementsDesPieces(lignes, [], [], [])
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
  for (const s of sortiesTirees) {
    const bien = immobilisations.find((b) => b.id === s.immobilisation_id)!
    const e = ecritureDeLaSortie({
      sortie: sortieAJugerDeLaLigne(bien, s), libelleDuBien: bien.libelle, compteImmobilisation: NATURE.compte_immobilisation,
      mode: 'tresorerie', ouverture: null, aujourdhui: AUJOURDHUI,
      comptes: {
        dotations_amortissements: PLAN.dotations_amortissements, exploitant: PLAN.exploitant,
        valeur_des_immobilisations_cedees: PLAN.valeur_des_immobilisations_cedees!, produits_des_cessions: PLAN.produits_des_cessions!,
        creances_sur_cessions: PLAN.creances_sur_cessions!,
      },
    })
    if (e.refus !== null) throw new Error(e.refus)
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
    sortiesDeLaConcordance(sorties, immobilisations, PLAN))
  return { a, lignes, cotisations, immobilisations, validees, paiements, sorties, declaration, brouillon, concordance, restes, exploitant, sansEcriture }
}

/** L'écriture d'une ligne : sa source et sa date (une écriture par date, comme le FEC en trésorerie). */
const sourceDe = (e: EcritureBrouillon) => e.sortie_id ? `sortie:${e.sortie_id}` : e.piece_id ? `piece:${e.piece_id}`
  : e.immobilisation_id ? `bien:${e.immobilisation_id}` : e.vehicule_id ? `vehicule:${e.vehicule_id}`
    : e.cotisation_id ? `cotisation:${e.cotisation_id}` : `mouvement:${e.ligne_bancaire_id}`
function ecrituresDe(brouillon: readonly EcritureBrouillon[]): Map<string, EcritureBrouillon[]> {
  const m = new Map<string, EcritureBrouillon[]>()
  for (const e of brouillon) {
    const k = `${sourceDe(e)}|${e.date}`
    const l = m.get(k)
    if (l) l.push(e)
    else m.set(k, [e])
  }
  return m
}
const solde = (ls: readonly Pick<EcritureBrouillon, 'sens' | 'montant'>[]) => ls.reduce((s, e) => s + (e.sens === 'debit' ? 1 : -1) * c(e.montant), 0)
const effet = (ls: readonly EcritureBrouillon[]) => ls.filter((e) => /^[67]/.test(e.compte)).reduce((s, e) => s + (e.sens === 'credit' ? 1 : -1) * c(e.montant), 0)
const ecartsInvolontaires = (k: Concordance2035) => k.ecarts.filter((e) => !ECARTS_VOULUS.has(e.motif))
const enOctets = (t: string) => new TextEncoder().encode(t)

const GRAINES = Array.from({ length: 60 }, (_, i) => 20261212 + i * 7919)
const compositions = new Map<number, Composition>()

describe('les écritures d’une année tirée d’un BNC exonéré en trésorerie, confrontées à sa 2035', () => {
  beforeAll(() => {
    for (const g of GRAINES) compositions.set(g, composer(g))
  })

  it.each(GRAINES)('graine %i : chaque écriture s’équilibre au centime, hors du reste GEN-Q2, exact', (graine) => {
    const k = compositions.get(graine)!
    const desequilibrees = new Map<string, number>()
    for (const [cle, ls] of ecrituresDe(k.brouillon)) {
      const s = solde(ls)
      if (s === 0) continue
      const piece = cle.startsWith('piece:') ? cle.slice(6, cle.indexOf('|')) : cle
      desequilibrees.set(piece, (desequilibrees.get(piece) ?? 0) + s)
    }
    expect(desequilibrees).toEqual(k.restes)
  })

  it.each(GRAINES)('graine %i : la concordance ne rend que ses écarts voulus', (graine) => {
    const k = compositions.get(graine)!
    expect(ecartsInvolontaires(k.concordance)).toEqual([])
    // Chaque échéance de l'année sans paiement, et elle seule, se dit `echeance_sans_paiement`.
    const sansPaiement = k.cotisations.filter((x) => x.echeance.startsWith(`${ANNEE}-`) && !x.paiement_personnel_le
      && !k.lignes.some((l) => l.cotisation_id === x.id)).map((x) => `cotisation:${x.id}`).sort()
    expect(k.concordance.ecarts.filter((e) => e.motif === 'echeance_sans_paiement').map((e) => e.cle).sort()).toEqual(sansPaiement)
    // La sortie de l'année est à jour, dite à part (la valeur nette au 657).
    expect(k.concordance.sortiesDitesAPart?.map((s) => s.sortieId)).toEqual(k.sorties.sorties.map((s) => s.id))
  })

  it.each(GRAINES)('graine %i : la balance, le 512 et le compte de l’exploitant', (graine) => {
    const k = compositions.get(graine)!
    const balance = calculerBalance(k.brouillon, categories, [])
    const debit = balance.reduce((s, l) => s + c(l.totalDebit), 0)
    const credit = balance.reduce((s, l) => s + c(l.totalCredit), 0)
    expect(debit - credit).toBe([...k.restes.values()].reduce((s, r) => s + r, 0))
    const solde512 = c(balance.find((l) => l.compte === PLAN.banque)!.solde)
    expect(solde512).toBe(k.lignes.filter((l) => !k.sansEcriture.has(l.id)).reduce((s, l) => s + c(l.montant), 0))
    // Le compte de l'exploitant, hors des pièces GEN-Q2 dont la part ne s'écrit qu'en partie.
    const sansRestes = k.brouillon.filter((e) => !(e.piece_id && k.restes.has(e.piece_id)))
    expect(-solde(sansRestes.filter((e) => e.compte === PLAN.exploitant))).toBe(k.exploitant)
  })

  it.each(GRAINES)('graine %i : le FEC de l’exercice, à dix-huit et à vingt-deux champs, passe le contrôleur indépendant', (graine) => {
    const k = compositions.get(graine)!
    const retenus = new Set(k.restes.keys())
    const exercice = k.brouillon.filter((e) => e.date.startsWith(`${ANNEE}-`) && !(e.piece_id && retenus.has(e.piece_id)))
    const vingtDeux: ChampsBncDuFec = {
      etat: 'exportes',
      entrees: {
        choix: CHAMPS_BNC_EXPORTES!, paiements: k.paiements, registre: [], factures: [], cotisations: k.cotisations, ventilations: [],
        acquisitions: acquisitionsDesBiens(k.immobilisations, [NATURE], null), plan: PLAN,
      },
    }
    for (const [champs, colonnes] of [[CHAMPS_BNC_NON_EXPORTES, 18], [vingtDeux, 22]] as const) {
      const numerotation = numeroterFec(exercice, k.validees, categories, [], MODELE, k.lignes, [], OPERATIONS_DE_CAISSE_ABSENTES,
        champs, ECRITURES_LIBRES_ABSENTES)
      const r = controlerLeFec(enOctets(formaterFec(numerotation, new Map(), 'tresorerie')), { exercice: ANNEE })
      expect(r.fautes).toEqual([])
      expect(r.entete).toHaveLength(colonnes)
      // Aucune ligne du brouillon de l'exercice hors du fichier, aucune de plus : le même total au débit.
      expect(r.total.debit).toBe(exercice.filter((e) => e.sens === 'debit').reduce((s, e) => s + c(e.montant), 0))
      expect(r.total.credit).toBe(r.total.debit)
    }
  })

  it.each(GRAINES)('graine %i : une écriture retirée au hasard paraît dans la concordance, exactement', (graine) => {
    const k = compositions.get(graine)!
    const candidates = [...ecrituresDe(k.brouillon)].filter(([cle, ls]) => cle.split('|')[1].startsWith(`${ANNEE}-`) && effet(ls) !== 0)
    const [cle, retiree] = candidates[entierTire(tirage(graine + 1), candidates.length)]
    const reste = k.brouillon.filter((e) => !retiree.includes(e))
    const apres = concordance2035(k.declaration, reste, contexte(k.validees, k.immobilisations), null,
      sortiesDeLaConcordance(k.sorties, k.immobilisations, PLAN))
    // La clé de la concordance : la cotisation payée d'un mouvement se range sous lui.
    const source = cle.split('|')[0]
    const ligne = k.lignes.find((l) => `mouvement:${l.id}` === source)
    const attendue = ligne?.cotisation_id ? `mouvement:${ligne.id}` : source
    const avant = new Map(k.concordance.ecarts.map((e) => [e.cle, e]))
    const ensuite = new Map(apres.ecarts.map((e) => [e.cle, e]))
    for (const [x, e] of avant) if (x !== attendue) expect(ensuite.get(x)).toEqual(e)
    // Son groupe : ce que la 2035 compte ne bouge pas, ce qui est écrit perd l'effet retiré. Un groupe qui concordait s'écarte
    // d'autant ; un groupe déjà en écart (le reste sans date, `piece_sans_date`) peut s'en trouver réconcilié, et sortir.
    const ecritDeLaSource = effet(k.brouillon.filter((x) => x.date.startsWith(`${ANNEE}-`) && sourceDe(x) === source))
    const declare = avant.has(attendue) ? c(avant.get(attendue)!.declaration) : ecritDeLaSource
    const ecritAvant = avant.has(attendue) ? c(avant.get(attendue)!.ecritures) : declare
    const ecritApres = ecritAvant - effet(retiree)
    if (ecritApres === declare) {
      expect(ensuite.has(attendue)).toBe(false)
    } else {
      expect(c(ensuite.get(attendue)!.ecritures)).toBe(ecritApres)
      expect(c(ensuite.get(attendue)!.declaration)).toBe(declare)
    }
    expect([...ensuite.keys()].filter((x) => !avant.has(x))).toEqual(avant.has(attendue) || ecritApres === declare ? [] : [attendue])
    expect(apres.concorde).toBe(ensuite.size === 0)
  })
})
