import { beforeAll, describe, expect, it, vi } from 'vitest'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { dotationAEcrireAvecSortie, dotationsDuRegistre, planAmortissement, refusBien } from './amortissements'
import { arrondirPourFormulaire, valeursDesCases } from './cases2035'
import { cotisationsComptees } from './cotisationRapprochee'
import { calculerDeclaration2035 } from './declaration2035'
import { tableauDesImmobilisations } from './declaration2035SD'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { ecritureDeLaSortie, type ComptesDeLaSortie } from './ecrituresDeLaSortie'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { paiementsDesPieces } from './rattachement'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import {
  dotationDeLExerciceAvecSortie, SORTIES_ABSENTES, sortieAJugerDeLaLigne, sortieDUnBien, type NatureDeLaSortie, type SortiesDuRegistre,
} from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { Categorie, Immobilisation, NatureImmobilisation } from './types'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { ventesFactureesVides } from '../test/ventesFacturees'

// LE REGISTRE DES IMMOBILISATIONS D'UN BNC EN TRÉSORERIE, RECALCULÉ À PART (relecture adverse du 12/12/2026).
//
// Le JUGEMENT ne prend rien du moteur (lib/amortissements.ts) : le rang d'un jour, le cumul, la dotation, la veille d'une sortie
// et l'écriture attendue sont refaits ici, en entiers, d'après la règle écrite :
// - linéaire, prorata temporis depuis la mise en service (sinon l'acquisition), le temps couru « en nombre de jours »
//   (BOI-BIC-AMT-20-10, mise en service) ; l'application compte l'année pour 360 jours et le mois pour 30 (le 31 compté comme
//   le 30), la convention que l'administration admet pour un décompte de douze mois (BOI-BIC-AMT-20-40-10-20 ; la même en base,
//   `rang_360`) — la convention se confronte ici à des bornes indépendantes d'elle (une année pleine fait la valeur ÷ la durée) ;
// - le cumul s'arrondit au centime, le demi-centime vers le haut, jamais l'annuité : la somme des dotations est la valeur ;
// - un cumul repris (EXP58-Q5) : la valeur nette restante répartie sur les jours qui restent du plan ;
// - une sortie : la dotation de son année jusqu'à la VEILLE (BOI-BNC-BASE-30-20, § 90), portée par l'écriture de la sortie, plus
//   rien au 31 décembre ensuite ; l'écriture sort la valeur d'origine et les amortissements pratiqués (PCG, classe 2, 657/757).
// Les fonctions de l'application ne sont appelées que comme SUJETS : leur sortie est confrontée au recalcul.

// - le drapeau de la n° 142 levé (BIENREPRIS2-Q1 (B), lib/bienReprisApresLaValidationDrapeau.ts) : l'exercice que le cumul repris
//   d'un bien couvre (son 31 décembre au plus tard le jour du cumul) ne compte aucune dotation, ni en CH ni en colonne 7 du tableau
//   I, qui en porte le cumul de la fin d'année entier en antérieurs (lib/declaration2035.ts, lib/declaration2035SD.ts). La batterie
//   se joue dans les deux états, quel que soit celui du dépôt (simulation de la levée du 01/01/2027 : le recalcul ne connaissait que
//   l'état baissé, et la levée le rendait rouge sans qu'aucun chiffre du moteur soit faux).
const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./bienReprisApresLaValidationDrapeau', () => ({ get BIEN_REPRIS_APRES_LA_VALIDATION_PREVU() { return drapeau.leve } }))

// ── Le recalcul, sans le moteur ─────────────────────────────────────────────────────────────────────────────────────────────
const [ANNEE, MOIS, JOUR] = [0, 1, 2]
const parties = (d: string) => d.split('-').map(Number)
const rang = (d: string) => { const p = parties(d); return p[ANNEE] * 360 + (p[MOIS] - 1) * 30 + Math.min(p[JOUR], 30) - 1 }
const finDAnnee = (a: number) => `${a}-12-31`
const clamp = (x: number, bas: number, haut: number) => Math.min(Math.max(x, bas), haut)
/** p ÷ q au plus proche, le demi vers le haut, p ≥ 0, q > 0. */
const auPlusProche = (p: bigint, q: bigint) => (2n * p + q) / (2n * q)
const centimes = (euros: number) => BigInt(Math.round(euros * 100))

