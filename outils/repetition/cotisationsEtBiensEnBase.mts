// LES COTISATIONS ET LES IMMOBILISATIONS D'UN BNC EN TRÉSORERIE, ÉPROUVÉES EN BASE (25/12/2026, `--cotisations-et-biens`, l'étape 12k
// d'enBase.mts). Sur l'exercice ouvert (2026) du dossier de la répétition, avant sa Clôture et sa validation (12v), sous la session du
// chef, chaque geste PAR LA FONCTION DE L'APPLICATION (le module de src/lib/ que l'écran appelle, puis la même fonction SQL ou la même
// requête, par le PostgREST de poche ou dans son bloc), le jugement de l'écran confronté à la réponse de la base :
//   - les échéances d'un avis de l'Urssaf choisies ligne par ligne (`selectionInitiale`, la ligne du total décochée), créées ; une
//     ligne d'un exercice validé (`raisonDeLaLigneFigee`) ; la prévisionnelle de la CARPIMKO remplacée par l'appel définitif du même
//     mois (`remplacementsDesPrevisionnelles`) ;
//   - deux échéances d'une même date RÉUNIES, des échéances MODIFIÉES (la CSG-CRDS, la part « autres impôts » : la CFP), RAPPROCHÉES,
//     une rapprochée modifiée (sa réécriture), une payée DEPUIS LE COMPTE PERSONNEL, la RÉGULARISATION de l'année d'avant et un
//     remboursement, une échéance de décembre payée en janvier (le CHANGEMENT D'EXERCICE de compte) ;
//   - le registre : un bien acquis par une pièce (inscrit, son acquisition générée, sa dotation écrite), un bien REPRIS sans pièce
//     (avec un cumul repris, puis sans), la part non déductible refusée sur la pièce d'un bien, le véhicule au barème refusé sous les
//     frais réels, la location aux frais réels complétée ; la SORTIE d'un bien (cession) et la MISE AU REBUT d'un autre, leurs écritures,
//     les dotations qui ne suivent plus le registre réécrites ;
//   - la 2035 (BK, BT, BS, CH, CB, CK, CC) RECALCULÉE À LA MAIN ici et confrontée à celle de la Clôture, la concordance, les préalables ;
//   - chaque geste DÉFAIT par l'écran (dans l'ordre inverse), le dossier confronté à son état d'avant (la 2035 et le brouillon), puis
//     refait ; après la validation (12v), les mêmes retraits tentés sur l'exercice figé : l'écran et la base doivent refuser ensemble.
// Les mouvements que ces gestes paient sont ajoutés au relevé par l'outil, chacun avec un virement de l'exploitant de même montant le
// même jour (la couverture relue tient : leur somme est nulle), classé comme l'onglet Banque le classe.
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import type { Categorie, CotisationDeclaree, EcritureBrouillon, Immobilisation, LigneBancaire, NatureImmobilisation, Piece } from '../../src/lib/types'
import type { ModeleComptable } from '../../src/lib/engagement'
import type { PlanComptable } from '../../src/lib/planComptable'
import type { BanquesDuDossier } from '../../src/lib/banqueDuMouvement'
import type { SortieEnBase } from '../../src/lib/sortieDImmobilisationEnBase'
import {
  avisDuChangementDExercice, ceQuiFigeLEcheance, exercicesDesEcheances, jugerLaModification, lueAvecSaDescription, lueAvecSaPart,
  refusDeLaReunion, saisieDe, valeursReunies, type ContexteDesGestes, type ValeursDeLEcheance,
} from '../../src/lib/gestesDesEcheances'
import { FONCTION_DE_LA_REUNION, parametresDeLaReunion, REUNION_DES_ECHEANCES_EN_BASE_PREVUE } from '../../src/lib/reunionDesEcheancesEnBase'
import { lignesRetenues, peutEtreLeTotal, raisonDeLaLigneFigee, selectionInitiale } from '../../src/lib/selectionDesEcheancesProposees'
import { remplacementsDesPrevisionnelles, sortDeLaProposee, type EcheanceProposee } from '../../src/lib/previsionnelles'
import { ecritureDeLaCotisation, refusRapprochementCotisation } from '../../src/lib/cotisationRapprochee'
import { argumentsDeLaDeclaration, refusPaiementPersonnel, refusRetraitPaiementPersonnel } from '../../src/lib/cotisationPersonnelle'
import { ecritureDuVirementPersonnel } from '../../src/lib/virementPersonnel'
import { dateFigee, frontiereDeValidation } from '../../src/lib/validationExercice'
import { dotationsDuRegistre, ecritureDeLaDotation, refusBienRepris } from '../../src/lib/amortissements'
import { champsDuCumulRepris, refusCumulRepris, refusDuCumulFige } from '../../src/lib/cumulRepris'
import { colonnesDeLaSortie, jugerLaSaisie, refusDeLaSortieGardee, SAISIE_DE_SORTIE_VIDE } from '../../src/lib/sortieDImmobilisationVue'
import { compteDeLaNature } from '../../src/lib/ecrituresDeLaSortie'
import { ecrituresAEnvoyer, etatDeLaSortieEcrite } from '../../src/lib/etatDeLaSortieEcrite'
import { PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES } from '../../src/lib/partProfessionnelleDesBiens'
import { lireLaPartDeLaPiece } from '../../src/lib/partNonDeductibleLecture'
import { gestesDeLaPart, jugerLaPart } from '../../src/lib/partNonDeductibleVue'
import { REFUS_DU_BAREME_SOUS_LES_FRAIS_REELS } from '../../src/lib/vehiculesAuReelEnBase'
import { jugerLaSaisie as jugerLeVehicule, saisieDeLaLigne, vehiculeDeLaLigne } from '../../src/lib/vehiculesAuReelVue'

interface Geste { tag: string; corps: string }
interface Issue { ok: boolean; retour: string; refus: string }
export interface LuDesBiens {
  pieces: Piece[]; categories: Categorie[]; natures: NatureImmobilisation[]; immobilisations: Immobilisation[]
  vehicules: { id: string; annee: number; km_professionnel: number }[]
  cotisations: CotisationDeclaree[]; lignes: LigneBancaire[]; brouillon: EcritureBrouillon[]; exercices: { annee: number }[]
  sorties: SortieEnBase[]
}
export interface EcranDeLaCloture {
  valeurs: ReadonlyMap<string, number>
  etat: { validable: boolean; prealables: readonly { id: string; bloquant: boolean; message: string }[] }
  concordance: { ecarts: readonly { libelle: string; motif: string; declaration: number; ecritures: number }[] }
}
export interface ContexteDesCotisationsEtBiens {
  an: number; dossier: string; chef: string; run: string; adresse: string; compteBancaire: string; ouverture: string
  plan: PlanComptable; modele: ModeleComptable
  lire: () => LuDesBiens
  banques: (lu: LuDesBiens) => BanquesDuDossier
  ecran: (lu: LuDesBiens, anneesValidees: number[]) => Promise<EcranDeLaCloture>
  jouer: (gestes: readonly Geste[]) => Map<string, Issue>
  bilan: (etape: string, issues: Map<string, Issue>) => void
  constat: (m: string) => void
  requete: (sql: string) => string
  generer: (etape: string, pieces: readonly string[]) => Promise<Map<string, Issue> | null>
}
export interface SuiteDesCotisationsEtBiens { apresLaValidation: () => Promise<void> }

