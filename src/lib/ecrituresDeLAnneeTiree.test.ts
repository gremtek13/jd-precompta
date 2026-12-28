import { beforeAll, describe, expect, it } from 'vitest'
import { acquisitionsDesBiens } from './amortissements'
import { calculerBalance } from './ecritures'
import { concordance2035, sortiesDeLaConcordance, type Concordance2035 } from './concordance2035'
import { CHAMPS_BNC_NON_EXPORTES, formaterFec, numeroterFec, type ChampsBncDuFec } from './fec'
import { CHAMPS_BNC_EXPORTES } from './champsBncExportes'
import { OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import type { EcritureBrouillon } from './types'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { ANNEE, categories } from '../test/anneeBncTiree'
import { ECARTS_VOULUS, MODELE, NATURE, PLAN, c, composer, contexte, type Composition } from '../test/ecrituresDeLAnneeTiree'
import { controlerLeFec } from '../../outils/fec/controleur.mjs'

// LES ÉCRITURES D'UNE ANNÉE TIRÉE, CONFRONTÉES À SA 2035 (relecture adverse du 12/12/2026, l'autre moitié de la chaîne de
// src/lib/declaration2035Recalcul.test.ts). Pour la même année fictive d'un BNC en trésorerie, non assujetti (src/test/
// anneeBncTiree.ts), plus une échéance payée du compte personnel et un virement personnel, on COMPOSE toutes les écritures que
// l'application écrit (src/test/ecrituresDeLAnneeTiree.ts), par ses compositions pures et comme ses écrans les appellent : « Générer » (les pièces, leur part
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
    expect(k.sortiesRefusees).toEqual([])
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
      sortiesDeLaConcordance(k.sorties, k.immobilisations, PLAN, null))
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