function cumulRecalcule(b: Immobilisation, t: number): bigint {
  const V = centimes(b.valeur)
  const D = b.duree_annees
  const s = rang(b.date_mise_en_service ?? b.date_acquisition)
  if (b.cumul_repris == null || b.cumul_repris_au == null) {
    return auPlusProche(V * BigInt(clamp(t - s + 1, 0, 360 * D)), BigInt(360 * D))
  }
  const R = centimes(b.cumul_repris)
  const r = rang(b.cumul_repris_au)
  if (t < r) {
    const n = r - s + 1
    if (n <= 0) return 0n
    return auPlusProche(R * BigInt(clamp(t - s + 1, 0, n)), BigInt(n))
  }
  const debut = Math.max(r + 1, s)
  const restants = Math.max(s + 360 * D - debut, 1)
  return R + auPlusProche((V - R) * BigInt(clamp(t - debut + 1, 0, restants)), BigInt(restants))
}

/** Le drapeau de la n° 142 levé : l'exercice que le cumul repris couvre, son 31 décembre au plus tard le jour du cumul. */
const couvertParLeCumul = (b: Immobilisation, annee: number) =>
  drapeau.leve && b.cumul_repris != null && b.cumul_repris_au != null && finDAnnee(annee) <= b.cumul_repris_au
/** Le rang du jour des antérieurs du tableau I : le 31 décembre d'avant ; celui de l'année même quand le cumul la couvre. */
const rangDesAnterieurs = (b: Immobilisation, annee: number) => rang(finDAnnee(couvertParLeCumul(b, annee) ? annee : annee - 1))

/** La dotation d'un exercice, sortie comprise : arrêtée à la veille de la sortie, nulle après (le plan, quel que soit le drapeau). */
function dotationRecalculee(b: Immobilisation, annee: number, sortie: string | null): bigint {
  let fin = rang(finDAnnee(annee))
  let debut = rang(finDAnnee(annee - 1))
  if (sortie) { const veille = rang(sortie) - 1; fin = Math.min(fin, veille); debut = Math.min(debut, veille) }
  return cumulRecalcule(b, fin) - cumulRecalcule(b, debut)
}

/** Ce que la 2035 en compte, en CH et en colonne 7 du tableau I : rien d'un exercice que le cumul repris couvre, le drapeau levé. */
const dotationDeLa2035 = (b: Immobilisation, annee: number, sortie: string | null) =>
  couvertParLeCumul(b, annee) ? 0n : dotationRecalculee(b, annee, sortie)