const C = (x: number | string | null | undefined) => Math.round(Number(x ?? 0) * 100)
const CASES = ['BK', 'BT', 'BS', 'BV', 'CH', 'CB', 'CK', 'CC'] as const
const rang360 = (d: string) => { const [y, m, j] = d.split('-').map(Number); return y * 360 + (m - 1) * 30 + Math.min(j, 30) }
/** Le cumul à la main (30/360, le jour de mise en service compris, le demi-centime vers le haut), sans cumul repris. */
const cumulALaMain = (valeur: number, service: string, duree: number, au: string) => {
  const jours = Math.min(Math.max(rang360(au) - rang360(service) + 1, 0), 360 * duree)
  return Math.floor((2 * C(valeur) * jours + 360 * duree) / (720 * duree))
}
/** Le dernier jour amorti d'un bien qui sort le jour `d` : la veille, en 30/360 — une sortie un 31 vaut une sortie un 30 (l'hypothèse H1
 *  de lib/sortieDImmobilisation.ts, SORTIE-Q1 (A)) : le 31/10 amortit jusqu'au 29/10, comme le 30/10. */
const veille = (d: string) => {
  const [y, m, j] = d.split('-').map(Number)
  const jour = Math.min(j, 30) - 1
  if (jour >= 1) return `${y}-${String(m).padStart(2, '0')}-${String(jour).padStart(2, '0')}`
  return m === 1 ? `${y - 1}-12-30` : `${y}-${String(m - 1).padStart(2, '0')}-30`
}
const decrire = (lignes: readonly { compte: string; sens: string; montant: number | string }[]) =>
  lignes.map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).sort().join(', ')

export async function jouerLesCotisationsEtBiens(ctx: ContexteDesCotisationsEtBiens): Promise<SuiteDesCotisationsEtBiens> {
  const { an, dossier, run, plan, modele } = ctx
  const E = `12k.`
  const ids = (n: number) => `${run}-0000-4000-8184-${String(n).padStart(12, '0')}`
  const lire = () => ctx.lire()
  const valides = (lu: LuDesBiens) => lu.exercices.map((e) => e.annee)
  const num = (c: CotisationDeclaree): CotisationDeclaree => ({
    ...c, montant_appele: Number(c.montant_appele), montant_verse: c.montant_verse == null ? null : Number(c.montant_verse),
    montant_csg_crds: c.montant_csg_crds == null ? null : Number(c.montant_csg_crds),
    montant_autres_impots: c.montant_autres_impots == null ? c.montant_autres_impots : Number(c.montant_autres_impots),
    part_regularisation: c.part_regularisation == null ? c.part_regularisation : Number(c.part_regularisation),
  })
  const echeance = (id: string) => { const c = lire().cotisations.find((x) => x.id === id); return c ? num(c) : null }
  const ligne = (id: string) => { const l = lire().lignes.find((x) => x.id === id); return l ? { ...l, montant: Number(l.montant) } : null }
  const rpc = async (etape: string, fonction: string, args: Record<string, unknown>): Promise<Issue> => {
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { error } = await poche.rpc(fonction, args)
    const i = error ? { ok: false, retour: '', refus: `${error.code ?? ''} ${String(error.message).slice(0, 240)}` } : { ok: true, retour: '', refus: '' }
    console.log(`  ${etape} : ${fonction} ${i.ok ? 'acceptée' : `REFUSÉE (${i.refus})`}`)
    return i
  }
  /** Ce que l'écran dit avant le clic, contre ce que la base répond. */
  const confronter = (etape: string, dit: string | null, i: Issue) => {
    if (dit !== null && i.ok) ctx.constat(`${etape} : l’écran refuse (« ${dit.slice(0, 160)} »), la base ACCEPTE`)
    else if (dit === null && !i.ok) ctx.constat(`${etape} : l’écran n’en dit rien, la base refuse (« ${i.refus} »)`)
    else console.log(`  ${etape} : ${dit ? `refusé des deux côtés (écran « ${dit.slice(0, 100)} » ; base « ${i.refus.slice(0, 140)} »)` : 'accepté des deux côtés'}`)
  }
  const contexte = (lu: LuDesBiens): ContexteDesGestes => {
    const lignes = lu.lignes.map((l) => ({ ...l, montant: Number(l.montant) }))
    return {
      mode: modele.mode, plan, banques: ctx.banques(lu),
      ...exercicesDesEcheances((c) => lignes.find((l) => l.cotisation_id === c.id && l.statut === 'rapprochee') ?? null, valides(lu)),
      ecritures: lu.brouillon,
    }
  }
  // La mise à jour de l'onglet Cotisations (`mettreAJourLEcheance`) : la ligne telle que lue, retenue champ par champ.
  const mettreAJour = async (c: CotisationDeclaree, valeurs: Partial<CotisationDeclaree> | ValeursDeLEcheance): Promise<Issue> => {
    brancherLaPoche(ctx.adresse, ctx.chef)
    let q = poche.from('cotisations_declarees').update(valeurs).eq('id', c.id).eq('echeance', c.echeance).eq('montant_appele', c.montant_appele).eq('previsionnel', c.previsionnel)
    q = c.paiement_personnel_le == null ? q.is('paiement_personnel_le', null) : q.eq('paiement_personnel_le', c.paiement_personnel_le)
    q = c.montant_verse == null ? q.is('montant_verse', null) : q.eq('montant_verse', c.montant_verse)
    q = c.montant_csg_crds == null ? q.is('montant_csg_crds', null) : q.eq('montant_csg_crds', c.montant_csg_crds)
    if (lueAvecSaDescription(c)) {
      q = c.organisme == null ? q.is('organisme', null) : q.eq('organisme', c.organisme)
      q = c.annee_payee == null ? q.is('annee_payee', null) : q.eq('annee_payee', c.annee_payee)
      q = c.nature == null ? q.is('nature', null) : q.eq('nature', c.nature)
    }
    if (lueAvecSaPart(c)) q = c.montant_autres_impots == null ? q.is('montant_autres_impots', null) : q.eq('montant_autres_impots', c.montant_autres_impots)
    const { data, error } = await q.select('id').maybeSingle()
    return error ? { ok: false, retour: '', refus: `${error.code} ${String(error.message).slice(0, 200)}` } : data ? { ok: true, retour: '', refus: '' } : { ok: false, retour: '', refus: 'aucune ligne écrite' }
  }
  const modifier = async (etape: string, id: string, champs: Partial<ReturnType<typeof saisieDe>>) => {
    const c = echeance(id)!
    const j = jugerLaModification(c, { ...saisieDe(c), ...champs }, contexte(lire()))
    if ('refus' in j) { ctx.constat(`${etape} : l’écran refuse (« ${j.refus.message} »)`); return }
    const i = await mettreAJour(c, j.valeurs)
    if (!i.ok) { ctx.constat(`${etape} : l’écran accepte, la base refuse (« ${i.refus} »)`); return }
    if (j.reecriture) await rpc(`${etape} (réécriture)`, 'rapprocher_cotisation', { p_ligne_bancaire_id: j.reecriture.ligne.id, p_cotisation_id: id, p_ecritures: j.reecriture.ecritures })
    console.log(`  ${etape} : écrite${j.reecriture ? ', son rapprochement réécrit' : ''}`)
  }
  const rapprocher = async (etape: string, mouvementId: string, cotisationId: string) => {
    const l = ligne(mouvementId)!; const c = echeance(cotisationId)!
    const r = refusRapprochementCotisation(l, c, modele.mode)
    const i = await rpc(etape, 'rapprocher_cotisation', { p_ligne_bancaire_id: l.id, p_cotisation_id: c.id, p_ecritures: r ? [] : ecritureDeLaCotisation(l, c, modele.mode, plan) })
    confronter(etape, r, i)
  }
  /** La 2035 de la Clôture, la concordance et les préalables, sous la lecture de l'instant. */
  const photo = async (anneesValidees = valides(lire())) => {
    const lu = lire()
    const e = await ctx.ecran(lu, anneesValidees)
    return {
      e, cases: Object.fromEntries(CASES.map((k) => [k, C(e.valeurs.get(k) ?? 0)])) as Record<(typeof CASES)[number], number>,
      brouillon: decrire(lu.brouillon.filter((x) => x.date >= `${an}-01-01` && x.date <= `${an}-12-31`)),
    }
  }
  const dire = (p: Awaited<ReturnType<typeof photo>>) => CASES.map((k) => `${k} ${(p.cases[k] / 100).toFixed(2)}`).join(', ')

  // ── 0. L'état d'avant, et le relevé que les gestes paient ───────────────────────────────────────────────────────────────
  const avant = await photo()
  console.log(`${E} la 2035 de ${an} avant les gestes : ${dire(avant)}`)
  const sourceDuMois = (mois: string) => lire().lignes.find((l) => l.date.startsWith(`${an}-${mois}`))?.source_fichier ?? null
  const mouvements = [
    { n: 1, date: `${an}-03-20`, libelle: 'CB MATERIEL MEDICAL FICTIF', montant: -2400 },
    { n: 2, date: `${an}-05-12`, libelle: 'PRLV URSSAF COTIS 05', montant: -650 },
    { n: 3, date: `${an}-06-12`, libelle: 'PRLV URSSAF COTIS 06', montant: -650 },
    { n: 4, date: `${an}-11-12`, libelle: 'PRLV URSSAF COTIS 11', montant: -640 },
  ]
  const M = (n: number) => ids(100 + n); const A = (n: number) => ids(200 + n)
  ctx.bilan(`${E} le relevé que les gestes paient (quatre débits et leurs apports)`, ctx.jouer(mouvements.flatMap((m) => {
    const source = sourceDuMois(m.date.slice(5, 7))
    const ins = (id: string, libelle: string, montant: number) => `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, libelle_brut) values ('${id}', '${dossier}', '${ctx.compteBancaire}', '${m.date}', '${libelle}', ${montant}, 'non_rapprochee', ${source ? `'${source}'` : 'null'}, '${libelle}')`
    return [{ tag: `débit ${m.date}`, corps: ins(M(m.n), m.libelle, m.montant) }, { tag: `apport ${m.date}`, corps: ins(A(m.n), `VIR COMPTE PERSO ${m.n}`, -m.montant) }]
  })))
  for (const m of mouvements) {
    const l = ligne(A(m.n))!
    await rpc(`${E} l’apport du ${m.date} classé en virement de l’exploitant`, 'classer_virement_personnel', { p_ligne_bancaire_id: l.id, p_ecritures: ecritureDuVirementPersonnel(l, modele) })
  }

  // ── 1. Les cotisations ──────────────────────────────────────────────────────────────────────────────────────────────
  // 1a. Une prévisionnelle de la CARPIMKO, créée par un avis d'avant (comme l'onglet : l'insertion de l'échéancier proposé).
  const PREV = ids(1)
  ctx.bilan(`${E} la prévisionnelle de la CARPIMKO (juillet)`, ctx.jouer([{ tag: 'prévisionnelle', corps: `insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, previsionnel, organisme) values ('${PREV}', '${dossier}', '${an}-07-01', 2000, true, 'carpimko')` }]))
  // 1b. L'avis de l'Urssaf : quatre échéances et la ligne de son total, choisies ligne par ligne.
  const avis: EcheanceProposee[] = [
    { date: `${an}-05-12`, montant: 650, previsionnel: false }, { date: `${an}-06-12`, montant: 650, previsionnel: false },
    { date: `${an}-11-12`, montant: 320, previsionnel: false }, { date: `${an}-11-12`, montant: 320, previsionnel: false },
    // Le total de l'avis : la somme de toutes ses autres lignes, celle de l'exercice validé comprise.
    { date: `${an}-05-12`, montant: 1985, previsionnel: false },
    { date: `${an - 1}-12-20`, montant: 45, previsionnel: false },
  ]
  {
    const lu = lire()
    const figee = (d: string) => dateFigee(d, valides(lu))
    const cochees = selectionInitiale(avis, figee)
    const total = peutEtreLeTotal(avis)
    console.log(`${E} l’avis de l’Urssaf : ${avis.length} lignes, cochées d’emblée ${cochees.map((x) => (x ? '☑' : '☐')).join('')} ; « peut-être le total » : ${[...total].join(', ') || 'aucune'}`)
    if (!total.has(4) || cochees[4]) ctx.constat(`${E} la ligne du total de l’avis n’est pas décochée d’emblée`)
    const raison = raisonDeLaLigneFigee(avis[5].date, figee)
    // La ligne d'un exercice validé : l'écran la grise ; la base, si elle partait quand même.
    const iFigee = ctx.jouer([{ tag: 'figée', corps: `insert into cotisations_declarees (dossier_id, echeance, montant_appele, previsionnel, organisme) values ('${dossier}', '${avis[5].date}', 45, false, 'urssaf')` }]).get('figée')!
    confronter(`${E} la ligne du ${avis[5].date} (exercice validé)`, raison, iFigee)
    const retenues = lignesRetenues(avis, cochees, figee)
    const sorts = retenues.map((e) => sortDeLaProposee(e, lu.cotisations.map(num), 'urssaf').sort)
    console.log(`  le sort des ${retenues.length} lignes retenues : ${sorts.join(', ')}`)
    brancherLaPoche(ctx.adresse, ctx.chef)
    const aInserer = retenues.filter((_, i) => sorts[i] === 'nouvelle').map((e) => ({ dossier_id: dossier, echeance: e.date, montant_appele: e.montant, previsionnel: e.previsionnel, organisme: 'urssaf' }))
    const { error } = await poche.from('cotisations_declarees').insert(aInserer)
    if (error) ctx.constat(`${E} la création des échéances de l’avis refusée (${error.code} ${error.message})`)
    const creees = lire().cotisations.filter((c) => c.organisme === 'urssaf' && c.echeance >= `${an}-05-01` && c.echeance <= `${an}-11-30`)
    console.log(`  créées : ${creees.length} (${creees.map((c) => `${c.echeance} ${c.montant_appele}`).join(', ')})`)
    if (creees.length !== 4) ctx.constat(`${E} l’avis devait créer quatre échéances, la base en porte ${creees.length}`)
  }
  // 1c. L'avis définitif de la CARPIMKO, le 15 juillet : la prévisionnelle du 1er juillet remplacée.
  {
    const lu = lire()
    const lignes = lu.lignes
    const proposees: EcheanceProposee[] = [{ date: `${an}-07-15`, montant: 1200, previsionnel: false }]
    const plan2 = remplacementsDesPrevisionnelles(proposees, lu.cotisations.map(num), {
      payeeParUnMouvement: (c) => lignes.some((l) => l.cotisation_id === c.id && l.statut === 'rapprochee'), paiementsLus: true,
      figee: (c) => dateFigee(c.echeance, valides(lu)) !== null,
    }, 'carpimko')
    const prevue = plan2.remplacements.get(0)
    if (!prevue) ctx.constat(`${E} l’appel définitif de la CARPIMKO ne remplace pas la prévisionnelle du même mois`)
    else {
      const i = await mettreAJour(num(prevue), { echeance: `${an}-07-15`, montant_appele: 1200, previsionnel: false })
      if (!i.ok) ctx.constat(`${E} le remplacement de la prévisionnelle refusé (${i.refus})`)
      const k = lire().cotisations.filter((c) => c.organisme === 'carpimko' && c.echeance.startsWith(`${an}-07`))
      console.log(`${E} la prévisionnelle remplacée : ${k.map((c) => `${c.echeance} ${c.montant_appele} ${c.previsionnel ? 'prévisionnelle' : 'définitive'}`).join(', ')}`)
      if (k.length !== 1 || k[0].previsionnel || C(k[0].montant_appele) !== 120000) ctx.constat(`${E} la CARPIMKO de juillet n’est pas la seule définitive de 1 200`)
    }
  }
  const urssaf = (date: string) => lire().cotisations.filter((c) => c.organisme === 'urssaf' && c.echeance === date).map(num)
  const [K05, K06] = [urssaf(`${an}-05-12`)[0]?.id, urssaf(`${an}-06-12`)[0]?.id]
  const KCARP = lire().cotisations.find((c) => c.organisme === 'carpimko' && c.echeance === `${an}-07-15`)?.id
  // 1d. Réunir les deux échéances du 12 novembre.
  {
    const [k1, k2] = urssaf(`${an}-11-12`)
    if (!k1 || !k2) ctx.constat(`${E} les deux échéances du 12/11 manquent`)
    else {
      const r = refusDeLaReunion(k1, k2, contexte(lire()))
      if (r) ctx.constat(`${E} « Réunir » : l’écran refuse (« ${r} »)`)
      else {
        // Comme l'onglet (CotisationsTab.tsx, `reunir`) : sous REUNION_DES_ECHEANCES_EN_BASE_PREVUE (la 192, en production depuis le
        // 29/12/2026), la réunion d'un seul tenant par la fonction en base ; baissé, les deux écritures d'hier.
        if (REUNION_DES_ECHEANCES_EN_BASE_PREVUE) {
          const i = await rpc(`${E} « Réunir » d’un seul tenant`, FONCTION_DE_LA_REUNION, parametresDeLaReunion(dossier, k1, k2, valeursReunies(k1, k2)))
          if (!i.ok) ctx.constat(`${E} « Réunir » : la base refuse la réunion que l’écran offre (${i.refus})`)
        } else {
          const i = await mettreAJour(k1, valeursReunies(k1, k2))
          if (!i.ok) ctx.constat(`${E} « Réunir » : la gardée n’est pas portée à la somme (${i.refus})`)
          else await rpc(`${E} « Réunir » : l’autre retirée`, 'supprimer_echeance_cotisation', { p_cotisation_id: k2.id })
        }
      }
    }
  }
  const K11 = urssaf(`${an}-11-12`)[0]?.id
  if (!K05 || !K06 || !K11 || !KCARP || urssaf(`${an}-11-12`).length !== 1) { ctx.constat(`${E} les échéances de l’avis ne sont pas celles attendues : la suite ne se joue pas`); return { apresLaValidation: async () => {} } }
  // 1e. Les montants : versé et CSG-CRDS de mai ; la CFP (autres impôts) et la CSG-CRDS de novembre ; rapprochées ; juin modifiée après.
  await modifier(`${E} « Modifier » mai (versé 650, CSG-CRDS 150)`, K05, { verse: '650', csg: '150' })
  await modifier(`${E} « Modifier » novembre (versé 640, CSG-CRDS 120, CFP 40)`, K11, { verse: '640', csg: '120', autresImpots: '40' })
  await modifier(`${E} « Modifier » juin (versé 650)`, K06, { verse: '650' })
  await rapprocher(`${E} mai rapprochée du 12/05`, M(2), K05)
  await rapprocher(`${E} juin rapprochée du 12/06`, M(3), K06)
  await rapprocher(`${E} novembre rapprochée du 12/11`, M(4), K11)
  await modifier(`${E} « Modifier » juin rapprochée (CSG-CRDS 160)`, K06, { csg: '160' })
  const ecritureDe = (m: string) => decrire(lire().brouillon.filter((x) => x.ligne_bancaire_id === m))
  console.log(`  les écritures : mai ${ecritureDe(M(2))} ; juin ${ecritureDe(M(3))} ; novembre ${ecritureDe(M(4))}`)
  if (!ecritureDe(M(3)).includes(`${plan.exploitant} D 160.00`)) ctx.constat(`${E} l’écriture de juin ne porte pas la CSG-CRDS modifiée`)
  if (!ecritureDe(M(4)).includes(' D 40.00')) ctx.constat(`${E} l’écriture de novembre ne porte pas la CFP de 40`)
  // 1f. La CARPIMKO de juillet payée depuis le compte personnel le 20/07 ; la régularisation de l'année d'avant et un remboursement aussi.
  const KREG = ids(2); const KREMB = ids(3); const KDEC = ids(4)
  ctx.bilan(`${E} la régularisation, le remboursement, l’échéance de décembre`, ctx.jouer([
    { tag: 'régularisation', corps: `insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds, previsionnel, organisme, annee_payee, nature) values ('${KREG}', '${dossier}', '${an}-11-20', 210, 210, 60, false, 'urssaf', ${an - 1}, 'regularisation')` },
    { tag: 'remboursement', corps: `insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds, previsionnel, organisme, annee_payee, nature) values ('${KREMB}', '${dossier}', '${an}-12-01', -80, -80, 20, false, 'urssaf', ${an - 1}, 'regularisation')` },
    { tag: 'décembre', corps: `insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds, previsionnel, organisme, annee_payee, nature) values ('${KDEC}', '${dossier}', '${an}-12-28', 312, 312, 80, false, 'urssaf', ${an}, 'provisionnelle')` },
  ]))
  const payerPersonnellement = async (etape: string, id: string, date: string) => {
    const lu = lire(); const c = echeance(id)!
    const mouvement = lu.lignes.find((l) => l.cotisation_id === id && l.statut === 'rapprochee') ?? null
    const r = refusPaiementPersonnel(c, date, { modele, mouvement, anneesValidees: valides(lu), ouverture: ctx.ouverture, aujourdHui: `${an + 1}-01-20` })
    const i = ctx.jouer([{ tag: 'p', corps: `perform enregistrer_paiement_personnel_cotisation(${Object.values(argumentsDeLaDeclaration(dossier, c, date, modele)).map((v) => typeof v === 'string' ? `'${v}'` : `$J$${JSON.stringify(v)}$J$::jsonb`).join(', ')})` }]).get('p')!
    confronter(etape, r?.message ?? null, i)
  }
  await payerPersonnellement(`${E} la CARPIMKO payée du compte personnel le 20/07`, KCARP, `${an}-07-20`)
  await payerPersonnellement(`${E} la régularisation payée du compte personnel le 25/11`, KREG, `${an}-11-25`)
  await payerPersonnellement(`${E} le remboursement reçu sur le compte personnel le 05/12`, KREMB, `${an}-12-05`)
  console.log(`  les écritures personnelles : ${decrire(lire().brouillon.filter((x) => [KCARP, KREG, KREMB].includes(x.cotisation_id ?? '')))}`)
  // 1g. L'échéance du 28/12 payée par le prélèvement du 05/01 suivant : elle compte en ${an + 1}, jamais dans la 2035 de ${an}.
  const PRLV_JANVIER = lire().lignes.find((l) => l.date === `${an + 1}-01-05` && /URSSAF/.test(l.libelle) && l.statut === 'non_rapprochee')
  if (!PRLV_JANVIER) ctx.constat(`${E} le prélèvement de l’Urssaf du 05/01/${an + 1} manque au relevé`)
  else await rapprocher(`${E} l’échéance du 28/12 rapprochée du prélèvement du 05/01/${an + 1}`, PRLV_JANVIER.id, KDEC)

  // ── 2. Le registre ──────────────────────────────────────────────────────────────────────────────────────────────────
  const lu2 = lire()
  const nature = lu2.natures.find((n) => n.compte_immobilisation === '215400' && n.dossier_id === null) ?? lu2.natures.find((n) => n.compte_immobilisation === '215400')
  const achats = lu2.categories.find((k) => k.dossier_id === null && k.code === 'achats_fournisseurs')!
  if (!nature) { ctx.constat(`${E} aucune nature au 215400 : le registre ne se joue pas`); return { apresLaValidation: async () => {} } }
  const P1 = ids(10); const B1 = ids(11); const B2 = ids(12)
  let repriseInscrite = false
  ctx.bilan(`${E} la facture du matériel (validée)`, ctx.jouer([{ tag: 'pièce', corps: `insert into pieces (id, dossier_id, source, storage_path, nom_fichier, storage_hash, date_piece, tiers, montant_ht, montant_tva, montant_ttc, devise, categorie_id, type_piece, statut, confiance) values ('${P1}', '${dossier}', 'upload', '${dossier}/${run}-materiel.pdf', 'materiel-medical.pdf', md5('${run}-m') || md5('${run}-n'), '${an}-03-15', 'Matériel médical fictif', 2400, 0, 2400, 'EUR', '${achats.id}', 'achat', 'validee', 'haute')` }]))
  ctx.bilan(`${E} « Associer » la facture au débit du 20/03`, ctx.jouer([{ tag: 'associer', corps: `update lignes_bancaires set statut = 'rapprochee', piece_id = '${P1}' where id = '${M(1)}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne rapprochée'; end if` }]))
  brancherLaPoche(ctx.adresse, ctx.chef)
  {
    const { error } = await poche.from('immobilisations').insert({ id: B1, dossier_id: dossier, piece_id: P1, nature_id: nature.id, libelle: 'Matériel médical fictif', valeur: 2400, date_acquisition: `${an}-03-15`, date_mise_en_service: `${an}-03-20`, duree_annees: 5 })
    if (error) ctx.constat(`${E} l’inscription du matériel au registre refusée (${error.code} ${error.message})`)
  }
  // La part d'usage mixte sur la pièce d'un bien du registre : la fiche le dit, la base le refuse (308).
  {
    brancherLaPoche(ctx.adresse, ctx.chef)
    const lue = await lireLaPartDeLaPiece(dossier, P1)
    if (lue.etat !== 'lue') ctx.constat(`${E} la part d’usage mixte : la fiche ne lit pas la pièce (${lue.etat})`)
    else {
      const dit = gestesDeLaPart(lue.piece, { figeePar: null, immobilisee: lue.immobilisee }).poser
      const j = jugerLaPart(lue.piece, 'usage_mixte', '', '80')
      const i = j.ok ? await rpc(`${E} la part d’usage mixte sur la pièce du matériel`, j.appel.fonction, j.appel.args as Record<string, unknown>)
        : { ok: false, retour: '', refus: `la saisie refusée par la fiche : ${j.refus}` }
      confronter(`${E} la part d’usage mixte sur la pièce d’un bien du registre (validée)`, dit, i)
    }
  }
  // Le bien repris sans pièce, acquis en ${an - 3}, après la validation de ${an - 1} : d'abord avec un cumul repris, puis sans.
  {
    const saisie = { libelle: 'Fauteuil repris fictif', natureId: nature.id, valeur: '3000', dateAcquisition: `${an - 3}-06-01`, dateMiseEnService: `${an - 3}-06-01`, duree: '5', cumulRepris: '900' }
    const champs = champsDuCumulRepris(saisie.cumulRepris, ctx.ouverture)
    // Ce que l'onglet dit avant le clic (`refusDuBienRepris` d'ImmobilisationsTab) : le module, l'exercice figé, puis le cumul.
    const fige = dateFigee(saisie.dateAcquisition, valides(lire()))
    const ditDuBien = refusBienRepris(saisie, ctx.ouverture) ?? (fige ? `${fige} : un bien acquis dans cet exercice ne s’inscrit plus au registre.` : null)
    const dit = ditDuBien ?? refusCumulRepris(saisie, ctx.ouverture) ?? refusDuCumulFige(null, champs, valides(lire()))
    const inscrire = async (avecCumul: boolean): Promise<Issue> => {
      brancherLaPoche(ctx.adresse, ctx.chef)
      const { error } = await poche.from('immobilisations').insert({ id: B2, dossier_id: dossier, piece_id: null, nature_id: nature.id, libelle: saisie.libelle, valeur: 3000, date_acquisition: saisie.dateAcquisition, date_mise_en_service: saisie.dateMiseEnService, duree_annees: 5, ...(avecCumul ? champs : {}) })
      return error ? { ok: false, retour: '', refus: `${error.code} ${error.message}` } : { ok: true, retour: '', refus: '' }
    }
    const i1 = await inscrire(true)
    repriseInscrite = i1.ok
    confronter(`${E} le bien repris avec un cumul repris au ${champs.cumul_repris_au}`, dit, i1)
    if (!i1.ok) {
      const ditSans = ditDuBien
      const i2 = await inscrire(false)
      repriseInscrite = i2.ok
      confronter(`${E} le bien repris sans cumul`, ditSans, i2)
    }
  }
  // « Générer » l'acquisition du matériel, puis les dotations que le registre attend (« Écrire les N »).
  await ctx.generer(`${E} « Générer » le matériel`, [P1])
  const ecrireLesDotations = async (etape: string) => {
    const lu = lire()
    const attendues = dotationsDuRegistre(lu.immobilisations, lu.natures, lu.brouillon, ctx.ouverture, an + 1, frontiereDeValidation(valides(lu)), plan, { etat: 'lues', sorties: lu.sorties })
      .filter((d) => d.annee === an && d.etat !== 'ecrite' && [B1, B2, ...lu.sorties.map((s) => s.immobilisation_id)].includes(d.immobilisation.id))
    for (const d of attendues) {
      const i = await rpc(`${etape} : ${d.immobilisation.libelle} ${d.annee} (${d.etat})`, 'ecrire_dotation_amortissement', { p_immobilisation_id: d.immobilisation.id, p_annee: d.annee, p_ecritures: d.attendues ?? [] })
      if (!i.ok) ctx.constat(`${etape} : la dotation que le registre attend de « ${d.immobilisation.libelle} » refusée (${i.refus})`)
    }
    if (attendues.length === 0) console.log(`  ${etape} : rien à écrire`)
  }
  await ecrireLesDotations(`${E} « Écrire les dotations »`)
  {
    const b1 = lire().brouillon.filter((x) => x.immobilisation_id === B1 && x.date === `${an}-12-31`)
    const attendu = cumulALaMain(2400, `${an}-03-20`, 5, `${an}-12-31`)
    console.log(`${E} la dotation ${an} du matériel : ${decrire(b1)} ; à la main ${(attendu / 100).toFixed(2)}`)
    if (!b1.some((x) => x.sens === 'debit' && C(x.montant) === attendu)) ctx.constat(`${E} la dotation du matériel n’est pas celle calculée à la main (${(attendu / 100).toFixed(2)})`)
    const lu = lire(); const b = lu.immobilisations.find((x) => x.id === B1)!
    const avecPiece = ecritureDeLaDotation(b, '215400', an, ctx.ouverture, plan)
    if (C(avecPiece[0]?.montant) !== attendu) ctx.constat(`${E} ecritureDeLaDotation rend ${avecPiece[0]?.montant} pour le matériel`)
  }
  // Le véhicule : la location aux frais réels (12e) complétée par la section ; puis un véhicule au barème la même année, refusé.
  {
    const raw = JSON.parse(ctx.requete(`select coalesce(json_agg(v), '[]') from vehicules_au_reel v where dossier_id = '${dossier}' and annee = ${an}`)) as unknown[]
    const lignes = raw.map((l) => vehiculeDeLaLigne(l, dossier)).filter((x) => x !== null)
    const loc = lignes[0]
    if (!loc) console.log(`${E} aucun véhicule aux frais réels en ${an}`)
    else {
      const lu = lire()
      const j = jugerLeVehicule({ ...saisieDeLaLigne(loc), loyerNonDeductible: '1 250,40', loyersDeLAnnee: '6 000' }, {
        dossierId: dossier, annee: an, anneesValidees: valides(lu), auBareme: lu.vehicules.filter((v) => v.annee === an).some((v) => v.km_professionnel > 0),
        biens: [], lignes, remplace: loc,
      })
      if (!j.ok) {
        // L'écran refuse : la base reçoit quand même la ligne telle qu'elle partirait, pour juger qu'elle refuse aussi.
        brancherLaPoche(ctx.adresse, ctx.chef)
        const { data, error } = await poche.from('vehicules_au_reel').update({ loyer_non_deductible: 1250.4, loyers_de_l_annee: 6000 }).eq('id', loc.id).select('id').maybeSingle()
        confronter(`${E} la location hors du plafond avec un loyer non déductible`, j.refus, error || !data ? { ok: false, retour: '', refus: error ? `${error.code} ${error.message}` : 'aucune ligne écrite' } : { ok: true, retour: '', refus: '' })
      } else {
        const { dossier_id: _d, ...champs } = j.ligne as Record<string, unknown>
        void _d
        brancherLaPoche(ctx.adresse, ctx.chef)
        const { data, error } = await poche.from('vehicules_au_reel').update(champs).eq('id', loc.id).eq('modifiee_le', loc.modifiee_le).select('id').maybeSingle()
        if (error || !data) ctx.constat(`${E} la location complétée : l’écran accepte, la base ${error ? `refuse (${error.code} ${error.message})` : 'n’écrit rien'}`)
        else console.log(`${E} la location aux frais réels complétée (loyer non déductible 1 250,40)`)
      }
    }
    const i = ctx.jouer([{ tag: 'barème', corps: `insert into vehicules (dossier_id, annee, km_professionnel, bareme) values ('${dossier}', ${an}, 1500, 'bnc')` }]).get('barème')!
    confronter(`${E} un véhicule au barème en ${an}, sous la location aux frais réels`, loc ? REFUS_DU_BAREME_SOUS_LES_FRAIS_REELS : null, i)
  }
  // Les sorties : le matériel cédé 2 000 € le 31/10, la table reprise mise au rebut le 30/09 ; chacune par la section, puis écrite.
  const sortir = async (etape: string, bienId: string, nature: 'cession' | 'mise_au_rebut', date: string, prix: string) => {
    const lu = lire(); const bien = lu.immobilisations.find((x) => x.id === bienId)!
    const j = jugerLaSaisie({ ...bien, valeur: Number(bien.valeur) }, { ...SAISIE_DE_SORTIE_VIDE, nature, date, prix }, valides(lu), PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES as never)
    if (j.refus !== null) { ctx.constat(`${etape} : l’écran refuse (« ${j.refus} »)`); return null }
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { data, error } = await poche.from('sorties_d_immobilisations').insert({ dossier_id: dossier, immobilisation_id: bienId, ...colonnesDeLaSortie(j.sortie, null) }).select('id').maybeSingle()
    if (error || !data) { ctx.constat(`${etape} : l’écran accepte, la base ${error ? `refuse (${error.code} ${error.message})` : 'n’écrit rien'}`); return null }
    const sortie = lire().sorties.find((s) => s.id === (data as { id: string }).id)!
    // « Retirez-la d’abord » : la dotation du 31/12 de l'année de la sortie, que le registre dit à retirer, par « Écrire les N ».
    await ecrireLesDotations(`${etape} : la dotation du 31/12 retirée d’abord`)
    const lu2b = lire()
    const etat = etatDeLaSortieEcrite({
      sortie, bien: lu2b.immobilisations.find((x) => x.id === bienId)!, compteImmobilisation: compteDeLaNature(bien.nature_id, new Map(lu2b.natures.map((n) => [n.id, n]))),
      mode: modele.mode, ouverture: ctx.ouverture, frontiere: frontiereDeValidation(valides(lu2b)), aujourdhui: `${an + 1}-01-20`, plan, lignesDesSorties: [], dotationsDuBien: lu2b.brouillon.filter((x) => x.immobilisation_id === bienId),
    })
    const lignes = ecrituresAEnvoyer(etat)
    if (lignes === null) { ctx.constat(`${etape} : l’écriture de la sortie ne se compose pas (${JSON.stringify(etat).slice(0, 200)})`); return sortie.id }
    const i = await rpc(`${etape} (son écriture)`, 'ecrire_sortie_d_immobilisation', { p_sortie_id: sortie.id, p_ecritures: lignes })
    if (!i.ok) ctx.constat(`${etape} : l’écriture de la sortie composée par l’écran, refusée par la base (${i.refus})`)
    console.log(`  ${decrire(lignes as never)}`)
    return sortie.id
  }
  const TABLE = lire().immobilisations.find((x) => x.piece_id === null && x.libelle === 'Table fictive reprise')
  const S1 = await sortir(`${E} la cession du matériel le 31/10`, B1, 'cession', `${an}-10-31`, '2000')
  const S2 = TABLE ? await sortir(`${E} la mise au rebut de la table reprise le 30/09`, TABLE.id, 'mise_au_rebut', `${an}-09-30`, '0') : null
  await ecrireLesDotations(`${E} les dotations qui ne suivent plus le registre`)

  // ── 3. La 2035 recalculée à la main ───────────────────────────────────────────────────────────────────────────────────
  const apres = await photo()
  console.log(`${E} la 2035 de ${an} après les gestes : ${dire(apres)}`)
  {
    // BK et BT : versé − CSG-CRDS − autres impôts de chaque échéance payée dans l'année ; BS : les autres impôts ; le 28/12 hors.
    const payees: [number, number, number][] = [[650, 150, 0], [650, 160, 0], [640, 120, 40], [1200, 0, 0], [210, 60, 0], [-80, -20, 0]]
    const bk = payees.reduce((s, [v, c, a]) => s + C(v) - C(c) - C(a), 0)
    // CH : les dotations de l'année — le bien repris (s'il est inscrit) à l'année entière ; le matériel et la table jusqu'à la veille
    // de leur sortie (dans l'écriture de la sortie), la dotation du 31/12 de la table retirée.
    const b2 = lire().immobilisations.find((x) => x.id === B2)
    const repris = b2 ? cumulALaMain(3000, `${an - 3}-06-01`, 5, `${an}-12-31`) - cumulALaMain(3000, `${an - 3}-06-01`, 5, `${an - 1}-12-31`) : 0
    const mat = cumulALaMain(2400, `${an}-03-20`, 5, veille(`${an}-10-31`))
    const table = TABLE ? cumulALaMain(Number(TABLE.valeur), TABLE.date_mise_en_service ?? TABLE.date_acquisition, TABLE.duree_annees, veille(`${an}-09-30`))
      - cumulALaMain(Number(TABLE.valeur), TABLE.date_mise_en_service ?? TABLE.date_acquisition, TABLE.duree_annees, `${an - 1}-12-31`) : 0
    const tableAvant = TABLE ? cumulALaMain(Number(TABLE.valeur), TABLE.date_mise_en_service ?? TABLE.date_acquisition, TABLE.duree_annees, `${an}-12-31`)
      - cumulALaMain(Number(TABLE.valeur), TABLE.date_mise_en_service ?? TABLE.date_acquisition, TABLE.duree_annees, `${an - 1}-12-31`) : 0
    // CB ou CK : la plus ou moins-value nette à court terme de TOUTES les sorties de l'année (celle de 12e comprise) : prix − VNC à la veille.
    const sorties = lire().sorties.filter((s) => s.date_sortie.startsWith(String(an)))
    let net = 0
    const detail: string[] = []
    for (const s of sorties) {
      const b = lire().immobilisations.find((x) => x.id === s.immobilisation_id)!
      const vnc = C(b.valeur) - cumulALaMain(Number(b.valeur), b.date_mise_en_service ?? b.date_acquisition, b.duree_annees, veille(s.date_sortie))
      net += C(s.prix) - vnc
      detail.push(`${b.libelle} ${s.nature} ${s.date_sortie} : prix ${s.prix} − VNC ${(vnc / 100).toFixed(2)}`)
    }
    const attendu = {
      BK: avant.cases.BK + bk, BT: avant.cases.BT + bk, BS: avant.cases.BS + C(40),
      CH: avant.cases.CH + repris + mat + table - tableAvant,
      CB: Math.max(net, 0), CK: Math.max(-net, 0), CC: avant.cases.CC,
    }
    console.log(`  à la main : ${Object.entries(attendu).map(([k, v]) => `${k} ${(v / 100).toFixed(2)}`).join(', ')} (${detail.join(' ; ')} ; dotations : repris ${repris / 100}, matériel ${mat / 100}, table ${table / 100} au lieu de ${tableAvant / 100})`)
    for (const [k, v] of Object.entries(attendu)) {
      const lue = apres.cases[k as keyof typeof apres.cases]
      if (Math.abs(lue - v) > 1) ctx.constat(`${E} ${k} : la 2035 de la Clôture dit ${(lue / 100).toFixed(2)}, la main ${(v / 100).toFixed(2)}`)
      else if (lue !== v) console.log(`  ${k} : un centime d’écart (${lue} / ${v}), l’arrondi du cumul`)
    }
  }
  console.log(`  ${apres.e.etat.validable ? 'validable' : 'NON validable'} ; préalables : ${apres.e.etat.prealables.map((p) => `${p.bloquant ? '!' : ''}${p.id}`).join(', ') || 'aucun'} ; concordance : ${apres.e.concordance.ecarts.map((x) => `${x.libelle} ${x.motif} ${x.declaration}/${x.ecritures}`).join(' | ') || 'sans écart'}`)
  for (const p of apres.e.etat.prealables.filter((x) => x.bloquant)) console.log(`    [bloquant] ${p.id} : ${p.message.slice(0, 260)}`)

  // ── 4. Chaque geste défait par l'écran, dans l'ordre inverse ; le dossier revenu à son état d'avant ; puis refait ────────────
  const defaire = async (etape: string) => {
    for (const [s, libelle] of [[S2, 'la mise au rebut'], [S1, 'la cession']] as const) {
      if (!s) continue
      const so = lire().sorties.find((x) => x.id === s)!
      const dit = refusDeLaSortieGardee(so, valides(lire())).retirer
      brancherLaPoche(ctx.adresse, ctx.chef)
      const { data, error } = await poche.from('sorties_d_immobilisations').delete().eq('id', s).eq('dossier_id', dossier).eq('modifiee_le', so.modifiee_le).select('id').maybeSingle()
      confronter(`${etape} ${libelle} retirée`, dit, error || !data ? { ok: false, retour: '', refus: error ? `${error.code} ${error.message}` : 'aucune ligne retirée' } : { ok: true, retour: '', refus: '' })
      const reste = lire().brouillon.filter((x) => x.sortie_id === s)
      if (reste.length > 0) ctx.constat(`${etape} ${libelle} retirée : ${reste.length} ligne(s) de son écriture restent au brouillon`)
    }
    await ecrireLesDotations(`${etape} les dotations revenues au registre`)
    if (lire().immobilisations.some((x) => x.id === B2)) await rpc(`${etape} le bien repris retiré`, 'retirer_immobilisation', { p_immobilisation_id: B2 })
    for (const id of [KREMB, KREG, KCARP]) {
      const lu = lire(); const c = echeance(id)!
      const r = refusRetraitPaiementPersonnel(c, valides(lu))
      const i = await rpc(`${etape} le paiement personnel du ${c.echeance} retiré`, 'retirer_paiement_personnel_cotisation', { p_dossier_id: dossier, p_cotisation_id: id })
      confronter(`${etape} le paiement personnel du ${c.echeance} retiré`, r?.message ?? null, i)
    }
    for (const m of [M(4), M(3), M(2), ...(PRLV_JANVIER ? [PRLV_JANVIER.id] : [])]) {
      const l = ligne(m)!; const c = echeance(l.cotisation_id ?? '')
      // La fiche du mouvement n'offre « Annuler le rapprochement » que sur un mouvement qui n'est pas figé ; elle ne refuse rien d'autre.
      const dit = c && dateFigee(l.date, valides(lire())) ? `${dateFigee(l.date, valides(lire()))} : le mouvement est figé.` : null
      confronter(`${etape} le rapprochement du ${l.date} annulé`, dit, await rpc(`${etape} le rapprochement du ${l.date} annulé`, 'retirer_rapprochement_cotisation', { p_ligne_bancaire_id: m }))
    }
  }
  await defaire(`${E} défaire :`)
  {
    const p = await photo()
    // Restent, à dessein, ce qui n'a pas de geste de retrait dans ce passage : le matériel (sa pièce, son acquisition, sa dotation),
    // les échéances créées (non payées, elles ne comptent pas en trésorerie), la location complétée (CC). La 2035 de BK, BT, BS, CB, CK
    // doit revenir à l'état d'avant ; CH au matériel près.
    const mat = cumulALaMain(2400, `${an}-03-20`, 5, `${an}-12-31`)
    // Sans mouvement ni paiement personnel, une échéance compte à son échéance, pour son versement saisi (`cotisationsComptees`) :
    // défaites, les six échéances de ${an} restent comptées, celle du 28/12 avec elles (elle revient de ${an + 1}).
    const echeancesSansPaiement = [[650, 150, 0], [650, 160, 0], [640, 120, 40], [1200, 0, 0], [210, 60, 0], [-80, -20, 0], [312, 80, 0]]
      .reduce((t, [v, c, a]) => t + C(v) - C(c) - C(a), 0)
    const attendu = { ...avant.cases, BK: avant.cases.BK + echeancesSansPaiement, BT: avant.cases.BT + echeancesSansPaiement, BS: avant.cases.BS + C(40), BV: p.cases.BV, CH: avant.cases.CH + mat }
    const ecarts = CASES.filter((k) => Math.abs(p.cases[k] - attendu[k]) > 1)
    console.log(`${E} défait : ${dire(p)}${ecarts.length ? ` — ÉCARTS ${ecarts.join(', ')}` : ' — revenu à l’état d’avant (le matériel et la location mis à part)'}`)
    if (ecarts.length) ctx.constat(`${E} les gestes défaits ne rendent pas la 2035 d’avant : ${ecarts.map((k) => `${k} ${p.cases[k]} au lieu de ${attendu[k]}`).join(', ')}`)
  }
  // Refaits : les paiements, les rapprochements, le bien repris (sans cumul), les sorties.
  await rapprocher(`${E} refaire : mai`, M(2), K05); await rapprocher(`${E} refaire : juin`, M(3), K06); await rapprocher(`${E} refaire : novembre`, M(4), K11)
  if (PRLV_JANVIER) await rapprocher(`${E} refaire : décembre`, PRLV_JANVIER.id, KDEC)
  await payerPersonnellement(`${E} refaire : la CARPIMKO`, KCARP, `${an}-07-20`)
  await payerPersonnellement(`${E} refaire : la régularisation`, KREG, `${an}-11-25`)
  await payerPersonnellement(`${E} refaire : le remboursement`, KREMB, `${an}-12-05`)
  if (repriseInscrite) {
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { error } = await poche.from('immobilisations').insert({ id: B2, dossier_id: dossier, piece_id: null, nature_id: nature.id, libelle: 'Fauteuil repris fictif', valeur: 3000, date_acquisition: `${an - 3}-06-01`, date_mise_en_service: `${an - 3}-06-01`, duree_annees: 5 })
    if (error) ctx.constat(`${E} refaire : le bien repris refusé (${error.code} ${error.message})`)
  }
  const S1b = await sortir(`${E} refaire : la cession`, B1, 'cession', `${an}-10-31`, '2000')
  const S2b = TABLE ? await sortir(`${E} refaire : la mise au rebut`, TABLE.id, 'mise_au_rebut', `${an}-09-30`, '0') : null
  await ecrireLesDotations(`${E} refaire : les dotations`)
  {
    const p = await photo()
    const ecarts = CASES.filter((k) => p.cases[k] !== apres.cases[k])
    console.log(`${E} refait : ${dire(p)}${ecarts.length ? ` — ÉCARTS ${ecarts.join(', ')}` : ' — égal à l’état d’après les gestes'}${p.brouillon === apres.brouillon ? ', brouillon égal' : ', BROUILLON DIFFÉRENT'}`)
    if (ecarts.length || p.brouillon !== apres.brouillon) ctx.constat(`${E} refaits, les gestes ne rendent pas le même dossier (${ecarts.join(', ') || 'le brouillon'})`)
  }

  // ── 5. Après la validation de l'exercice : les mêmes retraits, sur l'exercice figé ─────────────────────────────────────
  return {
    apresLaValidation: async () => {
      const lu = lire()
      if (!valides(lu).includes(an)) { console.log(`${E} après la validation : ${an} n’est pas validé, rien à tenter`); return }
      console.log(`${E} après la validation de ${an} : les retraits tentés sur l’exercice figé`)
      const c05 = echeance(K05)!
      const fige = ceQuiFigeLEcheance(c05, contexte(lu))
      const j = jugerLaModification(c05, { ...saisieDe(c05), csg: '151' }, contexte(lu))
      const i = await mettreAJour(c05, { montant_csg_crds: 151 })
      confronter(`${E} « Modifier » mai, figée`, 'refus' in j ? j.refus.message : fige?.refus ?? null, i)
      for (const s of [S1b, S2b]) {
        if (!s) continue
        const so = lire().sorties.find((x) => x.id === s)!
        const dit = refusDeLaSortieGardee(so, valides(lire())).retirer
        brancherLaPoche(ctx.adresse, ctx.chef)
        const { data, error } = await poche.from('sorties_d_immobilisations').delete().eq('id', s).select('id').maybeSingle()
        confronter(`${E} la sortie du ${so.date_sortie} retirée, figée`, dit, error || !data ? { ok: false, retour: '', refus: error ? `${error.code} ${error.message}` : 'aucune ligne retirée' } : { ok: true, retour: '', refus: '' })
      }
      const cc = echeance(KCARP)!
      confronter(`${E} le paiement personnel de la CARPIMKO retiré, figé`, refusRetraitPaiementPersonnel(cc, valides(lu))?.message ?? null,
        await rpc(`${E} le paiement personnel de la CARPIMKO`, 'retirer_paiement_personnel_cotisation', { p_dossier_id: dossier, p_cotisation_id: KCARP }))
      // Le changement d'exercice : l'échéance du 28/12, datée de l'exercice validé, payée en ${an + 1} — le rapprochement annulé la
      // ferait revenir dans l'exercice validé, où elle ne compte pas.
      if (PRLV_JANVIER) {
        // La fiche du mouvement (onglet Banque) n'en refuse rien : elle dit l'avis (COTISR-Q1 (B)), « Annuler le rapprochement » part.
        const cd = echeance(KDEC)!
        const ctxd = contexte(lire())
        const avisDit = avisDuChangementDExercice(cd, ctxd)
        console.log(`  l’avis de la fiche sur l’échéance du 28/12 : ${avisDit ?? 'aucun'}`)
        const avantAnnulation = await photo()
        const iA = await rpc(`${E} l’échéance du 28/12`, 'retirer_rapprochement_cotisation', { p_ligne_bancaire_id: PRLV_JANVIER.id })
        confronter(`${E} le rapprochement de l’échéance du 28/12 (payée le 05/01/${an + 1}) annulé, ${an} validé`, null, iA)
        if (iA.ok) {
          const apresAnnulation = await photo()
          const delta = apresAnnulation.cases.BK - avantAnnulation.cases.BK
          console.log(`  la 2035 de ${an} recalculée après l’annulation : BK ${(avantAnnulation.cases.BK / 100).toFixed(2)} → ${(apresAnnulation.cases.BK / 100).toFixed(2)}`)
          // COTISR-Q1 (B) : dit par l'avis, jamais refusé. La 2035 RECALCULÉE de l'exercice validé change (l'instantané, non) ; le geste se
          // reprend : le rapprochement refait, plus bas, la rend à ${an + 1}. Un refus de le refaire serait le défaut.
          console.log(`  (COTISR-Q1 (B)) l’échéance revient dans ${an} validé : la 2035 recalculée gagne ${(delta / 100).toFixed(2)} en BK, l’instantané validé non`)
          // Le prélèvement de janvier redevient libre : la fiche offre de le rapprocher de nouveau (aucun refus du module).
          const l = ligne(PRLV_JANVIER.id)!; const c = echeance(KDEC)!
          const ditRe = refusRapprochementCotisation(l, c, modele.mode)
          const iR = await rpc(`${E} l’échéance du 28/12 rapprochée de nouveau`, 'rapprocher_cotisation', { p_ligne_bancaire_id: l.id, p_cotisation_id: c.id, p_ecritures: ditRe ? [] : ecritureDeLaCotisation(l, c, modele.mode, plan) })
          confronter(`${E} l’échéance du 28/12 rapprochée de nouveau du 05/01/${an + 1}, ${an} validé`, ditRe, iR)
        }
      }
      const b2 = lire().immobilisations.find((x) => x.id === B2)
      if (b2) await rpc(`${E} le bien repris retiré, sa dotation de ${an} figée`, 'retirer_immobilisation', { p_immobilisation_id: B2 }).then((i) => { if (i.ok) ctx.constat(`${E} le bien repris dont la dotation de ${an} est figée se retire`) })
    },
  }
}