// ── Le tirage ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
const bissextile = (a: number) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0
const joursDuMois = (a: number, m: number) => [31, bissextile(a) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
const iso = (a: number, m: number, j: number) => `${a}-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`
const jourSuivant = (d: string) => {
  const [a, m, j] = parties(d)
  if (j < joursDuMois(a, m)) return iso(a, m, j + 1)
  return m < 12 ? iso(a, m + 1, 1) : iso(a + 1, 1, 1)
}

interface Cas {
  graine: number
  biens: Immobilisation[]
  sorties: SortieEnBase[]
  ouverture: string | null
  annee: number
  mode: 'tresorerie' | 'engagement'
}

const NATURE: NatureImmobilisation = {
  id: 'n', dossier_id: null, libelle: 'Matériel', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '218300',
}
const COMPTES: ComptesDeLaSortie = {
  dotations_amortissements: PLAN_PAR_DEFAUT.dotations_amortissements, exploitant: '108000', valeur_des_immobilisations_cedees: '657000',
  produits_des_cessions: '757000', creances_sur_cessions: '462000',
}

function tirerCas(graine: number): Cas {
  const suivant = tirage(graine)
  const entier = (n: number) => entierTire(suivant, n)
  const date = (min: string, maxAnnee: number): string => {
    const [a0] = parties(min)
    const a = a0 + entier(maxAnnee - a0 + 1)
    const choix = entier(10)
    let d: string
    if (choix === 0) d = iso(a, 12, 31)
    else if (choix === 1) d = iso(a, 1, 1)
    else if (choix === 2) { const b = bissextile(a) ? a : a + (4 - (a % 4)); d = iso(b, 2, bissextile(b) ? 29 : 28) }
    else if (choix === 3) { const m = 1 + entier(12); d = iso(a, m, joursDuMois(a, m)) }
    else { const m = 1 + entier(12); d = iso(a, m, 1 + entier(joursDuMois(a, m))) }
    return d < min ? min : d
  }
  const ouverture = entier(3) === 0 ? null : `${2019 + entier(7)}-01-01`
  const biens: Immobilisation[] = []
  const sorties: SortieEnBase[] = []
  const nombre = 1 + entier(6)
  for (let i = 0; i < nombre; i++) {
    const valeurCentimes = entier(5) === 0 ? 1 + entier(99) : 1 + entier(100_000_000)
    const acquisition = date('2015-01-01', 2027)
    const service = entier(2) === 0 ? null : (entier(4) === 0 ? acquisition : date(acquisition, Number(acquisition.slice(0, 4)) + 1))
    const duree = 1 + entier(10)
    const bien: Immobilisation = {
      id: `b${i}`, dossier_id: 'd1', piece_id: null, nature_id: NATURE.id, libelle: `Bien ${i}`, valeur: valeurCentimes / 100,
      date_acquisition: acquisition, date_mise_en_service: service, duree_annees: duree, created_at: '2025-01-01T00:00:00Z',
      cumul_repris: null, cumul_repris_au: null,
    }
    // Un cumul repris, quand la base l'admettrait (immobilisations_cumul_repris_*) : au 31/12 qui précède l'ouverture, entre zéro
    // et la valeur, nul avant la mise en service, la valeur entière quand le plan est fini à son jour.
    const au = ouverture ? finDAnnee(Number(ouverture.slice(0, 4)) - 1) : null
    if (au && acquisition <= au && entier(2) === 0) {
      const s = rang(service ?? acquisition)
      const finie = s + 360 * duree < rang(au) + 2
      const theorique = cumulRecalcule(bien, rang(au))
      const R = au < (service ?? acquisition) ? 0n
        : finie ? centimes(bien.valeur)
          : entier(3) === 0 ? theorique : BigInt(entier(valeurCentimes + 1))
      if (!(finie && R !== centimes(bien.valeur))) {
        bien.cumul_repris = Number(R) / 100
        bien.cumul_repris_au = au
      }
    }
    biens.push(bien)
    if (entier(2) === 0) {
      const apres = bien.cumul_repris_au ? jourSuivant(bien.cumul_repris_au) : acquisition
      const choix = entier(6)
      const dateSortie = choix === 0 ? (service && service >= apres ? service : apres)
        : choix === 1 ? `${Math.max(Number(apres.slice(0, 4)) + 1, 2016)}-01-01`
          : date(apres, Number(apres.slice(0, 4)) + duree + 2)
      sorties.push({
        id: `s${i}`, dossier_id: 'd1', immobilisation_id: bien.id, nature: (['cession', 'mise_au_rebut', 'retrait'] as NatureDeLaSortie[])[entier(3)],
        date_sortie: dateSortie, prix: entier(4) === 0 ? 0 : entier(2_000_000) / 100, quote_part_numerateur: 1, quote_part_denominateur: 1,
        base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null,
        exoneration_denominateur: null, modifiee_le: '2026-01-01T00:00:00Z',
      })
    }
  }
  return { graine, biens, sorties, ouverture, annee: 2016 + entier(14), mode: entier(2) === 0 ? 'tresorerie' : 'engagement' }
}

const GRAINES = Array.from({ length: 400 }, (_, i) => 20261212 + 7919 * i)
const CATEGORIES = [{ id: 'c', poste_2035: 'Achats' }] as Categorie[]

function caseCH(c: Cas, sorties: SortiesDuRegistre, arrondie: boolean): number {
  const declaration = calculerDeclaration2035(
    c.annee, [], CATEGORIES, c.biens, cotisationsComptees([], [], 'tresorerie'), [], false, paiementsDesPieces([], [], [], []), [], [],
    PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, sorties,
    VEHICULES_AU_REEL_ABSENTS,
  )
  const valeurs = valeursDesCases(declaration, AUCUNE_SAISIE_2035).valeurs
  return (arrondie ? arrondirPourFormulaire(valeurs, c.annee) : valeurs).get('CH') ?? 0
}

interface Constat { graine: number; quoi: string }
const constats: Constat[] = []
let jugements = 0
const juger = (c: Cas, ok: boolean, quoi: () => string) => {
  jugements++
  if (!ok) constats.push({ graine: c.graine, quoi: `${drapeau.leve ? 'levé' : 'baissé'} — ${quoi()}` })
}

beforeAll(() => {
  for (const leve of [false, true]) {
    drapeau.leve = leve
    for (const graine of GRAINES) {
      const c = tirerCas(graine)
      const sortieDe = new Map(c.sorties.map((s) => [s.immobilisation_id, s.date_sortie]))
      const lues: SortiesDuRegistre = { etat: 'lues', sorties: c.sorties }

      for (const b of c.biens) {
        const V = centimes(b.valeur)
        const s = rang(b.date_mise_en_service ?? b.date_acquisition)
        const finPlan = s + 360 * b.duree_annees - 1
        // Aucun cumul au-delà de la base ; le cumul ne décroît jamais ; il atteint la base au dernier jour du plan, pas avant d'un
        // centime près qu'à cause de l'arrondi.
        let precedent = -1n
        for (let t = s - 2; t <= finPlan + 400; t += 37) {
          const x = cumulRecalcule(b, t)
          juger(c, x >= precedent && x <= V, () => `cumul de ${b.id} au rang ${t} : ${x} (avant ${precedent}, base ${V})`)
          precedent = x
        }
        juger(c, cumulRecalcule(b, Math.max(finPlan, b.cumul_repris_au ? rang(b.cumul_repris_au) + 1 : finPlan)) === V,
          () => `${b.id} n'est pas amorti en entier au bout de son plan`)
        // Sans cumul repris, le cumul est le prorata exact à moins d'un demi-centime.
        if (b.cumul_repris == null) {
          for (const t of [s, s + 179, s + 359, finPlan]) {
            const jours = BigInt(clamp(t - s + 1, 0, 360 * b.duree_annees))
            const ecart = cumulRecalcule(b, t) * BigInt(720 * b.duree_annees) - 2n * V * jours
            juger(c, ecart >= -BigInt(360 * b.duree_annees) && ecart <= BigInt(360 * b.duree_annees),
              () => `cumul de ${b.id} au rang ${t} hors du demi-centime`)
          }
        }

        // Le tableau d'amortissement : chaque dotation est celle du recalcul, leur somme fait la base au centime (avec le cumul repris).
        const plan = planAmortissement(b)
        let somme = b.cumul_repris != null ? centimes(b.cumul_repris) : 0n
        for (const l of plan) {
          const attendue = dotationRecalculee(b, l.annee, null)
          juger(c, centimes(l.dotation) === attendue, () => `plan de ${b.id}, ${l.annee} : ${l.dotation} au lieu de ${attendue}`)
          juger(c, centimes(l.cumul) <= V && centimes(l.valeurNette) === V - centimes(l.cumul), () => `plan de ${b.id}, ${l.annee} : cumul ${l.cumul}`)
          somme += centimes(l.dotation)
        }
        juger(c, somme === V, () => `plan de ${b.id} : somme ${somme} au lieu de ${V}`)

        // Une année pleine au milieu du plan, sans cumul repris : la valeur ÷ la durée, à un centime près.
        const premiere = Number((b.date_mise_en_service ?? b.date_acquisition).slice(0, 4))
        if (b.cumul_repris == null && b.duree_annees >= 2) {
          const pleine = dotationRecalculee(b, premiere + 1, null)
          const ecart = pleine * BigInt(b.duree_annees) - V
          juger(c, ecart >= -BigInt(b.duree_annees) && ecart <= BigInt(b.duree_annees), () => `année pleine de ${b.id} : ${pleine}`)
        }

        // La sortie : la dotation de l'année jusqu'à la veille, celle de la 2035, de la plus-value et de l'écriture ; plus rien après.
        const dateSortie = sortieDe.get(b.id) ?? null
        for (let a = premiere - 1; a <= premiere + b.duree_annees + 2; a++) {
          const attendue = dotationRecalculee(b, a, dateSortie)
          juger(c, centimes(dotationDeLExerciceAvecSortie(b, a, dateSortie)) === attendue,
            () => `2035 de ${b.id}, ${a} (sortie ${dateSortie}) : ${dotationDeLExerciceAvecSortie(b, a, dateSortie)} au lieu de ${attendue}`)
          const auTrenteEtUn = dotationAEcrireAvecSortie(b, a, c.ouverture, dateSortie)
          const ecrite = (dateSortie && a >= Number(dateSortie.slice(0, 4))) || (c.ouverture && finDAnnee(a) < c.ouverture) ? 0n : attendue
          juger(c, centimes(auTrenteEtUn) === ecrite, () => `dotation du 31/12 de ${b.id}, ${a} : ${auTrenteEtUn} au lieu de ${ecrite}`)
        }
        if (dateSortie) {
          const l = c.sorties.find((x) => x.immobilisation_id === b.id)!
          const anneeSortie = Number(dateSortie.slice(0, 4))
          const pratiques = cumulRecalcule(b, rang(dateSortie) - 1)
          const complement = pratiques - cumulRecalcule(b, rang(finDAnnee(anneeSortie - 1)))
          const jugement = sortieDUnBien(sortieAJugerDeLaLigne(b, l))
          juger(c, jugement.sortie != null, () => `sortie de ${b.id} refusée : ${jugement.refus}`)
          if (jugement.sortie) {
            juger(c, BigInt(jugement.sortie.amortissementsPratiques) === pratiques && BigInt(jugement.sortie.dotationDeLAnnee) === complement
              && BigInt(jugement.sortie.valeurNette) === V - pratiques,
            () => `sortie de ${b.id} : pratiqués ${jugement.sortie!.amortissementsPratiques}/${pratiques}, VNC ${jugement.sortie!.valeurNette}`)
          }
          const ecriture = ecritureDeLaSortie({
            sortie: sortieAJugerDeLaLigne(b, l), libelleDuBien: b.libelle, compteImmobilisation: NATURE.compte_immobilisation, mode: c.mode,
            ouverture: c.ouverture, frontiere: null, aujourdhui: '2040-12-31', comptes: COMPTES,
          })
          juger(c, ecriture.refus === null, () => `écriture de la sortie de ${b.id} refusée : ${ecriture.refus}`)
          if (ecriture.lignes && ecriture.lignes.length > 0) {
            const solde = (compte: string | null, sens: 'debit' | 'credit') => ecriture.lignes!
              .filter((x) => (compte === null || x.compte === compte) && x.sens === sens).reduce((t, x) => t + centimes(x.montant), 0n)
            juger(c, solde(null, 'debit') === solde(null, 'credit'), () => `écriture de la sortie de ${b.id} déséquilibrée`)
            juger(c, ecriture.lignes.every((x) => x.montant > 0), () => `écriture de la sortie de ${b.id} : une ligne nulle`)
            juger(c, solde('218300', 'credit') === V, () => `la sortie de ${b.id} ne sort pas la valeur d'origine`)
            juger(c, solde(COMPTES.valeur_des_immobilisations_cedees, 'debit') === V - pratiques, () => `657 de ${b.id} ≠ VNC`)
            juger(c, solde(COMPTES.dotations_amortissements, 'debit') === complement, () => `complément de ${b.id} : ${solde(COMPTES.dotations_amortissements, 'debit')} ≠ ${complement}`)
            // Le 28 se solde : à-nouveaux + dotations du 31/12 écrites + complément = amortissements pratiqués, débités à la sortie.
            const debutEcrit = c.ouverture ? Number(c.ouverture.slice(0, 4)) : premiere
            let credit28 = c.ouverture ? cumulRecalcule(b, rang(c.ouverture) - 1) : 0n
            for (let a = Math.min(debutEcrit, premiere); a < anneeSortie; a++) credit28 += centimes(dotationAEcrireAvecSortie(b, a, c.ouverture, dateSortie))
            credit28 += solde('281830', 'credit')
            juger(c, credit28 === solde('281830', 'debit') && solde('281830', 'debit') === pratiques,
              () => `28 de ${b.id} non soldé : crédits ${credit28}, débit ${solde('281830', 'debit')}, pratiqués ${pratiques}`)
          } else if (ecriture.lignes) {
            juger(c, c.ouverture != null && dateSortie < c.ouverture, () => `sortie de ${b.id} sans écriture après l'ouverture`)
          }
        }
      }

      // CH : la somme des dotations recalculées, sorties comprises, au centime ; arrondie, celle de la ligne « à reporter ligne CH ».
      const sommeCH = c.biens.reduce((t, b) => t + dotationDeLa2035(b, c.annee, sortieDe.get(b.id) ?? null), 0n)
      const ch = caseCH(c, lues, false)
      juger(c, centimes(ch) === sommeCH, () => `CH ${c.annee} : ${ch} au lieu de ${Number(sommeCH) / 100}`)

      // Le tableau I de la 2035-SD sur les biens qui ne sortent pas (cette branche : le tableau ne lit pas encore les sorties).
      const restes = { ...c, biens: c.biens.filter((b) => !sortieDe.has(b.id)) }
      const formulaire = new Map([['CH', caseCH(restes, SORTIES_ABSENTES, true)]])
      // L'entrée passe par une variable : `sorties` n'est pas encore un champ du tableau sur cette branche (17de605c l'ajoute,
      // obligatoire) ; ainsi le même test se compile avant et après, et les biens qui ne sortent pas n'en dépendent pas.
      const entreeSD = {
        annee: c.annee, formulaire, immobilisations: restes.biens, assujettiTva: false, vehiculesSousLeBareme: 0, sorties: SORTIES_ABSENTES,
      }
      const t = tableauDesImmobilisations(entreeSD)
      const sommeTableau = restes.biens.filter((b) => b.date_acquisition <= finDAnnee(c.annee))
        .reduce((s2, b) => s2 + dotationDeLa2035(b, c.annee, null), 0n)
      juger(c, t.concorde && t.totalGeneral === formulaire.get('CH') && t.lignes.reduce((s2, l) => s2 + l.annee, 0) === t.totalGeneral,
        () => `tableau I ${c.annee} : total ${t.totalGeneral}, CH ${formulaire.get('CH')}, recalcul ${sommeTableau}`)
      for (const l of t.lignes) {
        const b = restes.biens.find((x) => x.id === l.id)!
        const exacte = dotationDeLa2035(b, c.annee, null)
        juger(c, Math.abs(l.annee * 100 - Number(exacte)) < 100, () => `tableau I, ${b.id} : ${l.annee} pour ${exacte} centimes`)
        juger(c, l.anterieurs * 100 - Number(cumulRecalcule(b, rangDesAnterieurs(b, c.annee))) <= 50
          && l.anterieurs * 100 - Number(cumulRecalcule(b, rangDesAnterieurs(b, c.annee))) > -50, () => `tableau I, ${b.id} : antérieurs ${l.anterieurs}`)
      }

      // 12/12/2026 : le tableau I lit les sorties. Sur TOUT le registre, sorties lues : la colonne 7 redit CH (la case arrondie, et
      // la somme exacte des dotations de ses lignes au centime) ; un bien sorti avant l'année n'y est plus, un bien sorti dans
      // l'année le dit et porte sa dotation jusqu'à la veille ; ses antérieurs, le cumul du 31/12 d'avant arrêté au même jour.
      const chArrondie = caseCH(c, lues, true)
      const avecSorties = tableauDesImmobilisations({
        annee: c.annee, formulaire: new Map([['CH', chArrondie]]), immobilisations: c.biens, assujettiTva: false, vehiculesSousLeBareme: 0, sorties: lues,
      })
      const attendus = c.biens.filter((b) => b.date_acquisition <= finDAnnee(c.annee)
        && !(sortieDe.has(b.id) && Number(sortieDe.get(b.id)!.slice(0, 4)) < c.annee)).map((b) => b.id).sort()
      juger(c, JSON.stringify(avecSorties.lignes.map((l) => l.id).sort()) === JSON.stringify(attendus),
        () => `tableau I ${c.annee} avec sorties : biens ${avecSorties.lignes.map((l) => l.id)} au lieu de ${attendus}`)
      const sommeDesLignes = avecSorties.lignes.reduce((s2, l) => s2 + dotationDeLa2035(c.biens.find((b) => b.id === l.id)!, c.annee, sortieDe.get(l.id) ?? null), 0n)
      juger(c, sommeDesLignes === centimes(ch), () => `tableau I ${c.annee} avec sorties : ${sommeDesLignes} centimes, CH ${ch}`)
      juger(c, avecSorties.concorde && avecSorties.totalGeneral === chArrondie
        && avecSorties.lignes.reduce((s2, l) => s2 + l.annee, 0) === avecSorties.totalGeneral,
      () => `tableau I ${c.annee} avec sorties : total ${avecSorties.totalGeneral}, CH ${chArrondie}`)
      for (const l of avecSorties.lignes) {
        const b = c.biens.find((x) => x.id === l.id)!
        const dateSortie = sortieDe.get(b.id) ?? null
        const exacte = dotationDeLa2035(b, c.annee, dateSortie)
        juger(c, Math.abs(l.annee * 100 - Number(exacte)) < 100, () => `tableau I avec sorties, ${b.id} : ${l.annee} pour ${exacte} centimes`)
        const veilleOuFin = dateSortie ? Math.min(rangDesAnterieurs(b, c.annee), rang(dateSortie) - 1) : rangDesAnterieurs(b, c.annee)
        const anterieurs = l.anterieurs * 100 - Number(cumulRecalcule(b, veilleOuFin))
        juger(c, anterieurs <= 50 && anterieurs > -50, () => `tableau I avec sorties, ${b.id} : antérieurs ${l.anterieurs}`)
        const sortDansLAnnee = dateSortie !== null && Number(dateSortie.slice(0, 4)) === c.annee
        juger(c, sortDansLAnnee ? l.sortie?.date === dateSortie : l.sortie === undefined, () => `tableau I avec sorties, ${b.id} : mention ${JSON.stringify(l.sortie)}`)
      }

      // Les dotations du registre à écrire au 31/12 : équilibrées au centime, au montant du recalcul, aucune l'année de la sortie.
      const registre = dotationsDuRegistre(c.biens, [NATURE], [], c.ouverture, 2031, null, PLAN_PAR_DEFAUT, lues)
      for (const d of registre) {
        const sortie = sortieDe.get(d.immobilisation.id) ?? null
        juger(c, !(sortie && d.annee >= Number(sortie.slice(0, 4))), () => `dotation du 31/12 ${d.annee} réclamée pour ${d.immobilisation.id}, sorti le ${sortie}`)
        if (d.attendues && d.attendues.length > 0) {
          const debit = d.attendues.filter((x) => x.sens === 'debit').reduce((s2, x) => s2 + centimes(x.montant), 0n)
          const credit = d.attendues.filter((x) => x.sens === 'credit').reduce((s2, x) => s2 + centimes(x.montant), 0n)
          juger(c, debit === credit && debit === dotationRecalculee(d.immobilisation, d.annee, sortie),
            () => `dotation ${d.annee} de ${d.immobilisation.id} : ${debit}/${credit}`)
        }
      }
    }
  }
  drapeau.leve = false
}, 120_000)

describe('le registre des immobilisations recalculé à part (400 graines)', () => {
  it('juge assez de cas pour être cru', () => {
    expect(jugements).toBeGreaterThan(40_000)
  })

  it('aucun écart entre le moteur et le recalcul : dotations, cumul repris, sortie, CH, tableau I, écritures', () => {
    expect(constats.slice(0, 10)).toEqual([])
  })
})

// Les bornes nommées, chacune sur un bien à elle : ce que le tirage ne garantit pas de toucher.
describe('les cas aux bornes', () => {
  const base = (o: Partial<Immobilisation>): Immobilisation => ({
    id: 'b', dossier_id: 'd1', piece_id: null, nature_id: 'n', libelle: 'Bien', valeur: 3600, date_acquisition: '2025-01-01',
    date_mise_en_service: null, duree_annees: 3, created_at: '2025-01-01T00:00:00Z', cumul_repris: null, cumul_repris_au: null, ...o,
  })

  it('mis en service le 31 décembre : un jour en N, le reliquat en N + 3', () => {
    const b = base({ date_acquisition: '2025-12-31' })
    expect(planAmortissement(b).map((l) => [l.annee, l.dotation])).toEqual([[2025, 3.33], [2026, 1200], [2027, 1200], [2028, 1196.67]])
  })

  it('mis en service le 29 février : deux jours de février comptés (29 et 30), 302 jours en N', () => {
    const b = base({ date_acquisition: '2028-02-29' })
    expect(dotationDeLExerciceAvecSortie(b, 2028, null)).toBe(Number(auPlusProche(360000n * 302n, 1080n)) / 100)
  })

  it('une durée fractionnaire ne s’inscrit pas, et un bien à 0 € non plus (la base l’exige : entier, valeur > 0)', () => {
    const saisie = { libelle: 'x', valeur: '1000', dateAcquisition: '2025-01-01', dateMiseEnService: '', duree: '2.5' }
    expect(refusBien(saisie)).toMatch(/entier/)
    expect(refusBien({ ...saisie, duree: '3', valeur: '0' })).toMatch(/positif/)
  })

  it('sorti le 1er janvier : rien en N, l’écriture sans complément ; sorti le jour de sa mise en service : rien d’amorti', () => {
    const b = base({})
    expect(dotationDeLExerciceAvecSortie(b, 2026, '2026-01-01')).toBe(0)
    expect(dotationDeLExerciceAvecSortie(b, 2025, '2026-01-01')).toBe(1200)
    const jour = base({ date_acquisition: '2025-06-15' })
    expect(dotationDeLExerciceAvecSortie(jour, 2025, '2025-06-15')).toBe(0)
  })

  it('entièrement amorti avant l’exercice : aucune dotation, le tableau I garde sa ligne à zéro', () => {
    const b = base({ date_acquisition: '2019-01-01' })
    expect(dotationDeLExerciceAvecSortie(b, 2025, null)).toBe(0)
    const entreeSD = { annee: 2025, formulaire: new Map([['CH', 0]]), immobilisations: [b], assujettiTva: false, vehiculesSousLeBareme: 0, sorties: SORTIES_ABSENTES }
    const t = tableauDesImmobilisations(entreeSD)
    expect(t.lignes.map((l) => [l.anterieurs, l.annee])).toEqual([[3600, 0]])
    expect(t.concorde).toBe(true)
  })
})
